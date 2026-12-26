import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { contextProblems } from '../../core/router.mjs';
import { featureRoutes } from '../index.mjs';
import { BENCH_V } from '../../../test-worker/bench.mjs';
import { makeBook } from './book.mjs';
import { BAD_BIND, HERE_KEEP_MS, OFF_MAX, TEST_WORKERS_NEEDS, bindOk, jobLine, offerOf, readOff, testWorkersRoutes, WORKER_CODE } from './routes.mjs';

const ORIGIN = 'https://github.com/example/claude-config.git';
const SHA = 'c'.repeat(40);

/** Gives a free port of 127.0.0.1 (listen on 0, read it, close). */
const freePort = () => new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

/** A pid that is not alive: the pid of a child that already ended. */
const deadPid = () => spawnSync(process.execPath, ['-e', '']).pid;

/** Makes a fake context in temp folders: one project `acme-web` with testWorkers and an SSH origin, one without. */
function fake({ workers, remote } = {}) {
  const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'test-workers-')));
  const pool = path.join(tmp, 'pool');
  const central = path.join(tmp, 'central');
  mkdirSync(pool, { recursive: true });
  mkdirSync(central, { recursive: true });
  if (workers !== undefined) writeFileSync(path.join(central, 'workers.json'), JSON.stringify(workers));
  if (remote !== undefined) writeFileSync(path.join(pool, 'remote.json'), JSON.stringify(remote));
  const calls = [];
  const gitCalls = [];
  const ctx = {
    json: (res, code, obj) => { calls.push({ code, obj }); return obj; },
    ENV: { CHECK_SLOT_DIR: pool },
    allProjects: () => [
      { name: 'acme-web', root: path.join(tmp, 'acme-web'), testWorkers: true },
      { name: 'demo-api', root: path.join(tmp, 'demo-api'), testWorkers: false },
    ],
    gitRaw: async (root, args) => {
      gitCalls.push([root, args]);
      const out = root.endsWith('acme-web') ? 'git@github.com:example/claude-config.git\n' : 'https://github.com/example/demo-api.git\n';
      return { ok: true, code: 0, out, err: '' };
    },
    CENTRAL: central,
    PORT: 4898,
    // the worker alarms (health.mjs): no saved file, no lock, so nothing rings
    loadJson: (_file, fallback) => fallback, writeJsonFile: () => {}, holdsLock: () => false, notifyMac: () => {}, telegramNow: () => null,
  };
  return { tmp, pool, central, ctx, calls, gitCalls, done: () => rmSync(tmp, { recursive: true, force: true }) };
}

/** A fake start: records its options; `fail` makes `ready` reject. */
const fakeStart = (seen, { fail = false } = {}) => (opts) => {
  seen.push(opts);
  const ready = fail ? Promise.reject(Object.assign(new Error('in use'), { code: 'EADDRINUSE' })) : Promise.resolve();
  ready.catch(() => {});
  return { ready, close: async () => {} };
};

/**
 * A fake speed check of this computer: `state()` gives `speed`; `starts` and `stops` count the calls. Every build of
 * this file gets one, so no real workload starts inside npm test.
 */
const fakeHere = (speed = null) => {
  const h = { starts: 0, stops: 0, state: () => ({ speed, measuring: false }), start() { h.starts++; }, stop() { h.stops++; } };
  return h;
};

/** Builds the routes (with a fake `here` unless `opts` gives one); gives a caller `(method, path, b, query)` → the last `{ code, obj }`. */
function build(f, opts = {}) {
  const lines = [];
  const made = testWorkersRoutes(f.ctx, { log: (l) => lines.push(l), here: fakeHere(), ...opts });
  const call = async (method, p, b, query = '') => {
    const r = made.routes.find((x) => x.method === method && x.path === p);
    await r.handler({ res: {}, b, url: new URL('http://127.0.0.1' + p + query) });
    return f.calls.at(-1);
  };
  return { made, call, lines };
}

const offer = (over = {}) => ({ id: '100-1-1', origin: ORIGIN, sha: SHA, suite: 'full', part: 1, parts: 1, args: [], need: 2, ...over });

test('the needs: a full context has no problem; a context without PORT names it', () => {
  const f = fake();
  try {
    assert.deepEqual(contextProblems(f.ctx, TEST_WORKERS_NEEDS, 'test-workers'), []);
    const { PORT: _, ...less } = f.ctx;
    assert.deepEqual(contextProblems(less, TEST_WORKERS_NEEDS, 'test-workers'), ['test-workers needs PORT']);
  } finally { f.done(); }
});

test('featureRoutes() builds the entry with only ctx: no workers.json → no port and no remote.json', async () => {
  const f = fake();
  try {
    const { FEATURES } = await import('../index.mjs');
    const entry = FEATURES.find((e) => e.name === 'test-workers');
    const built = featureRoutes([entry], f.ctx)['test-workers'];
    assert.ok(built.routes.some((r) => r.path === '/api/workers/offer'));
    await built.close();
    assert.equal(existsSync(path.join(f.pool, 'remote.json')), false);
  } finally { f.done(); }
});

test('no bind → no port starts; a left remote.json of a dead pid is deleted, one of a live other pid is kept', async () => {
  const f = fake({ workers: {}, remote: { url: 'http://127.0.0.1:4898', pid: deadPid() } });
  try {
    const seen = [];
    const { made } = build(f, { start: fakeStart(seen) });
    assert.equal(seen.length, 0);
    assert.equal(existsSync(path.join(f.pool, 'remote.json')), false);
    await made.close();
    writeFileSync(path.join(f.pool, 'remote.json'), JSON.stringify({ url: 'http://127.0.0.1:4898', pid: process.ppid }));
    const again = build(f, { start: fakeStart(seen) });
    assert.equal(existsSync(path.join(f.pool, 'remote.json')), true);
    await again.made.close();
    assert.equal(existsSync(path.join(f.pool, 'remote.json')), true, 'close keeps the file of another live pid');
  } finally { f.done(); }
});

