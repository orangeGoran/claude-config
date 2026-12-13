// Unit tests of apps/dashboard/features/test-line/branch-suite.mjs, the branch suites of the dashboard.
// A fake server context over a temporary folder, fake git answers and a fake child runner; three cases run a real child.
//
//   node --test apps/dashboard/features/test-line/branch-suite.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { branchSuite, suiteRunner, suiteEnv } from './branch-suite.mjs';
import { suiteTreeName } from './branch-suite-core.mjs';

/** One test with a 30 s timeout: a wait that never ends fails its test, not the whole run. */
const it = (name, fn) => test(name, { timeout: 30000 }, fn);
const DIRS = [];
after(() => { for (const d of DIRS) rmSync(d, { recursive: true, force: true }); });

const T0 = Date.UTC(2026, 11, 13, 10, 0, 0);
const MIN = 60000;
const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40);
const GREEN_OUT = 'ℹ tests 3\nℹ pass 3\nℹ fail 0\nℹ skipped 0\n';
const FILES = ['test/a.test.mjs', 'test/b.test.mjs', 'test/helper.mjs', 'src/x.mjs', 'package.json'];
const BOOT = { stack: { commands: { test: 'node --test', testScoped: 'node --test <file>' } } };
const ok = (out = '') => ({ ok: true, code: 0, out, err: '' });
const bad = () => ({ ok: false, code: 1, out: '', err: 'fail' });
/** Waits (at most 5 s) until `fn()` is true. */
const until = async (fn) => { const end = Date.now() + 5000; while (!fn()) { if (Date.now() > end) throw new Error('until: timed out'); await new Promise((r) => setTimeout(r, 5)); } };
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };

/**
 * A fake context: the pipeline project acme-web (group acme, base main) with the long sprint lang-demo (active).
 * `tips` is the branch map of origin (ls-remote); `git(kind, args, at)` overrides a git answer; `answer(call)` is the
 * fake runner's answer `{ code, timedOut, text }` (a promise is awaited). A made worktree gets `boot` as its
 * .claude/bootstrap.json and a check-slot.mjs unless `slot` is false.
 */
const setup = ({ tips = { main: A, 'sprint/lang-demo': B }, git = () => null, answer = null, env = {}, lock = true,
  longs = [{ name: 'lang-demo', branch: 'sprint/lang-demo', active: true }], sprints = [], boot = BOOT, slot = true,
  projects = ['acme-web'] } = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'branch-suite-'));
  DIRS.push(dir);
  const calls = { git: [], run: [], notes: [], loads: 0, busy: [], lockSeen: [], firstGit: undefined };
  const busy = new Map();
  const alive = new Set();
  let clock = T0, lockNow = lock;
  const o = { tips: { ...tips }, boot, slot, answer, failRead: false, blobs: { 'package.json': 'p1', 'pnpm-lock.yaml': 'l1' } };
  const fill = (wt) => {
    mkdirSync(path.join(wt, '.git'), { recursive: true });
    mkdirSync(path.join(wt, '.claude', 'scripts'), { recursive: true });
    if (o.boot) writeFileSync(path.join(wt, '.claude', 'bootstrap.json'), JSON.stringify(o.boot));
    if (o.slot) writeFileSync(path.join(wt, '.claude', 'scripts', 'check-slot.mjs'), '// fake\n');
    writeFileSync(path.join(wt, 'package.json'), '{}');
  };
  const stateFile = (p = 'acme-web') => path.join(dir, 'central', 'suite', p + '.json');
  const state = (p) => { try { return JSON.parse(readFileSync(stateFile(p), 'utf8')); } catch { return null; } };
  const gitCall = (kind) => async (at, args, ms) => {
    if (calls.firstGit === undefined && args[0] !== 'ls-remote') calls.firstGit = state();
    calls.git.push({ kind, at, args, ms });
    const r = await git(kind, args, at);
    if (r) return r;
    if (args[0] === 'ls-remote') {
      if (o.failRead) return bad();
      const want = args.slice(2).map((x) => x.replace('refs/heads/', ''));
      return ok(want.filter((b) => o.tips[b]).map((b) => o.tips[b] + '\trefs/heads/' + b).join('\n') + '\n');
    }
    if (args[0] === 'worktree' && args[1] === 'add') { fill(args[3]); return ok(); }
    if (args[0] === 'rev-parse' && args.includes('--git-common-dir')) return ok(path.join(dir, 'common') + '\n');
    if (args[0] === 'symbolic-ref') return bad();
    if (args[0] === 'rev-parse' && args[1] === '--git-path') return ok('idx.lock\n');
    if (args[0] === 'rev-parse' && String(args[1]).startsWith('HEAD:')) return ok((o.blobs[args[1].slice(5)] || 'x') + '\n');
    if (args[0] === 'ls-files') return ok(FILES.join('\n') + '\n');
    return ok();
  };
  const ctx = {
    ENV: { CHECK_SLOT_DIR: path.join(dir, 'pool'), ...env }, CENTRAL: path.join(dir, 'central'),
    loadJson: (f, fb) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fb; } },
    holdsLock: () => lockNow,
    fence: () => {},
    tilde: (p) => p,
    worktreeOf: (p, slug) => path.join(dir, 'wt', p.name, slug),
    pidAlive: (pid) => alive.has(pid),
    pipelineBase: () => 'main',
    allProjects: () => projects.map((name) => ({ name, group: 'acme', hasPipeline: true, root: path.join(dir, 'repos', name) })),
    longSprints: () => longs,
    sprintsLoad: () => { calls.loads++; return sprints; },
    notifyMac: (proj, parts) => calls.notes.push({ proj: proj.name, ...parts }),
    dashPushNow: () => ({ busyOf: (r) => busy.get(r) || { push: false, pulls: 0 }, busySet: (r, v) => { calls.busy.push(v.push); busy.set(r, v); } }),
    gitIn: gitCall('gitIn'),
    gitRaw: gitCall('gitRaw'),
  };
  const wtOf = (b, p = 'acme-web') => path.join(dir, 'wt', p, suiteTreeName(b));
  let pid = 5000;
  const run = async (cmd, args, cwd, out, ms, onSpawn) => {
    const c = { cmd, args, cwd, out, ms, kind: args[1] || args[0] };
    calls.run.push(c);
    onSpawn(++pid);
    calls.lockSeen.push(existsSync(cwd + '.suite-lock'));
    const def = c.kind === 'full' ? { code: 0, text: GREEN_OUT } : { code: 0, text: '' };
    const a = (o.answer && await o.answer(c)) || def;
    if (a.text) { mkdirSync(path.dirname(out), { recursive: true }); writeFileSync(out, readOrEmpty(out) + a.text); }
    return { code: a.code ?? 0, timedOut: !!a.timedOut };
  };
  const s = branchSuite(ctx, { run, now: () => clock });
  const proj = () => ctx.allProjects()[0];
  const writeState = (st, p = 'acme-web') => { mkdirSync(path.dirname(stateFile(p)), { recursive: true }); writeFileSync(stateFile(p), JSON.stringify(st)); };
  const tick = async () => { await s.suiteTick(ctx.allProjects(), new Map()); await s.idle(); };
  const fulls = () => calls.run.filter((c) => c.kind === 'full');
  return { dir, ctx, calls, s, o, state, writeState, wtOf, fill, alive, busy, proj, tick, fulls,
    setNow: (t) => { clock = t; }, setLock: (v) => { lockNow = v; } };
};
const readOrEmpty = (f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };
const red = (files) => ({ code: 1, text: files.map((f) => '  test at ' + f + '\n').join('') + 'ℹ tests 3\nℹ pass 2\nℹ fail 1\nℹ skipped 0\n' });
/** A runner answer: the full run gives `full`, each one-file run gives `one(file)`. */
const by = (full, one = () => ({ code: 0 })) => (c) => (c.kind === 'full' ? full : c.kind === 'one' ? one(c.args[2]) : null);
const main = (t) => t.state().branches.main;

