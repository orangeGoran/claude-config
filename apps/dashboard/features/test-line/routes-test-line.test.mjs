import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems } from '../../core/router.mjs';
import { machineCores } from '../../core/test-line.mjs';
import { TEST_LINE_NEEDS, testLineRoutes } from './routes.mjs';
import { chatOf, parentsOf, whoOf } from './line-rows.mjs';

const cores = machineCores();

/** Makes a fake context with a temp pool folder and two made-up projects; gives the routes, the calls and the paths. */
function fake() {
  const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'test-line-')));
  const pool = path.join(tmp, 'check-slots');
  const proj = (name) => ({ name, root: path.join(tmp, name), worktrees: path.join(tmp, 'worktrees', name),
    legacyWorktrees: path.join(tmp, 'worktrees') });
  const projects = [proj('acme-web'), proj('demo-api')];
  const calls = [];
  const ctx = {
    json: (res, code, obj) => { calls.push({ code, obj }); return obj; },
    ENV: { CHECK_SLOT_DIR: pool },
    allProjects: () => projects,
    tilde: (p) => p.replace(tmp, '~tmp'),
    // the keys of the branch suites (the fake suite below does not read them)
    holdsLock: () => true, fence: () => {}, pipelineBase: () => 'main', worktreeOf: (p, s) => path.join(tmp, 'wt', s),
    gitIn: async () => ({ ok: true, out: '' }), gitRaw: async () => ({ ok: true, code: 0, out: '', err: '' }),
    dashPushNow: () => null, longSprints: () => [], sprintsLoad: () => [], loadJson: (f, fb) => fb, notifyMac: () => {},
    CENTRAL: path.join(tmp, 'central'), pidAlive: () => false,
    chatNow: () => ({ chats: proc.chats }), addEvents: () => {}, workersNow: () => null,
  };
  // the open chats and the process tree that GET /api/test-line reads; a test sets them
  const proc = { chats: new Map(), tree: new Map(), reads: 0 };
  const suiteCalls = [];
  const suite = {
    rows: [{ project: 'acme-web', branch: 'main', result: 'red' }],
    answer: { code: 202, body: { ok: true, started: true } },
    view(list) { suiteCalls.push({ view: list.map((p) => p.name) }); if (this.rows instanceof Error) throw this.rows; return this.rows; },
    async runNow(project, branch) { suiteCalls.push({ runNow: [project, branch] }); return this.answer; },
  };
  const live = async (tickets) => { if (proc.liveError) throw proc.liveError; return { jobs: tickets, log: [] }; };
  const made = testLineRoutes(ctx, { suite, live, parents: async () => { proc.reads++; return proc.tree; } });
  const { routes } = made;
  const route = (method, p) => routes.find((r) => r.method === method && r.path === p).handler;
  const get = async () => { await route('GET', '/api/test-line')({ res: {} }); return calls.at(-1); };
  const getLive = async () => { await route('GET', '/api/test-line/live')({ res: {} }); return calls.at(-1); };
  const post = async (b) => { await route('POST', '/api/test-budget')({ res: {}, b }); return calls.at(-1); };
  const getSuite = async () => { await route('GET', '/api/suite')({ res: {} }); return calls.at(-1); };
  const runSuite = async (b) => { await route('POST', '/api/suite/run')({ res: {}, b }); return calls.at(-1); };
  return { tmp, pool, projects, ctx, proc, get, getLive, post, getSuite, runSuite, suite, suiteCalls, made,
    done: () => rmSync(tmp, { recursive: true, force: true }) };
}

const ticket = (pool, n, data) => {
  mkdirSync(pool, { recursive: true });
  writeFileSync(path.join(pool, `ticket-${String(n).padStart(12, '0')}.lock`), JSON.stringify(data));
};

test('the needs: a full context has no problem, a context without allProjects names it', () => {
  const f = fake();
  try {
    assert.deepEqual(contextProblems(f.ctx, TEST_LINE_NEEDS, 'test-line'), []);
    const { allProjects: _, ...less } = f.ctx;
    assert.deepEqual(contextProblems(less, TEST_LINE_NEEDS, 'test-line'), ['test-line needs allProjects']);
  } finally { f.done(); }
});

