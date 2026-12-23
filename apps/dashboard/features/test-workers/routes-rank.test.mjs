import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HERE_NAME, makeBook } from './book.mjs';
import { OFF_MAX, RANK_FILE, RANK_TOP, rankOf, readRank, testWorkersRoutes } from './routes.mjs';

// The owner's worker order: POST /api/workers/rank, the rank file and the order in GET /api/workers.

const ORIGIN = 'https://github.com/example/claude-config.git';

/** Makes a fake context in a temp folder: one project `acme-web` with testWorkers. */
function fake() {
  const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'test-workers-rank-')));
  const central = path.join(tmp, 'central');
  mkdirSync(central, { recursive: true });
  const calls = [];
  const ctx = {
    json: (res, code, obj) => { calls.push({ code, obj }); return obj; },
    ENV: { CHECK_SLOT_DIR: path.join(tmp, 'pool') },
    allProjects: () => [{ name: 'acme-web', root: path.join(tmp, 'acme-web'), testWorkers: true }],
    gitRaw: async () => ({ ok: true, code: 0, out: ORIGIN + '\n', err: '' }),
    CENTRAL: central,
    PORT: 4898,
    // the worker alarms (health.mjs): no saved file, no lock, so nothing rings
    loadJson: (_file, fallback) => fallback, writeJsonFile: () => {}, holdsLock: () => false, notifyMac: () => {}, telegramNow: () => null,
  };
  return { tmp, central, ctx, calls, file: path.join(central, RANK_FILE), done: () => rmSync(tmp, { recursive: true, force: true }) };
}

/** Builds the routes with a book whose workers `mini` (40 s) and `pc` (30 s) poll; gives a caller `(method, path, b)`. `now` is the clock of the book. */
function build(f, { now = Date.now, ...opts } = {}) {
  const book = makeBook({ now, benchV: 1, hereSpeed: () => ({ ms: 35000, at: 1, v: 1 }) });
  for (const [name, ms] of [['mini', 40000], ['pc', 30000]]) {
    book.seen(name, { budget: 6, os: 'darwin', caps: [], speed: { ms, at: 1, v: 1 } });
    book.wait(name);
  }
  const lines = [];
  const made = testWorkersRoutes(f.ctx, { book, log: (l) => lines.push(l), here: { start() {}, stop() {}, state: () => null }, ...opts });
  const call = async (method, p, b) => {
    await made.routes.find((x) => x.method === method && x.path === p).handler({ res: {}, b, url: new URL('http://127.0.0.1' + p) });
    return f.calls.at(-1);
  };
  return { made, call, book, lines };
}

const offer = (id) => ({ id, origin: ORIGIN, sha: 'c'.repeat(40), suite: 'full', part: 1, parts: 1, args: [], need: 2 });
const readFile = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

test('POST /api/workers/rank: mini first → the file, GET /api/workers and the offer follow it; null removes it', async () => {
  const f = fake();
  try {
    const { call, made } = build(f);
    assert.deepEqual(await call('POST', '/api/workers/offer', offer('100-1-1')), { code: 200, obj: { state: 'reserved', worker: 'pc' } }, 'no order: the fastest');
    await call('POST', '/api/workers/cancel', { id: '100-1-1' });
    assert.deepEqual(await call('POST', '/api/workers/rank', { name: 'mini', rank: 1 }), { code: 200, obj: { ok: true, rank: { mini: 1 } } });
    assert.deepEqual(JSON.parse(readFileSync(f.file, 'utf8')), { rank: { mini: 1 } });
    const w = (await call('GET', '/api/workers')).obj;
    assert.deepEqual(w.workers.map((x) => [x.name, x.rank]), [['mini', 1], ['pc', null]]);
    assert.deepEqual(await call('POST', '/api/workers/offer', offer('100-2-1')), { code: 200, obj: { state: 'reserved', worker: 'mini' } }, 'mini is slower than this Mac, but first');
    await call('POST', '/api/workers/cancel', { id: '100-2-1' });
    assert.deepEqual(await call('POST', '/api/workers/rank', { name: 'mini', rank: null }), { code: 200, obj: { ok: true, rank: {} } });
    assert.deepEqual(JSON.parse(readFileSync(f.file, 'utf8')), { rank: {} });
    assert.equal((await call('POST', '/api/workers/offer', offer('100-3-1'))).obj.worker, 'pc');
    await made.close();
  } finally { f.done(); }
});

