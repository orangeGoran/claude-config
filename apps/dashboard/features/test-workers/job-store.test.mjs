// The jobs of the test workers over a dashboard restart: the job files, the restore of the book and the real ports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { BEAT_MS, KEEP_MS, makeBook, READ_MS, RECEIPT_MS } from './book.mjs';
import { JOBS_DIR, makeJobStore } from './job-store.mjs';
import { testWorkersRoutes } from './routes.mjs';

const ORIGIN = 'https://github.com/example/claude-config.git';
const ID = '812-3-1';
const spec = (over = {}) => ({ id: ID, origin: ORIGIN, sha: 'a'.repeat(40), suite: 'full', part: 2, parts: 3, args: [], need: 2, os: 'any', project: 'acme-web', ...over });
const DONE = { code: 1, output: 'not ok 1 - x\n', root: '/w/1', cut: 0 };

/** One job folder and one clock; `start()` gives a new book on them, as a dashboard restart does. */
function setup(t, { alive = () => true } = {}) {
  const dir = path.join(mkdtempSync(path.join(os.tmpdir(), 'job-store-')), 'jobs');
  t.after(() => rmSync(path.dirname(dir), { recursive: true, force: true }));
  let clock = 1_000_000;
  const start = () => {
    const book = makeBook({ now: () => clock });
    return { book, count: book.setStore(makeJobStore(dir, { alive })) };
  };
  return { dir, start, tick: (ms) => { clock += ms; }, files: () => (existsSync(dir) ? readdirSync(dir) : []) };
}

/** `mini` polls and gets the job of `s`. */
async function hand(book, s = spec(), caps = []) {
  book.seen('mini', { budget: 6, os: 'linux', caps });
  const poll = book.wait('mini');
  assert.equal(book.offer(s).state, 'reserved');
  if (s.patch && !s.snapshot) assert.equal(book.patch(s.id, { sha256: 'b'.repeat(64), data: Buffer.from('x') }), 'ok');
  assert.equal(book.confirm(s.id), 'given');
  return poll.promise;
}

test('a result that comes after a restart counts, and the run reads it', async (t) => {
  const s = setup(t);
  const a = s.start();
  await hand(a.book);
  a.book.beat('mini', ID, { seq: 1, phase: 'test' });
  s.tick(BEAT_MS + READ_MS);
  const b = s.start();
  assert.equal(b.count, 1);
  assert.equal(b.book.job(ID).state, 'run', 'the time of the restart is no time without a beat or a read');
  assert.equal(b.book.liveJobs()[0].project, 'acme-web');
  assert.equal(b.book.done('mini', ID, DONE), 'ok');
  assert.deepEqual(b.book.job(ID), { state: 'done', worker: 'mini', ...DONE });
});

test('a result that the run did not read before the restart is still there; its file goes after KEEP_MS', async (t) => {
  const s = setup(t);
  const a = s.start();
  await hand(a.book);
  a.book.done('mini', ID, DONE);
  const b = s.start();
  assert.deepEqual(b.book.job(ID), { state: 'done', worker: 'mini', ...DONE });
  assert.equal(b.book.done('mini', ID, DONE), 'ok', 'the worker did not get the first answer');
  s.tick(KEEP_MS);
  b.book.expire();
  assert.equal(b.book.job(ID), null);
  assert.deepEqual(s.files(), []);
});

test('a refusal is kept with its reason', async (t) => {
  const s = setup(t);
  const a = s.start();
  await hand(a.book);
  a.book.done('mini', ID, { refused: 'setup failed' });
  assert.deepEqual(s.start().book.job(ID), { state: 'refused', worker: 'mini', reason: 'setup failed' });
});

test('a job whose answer the worker never got is handed again after the restart', async (t) => {
  const s = setup(t);
  await hand(s.start().book);
  const { book } = s.start();
  book.seen('mini', { budget: 6, os: 'linux' });
  const poll = book.wait('mini');
  s.tick(RECEIPT_MS);
  book.expire();
  assert.equal((await poll.promise).id, ID);
});

test('a worker that is gone after the restart loses its job, and the file goes', async (t) => {
  const s = setup(t);
  const a = s.start();
  await hand(a.book);
  a.book.beat('mini', ID);
  const { book } = s.start();
  s.tick(BEAT_MS);
  assert.deepEqual(book.job(ID), { state: 'lost', worker: 'mini', reason: 'no beat' });
  assert.deepEqual(s.files(), []);
});