test('a bad bind logs the fixed line, starts no port and writes no remote.json; a left file of a dead pid is deleted', async () => {
  for (const bind of ['0.0.0.0', '::', '192.168.1.10', '100.64.0.10']) {
    const f = fake({ workers: { bind }, remote: { url: 'http://127.0.0.1:4898', pid: deadPid() } });
    try {
      const seen = [];
      const { made, lines } = build(f, { start: fakeStart(seen), nets: () => ({ lo0: [{ address: '127.0.0.1' }] }) });
      assert.deepEqual(lines, [BAD_BIND], bind);
      assert.equal(seen.length, 0, bind);
      await made.started;
      assert.equal(existsSync(path.join(f.pool, 'remote.json')), false, bind);
      await made.close();
    } finally { f.done(); }
  }
});

test('a port outside 1024–65535 or not a whole number logs the fixed line and starts no port', async () => {
  for (const port of [80, 65536, 4897.5, '4897']) {
    const f = fake({ workers: { bind: '127.0.0.1', port } });
    try {
      const seen = [];
      const { made, lines } = build(f, { start: fakeStart(seen) });
      assert.deepEqual(lines, ['test workers: port must be a whole number from 1024 to 65535'], String(port));
      assert.equal(seen.length, 0, String(port));
      await made.started;
      assert.equal(existsSync(path.join(f.pool, 'remote.json')), false, String(port));
      await made.close();
    } finally { f.done(); }
  }
});

test('bindOk: loopback, and a Tailscale address only when a local interface has it', () => {
  const nets = () => ({ utun4: [{ address: '100.64.0.10' }, { address: 'fd7a:115c:a1e0::10' }] });
  assert.equal(bindOk('127.0.0.1', nets), true);
  assert.equal(bindOk('::1', nets), true);
  assert.equal(bindOk('100.64.0.10', nets), true);
  assert.equal(bindOk('fd7a:115c:a1e0::10', nets), true);
  assert.equal(bindOk('100.64.0.11', nets), false);
  assert.equal(bindOk('100.128.0.10', () => ({ x: [{ address: '100.128.0.10' }] })), false);
});

test('a real worker port on 127.0.0.1: a 64-hex token with mode 0600, kept on a second build; remote.json after listening; close deletes it', async () => {
  const port = await freePort();
  const f = fake({ workers: { bind: '127.0.0.1', port } });
  try {
    const first = build(f, { book: makeBook() });
    await first.made.started;
    const file = path.join(f.central, 'workers.json');
    const conf = JSON.parse(readFileSync(file, 'utf8'));
    assert.match(conf.token, /^[0-9a-f]{64}$/);
    assert.equal(conf.port, port);
    assert.equal(statSync(file).mode & 0o777, 0o600);
    const remote = JSON.parse(readFileSync(path.join(f.pool, 'remote.json'), 'utf8'));
    assert.deepEqual(remote, { url: 'http://127.0.0.1:4898', pid: process.pid });
    assert.equal((await first.call('GET', '/api/workers')).obj.port, port);
    await first.made.close();
    assert.equal(existsSync(path.join(f.pool, 'remote.json')), false);
    const second = build(f, { book: makeBook() });
    await second.made.started;
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).token, conf.token, 'the token is kept');
    await second.made.close();
  } finally { f.done(); }
});

test('a rejected ready → no remote.json', async () => {
  const f = fake({ workers: { bind: '127.0.0.1', port: 4999 } });
  try {
    const { made, lines } = build(f, { start: fakeStart([], { fail: true }) });
    await made.started;
    assert.equal(existsSync(path.join(f.pool, 'remote.json')), false);
    assert.ok(lines.some((l) => l.startsWith('test workers: no worker port')));
    await made.close();
  } finally { f.done(); }
});

test('two live dashboards share a pool: the second one does not replace the remote.json of the first one, and does not measure', async () => {
  const f = fake({ workers: { bind: '127.0.0.1', port: 4999 } });
  try {
    const here = fakeHere();
    const { made, lines, call } = build(f, { start: fakeStart([]), here });
    // the other dashboard (a live pid) writes its file before this worker port is ready
    const other = { url: 'http://127.0.0.1:4777', pid: process.ppid };
    writeFileSync(path.join(f.pool, 'remote.json'), JSON.stringify(other));
    await made.started;
    assert.deepEqual(JSON.parse(readFileSync(path.join(f.pool, 'remote.json'), 'utf8')), other);
    assert.ok(lines.includes('test workers: remote.json names another live dashboard; not replaced'));
    assert.equal(here.starts, 0, 'the other dashboard measures this computer');
    assert.equal((await call('GET', '/api/workers')).obj.here, null);
    await made.close();
    assert.deepEqual(JSON.parse(readFileSync(path.join(f.pool, 'remote.json'), 'utf8')), other, 'close keeps it too');
  } finally { f.done(); }
});

/** Builds routes with a book whose worker `mini` (budget 6) polls; gives the caller and the book. */
function withWorker(f) {
  const book = makeBook();
  book.seen('mini', { budget: 6, os: 'darwin' });
  const poll = book.wait('mini');
  const b = build(f, { book });
  return { ...b, book, poll };
}

test('an offer for an origin with no testWorkers project → 204; the SSH origin of the project and an https offer → reserved', async () => {
  const f = fake();
  try {
    const { call, made } = withWorker(f);
    assert.equal((await call('POST', '/api/workers/offer', offer({ origin: 'https://github.com/example/demo-api.git' }))).code, 204);
    const r = await call('POST', '/api/workers/offer', offer());
    assert.equal(r.code, 200);
    assert.deepEqual(r.obj, { state: 'reserved', worker: 'mini' });
    await call('POST', '/api/workers/offer', offer({ id: '100-2-1' }));
    assert.equal(f.gitCalls.filter(([root]) => root.endsWith('acme-web')).length, 1, 'the origin is kept');
    await made.close();
  } finally { f.done(); }
});