test('POST /api/workers/rank: a bad body → 400 and no file; a 65th name → 400 and the file stays', async () => {
  const f = fake();
  try {
    const { call, made } = build(f);
    for (const b of [{ name: '../x', rank: 1 }, { name: 'mini' }, { name: 'mini', rank: 0 }, { name: 'mini', rank: RANK_TOP + 1 },
      { name: 'mini', rank: 1.5 }, { name: 'mini', rank: '1' }, [{ name: 'mini', rank: 1 }], null]) {
      assert.deepEqual(await call('POST', '/api/workers/rank', b), { code: 400, obj: { error: 'bad rank' } }, JSON.stringify(b));
      assert.equal(readFile(f.file), null, JSON.stringify(b));
    }
    await made.close();
    writeFileSync(f.file, JSON.stringify({ rank: Object.fromEntries(Array.from({ length: OFF_MAX }, (_, i) => [`w${i}`, 1])) }));
    const full = build(f);
    const before = readFile(f.file);
    assert.deepEqual(await full.call('POST', '/api/workers/rank', { name: 'w64', rank: 1 }), { code: 400, obj: { error: 'bad rank' } });
    assert.equal(readFile(f.file), before);
    assert.equal((await full.call('POST', '/api/workers/rank', { name: 'w3', rank: 2 })).code, 200, 'a name already in the order is fine');
    await full.made.close();
  } finally { f.done(); }
});

test('POST /api/workers/rank: a write error → 500 with the fixed text, no path, the book unchanged', { skip: process.getuid?.() === 0 ? 'root can write a read-only folder' : false }, async () => {
  const f = fake();
  try {
    const { call, made, lines } = build(f);
    chmodSync(f.central, 0o500);
    let r;
    try {
      r = await call('POST', '/api/workers/rank', { name: 'mini', rank: 1 });
    } finally { chmodSync(f.central, 0o700); }
    assert.deepEqual(r, { code: 500, obj: { error: 'test workers error' } });
    assert.equal(lines.some((l) => l.includes(f.tmp)), false, 'the log has no path');
    assert.equal(readFile(f.file), null);
    assert.equal((await call('POST', '/api/workers/offer', offer('100-1-1'))).obj.worker, 'pc', 'no order in the book');
    await made.close();
  } finally { f.done(); }
});

test('the rank file at build: {"rank":{"mini":1}} → mini first; a bad file → no order', async () => {
  const f = fake();
  try {
    writeFileSync(f.file, JSON.stringify({ rank: { mini: 1 } }));
    const a = build(f);
    assert.equal((await a.call('POST', '/api/workers/offer', offer('100-1-1'))).obj.worker, 'mini');
    await a.made.close();
    writeFileSync(f.file, '{not json');
    const b = build(f);
    assert.equal((await b.call('POST', '/api/workers/offer', offer('100-2-1'))).obj.worker, 'pc');
    await b.made.close();
  } finally { f.done(); }
});

