// The view of all project groups: the slots, the sprints and the blocked plans of each group, and one merge list of the
// PRs that wait for the owner (docs/plans-dashboard.md, "The Groups page"). Pure: routes.mjs reads the data and serves it.
import { planRows, repoOf } from '../../core/groups.mjs';
import { runningCount, CRASH_FREE_MS } from '../../core/watch.mjs';
import { slotWaiting } from '../../page/js/slot-wait.js';
import { hasRun, planState, poPlans } from './epics.mjs';
import { waitTargets, waitersOf, mergeOrder } from './merge-list.mjs';

// the results of a merge-back walk that have an open PR (features/sprints/merge-back.mjs)
const BACK_OPEN = ['open', 'opened'];
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const idOf = (project, slug) => project + '/' + slug;

/**
 * Gives the PRs that wait for the owner's merge, each PR one time: the open PRs of plans with the step `needs-you`, the
 * merge-back PRs of ended sprints, and the PRs of a bootstrap upgrade to the templates of now. `x` has the fields of
 * allGroupsView(), plus `rows` (`{ row, plan }`), `groupOf` and `refsOf`.
 */
function mergeItems({ projects, state, sprints, rows, groupOf, refsOf, prOfBranch, branchOf }) {
  const found = [];
  const add = (item) => found.push({ id: item.pr.url, refs: refsOf(item.project, item.pr.number), group: groupOf(item.project), ...item });

  for (const { row, plan } of rows) {
    if (row.archived || row.parent || row.step !== 'needs-you' || !row.pr || row.pr.state !== 'OPEN') continue;
    add({ kind: 'plan', project: row.project, slug: row.slug, title: row.title || row.slug, branch: branchOf(row.project, row.pr.number),
      pr: { number: row.pr.number, url: row.pr.url, createdAt: plan.pr.createdAt || null } });
  }
  const backs = [...sprints.values()].flatMap((list) => list || [])
    .flatMap((s) => ((s.mergeBack && s.mergeBack.repos) || []).map((r) => ({ ...r, sprint: s.name })));
  for (const r of backs) {
    if (!BACK_OPEN.includes(r.result) || !r.number || !r.url) continue;
    const last = prOfBranch(r.project, 'sprint/' + r.sprint);
    const pr = last && last.number === r.number ? last : null;
    if (pr && pr.state !== 'OPEN') continue;
    add({ kind: 'sprint', project: r.project, slug: null, title: (pr && pr.title) || 'Merge-back of sprint ' + r.sprint, branch: null,
      pr: { number: r.number, url: r.url, createdAt: (pr && pr.createdAt) || null } });
  }
  for (const proj of state) {
    const run = proj.bootstrapRun, chat = proj.upgradeChat;
    // a PR of older templates must be replaced, not merged (bootstrapRunChip() of features/settings/panel.js)
    if (!run || run.state !== 'pr' || !run.pr || run.prState !== 'OPEN' || !proj.bootstrapHash || run.hash !== proj.bootstrapHash) continue;
    const last = run.branch ? prOfBranch(proj.name, run.branch) : null;
    const pr = last && last.number === run.pr.number ? last : null;
    add({ kind: 'upgrade', project: proj.name, slug: chat && !chat.archived && chat.hash === run.hash ? chat.slug : null,
      title: (pr && pr.title) || 'Bootstrap upgrade', branch: null,
      pr: { number: run.pr.number, url: run.pr.url, createdAt: (pr && pr.createdAt) || null } });
  }
  // the first project of the registry owns a PR that two projects have, also when its row is of another kind
  const order = new Map(projects.map((p, i) => [p.name, i]));
  const place = (x) => order.get(x.project) ?? projects.length;
  const items = new Map();
  for (const item of found.sort((a, b) => place(a) - place(b))) if (!items.has(item.id)) items.set(item.id, item);
  return [...items.values()];
}

