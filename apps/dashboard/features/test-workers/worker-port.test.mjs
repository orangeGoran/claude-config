import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { packRecords, readRecords } from '../../../test-worker/snapshot-format.mjs';
import { makeBook } from './book.mjs';
import { makeSnaps } from './snapshot.mjs';
import { speedOf, startWorkerPort } from './worker-port.mjs';

const TOKEN = 'sk-test-' + '0'.repeat(56);

/** Starts a worker port on 127.0.0.1 and a free port with a short poll; gives the book, a request helper and close. `book` and `snaps` can be fakes. */
async function start(pollMs = 300, { book = makeBook(), snaps } = {}) {
  const lines = [];
  const wp = startWorkerPort({ bind: '127.0.0.1', port: 0, token: TOKEN, book, snaps, log: (l) => lines.push(l), pollMs });
  await wp.ready;
  const port = wp.server.address().port;
  /**
   * Sends one request; gives `{ code, body, raw, headers }` (`body` parsed only for a JSON answer).
   * `abort` (a promise) closes the request when it resolves: the answer is then `{ code: 'aborted' }`. When `abort` rejects,
   * the request closes and the call rejects with that error. A request error before that rejects the call.
   */
  const call = (method, p, { token = TOKEN, body, abort } = {}) => new Promise((resolve, reject) => {
    const headers = token === null ? {} : { authorization: 'Bearer ' + token };
    const data = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    if (data) headers['content-type'] = 'application/json';
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks);
        const json = String(res.headers['content-type'] || '').startsWith('application/json');
        resolve({ code: res.statusCode, body: json && raw.length ? JSON.parse(raw.toString('utf8')) : null, raw, headers: res.headers });
      });
    });
    let closing = false;
    req.on('error', (e) => (closing ? resolve({ code: 'aborted' }) : reject(e)));
    abort?.then(() => { closing = true; req.destroy(); }, (e) => { reject(e); req.destroy(); });
    req.end(data);
  });
  return { book, call, lines, close: () => wp.close() };
}

const spec = (id) => ({ id, origin: 'https://github.com/example/claude-config.git', sha: 'b'.repeat(40), suite: 'full',
  part: 1, parts: 1, args: [], need: 2 });
const NEXT = '/worker/next?name=mini&budget=6&os=darwin';

/**
 * Waits until the book of `s` holds the poll of a worker, or, with `open` false, a worker with no poll (a fixed sleep is
 * too short on a loaded computer).
 */