// ---- tick ----

it('tick: the changed base branch runs after 1 hour, the unchanged sprint branch does not', async () => {
  const t = setup({ tips: { main: C, 'sprint/lang-demo': B } });
  t.writeState({ v: 1, running: null, branches: {
    main: { tip: A, startedAt: T0 - 61 * MIN, result: 'green' }, 'sprint/lang-demo': { tip: B, startedAt: T0 - 61 * MIN, result: 'green' } } });
  await t.tick();
  assert.equal(t.fulls().length, 1);
  assert.equal(t.fulls()[0].cwd, t.wtOf('main'));
  assert.equal(t.fulls()[0].cmd, process.execPath);
  assert.deepEqual(t.fulls()[0].args, ['.claude/scripts/check-slot.mjs', 'full']);
  const s = t.state();
  assert.equal(s.running, null);
  assert.equal(s.branches.main.tip, C);
  assert.equal(s.branches.main.result, 'green');
  assert.deepEqual(s.branches.main.counts, { tests: 3, pass: 3, fail: 0, skipped: 0 });
  assert.equal(s.branches['sprint/lang-demo'].tip, B);
});

it('tick: a full or e2e suite in the test line holds the job; a one-file ticket does not', async () => {
  const t = setup();
  const pool = t.ctx.ENV.CHECK_SLOT_DIR;
  mkdirSync(pool, { recursive: true });
  const tk = (suite) => writeFileSync(path.join(pool, 'ticket-000000000001.lock'), JSON.stringify({ pid: process.pid, need: 1, part: 1, parts: 1, state: 'run', cores: 1, suite, root: '/x', at: Date.now() }));
  tk('full');
  await t.tick();
  assert.equal(t.fulls().length, 0);
  tk('e2e');
  await t.tick();
  assert.equal(t.fulls().length, 0, 'an e2e ticket holds the job');
  tk('one');
  await t.tick();
  assert.equal(t.fulls().length, 1);
});

it('tick: one job at a time; the next tick after it ends starts the second branch', async () => {
  const g = gate();
  const t = setup({ answer: async (c) => { if (c.kind === 'full' && c.cwd.includes('suite-main')) await g.p; return null; } });
  await t.s.suiteTick(t.ctx.allProjects(), new Map());
  await until(() => t.fulls().length === 1);
  await t.s.suiteTick(t.ctx.allProjects(), new Map());
  assert.equal(t.fulls().length, 1, 'a tick while the job runs starts nothing');
  g.open();
  await t.s.idle();
  await t.tick();
  assert.equal(t.fulls().length, 2);
  assert.equal(t.fulls()[1].cwd, t.wtOf('sprint/lang-demo'));
});

it('tick and runNow race: runNow during the tip read of a tick gives one job only', async () => {
  const g = gate();
  let first = true;
  const t = setup({ git: async (kind, args) => { if (args[0] === 'ls-remote' && first) { first = false; await g.p; } return null; } });
  const tickP = t.s.suiteTick(t.ctx.allProjects(), new Map());
  await until(() => !first);
  const r = await t.s.runNow('acme-web', 'main');
  assert.equal(r.code, 202);
  g.open();
  await tickP;
  await t.s.idle();
  assert.equal(t.fulls().length, 1);
});

it('tick: no watcher lock gives no job and no state write', async () => {
  const t = setup({ lock: false });
  await t.tick();
  assert.equal(t.fulls().length, 0);
  assert.equal(t.state(), null);
  assert.equal(t.calls.git.length, 0);
});

it('tick: off with DASH_BRANCH_SUITE=0, off with DASH_TEST_TICK=1 alone, on with both set to 1', async () => {
  for (const [env, n] of [[{ DASH_BRANCH_SUITE: '0' }, 0], [{ DASH_TEST_TICK: '1' }, 0], [{ DASH_TEST_TICK: '1', DASH_BRANCH_SUITE: '1' }, 1]]) {
    const t = setup({ env });
    await t.tick();
    assert.equal(t.fulls().length, n, JSON.stringify(env));
  }
});