/**
 * Gives the answer of GET /api/all-groups: `{ at, maxRuns, epics, groups, merge, prErrors }`.
 * - `projects` are the resolveProject() objects of the registry, `state` the projects of the state body, `epics` the
 *   answer of GET /api/epics, `shares` the answer of GET /api/group-shares, `questions` the PO question items.
 * - `sprints` is a Map group → the sprintsState() list, or null when it cannot be read; `brief` is sprintBrief().
 * - `orders` is a Map group → the saved merge order `[{ project, pr }]`.
 * - `waitsOf(project, slug)` gives the parsed `Waits for:` lines of a plan file or null, `prOfBranch(project, branch)` the
 *   PR of a branch or null, `branchOf(project, number)` the head branch of a PR or null, and `poHold(project, slug)` tells
 *   if a plan file has a bullet for the PO.
 * The used slots of a group are its plans that run now by the rule of the launch gate (runningCount(), CRASH_FREE_MS).
 * Example: `acme` with one live plan and 2 slots → `{ group: 'acme', owned: 2, used: 1, … }`.
 */
export function allGroupsView({ projects, state, epics, shares, sprints, brief, orders, waitsOf, prOfBranch, branchOf, questions, poHold, now, staleMs }) {
  const groups = new Map(projects.map((p) => [p.name, p.group || '']));
  const groupOf = (project) => groups.get(project) ?? '';
  const repos = new Map(projects.map((p) => [p.name, (repoOf(p.issuesUrl) || '').toLowerCase()]));
  /** Gives the `<project>#<number>` names of a PR: one for each project with the same repo. */
  const refsOf = (project, number) => {
    const repo = repos.get(project);
    const same = repo ? projects.map((p) => p.name).filter((n) => repos.get(n) === repo) : [project];
    return same.map((n) => n + '#' + number);
  };

  const raw = new Map();
  for (const proj of state) for (const p of proj.plans || []) raw.set(idOf(proj.name, p.slug), { ...p, hasPipeline: proj.hasPipeline });
  const rows = planRows(state, now, staleMs).map((row) => ({ row, plan: raw.get(idOf(row.project, row.slug)) }));
  const short = ({ row }) => ({ project: row.project, slug: row.slug, title: row.title || row.slug });

  // the merge list
  const items = mergeItems({ projects, state, sprints, rows, groupOf, refsOf, prOfBranch, branchOf });
  const prOfPlan = (project, slug) => raw.get(idOf(project, slug))?.pr?.number || null;
  const left = rows.filter(({ row }) => !row.archived && !row.parent && row.step !== 'done');
  const waiters = waitersOf(items, items.length ? left.map((x) => ({ ...short(x), pr: x.plan.pr || null,
    targets: waitTargets(waitsOf(x.row.project, x.row.slug), projects, prOfPlan) })) : []);

  // the groups of the slot shares first, in their order, then the groups with no pipeline project
  const owned = new Map(shares.groups.map((g) => [g.group, g.slots]));
  const others = [...new Set(groups.values())].filter((g) => !owned.has(g)).sort((a, b) => (!a - !b) || byText(a, b));
  const names = [...owned.keys(), ...others];
  const saved = names.map((g) => (orders.get(g) || []).filter((o) => groups.has(o.project) && groupOf(o.project) === g));

  const asked = poPlans(questions);
  /** Gives the reason why a plan is blocked, or null. A plan that only did not start is not blocked. */
  const blockedWhy = ({ row, plan }) => {
    const po = asked.has(idOf(row.project, row.slug));
    const hold = !hasRun(plan) && !!poHold(row.project, row.slug);
    if (row.step === 'planned' && !slotWaiting(plan) && !po && !hold) return null;
    const s = planState(plan, row.step, { po, poHold: hold });
    return s.state === 'waits' ? s.reason : null;
  };

  return {
    at: now, maxRuns: shares.maxRuns, epics,
    groups: names.map((group) => {
      const running = rows.filter(({ row, plan }) => groupOf(row.project) === group && !row.archived && runningCount([plan], now, CRASH_FREE_MS) === 1).map(short);
      const list = sprints.get(group);
      return {
        group, owned: owned.has(group) ? owned.get(group) : null, used: running.length,
        sprints: (list || []).map(brief), sprintError: list === null,
        running,
        blocked: left.filter(({ row }) => groupOf(row.project) === group)
          .map((x) => ({ ...short(x), reason: blockedWhy(x) })).filter((x) => x.reason !== null),
      };
    }),
    merge: mergeOrder(items, waiters, saved, prOfPlan).map(({ kind, project, group, slug, title, pr, waiting, before }) => ({ kind, project, group, slug, title, pr, waiting, before })),
    prErrors: state.filter((p) => p.prError).map((p) => ({ project: p.name, error: p.prError })),
  };
}