test('each bad body field → 400; an origin with a login → 400', async () => {
  const f = fake();
  try {
    const { call, made } = withWorker(f);
    const bad = [
      { id: 'abc' }, { id: '1-2' }, { sha: 'abc' }, { sha: 'C'.repeat(40) }, { suite: 'unit' }, { part: 0 }, { part: 2, parts: 1 },
      { parts: 17 }, { part: 1.5 }, { need: 0 }, { need: 65 }, { args: 'x' }, { args: Array(65).fill('a') }, { args: ['x'.repeat(4097)] },
      { args: [1] }, { args: ['--import=data:text/javascript,1'] }, { args: ['--test-reporter=./x.mjs'] }, { args: ['--inspect'] },
      { args: ['/etc/x.test.mjs'] }, { args: ['a/../../x.test.mjs'] }, { origin: 'https://ana:sk-test-0000@github.com/example/claude-config.git' }, { origin: 'ftp://example.test/x' },
    ];
    for (const over of bad) assert.equal((await call('POST', '/api/workers/offer', offer(over))).code, 400, JSON.stringify(over));
    assert.equal((await call('POST', '/api/workers/offer', null)).code, 400);
    assert.equal((await call('POST', '/api/workers/offer', offer({ args: Array(64).fill('a') }))).code, 200, '64 args are fine');
    assert.equal((await call('POST', '/api/workers/offer', offer({ id: '100-2-1', args: ['--test-name-pattern=x', '-t', 'a b', 'test/a.test.mjs::name'] }))).code, 200, 'known options and relative paths are fine');
    await made.close();
  } finally { f.done(); }
});

test('confirm of a dropped id → 410, an offer with that id → 410; job of an unknown id → 404', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const f = fake();
  try {
    const { call, made } = withWorker(f);
    assert.equal((await call('POST', '/api/workers/offer', offer())).code, 200);
    t.mock.timers.tick(10_000);
    assert.equal((await call('POST', '/api/workers/confirm', { id: '100-1-1' })).code, 410);
    assert.equal((await call('POST', '/api/workers/offer', offer())).code, 410);
    assert.equal((await call('GET', '/api/workers/job', undefined, '?id=9-9-9')).code, 404);
    assert.equal((await call('POST', '/api/workers/confirm', { id: 'x' })).code, 400);
    await made.close();
  } finally { f.done(); }
});

test('confirm gives the job to the poll; cancel of a running job → the job answer lost and the worker beat gone (410)', async () => {
  const f = fake();
  try {
    const { call, made, book, poll } = withWorker(f);
    await call('POST', '/api/workers/offer', offer());
    const c = await call('POST', '/api/workers/confirm', { id: '100-1-1' });
    assert.deepEqual(c, { code: 200, obj: { state: 'given' } });
    assert.equal((await poll.promise).id, '100-1-1');
    assert.equal((await call('GET', '/api/workers/job', undefined, '?id=100-1-1')).obj.state, 'handed');
    assert.deepEqual((await call('POST', '/api/workers/cancel', { id: '100-1-1' })).obj, { ok: true });
    assert.equal((await call('GET', '/api/workers/job', undefined, '?id=100-1-1')).obj.state, 'lost');
    assert.equal(book.beat('mini', '100-1-1'), 'gone');
    await made.close();
  } finally { f.done(); }
});

test('the queue: a seen but full worker → 202 queued; the job read gives queued; a confirm of a queued id → 410; no worker seen → 204', async () => {
  const f = fake();
  try {
    const { call, made } = withWorker(f);
    assert.equal((await call('POST', '/api/workers/offer', offer({ need: 6 }))).code, 200);
    const q = await call('POST', '/api/workers/offer', offer({ id: '100-2-1', need: 2 }));
    assert.deepEqual(q, { code: 202, obj: { state: 'queued' } });
    assert.deepEqual(await call('GET', '/api/workers/job', undefined, '?id=100-2-1'), { code: 200, obj: { state: 'queued' } });
    assert.deepEqual(await call('POST', '/api/workers/confirm', { id: '100-2-1' }), { code: 410, obj: { state: 'dropped' } });
    assert.equal((await call('GET', '/api/workers/job', undefined, '?id=100-2-1')).obj.state, 'queued', 'the confirm does not end it');
    await made.close();
  } finally { f.done(); }
  const g = fake();
  try {
    const { call, made } = build(g, { book: makeBook() });
    assert.equal((await call('POST', '/api/workers/offer', offer())).code, 204, 'no worker seen');
    assert.equal((await call('GET', '/api/workers/job', undefined, '?id=100-1-1')).code, 404, 'nothing stored');
    await made.close();
  } finally { g.done(); }
});

test('the queue: the call sequence of an old wrapper (the same id every 5 s) ends with 200 reserved and a confirm given', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const f = fake();
  try {
    const { call, made, book } = withWorker(f);
    assert.equal((await call('POST', '/api/workers/offer', offer({ need: 6 }))).code, 200);
    assert.deepEqual((await call('POST', '/api/workers/confirm', { id: '100-1-1' })).obj, { state: 'given' });
    const next = book.wait('mini');
    const old = offer({ id: '200-1-1', need: 6 });
    assert.equal((await call('POST', '/api/workers/offer', old)).code, 202);
    t.mock.timers.tick(5_000);
    assert.equal(book.beat('mini', '100-1-1'), 'ok');
    assert.equal((await call('POST', '/api/workers/offer', old)).code, 202, 'the same id again: still queued');
    t.mock.timers.tick(5_000);
    assert.equal(book.done('mini', '100-1-1', { code: 0, output: '' }), 'ok');
    assert.deepEqual(await call('POST', '/api/workers/offer', old), { code: 200, obj: { state: 'reserved', worker: 'mini' } });
    assert.deepEqual((await call('POST', '/api/workers/confirm', { id: '200-1-1' })).obj, { state: 'given' });
    assert.equal((await next.promise).id, '200-1-1');
    await made.close();
  } finally { f.done(); }
});

test('offerOf: os darwin and any are kept, no os gives darwin, another value gives null', () => {
  assert.equal(offerOf(offer({ os: 'any' })).os, 'any');
  assert.equal(offerOf(offer({ os: 'darwin' })).os, 'darwin');
  assert.equal(offerOf(offer()).os, 'darwin', 'a wrapper of plan 1 sends no os');
  for (const v of ['linux', '', 1, null]) assert.equal(offerOf(offer({ os: v })), null, JSON.stringify(v));
});

