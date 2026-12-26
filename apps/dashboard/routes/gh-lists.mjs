import { execFile } from 'node:child_process';
import { counted, ghName } from '../core/request-log.mjs';
import { prOpenForGrant } from '../core/run-rules.mjs';
import { repoOf, MEMBER_ASSOCIATIONS } from '../core/groups.mjs';
import { ticketsToRead, ticketQuestions, planQuestions, sortQuestions, subIssueQuestions, mergeQuestions, parseMarker } from '../features/checklist/questions.mjs';

export const GH_LISTS_NEEDS = ['ENV', 'ledgerNow', 'QUESTION_KEEP_MS', 'QUESTION_TICKETS_MAX', 'WATCH_MS', 'holdsLock'];

export function ghListsRoutes(ctx) {
// ---------- pull requests (gh CLI) ----------

// A plan's PR is the newest one on its pipeline branch, auto/<slug>. One `gh pr list`
// per project, at most once a minute and never on the 5s poll's critical path:
// /api/state serves what is cached and the refresh lands on a later tick.
const PR_TTL = 60000;
const prLists = {}; // root -> { at, byBranch, loading }
const gh = (proj, args, input) => {
  const { ENV } = ctx;
  return new Promise((resolve) => {
    const child = execFile('gh', args, { cwd: proj.root, env: ENV, timeout: 30000, maxBuffer: 32 * 1024 * 1024 },
      counted(ghName(args), (err, stdout, stderr) => resolve(err
        ? { ok: false, output: String(stderr || err.message).trim() || 'gh failed' }
        : { ok: true, out: stdout })));
    if (input != null) child.stdin.end(input);
  });
};
const ghProblem = (out) => /ENOENT/.test(out) ? 'gh is not installed'
  : /auth login|not logged/i.test(out) ? 'gh is not logged in' : out.split('\n')[0].slice(0, 160);
// The REST API, not `gh pr list`/`gh pr diff`: those use GraphQL, and when GitHub refuses
// GraphQL for the account (other tools and agents share it) the PR tabs went blank.
// The newest 200 PRs, newest first, in the shape `gh pr list --json` gave.
const PR_JQ = '[.[] | {number, title, url: .html_url, isDraft: .draft, headRefName: .head.ref, headRefOid: .head.sha,' +
  ' baseRefName: .base.ref, baseRefOid: .base.sha, mergedAt: .merged_at, createdAt: .created_at, closedAt: .closed_at,' +
  ' state: (if .merged_at then "MERGED" elif .state == "open" then "OPEN" else "CLOSED" end)}]';
const listPrs = async (proj) => {
  const all = [];
  for (const page of [1, 2]) {
    const r = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls?state=all&sort=created&direction=desc&per_page=100&page=' + page, '--jq', PR_JQ]);
    if (!r.ok) return r;
    const rows = JSON.parse(r.out);
    all.push(...rows);
    if (rows.length < 100) break;
  }
  return { ok: true, prs: all };
};
// PR_JQ plus the repos of the head and the base: the PR update after a merge leaves out fork PRs
const OPEN_PR_JQ = PR_JQ.replace(/\}\]$/, ', headRepo: .head.repo.full_name, baseRepo: .base.repo.full_name}]');
/**
 * Reads every open PR on `base` (up to 10 pages of 100) for the PR update after a merge. Returns `{ ok: true, prs }`
 * only when every page was read and the last page was not full, else `{ ok: false, output }`.
 */
