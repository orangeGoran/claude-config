// Unit tests of the job slots of apps/dashboard/features/test-line/branch-suite.mjs: one job and one waiting request per
// project, the local start (one at a time) and the spill start (a project with test workers, a free Mac worker, one at
// a time), the own job that is no leftover, and the waiting requests. The fake context and runner are in
// branch-suite-helpers.mjs; the fake worker book gives `t.o.workers`.
//
//   node --test apps/dashboard/features/test-line/branch-suite-spill.test.mjs
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { it, T0, MIN, A, until, gate, setup } from './branch-suite-helpers.mjs';

/** A free Mac test worker of the fake book. */
const MAC = { name: 'mini-test', budget: 6, os: 'darwin', polling: true, held: 0, jobs: 0, seenAt: T0 };
const API = new Set(['acme-api']);
/** Tells if the runner call `c` runs in a suite worktree of `project`. */
const inProj = (c, project) => c.cwd.includes(path.sep + project + path.sep);
/** Writes a `full` ticket of state `wait` of this process into the test line of `t` (a local suite waits for cores). */
const lineTicket = (t) => {
  const pool = t.ctx.ENV.CHECK_SLOT_DIR;
  mkdirSync(pool, { recursive: true });
  writeFileSync(path.join(pool, 'ticket-000000000001.lock'), JSON.stringify({ pid: process.pid, need: 1, part: 1, parts: 1,
    state: 'wait', cores: 1, suite: 'full', root: '/x', at: Date.now() }));
};
const clearLine = (t) => rmSync(path.join(t.ctx.ENV.CHECK_SLOT_DIR, 'ticket-000000000001.lock'), { force: true });
/** Gives a runner answer that holds the full run of each project of `gates` until its gate opens. */
const holdFull = (gates) => async (c) => {
  if (c.kind !== 'full') return null;
  for (const [project, g] of Object.entries(gates)) if (inProj(c, project)) await g.p;
  return null;
};
/** Waits until the saved `running` of `project` has a PID, and marks that PID alive. */
const liveChild = async (t, project) => {
  await until(() => Number.isInteger(t.state(project)?.running?.pid));
  t.alive.add(t.state(project).running.pid);
};
const tickOnce = (t) => t.s.suiteTick(t.ctx.allProjects(), new Map());
const fullsOf = (t, project) => t.fulls().filter((c) => inProj(c, project));
const row = (t, project, branch = 'main') => t.s.view(t.ctx.allProjects()).find((r) => r.project === project && r.branch === branch);

it('#319: a local suite waits for cores; a due suite of a test-workers project starts when a Mac worker is free', async () => {
  const web = gate(), api = gate();
  const t = setup({ projects: ['acme-web', 'acme-api'], testWorkers: API, answer: holdFull({ 'acme-web': web, 'acme-api': api }) });
  await tickOnce(t);
  await until(() => t.fulls().length === 1);
  assert.equal(t.fulls()[0].cwd, t.wtOf('main', 'acme-web'), 'the first tick starts acme-web; no worker yet for acme-api');
  await liveChild(t, 'acme-web');
  lineTicket(t);
  t.o.workers = [MAC];
  await tickOnce(t);
  await until(() => t.fulls().length === 2);
  assert.equal(t.fulls()[1].cwd, t.wtOf('main', 'acme-api'));
  const s = t.state('acme-web');
  assert.equal(s.running.branch, 'main', 'the own job of acme-web is no leftover: recover() skips it');
  assert.notEqual(s.branches.main?.result, 'stopped', 'not saved as stopped');
  assert.equal(row(t, 'acme-web').running, true);
  assert.equal(row(t, 'acme-api').running, true, 'rows of two projects run at the same time');
  // idle() resolves only after both jobs end
  let idle = false;
  const p = t.s.idle().then(() => { idle = true; });
  web.open();
  await until(() => t.state('acme-web').running === null);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(idle, false, 'acme-api still runs');
  api.open();
  await p;
  assert.equal(t.state('acme-api').branches.main.result, 'green');
  clearLine(t);
});