test('the offer route answers 400 to os linux', async () => {
  const f = fake();
  try {
    const { call, made } = withWorker(f);
    assert.equal((await call('POST', '/api/workers/offer', offer({ os: 'linux' }))).code, 400);
    await made.close();
  } finally { f.done(); }
});

/**
 * Sends GET /worker/next to a real worker port; gives `{ req, answer }` (answer: a promise of `{ code, body }`).
 * `extra` (default 'budget=6') replaces the `budget=6` part of the query, for example `budget=6&caps=patch&speed=70000…`.
 */
function poll(port, token, name, wos, extra = 'budget=6') {
  let req;
  const answer = new Promise((resolve, reject) => {
    req = http.request({ host: '127.0.0.1', port, path: `/worker/next?name=${name}&${extra}&os=${wos}`, headers: { authorization: `Bearer ${token}` }, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const t = Buffer.concat(chunks).toString('utf8'); resolve({ code: res.statusCode, body: t ? JSON.parse(t) : null }); });
    });
    req.on('error', (e) => (req.destroyed ? resolve({ code: 'aborted' }) : reject(e)));
    req.end();
  });
  return { req, answer };
}

test('a real worker port: a darwin offer with only a linux poll → 204; a darwin poll gets the job with os darwin', async () => {
  const port = await freePort();
  const f = fake({ workers: { bind: '127.0.0.1', port } });
  const book = makeBook();
  const { call, made } = build(f, { book });
  const polls = [];
  try {
    await made.started;
    const token = JSON.parse(readFileSync(path.join(f.central, 'workers.json'), 'utf8')).token;
    const polling = (name) => book.workers().some((w) => w.name === name && w.polling);
    const until = async (fn) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > 5000) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 20)); } };
    polls.push(poll(port, token, 'pc', 'linux'));
    await until(() => polling('pc'));
    assert.equal((await call('POST', '/api/workers/offer', offer({ os: 'darwin' }))).code, 204);
    const mini = poll(port, token, 'mini', 'darwin');
    polls.push(mini);
    await until(() => polling('mini'));
    const r = await call('POST', '/api/workers/offer', offer({ id: '100-2-1', os: 'darwin' }));
    assert.deepEqual(r, { code: 200, obj: { state: 'reserved', worker: 'mini' } });
    assert.deepEqual((await call('POST', '/api/workers/confirm', { id: '100-2-1' })).obj, { state: 'given' });
    const got = await mini.answer;
    assert.equal(got.code, 200);
    assert.equal(got.body.id, '100-2-1');
    assert.equal(got.body.os, 'darwin');
  } finally {
    for (const p of polls) p.req.destroy();
    await made.close();
    f.done();
  }
});

test('GET /api/workers lists a polling worker with its budget, OS and the cores its jobs hold', async () => {
  const f = fake();
  try {
    const { call, made } = withWorker(f);
    await call('POST', '/api/workers/offer', offer({ need: 4 }));
    const r = await call('GET', '/api/workers');
    assert.equal(r.code, 200);
    assert.equal(r.obj.port, null);
    const [w] = r.obj.workers;
    assert.equal(w.name, 'mini');
    assert.equal(w.budget, 6);
    assert.equal(w.os, 'darwin');
    assert.equal(w.polling, true);
    assert.equal(w.held, 4);
    await made.close();
  } finally { f.done(); }
});

// --- patch offers and POST /api/workers/patch (a run with uncommitted changes) ---

/** Builds routes with a book whose worker `mini` polls with the patch caps. */
function withPatchWorker(f, book = makeBook()) {
  book.seen('mini', { budget: 6, os: 'darwin', caps: ['patch'] });
  const poll = book.wait('mini');
  return { ...build(f, { book }), book, poll };
}
const PATCH_DATA = Buffer.from('diff --git a/x.txt b/x.txt\n');
const upload = (over = {}) => ({ id: '100-1-1', sha256: createHash('sha256').update(PATCH_DATA).digest('hex'), data: PATCH_DATA.toString('base64'), ...over });

test('an offer with patch "yes" → 400; a patch offer with only a worker without caps → 204; with a caps worker → reserved', async () => {
  const f = fake();
  try {
    const plain = withWorker(f);
    assert.equal((await plain.call('POST', '/api/workers/offer', offer({ patch: 'yes' }))).code, 400);
    assert.equal((await plain.call('POST', '/api/workers/offer', offer({ patch: true }))).code, 204);
    await plain.made.close();
    const caps = withPatchWorker(f);
    assert.deepEqual((await caps.call('POST', '/api/workers/offer', offer({ id: '100-2-1', patch: true }))).obj, { state: 'reserved', worker: 'mini' });
    await caps.made.close();
  } finally { f.done(); }
});

test('POST /api/workers/patch: good body 200 twice; confirm before 409, after 200', async () => {
  const f = fake();
  try {
    const { call, made, poll } = withPatchWorker(f);
    await call('POST', '/api/workers/offer', offer({ patch: true }));
    assert.equal((await call('POST', '/api/workers/confirm', { id: '100-1-1' })).code, 409);
    assert.deepEqual(await call('POST', '/api/workers/patch', upload()), { code: 200, obj: { ok: true } });
    assert.equal((await call('POST', '/api/workers/patch', upload())).code, 200, 'the same upload again');
    const otherData = Buffer.from('diff --git a/y.txt b/y.txt\n');
    const other = { data: otherData.toString('base64'), sha256: createHash('sha256').update(otherData).digest('hex') };
    assert.equal((await call('POST', '/api/workers/patch', upload(other))).code, 409, 'another patch for the same id');
    assert.deepEqual((await call('POST', '/api/workers/confirm', { id: '100-1-1' })).obj, { state: 'given' });
    assert.deepEqual((await poll.promise).patch, { sha256: upload().sha256, bytes: PATCH_DATA.length });
    await made.close();
  } finally { f.done(); }
});

const offFile = (f) => path.join(f.central, 'test-workers-off.json');
const readFile = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

