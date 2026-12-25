// The rules of the merge list of all groups: which plans wait for a PR, and the order of the PRs
// (docs/plans-dashboard.md, "The Groups page"). Pure: all-groups.mjs gives the data in.

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** Compares two items by project name, then by PR number. */
const byProject = (a, b) => byText(a.project, b.project) || a.pr.number - b.pr.number;
/** Gives the time of the PR of an item in ms; a PR with no time is the newest. */
const timeOf = (item) => Date.parse(item.pr.createdAt || '') || Infinity;
/** Compares two items: the older PR first, then byProject(). */
const byAge = (a, b) => (timeOf(a) === timeOf(b) ? byProject(a, b) : timeOf(a) < timeOf(b) ? -1 : 1);

/**
 * Gives the PRs that the `Waits for:` lines `waits` (parseWaitsFor(), or null) name, as `<project>#<number>`, each once.
 * A line names a project of `projects` by its name, or by a short name that only one project has. `prOfPlan(project,
 * slug)` gives the PR number of a plan or null. A line that names no known PR gives nothing.
 * Example: `web PR #9 merged` with the project `acme-web` (short name `web`) → `['acme-web#9']`.
 */
export function waitTargets(waits, projects, prOfPlan) {
  const nameOf = (ref) => {
    if (projects.some((p) => p.name === ref)) return ref;
    const shorts = projects.filter((p) => p.short && p.short === ref);
    return shorts.length === 1 ? shorts[0].name : null;
  };
  const out = new Set();
  for (const w of waits || []) {
    if (w.kind !== 'pr' && w.kind !== 'plan') continue;
    const project = nameOf(w.project);
    const number = project === null ? null : w.kind === 'pr' ? w.number : prOfPlan(project, w.slug);
    if (number) out.add(project + '#' + number);
  }
  return [...out];
}

/**
 * Gives the plans that wait for each PR: a Map of item id → `[{ project, slug, title }]`. An item is `{ id, refs, branch }`:
 * `refs` are its `<project>#<number>` names (more than one when two projects have the same repo), `branch` is its head
 * branch or null. A plan is `{ project, slug, title, pr, targets }`: `pr` is its PR `{ number, state, base }` or null, and
 * `targets` come from waitTargets(). A plan waits for a PR that it names, and for the PR whose head branch is the base of
 * its own open PR. A plan counts one time per PR and never waits for its own PR.
 */
export function waitersOf(items, plans) {
  const out = new Map();
  for (const item of items) {
    const refs = new Set(item.refs);
    const inRepo = new Set(item.refs.map((r) => r.slice(0, r.lastIndexOf('#'))));
    out.set(item.id, plans.filter((p) => {
      if (p.pr && refs.has(p.project + '#' + p.pr.number)) return false;
      return p.targets.some((t) => refs.has(t))
        || (!!item.branch && !!p.pr && p.pr.state === 'OPEN' && p.pr.base === item.branch && inRepo.has(p.project));
    }).map(({ project, slug, title }) => ({ project, slug, title })));
  }
  return out;
}

/**
 * Gives the items in the order of the merge list, each with `waiting` (its plans of `waiters`, waitersOf()) and `before`
 * (`{ project, number }` of a later PR that gives this PR its place, or null). An item also has `project` and `pr`
 * (`{ number, createdAt }`). `orders` are the saved orders `[{ project, pr }]` of the groups, in group order, and
 * `prOfPlan(project, slug)` gives the PR number of a plan or null.
 * A PR comes after the PR before it in a saved order, and after each PR that its own plan waits for; a rule that makes a
 * circle with an earlier rule is left out. Then the PR with the most waiting plans, its own or those of a PR after it, is
 * first; then its own count, the older PR, the project name and the number.
 * Example: the saved order A, B with 3 plans that wait for B, and C with 2 → A (`before` B), B, C.
 */
export function mergeOrder(items, waiters, orders, prOfPlan) {
  const byRef = new Map(items.flatMap((i) => i.refs.map((r) => [r, i])));
  const after = new Map(items.map((i) => [i, new Set()]));
  /** Gives all items that must come after `item`. */
  const later = (item) => {
    const seen = new Set(), todo = [...after.get(item)];
    while (todo.length) {
      const x = todo.pop();
      if (seen.has(x)) continue;
      seen.add(x);
      todo.push(...after.get(x));
    }
    return seen;
  };
  const rule = (first, second) => { if (first !== second && !later(second).has(first)) after.get(first).add(second); };

  for (const order of orders) {
    const known = [...new Set(order.map((o) => byRef.get(o.project + '#' + o.pr)).filter(Boolean))];
    for (let i = 1; i < known.length; i++) rule(known[i - 1], known[i]);
  }
  const waits = [];
  for (const first of items)
    for (const w of waiters.get(first.id) || []) {
      // by the PR and not by the plan: the row can belong to another project with the same repo
      const second = byRef.get(w.project + '#' + prOfPlan(w.project, w.slug));
      if (second) waits.push([first, second]);
    }
  waits.sort((a, b) => byProject(a[0], b[0]) || byProject(a[1], b[1]));
  for (const [first, second] of waits) rule(first, second);

  const own = (item) => (waiters.get(item.id) || []).length;
  const ranked = new Map(items.map((item) => {
    // the PR that gives the weight: the item itself, or the oldest later PR with more waiting plans
    const top = [...later(item)].sort((a, b) => own(b) - own(a) || byAge(a, b))[0];
    return [item, top && own(top) > own(item) ? { weight: own(top), before: { project: top.project, number: top.pr.number } } : { weight: own(item), before: null }];
  }));

  const out = [], left = new Set(items);
  while (left.size) {
    const held = new Set([...left].flatMap((i) => [...after.get(i)]));
    const [next] = [...left].filter((i) => !held.has(i))
      .sort((a, b) => ranked.get(b).weight - ranked.get(a).weight || own(b) - own(a) || byAge(a, b));
    left.delete(next);
    out.push({ ...next, waiting: waiters.get(next.id) || [], before: ranked.get(next).before });
  }
  return out;
}
