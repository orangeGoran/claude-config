// Pure helpers of the PO question source (routes/gh-lists.mjs, section "PO questions").
// The finish step opens one sub-issue of the plan's ticket per product question, with the marker
// `<!-- po-q id=<slug>-q<n> plan=<slug> kind=check-after-push -->` in its body; older questions are ticket comments
// with the same marker. The PO answers with `<n>A` or `<n>B` where the question is: on the sub-issue, or on the
// ticket for a comment question (a reply on the ticket does not answer a sub-issue question).
// No side effects: the server gives the data in, the tests check the result.
// Guide: docs/plans-dashboard.md, "Groups and the checklist".

import { ticketKey, MEMBER_ASSOCIATIONS } from '../../core/groups.mjs';

/** The kinds of a PO question that the marker can carry. */
export const QUESTION_KINDS = ['blocking', 'check-after-push', 'for-information'];
const MARKER_RE = new RegExp('<!--\\s*po-q\\s+id=([A-Za-z0-9._-]{1,160})\\s+plan=([A-Za-z0-9._-]{1,160})\\s+kind=('
  + QUESTION_KINDS.join('|') + ')\\s*-->');
const ANY_MARKER_RE = /<!--\s*(?:po-q|skill-6-finish)\b/;
// a line can start with one bold label of up to 60 characters before its tokens: `**PO, 13 Dec 2026.** 1A. …`
const LABEL = '(?:\\*\\*[^*\\n]{1,60}\\*\\*\\s+)?';
const ANSWER_LINE_RE = new RegExp('^\\s*(?:[-*]\\s+)?' + LABEL + '(\\d{1,3}[A-Za-z](?:\\s*[,;]\\s*\\d{1,3}[A-Za-z])*)(?=$|[\\s.,;:)\\-])');
const ID_LINE_RE = new RegExp('^\\s*(?:[-*]\\s+)?' + LABEL + '([A-Za-z0-9._-]+-q\\d{1,3})\\s*[:=]?\\s*([A-Za-z])(?=$|[\\s.,;:)\\-])');
/** The GitHub login rule: 1 to 39 letters, digits and single hyphens, no hyphen at the start or the end. */
export const GITHUB_LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
/** The maximum number of trusted logins of one group. */
export const TRUSTED_MAX = 50;

/**
 * Reads the PO marker of a comment body. Returns `{ id, plan, kind, n }`, or null when the body has no good marker
 * or the id does not end with `-q<n>` (n has 1 to 3 digits).
 */
export function parseMarker(body) {
  const m = String(body || '').match(MARKER_RE);
  if (!m) return null;
  const q = m[1].match(/-q(\d{1,3})$/);
  if (!q) return null;
  return { id: m[1], plan: m[2], kind: m[3], n: +q[1] };
}

/**
 * Reads the question of a PO comment body. Returns `{ text, options, shipped }`: `text` is the `**What:**` line,
 * else the first non-empty line that is not an HTML comment (trimmed, at most 300 characters); `options` are the
 * letters of the `**A…:**` lines in order, with no repeats; `shipped` is the letter whose bracket text holds
 * "shipped", else null.
 */
export function parseQuestion(body) {
  const s = String(body || '').replace(/\r\n/g, '\n');
  const what = s.match(/^\s*\*\*What:\*\*\s*(.+)$/m);
  let text = what ? what[1] : '';
  if (!what) {
    for (const line of s.split('\n')) {
      const t = line.trim();
      if (t && !t.startsWith('<!--')) { text = t; break; }
    }
  }
  text = text.trim().slice(0, 300);
  const options = [];
  let shipped = null;
  for (const m of s.matchAll(/^\s*\*\*([A-Z])(\s*\([^)]*\))?:\*\*/gm)) {
    if (!options.includes(m[1])) options.push(m[1]);
    if (shipped === null && m[2] && /shipped/i.test(m[2])) shipped = m[1];
  }
  return { text, options, shipped };
}

/**
 * Gives the answer tokens of a comment body: `[{ n, id, choice }]`. HTML comments (an unclosed `<!--` drops the
 * rest of the body), lines inside ``` fences and quoted lines (`>`) do not count. An answer line starts with a list
 * of `<n><letter>` tokens (`1B`, `1A, 2b`, `- 2a: keep it`); an id line starts with the full question id and one
 * letter (`<slug>-q1 B`). `choice` is upper case. A token in the middle of a sentence never counts.
 */