test('POST /api/workers/switch off: 200, the file holds mini, an offer only mini could take → 204; on again → 200', async () => {
  const f = fake();
  try {
    const { call, made } = withWorker(f);
    assert.deepEqual(await call('POST', '/api/workers/switch', { name: 'mini', on: false }), { code: 200, obj: { ok: true, off: ['mini'] } });
    assert.deepEqual(JSON.parse(readFileSync(offFile(f), 'utf8')), { off: ['mini'] });
    assert.equal((await call('POST', '/api/workers/offer', offer())).code, 204);
    assert.deepEqual(await call('POST', '/api/workers/switch', { name: 'mini', on: true }), { code: 200, obj: { ok: true, off: [] } });
    assert.deepEqual(JSON.parse(readFileSync(offFile(f), 'utf8')), { off: [] });
    assert.equal((await call('POST', '/api/workers/offer', offer({ id: '100-2-1' }))).code, 200);
    await made.close();
  } finally { f.done(); }
});

test('POST /api/workers/patch refusals: 400, 413, 404, 410 and an empty patch 200', async () => {
  const f = fake();
  try {
    const { call, made } = withPatchWorker(f);
    await call('POST', '/api/workers/offer', offer({ patch: true }));
    assert.equal((await call('POST', '/api/workers/patch', upload({ sha256: 'd'.repeat(64) }))).code, 400, 'a wrong sha256 for the data');
    assert.equal((await call('POST', '/api/workers/patch', upload({ sha256: 'xyz' }))).code, 400, 'a bad sha256 text');
    assert.equal((await call('POST', '/api/workers/patch', upload({ data: 'A'.repeat(11_184_813) }))).code, 413);
    assert.equal((await call('POST', '/api/workers/patch', upload({ data: 'not base64!' }))).code, 400);
    assert.equal((await call('POST', '/api/workers/patch', upload({ data: 1 }))).code, 400);
    assert.equal((await call('POST', '/api/workers/patch', upload({ id: '9-9-9' }))).code, 404);
    const empty = { sha256: createHash('sha256').update(Buffer.alloc(0)).digest('hex'), data: '' };
    assert.equal((await call('POST', '/api/workers/patch', upload(empty))).code, 200, 'an empty patch');
    await call('POST', '/api/workers/offer', offer({ id: '100-2-1', need: 1 }));
    assert.equal((await call('POST', '/api/workers/patch', upload({ id: '100-2-1' }))).code, 400, 'a clean offer');
    await call('POST', '/api/workers/offer', offer({ id: '100-3-1', need: 1, patch: true }));
    await call('POST', '/api/workers/cancel', { id: '100-3-1' });
    assert.equal((await call('POST', '/api/workers/patch', upload({ id: '100-3-1' }))).code, 410, 'a cancelled reservation');
    await made.close();
  } finally { f.done(); }
});

test('POST /api/workers/switch: a bad body → 400 and no file change; the same off twice → one entry', async () => {
  const f = fake();
  try {
    const { call, made } = withWorker(f);
    for (const b of [{ name: '../x', on: false }, { name: 'x'.repeat(41), on: false }, { name: 'mini' }, { name: 'mini', on: 'no' }, [{ name: 'mini', on: false }], null]) {
      assert.deepEqual(await call('POST', '/api/workers/switch', b), { code: 400, obj: { error: 'bad switch' } }, JSON.stringify(b));
      assert.equal(readFile(offFile(f)), null, JSON.stringify(b));
    }
    assert.equal((await call('POST', '/api/workers/switch', { name: 'mini', on: false })).code, 200);
    assert.equal((await call('POST', '/api/workers/switch', { name: 'mini', on: false })).code, 200);
    assert.deepEqual(JSON.parse(readFileSync(offFile(f), 'utf8')), { off: ['mini'] });
    await made.close();
  } finally { f.done(); }
});

test('POST /api/workers/patch → 503 when the store is full', async () => {
  const f = fake();
  try {
    const book = makeBook();
    const { call, made } = withPatchWorker(f, book);
    await call('POST', '/api/workers/offer', offer({ patch: true }));
    book.patch = () => 'full';
    assert.equal((await call('POST', '/api/workers/patch', upload())).code, 503);
    await made.close();
  } finally { f.done(); }
});

test('POST /api/workers/switch: a 65th off name → 400 and the file stays', async () => {
  const f = fake();
  try {
    const names = Array.from({ length: 64 }, (_, i) => `w${i}`);
    writeFileSync(offFile(f), JSON.stringify({ off: names }));
    const { call, made } = withWorker(f);
    const before = readFile(offFile(f));
    assert.deepEqual(await call('POST', '/api/workers/switch', { name: 'w64', on: false }), { code: 400, obj: { error: 'bad switch' } });
    assert.equal(readFile(offFile(f)), before);
    assert.equal((await call('POST', '/api/workers/switch', { name: 'w3', on: false })).code, 200, 'a name already off is fine');
    await made.close();
  } finally { f.done(); }
});

test('POST /api/workers/switch: a write error → 500 with the fixed text, no file change, the book unchanged', { skip: process.getuid?.() === 0 ? 'root can write a read-only folder' : false }, async () => {
  const f = fake();
  try {
    const { call, made, lines } = withWorker(f);
    chmodSync(f.central, 0o500);
    let r;
    try {
      r = await call('POST', '/api/workers/switch', { name: 'mini', on: false });
    } finally { chmodSync(f.central, 0o700); }
    assert.deepEqual(r, { code: 500, obj: { error: 'test workers error' } });
    assert.equal(JSON.stringify(r.obj).includes(f.tmp), false);
    assert.equal(lines.some((l) => l.includes(f.tmp)), false, 'the log has no path');
    assert.equal(readFile(offFile(f)), null);
    assert.equal((await call('POST', '/api/workers/offer', offer())).code, 200, 'mini is still on');
    await made.close();
  } finally { f.done(); }
});