it('a spill job does not take the local slot: acme-web starts as local while the acme-api spill job runs', async () => {
  const api = gate();
  const t = setup({ projects: ['acme-api', 'acme-web'], testWorkers: API, workers: [MAC], answer: holdFull({ 'acme-api': api }) });
  lineTicket(t);
  await tickOnce(t);
  await until(() => t.fulls().length === 1);
  assert.equal(t.fulls()[0].cwd, t.wtOf('main', 'acme-api'), 'a busy line: only the spill start');
  clearLine(t);
  t.o.workers = [{ ...MAC, held: 6 }];
  await tickOnce(t);
  await until(() => t.fulls().length === 2);
  assert.equal(t.fulls()[1].cwd, t.wtOf('main', 'acme-web'));
  api.open();
  await t.s.idle();
});

it('no free worker (held, linux, seen 2 min ago), or no test workers: a busy line starts nothing; a free Mac starts acme-api', async () => {
  const cases = [
    ['held 6', { workers: [{ ...MAC, held: 6 }] }, 0],
    ['linux', { workers: [{ ...MAC, os: 'linux' }] }, 0],
    ['seen 2 min ago', { workers: [{ ...MAC, polling: false, seenAt: T0 - 2 * MIN }] }, 0],
    ['no test workers', { workers: [MAC], testWorkers: new Set() }, 0],
    ['a free Mac', { workers: [MAC] }, 1],
  ];
  for (const [name, o, n] of cases) {
    const t = setup({ projects: ['acme-web', 'acme-api'], testWorkers: API, ...o });
    lineTicket(t);
    await t.tick();
    assert.equal(t.fulls().length, n, name);
    assert.equal(fullsOf(t, 'acme-web').length, 0, name + ': acme-web waits for the line');
  }
});

it('one spill job at a time: a second test-workers project waits while the first spill job runs', async () => {
  const api = gate();
  const t = setup({ projects: ['acme-api', 'acme-other'], testWorkers: new Set(['acme-api', 'acme-other']), workers: [MAC],
    answer: holdFull({ 'acme-api': api }) });
  lineTicket(t);
  await tickOnce(t);
  await until(() => t.fulls().length === 1);
  await tickOnce(t);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(t.fulls().length, 1, 'acme-other does not start');
  assert.equal(fullsOf(t, 'acme-other').length, 0);
  api.open();
  await t.s.idle();
  clearLine(t);
});

it('runNow: a free worker starts acme-api beside the local acme-web job; no free worker queues it until the job ends', async () => {
  const web = gate(), api = gate();
  const t = setup({ projects: ['acme-web', 'acme-api'], testWorkers: API, workers: [MAC], answer: holdFull({ 'acme-web': web, 'acme-api': api }) });
  assert.deepEqual(await t.s.runNow('acme-web', 'main'), { code: 202, body: { ok: true, started: true } });
  assert.deepEqual(await t.s.runNow('acme-api', 'main'), { code: 202, body: { ok: true, started: true } });
  await until(() => t.fulls().length === 2);
  web.open(); api.open();
  await t.s.idle();

  const web2 = gate();
  const u = setup({ projects: ['acme-web', 'acme-api'], testWorkers: API, answer: holdFull({ 'acme-web': web2 }) });
  assert.equal((await u.s.runNow('acme-web', 'main')).code, 202);
  assert.deepEqual(await u.s.runNow('acme-api', 'main'), { code: 202, body: { ok: true, queued: true } });
  assert.deepEqual(await u.s.runNow('acme-api', 'sprint/lang-demo'),
    { code: 409, body: { ok: false, error: 'another run waits: try again when it starts' } });
  assert.equal(row(u, 'acme-api').queued, true);
  web2.open();
  await u.s.idle();
  assert.deepEqual(u.fulls().map((c) => c.cwd), [u.wtOf('main', 'acme-web'), u.wtOf('main', 'acme-api')]);
});