test('readRank and rankOf: bad names and places are dropped; at most OFF_MAX names', () => {
  const f = fake();
  try {
    assert.deepEqual([...readRank(f.file)], [], 'no file');
    writeFileSync(f.file, JSON.stringify({ rank: { mini: 1, '../x': 1, pc: 0, box: 2.5, top: RANK_TOP + 1, tv: '3', ok: RANK_TOP } }));
    assert.deepEqual([...readRank(f.file)], [['mini', 1], ['ok', RANK_TOP]]);
    writeFileSync(f.file, JSON.stringify({ rank: [1, 2] }));
    assert.deepEqual([...readRank(f.file)], [], 'an array is no order');
    writeFileSync(f.file, JSON.stringify({ rank: Object.fromEntries(Array.from({ length: OFF_MAX + 5 }, (_, i) => [`w${i}`, 1])) }));
    assert.equal(readRank(f.file).size, OFF_MAX);
  } finally { f.done(); }
  assert.deepEqual(rankOf({ name: 'mini', rank: 3 }), { name: 'mini', rank: 3 });
  assert.deepEqual(rankOf({ name: 'mini', rank: null }), { name: 'mini', rank: null });
  assert.equal(rankOf({ name: 'mini', rank: 0 }), null);
});

test('POST /api/workers/rank with @here: the file and GET /api/workers hold its place; another @ name → 400', async () => {
  const f = fake();
  try {
    const { call, made } = build(f);
    let w = (await call('GET', '/api/workers')).obj;
    assert.deepEqual([w.hereName, w.hereRank], ['@here', null]);
    assert.deepEqual(await call('POST', '/api/workers/rank', { name: '@here', rank: 2 }), { code: 200, obj: { ok: true, rank: { '@here': 2 } } });
    assert.deepEqual(JSON.parse(readFileSync(f.file, 'utf8')), { rank: { '@here': 2 } });
    w = (await call('GET', '/api/workers')).obj;
    assert.deepEqual([w.hereName, w.hereRank], [HERE_NAME, 2]);
    assert.deepEqual(w.workers.map((x) => x.name), ['mini', 'pc'], 'this computer is no worker of the list');
    assert.deepEqual(await call('POST', '/api/workers/rank', { name: '@other', rank: 1 }), { code: 400, obj: { error: 'bad rank' } });
    await made.close();
    writeFileSync(f.file, JSON.stringify({ rank: { '@here': 1, mini: 2 } }));
    const again = build(f);
    assert.equal((await again.call('GET', '/api/workers')).obj.hereRank, 1, 'read at build');
    await again.made.close();
  } finally { f.done(); }
});

test('GET /api/workers lists a ranked worker that does not poll, with its place', async () => {
  const f = fake();
  try {
    writeFileSync(f.file, JSON.stringify({ rank: { mini: 1, box: 2, '@here': 3, pc: 4 } }));
    const { call, made } = build(f);
    const w = (await call('GET', '/api/workers')).obj;
    assert.deepEqual(w.workers.map((x) => [x.name, x.rank, x.off, x.polling]), [['box', 2, false, false], ['mini', 1, false, true], ['pc', 4, false, true]]);
    assert.equal(w.hereRank, 3);
    await made.close();
  } finally { f.done(); }
});

test('POST /api/workers/offer with ahead: a worker above this Mac → 200; none free → 204, never 202; the same id after its window → 410; a bad ahead → 400', async () => {
  const f = fake();
  try {
    let t = 1_000_000;
    const { call, made } = build(f, { now: () => t });
    const ahead = (id, need = 2) => ({ ...offer(id), need, ahead: true });
    assert.equal((await call('POST', '/api/workers/offer', ahead('100-0-1'))).code, 204, 'no order');
    await call('POST', '/api/workers/rank', { name: 'mini', rank: 1 });
    await call('POST', '/api/workers/rank', { name: '@here', rank: 2 });
    assert.deepEqual(await call('POST', '/api/workers/offer', ahead('101-0-1', 6)), { code: 200, obj: { state: 'reserved', worker: 'mini' } });
    assert.equal((await call('POST', '/api/workers/offer', ahead('102-0-1'))).code, 204, 'mini is full; pc is not above this Mac');
    assert.equal((await call('POST', '/api/workers/offer', { ...offer('103-0-1'), ahead: 'yes' })).code, 400);
    t += 10_000;
    assert.deepEqual(await call('POST', '/api/workers/offer', ahead('101-0-1', 6)), { code: 410, obj: { state: 'expired' } });
    await made.close();
  } finally { f.done(); }
});

