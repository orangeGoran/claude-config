// The epics: the open GitHub parent issues of all project groups, with the state of each ticket, the reason why it
// waits, and the last movement (docs/plans-dashboard.md, "Epics"). Pure: epics-read.mjs reads GitHub, routes.mjs
// serves the view.
import { ticketKey, repoOf, planRows, workRows } from '../../core/groups.mjs';
import { slotWaiting, slotReason } from '../../page/js/slot-wait.js';
import { parseMarker, QUESTION_KINDS } from '../checklist/questions.mjs';
import { hasOwnerQuestions } from '../conductor/ask-po.mjs';
import { END_MARK } from '../sprints/sprint-issue.mjs';

/** The states of a ticket, in the order in which an epic lists its tickets. */
export const TICKET_STATES = ['done', 'running', 'owner', 'waits', 'no-plan', 'dropped'];

// the closing reasons of GitHub that mean "not done"
const DROPPED_REASONS = ['not_planned', 'duplicate'];
// a run report with such a status counts as no run (the same rule as planStep() of core/groups.mjs)
const NO_RUN_RE = /^(CLEANED|unknown)/;
const BLOCKING = QUESTION_KINDS.find((k) => k === 'blocking');
const PO_TITLE_RE = /^PO question [A-Za-z0-9._-]+-q\d{1,3}:/;
const PARENT_RE = /\/repos\/([^/\s]+\/[^/\s]+)\/issues\/(\d+)$/;
// a fenced code block (one with no end goes to the end of the text; a line such as ```a``` is a span, not a fence), and
// a code span inside one paragraph; an indented code block starts after an empty line or at the start of the text
const FENCE_RE = /^ {0,3}(`{3,}(?=[^`\n]*$)|~{3,})[^\n]*(?:\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t\r]*$|(?![\s\S]))|(?![\s\S]))/gm;
const INDENTED_RE = /(?<=^|\n[ \t\r]*\n)(?:(?: {4}| {0,3}\t)[^\n]*(?:\n|$))+/g;
const SPAN_RE =/(?<!`)(`+)(?!`)(?:(?!\n[ \t\r]*\n)[\s\S])*?(?<!`)\1(?!`)/g;

/**
 * Tells why an issue is no ticket: `'po'` for a PO question (a `po-q` marker in the body, or a title
 * `PO question <id>-q<n>:`), `'sprint'` for a sprint tracking issue, else null. A marker in a code block or in inline
 * code does not count, because a ticket can quote it.
 */
export function skipKind(title, body) {
  const text = String(body || '').replace(FENCE_RE, '').replace(INDENTED_RE, '').replace(SPAN_RE, '');
  if (parseMarker(text)) return 'po';
  if (text.includes(END_MARK)) return 'sprint';
  return PO_TITLE_RE.test(String(title || '')) ? 'po' : null;
}

/**
 * Maps one raw row of GitHub's issue list to `{ number, title, url, body, pr, total, completed, updatedAt, parent }`.
 * `pr` is true for a pull request, `total` and `completed` are the sub-issue counts (null when GitHub gives none), and
 * `parent` is the ticket key of the parent issue or null.
 */
export function issueRow(raw) {
  const sum = raw.sub_issues_summary || {};
  const m = PARENT_RE.exec(String(raw.parent_issue_url || ''));
  return {
    number: raw.number, title: String(raw.title || ''), url: String(raw.html_url || ''), body: String(raw.body || ''),
    pr: !!raw.pull_request,
    total: Number.isInteger(sum.total) ? sum.total : null,
    completed: Number.isInteger(sum.completed) ? sum.completed : null,
    updatedAt: raw.updated_at || null,
    parent: m ? ticketKey({ repo: m[1], number: +m[2] }).key : null,
  };
}

/** Tells if the plan `p` has a run: a report that is not cleaned up. */
const hasRun = (p) => !!p.run && !NO_RUN_RE.test(String(p.run.status || ''));

/**
 * Gives `{ state, reason }` of one plan that is not done. `p` is a plan of fullState() with the `hasPipeline` of its
 * project, and `step` is its planStep(). `po` is true when an open blocking PO question names the plan, `poHold` when
 * its file has a bullet for the PO. The state is `owner`, `running` or `waits`; `running` has no reason.
 * Example: a plan with the open PR 9 → `{ state: 'owner', reason: 'PR #9 waits for your merge' }`.
 */
export function planState(p, step, { po = false, poHold = false } = {}) {
  const waits = (reason) => ({ state: 'waits', reason });
  const run = hasRun(p) ? p.run : null;
  if ((po || poHold) && !run && !p.live) return waits(p.hold ? 'held by you' : 'waits for the PO');
  // planStep() says `running` for a plan in the launch line; for an epic it waits
  if (p.launch && p.launch.state === 'queued' && !p.live) return waits(slotReason(p));
  if (step === 'running') return { state: 'running', reason: null };
  if (step === 'needs-you') {
    const open = !!p.pr && p.pr.state === 'OPEN', chat = (p.chatWaits || 0) > 0;
    // a report whose text is not known counts as one with a question for the owner
    const asksOwner = !run || typeof run.content !== 'string' || hasOwnerQuestions(run.content);
    if (po && !asksOwner && !open && !chat) return waits('waits for the PO');
    if (chat) return { state: 'owner', reason: 'its chat waits for your answer' };
    if (open) return { state: 'owner', reason: 'PR #' + p.pr.number + ' waits for your merge' };
    return { state: 'owner', reason: 'the run waits for you: ' + (run ? run.status : 'unknown') };
  }
  if (step === 'failed') return waits('the run failed: ' + ((run && ((run.blocked && run.blocked.reason) || run.status)) || 'the start failed'));
  if (step === 'closed') return waits('PR #' + p.pr.number + ' was closed without a merge');
  if (step === 'waiting') return waits('waits for ' + p.waits.filter((w) => w.met === false).map((w) => w.text).join(', '));
  if (slotWaiting(p)) return waits(slotReason(p));
  return waits(p.status === 'parked' || p.status === 'proposed' ? p.status : 'not started');
}

/**
 * Gives `{ state, reason, note }` of one ticket. `issue` is `{ state, stateReason }` of GitHub, `plans` are
 * `{ row, plan, po, poHold }` (`row` of planRows(), the other three as planState() takes them), and `known` is false
 * for a ticket in a repo that is not in the dashboard. A parent plan does not count next to normal plans (workRows()).
 */
export function ticketState(issue, plans, known) {
  const work = workRows((plans || []).map((x) => ({ ...x, parent: x.row.parent })));
  const left = work.filter((x) => x.row.step !== 'done');
  const out = (state, reason = null, note = null) => ({ state, reason, note });
  if (issue.state === 'closed') {
    if (DROPPED_REASONS.includes(issue.stateReason)) return out('dropped');
    return out('done', null, left.length ? 'a plan is still open' : null);
  }
  if (work.length && !left.length) return out('done', null, 'still open on GitHub');
  if (!left.length) return out('no-plan', null, known ? null : 'its repo is not in the dashboard');
  const states = left.map((x) => planState(x.plan, x.row.step, x));
  const first = ['owner', 'running', 'waits'].map((s) => states.find((x) => x.state === s)).find(Boolean);
  return out(first.state, first.reason);
}

/** Gives the ISO time of the `YYYYMMDD-HHMMSS-` stamp (local time) at the start of a plan slug, or null. */
export function planTime(slug) {
  const m = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-/.exec(String(slug || ''));
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  const t = new Date(y, mo - 1, d, h, mi, s);
  // a stamp such as month 13 rolls over to another date: it is no time
  return t.getMonth() === mo - 1 && t.getDate() === d && mi < 60 && s < 60 ? t.toISOString() : null;
}

/**
 * Gives the newest movement `{ at, kind, ticket, pr }` of `tickets`, or null. A ticket is `{ key, closedAt, plans }`,
 * with `plans` as `[{ slug, startedAt, pr }]` and `pr` as `{ number, createdAt, mergedAt }` or null. The kinds are
 * `plan`, `run`, `pr-opened`, `pr-merged` and `closed`; `at` is an ISO time, and `pr` is a number only for a PR kind.
 */
export function lastMove(tickets) {
  let best = null, bestMs = -Infinity;
  const see = (at, kind, ticket, pr = null) => {
    const ms = at ? Date.parse(at) : NaN;
    if (!(ms > bestMs)) return;
    bestMs = ms;
    best = { at: new Date(ms).toISOString(), kind, ticket, pr };
  };
  for (const t of tickets || []) {
    for (const p of t.plans || []) {
      see(planTime(p.slug), 'plan', t.key);
      see(p.startedAt, 'run', t.key);
      if (p.pr) {
        see(p.pr.createdAt, 'pr-opened', t.key, p.pr.number);
        see(p.pr.mergedAt, 'pr-merged', t.key, p.pr.number);
      }
    }
    see(t.closedAt, 'closed', t.key);
  }
  return best;
}

/** Splits a ticket key into its repo and its number. */
const partsOf = (key) => { const i = key.lastIndexOf('#'); return { repo: key.slice(0, i), number: +key.slice(i + 1) }; };
/** Sorts two items with a ticket key by repo, then by number. */
const byKey = (a, b) => {
  const x = partsOf(a.key), y = partsOf(b.key);
  return x.repo < y.repo ? -1 : x.repo > y.repo ? 1 : x.number - y.number;
};

/**
 * Gives the GitHub repos of the projects with a group: repo (lower case) -> `{ repo, proj, groups }`. `proj` is the
 * first project with the repo, and `groups` are the groups of all of them. `projects` are resolveProject() objects.
 */
export function groupRepos(projects) {
  const repos = new Map();
  for (const proj of projects || []) {
    const name = proj.group ? repoOf(proj.issuesUrl) : null;
    if (!name) continue;
    const repo = name.toLowerCase();
    if (!repos.has(repo)) repos.set(repo, { repo, proj, groups: [] });
    const r = repos.get(repo);
    if (!r.groups.includes(proj.group)) r.groups.push(proj.group);
  }
  return repos;
}

/**
 * Gives the `<project>/<slug>` keys of the plans that an open blocking PO question names. A question with the state
 * `unclear` counts as open. A question that the watcher holds has no kind and its plan field has the end of its id
 * (`<slug>-blocking` or `<slug>-run`): both are the ids of blocking questions (questionId() of ask-po.mjs).
 */
const poPlans = (questions) => {
  const out = new Set();
  for (const q of questions || []) {
    if (q.state !== 'open' && q.state !== 'unclear') continue;
    if (q.kind === BLOCKING) out.add(q.project + '/' + q.plan);
    const held = q.kind === null && /^(.+)-(?:blocking|run)$/.exec(q.plan || '');
    if (held) out.add(q.project + '/' + held[1]);
  }
  return out;
};

/**
 * Gives the view of GET /api/epics: `{ at, unread, repos, prErrors, groups, epics, loose }`. `cache` is the content of
 * `epics.json` (epics-read.mjs), `projects` are the resolveProject() objects of the registry, `state` is the
 * fullState() list, and `questions` are the PO question items of all groups. `runStart(project, slug)` gives the start
 * time of an archived plan's run or null; `poHold(project, slug)` tells if a plan file has a bullet for the PO.
 * An epic is an open issue with at least one sub-issue that is a ticket. `unread` holds the parent issues whose tickets
 * are not known, and `loose` the open tickets with no epic.
 */
export function epicsView({ cache, projects, state, questions, runStart, poHold, now, staleMs }) {
  const repos = groupRepos(projects);
  const known = new Set((projects || []).map((p) => (repoOf(p.issuesUrl) || '').toLowerCase()).filter(Boolean));

  // the plans of each ticket key, from all projects: a plan can name a ticket of another repo
  const raw = new Map();
  for (const proj of state || []) for (const p of proj.plans || []) raw.set(proj.name + '/' + p.slug, { ...p, hasPipeline: proj.hasPipeline });
  const asked = poPlans(questions);
  const plansOf = new Map();
  for (const row of planRows(state, now, staleMs)) {
    if (!row.keys.length) continue;
    const id = row.project + '/' + row.slug, plan = raw.get(id);
    const item = { row, plan, po: asked.has(id), poHold: false };
    for (const k of row.keys) plansOf.set(k, [...(plansOf.get(k) || []), item]);
  }
  const holds = new Map();
  /** Gives the plans of a ticket; the file of a plan is read only when the plan is not done and has no run. */
  const ticketPlans = (key) => (plansOf.get(key) || []).map((x) => {
    if (x.row.step === 'done' || hasRun(x.plan)) return x;
    const id = x.row.project + '/' + x.row.slug;
    if (!holds.has(id)) holds.set(id, !!poHold(x.row.project, x.row.slug));
    return { ...x, poHold: holds.get(id) };
  });

  // the open issues of the group repos; a `gone` issue is only kept as a parent, so it says nothing about a ticket
  const issues = [], open = new Map();
  for (const { repo, groups } of repos.values()) {
    for (const i of (cache.repos[repo] && cache.repos[repo].issues) || []) {
      const it = { ...i, key: ticketKey({ repo, number: i.number }).key, groups };
      issues.push(it);
      if (!i.gone) open.set(it.key, it);
    }
  }

  /** Gives `{ ticket, moves }` of the issue `t` ({ key, title, url, state, stateReason, closedAt }) with its notes. */
  const ticketOf = (t, notes) => {
    const plans = ticketPlans(t.key);
    const s = ticketState(t, plans, known.has(partsOf(t.key).repo));
    return {
      ticket: {
        key: t.key, url: t.url, title: t.title, state: s.state, reason: s.reason,
        note: [s.note, ...notes].filter(Boolean).join('; ') || null,
        plans: plans.map(({ row }) => ({ project: row.project, slug: row.slug, step: row.step, pr: row.pr })),
      },
      plans,
    };
  };

  // the epics and the parents that are not known come first: the loose tickets are what is left
  const found = [], unread = [];
  for (const i of issues) {
    if (!i.total || i.skip) continue;
    const sub = cache.subs[i.key] || {};
    // the issue list wins over a saved row: a ticket in the list is open and has the title of the list
    const rows = (sub.rows || []).map((r) => {
      const o = open.get(r.key);
      return o ? { ...r, title: o.title, url: o.url, skip: o.skip, state: 'open', stateReason: null, closedAt: null } : r;
    });
    const tickets = rows.filter((r) => !r.skip);
    const base = { key: i.key, url: i.url, title: i.title, at: sub.at || null, error: sub.error || '', missing: Math.max(0, i.total - rows.length) };
    if (tickets.length) found.push({ base, groups: i.groups, tickets });
    // old rows with no ticket prove nothing after a failed read: the parent can have a new ticket now
    else if (!sub.rows || base.missing || base.error) unread.push(base);
  }
  const epicKeys = new Set(found.map((e) => e.base.key)), unreadKeys = new Set(unread.map((u) => u.key));
  const inEpic = new Set(found.flatMap((e) => e.tickets.map((t) => t.key)));

  const epics = found.map(({ base, groups, tickets: rows }) => {
    const built = rows.map((r) => ({ row: r, ...ticketOf(r, [epicKeys.has(r.key) ? 'is an epic itself' : null]) }));
    const tickets = built.map((b) => b.ticket);
    const { key, url, title, at, error, missing } = base;
    return {
      key, url, title,
      groups: [...new Set([...groups, ...rows.flatMap((r) => (repos.get(partsOf(r.key).repo) || { groups: [] }).groups)])],
      at, error, missing,
      counts: Object.fromEntries(TICKET_STATES.map((s) => [s, tickets.filter((t) => t.state === s).length])),
      moved: lastMove(built.map((b) => ({
        key: b.row.key, closedAt: b.row.closedAt,
        plans: b.plans.map(({ row, plan }) => ({
          slug: row.slug, pr: plan.pr,
          startedAt: row.archived ? runStart(row.project, row.slug) : plan.run && plan.run.startedAt,
        })),
      }))),
      tickets: tickets.sort((a, b) => TICKET_STATES.indexOf(a.state) - TICKET_STATES.indexOf(b.state) || byKey(a, b)),
    };
  }).sort((a, b) => (a.moved && b.moved ? Date.parse(b.moved.at) - Date.parse(a.moved.at) : a.moved ? -1 : b.moved ? 1 : 0) || byKey(a, b));

  const loose = [...open.values()]
    .filter((i) => !i.skip && !epicKeys.has(i.key) && !unreadKeys.has(i.key) && !inEpic.has(i.key)
      && !epicKeys.has(i.parent) && !unreadKeys.has(i.parent))
    .map((i) => ({
      ...ticketOf({ ...i, state: 'open', stateReason: null }, [i.parent ? 'its parent ' + i.parent + ' is not an open epic' : null]).ticket,
      groups: i.groups,
    }))
    .sort(byKey);

  const read = [...repos.keys()].map((repo) => {
    const c = cache.repos[repo] || {};
    return { repo, at: c.at || null, error: c.error || '' };
  });
  return {
    at: read.length && read.every((r) => r.at) ? Math.min(...read.map((r) => r.at)) : null,
    unread: unread.sort(byKey),
    repos: read,
    prErrors: (state || []).filter((p) => p.group && p.prError).map((p) => ({ project: p.name, error: p.prError })),
    groups: [...new Set((projects || []).map((p) => p.group).filter(Boolean))].sort(),
    epics,
    loose,
  };
}