export function answerTokens(body) {
  let s = String(body || '').replace(/<!--[\s\S]*?-->/g, '');
  const open = s.indexOf('<!--');
  if (open >= 0) s = s.slice(0, open);
  const out = [];
  let fence = false;
  for (const line of s.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence || /^\s*>/.test(line)) continue;
    const a = line.match(ANSWER_LINE_RE);
    if (a) {
      for (const tok of a[1].split(/\s*[,;]\s*/)) {
        const t = tok.match(/^(\d{1,3})([A-Za-z])$/);
        if (t) out.push({ n: +t[1], id: null, choice: t[2].toUpperCase() });
      }
      continue;
    }
    const i = line.match(ID_LINE_RE);
    if (i) out.push({ n: null, id: i[1], choice: i[2].toUpperCase() });
  }
  return out;
}

/** Gives one raw login value trimmed and with one leading `@` removed (the case stays). */
const cleanLogin = (v) => String(v).trim().replace(/^@/, '');

/**
 * Gives the PO question settings of a group from the raw `questions.json` value: `{ trustedLogins }`.
 * Each string entry is trimmed, loses one leading `@` and must match GITHUB_LOGIN_RE; good entries are kept in
 * lower case, with no repeats, at most TRUSTED_MAX. A missing or bad value gives an empty list.
 */
export function questionSettings(raw) {
  const list = raw && typeof raw === 'object' && Array.isArray(raw.trustedLogins) ? raw.trustedLogins : [];
  const out = [];
  for (const v of list) {
    if (typeof v !== 'string') continue;
    const l = cleanLogin(v);
    if (!GITHUB_LOGIN_RE.test(l)) continue;
    const low = l.toLowerCase();
    if (!out.includes(low)) out.push(low);
    if (out.length >= TRUSTED_MAX) break;
  }
  return { trustedLogins: out };
}

/**
 * Checks the trusted logins that the owner sends. Returns `{ ok: true, logins }` (lower case, no repeats, in order)
 * or `{ ok: false, error }`: `bad trustedLogins` for a value that is not an array, has more than TRUSTED_MAX entries
 * or an entry that is not a string; `bad login: <value>` (the raw value, at most 40 characters) for an entry that
 * breaks the GitHub login rule after the trim and the removal of one leading `@`.
 */
export function checkLogins(list) {
  if (!Array.isArray(list) || list.length > TRUSTED_MAX || list.some((v) => typeof v !== 'string')) {
    return { ok: false, error: 'bad trustedLogins' };
  }
  const logins = [];
  for (const v of list) {
    const l = cleanLogin(v);
    if (!l || !GITHUB_LOGIN_RE.test(l)) return { ok: false, error: 'bad login: ' + v.slice(0, 40) };
    const low = l.toLowerCase();
    if (!logins.includes(low)) logins.push(low);
  }
  return { ok: true, logins };
}

/**
 * Gives the PO question items of one ticket. `comments` are the comment rows `{ id, body, user, association,
 * createdAt, url }`, oldest first; `ticket` is `{ key, url }`; `trusted` are the group's lower-case trusted logins.
 * A question comment counts only from OWNER, MEMBER or COLLABORATOR; an answer comment also counts from a trusted
 * login. A later answer replaces an earlier one. Two letters for one question in one comment, or a number that two
 * questions with no answer share, make the question `unclear`; a number that only one question with no answer has
 * answers that one. Each item: `{ id, plan, kind, n, text, options, shipped, ticket,
 * ticketUrl, url, askedAt, state, answer, note, via, issue, closed }`; `state` is `open`, `answered`, `unclear` or
 * `info`; `via` is `comment`, and `issue` and `closed` are null (subIssueQuestions() sets them for a sub-issue).
 */