for (const [kind, over] of [['patch', { patch: true }], ['snapshot', { patch: true, snapshot: true, root: '/runs/acme-web' }]]) {
  test(`a ${kind} job is kept only from the moment that the worker has its files`, async (t) => {
    const s = setup(t);
    const a = s.start();
    await hand(a.book, spec(over), ['patch', 'snapshot']);
    a.book.beat('mini', ID, { seq: 1, phase: 'checkout' });
    assert.equal(s.start().count, 0);
    a.book.beat('mini', ID, { seq: 2, phase: 'install' });
    const b = s.start();
    assert.equal(b.count, 1);
    assert.equal(b.book.beat('mini', ID), 'ok');
  });
}

test('a cancelled job, a queued job and a reserved job leave no file', async (t) => {
  const s = setup(t);
  const { book } = s.start();
  await hand(book);
  assert.deepEqual(s.files(), [`${ID}.json`]);
  book.cancel(ID);
  assert.deepEqual(s.files(), []);
  book.offer(spec({ id: '812-4-1' }));
  book.wait('mini');
  book.expire();
  assert.equal(book.job('812-4-1').state, 'reserved');
  assert.deepEqual(s.files(), []);
});

test('load(): a gone wrapper, a bad file and a temp file are deleted; a file has mode 0600', (t) => {
  const s = setup(t, { alive: (pid) => pid === 812 });
  const store = makeJobStore(s.dir, { alive: (pid) => pid === 812 });
  store.save({ id: ID, state: 'run' });
  assert.equal(statSync(path.join(s.dir, `${ID}.json`)).mode & 0o777, 0o600);
  store.save({ id: '900-1-1', state: 'run' });
  writeFileSync(path.join(s.dir, '812-9-1.json'), '{"id":');
  writeFileSync(path.join(s.dir, '.tmp-1-812-8-1'), '');
  assert.deepEqual(store.load(), [{ id: ID, state: 'run' }]);
  assert.deepEqual(s.files(), [`${ID}.json`]);
  assert.equal(s.start().count, 0, 'a record with no spec is not taken');
});

test('a store that cannot write changes no job', async () => {
  const book = makeBook();
  const fail = () => { throw new Error('ENOSPC'); };
  book.setStore({ load: () => [], save: fail, drop: fail });
  await hand(book);
  assert.equal(book.done('mini', ID, DONE), 'ok');
  assert.equal(book.job(ID).code, 1);
});

/** A context with a real worker port on 127.0.0.1; `up()` builds the routes, as a dashboard start does. */
async function dashboard(t) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'job-restart-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const [pool, central] = ['pool', 'central'].map((n) => path.join(tmp, n));
  mkdirSync(pool); mkdirSync(central);
  const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  writeFileSync(path.join(central, 'workers.json'), JSON.stringify({ bind: '127.0.0.1', port }));
  const ctx = { json: () => {}, ENV: { CHECK_SLOT_DIR: pool }, allProjects: () => [], gitRaw: async () => ({ ok: false }), CENTRAL: central, PORT: 4898,
    loadJson: (_f, d) => d, writeJsonFile: () => {}, holdsLock: () => false, notifyMac: () => {}, telegramNow: () => null };
  const here = { state: () => ({ speed: null, measuring: false }), start() {}, stop() {} };
  const up = async () => { const lines = []; const made = testWorkersRoutes(ctx, { log: (l) => lines.push(l), here }); await made.started; return { ...made, lines }; };
  const send = (what, body) => fetch(`http://127.0.0.1:${port}/worker/${what}?name=mini`, { method: 'POST', body: JSON.stringify(body),
    headers: { authorization: `Bearer ${JSON.parse(readFileSync(path.join(central, 'workers.json'), 'utf8')).token}`, 'content-type': 'application/json' } });
  return { pool, central, up, send };
}

test('real ports: the done of a worker gets 200 after a restart, not 404', async (t) => {
  const d = await dashboard(t);
  // the wrapper pid of the id must be alive: this process
  const id = `${process.pid}-3-1`;
  const a = await d.up();
  await hand(a.book, spec({ id }));
  await a.close();
  const b = await d.up();
  try {
    assert.ok(b.lines.includes('test workers: 1 job(s) kept from before the restart'));
    assert.equal((await d.send('done', { id, ...DONE })).status, 200);
    assert.equal(b.book.job(id).output, DONE.output);
  } finally { await b.close(); }
});

test('a second dashboard beside a live one takes no jobs and deletes none', async (t) => {
  const d = await dashboard(t);
  const dir = path.join(d.central, JOBS_DIR);
  makeJobStore(dir).save({ id: `${process.pid}-3-1`, state: 'run', worker: 'mini', hold: 2, spec: spec() });
  // the parent of the test process is alive and is not this process
  writeFileSync(path.join(d.pool, 'remote.json'), JSON.stringify({ url: 'http://127.0.0.1:4899', pid: process.ppid }));
  const b = await d.up();
  try {
    assert.deepEqual(b.book.liveJobs(), []);
    assert.equal(readdirSync(dir).length, 1);
  } finally { await b.close(); }
});