test('the needs: the branch suite keys are listed; a context without CENTRAL names it', () => {
  const f = fake();
  try {
    for (const k of ['holdsLock', 'fence', 'pipelineBase', 'worktreeOf', 'gitIn', 'gitRaw', 'dashPushNow', 'longSprints',
      'sprintsLoad', 'loadJson', 'notifyMac', 'CENTRAL', 'pidAlive', 'chatNow', 'addEvents', 'workersNow']) assert.ok(TEST_LINE_NEEDS.includes(k), k);
    const { CENTRAL: _, ...less } = f.ctx;
    assert.deepEqual(contextProblems(less, TEST_LINE_NEEDS, 'test-line'), ['test-line needs CENTRAL']);
    const { workersNow: _w, ...noWorkers } = f.ctx;
    assert.deepEqual(contextProblems(noWorkers, TEST_LINE_NEEDS, 'test-line'), ['test-line needs workersNow']);
  } finally { f.done(); }
});

test('GET /api/suite: the rows of suite.view() for every project; a view that throws gives 500', async () => {
  const f = fake();
  try {
    assert.equal(f.made.suite, f.suite, 'the routes give the suite back');
    let { code, obj } = await f.getSuite();
    assert.deepEqual([code, obj], [200, { branches: f.suite.rows }]);
    assert.deepEqual(f.suiteCalls, [{ view: ['acme-web', 'demo-api'] }]);
    f.suite.rows = new Error('bad state');
    ({ code, obj } = await f.getSuite());
    assert.deepEqual([code, obj], [500, { error: 'suite error' }]);
  } finally { f.done(); }
});

test('POST /api/suite/run: passes project and branch to runNow and answers its code; a bad body gives 400 with no call', async () => {
  const f = fake();
  try {
    let { code, obj } = await f.runSuite({ project: 'acme-web', branch: 'main' });
    assert.deepEqual([code, obj], [202, { ok: true, started: true }]);
    assert.deepEqual(f.suiteCalls, [{ runNow: ['acme-web', 'main'] }]);
    f.suite.answer = { code: 409, body: { ok: false, error: 'another run waits: try again when it starts' } };
    ({ code, obj } = await f.runSuite({ project: 'acme-web', branch: 'sprint/lang-demo' }));
    assert.deepEqual([code, obj.error], [409, 'another run waits: try again when it starts']);
    for (const b of [{}, { project: 'acme-web' }, { branch: 'main' }, { project: '', branch: 'main' }, { project: 1, branch: 'main' }, [], 'x', null]) {
      ({ code, obj } = await f.runSuite(b));
      assert.deepEqual([code, obj], [400, { ok: false, error: 'project and branch are needed' }], JSON.stringify(b));
    }
    assert.equal(f.suiteCalls.length, 2);
  } finally { f.done(); }
});

test('whoOf: two projects that share one legacy folder give no project for a run in it', () => {
  const f = fake();
  try {
    assert.equal(whoOf(path.join(f.tmp, 'worktrees', '20261212-000000-old'), f.projects, (p) => p), null);
  } finally { f.done(); }
});

test('GET /api/test-line: no pool, a pool with only budget.json, a saved value above the cores', async () => {
  const f = fake();
  try {
    let { code, obj } = await f.get();
    assert.equal(code, 200);
    assert.deepEqual([obj.used, obj.oldSlots, obj.tickets, obj.runs, obj.waitingRuns, obj.saved], [0, 0, [], [], 0, null]);
    assert.equal(obj.cores, cores);
    assert.equal(obj.budget, obj.defaultBudget);
    mkdirSync(f.pool, { recursive: true });
    writeFileSync(path.join(f.pool, 'budget.json'), JSON.stringify({ cores: 1 }));
    ({ code, obj } = await f.get());
    assert.deepEqual([code, obj.runs, obj.saved, obj.budget], [200, [], 1, 1]);
    writeFileSync(path.join(f.pool, 'budget.json'), JSON.stringify({ cores: cores + 5 }));
    ({ obj } = await f.get());
    assert.deepEqual([obj.saved, obj.budget], [cores + 5, cores]);
  } finally { f.done(); }
});