it('tick: the tip reads of all projects run at the same time, each with a 20 s timeout', async () => {
  const g = gate();
  let waiting = 0;
  const t = setup({ projects: ['acme-web', 'demo-api'], git: async (kind, args) => { if (args[0] === 'ls-remote') { waiting++; await g.p; } return null; } });
  const tickP = t.s.suiteTick(t.ctx.allProjects(), new Map());
  await until(() => waiting === 2);
  g.open();
  await tickP;
  await t.s.idle();
  const ls = t.calls.git.filter((c) => c.args[0] === 'ls-remote');
  assert.deepEqual(ls.map((c) => c.ms), [20000, 20000]);
  assert.equal(t.fulls().length, 1, 'still one job');
});

it('tick never rejects: a gitRaw that throws gives no job and no state write', async () => {
  const t = setup({ git: () => { throw new Error('boom'); } });
  await t.tick();
  assert.equal(t.fulls().length, 0);
  assert.equal(t.state(), null);
});

it('tips: read once per DASH_SUITE_LOOK_MS; a failed read starts nothing and reads again; view keeps the last tips', async () => {
  const t = setup();
  t.writeState({ v: 1, running: null, branches: { main: { tip: A, startedAt: T0, result: 'green' }, 'sprint/lang-demo': { tip: B, startedAt: T0, result: 'green' } } });
  const reads = () => t.calls.git.filter((c) => c.args[0] === 'ls-remote').length;
  await t.tick();
  t.setNow(T0 + MIN);
  await t.tick();
  assert.equal(reads(), 1);
  t.setNow(T0 + 6 * MIN);
  t.o.failRead = true;
  t.o.tips.main = C;
  await t.tick();
  assert.equal(reads(), 2);
  assert.equal(t.fulls().length, 0);
  t.setNow(T0 + 6 * MIN + 1000);
  await t.tick();
  assert.equal(reads(), 3, 'no 5-minute wait after a failed read');
  assert.deepEqual(t.s.view(t.ctx.allProjects()).map((r) => [r.branch, r.tip]), [['main', A], ['sprint/lang-demo', B]]);
  t.o.failRead = false;
  await t.s.runNow('acme-web', 'main');
  assert.equal(reads(), 4, 'runNow reads at once');
  await t.s.idle();
});

it('branches: base, the active and the paused long sprint; no branch for proposed or with errors; sprintsLoad only when needed', async () => {
  const longs = [{ name: 'lang-demo', branch: 'sprint/lang-demo', active: true }, { name: 'paused-x', branch: 'sprint/paused-x', active: false },
    { name: 'prop-y', branch: 'sprint/prop-y', active: false }, { name: 'err-z', branch: 'sprint/err-z', active: false }];
  const sprints = [{ name: 'paused-x', sprint: { status: 'paused', errors: [] } }, { name: 'prop-y', sprint: { status: 'proposed', errors: [] } },
    { name: 'err-z', sprint: { status: 'paused', errors: ['bad deadline'] } }, { name: 'short-q', sprint: { status: 'active', errors: [], kind: 'short' } }];
  const t = setup({ longs, sprints, env: { DASH_BRANCH_SUITE: '0' } });
  await t.s.suiteTick(t.ctx.allProjects(), new Map());
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  const ls = t.calls.git.find((c) => c.args[0] === 'ls-remote');
  assert.deepEqual(ls.args, ['ls-remote', 'origin', 'refs/heads/main', 'refs/heads/sprint/lang-demo', 'refs/heads/sprint/paused-x']);
  const u = setup();
  await u.tick();
  await u.tick();
  assert.equal(u.calls.loads, 0, 'no active: false entry → no sprintsLoad');
  const v = setup({ longs, sprints });
  v.writeState({ v: 1, running: null, branches: Object.fromEntries(['main', 'sprint/lang-demo', 'sprint/paused-x'].map((b) => [b, { tip: 'z', startedAt: T0, result: 'green' }])) });
  await v.s.suiteTick(v.ctx.allProjects(), new Map());
  await v.s.suiteTick(v.ctx.allProjects(), new Map());
  assert.equal(v.calls.loads, 1, 'two ticks with one tip read load the sprints once');
});

it('view: the saved branches before the first good tip read; due follows the last tips and the clock', async () => {
  const t = setup();
  t.writeState({ v: 1, running: null, branches: { main: { tip: A, startedAt: T0, result: 'red' } } });
  t.o.failRead = true;
  await t.tick();
  assert.deepEqual(t.s.view(t.ctx.allProjects()).map((r) => [r.branch, r.result, r.due]), [['main', 'red', false]]);
  const u = setup({ tips: { main: C, 'sprint/lang-demo': B } });
  u.writeState({ v: 1, running: null, branches: { main: { tip: A, startedAt: T0, result: 'green' }, 'sprint/lang-demo': { tip: B, startedAt: T0, result: 'green' } } });
  await u.tick();
  assert.equal(u.fulls().length, 0);
  assert.deepEqual(u.s.view(u.ctx.allProjects()).map((r) => [r.branch, r.due]), [['main', false], ['sprint/lang-demo', false]]);
  u.setNow(T0 + 61 * MIN);
  assert.deepEqual(u.s.view(u.ctx.allProjects()).map((r) => [r.branch, r.due]), [['main', true], ['sprint/lang-demo', false]]);
});

// ---- runNow ----