const listOpenPrs = async (proj, base) => {
  const prs = [];
  for (let p = 1; p <= 10; p++) {
    const r = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls?state=open&base=' + encodeURIComponent(base) + '&per_page=100&page=' + p,
      '--jq', OPEN_PR_JQ]);
    if (!r.ok) return { ok: false, output: ghProblem(r.output) };
    let rows;
    try { rows = JSON.parse(r.out); } catch { rows = null; }
    if (!Array.isArray(rows)) return { ok: false, output: 'gh gave no PR data' };
    prs.push(...rows);
    if (rows.length < 100) return { ok: true, prs };
  }
  return { ok: false, output: 'more than 1000 open PRs' };
};
const refreshPrList = (proj) => {
  const c = prLists[proj.root] = prLists[proj.root] || { at: 0, byBranch: {} };
  if (c.loading) return c.loading;
  return c.loading = listPrs(proj).catch((e) => ({ ok: false, output: String(e.message) })).then((r) => {
    // byBranch: the plans' auto/ branches; allByBranch: every branch, for the worktrees section
    const byBranch = {}, allByBranch = {};
    if (r.ok) for (const p of r.prs) {   // newest first: keep the first PR per branch
      if (allByBranch[p.headRefName]) continue;
      const pr = allByBranch[p.headRefName] = { number: p.number, state: p.state, isDraft: p.isDraft, title: p.title,
        url: p.url, head: p.headRefOid, base: p.baseRefName, baseSha: p.baseRefOid, mergedAt: p.mergedAt || null,
        createdAt: p.createdAt || null };
      if (p.headRefName.startsWith('auto/')) byBranch[p.headRefName] = pr;
    }
    // flow: every listed PR, for the PR flow of Insights (the times only, no titles or branches)
    const flow = r.ok ? r.prs.map((p) => ({ state: p.state, createdAt: p.createdAt || null, closedAt: p.closedAt || null })) : c.flow || [];
    Object.assign(c, { at: Date.now(), flow, byBranch: r.ok ? byBranch : c.byBranch,
      allByBranch: r.ok ? allByBranch : c.allByBranch || {}, loading: null,
      error: r.ok ? '' : ghProblem(r.output) });
  });
};
const prsFor = (proj) => {
  const c = prLists[proj.root];
  if (!c || Date.now() - c.at > PR_TTL) refreshPrList(proj);
  return (c && c.byBranch) || {};
};
// the PR of a chat's run is open by a fresh, good read of the PR list (run-rules.mjs prOpenForGrant).
// prsFor() starts a new read only after PR_TTL, and the read takes a few seconds: a list up to
// 2 × PR_TTL old still counts, so a chat that starts during that read gets the rules too
const prOpenNow = (proj, slug) => { prsFor(proj); return prOpenForGrant(prLists[proj.root], slug, Date.now(), 2 * PR_TTL); };

// ---------- needs-triage issues (gh CLI) ----------
// A pipeline run that cannot tell which repo has a defect opens an issue in its own repo with the labels
// from-pipeline and needs-triage. The checklist shows them in "Needs you now", the watcher notifies each new one.
// Only projects with a group and a GitHub remote are read. Guide: docs/plans-dashboard.md, "Groups and the checklist".

/** The cache of the open needs-triage issues: lower-case repo -> { at, items, full, error, loading }. */
const triageLists = {};
/** The jq filter of the triage read: the issues (not the PRs) of one page, and `full` when the page has 100 rows. */
const TRIAGE_JQ = '{full: (length == 100), items: [.[] | select(.pull_request | not) | {number, title, url: .html_url, createdAt: .created_at}]}';
/** Reads the open issues of `proj`'s repo with both labels. Returns { ok: true, items, full } or { ok: false, output }. */
const listTriage = async (proj) => {
  const r = await gh(proj, ['api', 'repos/{owner}/{repo}/issues?labels=from-pipeline,needs-triage&state=open&per_page=100', '--jq', TRIAGE_JQ]);
  if (!r.ok) return r;
  try {
    const v = JSON.parse(r.out);
    if (!v || !Array.isArray(v.items)) return { ok: false, output: 'gh gave no issue list' };
    return { ok: true, items: v.items, full: !!v.full };
  } catch { return { ok: false, output: 'gh gave no issue list' }; }
};
/** Reads the triage issues of `proj`'s repo into triageLists, one read at a time per repo. A failed read keeps the old items. */
const refreshTriage = (proj) => {
  const key = repoOf(proj.issuesUrl).toLowerCase();
  const c = triageLists[key] = triageLists[key] || { at: 0, items: [], full: false, error: '' };
  if (c.loading) return c.loading;
  return c.loading = listTriage(proj).catch((e) => ({ ok: false, output: String(e.message) })).then((r) => {
    Object.assign(c, { at: Date.now(), items: r.ok ? r.items : c.items || [], full: r.ok ? r.full : !!c.full,
      error: r.ok ? '' : ghProblem(r.output), loading: null });
  });
};
/**
 * Gives the cached { items, full, error } of the triage issues of `proj`'s repo, and starts a read when the cache is
 * missing or older than PR_TTL. A project without a group or a GitHub remote gives no items and makes no call.
 */