test('POST /api/test-budget: a valid value writes the file through a rename, null deletes it', async () => {
  const f = fake();
  try {
    let { code, obj } = await f.post({ cores: 1 });
    assert.equal(code, 200);
    assert.deepEqual(obj, { ok: true, budget: 1, saved: 1 });
    assert.deepEqual(JSON.parse(readFileSync(path.join(f.pool, 'budget.json'), 'utf8')), { cores: 1 });
    assert.deepEqual(readdirSync(f.pool).filter((n) => n.startsWith('.tmp-')), []);
    ({ obj } = await f.get());
    assert.deepEqual([obj.budget, obj.saved], [1, 1]);
    ({ code, obj } = await f.post({ cores: null }));
    assert.equal(code, 200);
    assert.equal(existsSync(path.join(f.pool, 'budget.json')), false);
    assert.equal(obj.saved, null);
    assert.equal(obj.budget, (await f.get()).obj.defaultBudget);
  } finally { f.done(); }
});

test('POST /api/test-budget: a bad value gives 400 and the file does not change', async () => {
  const f = fake();
  try {
    await f.post({ cores: 1 });
    const file = path.join(f.pool, 'budget.json');
    const before = readFileSync(file, 'utf8');
    for (const b of [{ cores: 0 }, { cores: 2.5 }, { cores: '4' }, { cores: cores + 1 }, {}, [], 'x']) {
      const { code, obj } = await f.post(b);
      assert.equal(code, 400, JSON.stringify(b));
      assert.equal(obj.error, `cores must be a whole number from 1 to ${cores}, or null`);
      assert.equal(readFileSync(file, 'utf8'), before);
    }
  } finally { f.done(); }
});

test('GET /api/test-line: tickets get their project, slug and folder, and group into runs', async () => {
  const f = fake();
  try {
    const now = Date.now();
    const wt = path.join(f.tmp, 'worktrees', 'acme-web', '20261212-000000-demo');
    mkdirSync(f.projects[0].root, { recursive: true });
    mkdirSync(wt, { recursive: true });
    ticket(f.pool, 1, { pid: process.pid, need: 1, part: 1, parts: 1, state: 'run', cores: 3, suite: 'full', root: f.projects[0].root, at: now });
    ticket(f.pool, 2, { pid: process.ppid, need: 1, part: 1, parts: 1, state: 'wait', suite: 'one', root: wt, at: now - 5000 });
    let { code, obj } = await f.get();
    assert.equal(code, 200);
    assert.equal(obj.used, 3, 'the cores of the running ticket, not 1 per ticket');
    assert.equal(obj.oldSlots, 0);
    // a live old slot file (a wrapper that is not upgraded) holds half the budget: budget 4 → 2 cores
    writeFileSync(path.join(f.pool, 'budget.json'), JSON.stringify({ cores: Math.min(4, cores) }));
    writeFileSync(path.join(f.pool, 'slot-1.lock'), JSON.stringify({ pid: process.pid }));
    ({ code, obj } = await f.get());
    assert.equal(obj.oldSlots, 1);
    assert.equal(obj.used, 3 + Math.ceil(obj.budget / 2));
    rmSync(path.join(f.pool, 'slot-1.lock'));
    rmSync(path.join(f.pool, 'budget.json'));
    assert.deepEqual(obj.tickets.map((t) => [t.number, t.project, t.slug, t.folder]), [
      [1, 'acme-web', null, '~tmp/acme-web'],
      [2, 'acme-web', '20261212-000000-demo', '~tmp/worktrees/acme-web/20261212-000000-demo'],
    ]);
    assert.equal(obj.runs.length, 2);
    assert.equal(obj.waitingRuns, 1);
    assert.equal(obj.runs[1].inLineMs >= 5000, true);
  } finally { f.done(); }
});

test('chatOf and parentsOf: the chat whose claude is an ancestor of the run, else null', () => {
  const parents = parentsOf('  700     1\n  800   700\n  900   800\n bad line\n  950     1\n');
  assert.deepEqual([...parents], [[700, 1], [800, 700], [900, 800], [950, 1]]);
  const chatPids = new Map([[700, 'acme-web/chat-20261213-120000']]);
  assert.equal(chatOf(900, parents, chatPids), 'acme-web/chat-20261213-120000');
  assert.equal(chatOf('900', parents, chatPids), 'acme-web/chat-20261213-120000', 'a pid as text');
  assert.equal(chatOf(700, parents, chatPids), 'acme-web/chat-20261213-120000', 'claude itself');
  assert.equal(chatOf(950, parents, chatPids), null, 'another process tree');
  assert.equal(chatOf(4242, parents, chatPids), null, 'an unknown pid');
  // a loop in a broken tree ends
  assert.equal(chatOf(5, new Map([[5, 6], [6, 5]]), chatPids), null);
});