export function ticketQuestions(comments, ticket, trusted = []) {
  const qs = [];
  const byId = new Map();
  const trust = new Set((trusted || []).map((l) => String(l).toLowerCase()));
  const answerable = (q, letter) => q.kind !== 'for-information' && (!q.options.length || q.options.includes(letter));
  for (const c of comments || []) {
    if (!c || typeof c.body !== 'string') continue;
    const login = typeof c.user === 'string' && c.user ? c.user : null;
    if (!login) continue;
    const member = MEMBER_ASSOCIATIONS.includes(c.association);
    const mk = member ? parseMarker(c.body) : null;
    if (mk) {
      if (byId.has(mk.id)) continue;
      const pq = parseQuestion(c.body);
      const q = { id: mk.id, plan: mk.plan, kind: mk.kind, n: mk.n, text: pq.text, options: pq.options, shipped: pq.shipped,
        ticket: ticket.key, ticketUrl: ticket.url, url: c.url || null, askedAt: c.createdAt || null,
        state: 'open', answer: null, note: null, via: 'comment', issue: null, closed: null };
      qs.push(q);
      byId.set(q.id, q);
      continue;
    }
    if (!(member || trust.has(login.toLowerCase())) || ANY_MARKER_RE.test(c.body)) continue;
    const letters = new Map();   // question -> letters in order
    const shared = [];           // [{ n, list }] of tokens whose number two or more questions share
    for (const t of answerTokens(c.body)) {
      if (t.id) {
        const q = byId.get(t.id);
        if (q && answerable(q, t.choice)) letters.set(q, [...(letters.get(q) || []), t.choice]);
        continue;
      }
      // a shared number goes to the one question with no answer yet: an answered (or old) question with the same
      // number does not make a new one unclear; two or more open ones do, whatever their options (D6: never guess
      // from the letter which question the PO meant)
      const same = qs.filter((q) => q.n === t.n && q.kind !== 'for-information');
      const open = same.filter((q) => !q.answer);
      const cand = open.length ? open : same;
      if (cand.length > 1) shared.push({ n: t.n, list: cand });
      else if (cand.length === 1 && answerable(cand[0], t.choice)) letters.set(cand[0], [...(letters.get(cand[0]) || []), t.choice]);
    }
    for (const { n, list } of shared)
      for (const q of list) q.note = 'two questions on this ticket have number ' + n + '; answer with the full id, for example ' + list[0].id + ' B';
    for (const [q, ls] of letters) {
      const diff = [...new Set(ls)];
      if (diff.length > 1) { q.note = 'the answer names both ' + q.n + diff[0] + ' and ' + q.n + diff[1]; continue; }
      q.answer = { choice: diff[0], by: login, at: c.createdAt || null, url: c.url || null };
      q.note = null;
    }
  }
  for (const q of qs) {
    if (q.kind === 'for-information') { q.state = 'info'; q.answer = null; q.note = null; }
    else q.state = q.note ? 'unclear' : q.answer ? 'answered' : 'open';
  }
  return qs;
}

/**
 * Gives the PO question items of the sub-issues of one ticket. `subs` are `[{ key, url, state, row, replies }]`,
 * sorted by sub-issue number: `key` is the sub-issue key (`example/acme-web#40`), `row` is the sub-issue body as a
 * comment row, `replies` are its comment rows, oldest first. Only the body of a sub-issue gives the question: its
 * author must be OWNER, MEMBER or COLLABORATOR and it must hold a good marker; a sub-issue whose marker id an earlier
 * sub-issue has gives no item. A reply that holds a marker does not count. The answers follow ticketQuestions().
 * Each item is a ticketQuestions() item with `via: 'sub-issue'`, `issue` (the sub-issue key), `url` (the sub-issue
 * URL) and `closed`; a closed sub-issue whose question is still `open` becomes `unclear` with a note.
 */
export function subIssueQuestions(subs, ticket, trusted = []) {
  const out = [];
  const seen = new Set();
  for (const sub of subs || []) {
    const row = sub && sub.row;
    if (!row || !MEMBER_ASSOCIATIONS.includes(row.association)) continue;
    const mk = parseMarker(row.body);
    if (!mk || seen.has(mk.id)) continue;
    seen.add(mk.id);
    const replies = (sub.replies || []).filter((r) => !(r && parseMarker(r.body)));
    const q = ticketQuestions([row, ...replies], ticket, trusted).find((x) => x.id === mk.id);
    if (!q) continue;
    q.via = 'sub-issue';
    q.issue = sub.key;
    q.url = sub.url || q.url;
    q.closed = sub.state === 'closed';
    if (q.closed && q.state === 'open') {
      q.state = 'unclear';
      q.note = 'closed with no answer; reply ' + (q.options.length ? q.options : ['A', 'B']).map((l) => q.n + l).join(' or ') + ' on the sub-issue';
    }
    out.push(q);
  }
  return out;
}

/** Gives the sub-issue items, then each comment item whose `id` no sub-issue item has (a sub-issue wins). */
export function mergeQuestions(fromSubs, fromComments) {
  const ids = new Set((fromSubs || []).map((q) => q.id));
  return [...(fromSubs || []), ...(fromComments || []).filter((q) => !ids.has(q.id))];
}

/**
 * Gives the tickets to read for one project: the tickets of each active plan, and of each archived plan whose PR is
 * open or was merged less than `keepMs` before `now`. Only tickets with a GitHub URL. Returns
 * `[{ key, repo, number, url, slugs }]`, one entry per ticket key, the newest plan slug first.
 */
export function ticketsToRead(project, issuesUrl, plans, now, keepMs) {
  const byKey = new Map();
  for (const p of plans || []) {
    const pr = p.pr || null;
    const keep = !p.archived || (pr && pr.state === 'OPEN')
      || (pr && pr.state === 'MERGED' && now - Date.parse(pr.mergedAt) < keepMs);
    if (!keep) continue;
    for (const t of p.tickets || []) {
      const k = ticketKey(t, issuesUrl, project);
      if (!k.url) continue;
      if (!byKey.has(k.key)) byKey.set(k.key, { key: k.key, repo: k.key.slice(0, k.key.lastIndexOf('#')), number: t.number, url: k.url, slugs: [] });
      const e = byKey.get(k.key);
      if (!e.slugs.includes(p.slug)) e.slugs.push(p.slug);
    }
  }
  const newest = (e) => e.slugs.reduce((a, b) => (b > a ? b : a), '');
  return [...byKey.values()].sort((a, b) => (newest(a) < newest(b) ? 1 : newest(a) > newest(b) ? -1 : 0));
}