async function polled(s, open = true) {
  const end = Date.now() + 20000;
  while (!s.book.workers().some((w) => w.polling === open)) {
    assert.ok(Date.now() < end, `no worker with ${open ? 'an open' : 'a closed'} poll in the book in 20 s`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

test('no token, a wrong token of the same length and of another length → 401', async () => {
  const s = await start();
  try {
    assert.equal((await s.call('GET', NEXT, { token: null })).code, 401);
    assert.equal((await s.call('GET', NEXT, { token: 'sk-test-' + '1'.repeat(56) })).code, 401);
    assert.equal((await s.call('GET', NEXT, { token: 'sk-test-0000' })).code, 401);
  } finally { await s.close(); }
});

test('a bad name or budget → 400; an unknown path with the token → 404', async () => {
  const s = await start();
  try {
    assert.equal((await s.call('GET', '/worker/next?name=bad%20name&budget=6')).code, 400);
    assert.equal((await s.call('GET', '/worker/next?name=mini&budget=0')).code, 400);
    assert.equal((await s.call('GET', '/worker/other')).code, 404);
  } finally { await s.close(); }
});

test('next with no job → 204 after pollMs', async () => {
  const s = await start(200);
  try {
    const t0 = Date.now();
    assert.equal((await s.call('GET', NEXT)).code, 204);
    assert.ok(Date.now() - t0 >= 180);
  } finally { await s.close(); }
});

test('next while a confirmed job arrives → 200 with the job', async () => {
  const s = await start(2000);
  try {
    const p = s.call('GET', NEXT);
    await polled(s);
    assert.equal(s.book.offer(spec('1-1-1')).state, 'reserved');
    assert.equal(s.book.confirm('1-1-1'), 'given');
    const r = await p;
    assert.equal(r.code, 200);
    assert.equal(r.body.id, '1-1-1');
    assert.equal(r.body.sha, 'b'.repeat(40));
  } finally { await s.close(); }
});

test('a second next of the same name ends the first with 204', async () => {
  const s = await start(2000);
  try {
    const first = s.call('GET', NEXT);
    await polled(s);
    const second = s.call('GET', NEXT);
    assert.equal((await first).code, 204);
    await polled(s);
    s.book.offer(spec('1-1-1'));
    s.book.confirm('1-1-1');
    assert.equal((await second).code, 200);
  } finally { await s.close(); }
});

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = 'abcdef22-2222-4222-8222-222222222222';

test('two polls of one name with two ids: the second gets 409 name in use, the first stays open and gets the job', async () => {
  const s = await start(5000);
  try {
    const first = s.call('GET', `${NEXT}&worker=${ID_A}`);
    await polled(s);
    const second = await s.call('GET', `${NEXT}&worker=${ID_B}`);
    assert.equal(second.code, 409);
    assert.deepEqual(second.body, { error: 'name in use' });
    assert.equal(s.book.workers()[0].polling, true);
    assert.equal(s.book.offer(spec('1-1-1')).state, 'reserved');
    assert.equal(s.book.confirm('1-1-1'), 'given');
    const r = await first;
    assert.equal(r.code, 200);
    assert.equal(r.body.id, '1-1-1');
  } finally { await s.close(); }
});

test('a bad worker id → 400 and no worker in the book; a good id with no token → 401', async () => {
  const s = await start();
  try {
    for (const bad of ['x', '', ID_B.toUpperCase()]) {
      const r = await s.call('GET', `${NEXT}&worker=${bad}`);
      assert.equal(r.code, 400, bad);
      assert.deepEqual(r.body, { error: 'bad query' });
    }
    assert.equal((await s.call('GET', `${NEXT}&worker=${ID_A}`, { token: null })).code, 401);
    assert.deepEqual(s.book.workers(), []);
  } finally { await s.close(); }
});

test('a client that closes its poll gets no job; the job stays for the next poll', async () => {
  // the poll time is longer than the wait of polled(), so only the closed socket ends a poll; the clock of the book stands
  // still, so the reservation (RESERVE_MS) does not end on a loaded computer
  const s = await start(60000, { book: makeBook({ now: () => 1_000_000 }) });
  try {
    assert.equal((await s.call('GET', NEXT, { abort: polled(s) })).code, 'aborted');
    await polled(s, false);
    // a reservation needs a live poll: take one, then close it before the confirm
    let close;
    const held = s.call('GET', NEXT, { abort: new Promise((r) => { close = r; }) });
    await polled(s);
    assert.equal(s.book.offer(spec('1-1-1')).state, 'reserved');
    close();
    assert.equal((await held).code, 'aborted');
    await polled(s, false);
    assert.equal(s.book.confirm('1-1-1'), 'waiting');
    const r = await s.call('GET', NEXT);
    assert.equal(r.code, 200);
    assert.equal(r.body.id, '1-1-1');
  } finally { await s.close(); }
});

test('done with a 13 MB body → 413; beat of a lost job → 410; beat of an unknown job → 404', async () => {
  const s = await start(2000);
  try {
    const poll = s.call('GET', NEXT);
    await polled(s);
    s.book.offer(spec('1-1-1'));
    s.book.confirm('1-1-1');
    await poll;
    const big = Buffer.from(JSON.stringify({ id: '1-1-1', code: 0, output: 'x'.repeat(13 * 1024 * 1024) }));
    assert.equal((await s.call('POST', '/worker/done?name=mini', { body: big })).code, 413);
    assert.equal((await s.call('POST', '/worker/beat?name=mini', { body: { id: '1-1-1' } })).code, 200);
    s.book.cancel('1-1-1');
    assert.equal((await s.call('POST', '/worker/beat?name=mini', { body: { id: '1-1-1' } })).code, 410);
    assert.equal((await s.call('POST', '/worker/beat?name=mini', { body: { id: '9-9-9' } })).code, 404);
  } finally { await s.close(); }
});

test('a beat with a status → 200 and liveJobs() has it; a beat with a bad status → 200 and status null', async () => {
  const s = await start(2000);
  try {
    const poll = s.call('GET', NEXT);
    await polled(s);
    s.book.offer(spec('1-1-1'));
    s.book.confirm('1-1-1');
    await poll;
    const status = { seq: 1, phase: 'test', elapsedMs: 125000, cpu: 412, rssKb: 1887436, procs: 14, pass: 233, fail: 1, skip: 0,
      files: ['apps/dashboard/test/x.test.mjs'], fileCount: 1, silentMs: 4000, warn: false };
    assert.equal((await s.call('POST', '/worker/beat?name=mini', { body: { id: '1-1-1', status } })).code, 200);
    const got = s.book.liveJobs()[0].status;
    assert.equal(typeof got.ageMs, 'number');
    const { ageMs, ...rest } = got;
    assert.deepEqual(rest, status);
    assert.equal((await s.call('POST', '/worker/beat?name=mini', { body: { id: '1-1-1', status: 'x' } })).code, 200);
    assert.equal(s.book.liveJobs()[0].status, null);
    assert.equal(s.book.liveJobs()[0].state, 'run');
  } finally { await s.close(); }
});

test('done of a running job → 200, and the job answer is done', async () => {
  const s = await start(2000);
  try {
    const poll = s.call('GET', NEXT);
    await polled(s);
    s.book.offer(spec('1-1-1'));
    s.book.confirm('1-1-1');
    await poll;
    const r = await s.call('POST', '/worker/done?name=mini', { body: { id: '1-1-1', code: 0, output: 'ok\n', root: '/tmp/job', cut: 0 } });
    assert.equal(r.code, 200);
    assert.equal(s.book.job('1-1-1').state, 'done');
  } finally { await s.close(); }
});

// --- caps and the patch route (a run with uncommitted changes) ---

const NEXT_PATCH = `${NEXT}&caps=patch`;
const SHA = 'c'.repeat(64);

/** Gives a running patch job `1-1-1` of `mini` with the patch bytes `data`. */
async function patchJob(s, data) {
  const poll = s.call('GET', NEXT_PATCH);
  await polled(s);
  assert.equal(s.book.offer({ ...spec('1-1-1'), patch: true }).state, 'reserved');
  assert.equal(s.book.patch('1-1-1', { sha256: SHA, data }), 'ok');
  assert.equal(s.book.confirm('1-1-1'), 'given');
  const r = await poll;
  assert.deepEqual(r.body.patch, { sha256: SHA, bytes: data.length });
}

test('next with caps=patch reaches book.seen with [patch]; a bad caps value → 400', async () => {
  const s = await start(100);
  const got = [];
  const seen = s.book.seen;
  s.book.seen = (name, w) => { got.push(w.caps); return seen(name, w); };
  try {
    assert.equal((await s.call('GET', NEXT_PATCH)).code, 204);
    assert.deepEqual(got, [['patch']]);
    assert.equal((await s.call('GET', `${NEXT}&caps=Patch`)).code, 400);
    assert.equal((await s.call('GET', `${NEXT}&caps=patch,,x`)).code, 400);
    assert.equal((await s.call('GET', `${NEXT}&caps=a,b,c,d,e,f,g,h,i`)).code, 400);
  } finally { await s.close(); }
});

test('speedOf(): three good values → the score; a missing or bad value, or a speedAt over 60 s ahead → null', () => {
  const q = (s) => new URLSearchParams(s);
  const now = 1000000;
  assert.deepEqual(speedOf(q('speed=40000&speedAt=5&speedV=1'), now), { ms: 40000, at: 5, v: 1 });
  assert.deepEqual(speedOf(q('speed=3600000&speedAt=1060000&speedV=1000'), now), { ms: 3600000, at: 1060000, v: 1000 });
  for (const bad of ['speedAt=5&speedV=1', 'speed=40000&speedV=1', 'speed=40000&speedAt=5', 'speed=0&speedAt=5&speedV=1',
    'speed=3600001&speedAt=5&speedV=1', 'speed=40000&speedAt=5&speedV=abc', 'speed=40000&speedAt=5&speedV=0',
    'speed=4.5&speedAt=5&speedV=1', 'speed=40000&speedAt=-1&speedV=1', 'speed=40000&speedAt=1060001&speedV=1', '']) {
    assert.equal(speedOf(q(bad), now), null, bad);
  }
});

test('a poll with a speed score reaches book.seen with it; a bad score gets the normal 204 and speed null', async () => {
  const s = await start(100);
  const got = [];
  const seen = s.book.seen;
  s.book.seen = (name, w) => { got.push(w.speed); return seen(name, w); };
  try {
    assert.equal((await s.call('GET', `${NEXT_PATCH}&speed=40000&speedAt=1&speedV=1`)).code, 204);
    assert.equal((await s.call('GET', `${NEXT_PATCH}&speed=bad&speedAt=1&speedV=1`)).code, 204);
    assert.equal((await s.call('GET', NEXT_PATCH)).code, 204);
    assert.deepEqual(got, [{ ms: 40000, at: 1, v: 1 }, null, null]);
    assert.equal(s.book.workers()[0].speed, null, 'the last poll had no score');
  } finally { await s.close(); }
});

test('GET /worker/patch: no token 401; the given worker 200 with the exact bytes; another name 410; unknown id 404; bad query 400', async () => {
  const s = await start(2000);
  try {
    const data = Buffer.from([0, 1, 2, 250, 255, 10]);
    await patchJob(s, data);
    assert.equal((await s.call('GET', '/worker/patch?id=1-1-1&name=mini', { token: null })).code, 401);
    const r = await s.call('GET', '/worker/patch?id=1-1-1&name=mini');
    assert.equal(r.code, 200);
    assert.equal(r.headers['content-type'], 'application/octet-stream');
    assert.equal(r.headers['content-length'], String(data.length));
    assert.deepEqual(r.raw, data);
    assert.equal((await s.call('GET', '/worker/patch?id=1-1-1&name=laptop')).code, 410);
    assert.equal((await s.call('GET', '/worker/patch?id=9-9-9&name=mini')).code, 404);
    assert.equal((await s.call('GET', '/worker/patch?id=1-1-1&name=bad%20name')).code, 400);
    assert.equal((await s.call('GET', '/worker/patch?id=abc&name=mini')).code, 400);
  } finally { await s.close(); }
});

test('GET /worker/patch of an empty patch → 200 with Content-Length 0', async () => {
  const s = await start(2000);
  try {
    await patchJob(s, Buffer.alloc(0));
    const r = await s.call('GET', '/worker/patch?id=1-1-1&name=mini');
    assert.equal(r.code, 200);
    assert.equal(r.headers['content-length'], '0');
    assert.equal(r.raw.length, 0);
  } finally { await s.close(); }
});

// --- the snapshot routes ---

const LIST = '/worker/manifest?id=1-1-1&name=mini';
const FILES = '/worker/files?id=1-1-1&name=mini';
const hex = (n) => n.toString(16).padStart(64, '0');

/** Starts the port with a fake book and fake snaps; a test sets `f.job`, `f.list` and `f.batch`. `f.calls` holds the calls of snaps. */
async function startSnap() {
  const f = { job: { root: '/runs/acme-web', only: false }, list: { state: 'building' }, batch: { error: 'unknown' }, calls: [] };
  const book = { snapshotOf: (name, id) => { f.calls.push(['snapshotOf', name, id]); return f.job; } };
  const snaps = {
    manifest: (id, root, only) => { f.calls.push(['manifest', id, root, only]); return f.list; },
    batch: async (id, want) => { f.calls.push(['batch', id, want]); return f.batch; },
    drop: (id) => { f.calls.push(['drop', id]); },
  };
  return { ...(await start(300, { book, snaps })), f, snaps };
}

test('the snapshot routes: no token → 401; a bad id or name → 400; no call reaches the book', async () => {
  const s = await startSnap();
  try {
    const body = { want: [hex(1)] };
    assert.equal((await s.call('GET', LIST, { token: null })).code, 401);
    assert.equal((await s.call('POST', FILES, { token: null, body })).code, 401);
    for (const q of ['id=abc&name=mini', 'id=1-1-1&name=bad%20name', 'name=mini']) {
      assert.equal((await s.call('GET', `/worker/manifest?${q}`)).code, 400, q);
      assert.equal((await s.call('POST', `/worker/files?${q}`, { body })).code, 400, q);
    }
    assert.deepEqual(s.f.calls, []);
  } finally { await s.close(); }
});

test('GET /worker/manifest: 202, 200, 413, 422; a gone job 410 that keeps the list; an unknown job 404', async () => {
  const s = await startSnap();
  const get = async () => { const r = await s.call('GET', LIST); return [r.code, r.body]; };
  try {
    assert.deepEqual(await get(), [202, { state: 'building' }]);
    assert.deepEqual(s.f.calls, [['snapshotOf', 'mini', '1-1-1'], ['manifest', '1-1-1', '/runs/acme-web', false]]);
    s.f.job = { root: '/runs/acme-web', only: true };
    await get();
    assert.deepEqual(s.f.calls.at(-1), ['manifest', '1-1-1', '/runs/acme-web', true], 'a snapshot-only job');
    const list = { bytes: 4, subs: '', files: [['a.txt', '100644', 4, hex(1)]] };
    s.f.list = { state: 'ready', ...list };
    assert.deepEqual(await get(), [200, list]);
    s.f.list = { state: 'too big' };
    assert.deepEqual(await get(), [413, { state: 'too big' }]);
    s.f.list = { state: 'failed' };
    assert.deepEqual(await get(), [422, { state: 'failed' }]);
    s.f.calls.length = 0;
    s.f.job = 'unknown';
    assert.deepEqual(await get(), [404, { state: 'unknown' }]);
    s.f.job = 'gone';
    assert.deepEqual(await get(), [410, { state: 'gone' }]);
    // the book says gone to another worker's name too: the list of the live job stays
    assert.deepEqual(s.f.calls.filter((c) => c[0] !== 'snapshotOf'), []);
  } finally { await s.close(); }
});

test('POST /worker/files: 200 with the gzip of the records; 409, 400 and 404 of the batch; a gone job 410', async () => {
  const s = await startSnap();
  const post = async () => { const r = await s.call('POST', FILES, { body: { want: [hex(1), hex(2)] } }); return [r.code, r.body]; };
  try {
    const items = [{ sha256: hex(1), bytes: Buffer.from([0, 10, 255]) }, { sha256: hex(2), bytes: Buffer.alloc(0) }];
    s.f.batch = { gz: zlib.gzipSync(packRecords(items)) };
    const r = await s.call('POST', FILES, { body: { want: [hex(1), hex(2)] } });
    assert.equal(r.code, 200);
    assert.equal(r.headers['content-type'], 'application/gzip');
    assert.equal(r.headers['content-length'], String(s.f.batch.gz.length));
    assert.deepEqual(readRecords(zlib.gunzipSync(r.raw)).map((x) => [x.sha256, [...x.bytes]]), [[hex(1), [0, 10, 255]], [hex(2), []]]);
    assert.deepEqual(s.f.calls.at(-1), ['batch', '1-1-1', [hex(1), hex(2)]]);
    s.f.batch = { error: 'changed' };
    assert.deepEqual(await post(), [409, { state: 'changed' }]);
    s.f.batch = { error: 'bad' };
    assert.deepEqual(await post(), [400, { state: 'bad' }]);
    s.f.batch = { error: 'unknown' };
    assert.deepEqual(await post(), [404, { state: 'unknown' }]);
    s.f.job = 'unknown';
    assert.deepEqual(await post(), [404, { state: 'unknown' }]);
    s.f.job = 'gone';
    assert.deepEqual(await post(), [410, { state: 'gone' }]);
    assert.deepEqual(s.f.calls.at(-1), ['snapshotOf', 'mini', '1-1-1']);
  } finally { await s.close(); }
});

test('a request of another worker for a live snapshot job → 410, and the list of the job stays', async () => {
  const book = makeBook();
  const list = { bytes: 4, subs: '', files: [['a.txt', '100644', 4, hex(1)]] };
  const snaps = makeSnaps({ gitRaw: null, list: async () => list });
  const s = await start(5000, { book, snaps });
  try {
    book.seen('mini', { budget: 8, os: 'darwin', caps: ['patch', 'snapshot'], speed: null });
    const poll = book.wait('mini');
    const spec = { id: '1-1-1', origin: 'https://github.com/example/acme-web.git', sha: 'c'.repeat(40), suite: 'full', part: 1, parts: 1, args: [], need: 1,
      os: 'any', patch: true, snapshot: true, root: '/runs/acme-web', project: 'acme-web' };
    assert.equal(book.offer(spec).state, 'reserved');
    book.confirm('1-1-1');
    assert.equal((await poll.promise).snapshot, true);
    assert.equal((await s.call('GET', LIST)).code, 202);
    await new Promise((r) => setImmediate(r));
    for (const [method, url] of [['GET', LIST], ['POST', FILES]]) {
      const r = await s.call(method, url.replace('name=mini', 'name=other'), method === 'POST' ? { body: { want: [hex(1)] } } : {});
      assert.deepEqual([r.code, r.body], [410, { state: 'gone' }], method);
    }
    // batch() knows a list only while the id is kept; manifest() would build it again
    assert.deepEqual(await snaps.batch('1-1-1', [hex(2)]), { error: 'bad' });
  } finally { await s.close(); }
});

test('POST /worker/files with a bad want → 400; 4,096 values pass; a body over 12 MB → 413', async () => {
  const s = await startSnap();
  const many = (n) => Array.from({ length: n }, (_, i) => hex(i));
  try {
    for (const body of [{ want: [] }, { want: many(4097) }, { want: [hex(1), hex(1)] }, { want: ['abc'] }, { want: [hex(10).toUpperCase()] },
      { want: [7] }, { want: 'x' }, {}, null, Buffer.from('{')]) {
      const r = await s.call('POST', FILES, { body });
      assert.deepEqual([r.code, r.body], [400, { error: 'bad body' }]);
    }
    assert.equal((await s.call('POST', FILES, { body: Buffer.alloc(13 * 1024 * 1024, 32) })).code, 413);
    assert.deepEqual(s.f.calls, []);
    s.f.batch = { gz: zlib.gzipSync('') };
    assert.equal((await s.call('POST', FILES, { body: { want: many(4096) } })).code, 200);
  } finally { await s.close(); }
});

test('an error inside a snapshot route → 500 with a fixed text, and the next request gets an answer', async () => {
  const s = await startSnap();
  const { manifest } = s.snaps;
  s.snaps.manifest = () => { throw new Error('ENOENT /runs/acme-web/secret'); };
  s.snaps.batch = async () => { throw new Error('ENOENT /runs/acme-web/secret'); };
  try {
    for (const r of [await s.call('GET', LIST), await s.call('POST', FILES, { body: { want: [hex(1)] } })]) {
      assert.equal(r.code, 500);
      assert.equal(r.raw.toString(), '{"error":"snapshot error"}');
    }
    s.snaps.manifest = manifest;
    assert.equal((await s.call('GET', LIST)).code, 202);
  } finally { await s.close(); }
});

test('with no snaps option both snapshot routes → 404', async () => {
  const s = await start();
  try {
    assert.deepEqual((await s.call('GET', LIST)).body, { error: 'not found' });
    const r = await s.call('POST', FILES, { body: { want: [hex(1)] } });
    assert.deepEqual([r.code, r.body], [404, { error: 'not found' }]);
  } finally { await s.close(); }
});

test('a listen error rejects ready and logs one line', async () => {
  const s = await start();
  const book = makeBook();
  const lines = [];
  // a second listener on a port in use
  const other = http.createServer();
  await new Promise((r) => other.listen(0, '127.0.0.1', r));
  try {
    const wp = startWorkerPort({ bind: '127.0.0.1', port: other.address().port, token: TOKEN, book, log: (l) => lines.push(l) });
    await assert.rejects(wp.ready);
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^test workers: the worker port did not start/);
  } finally { other.close(); await s.close(); }
});

test('next notes ver and updateError, a bad one is null; an asked update answers 200 { update: true }', async () => {
  const s = await start(3000);
  try {
    const sha = 'a'.repeat(40);
    const poll = s.call('GET', `${NEXT}&caps=patch,snapshot,update&ver=${sha}&updateError=merge`);
    await polled(s);
    const w = s.book.workers()[0];
    assert.deepEqual([w.version, w.updateError, w.canUpdate], [sha, 'merge', true]);
    assert.equal(s.book.update('mini'), true);
    const r = await poll;
    assert.deepEqual([r.code, r.body], [200, { update: true }]);
    const bad = s.call('GET', `${NEXT}&ver=HEAD&updateError=%3Cb%3E`);
    await polled(s);
    assert.deepEqual([s.book.workers()[0].version, s.book.workers()[0].updateError], [null, null]);
    await bad;
  } finally { await s.close(); }
});
