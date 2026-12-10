// The route module of the fast-lane switch: POST /api/fast-lane.
// The server gives its functions in through the context (`server.mjs`, `CTX`).
// Guide: docs/plans-dashboard.md, "Pipeline modes and run reports".
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { planLane } from '../fast-lane.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const FAST_LANE_NEEDS = ['json', 'planPost', 'loadMeta', 'saveMeta'];

/**
 * Makes the fast-lane area of one server from the server context `ctx` (the keys of FAST_LANE_NEEDS).
 * Gives `{ routes, setFastLane }`: `routes` holds the one row `POST /api/fast-lane` for `ROUTES`.
 * `setFastLane(proj, slug, lane)` stores the owner's pick and gives `[code, body]`:
 * - `full` on a fast plan writes `lane: "full"` in the plan's plan-meta.json entry; `full` on a plan that is not fast writes nothing.
 * - `fast` removes the `lane` key (an entry with no other key is removed); a plan whose lane line is not `fast` gives 409.
 * - 400 for a project with no pipeline or a lane that is not `fast` or `full`; 404 when the plan file does not exist.
 */
export function fastLaneRoutes(ctx) {
  const setFastLane = (proj, slug, lane) => {
    if (!proj.hasPipeline) return [400, { error: 'not a pipeline project' }];
    if (lane !== 'fast' && lane !== 'full') return [400, { error: 'bad request' }];
    let text;
    try { text = readFileSync(path.join(proj.plansDir, slug + '.md'), 'utf8'); } catch { return [404, { error: 'no plan' }]; }
    const own = planLane(text);
    if (lane === 'fast' && own?.value !== 'fast')
      return [409, { ok: false, output: "The plan's lane line is not fast: " + (own?.text || 'none') + '.' }];
    // a full plan is full already: a stored pick would stay after the plan is planned again as fast
    if (lane === 'full' && own?.value !== 'fast') return [200, { ok: true, lane: 'full' }];
    const m = ctx.loadMeta(proj), cur = m[slug];
    let changed = false;
    if (lane === 'full') {
      if (cur?.lane !== 'full') { m[slug] = { ...(cur || {}), lane: 'full' }; changed = true; }
    } else if (cur && 'lane' in cur) {
      const { lane: _, ...rest } = cur;
      if (Object.keys(rest).length) m[slug] = rest; else delete m[slug];
      changed = true;
    }
    if (changed) ctx.saveMeta(proj, m);
    return [200, { ok: true, lane }];
  };

  const routes = [
    { method: 'POST', path: '/api/fast-lane', handler: ctx.planPost(async ({ res, b, proj }) => {
      const [code, body] = setFastLane(proj, b.slug, b.lane);
      return ctx.json(res, code, body);
    }) },
  ];
  return { routes, setFastLane };
}