it('runNow: each answer code', async () => {
  const g = gate();
  const t = setup({ tips: { main: A, 'sprint/lang-demo': B }, longs: [{ name: 'lang-demo', branch: 'sprint/lang-demo', active: true },
    { name: 'p', branch: 'sprint/p', active: false }], sprints: [{ name: 'p', sprint: { status: 'paused', errors: [] } }],
  answer: async (c) => { if (c.kind === 'full' && c.cwd.includes('suite-main')) await g.p; return null; } });
  assert.equal((await t.s.runNow('nope', 'main')).code, 404);
  assert.deepEqual((await t.s.runNow('acme-web', 'sprint/p')).body, { ok: false, error: 'not a suite branch of acme-web' });
  assert.equal((await t.s.runNow('acme-web', 'feature/x')).code, 404);
  t.o.failRead = true;
  assert.deepEqual(await t.s.runNow('acme-web', 'main'), { code: 502, body: { ok: false, error: 'cannot read origin of acme-web' } });
  t.o.failRead = false;
  t.setLock(false);
  assert.deepEqual(await t.s.runNow('acme-web', 'main'), { code: 409, body: { ok: false, error: 'another dashboard runs the watcher' } });
  t.setLock(true);
  assert.deepEqual(await t.s.runNow('acme-web', 'main'), { code: 202, body: { ok: true, started: true } });
  assert.deepEqual(await t.s.runNow('acme-web', 'main'), { code: 200, body: { ok: true, running: true } });
  assert.deepEqual(await t.s.runNow('acme-web', 'sprint/lang-demo'), { code: 202, body: { ok: true, queued: true } });
  assert.deepEqual(await t.s.runNow('acme-web', 'sprint/lang-demo'), { code: 200, body: { ok: true, queued: true } });
  t.o.tips['sprint/p'] = C;
  assert.deepEqual(await t.s.runNow('acme-web', 'sprint/p'), { code: 409, body: { ok: false, error: 'another run waits: try again when it starts' } });
  const row = t.s.view(t.ctx.allProjects()).find((r) => r.branch === 'sprint/lang-demo');
  assert.equal(row.queued, true);
  g.open();
  await t.s.idle();
  assert.deepEqual(t.fulls().map((c) => path.basename(c.cwd).replace(/-[0-9a-f]{8}$/, '')), ['suite-main', 'suite-sprint-lang-demo']);
});

it('runNow: concurrent requests get consistent answers', async () => {
  const t = setup();
  const same = await Promise.all([t.s.runNow('acme-web', 'main'), t.s.runNow('acme-web', 'main')]);
  assert.deepEqual(same.map((r) => r.code).sort(), [200, 202]);
  assert.ok(same.some((r) => r.body.started) && same.some((r) => r.body.running));
  await t.s.idle();

  const g = gate();
  const longs = [{ name: 'lang-demo', branch: 'sprint/lang-demo', active: true }, { name: 'two', branch: 'sprint/two', active: true }];
  const u = setup({ longs, tips: { main: A, 'sprint/lang-demo': B, 'sprint/two': C }, answer: async (c) => { if (c.kind === 'full') await g.p; return null; } });
  await u.s.runNow('acme-web', 'main');
  const two = await Promise.all([u.s.runNow('acme-web', 'sprint/lang-demo'), u.s.runNow('acme-web', 'sprint/two')]);
  assert.deepEqual(two.map((r) => r.code).sort(), [202, 409]);
  g.open();
  await u.s.idle();

  const v = setup({ longs, tips: { main: A, 'sprint/lang-demo': B, 'sprint/two': C } });
  const three = await Promise.all(['main', 'sprint/lang-demo', 'sprint/two'].map((b) => v.s.runNow('acme-web', b)));
  assert.deepEqual(three.map((r) => r.body.started ? 'started' : r.body.queued ? 'queued' : r.code), ['started', 'queued', 409]);
  await v.s.idle();
});

it('queued request: dropped when the branch left origin or the tip read fails', async () => {
  for (const how of ['gone', 'fail']) {
    const g = gate();
    const t = setup({ answer: async (c) => { if (c.kind === 'full' && c.cwd.includes('suite-main')) await g.p; return null; } });
    await t.s.runNow('acme-web', 'main');
    assert.equal((await t.s.runNow('acme-web', 'sprint/lang-demo')).body.queued, true);
    if (how === 'gone') delete t.o.tips['sprint/lang-demo']; else t.o.failRead = true;
    g.open();
    await t.s.idle();
    assert.equal(t.fulls().length, 1, how);
  }
});

// ---- restart recovery ----

it('spawn window: a live PID in the lock file holds new jobs; the lock file is written before onSpawn returns', async () => {
  const t = setup();
  t.writeState({ v: 1, running: { branch: 'main', sha: A, phase: 'full', pid: null, startedAt: T0 - 30 * MIN }, branches: {} });
  mkdirSync(path.dirname(t.wtOf('main')), { recursive: true });
  writeFileSync(t.wtOf('main') + '.suite-lock', JSON.stringify({ pid: 1, child: 4242, at: 'x' }));
  t.alive.add(4242);
  await t.tick();
  assert.equal(t.fulls().length, 0);
  const u = setup();
  await u.tick();
  assert.deepEqual(u.calls.lockSeen, [true]);
  assert.equal(existsSync(u.wtOf('main') + '.suite-lock'), false, 'removed when the child closed');
});

it('restart recovery: each phase with a live PID holds jobs and runNow; a gone PID saves stopped and runs again after 1 hour', async () => {
  for (const phase of ['setup', 'install', 'full', 'flaky']) {
    const t = setup();
    const old = { tip: 'f'.repeat(40), startedAt: T0 - 120 * MIN, result: 'red', noted: 'red' };
    const running = { branch: 'main', sha: A, phase, pid: 4242, startedAt: T0 - 6 * MIN };
    t.writeState({ v: 1, running, branches: { main: old, 'sprint/lang-demo': { tip: B, startedAt: T0, result: 'green' } } });
    t.alive.add(4242);
    await t.tick();
    assert.equal(t.fulls().length, 0, phase);
    assert.deepEqual(await t.s.runNow('acme-web', 'main'), { code: 409, body: { ok: false, error: 'a suite of an earlier dashboard still runs' } });
    t.alive.delete(4242);
    await t.tick();
    const s = t.state();
    assert.equal(s.running, null);
    assert.equal(s.branches.main.result, 'stopped');
    assert.equal(s.branches.main.reason, 'the run ended without a result (dashboard restart)');
    assert.equal(s.branches.main.tip, old.tip);
    assert.equal(s.branches.main.noted, 'red');
    assert.equal(t.fulls().length, 0);
    t.setNow(T0 + 60 * MIN);
    t.o.tips.main = old.tip;
    await t.tick();
    assert.equal(t.fulls().length, 1, phase + ': due again at the same tip');
  }
});

