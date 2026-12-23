// The worker port of the test workers: its own listener on the bind address of workers.json (a Tailscale or loopback
// address). Every request needs the token; the access rule is the token, not the Host check of the main port.
// Guide: docs/plans-dashboard.md, "Test workers".
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { shaOk, SNAP_WANT_MAX } from '../../../test-worker/snapshot-format.mjs';

/** The largest body of POST /worker/beat and /worker/done: 12 MB (4 MB of output after JSON escaping). */
export const BODY_MAX = 12 * 1024 * 1024;
/** The worker name rule (the `name` of `GET /worker/next`). The worker switch of routes.mjs uses the same rule. */
export const NAME_RE = /^[A-Za-z0-9._-]{1,40}$/;
const ID_RE = /^[0-9]+-[0-9]+-[0-9]+$/;
const CAP_RE = /^[a-z]{1,20}$/;
/** The `worker` query of a poll: the random id of a worker home (a lower-case UUID, workerId() of apps/test-worker/worker-id.mjs). */
const WORKER_ID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Reads the `caps` query: a comma list of at most 8 words of `^[a-z]{1,20}$`. Gives the list ([] when missing), or null when bad. */
export function capsOf(raw) {
  if (raw === null || raw === '') return [];
  const words = raw.split(',');
  if (words.length > 8 || !words.every((w) => CAP_RE.test(w))) return null;
  return words;
}

/** The failed update steps that a worker can send (pullCode() of apps/test-worker/update.mjs). */
export const UPDATE_STEPS = Object.freeze(['branch', 'fetch', 'merge', 'check']);

