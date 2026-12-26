// The merge queues of "Needs you now": one queue per repo and target branch, a status per open PR, and the PR to merge
// next. Pure: merge-facts.mjs reads GitHub, routes.mjs joins both. Guide: docs/plans-dashboard.md, "Merge queues".

/** The check of .github/workflows/decision-sheet.yml: red while the PR body has a box that is not ticked. */
export const DECISION_CHECK = 'Decision Sheet';

/** The statuses of a PR in a queue: the chip text and its colour class (`ok`, `warn`, `bad` or '' for a wait). */
export const MERGE_STATUS = {
  ready: { label: 'Ready', cls: 'ok' },
  answer: { label: 'Your answer', cls: 'warn' },
  conflict: { label: 'Conflict', cls: 'bad' },
  failed: { label: 'Red checks', cls: 'bad' },
  fork: { label: 'From a fork', cls: 'bad' },
  working: { label: 'Working', cls: '' },
  updating: { label: 'Updating', cls: '' },
  testing: { label: 'Testing', cls: '' },
  after: { label: 'After', cls: '' },
  checking: { label: 'Checking', cls: '' },
  closed: { label: 'Closed', cls: '' },
};

/** Files that most PRs change (the version, the plan, the release note): they say nothing about a dependency. */
const COMMON_FILE = /^(?:package\.json|package-lock\.json|\.plans\/.*|changelog\.d\/.*)$/;
/** A later PR holds the change of an earlier one when it changes this share of the earlier PR's files, and at least HOLD_MIN. */
const HOLD_SHARE = 0.5, HOLD_MIN = 3;

/**
 * Gives the number of files of the earlier PR that the later PR also changes when that means "the later PR holds the
 * change of the earlier one", else 0. `earlier` and `later` are path lists; the common files do not count.
 * Example: an earlier PR with 70 files, 68 of them also in the later PR, gives 68; 18 of 70 gives 0.
 */
export function heldFiles(earlier, later) {
  const a = (earlier || []).filter((f) => !COMMON_FILE.test(f)), b = new Set(later || []);
  const n = a.filter((f) => b.has(f)).length;
  return n >= HOLD_MIN && n >= a.length * HOLD_SHARE ? n : 0;
}

/**
 * Gives `{ status, why }` of one open PR by itself, without the other PRs. `r` is a row of mergeQueues().
 * Work that goes on wins over a problem (a chat that solves a conflict is "Working", not "Conflict"), and the text
 * then names the conflict too. A fact that is not known gives `checking`, never `ready`.
 */
export function ownStatus(r) {
  const f = r.facts, u = r.prUpdate;
  const conflict = !!f && f.mergeable === 'CONFLICTING', cText = 'conflicts with ' + r.base;
  const also = conflict ? ' · ' + cText : '';
  if (f && f.state !== 'OPEN') return { status: 'closed', why: f.state === 'MERGED' ? 'merged already' : 'closed on GitHub' };
  if (f && f.fork) return { status: 'fork', why: 'the PR comes from a fork: check it by hand' };
  if (r.chatWaits) return { status: 'answer', why: 'its chat asks you' + also };
  if (u && (u.state === 'running' || u.state === 'queued'))
    return { status: 'updating', why: 'the dashboard merges ' + r.base + ' in' + (u.state === 'queued' ? ' at its next check' : '') };
  if (r.line) return { status: 'testing', why: (r.line === 'run' ? 'its tests run' : 'its tests wait for a free slot') + also };
  if (r.busy) return { status: 'working', why: 'a run or its chat works on it' + also };
  if (!f) return { status: 'checking', why: r.factsError || 'GitHub has not answered yet' };
  if (conflict) return { status: 'conflict', why: cText + ': open the plan and click /merge-parent' };
  const red = f.failed.filter((n) => n !== DECISION_CHECK);
  if (red.length) return { status: 'failed', why: 'red checks: ' + red.join(', ') };
  if (f.changesRequested) return { status: 'answer', why: 'a reviewer asks for changes' };
  if (f.failed.length) return { status: 'answer', why: 'the decision sheet has an open box' };
  if (f.running) return { status: 'testing', why: f.running + (f.running > 1 ? ' checks run' : ' check runs') + ' on GitHub' };
  if (f.mergeable !== 'MERGEABLE') return { status: 'checking', why: 'GitHub still checks for conflicts' };
  // a push starts the checks a few seconds later: no checks is only normal in a repo with no CI
  if (!f.checks && r.repoHasChecks) return { status: 'checking', why: 'no check has started yet' };
  return { status: 'ready', why: (f.checks ? 'no conflict, checks green' : 'no conflict, this repo has no checks') + (f.draft ? ' · a draft: mark it ready first' : '') };
}

