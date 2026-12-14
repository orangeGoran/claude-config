// The route module of the after-merge card: POST /api/after-merge, and the watcher hook that reads the steps of a
// merged PR. The server gives its functions in through the context (`server.mjs`, `CTX`).
// Guide: docs/plans-dashboard.md, "After-merge card".
import { MEMBER_ASSOCIATIONS } from '../../core/groups.mjs';
import { afterMergeSteps, loadAfterMerge, saveAfterMerge, addEntry, tickEntry, dropEntry } from './after-merge.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const AFTER_MERGE_NEEDS = ['json', 'gh', 'invalidateState'];

/**
 * Makes the after-merge area from the server context `ctx` (the keys of AFTER_MERGE_NEEDS).
 * Gives `{ routes, onMerged, openOf }`:
 * - `routes`: the row `POST /api/after-merge` ({ project, number, step, done }): it ticks one step; an entry whose
 *   steps are all done goes away. With { project, number, close: true } the entry goes away with its open steps.
 *   400 for a bad body, 404 for an unknown PR or step.
 * - `onMerged(proj, e)`: the watcher calls it for each `pr-merged` event `e`. It reads the PR from GitHub and, when the
 *   body has after-merge steps and its author has write access (MEMBER_ASSOCIATIONS), it stores one entry. A failed read stores nothing.
 * - `openOf(proj)`: the open entries of the project, for GET /api/state.
 */
export function afterMergeRoutes(ctx) {
  const onMerged = async (proj, e) => {
    if (!proj || !proj.stateDir || !Number.isInteger(e && e.number)) return false;
    if (loadAfterMerge(proj).some((x) => x.number === e.number)) return false;
    const r = await ctx.gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + e.number, '--jq',
      '{body, title, url: .html_url, mergedAt: .merged_at, assoc: .author_association}']);
    if (!r || !r.ok) return false;
    let pr;
    try { pr = JSON.parse(r.out); } catch { return false; }
    // GitHub text counts only from a person with write access (apps/dashboard/AGENTS.md)
    if (!pr || !pr.mergedAt || !MEMBER_ASSOCIATIONS.includes(pr.assoc)) return false;
    const next = addEntry(loadAfterMerge(proj), proj.name, { number: e.number, title: pr.title, url: pr.url, mergedAt: pr.mergedAt },
      afterMergeSteps(pr.body));
    if (!next) return false;
    saveAfterMerge(proj, next);
    ctx.invalidateState();
    return true;
  };

  const openOf = (proj) => (proj && proj.stateDir ? loadAfterMerge(proj) : []);

  const routes = [
    { method: 'POST', path: '/api/after-merge', handler: async ({ res, b, proj }) => {
      const close = b.close === true;
      if (!proj || !Number.isInteger(b.number) || (!close && (!Number.isInteger(b.step) || typeof b.done !== 'boolean')))
        return ctx.json(res, 400, { error: 'bad request' });
      const next = close ? dropEntry(loadAfterMerge(proj), b.number) : tickEntry(loadAfterMerge(proj), b.number, b.step, b.done);
      if (!next) return ctx.json(res, 404, { error: close ? 'no such PR' : 'no such step' });
      saveAfterMerge(proj, next);
      // the next GET /api/state reads the file again, so the card shows the change at once
      ctx.invalidateState();
      return ctx.json(res, 200, { ok: true, open: next.find((x) => x.number === b.number) || null });
    } },
  ];
  return { routes, onMerged, openOf };
}