it('setup recovery: phase setup with no live PID waits 5 minutes, also for runNow', async () => {
  const t = setup();
  t.writeState({ v: 1, running: { branch: 'main', sha: A, phase: 'setup', pid: null, startedAt: T0 - MIN }, branches: {} });
  await t.tick();
  assert.equal(t.fulls().length, 0);
  assert.notEqual(t.state().running, null);
  assert.deepEqual(await t.s.runNow('acme-web', 'main'), { code: 409, body: { ok: false, error: 'a suite of an earlier dashboard still runs' } });
  t.setNow(T0 + 5 * MIN);
  await t.tick();
  assert.equal(t.state().branches.main.result, 'stopped');
});

it('restart recovery also runs with DASH_BRANCH_SUITE=0: a gone PID saves stopped, and no job starts', async () => {
  const t = setup({ env: { DASH_BRANCH_SUITE: '0' } });
  t.writeState({ v: 1, running: { branch: 'main', sha: A, phase: 'full', pid: 4242, startedAt: T0 - 10 * MIN }, branches: {} });
  await t.tick();
  assert.equal(t.state().running, null);
  assert.equal(t.state().branches.main.result, 'stopped');
  assert.equal(t.fulls().length, 0);
  assert.equal(t.calls.git.length, 0, 'no tip read while the automatic runs are off');
});

// ---- runJob ----

it('start write: running with phase setup before any git call; a busy root lock ends with no result; a throw saves stopped', async () => {
  const t = setup();
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.equal(t.calls.firstGit.running.phase, 'setup');
  assert.equal(t.calls.firstGit.running.pid, null);

  const u = setup();
  const old = { tip: 'f'.repeat(40), startedAt: T0 - 120 * MIN, result: 'green', noted: 'green' };
  u.writeState({ v: 1, running: null, branches: { main: old } });
  u.busy.set(u.proj().root, { push: true, pulls: 0 });
  await u.s.runNow('acme-web', 'main');
  await u.s.idle();
  assert.equal(u.state().running, null);
  assert.equal(u.state().branches.main.result, 'green');
  assert.equal(u.fulls().length, 0);

  const v = setup({ git: (kind, args) => { if (args[0] === 'worktree' && args[1] === 'add') throw new Error('disk'); return null; } });
  v.writeState({ v: 1, running: null, branches: { main: old } });
  await v.s.runNow('acme-web', 'main');
  await v.s.idle();
  assert.equal(main(v).result, 'stopped');
  assert.equal(main(v).tip, old.tip);
  assert.equal(v.busy.get(v.proj().root).push, false, 'the root lock is given back');
});

it('exit codes: exit 2 or a timeout is stopped with no flaky check and no notification; a flaky timeout is red', async () => {
  for (const [a, reason] of [[{ code: 2 }, /^the suite ended with exit 2: see /], [{ code: 0, timedOut: true }, /^the suite timed out$/]]) {
    const t = setup({ answer: by(a) });
    await t.s.runNow('acme-web', 'main');
    await t.s.idle();
    assert.equal(main(t).result, 'stopped');
    assert.match(main(t).reason, reason);
    assert.equal(t.calls.run.filter((c) => c.kind === 'one').length, 0);
    assert.equal(t.calls.notes.length, 0);
  }
  const t = setup({ answer: by(red(['test/a.test.mjs:12:1']), () => ({ code: 0, timedOut: true })) });
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.equal(main(t).result, 'red');
  assert.equal(main(t).reason, 'the flaky check of test/a.test.mjs timed out');
  assert.deepEqual(main(t).failed, [{ file: 'test/a.test.mjs', line: 12 }]);
});

it('flaky check: one call per file, each file by its own exit code', async () => {
  const t = setup({ answer: by(red(['test/a.test.mjs:12:1', 'test/b.test.mjs:7:1']), (f) => ({ code: f === 'test/a.test.mjs' ? 0 : 1 })) });
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  const ones = t.calls.run.filter((c) => c.kind === 'one');
  assert.deepEqual(ones.map((c) => c.args), [['.claude/scripts/check-slot.mjs', 'one', 'test/a.test.mjs'], ['.claude/scripts/check-slot.mjs', 'one', 'test/b.test.mjs']]);
  assert.match(ones[0].out, /-flaky-1\.out$/);
  assert.deepEqual(main(t).flaky, ['test/a.test.mjs']);
  assert.deepEqual(main(t).failed, [{ file: 'test/b.test.mjs', line: 7 }]);
  assert.equal(main(t).result, 'red');
  assert.deepEqual(t.calls.notes, [{ proj: 'acme-web', title: 'acme-web · suite red', subtitle: 'main', message: '1 fail: test/b.test.mjs:7' }]);

  const u = setup({ answer: by(red(['test/a.test.mjs:12:1']), () => ({ code: 0 })) });
  await u.s.runNow('acme-web', 'main');
  await u.s.idle();
  assert.equal(main(u).result, 'flaky');
  assert.deepEqual(main(u).flaky, ['test/a.test.mjs']);
  assert.equal(u.calls.notes.length, 0);

  const w = setup({ answer: by(red(['test/a.test.mjs:12:1']), () => ({ code: 3 })) });
  await w.s.runNow('acme-web', 'main');
  await w.s.idle();
  assert.equal(main(w).reason, 'the flaky check of test/a.test.mjs ended with exit 3');
});