const triageFor = (proj) => {
  if (!proj.group || !repoOf(proj.issuesUrl)) return { items: [], full: false, error: '' };
  const c = triageLists[repoOf(proj.issuesUrl).toLowerCase()];
  if (!c || Date.now() - c.at > PR_TTL) refreshTriage(proj);
  return c ? { items: c.items || [], full: !!c.full, error: c.error || '' } : { items: [], full: false, error: '' };
};
/**
 * Tells if `proj` is the project that reads the triage issues of its repo: it has a group and a GitHub remote,
 * and it is the first item of `projects` with a group and the same (lower-case) repo.
 */
const triageReader = (proj, projects) => {
  const repo = proj.group && repoOf(proj.issuesUrl);
  if (!repo) return false;
  const first = projects.find((p) => p.group && (repoOf(p.issuesUrl) || '').toLowerCase() === repo.toLowerCase());
  return !!first && first.name === proj.name;
};

// ---------- PO questions (gh CLI) ----------
// The finish step of a "to PR" run opens one sub-issue of the plan's ticket per product question, with the marker
// `<!-- po-q id=<slug>-q<n> plan=<slug> kind=check-after-push -->` in its body; the PO answers with `<n>A` or `<n>B`
// on the sub-issue. Older questions (and the fallback of an old gh) are ticket comments with the same marker.
// One ticket read reads both: the ticket comments, the sub-issue list, and the comments of each question sub-issue
// that has comments. Only the watcher reads (watchProject() step 2b); the checklist shows the cache.
// Pure helpers: questions.mjs. Guide: docs/plans-dashboard.md, "Groups and the checklist".

/** The jq filter of the comment read: one JSON line per comment, the whole body (never cut). */
const QUESTION_JQ = '.[] | {id, body: (.body // ""), user: .user.login, association: .author_association, createdAt: .created_at, url: .html_url}';
/**
 * The cache of the ticket reads: ticket key -> { at, rows, subs, noSubs, held, error, loading }; `rows` (the ticket
 * comments) and `subs` (the sub-issues with their replies) are the rows of the last good read; `noSubs` is true when the
 * sub-issue list gave HTTP 404 and was taken as empty; `held` is null or project name -> [{ id, state }], the saved
 * sub-issue ids and their saved `watch.json` states that the watcher keeps after such a 404 (set by watchProject()
 * step 2b, cleared by a good read).
 */
const questionLists = {};
/** The note of a held question in GET /api/ledger. */
const HELD_NOTE = 'the sub-issue list gave HTTP 404; this is the saved state';
/**
 * Gives the ledger item of a held question `h` ({ id, state }) of the ticket `t` in `project`: only the facts that
 * `watch.json` keeps (the id, its plan and number, the state and the chosen letter), with `note` HELD_NOTE.
 */
const heldItem = (h, t, project) => {
  const m = /^(.*)-q(\d{1,3})$/.exec(h.id);
  const st = String(h.state || 'open');
  const choice = st.startsWith('answered:') ? st.slice('answered:'.length) : null;
  return { id: h.id, plan: m ? m[1] : null, kind: null, n: m ? +m[2] : null, text: '', options: [], shipped: null,
    ticket: t.key, ticketUrl: t.url, url: null, askedAt: null, state: choice ? 'answered' : st,
    answer: choice ? { choice, by: null, at: null, url: null } : null, note: HELD_NOTE, via: 'sub-issue', issue: null,
    closed: null, project };
};
/**
 * Reads every comment of the ticket `t` ({ repo, number }) in `proj`'s folder. Returns { ok: true, rows } (oldest first)
 * or { ok: false, output }. A line that is not a JSON object with a string `body` fails the whole read.
 */
