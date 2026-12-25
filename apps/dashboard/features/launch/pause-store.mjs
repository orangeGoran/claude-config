// The store of ⏸ Pause all: the pause switch of the launch gate and the stopped runs that the launch line starts again
// (the runs of ▶ Resume all, and the blocked runs that the conductor resumes).
// The switch lives in the launch feature, because the gate reads it; the action lives in features/pause-all/.
// Guide: docs/plans-dashboard.md, "Pause all runs".
import path from 'node:path';

/** The reason of the closed gate while the owner paused all runs. */
export const PAUSED_REASON = 'all pipeline runs are paused by you';

/**
 * Makes the store from the server context `ctx`. The file is `<CENTRAL>/pause-all.json`:
 * `{ paused, at, runs: [{ project, slug }] }`. Each call reads the file, so all dashboards see the same switch. Gives:
 * - `load()`: the file with safe values (`runs` keeps only items with a project and a slug).
 * - `reason()`: PAUSED_REASON while paused, else null.
 * - `set(paused)`: writes the switch and keeps `runs`.
 * - `add(project, slug)` and `forget(project, slug)`: change `runs`; an item is in it at most once.
 * Example: `set(true); add('shop-api', 'a')` → `{ paused: true, at: <ms>, runs: [{ project: 'shop-api', slug: 'a' }] }`.
 */
export function pauseStore(ctx) {
  const PAUSE_FILE = path.join(ctx.CENTRAL, 'pause-all.json');
  const load = () => {
    const o = ctx.loadJson(PAUSE_FILE, null) || {};
    return {
      paused: o.paused === true, at: typeof o.at === 'number' ? o.at : null,
      runs: (Array.isArray(o.runs) ? o.runs : [])
        .filter((r) => r && typeof r.project === 'string' && r.project && typeof r.slug === 'string' && r.slug)
        .map(({ project, slug }) => ({ project, slug })),
    };
  };
  const without = (runs, project, slug) => runs.filter((r) => !(r.project === project && r.slug === slug));
  const save = (o) => ctx.writeJsonFile(PAUSE_FILE, o);
  return {
    load,
    reason: () => (load().paused ? PAUSED_REASON : null),
    set: (paused) => save({ ...load(), paused: paused === true, at: Date.now() }),
    add: (project, slug) => { const o = load(); save({ ...o, runs: [...without(o.runs, project, slug), { project, slug }] }); },
    forget: (project, slug) => {
      const o = load(), runs = without(o.runs, project, slug);
      if (runs.length !== o.runs.length) save({ ...o, runs });
    },
  };
}
