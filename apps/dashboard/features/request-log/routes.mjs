// The route module of the request log: GET /api/requests gives the totals per request name.
// The counting is in core/request-log.mjs. Guide: docs/plans-dashboard.md, "Request log".
import path from 'node:path';
import { REQUESTS, KEEP_DAYS } from '../../core/request-log.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const REQUEST_LOG_NEEDS = ['json', 'CENTRAL', 'holdsLock'];

const HOURS_MAX = KEEP_DAYS * 24;

/**
 * Makes the request log area of one server. Gives `{ routes, save }`. `save()` writes the new totals to
 * `<CENTRAL>/request-log/`, only in the dashboard that runs the watcher: a second dashboard keeps its own in memory.
 */
export function requestLogRoutes(ctx, log = REQUESTS) {
  const dir = path.join(ctx.CENTRAL, 'request-log');
  const save = () => {
    if (!ctx.holdsLock()) return;
    try { log.save(dir); } catch (e) { console.log('request log: ' + String(e.message || e)); }
  };
  return { save, routes: [
    { method: 'GET', path: '/api/requests', handler: async ({ res, url }) => {
      const raw = url.searchParams.get('hours') ?? '24';
      if (!/^\d{1,3}$/.test(raw) || +raw < 1 || +raw > HOURS_MAX) return ctx.json(res, 400, { error: 'hours must be 1 to ' + HOURS_MAX });
      return ctx.json(res, 200, { hours: +raw, rows: log.rows(dir, +raw) });
    } },
  ] };
}