/**
 * Builds the merge queues of a group. `rows` has one object per open PR:
 * `{ project, slug, number, head, base, rank, waits, prUpdate, chatWaits, busy, line, facts, factsError }`, where `head`
 * and `base` are branch names, `rank` is the place in the sprints (a number), `waits` the `Waits for` texts of the plan,
 * `line` is 'run', 'wait' or null (the test line), and `facts` comes from merge-facts.mjs (null when not known).
 * `order` is the saved order of the conductor (`[{ project, pr }]`).
 *
 * A queue is one project and one target branch; a stacked PR is in the queue of its parent. The order inside a queue is
 * the conductor's order, then `rank`, then the PR number. It is a preference: a ready PR passes a PR that is not ready,
 * unless it needs that PR (it is stacked on it, its plan waits for it, or it holds its change by heldFiles()).
 *
 * Returns `[{ project, base, next, answer, prs: [{ project, slug, number, status, label, cls, why, head, after, red, sheet }] }]`.
 * `head` is the last commit, `after` the PR that must merge first (`{ project, number }` or null), `red` the names of the red
 * checks without the decision sheet, and `sheet` tells if the decision sheet has an open box. `next` is the
 * number of the first ready PR or null, `answer` the first PR that waits for the owner's answer or null. The queues
 * with a `next` come first, then those with an `answer`; else they keep the order of their first PR.
 */
export function mergeQueues(rows, order) {
  const id = (project, n) => project + '#' + n;
  const told = new Map((order || []).map((x, i) => [id(x.project, x.pr), i]));
  const at = (r) => told.get(id(r.project, r.number)) ?? Infinity;
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const list = [...rows].sort((a, b) => cmp(at(a), at(b)) || cmp(a.rank, b.rank) || a.number - b.number);
  const byHead = new Map(list.map((r) => [r.project + '/' + r.head, r])), bySlug = new Map(list.map((r) => [r.project + '/' + r.slug, r]));
  const parentOf = (r) => byHead.get(r.project + '/' + r.base) || null;
  // the target branch of a stacked PR is the one of its oldest parent
  const target = (r) => {
    const seen = new Set();
    let x = r;
    for (let p = parentOf(x); p && !seen.has(p); p = parentOf(x)) { seen.add(p); x = p; }
    return x.base;
  };
  const checks = new Set(list.filter((r) => r.facts && r.facts.checks).map((r) => r.project));
  const queues = new Map();
  for (const r of list) {
    const base = target(r), k = r.project + '/' + base;
    if (!queues.has(k)) queues.set(k, { project: r.project, base, rows: [] });
    queues.get(k).rows.push({ r, own: ownStatus({ ...r, repoHasChecks: checks.has(r.project) }) });
  }
  const closed = new Set([...queues.values()].flatMap((q) => q.rows).filter((x) => x.own.status === 'closed').map((x) => x.r));
  /** Gives `{ r, why }` of the open PR that must merge before `r`, or null. `before` are the earlier rows of its queue. */
  const needs = (r, before) => {
    const p = parentOf(r);
    if (p && p !== r && !closed.has(p)) return { r: p, why: 'it is stacked on it' };
    for (const w of r.waits || []) {
      const m = /^(\S+) (?:plan (\S+)|PR #(\d+)) merged$/.exec(w);
      const o = m && (m[2] ? bySlug.get(m[1] + '/' + m[2]) : list.find((x) => x.project === m[1] && x.number === +m[3]));
      if (o && o !== r && !closed.has(o)) return { r: o, why: 'its plan waits for it' };
    }
    // the last earlier PR that it holds: it holds the ones before that too
    for (const o of [...before].reverse()) {
      const n = !closed.has(o) && r.facts && o.facts ? heldFiles(o.facts.files, r.facts.files) : 0;
      if (n) return { r: o, why: 'it changes ' + n + ' of the same files' };
    }
    return null;
  };
  const out = [...queues.values()].map((q) => {
    const prs = q.rows.map(({ r, own }, i) => {
      let { status, why } = own, label = MERGE_STATUS[status].label;
      // the owner cannot use an answer or a merge now: the other PR comes first
      const n = status === 'ready' || status === 'answer' ? needs(r, q.rows.slice(0, i).map((x) => x.r)) : null;
      if (n && status === 'ready') {
        status = 'after';
        label = 'After ' + (n.r.project === r.project ? '' : n.r.project + ' ') + '#' + n.r.number;
        why = n.why;
      } else if (n) why += ' · after ' + id(n.r.project === r.project ? '' : n.r.project, n.r.number);
      return { project: r.project, slug: r.slug, number: r.number, status, label, cls: MERGE_STATUS[status].cls, why, held: !!n,
        head: (r.facts && r.facts.head) || r.commit || null, after: n ? { project: n.r.project, number: n.r.number } : null,
        red: ((r.facts && r.facts.failed) || []).filter((c) => c !== DECISION_CHECK), sheet: !!r.facts && r.facts.failed.includes(DECISION_CHECK) };
    });
    const first = (s) => (prs.find((x) => x.status === s && !x.held) || {}).number ?? null;
    return { project: q.project, base: q.base, next: first('ready'), answer: first('answer'), prs: prs.map(({ held, ...x }) => x) };
  });
  const weight = (q) => (q.next !== null ? 0 : q.answer !== null ? 1 : 2);
  return out.sort((a, b) => weight(a) - weight(b));
}

/**
 * Gives the place of each plan in the live sprints: a Map from `<project>/<slug>` to a number, first item first.
 * `sprints` is the `sprints` field of GET /api/ledger. A plan in no live sprint has no entry.
 */
export function sprintRanks(sprints) {
  const out = new Map();
  (sprints || []).filter((s) => s.status === 'active' || s.status === 'paused' || s.status === 'proposed').forEach((s, si) =>
    (s.tickets || []).forEach((t, ti) => (t.plans || []).forEach((p) => {
      const k = p.project + '/' + p.slug;
      if (!out.has(k)) out.set(k, si * 1000 + ti);
    })));
  return out;
}