it('large output: a failure line before 33 MiB of other output still gets its flaky check, and the counts add up', async () => {
  const filler = ('console line of a noisy test\n').repeat(Math.ceil((33 * 1024 * 1024) / 29));
  const full = red(['test/a.test.mjs:12:1']);
  const t = setup({ answer: by({ code: 1, text: full.text.split('ℹ')[0] + filler + 'ℹ' + full.text.split('ℹ').slice(1).join('ℹ') }) });
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(t.calls.run.filter((c) => c.kind === 'one').map((c) => c.args[2]), ['test/a.test.mjs']);
  assert.equal(main(t).result, 'flaky');
  assert.deepEqual(main(t).counts, { tests: 3, pass: 2, fail: 1, skipped: 0 });
});

it('large output: a line longer than 64 KiB is dropped; the failure and count lines around it are read', async () => {
  const long = '  test at ' + 'x'.repeat(200 * 1024) + '.test.mjs:1:1\n';
  const full = red(['test/a.test.mjs:12:1']);
  const t = setup({ answer: by({ code: 1, text: long + full.text }) });
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(t.calls.run.filter((c) => c.kind === 'one').map((c) => c.args[2]), ['test/a.test.mjs']);
  assert.deepEqual(main(t).counts, { tests: 3, pass: 2, fail: 1, skipped: 0 });
});

it('no failed test file, or no testScoped: red with the reason and no one-file run', async () => {
  const t = setup({ answer: by({ code: 1, text: 'something broke\n' }) });
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.equal(main(t).result, 'red');
  assert.equal(main(t).reason, 'no failed test file found in the output');
  assert.deepEqual(main(t).failed, []);
  assert.equal(t.calls.notes[0].message, 'no failed test file found in the output');
  const u = setup({ boot: { stack: { commands: { test: 'node --test', testScoped: '' } } }, answer: by(red(['test/a.test.mjs:12:1'])) });
  await u.s.runNow('acme-web', 'main');
  await u.s.idle();
  assert.equal(main(u).reason, 'no Test (one file) command: no flaky check');
  assert.deepEqual(main(u).failed, [{ file: 'test/a.test.mjs', line: 12 }]);
  for (const x of [t, u]) assert.equal(x.calls.run.filter((c) => c.kind === 'one').length, 0);
});

it('output per run: the second run has its own counts, and the flaky files of the first run are gone', async () => {
  let mode = 'red';
  const t = setup({ answer: (c) => (mode === 'red' ? by(red(['test/a.test.mjs:12:1']), () => ({ code: 1, text: 'again\n' }))(c)
    : c.kind === 'full' ? { code: 0, text: 'ℹ tests 9\nℹ pass 9\nℹ fail 0\nℹ skipped 0\n' } : null) });
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  const dir = path.join(t.dir, 'central', 'suite');
  assert.equal(readdirSync(dir).filter((n) => n.includes('-flaky-')).length, 1);
  mode = 'green';
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(main(t).counts, { tests: 9, pass: 9, fail: 0, skipped: 0 });
  assert.equal(readdirSync(dir).filter((n) => n.includes('-flaky-')).length, 0);
  assert.doesNotMatch(readFileSync(main(t).out, 'utf8'), /test at/);
});

it('notifications: green → red → red sends one; red → stopped → green says green again; red → stopped → red sends nothing more', async () => {
  let a = { code: 0, text: GREEN_OUT };
  const t = setup({ answer: by(null, () => ({ code: 1 })) });
  t.o.answer = (c) => (c.kind === 'full' ? a : { code: 1 });
  const step = async (x) => { a = x; await t.s.runNow('acme-web', 'main'); await t.s.idle(); };
  const R = red(['test/a.test.mjs:12:1']), S = { code: 2 }, G = { code: 0, text: GREEN_OUT };
  for (const x of [G, R, R]) await step(x);
  assert.deepEqual(t.calls.notes.map((n) => n.title), ['acme-web · suite red']);
  assert.equal(t.calls.notes[0].proj, 'acme-web');
  assert.equal(t.calls.notes[0].message, '1 fail: test/a.test.mjs:12');
  for (const x of [S, G]) await step(x);
  assert.deepEqual(t.calls.notes.slice(1).map((n) => [n.title, n.message]), [['acme-web · suite green', 'suite green again']]);
  for (const x of [R, S, R]) await step(x);
  assert.equal(t.calls.notes.length, 3, 'red → stopped → red sends one red only');
  assert.equal(main(t).noted, 'red');
});

it('notifications: the red title uses the short name; the message names the first 2 of 3 failed files', async () => {
  const lsFiles = ok([...FILES, 'test/c.test.mjs'].join('\n') + '\n');
  const t = setup({ git: (kind, args) => (args[0] === 'ls-files' ? lsFiles : null),
    answer: by(red(['test/a.test.mjs:12:1', 'test/b.test.mjs:3:1', 'test/c.test.mjs:7:1']), () => ({ code: 1 })) });
  const all = t.ctx.allProjects;
  t.ctx.allProjects = () => all().map((p) => ({ ...p, short: 'aw' }));
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(t.calls.notes.map((n) => [n.title, n.message]), [['aw · suite red', '3 fail: test/a.test.mjs:12, test/b.test.mjs:3']]);
});

it('notify error: a throwing notifyMac keeps the red result and logs the error', async (tt) => {
  const logs = tt.mock.method(console, 'log', () => {});
  const t = setup({ answer: by(red(['test/a.test.mjs:12:1']), () => ({ code: 1 })) });
  t.ctx.notifyMac = () => { throw new Error('no osascript'); };
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.equal(main(t).result, 'red');
  assert.ok(logs.mock.calls.some((c) => /notification failed/.test(String(c.arguments[0]))));
});