const listQuestions = async (proj, t) => {
  const r = await gh(proj, ['api', 'repos/' + t.repo + '/issues/' + t.number + '/comments?per_page=100', '--paginate', '--jq', QUESTION_JQ]);
  if (!r.ok) return r;
  const rows = [];
  for (const line of r.out.split('\n')) {
    if (!line.trim()) continue;
    let v;
    try { v = JSON.parse(line); } catch { return { ok: false, output: 'gh gave a bad comment list' }; }
    if (!v || typeof v !== 'object' || typeof v.body !== 'string') return { ok: false, output: 'gh gave a bad comment list' };
    rows.push(v);
  }
  rows.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || (+a.id || 0) - (+b.id || 0));
  return { ok: true, rows };
};
/** The jq filter of the sub-issue read: one JSON line per sub-issue, the whole body (never cut), its repo from `repository_url`, its title, and when and why it was closed (`closedAt`, `stateReason`). */
const SUB_JQ = '.[] | {number, repo: (.repository_url | split("/repos/") | .[1]), body: (.body // ""), user: .user.login, association: .author_association, createdAt: .created_at, updatedAt: .updated_at, state, comments, url: .html_url, title, closedAt: .closed_at, stateReason: .state_reason}';
const isStr = (v) => typeof v === 'string';
/** Tells if `v` is a good row of the sub-issue list (the SUB_JQ shape). */
const goodSub = (v) => !!v && typeof v === 'object' && isStr(v.body) && Number.isInteger(v.number) && v.number > 0
  && isStr(v.repo) && /^[^/\s]+\/[^/\s]+$/.test(v.repo) && Number.isInteger(v.comments) && v.comments >= 0
  && (v.state === 'open' || v.state === 'closed') && isStr(v.user) && isStr(v.association) && isStr(v.createdAt) && isStr(v.url);
/**
 * Reads the sub-issues of the ticket `t` ({ repo, number }) in `proj`'s folder. Returns { ok: true, rows } (sorted by
 * number), { ok: false, notFound: true, output } when GitHub answers HTTP 404, or { ok: false, output }. A line that is
 * not a good row fails the whole read.
 */
const listSubIssues = async (proj, t) => {
  const r = await gh(proj, ['api', 'repos/' + t.repo + '/issues/' + t.number + '/sub_issues?per_page=100', '--paginate', '--jq', SUB_JQ]);
  if (!r.ok) return /HTTP 404/.test(r.output) ? { ok: false, notFound: true, output: r.output } : r;
  const rows = [];
  for (const line of r.out.split('\n')) {
    if (!line.trim()) continue;
    let v;
    try { v = JSON.parse(line); } catch { return { ok: false, output: 'gh gave a bad sub-issue list' }; }
    if (!goodSub(v)) return { ok: false, output: 'gh gave a bad sub-issue list' };
    rows.push(v);
  }
  rows.sort((a, b) => a.number - b.number);
  return { ok: true, rows };
};
/**
 * Reads the ticket `t` once: its comments, its sub-issues, and the comments of each question sub-issue (a member body
 * with a marker) that has comments; no reply comes from the cache. Returns { ok: true, rows, subs, noSubs } or
 * { ok: false, output }. Any failed call fails the whole read; a sub-issue list with HTTP 404 counts as empty only
 * when the cache `c` has no sub-issue rows (a GitHub with no sub-issues).
 */