/** Gives the items whose `plan` is one of `read.slugs`, each with `project`. */
export function planQuestions(items, read, project) {
  const slugs = new Set(read.slugs || []);
  return (items || []).filter((q) => slugs.has(q.plan)).map((q) => ({ ...q, project }));
}

/**
 * Gives the next `watch.json` `questions` value and the `po-answer` events. `saved` is the old value or null;
 * `readKeys` are the ticket keys with rows of a good read; `items` are the items of those tickets.
 * A read key moves to the end of `tickets` (the last 500 stay) and gets new states; another key keeps its states.
 * An event comes when a question becomes answered or its choice changes, only on a ticket that was in the old `tickets`;
 * a question of the kind `blocking` gives its event also on the first read of its ticket (with `saved` null too).
 * Each event also holds `text` (the raw question text, or '') and `question` (the question link, or null).
 */
export function answerEvents(saved, readKeys, items) {
  const oldTickets = saved && Array.isArray(saved.tickets) ? saved.tickets : [];
  const oldStates = saved && saved.states && typeof saved.states === 'object' ? saved.states : {};
  const reads = [...new Set(readKeys || [])];
  const readSet = new Set(reads);
  const tickets = [...oldTickets.filter((k) => !readSet.has(k)), ...reads].slice(-500);
  const states = {};
  for (const k of tickets) {
    if (!readSet.has(k)) { if (oldStates[k]) states[k] = oldStates[k]; continue; }
    states[k] = {};
  }
  const known = new Set(oldTickets);
  const events = [];
  for (const q of items || []) {
    if (!states[q.ticket] || !readSet.has(q.ticket)) continue;
    const st = q.state === 'answered' && q.answer ? 'answered:' + q.answer.choice : q.state;
    states[q.ticket][q.id] = st;
    if (!st.startsWith('answered:')) continue;
    // a blocking answer frees its plan, so it gives an event also on the first read of its ticket (plan 4c-2 D7a)
    if (q.kind !== 'blocking' && (!saved || !known.has(q.ticket))) continue;
    if ((oldStates[q.ticket] || {})[q.id] === st) continue;
    events.push({ type: 'po-answer', slug: q.plan, id: q.id, ticket: q.ticket, n: q.n, choice: q.answer.choice,
      shipped: q.shipped, by: q.answer.by, url: q.answer.url, kind: q.kind,
      text: q.text || '', question: q.url || null });
  }
  return { next: { tickets, states }, events };
}

/**
 * Gives the reads whose cache time `atOf(key)` is null or older than `ttl` at `now`: a null time first, then the
 * oldest first, at most `budget` (0 or less gives none).
 */
export function pickStale(reads, atOf, now, ttl, budget) {
  if (!(budget > 0)) return [];
  const rank = (r) => { const at = atOf(r.key); return at == null ? -Infinity : at; };
  return (reads || []).filter((r) => { const at = atOf(r.key); return at == null || now - at > ttl; })
    .sort((a, b) => rank(a) - rank(b)).slice(0, budget);
}

/**
 * Gives the ticket keys that one watcher tick reads, over all projects: `lists` are the ticket lists of the projects
 * (ticketsToRead() results; a key in two lists counts once). The keys come from pickStale() over all of them, so a
 * missing cache and then the oldest cache come first, whatever the order of the projects, at most `budget`.
 */
export function tickPicks(lists, atOf, now, ttl, budget) {
  const byKey = new Map();
  for (const list of lists || []) for (const r of list || []) if (!byKey.has(r.key)) byKey.set(r.key, r);
  return new Set(pickStale([...byKey.values()], atOf, now, ttl, budget).map((r) => r.key));
}

/**
 * Gives a new array of the items in the checklist order: `unclear`, `open` (`blocking` first), `answered`
 * (the newest answer first), `info`; equal ones by `askedAt`, the newest first.
 */
export function sortQuestions(items) {
  const rank = (q) => (q.state === 'unclear' ? 0 : q.state === 'open' ? (q.kind === 'blocking' ? 1 : 2) : q.state === 'answered' ? 3 : 4);
  const desc = (a, b) => String(b || '').localeCompare(String(a || ''));
  return [...(items || [])].sort((a, b) => rank(a) - rank(b)
    || (a.state === 'answered' && b.state === 'answered' ? desc(a.answer && a.answer.at, b.answer && b.answer.at) : 0)
    || desc(a.askedAt, b.askedAt));
}
