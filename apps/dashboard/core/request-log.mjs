// The request log: counts each request that this server answers, each request that it sends, and each git, gh and
// process-list command that it starts, with the time and the result. It keeps totals per hour, never a single request:
// no query, no body, no repo, no branch and no token goes into a name. Guide: docs/plans-dashboard.md, "Request log".
import dc from 'node:diagnostics_channel';
import path from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';

/** The number of days that a day file is kept. */
export const KEEP_DAYS = 7;
/** A request that takes this long (ms) or more counts as slow. */
export const SLOW_MS = 1000;
const HOUR_MS = 3600000;
/** The requests that stay open until there is news: a long time is normal for them. */
const STAYS_OPEN = new Set(['/api/chat/events', '/worker/next']);
const OPEN_MARK = ' (stays open)';
const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.json$/;

/** Gives the UTC hour of `ms` as the key of its totals, for example `2026-12-26T09`. */
const hourOf = (ms) => new Date(ms).toISOString().slice(0, 13);

/** Gives the name of an answered request: the path of an API or worker request, one name for all the rest. */
export function inName(method, url, status) {
  const p = String(url || '').split('?')[0];
  if (!/^\/(api|worker)\//.test(p)) return method + ' (page files and reports)';
  return status === 404 ? method + ' (not found)' : method + ' ' + p + (STAYS_OPEN.has(p) ? OPEN_MARK : '');
}

/** Gives the name of a git command: `git` and its subcommand, without paths and options. */
export function gitName(args) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-C' || args[i] === '-c') i++;
    else if (!args[i].startsWith('-')) return 'git ' + args[i];
  }
  return 'git';
}

/** Gives the name of a gh command: the API path with no repo and no number, or the two command words. */
export function ghName(args) {
  if (args[0] !== 'api') return 'gh ' + args.slice(0, 2).filter((a) => /^[a-z-]+$/.test(a)).join(' ');
  if (args.includes('graphql')) return 'gh api graphql';
  const m = args.map((a) => /^repos\/(?:\{owner\}|[^/]+)\/(?:\{repo\}|[^/]+)\/([^?]+)/.exec(a)).find(Boolean);
  if (!m) return 'gh api';
  const parts = m[1].split('/').map((s) => (/^\d+$/.test(s) ? '<n>' : s));
  // only a number is followed by a fixed word; a branch, a sha or a file name is left out
  const known = parts[1] === '<n>' ? parts.slice(0, 3) : parts.slice(0, 1);
  const at = args.findIndex((a) => a === '-X' || a === '--method');
  return 'gh api ' + (at >= 0 ? args[at + 1] + ' ' : '') + known.join('/');
}

/** Adds the totals `b` to the totals `a` of one name and gives `a`. */
const add = (a, b) => {
  a.n += b.n; a.ms += b.ms; a.max = Math.max(a.max, b.max); a.slow += b.slow; a.bad += b.bad;
  for (const [s, n] of Object.entries(b.status)) a.status[s] = (a.status[s] || 0) + n;
  return a;
};
const empty = () => ({ n: 0, ms: 0, max: 0, slow: 0, bad: 0, status: {} });
const merge = (into, hours) => {
  for (const [hour, rows] of Object.entries(hours || {})) {
    const h = into[hour] || (into[hour] = {});
    for (const [key, row] of Object.entries(rows)) add(h[key] || (h[key] = empty()), row);
  }
  return into;
};
const readDay = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')).hours || {}; } catch { return {}; } };

/**
 * Makes one request log. `now` gives the time in ms. Gives:
 * - `note(kind, name, ms, status, bad)`: adds one finished request; `kind` is `in`, `out`, `run` or `server`.
 * - `timed(kind, name)`: starts the clock and gives `(status, bad)`, which adds the request one time.
 * - `save(dir)`: adds the new totals to the day files `<dir>/<YYYY-MM-DD>.json` (UTC) and deletes the files older than KEEP_DAYS.
 * - `rows(dir, hours)`: the totals of the last `hours` hours as rows, the largest total time first.
 */