/** Reads one whole number of `params` in `min`–`max`; gives null when it is missing or bad. */
const wholeIn = (params, key, min, max) => {
  const raw = params.get(key);
  if (raw === null || !/^\d{1,16}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= min && n <= max ? n : null;
};

/**
 * Reads the speed score of a poll query: `speed` (1–3600000 ms), `speedAt` (0 to `now` + 60000) and `speedV`
 * (1–1000), all whole numbers. Gives `{ ms, at, v }`, or null when one is missing or bad (the rule of `readScore()`
 * of apps/test-worker/bench.mjs).
 */
export function speedOf(params, now = Date.now()) {
  const ms = wholeIn(params, 'speed', 1, 3600000);
  const at = wholeIn(params, 'speedAt', 0, now + 60000);
  const v = wholeIn(params, 'speedV', 1, 1000);
  return ms === null || at === null || v === null ? null : { ms, at, v };
}

/** Gives true when the Authorization header is `Bearer <token>` (constant-time compare; another length is a refusal). */
function tokenOk(req, token) {
  const h = String(req.headers.authorization || '');
  if (!h.startsWith('Bearer ')) return false;
  const got = Buffer.from(h.slice(7));
  const want = Buffer.from(token);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Reads a JSON body of at most BODY_MAX bytes. Gives the value, `{ tooBig: true }` or `{ bad: true }`. */
function readJson(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let over = false;
    req.on('data', (c) => {
      if (over) return;
      size += c.length;
      if (size > BODY_MAX) { over = true; chunks.length = 0; return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (over) return resolve({ tooBig: true });
      try { resolve({ value: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); } catch { resolve({ bad: true }); }
    });
    req.on('error', () => resolve({ bad: true }));
  });
}

const send = (res, code, obj) => {
  if (res.headersSent || res.destroyed) return;
  const body = obj === undefined ? '' : JSON.stringify(obj);
  res.writeHead(code, obj === undefined ? {} : { 'content-type': 'application/json' });
  res.end(body);
};

/** The HTTP code of a book answer of beat or done. */
const codeOf = (r) => (r === 'ok' ? 200 : r === 'gone' ? 410 : 404);

/** The HTTP code of a snapshot list that is not ready. */
const LIST_CODES = { building: 202, 'too big': 413, failed: 422 };
/** The HTTP code of a files batch with an error. */
const BATCH_CODES = { changed: 409, bad: 400, unknown: 404 };

/** Tells if `want` is a list of 1 to SNAP_WANT_MAX different SHA-256 values. */
const wantOk = (want) => Array.isArray(want) && want.length >= 1 && want.length <= SNAP_WANT_MAX
  && want.every(shaOk) && new Set(want).size === want.length;

/**
 * Answers `GET /worker/manifest` and `POST /worker/files` (see startWorkerPort()). An error gives a 500 with a fixed text.
 * The list gets the kind of the job (`only`: a run with submodule edits), so the two kinds share no list.
 */
async function snapshotRoute(req, res, url, { book, snaps }) {
  try {
    const name = url.searchParams.get('name') || '';
    const id = url.searchParams.get('id') || '';
    if (!NAME_RE.test(name) || !ID_RE.test(id)) { req.resume(); return send(res, 400, { error: 'bad query' }); }
    let want = null;
    if (req.method === 'POST') {
      const r = await readJson(req);
      if (r.tooBig) return send(res, 413, { error: 'too big' });
      want = r.value?.want;
      if (r.bad || !wantOk(want)) return send(res, 400, { error: 'bad body' });
    }
    const job = book.snapshotOf(name, id);
    // no drop of the list here: 'gone' is also the answer to another worker's name, and the end of a job drops its list
    if (typeof job === 'string') return send(res, codeOf(job), { state: job });
    if (want) {
      const b = await snaps.batch(id, want);
      if (!b.gz) return send(res, BATCH_CODES[b.error], { state: b.error });
      if (res.headersSent || res.destroyed) return undefined;
      res.writeHead(200, { 'content-type': 'application/gzip', 'content-length': b.gz.length });
      return res.end(b.gz);
    }
    const { state, ...list } = snaps.manifest(id, job.root, job.only);
    return state === 'ready' ? send(res, 200, list) : send(res, LIST_CODES[state], { state });
  } catch {
    // no error text: it can hold a path of this computer
    return send(res, 500, { error: 'snapshot error' });
  }
}

/**
 * Starts the worker port on `bind`:`port`. Every request needs `Authorization: Bearer <token>`, else 401.
 * - `GET /worker/next?name=&budget=&os=&caps=` notes the worker (`book.seen()`), then waits on `book.wait()` for up to
 *   `pollMs`: 200 with the job, or 204. A closed request socket drops the poll. A bad query gives 400.
 *   `ver` (40 hex) is the commit of the worker code and `updateError` the failed step of its last update (UPDATE_STEPS); a
 *   bad one is null. A 200 can also be `{ update: true }`: the worker pulls its code and starts again.
 *   The optional `speed`, `speedAt` and `speedV` give the worker's speed score (`speedOf()`); a bad score is null, not a 400.
 *   The optional `worker` is the id of the worker (a lower-case UUID, else 400): while another worker with an id has the
 *   name, the answer is 409 `{ error: 'name in use' }` and the poll of the other worker stays. No `worker`: an old worker.
 * - `GET /worker/patch?id=&name=` gives the patch of a handed or running job of that worker (a download is a receipt): 200 with the bytes
 *   (`application/octet-stream`), 410 (gone), 404 (unknown) or 400 (a bad name or id).
 * - With `snaps` (`makeSnaps()` of snapshot.mjs; without it these two paths give 404), for a handed or running snapshot
 *   job of that worker (a call is a receipt), else 410 (gone) or 404 (unknown); 400 for a bad name or id, 500
 *   `{ error: 'snapshot error' }` for an error inside:
 *   `GET /worker/manifest?id=&name=` gives the file list: 200 `{ bytes, subs, files }`, 202 while it is built, 413 (a
 *   file is too big) or 422 (the list failed).
 *   `POST /worker/files?id=&name=` with `{ want: [<sha256>, …] }` (1 to SNAP_WANT_MAX different values of the list) gives
 *   200 `application/gzip` with the records of the first files of `want`, 409 (a file changed) or 400 (a bad `want`).
 * - `POST /worker/beat` and `POST /worker/done` with `{ id, … }`: 200, 410 (gone) or 404 (unknown); a body over 12 MB
 *   gives 413, a bad body 400. A beat body may hold the job `status` (`{ id, status }`); the book checks it, and a bad
 *   status never changes the answer.
 * - Any other path gives 404.
 * `log` gets one line per listen error. Gives `{ ready, close() }`: `ready` resolves on `listening` and rejects on a
 * listen error; `close()` gives a promise that resolves when the server closed.
 */
export function startWorkerPort({ bind, port, token, book, snaps = null, log = console.log, pollMs = 50000 }) {
  const server = http.createServer(async (req, res) => {
    if (!tokenOk(req, token)) { req.resume(); return send(res, 401, { error: 'token' }); }
    const url = new URL(req.url, 'http://worker.invalid');
    if (req.method === 'GET' && url.pathname === '/worker/next') {
      const name = url.searchParams.get('name') || '';
      const budget = Number(url.searchParams.get('budget'));
      const os = (url.searchParams.get('os') || '').slice(0, 40);
      const caps = capsOf(url.searchParams.get('caps'));
      const id = url.searchParams.get('worker');
      if (!NAME_RE.test(name) || !Number.isInteger(budget) || budget < 1 || budget > 64 || !caps || (id !== null && !WORKER_ID_RE.test(id))) return send(res, 400, { error: 'bad query' });
      if (book.seen(name, { budget, os, caps, speed: speedOf(url.searchParams),
        version: /^[0-9a-f]{40}$/.test(url.searchParams.get('ver') || '') ? url.searchParams.get('ver') : null,
        updateError: UPDATE_STEPS.find((s) => s === url.searchParams.get('updateError')) ?? null, id }) === false) return send(res, 409, { error: 'name in use' });
      const alive = () => !req.socket.destroyed && !res.destroyed && !res.writableEnded;
      const poll = book.wait(name, alive);
      const timer = setTimeout(() => poll.drop(), pollMs);
      const onClose = () => poll.drop();
      res.on('close', onClose);
      const job = await poll.promise;
      clearTimeout(timer);
      res.off('close', onClose);
      return job ? send(res, 200, job) : send(res, 204);
    }
    if (req.method === 'GET' && url.pathname === '/worker/patch') {
      const name = url.searchParams.get('name') || '';
      const id = url.searchParams.get('id') || '';
      if (!NAME_RE.test(name) || !ID_RE.test(id)) return send(res, 400, { error: 'bad query' });
      const bytes = book.patchBytes(name, id);
      if (!Buffer.isBuffer(bytes)) return send(res, bytes === 'gone' ? 410 : 404, { state: bytes });
      if (res.headersSent || res.destroyed) return;
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': bytes.length });
      return res.end(bytes);
    }
    if (snaps && ((req.method === 'GET' && url.pathname === '/worker/manifest') || (req.method === 'POST' && url.pathname === '/worker/files'))) {
      return snapshotRoute(req, res, url, { book, snaps });
    }
    if (req.method === 'POST' && (url.pathname === '/worker/beat' || url.pathname === '/worker/done')) {
      const name = url.searchParams.get('name') || '';
      const r = await readJson(req);
      if (r.tooBig) return send(res, 413, { error: 'too big' });
      const b = r.value;
      if (r.bad || !b || typeof b !== 'object' || typeof b.id !== 'string' || !NAME_RE.test(name)) return send(res, 400, { error: 'bad body' });
      const answer = url.pathname === '/worker/beat' ? book.beat(name, b.id, b.status) : book.done(name, b.id, b);
      return send(res, codeOf(answer), { state: answer });
    }
    req.resume();
    return send(res, 404, { error: 'not found' });
  });
  server.keepAliveTimeout = pollMs + 5000;
  server.headersTimeout = pollMs + 10000;
  server.requestTimeout = 0;
  const ready = new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', (e) => { log(`test workers: the worker port did not start (${e.code || 'error'})`); reject(e); });
  });
  ready.catch(() => {});
  server.listen(port, bind);
  const close = () => new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections?.();
  });
  return { ready, close, server };
}
