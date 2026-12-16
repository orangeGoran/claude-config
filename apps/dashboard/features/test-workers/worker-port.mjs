// The worker port of the test workers: its own listener on the bind address of workers.json (a Tailscale or loopback
// address). Every request needs the token; the access rule is the token, not the Host check of the main port.
// Guide: docs/plans-dashboard.md, "Test workers".
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';

/** The largest body of POST /worker/beat and /worker/done: 12 MB (4 MB of output after JSON escaping). */
export const BODY_MAX = 12 * 1024 * 1024;
/** The worker name rule (the `name` of `GET /worker/next`). The worker switch of routes.mjs uses the same rule. */
export const NAME_RE = /^[A-Za-z0-9._-]{1,40}$/;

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

/**
 * Starts the worker port on `bind`:`port`. Every request needs `Authorization: Bearer <token>`, else 401.
 * - `GET /worker/next?name=&budget=&os=` notes the worker (`book.seen()`), then waits on `book.wait()` for up to
 *   `pollMs`: 200 with the job, or 204. A closed request socket drops the poll. A bad query gives 400.
 * - `POST /worker/beat` and `POST /worker/done` with `{ id, … }`: 200, 410 (gone) or 404 (unknown); a body over 12 MB
 *   gives 413, a bad body 400.
 * - Any other path gives 404.
 * `log` gets one line per listen error. Gives `{ ready, close() }`: `ready` resolves on `listening` and rejects on a
 * listen error; `close()` gives a promise that resolves when the server closed.
 */
export function startWorkerPort({ bind, port, token, book, log = console.log, pollMs = 50000 }) {
  const server = http.createServer(async (req, res) => {
    if (!tokenOk(req, token)) { req.resume(); return send(res, 401, { error: 'token' }); }
    const url = new URL(req.url, 'http://worker.invalid');
    if (req.method === 'GET' && url.pathname === '/worker/next') {
      const name = url.searchParams.get('name') || '';
      const budget = Number(url.searchParams.get('budget'));
      const os = (url.searchParams.get('os') || '').slice(0, 40);
      if (!NAME_RE.test(name) || !Number.isInteger(budget) || budget < 1 || budget > 64) return send(res, 400, { error: 'bad query' });
      book.seen(name, { budget, os });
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
    if (req.method === 'POST' && (url.pathname === '/worker/beat' || url.pathname === '/worker/done')) {
      const name = url.searchParams.get('name') || '';
      const r = await readJson(req);
      if (r.tooBig) return send(res, 413, { error: 'too big' });
      const b = r.value;
      if (r.bad || !b || typeof b !== 'object' || typeof b.id !== 'string' || !NAME_RE.test(name)) return send(res, 400, { error: 'bad body' });
      const answer = url.pathname === '/worker/beat' ? book.beat(name, b.id) : book.done(name, b.id, b);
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