it('install: runs on a new worktree and on a changed blob, not on the same key; a failed install is stopped', async () => {
  const boot = { stack: { installCmd: 'pnpm install', manifest: 'package.json', lockfiles: ['pnpm-lock.yaml'], commands: BOOT.stack.commands } };
  const t = setup({ boot });
  const go = async () => { await t.s.runNow('acme-web', 'main'); await t.s.idle(); };
  const installs = () => t.calls.run.filter((c) => c.cmd === 'pnpm').length;
  await go();
  assert.deepEqual(t.calls.run.slice(0, 2).map((c) => [c.cmd, c.args]), [['pnpm', ['install']], [process.execPath, ['.claude/scripts/check-slot.mjs', 'full']]]);
  await go();
  assert.equal(installs(), 1, 'the same blob ids in the same worktree');
  t.o.blobs['pnpm-lock.yaml'] = 'l2';
  await go();
  assert.equal(installs(), 2);
  rmSync(t.wtOf('main'), { recursive: true, force: true });
  await go();
  assert.equal(installs(), 3, 'a worktree made again installs with the same key');
  t.o.blobs['pnpm-lock.yaml'] = 'l3';
  t.o.answer = (c) => (c.cmd === 'pnpm' ? { code: 1 } : null);
  const before = t.fulls().length;
  await go();
  assert.equal(main(t).result, 'stopped');
  assert.match(main(t).reason, /^install failed: see /);
  assert.equal(main(t).installKey, null);
  assert.equal(t.fulls().length, before);
});

it('install: with no stack.manifest the manifest is package.json (the default of auto-pipeline.sh)', async () => {
  const t = setup({ boot: { stack: { installCmd: 'npm ci', commands: BOOT.stack.commands } } });
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(t.calls.run[0] && [t.calls.run[0].cmd, t.calls.run[0].args], ['npm', ['ci']]);
});

it('skipped: no Test (full) command or no check-slot.mjs gives skipped with no runner call', async () => {
  const t = setup({ boot: { stack: { commands: { test: '' } } } });
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.equal(main(t).result, 'skipped');
  assert.equal(main(t).reason, 'no Test (full) command in .claude/bootstrap.json');
  assert.equal(main(t).tip, A);
  const u = setup({ slot: false });
  await u.s.runNow('acme-web', 'main');
  await u.s.idle();
  assert.equal(main(u).result, 'skipped');
  for (const x of [t, u]) assert.equal(x.calls.run.length, 0);
});

// ---- worktree ----

it('worktree: a missing folder is claimed, then made with worktree add --detach under the root lock', async () => {
  const t = setup();
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  const add = t.calls.git.find((c) => c.args[0] === 'worktree' && c.args[1] === 'add');
  assert.deepEqual(add.args, ['worktree', 'add', '--detach', t.wtOf('main'), A]);
  assert.equal(add.kind, 'gitIn');
  assert.deepEqual(t.calls.busy, [true, false]);
  assert.equal(main(t).worktree, t.wtOf('main'));
  const tick = setup();
  tick.busy.set(tick.proj().root, { push: false, pulls: 1 });
  await tick.tick();
  assert.equal(tick.fulls().length, 0, 'a busy root lock gives no job');
  assert.equal(tick.state().running, null);
});

it('worktree: a .gitmodules file runs the submodule update; a failed update is stopped with no suite run', async () => {
  for (const code of [0, 1]) {
    let t = null;
    t = setup({ git: (kind, args) => { if (args[0] === 'worktree' && args[1] === 'add') { t.fill(args[3]); writeFileSync(path.join(args[3], '.gitmodules'), ''); return ok(); } return null; },
      answer: (c) => (c.args[0] === 'submodule' ? { code } : null) });
    await t.s.runNow('acme-web', 'main');
    await t.s.idle();
    const sub = t.calls.run.filter((c) => c.args[0] === 'submodule');
    assert.deepEqual(sub.map((c) => [c.cmd, c.args, c.cwd]), [['git', ['submodule', 'update', '--init', '--recursive'], t.wtOf('main')]]);
    assert.equal(main(t).result, code ? 'stopped' : 'green');
    assert.equal(t.fulls().length, code ? 0 : 1);
    if (code) assert.match(main(t).reason, /the submodule update failed/);
  }
});

it('worktree: an existing named detached folder checks out the tip; other folders are stopped with no checkout', async () => {
  const checkouts = (t) => t.calls.git.filter((c) => c.args[0] === 'checkout');
  const named = (t) => { t.fill(t.wtOf('main')); t.writeState({ v: 1, running: null, branches: { main: { worktree: t.wtOf('main') } } }); };
  const t = setup();
  named(t);
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(checkouts(t).map((c) => c.args), [['checkout', '-q', '-f', '--detach', A]]);
  assert.equal(main(t).result, 'green');

  // only untracked files: the status read ignores them, so the checkout runs
  const untracked = (kind, args) => (args[0] === 'status' ? ok(args.includes('--untracked-files=no') ? '' : '?? new.txt\n') : null);
  const v = setup({ git: untracked });
  named(v);
  await v.s.runNow('acme-web', 'main');
  await v.s.idle();
  assert.equal(checkouts(v).length, 1, 'only untracked files');
  assert.equal(main(v).result, 'green', 'only untracked files');

  const cases = [
    ['not named', (t) => { t.fill(t.wtOf('main')); }, /is not the suite worktree of main$/],
    ['branch HEAD', named, /is not the suite worktree of main$/, (kind, args) => (args[0] === 'symbolic-ref' ? ok('refs/heads/main') : null)],
    ['other repo', named, /is not the suite worktree of main$/, (kind, args, at) => (args.includes('--git-common-dir') && at.includes(path.sep + 'wt' + path.sep) ? ok('/other/.git') : null)],
    ['index.lock', (t) => { named(t); writeFileSync(path.join(t.wtOf('main'), 'idx.lock'), ''); }, /has a left index\.lock/],
    ['changes', named, /has changes: commit or drop them$/, (kind, args) => (args[0] === 'status' ? ok(' M src/x.mjs\n') : null)],
  ];
  for (const [name, prep, reason, git] of cases) {
    const u = setup({ git: git || (() => null) });
    prep(u);
    await u.s.runNow('acme-web', 'main');
    await u.s.idle();
    assert.equal(main(u).result, 'stopped', name);
    assert.match(main(u).reason, reason, name);
    assert.equal(checkouts(u).length, 0, name);
    assert.equal(u.fulls().length, 0, name);
  }
  const n = setup();
  n.fill(n.wtOf('main'));
  await n.s.runNow('acme-web', 'main');
  await n.s.idle();
  assert.equal(main(n).worktree ?? null, null, 'a foreign folder never becomes the accepted worktree');
});