it('runNow: the older waiting request keeps its place when a worker gets free; the next tick starts it', async () => {
  const web = gate();
  const t = setup({ projects: ['acme-web', 'acme-api'], testWorkers: API, answer: holdFull({ 'acme-web': web }) });
  assert.equal((await t.s.runNow('acme-web', 'main')).code, 202);
  await liveChild(t, 'acme-web');
  assert.equal((await t.s.runNow('acme-api', 'main')).body.queued, true);
  t.o.workers = [MAC];
  assert.deepEqual(await t.s.runNow('acme-api', 'sprint/lang-demo'),
    { code: 409, body: { ok: false, error: 'another run waits: try again when it starts' } });
  await tickOnce(t);
  await until(() => t.fulls().length === 2);
  assert.equal(t.fulls()[1].cwd, t.wtOf('main', 'acme-api'));
  assert.equal(fullsOf(t, 'acme-api').length, 1, 'only main of acme-api');
  web.open();
  await t.s.idle();
});

it('a workersNow() that throws gives no spill start, and the tick does not reject; a local start still works', async () => {
  const t = setup({ projects: ['acme-web', 'acme-api'], testWorkers: API, workers: () => { throw new Error('book gone'); } });
  lineTicket(t);
  await t.tick();
  assert.equal(t.fulls().length, 0);
  // with an empty line the throwing book costs no local start
  clearLine(t);
  await t.tick();
  assert.deepEqual(t.fulls().map((c) => c.cwd), [t.wtOf('main', 'acme-web')], 'acme-web starts as local');
});

it('startWaiting: two waiting requests start in the order of the project list, not in the order they came', async () => {
  const web = gate(), other = gate();
  const t = setup({ projects: ['acme-web', 'acme-other', 'acme-api'], answer: holdFull({ 'acme-web': web, 'acme-other': other }) });
  assert.equal((await t.s.runNow('acme-web', 'main')).code, 202);
  assert.equal((await t.s.runNow('acme-api', 'main')).body.queued, true);
  assert.equal((await t.s.runNow('acme-other', 'main')).body.queued, true);
  web.open();
  await until(() => t.fulls().length === 2);
  assert.equal(t.fulls()[1].cwd, t.wtOf('main', 'acme-other'), 'acme-other comes first in the project list');
  assert.equal(row(t, 'acme-api').queued, true, 'acme-api waits for the local slot');
  other.open();
  await t.s.idle();
  assert.deepEqual(t.fulls().map((c) => c.cwd), [t.wtOf('main', 'acme-web'), t.wtOf('main', 'acme-other'), t.wtOf('main', 'acme-api')]);
});

it('own job is no leftover: runNow of acme-api starts while acme-web runs, also while acme-web is in phase setup', async () => {
  const web = gate();
  const t = setup({ projects: ['acme-web', 'acme-api'], testWorkers: API, workers: [MAC], answer: holdFull({ 'acme-web': web }) });
  assert.equal((await t.s.runNow('acme-web', 'main')).code, 202);
  await liveChild(t, 'acme-web');
  assert.deepEqual(await t.s.runNow('acme-api', 'main'), { code: 202, body: { ok: true, started: true } });
  web.open();
  await t.s.idle();

  const setupGate = gate();
  let held = false;
  const webRoot = (u) => u.ctx.allProjects()[0].root;
  const u = setup({ projects: ['acme-web', 'acme-api'], testWorkers: API, workers: [MAC],
    git: async (kind, args, at) => { if (args[0] === 'worktree' && args[1] === 'add' && at === webRoot(u)) { held = true; await setupGate.p; } return null; } });
  assert.equal((await u.s.runNow('acme-web', 'main')).code, 202);
  await until(() => held);
  assert.equal(u.state('acme-web').running.phase, 'setup');
  assert.deepEqual(await u.s.runNow('acme-api', 'main'), { code: 202, body: { ok: true, started: true } });
  setupGate.open();
  await u.s.idle();
  assert.equal(u.fulls().length, 2);
});

it('a real leftover still blocks: a live suite of acme-other of an earlier dashboard holds the tick and runNow', async () => {
  const t = setup({ projects: ['acme-web', 'acme-api', 'acme-other'], testWorkers: API, workers: [MAC] });
  t.writeState({ v: 1, running: { branch: 'main', sha: A, phase: 'full', pid: 4242, startedAt: T0 - 6 * MIN }, branches: {} }, 'acme-other');
  t.alive.add(4242);
  await t.tick();
  assert.equal(t.fulls().length, 0);
  assert.deepEqual(await t.s.runNow('acme-api', 'main'), { code: 409, body: { ok: false, error: 'a suite of an earlier dashboard still runs' } });
});