const readTicket = async (proj, t, c) => {
  const r = await listQuestions(proj, t);
  if (!r.ok) return r;
  const s = await listSubIssues(proj, t);
  let noSubs = false, list = [];
  if (s.ok) list = s.rows;
  else if (s.notFound && !(c.subs && c.subs.length)) noSubs = true;
  else return s;
  const subs = [];
  for (const row of list) {
    if (!MEMBER_ASSOCIATIONS.includes(row.association) || !parseMarker(row.body)) continue;
    let replies = [];
    if (row.comments > 0) {
      const rr = await listQuestions(proj, { repo: row.repo, number: row.number });
      if (!rr.ok) return rr;
      replies = rr.rows;
    }
    subs.push({ repo: row.repo, number: row.number, key: row.repo + '#' + row.number, url: row.url, state: row.state,
      comments: row.comments, replies,
      row: { id: 'sub-' + row.number, body: row.body, user: row.user, association: row.association, createdAt: row.createdAt, url: row.url } });
  }
  return { ok: true, rows: r.rows, subs, noSubs };
};
/** Reads the ticket `t` into questionLists, one read at a time per ticket. A failed read keeps the old rows and sub-issues. */
const refreshQuestions = (proj, t) => {
  const c = questionLists[t.key] = questionLists[t.key] || { at: 0, rows: null, subs: null, noSubs: false, error: '' };
  if (c.loading) return c.loading;
  return c.loading = readTicket(proj, t, c).catch((e) => ({ ok: false, output: String(e.message) })).then((r) => {
    if (r.ok) Object.assign(c, { at: Date.now(), rows: r.rows, subs: r.subs, noSubs: r.noSubs, held: null, error: '', loading: null });
    else Object.assign(c, { at: Date.now(), rows: c.rows || null, subs: c.subs || null, noSubs: !!c.noSubs, error: ghProblem(r.output), loading: null });
  });
};
/**
 * Gives the cached { items, error, at } of the ticket `t`, made from the cached sub-issues and comment rows with the
 * trusted logins `trusted` (a sub-issue item wins over a comment item with the same id). It never starts a read:
 * only the watcher reads.
 */
const questionsFor = (t, trusted) => {
  const c = questionLists[t.key];
  if (!c) return { items: [], error: '', at: 0 };
  const ticket = { key: t.key, url: t.url };
  return { items: mergeQuestions(subIssueQuestions(c.subs || [], ticket, trusted), ticketQuestions(c.rows || [], ticket, trusted)),
    error: c.error || '', at: c.at };
};
/**
 * Gives the `questions` field of GET /api/ledger for `group`: the PO questions on the tickets of the plans of
 * `stateProjects` (the /api/state project objects of the group), from the cache, in the checklist order, with the
 * read errors, `full` (a project has more tickets than QUESTION_TICKETS_MAX), a note and the trusted logins.
 */
const questionsState = (group, stateProjects) => {
  const { ledgerNow, QUESTION_KEEP_MS, QUESTION_TICKETS_MAX, WATCH_MS, holdsLock } = ctx;
  const trusted = ledgerNow().loadQuestionSettings(group).trustedLogins;
  const items = [], errors = [], seen = new Set(), seenErr = new Set();
  let full = false;
  for (const p of stateProjects) {
    const reads = ticketsToRead(p.name, p.issuesUrl, p.plans || [], Date.now(), QUESTION_KEEP_MS);
    full ||= reads.length > QUESTION_TICKETS_MAX;
    for (const t of reads.slice(0, QUESTION_TICKETS_MAX)) {
      const c = questionsFor(t, trusted);
      // the questions that the watcher holds after a sub-issue list with HTTP 404 (watchProject() step 2b): they show
      // with their saved states, and a comment item with such an id must not stand in for the saved sub-issue answer
      const heldOf = questionLists[t.key]?.held || {};
      const held = new Set(Object.values(heldOf).flat().map((h) => h && h.id));
      const mine = Array.isArray(heldOf[p.name]) ? heldOf[p.name].filter((h) => h && typeof h.id === 'string') : [];
      for (const q of [...mine.map((h) => heldItem(h, t, p.name)), ...planQuestions(c.items, t, p.name).filter((x) => !held.has(x.id))]) {
        if (seen.has(q.id)) continue;
        seen.add(q.id);
        items.push(q);
      }
      // one cache per ticket: a ticket that two projects of the group name shows its read error once (as triage does per repo)
      if (c.error && !seenErr.has(t.key)) { seenErr.add(t.key); errors.push({ project: p.name, ticket: t.key, error: c.error }); }
    }
  }
  const note = items.length ? ''
    : !(WATCH_MS > 0) || !holdsLock() ? 'The watcher reads the PO questions; it does not run in this dashboard.'
      : 'No PO questions on the tickets of this group yet.';
  return { source: 'github', items: sortQuestions(items), errors, full, note, trusted };
};

return { routes: [], PR_TTL, PR_JQ, prLists, triageLists, questionLists, gh, ghProblem, listOpenPrs, refreshPrList, prsFor, prOpenNow, refreshTriage, triageFor, triageReader, refreshQuestions, questionsFor, questionsState, listSubIssues };
}