it('worktree: an existing folder fetches in the worktree with no root lock; a busy lock at setup keeps the old output', async () => {
  const named = (t, old) => { t.fill(t.wtOf('main')); t.writeState({ v: 1, running: null, branches: { main: { worktree: t.wtOf('main'), ...old } } }); };
  const t = setup();
  named(t, {});
  t.busy.set(t.proj().root, { push: true, pulls: 0 });
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  const fetch = t.calls.git.find((c) => c.args[0] === 'fetch');
  assert.equal(fetch.at, t.wtOf('main'));
  assert.deepEqual(t.calls.busy, [], 'the fetch takes no root lock, so a pull or push of the root is not skipped');
  assert.equal(main(t).result, 'green');

  // a missing folder needs the root lock: busy → no result, and the output of the last run stays
  const u = setup();
  const old = { tip: 'f'.repeat(40), startedAt: T0 - 120 * MIN, result: 'red', noted: 'red', reason: 'the suite ended with exit 2' };
  u.writeState({ v: 1, running: null, branches: { main: old } });
  const out = path.join(u.dir, 'central', 'suite', 'acme-web-' + suiteTreeName('main') + '.out');
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, 'the output of the last run\n');
  u.busy.set(u.proj().root, { push: true, pulls: 0 });
  await u.s.runNow('acme-web', 'main');
  await u.s.idle();
  assert.equal(u.calls.git.filter((c) => c.args[0] === 'fetch' || c.args[0] === 'worktree').length, 0);
  assert.equal(u.state().running, null);
  assert.equal(main(u).result, 'red');
  assert.equal(readFileSync(out, 'utf8'), 'the output of the last run\n', 'a run with no result keeps the old output');
  assert.equal(u.fulls().length, 0);
});

it('worktree: a claimed folder that is not a worktree is pruned, then stopped when it is still there', async () => {
  const t = setup();
  mkdirSync(t.wtOf('main'), { recursive: true });
  t.writeState({ v: 1, running: null, branches: { main: { worktree: t.wtOf('main') } } });
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.ok(t.calls.git.some((c) => c.args[0] === 'worktree' && c.args[1] === 'prune'));
  assert.match(main(t).reason, /is left from a stopped setup: remove it$/);
});

// ---- the runner ----

it('suiteEnv: no NODE_TEST_CONTEXT, GIT_TERMINAL_PROMPT=0; the real child does not get it', async () => {
  const env = suiteEnv({ NODE_TEST_CONTEXT: 'child-v8', PATH: process.env.PATH, A: '1' });
  assert.equal('NODE_TEST_CONTEXT' in env, false);
  assert.equal(env.GIT_TERMINAL_PROMPT, '0');
  assert.equal(env.A, '1');
  const dir = mkdtempSync(path.join(os.tmpdir(), 'branch-suite-env-'));
  DIRS.push(dir);
  const out = path.join(dir, 'out');
  const r = await suiteRunner(env)(process.execPath, ['-e', 'console.log("ctx=" + (process.env.NODE_TEST_CONTEXT || "none"))'], dir, out, 30000);
  assert.deepEqual(r, { code: 0, timedOut: false });
  assert.match(readFileSync(out, 'utf8'), /ctx=none/);
});

it('real child: exit 3 gives code 3', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'branch-suite-exit-'));
  DIRS.push(dir);
  const r = await suiteRunner(suiteEnv(process.env))(process.execPath, ['-e', 'process.exit(3)'], dir, path.join(dir, 'out'), 30000);
  assert.deepEqual(r, { code: 3, timedOut: false });
});

it('real child: a timeout sends SIGTERM, then SIGKILL to the group after the grace time', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'branch-suite-kill-'));
  DIRS.push(dir);
  const gone = (pid) => { try { process.kill(pid, 0); return false; } catch { return true; } };
  const mark = path.join(dir, 'mark');
  const trap = `process.on('SIGTERM', () => { require('fs').writeFileSync(${JSON.stringify(mark)}, 'term'); process.exit(0); }); console.log('ready'); setInterval(() => {}, 1000);`;
  let pid = null;
  const r = await suiteRunner(suiteEnv(process.env), { graceMs: 300 })(process.execPath, ['-e', trap], dir, path.join(dir, 'out1'), 1500, (p) => { pid = p; });
  assert.equal(r.timedOut, true);
  assert.equal(readFileSync(mark, 'utf8'), 'term');
  assert.ok(gone(pid));
  const deaf = `process.on('SIGTERM', () => {}); console.log('ready'); setInterval(() => {}, 1000);`;
  const r2 = await suiteRunner(suiteEnv(process.env), { graceMs: 300 })(process.execPath, ['-e', deaf], dir, path.join(dir, 'out2'), 1500, (p) => { pid = p; });
  assert.equal(r2.timedOut, true);
  assert.equal(r2.code, 137);
  assert.ok(gone(pid));
});

it('real child: a timed-out leader that ends on SIGTERM gets its group killed at once', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'branch-suite-group-'));
  DIRS.push(dir);
  const gone = (p) => { try { process.kill(p, 0); return false; } catch { return true; } };
  const kid = path.join(dir, 'kid');
  // the leader starts a child in its own process group (no detached), writes its PID, and ends on SIGTERM
  const leader = `const c = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    require('fs').writeFileSync(${JSON.stringify(kid)}, String(c.pid)); process.on('SIGTERM', () => process.exit(0)); setInterval(() => {}, 1000);`;
  const r = await suiteRunner(suiteEnv(process.env), { graceMs: 60000 })(process.execPath, ['-e', leader], dir, path.join(dir, 'out'), 1500);
  assert.equal(r.timedOut, true);
  const k = Number(readFileSync(kid, 'utf8'));
  try { await until(() => gone(k)); } finally { try { process.kill(k, 'SIGKILL'); } catch {} }
});