test('the switch file at build: a bad JSON file → no off worker; {"off":["mini"]} → mini off with seenAt null', async () => {
  const f = fake();
  try {
    writeFileSync(offFile(f), '{not json');
    const bad = withWorker(f);
    assert.equal((await bad.call('POST', '/api/workers/offer', offer())).code, 200);
    await bad.made.close();
    writeFileSync(offFile(f), JSON.stringify({ off: ['mini'] }));
    const { call, made } = build(f, { book: makeBook() });
    const r = await call('GET', '/api/workers');
    assert.deepEqual(r.obj.workers, [{ name: 'mini', os: null, budget: null, held: 0, polling: false, seenAt: null, off: true, jobs: [], speed: null, rank: null, refused: null,
      version: null, canUpdate: false, updating: false, updateError: null, behind: null }]);
    assert.deepEqual(r.obj.jobs, []);
    assert.equal(r.obj.here, null, 'no worker port: no speed check of this computer');
    assert.equal(r.obj.benchV, BENCH_V);
    await made.close();
  } finally { f.done(); }
});

test('GET /api/workers with no worker port → here null and benchV BENCH_V', async () => {
  const f = fake();
  try {
    const here = fakeHere({ ms: 35000, at: 9, v: 1 });
    const { call, made } = build(f, { book: makeBook(), here });
    const r = await call('GET', '/api/workers');
    assert.equal(r.obj.here, null);
    assert.equal(r.obj.benchV, BENCH_V);
    await made.close();
    assert.equal(here.starts, 0);
  } finally { f.done(); }
});

test('a real worker port with the here option: start() once after started, GET /api/workers gives its state, close() stops it', async () => {
  const port = await freePort();
  const f = fake({ workers: { bind: '127.0.0.1', port } });
  try {
    const here = fakeHere({ ms: 35000, at: 9, v: 1 });
    const { call, made } = build(f, { book: makeBook(), here });
    await made.started;
    assert.equal(here.starts, 1);
    assert.deepEqual((await call('GET', '/api/workers')).obj.here, { speed: { ms: 35000, at: 9, v: 1 }, measuring: false });
    assert.equal(here.stops, 0);
    await made.close();
    assert.equal(here.stops, 1);
  } finally { f.done(); }
});

test('the default book gets the score of this computer: a slower worker gets a new offer only after the wait (202)', async () => {
  const port = await freePort();
  const f = fake({ workers: { bind: '127.0.0.1', port } });
  const now = Date.now();
  const here = fakeHere({ ms: 35000, at: now, v: BENCH_V });
  // count the reads of the score: the default book keeps a read score HERE_KEEP_MS
  let reads = 0;
  const state = here.state;
  here.state = () => { reads++; return state(); };
  // no book option: the default book of testWorkersRoutes()
  const { call, made } = build(f, { here });
  let pc = null;
  try {
    await made.started;
    const token = JSON.parse(readFileSync(path.join(f.central, 'workers.json'), 'utf8')).token;
    const until = async (fn) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > 5000) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 20)); } };
    pc = poll(port, token, 'pc', 'darwin', `budget=6&caps=patch&speed=70000&speedAt=${now}&speedV=${BENCH_V}`);
    await until(() => made.book.workers().some((w) => w.name === 'pc' && w.polling));
    assert.deepEqual(made.book.workers().find((w) => w.name === 'pc').speed, { ms: 70000, at: now, v: BENCH_V });
    const r = await call('POST', '/api/workers/offer', offer());
    assert.deepEqual(r, { code: 202, obj: { state: 'queued' } }, 'the slow-worker wait, not a reservation for pc');
    assert.equal(reads, 1, 'the first match reads the score');
    // the same id again, twice, inside HERE_KEEP_MS: the kept score, no new read
    assert.equal((await call('POST', '/api/workers/offer', offer())).code, 202);
    assert.equal((await call('POST', '/api/workers/offer', offer())).code, 202);
    assert.equal(reads, 1, 'no new read inside HERE_KEEP_MS');
    // after HERE_KEEP_MS: one new read
    await new Promise((res) => setTimeout(res, HERE_KEEP_MS + 50));
    assert.equal((await call('POST', '/api/workers/offer', offer())).code, 202);
    assert.equal(reads >= 2, true, 'a new read after HERE_KEEP_MS');
  } finally {
    pc?.req.destroy();
    await made.close();
    f.done();
  }
});

test('a worker port whose listen fails (the port is taken) with the here option → start() is never called', async () => {
  const blocker = net.createServer();
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  const f = fake({ workers: { bind: '127.0.0.1', port: blocker.address().port } });
  try {
    const here = fakeHere();
    const { call, made, lines } = build(f, { book: makeBook(), here });
    await made.started;
    assert.ok(lines.some((l) => l.startsWith('test workers: no worker port')), lines.join('\n'));
    assert.equal(here.starts, 0);
    assert.equal((await call('GET', '/api/workers')).obj.here, null);
    await made.close();
  } finally {
    f.done();
    await new Promise((r) => blocker.close(r));
  }
});

test('readOff: a missing file → none; bad names, non-strings and duplicates are dropped; at most OFF_MAX names', () => {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'test-workers-off-')));
  try {
    const file = path.join(dir, 'off.json');
    assert.deepEqual(readOff(file), []);
    writeFileSync(file, JSON.stringify({ off: ['mini', '../x', 7, null, 'pc', 'mini', 'a'.repeat(41)] }));
    assert.deepEqual(readOff(file), ['mini', 'pc']);
    writeFileSync(file, JSON.stringify({ off: 'mini' }));
    assert.deepEqual(readOff(file), []);
    const many = Array.from({ length: OFF_MAX + 6 }, (_, i) => 'w' + i);
    writeFileSync(file, JSON.stringify({ off: many }));
    assert.deepEqual(readOff(file), many.slice(0, OFF_MAX));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GET /api/workers with a running job gives the full shape and no token', async () => {
  const f = fake();
  try {
    const { call, made, book, poll: p } = withWorker(f);
    await call('POST', '/api/workers/offer', offer({ id: '4242-7-1', need: 4, part: 2, parts: 3 }));
    await call('POST', '/api/workers/confirm', { id: '4242-7-1' });
    await p.promise;
    assert.equal(book.beat('mini', '4242-7-1'), 'ok', 'the first beat is the receipt: the job runs');
    const r = await call('GET', '/api/workers');
    const [w] = r.obj.workers;
    assert.equal(w.name, 'mini');
    assert.equal(w.held, 4);
    assert.deepEqual(w.jobs, ['4242-7-1']);
    assert.equal(typeof w.seenAt, 'number');
    assert.equal(w.off, false);
    const [j] = r.obj.jobs;
    assert.deepEqual({ ...j, since: 0 }, { id: '4242-7-1', pid: 4242, worker: 'mini', project: 'acme-web', suite: 'full', part: 2, parts: 3, state: 'run', since: 0, status: null });
    assert.equal(typeof j.since, 'number');
    assert.equal(JSON.stringify(r.obj).includes('token'), false);
    assert.equal(book.workers().length, 1);
    await made.close();
  } finally { f.done(); }
});