/** Builds the routes with a fake worker port that listens; gives also `remote()` (the pool's remote.json) and its folder. */
async function buildPort(f) {
  const pool = f.ctx.ENV.CHECK_SLOT_DIR;
  mkdirSync(pool, { recursive: true });
  writeFileSync(path.join(f.central, 'workers.json'), JSON.stringify({ bind: '127.0.0.1', port: 4999 }));
  const b = build(f, { start: () => ({ ready: Promise.resolve(), close: async () => {} }) });
  await b.made.started;
  const file = path.join(pool, 'remote.json');
  return { ...b, pool, remoteFile: file, remote: () => JSON.parse(readFileSync(file, 'utf8')) };
}
const MINE = { url: 'http://127.0.0.1:4898', pid: process.pid };

test('remote.json has ahead: true only while a worker is above this Mac; a file of another live dashboard stays', async () => {
  const f = fake();
  try {
    const b = await buildPort(f);
    const rank = (name, place) => b.call('POST', '/api/workers/rank', { name, rank: place });
    assert.deepEqual(b.remote(), MINE);
    await rank('mini', 1);
    assert.deepEqual(b.remote(), MINE, 'no place of this Mac');
    await rank('@here', 2);
    assert.deepEqual(b.remote(), { ...MINE, ahead: true });
    await rank('mini', 2);
    assert.deepEqual(b.remote(), MINE, 'a tie is not above');
    await rank('mini', 1);
    await rank('@here', null);
    assert.deepEqual(b.remote(), MINE);
    const other = { url: 'http://127.0.0.1:4777', pid: process.ppid };
    writeFileSync(b.remoteFile, JSON.stringify(other));
    assert.equal((await rank('@here', 2)).code, 200);
    assert.deepEqual(b.remote(), other);
    await b.made.close();
    // the saved order counts at the next start
    rmSync(b.remoteFile);
    const again = await buildPort(f);
    assert.deepEqual(again.remote(), { ...MINE, ahead: true });
    await again.made.close();
  } finally { f.done(); }
});

test('remote.json that could not be written: the save counts, one log line, and the next GET writes it; another live dashboard keeps its file', { skip: process.getuid?.() === 0 ? 'root can write a read-only folder' : false }, async () => {
  const f = fake();
  const pool = f.ctx.ENV.CHECK_SLOT_DIR;
  try {
    const b = await buildPort(f);
    const rank = (name, place) => b.call('POST', '/api/workers/rank', { name, rank: place });
    const logged = () => b.lines.filter((l) => l === 'test workers: remote.json could not be written').length;
    await rank('mini', 1);
    chmodSync(pool, 0o500);
    assert.equal((await rank('@here', 2)).code, 200);
    await b.call('GET', '/api/workers');
    assert.deepEqual(b.remote(), MINE, 'the old file');
    assert.equal(logged(), 1, 'a failed retry logs nothing');
    chmodSync(pool, 0o700);
    await b.call('GET', '/api/workers');
    assert.deepEqual(b.remote(), { ...MINE, ahead: true });
    // the other direction
    chmodSync(pool, 0o500);
    assert.equal((await rank('@here', null)).code, 200);
    assert.deepEqual(b.remote(), { ...MINE, ahead: true });
    chmodSync(pool, 0o700);
    await b.call('GET', '/api/workers');
    assert.deepEqual(b.remote(), MINE);
    // another live dashboard takes the file while the retry waits
    chmodSync(pool, 0o500);
    await rank('@here', 2);
    chmodSync(pool, 0o700);
    const other = { url: 'http://127.0.0.1:4777', pid: process.ppid };
    writeFileSync(b.remoteFile, JSON.stringify(other));
    await b.call('GET', '/api/workers');
    assert.deepEqual(b.remote(), other);
    await b.made.close();
  } finally {
    if (existsSync(pool)) chmodSync(pool, 0o700);
    f.done();
  }
});