export function requestLog({ now = Date.now } = {}) {
  let fresh = {};   // hour -> `<kind> <name>` -> totals, not saved yet
  const note = (kind, name, ms, status, bad = false) => {
    const h = fresh[hourOf(now())] || (fresh[hourOf(now())] = {});
    add(h[kind + ' ' + name] || (h[kind + ' ' + name] = empty()),
      { n: 1, ms, max: ms, slow: ms >= SLOW_MS && !name.endsWith(OPEN_MARK) ? 1 : 0, bad: bad ? 1 : 0, status: { [String(status)]: 1 } });
  };
  const timed = (kind, name) => {
    const at = performance.now();
    let done = false;
    return (status, bad) => { if (done) return; done = true; note(kind, name, performance.now() - at, status, bad); };
  };
  const save = (dir) => {
    const days = {};
    for (const [hour, rows] of Object.entries(fresh)) (days[hour.slice(0, 10)] || (days[hour.slice(0, 10)] = {}))[hour] = rows;
    mkdirSync(dir, { recursive: true });
    for (const [day, hours] of Object.entries(days)) {
      const file = path.join(dir, day + '.json'), tmp = file + '.' + process.pid + '.tmp';
      writeFileSync(tmp, JSON.stringify({ hours: merge(readDay(file), hours) }) + '\n');
      renameSync(tmp, file);
      // only the totals of a written file leave memory
      for (const hour of Object.keys(hours)) delete fresh[hour];
    }
    const first = new Date(now() - KEEP_DAYS * 24 * HOUR_MS).toISOString().slice(0, 10);
    for (const f of readdirSync(dir)) if (DAY_FILE.test(f) && f.slice(0, 10) < first) unlinkSync(path.join(dir, f));
  };
  const rows = (dir, hours) => {
    const from = hourOf(now() - (hours - 1) * HOUR_MS), all = {};
    let files = [];
    try { files = readdirSync(dir).filter((f) => DAY_FILE.test(f) && f.slice(0, 10) >= from.slice(0, 10)); } catch {}
    for (const f of files) merge(all, readDay(path.join(dir, f)));
    merge(all, fresh);
    const sum = {};
    for (const [hour, set] of Object.entries(all)) if (hour >= from) merge(sum, { all: set });
    return Object.entries(sum.all || {}).map(([key, r]) => {
      const at = key.indexOf(' ');
      return { kind: key.slice(0, at), name: key.slice(at + 1), count: r.n, avgMs: Math.round(r.ms / r.n), maxMs: Math.round(r.max),
        totalMs: Math.round(r.ms), slow: r.slow, bad: r.bad, status: r.status };
    }).sort((a, b) => b.totalMs - a.totalMs);
  };
  return { note, timed, save, rows };
}

/** The one request log of this process: the server's git, gh and process-list calls add to it. */
export const REQUESTS = requestLog();

/** Gives the callback `cb` of an execFile() call, which also adds the command `name` to the request log. */
export const counted = (name, cb) => {
  const end = REQUESTS.timed('run', name);
  return (err, ...rest) => { end(err ? err.code ?? err.signal ?? 'error' : 0, !!err); return cb(err, ...rest); };
};

/**
 * Starts to count for `log` the requests that the http servers of this process answer and the requests that it sends,
 * through the diagnostics channels of Node. Each minute it notes the longest time that the server could not answer.
 * Gives a function that stops it.
 */
export function watchRequests(log = REQUESTS) {
  const subs = [], open = new WeakMap();
  const on = (name, fn) => { const f = (m) => { try { fn(m); } catch {} }; dc.subscribe(name, f); subs.push([name, f]); };
  on('http.server.request.start', ({ request, response }) => {
    const at = performance.now();
    response.once('close', () => log.note('in', inName(request.method, request.url, response.statusCode), performance.now() - at,
      response.writableFinished ? response.statusCode : 'cut off', response.writableFinished && response.statusCode >= 400));
  });
  const start = (request, host) => open.set(request, { end: log.timed('out', request.method + ' ' + host), status: 'error' });
  on('undici:request:create', ({ request }) => start(request, new URL(request.origin).host));
  on('undici:request:headers', ({ request, response }) => { open.get(request).status = response.statusCode; });
  on('undici:request:trailers', ({ request }) => { const o = open.get(request); o.end(o.status, o.status >= 400); });
  on('undici:request:error', ({ request }) => open.get(request).end('error', true));
  on('http.client.request.start', ({ request }) => {
    start(request, String(request.getHeader('host') || 'unknown'));
    request.once('close', () => open.get(request).end('error', true));
  });
  on('http.client.response.finish', ({ request, response }) => open.get(request).end(response.statusCode, response.statusCode >= 400));
  const delay = monitorEventLoopDelay({ resolution: 20 });
  delay.enable();
  const timer = setInterval(() => { log.note('server', 'longest block of the minute', delay.max / 1e6, 'ok'); delay.reset(); }, 60000);
  timer.unref();
  return () => { clearInterval(timer); delay.disable(); for (const [name, f] of subs) dc.unsubscribe(name, f); };
}