test('jobLine: one timestamped line per job event; a reason outside [a-z ] prints unknown', () => {
  const at = new Date(2026, 11, 15, 14, 18, 2);
  assert.equal(jobLine('lost', { id: '1-2-1', worker: 'mini', reason: 'no beat' }, at), 'test workers: 2026-12-15 14:18:02 job 1-2-1 lost (no beat)');
  const pre = 'test workers: 2026-12-15 14:18:02 job 1-2-1 ';
  assert.equal(jobLine('handed', { id: '1-2-1', worker: 'mini', hands: 2 }, at), pre + 'handed to mini (try 2)');
  assert.equal(jobLine('received', { id: '1-2-1', worker: 'mini' }, at), pre + 'received by mini');
  assert.equal(jobLine('again', { id: '1-2-1', worker: 'mini' }, at), pre + 'back in the queue (not received)');
  assert.equal(jobLine('done', { id: '1-2-1', worker: 'mini', code: 0 }, at), pre + 'done exit 0');
  assert.equal(jobLine('refused', { id: '1-2-1', worker: 'mini', reason: 'origin not allowed' }, at), pre + 'refused (origin not allowed)');
  assert.equal(jobLine('refused', { id: '1-2-1', reason: 'setup failed', step: 'fetch', exit: 128 }, at), pre + 'refused (setup failed) at fetch, exit 128');
  assert.equal(jobLine('refused', { id: '1-2-1', reason: 'setup failed', step: 'x\ny', exit: 'z' }, at), pre + 'refused (setup failed)');
  assert.equal(jobLine('patch', { id: '1-2-1', worker: 'mini', reason: 'other origin' }, at), pre + 'stays a patch (other origin)');
  assert.equal(jobLine('cancelled', { id: '1-2-1', worker: 'mini', reason: 'cancelled' }, at), pre + 'cancelled');
  assert.equal(jobLine('dropped', { id: '1-2-1', worker: 'mini', reason: 'dropped' }, at), pre + 'dropped');
  for (const reason of ['no\nbeat', 'sk-test-0000', 'a'.repeat(200), undefined]) {
    assert.equal(jobLine('refused', { id: '1-2-1', worker: 'mini', reason }, at), pre + 'refused (unknown)', JSON.stringify(reason));
  }
});

test('with no book option, the book has the stall rule: a 40 s gap of the clock does not lose a running job', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const f = fake();
  try {
    const { made } = build(f);
    const { book } = made;
    book.seen('mini', { budget: 6, os: 'darwin' });
    const poll = book.wait('mini');
    book.offer(offer());
    assert.equal(book.confirm('100-1-1'), 'given');
    assert.equal((await poll.promise).id, '100-1-1');
    assert.equal(book.beat('mini', '100-1-1'), 'ok');
    t.mock.timers.tick(40_000);
    assert.equal(book.beat('mini', '100-1-1'), 'ok', 'the gap is a stall, not 40 s with no beat');
    assert.equal(book.job('100-1-1').state, 'run');
    await made.close();
  } finally { f.done(); }
});

test('with no book option, a job handed through the worker port and beaten writes the handed and received lines', async () => {
  const port = await freePort();
  const f = fake({ workers: { bind: '127.0.0.1', port } });
  try {
    const { made, call, lines } = build(f);
    await made.started;
    const { token } = JSON.parse(readFileSync(path.join(f.central, 'workers.json'), 'utf8'));
    const headers = { authorization: 'Bearer ' + token };
    const poll = fetch(`http://127.0.0.1:${port}/worker/next?name=mini&budget=6&os=darwin`, { headers });
    for (let i = 0; i < 200 && !made.book.workers().some((w) => w.polling); i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal((await call('POST', '/api/workers/offer', offer())).code, 200);
    assert.deepEqual((await call('POST', '/api/workers/confirm', { id: '100-1-1' })).obj, { state: 'given' });
    const got = await poll;
    assert.equal((await got.json()).id, '100-1-1');
    const beat = await fetch(`http://127.0.0.1:${port}/worker/beat?name=mini`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ id: '100-1-1' }),
    });
    assert.equal(beat.status, 200);
    const jobLines = lines.filter((l) => / job 100-1-1 /.test(l));
    assert.equal(jobLines.length, 2, jobLines.join('\n'));
    assert.match(jobLines[0], /^test workers: \d{4}-\d\d-\d\d \d\d:\d\d:\d\d job 100-1-1 handed to mini \(try 1\)$/);
    assert.match(jobLines[1], /^test workers: \d{4}-\d\d-\d\d \d\d:\d\d:\d\d job 100-1-1 received by mini$/);
    await made.close();
  } finally { f.done(); }
});

test('GET /api/workers/join: the URL, the token and the clone URL of a Tailscale bind; no token with no port or a loopback bind', async () => {
  const nets = () => ({ ts: [{ address: '100.64.0.10' }] });
  const token = 'ab'.repeat(32);
  const join = async (workers, opts = {}, origin) => {
    const f = fake({ workers });
    if (origin) f.ctx.gitRaw = async () => ({ ok: true, code: 0, out: origin, err: '' });
    const { made, call } = build(f, { nets, start: fakeStart([], opts) });
    try { await made.started; return await call('GET', '/api/workers/join'); } finally { await made.close(); f.done(); }
  };
  const good = { bind: '100.64.0.10', token };
  const ssh = 'git@github.com:example/claude-config.git\n';
  assert.deepEqual(await join(good, {}, ssh), { code: 200, obj: { url: 'http://100.64.0.10:4897', token, repo: ORIGIN } });
  for (const r of [await join({}, {}, ssh), await join({ bind: '127.0.0.1', token }, {}, ssh), await join(good, { fail: true }, ssh)]) {
    assert.deepEqual(r, { code: 200, obj: { url: null } });
  }
  // an origin with a shell character never reaches the command
  const bad = await join(good, {}, 'https://github.com/example/a;id.git\n');
  assert.equal(bad.obj.url, null);
  assert.ok(!JSON.stringify(bad.obj).includes(token));
});