it('a waiting request stays at a job end with no watcher lock, or with a live leftover', async () => {
  for (const how of ['lock', 'leftover']) {
    const web = gate();
    const t = setup({ projects: ['acme-web', 'acme-api', 'acme-other'], testWorkers: API, answer: holdFull({ 'acme-web': web }) });
    assert.equal((await t.s.runNow('acme-web', 'main')).code, 202);
    assert.equal((await t.s.runNow('acme-api', 'main')).body.queued, true);
    await until(() => Number.isInteger(t.state('acme-web')?.running?.pid));
    if (how === 'lock') t.setLock(false);
    else {
      t.writeState({ v: 1, running: { branch: 'main', sha: A, phase: 'full', pid: 4242, startedAt: T0 - 6 * MIN }, branches: {} }, 'acme-other');
      t.alive.add(4242);
    }
    web.open();
    await t.s.idle();
    assert.equal(row(t, 'acme-api').queued, true, how);
    assert.equal(fullsOf(t, 'acme-api').length, 0, how);
  }
});

it('F5: one tick reads each suite state file a few times, not once per project (no projects² reads)', async () => {
  const names = Array.from({ length: 8 }, (_, i) => 'acme-p' + i);
  const t = setup({ projects: names, testWorkers: new Set(names.slice(4)), workers: [MAC] });
  const suiteDir = path.dirname(t.stateFile(names[0]));
  let reads = 0;
  const load = t.ctx.loadJson;
  t.ctx.loadJson = (f, fb) => { if (path.dirname(f) === suiteDir) reads++; return load(f, fb); };
  await tickOnce(t);
  t.ctx.loadJson = load;
  await t.s.idle();
  assert.deepEqual(t.fulls().map((c) => c.cwd), [t.wtOf('main', 'acme-p0'), t.wtOf('main', 'acme-p4')],
    'the same starts: the first project local, the first test-workers project spill');
  // recover() 8, the filter 8, the claim 8 + 8 loadState(): 32, plus the first reads of the 2 started jobs (36 now);
  // one leftoverLive() per project would be 64 in the filter alone
  assert.ok(reads <= 5 * names.length, 'state reads in one tick: ' + reads);
});

it('F5: a leftover that comes while the tick reads the tips blocks the claim (leftoverLive() is read again after the await)', async () => {
  const g = gate();
  const t = setup({ projects: ['acme-web', 'acme-other'], git: (kind, args) => (args[0] === 'ls-remote' ? g.p.then(() => null) : null) });
  const p = tickOnce(t);
  await until(() => t.calls.git.some((c) => c.args[0] === 'ls-remote'));
  t.writeState({ v: 1, running: { branch: 'main', sha: A, phase: 'full', pid: 4242, startedAt: T0 - 6 * MIN }, branches: {} }, 'acme-other');
  t.alive.add(4242);
  g.open();
  await p;
  await t.s.idle();
  assert.equal(t.fulls().length, 0, 'no start beside a suite of an earlier dashboard');
});

it('a waiting request starts on the next tick with DASH_BRANCH_SUITE=0, and no due branch starts', async () => {
  const web = gate();
  const t = setup({ projects: ['acme-web', 'acme-api'], testWorkers: API, env: { DASH_BRANCH_SUITE: '0' }, answer: holdFull({ 'acme-web': web }) });
  assert.equal((await t.s.runNow('acme-web', 'main')).code, 202);
  assert.equal((await t.s.runNow('acme-api', 'main')).body.queued, true);
  // the lock goes after the full phase is saved: a saved fresh `setup` would block the next tick as a leftover
  await until(() => Number.isInteger(t.state('acme-web')?.running?.pid));
  t.setLock(false);
  web.open();
  await t.s.idle();
  assert.equal(fullsOf(t, 'acme-api').length, 0, 'no start at the job end with no lock');
  t.setLock(true);
  await t.tick();
  assert.deepEqual(t.fulls().map((c) => c.cwd), [t.wtOf('main', 'acme-web'), t.wtOf('main', 'acme-api')]);
});
