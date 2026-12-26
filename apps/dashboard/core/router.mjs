// Pure helpers of the route table (server.mjs, `ROUTES`) and of the server context of the route modules (`CTX`).
// No imports and no side effects: the server gives the table in, the tests check the result.
// A row is `{ method, path, handler }`: `method` is 'GET', 'POST' or '*' (any method), `path` is the exact path.

/** The methods that a row of the route table can have. '*' matches every method. */
export const ROUTE_METHODS = ['GET', 'POST', '*'];

/**
 * Gives the first row of `routes` whose `path` is equal to `pathname` and whose `method` is '*' or equal to `method`.
 * The match is exact: no prefix, no trailing-slash match, no pattern. Returns null when no row matches.
 */
export function findRoute(routes, method, pathname) {
  for (const r of routes) {
    if (r.path === pathname && (r.method === '*' || r.method === method)) return r;
  }
  return null;
}

/** Gives true when the query of `url` (a URL) has `stale=1`: the caller takes the last finished state build. */
export const staleOk = (url) => url.searchParams.get('stale') === '1';

/**
 * Gives the problems of a route table as an array of texts. The array is empty when the table is good.
 * A problem is: a method that is not in ROUTE_METHODS; a path that is not a string that starts with '/';
 * a handler that is not a function; two rows with the same method and path; a '*' row and another row with
 * the same path (with both, the answer would depend on the row order).
 */
export function routeProblems(routes) {
  const out = [];
  const seen = new Map(); // path -> the methods of the earlier rows
  for (const [i, r] of routes.entries()) {
    const where = 'row ' + i + ' (' + String(r?.method) + ' ' + String(r?.path) + ')';
    if (!ROUTE_METHODS.includes(r?.method)) out.push(where + ': method is not one of ' + ROUTE_METHODS.join(', '));
    if (typeof r?.path !== 'string' || !r.path.startsWith('/')) out.push(where + ': path does not start with /');
    if (typeof r?.handler !== 'function') out.push(where + ': handler is not a function');
    if (typeof r?.path !== 'string') continue;
    const before = seen.get(r.path) || [];
    if (before.includes(r.method)) out.push(where + ': the same method and path as an earlier row');
    else if (before.length && (r.method === '*' || before.includes('*'))) out.push(where + ': a * row and another row have the same path');
    before.push(r.method);
    seen.set(r.path, before);
  }
  return out;
}

/**
 * Gives the problems of a server context (`CTX` in server.mjs) for one route module as an array of texts.
 * A problem is `<area> needs <key>` for each key of `needs` whose value in `ctx` is `undefined`, in the order of
 * `needs`, each key once. A key with the value `null`, `0` or `''` is present. When `ctx` is not an object, the one
 * problem is `<area> has no context`. The array is empty when every key is present.
 */
export function contextProblems(ctx, needs, area) {
  if (!ctx || typeof ctx !== 'object') return [area + ' has no context'];
  const out = [];
  for (const k of new Set(needs)) if (ctx[k] === undefined) out.push(area + ' needs ' + k);
  return out;
}