test('GET /api/workers: behind counts the worker code changes on origin/main; POST /api/workers/update asks the worker', async () => {
  const f = fake();
  const [old, tip, lost] = ['a', 'b', 'd'].map((c) => c.repeat(40));
  const counts = [];
  f.ctx.gitRaw = async (root, args) => {
    if (args[0] === 'rev-parse') return { ok: true, out: tip + '\n' };
    counts.push(args);
    return args[2].startsWith(lost) ? { ok: false, out: '' } : { ok: true, out: args[2].startsWith(old) ? '2\n' : '0\n' };
  };
  const book = makeBook();
  const { made, call } = build(f, { book });
  try {
    for (const [name, version] of [['lost', lost], ['mini', old], ['pc', tip]]) book.seen(name, { budget: 4, os: 'any', caps: ['update'], version });
    book.seen('zed', { budget: 4, os: 'any', caps: [] });
    const r = await call('GET', '/api/workers');
    assert.deepEqual(r.obj.workers.map((w) => [w.name, w.behind]), [['lost', null], ['mini', 2], ['pc', 0], ['zed', null]]);
    assert.deepEqual(counts.find((a) => a[2].startsWith(old)), ['rev-list', '--count', `${old}..${tip}`, '--', ...WORKER_CODE]);
    const n = counts.length;
    await call('GET', '/api/workers');
    assert.equal(counts.length, n + 1, 'only the unknown commit is asked again');
    assert.deepEqual(await call('POST', '/api/workers/update', { name: 'mini' }), { code: 200, obj: { ok: true } });
    assert.equal(book.workers().find((w) => w.name === 'mini').updating, true);
    assert.equal((await call('POST', '/api/workers/update', { name: 'zed' })).code, 409);
    assert.equal((await call('POST', '/api/workers/update', { name: 'a b' })).code, 400);
    assert.equal((await call('POST', '/api/workers/update', null)).code, 400);
  } finally { await made.close(); f.done(); }
});

test('WORKER_CODE holds each file that worker.mjs imports', () => {
  const root = path.resolve(import.meta.dirname, '../../../..');
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const m of readFileSync(file, 'utf8').matchAll(/from\s+'(\.[^']+)'/g)) walk(path.resolve(path.dirname(file), m[1]));
  };
  walk(path.join(root, 'apps/test-worker/worker.mjs'));
  const files = [...seen].map((x) => path.relative(root, x));
  assert.ok(files.length > 5);
  assert.deepEqual(files.filter((x) => !WORKER_CODE.some((c) => x === c || x.startsWith(c + '/'))), []);
});

test('POST /api/workers/forget: a connected worker is refused, a lost one leaves the list, the order and the alarms', async () => {
  const port = await freePort();
  const f = fake({ workers: { bind: '127.0.0.1', port } });
  // a dashboard that ran before: pc is lost since then, and its alarm rang
  f.ctx.loadJson = (file, fallback) => (path.basename(file) === 'test-workers-health.json'
    ? { workers: { pc: { kind: 'lost', since: 5, ringAt: 6, rung: true } } } : fallback);
  let t = Date.now();
  const book = makeBook({ now: () => t });
  const { call, made } = build(f, { book, here: fakeHere(null) });
  try {
    await made.started;
    book.seen('mini', { budget: 6, os: 'darwin', caps: [] });
    assert.equal((await call('POST', '/api/workers/rank', { name: 'pc', rank: 1 })).code, 200);
    const before = (await call('GET', '/api/workers')).obj;
    assert.deepEqual(before.workers.map((w) => w.name), ['mini', 'pc']);
    assert.deepEqual(before.problems.map((p) => [p.name, p.kind, p.title]), [['pc', 'lost', 'Test worker pc is not running']]);
    assert.equal((await call('POST', '/api/workers/forget', { name: 'mini' })).code, 409);
    assert.equal((await call('POST', '/api/workers/forget', { name: '../x' })).code, 400);
    assert.deepEqual(await call('POST', '/api/workers/forget', { name: 'pc' }), { code: 200, obj: { ok: true } });
    const after = (await call('GET', '/api/workers')).obj;
    assert.deepEqual([after.workers.map((w) => w.name), after.problems], [['mini'], []]);
  } finally { await made.close(); f.done(); }
});

test('POST /api/workers/dismiss: the alarm of a refusal goes, also for a connected worker; a second call gives 409', async () => {
  const port = await freePort();
  const f = fake({ workers: { bind: '127.0.0.1', port } });
  const t = Date.now();
  f.ctx.loadJson = (file, fallback) => (path.basename(file) === 'test-workers-health.json'
    ? { workers: { mini: { kind: 'refused', since: t - 9000, at: t - 5000, project: 'acme-web', reason: 'install failed', step: 'install', text: 'x', ringAt: 6, rung: true } } } : fallback);
  const book = makeBook({ now: () => t });
  const { call, made } = build(f, { book, here: fakeHere(null) });
  try {
    await made.started;
    book.seen('mini', { budget: 6, os: 'darwin', caps: [] });
    assert.deepEqual((await call('GET', '/api/workers')).obj.problems.map((p) => [p.kind, p.since, p.at]), [['refused', t - 9000, t - 5000]]);
    assert.equal((await call('POST', '/api/workers/dismiss', { name: '../x' })).code, 400);
    assert.deepEqual(await call('POST', '/api/workers/dismiss', { name: 'mini' }), { code: 200, obj: { ok: true } });
    assert.deepEqual((await call('GET', '/api/workers')).obj.problems, []);
    assert.equal((await call('POST', '/api/workers/dismiss', { name: 'mini' })).code, 409);
  } finally { await made.close(); f.done(); }
});