test('GET /api/test-line: each run gets the chat that started it; no chat → no process read', async () => {
  const f = fake();
  try {
    const now = Date.now();
    mkdirSync(f.projects[0].root, { recursive: true });
    ticket(f.pool, 1, { pid: process.pid, need: 1, part: 1, parts: 1, state: 'run', cores: 2, suite: 'full', root: f.projects[0].root, at: now });
    ticket(f.pool, 2, { pid: process.ppid, need: 1, part: 1, parts: 1, state: 'wait', suite: 'full', root: f.projects[0].root, at: now });
    let { obj } = await f.get();
    assert.deepEqual(obj.runs.map((r) => r.chat), [null, null]);
    assert.equal(f.proc.reads, 0, 'no open chat: ps does not run');
    f.proc.chats.set('acme-web/chat-20261213-120000', { child: { pid: 700 } });
    f.proc.chats.set('acme-web/chat-closed', { child: null });
    f.proc.tree = new Map([[process.pid, 800], [800, 700], [700, 1], [process.ppid, 1]]);
    ({ obj } = await f.get());
    assert.deepEqual(obj.runs.map((r) => [r.pid, r.chat]), [[process.pid, 'acme-web/chat-20261213-120000'], [process.ppid, null]]);
    assert.equal(f.proc.reads, 1);
  } finally { f.done(); }
});

test('GET /api/test-line: a ticket that is gone on the read is skipped, not a 500', async () => {
  const f = fake();
  try {
    mkdirSync(f.pool, { recursive: true });
    symlinkSync(path.join(f.pool, 'missing'), path.join(f.pool, 'ticket-000000000009.lock'));
    const { code, obj } = await f.get();
    assert.equal(code, 200);
    assert.deepEqual(obj.tickets, []);
  } finally { f.done(); }
});

test('POST /api/test-budget: a pool path that is a file gives 500 test line error', async () => {
  const f = fake();
  try {
    writeFileSync(f.pool, 'not a folder');
    const { code, obj } = await f.post({ cores: 1 });
    assert.deepEqual([code, obj], [500, { error: 'test line error' }]);
  } finally { f.done(); }
});

test('GET /api/test-line/live: the reader gets the tickets with their project; an error gives 500', async () => {
  const f = fake();
  try {
    ticket(f.pool, 1, { pid: process.pid, need: 1, part: 1, parts: 1, state: 'run', cores: 1, suite: 'one', root: f.projects[0].root, at: Date.now() });
    let { code, obj } = await f.getLive();
    assert.deepEqual([code, obj.jobs.length, obj.jobs[0].project, obj.log], [200, 1, 'acme-web', []]);
    f.proc.liveError = new Error('ps failed');
    ({ code, obj } = await f.getLive());
    assert.deepEqual([code, obj], [500, { error: 'test line error' }]);
  } finally { f.done(); }
});

test('the history: keepTimes() keeps an ended worker run once, and the live answer has the estimate of the next one', async () => {
  const f = fake();
  try {
    const run = { id: '42-1-1', worker: 'mini', project: 'acme-web', suite: 'one', part: 1, parts: 1, args: ['src/a', 'src/b'], ms: 60000, code: 0, output: 'ℹ tests 12\nℹ pass 12' };
    let runs = [run, { ...run, id: '42-2-1', args: ['src/c'], code: 143, output: '✔ a (1ms)' }];
    f.ctx.workersNow = () => ({ testRuns: () => runs });
    f.ctx.holdsLock = () => false;
    const file = path.join(f.tmp, 'central', 'test-times.json');
    await f.made.keepTimes();
    assert.equal(existsSync(file), false, 'a dashboard without the watcher lock writes nothing');
    f.ctx.holdsLock = () => true;
    await f.made.keepTimes();
    await f.made.keepTimes();
    assert.deepEqual(Object.values(JSON.parse(readFileSync(file, 'utf8')).parts), [[{ place: 'mini', ms: 60000, tests: 12 }]]);
    runs = [run, { ...run, id: '43-1-1', ms: 20000, code: null, output: null }, { ...run, id: '43-2-1', args: ['src/c'], code: null, output: null }];
    assert.deepEqual((await f.getLive()).obj.remote, { '43-1-1': { total: 12, usualMs: 60000, leftMs: 40000 }, '43-2-1': null });
  } finally { f.done(); }
});
