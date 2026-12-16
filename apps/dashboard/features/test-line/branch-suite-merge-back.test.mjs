// Unit tests of the merge-back part of apps/dashboard/features/test-line/branch-suite.mjs: mergeBackRun(), the queued
// sha, the sprint-suite event of a job that a merge-back waits for, and the view row of a merge-back run.
// The fake context and runner are in branch-suite-helpers.mjs.
//
//   node --test apps/dashboard/features/test-line/branch-suite-merge-back.test.mjs
import assert from 'node:assert/strict';
import { mkdirSync, rmSync } from 'node:fs';
import { it, T0, MIN, A, B, C, D, until, gate, setup, red, by, bad } from './branch-suite-helpers.mjs';

const OLD = 'sprint/old-demo';
const mb = { sprint: 'old-demo' };
const lsRemotes = (t) => t.calls.git.filter((c) => c.args[0] === 'ls-remote').length;
/** Gives the sprint-suite events that the fake addEvents got: `[{ proj, event }]`. */
const suiteEvents = (t) => t.calls.events.flatMap((e) => e.list.filter((x) => x.type === 'sprint-suite').map((x) => ({ proj: e.proj, ...x })));

it('mergeBackRun: no entry, no job → starts the run of an ended sprint branch at once; a second call starts nothing more', async () => {
  const g = gate();
  const t = setup({ answer: async (c) => { if (c.kind === 'full') await g.p; return null; } });
  // the last run of the branch (another tip) started 5 minutes ago: no 1-hour wait for a merge-back
  t.writeState({ v: 1, running: null, branches: { [OLD]: { tip: A, startedAt: T0 - 5 * MIN, result: 'green' } } });
  assert.deepEqual(t.s.mergeBackRun('acme-web', OLD, C, mb), { wait: 'runs' });
  await until(() => t.fulls().length === 1);
  assert.equal(t.fulls()[0].cwd, t.wtOf(OLD));
  assert.ok(t.calls.git.some((c) => c.args[0] === 'worktree' && c.args[1] === 'add' && c.args[4] === C), 'the worktree is made at C');
  assert.deepEqual(t.s.mergeBackRun('acme-web', OLD, C, mb), { wait: 'runs' });
  g.open();
  await t.s.idle();
  assert.equal(t.fulls().length, 1);
  assert.equal(t.state().branches[OLD].tip, C);
  assert.equal(t.state().branches[OLD].result, 'green');
  assert.equal(lsRemotes(t), 0, 'no tip read');
});

it('mergeBackRun: behind a job of another branch it queues with its sha; a newer sha replaces it; a third branch is busy', async () => {
  const g = gate();
  const t = setup({ answer: async (c) => { if (c.kind === 'full' && c.cwd.includes('suite-main')) await g.p; return null; } });
  assert.equal((await t.s.runNow('acme-web', 'main')).code, 202);
  await until(() => t.fulls().length === 1);
  const readsBefore = lsRemotes(t);
  assert.deepEqual(t.s.mergeBackRun('acme-web', OLD, C, mb), { wait: 'queued' });
  assert.deepEqual(t.s.mergeBackRun('acme-web', OLD, D, mb), { wait: 'queued' }, 'the newer sha of the same branch');
  assert.deepEqual(t.s.mergeBackRun('acme-web', 'sprint/third', C, { sprint: 'third' }), { wait: 'busy' });
  g.open();
  await t.s.idle();
  assert.equal(t.fulls().length, 2);
  assert.equal(t.fulls()[1].cwd, t.wtOf(OLD));
  assert.equal(t.state().branches[OLD].tip, D, 'the run is at the newer sha');
  assert.equal(lsRemotes(t), readsBefore, 'no tip read for the queued merge-back run');
  assert.deepEqual(suiteEvents(t).map((e) => [e.proj, e.sprint, e.result]), [['acme-web', 'old-demo', 'green']]);
});

it('mergeBackRun: a job of the same branch of another project is not this branch', async () => {
  const g = gate();
  const longs = [{ name: 'old-demo', branch: OLD, active: true }];
  const t = setup({ projects: ['acme-api', 'acme-web'], longs, tips: { main: A, [OLD]: C },
    answer: async (c) => { if (c.kind === 'full' && c.cwd.includes('acme-api')) await g.p; return null; } });
  assert.equal((await t.s.runNow('acme-api', OLD)).code, 202);
  await until(() => t.fulls().length === 1);
  assert.deepEqual(t.s.mergeBackRun('acme-web', OLD, C, mb), { wait: 'queued' });
  const api = t.s.view(t.ctx.allProjects()).find((r) => r.project === 'acme-api' && r.branch === OLD);
  assert.equal(api.running, true);
  assert.equal(api.mergeBack, false, 'the acme-api job carries no mark');
  g.open();
  await t.s.idle();
  assert.deepEqual(suiteEvents(t).map((e) => e.proj), ['acme-web']);
});

it('mergeBackRun: a project with test workers runs beside a live local job of another project when a Mac worker is free', async () => {
  const g = gate();
  const mac = { name: 'mini-test', budget: 6, os: 'darwin', polling: true, held: 0, jobs: 0, seenAt: T0 };
  const t = setup({ projects: ['acme-web', 'acme-api'], testWorkers: new Set(['acme-api']), workers: [mac],
    answer: async (c) => { if (c.kind === 'full' && c.cwd.includes('acme-web')) await g.p; return null; } });
  assert.equal((await t.s.runNow('acme-web', 'main')).code, 202);
  await until(() => Number.isInteger(t.state('acme-web')?.running?.pid));
  t.alive.add(t.state('acme-web').running.pid);
  assert.deepEqual(t.s.mergeBackRun('acme-api', OLD, C, mb), { wait: 'runs' }, 'the own job of acme-web is no leftover');
  await until(() => t.fulls().length === 2);
  assert.equal(t.fulls()[1].cwd, t.wtOf(OLD, 'acme-api'));
  g.open();
  await t.s.idle();
});

it('mergeBackRun: a waiting request of another branch of the same project is busy', async () => {
  const g = gate();
  const t = setup({ projects: ['acme-web', 'acme-api'], answer: async (c) => { if (c.kind === 'full' && c.cwd.includes('acme-web')) await g.p; return null; } });
  assert.equal((await t.s.runNow('acme-web', 'main')).code, 202);
  assert.deepEqual(await t.s.runNow('acme-api', 'main'), { code: 202, body: { ok: true, queued: true } });
  assert.deepEqual(t.s.mergeBackRun('acme-api', OLD, C, mb), { wait: 'busy' });
  g.open();
  await t.s.idle();
  assert.equal(t.fulls().length, 2, 'only acme-web main and acme-api main');
});

it('mergeBackRun: a waiting owner request whose tip startQueued() reads gets the mark; its end sends one event', async () => {
  const g1 = gate(), g2 = gate();
  let hold = false, reading = false;
  const t = setup({
    git: async (kind, args) => { if (args[0] === 'ls-remote' && hold) { reading = true; await g2.p; } return null; },
    answer: async (c) => { if (c.kind === 'full' && c.cwd.includes('suite-main')) await g1.p; return null; },
  });
  assert.equal((await t.s.runNow('acme-web', 'main')).code, 202);
  assert.equal((await t.s.runNow('acme-web', 'sprint/lang-demo')).code, 202, 'the owner request waits');
  hold = true;
  g1.open();
  await until(() => reading);
  assert.deepEqual(t.s.mergeBackRun('acme-web', 'sprint/lang-demo', B, { sprint: 'lang-demo' }), { wait: 'runs' });
  g2.open();
  await t.s.idle();
  assert.deepEqual(suiteEvents(t).map((e) => [e.sprint, e.result]), [['lang-demo', 'green']]);
});

it('mergeBackRun: no watcher lock is lock, DASH_BRANCH_SUITE=0 is off, peek with no result is none; none of them starts', async () => {
  const t = setup({ lock: false });
  assert.deepEqual(t.s.mergeBackRun('acme-web', OLD, C, mb), { wait: 'lock' });
  const off = setup({ env: { DASH_BRANCH_SUITE: '0' } });
  assert.deepEqual(off.s.mergeBackRun('acme-web', OLD, C, mb), { off: true });
  assert.deepEqual(off.s.mergeBackRun('demo-api', OLD, C, mb), { off: true }, 'not a pipeline project');
  const peek = setup();
  assert.deepEqual(peek.s.mergeBackRun('acme-web', OLD, C, { ...mb, peek: true }), { wait: 'none' });
  assert.deepEqual(setup().s.mergeBackRun('demo-api', OLD, C, mb), { off: true }, 'an unknown project');
  for (const x of [t, off, peek]) {
    await x.s.idle();
    assert.equal(x.calls.run.length, 0);
    assert.equal(x.state(), null, 'no state write, no running');
    assert.deepEqual(x.s.view(x.ctx.allProjects()).filter((r) => r.branch === OLD), [], 'nothing queued');
  }
});

it('mergeBackRun: a live suite of an earlier dashboard in another project is leftover; nothing starts', async () => {
  const t = setup({ projects: ['acme-api', 'acme-web'] });
  t.writeState({ v: 1, running: { branch: 'main', sha: A, phase: 'full', pid: 4242, startedAt: T0 - 6 * MIN }, branches: {} }, 'acme-api');
  t.alive.add(4242);
  assert.deepEqual(t.s.mergeBackRun('acme-web', OLD, C, mb), { wait: 'leftover' });
  await t.s.idle();
  assert.equal(t.calls.run.length, 0);
  assert.equal(t.state('acme-web'), null, 'no state write of acme-web');
  assert.deepEqual(t.s.view(t.ctx.allProjects()).filter((r) => r.branch === OLD), [], 'nothing queued');
  assert.deepEqual(suiteEvents(t), []);
});

it('mergeBackRun: a saved red result of the tip is red with its files; green, flaky and skipped pass; with peek too', async () => {
  const t = setup();
  const failed = [{ file: 'test/a.test.mjs', line: 3 }];
  t.writeState({ v: 1, running: null, branches: { [OLD]: { tip: C, startedAt: T0, result: 'red', failed, reason: null } } });
  assert.deepEqual(t.s.mergeBackRun('acme-web', OLD, C, mb), { red: true, failed, reason: null });
  assert.deepEqual(t.s.mergeBackRun('acme-web', OLD, C, { ...mb, peek: true }), { red: true, failed, reason: null });
  for (const result of ['green', 'flaky', 'skipped']) {
    t.writeState({ v: 1, running: null, branches: { [OLD]: { tip: C, startedAt: T0, result } } });
    assert.deepEqual(t.s.mergeBackRun('acme-web', OLD, C, mb), { pass: true }, result);
  }
  await t.s.idle();
  assert.equal(t.calls.run.length, 0);
});

it('events: a red merge-back run sends one red event; exit 2 sends one stopped event with its reason', async () => {
  const r = setup({ answer: by(red(['test/a.test.mjs:3:1']), () => ({ code: 1 })) });
  r.s.mergeBackRun('acme-web', OLD, C, mb);
  await r.s.idle();
  assert.deepEqual(r.calls.events, [{ proj: 'acme-web', list: [{ type: 'sprint-suite', project: 'acme-web', sprint: 'old-demo', result: 'red', failed: 1 }] }]);
  const s = setup({ answer: by({ code: 2 }) });
  s.s.mergeBackRun('acme-web', OLD, C, mb);
  await s.s.idle();
  const ev = suiteEvents(s);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].result, 'stopped');
  assert.equal(ev[0].failed, 0);
  assert.match(ev[0].reason, /^the suite ended with exit 2: see /);
});

it('events: a waiting owner request that mergeBackRun() marked is dropped at a failed tip read with one stopped event', async () => {
  const g1 = gate(), g2 = gate();
  let hold = false, reading = false;
  const t = setup({
    git: async (kind, args) => { if (args[0] === 'ls-remote' && hold) { reading = true; await g2.p; return bad(); } return null; },
    answer: async (c) => { if (c.kind === 'full' && c.cwd.includes('suite-main')) await g1.p; return null; },
  });
  assert.equal((await t.s.runNow('acme-web', 'main')).code, 202);
  assert.equal((await t.s.runNow('acme-web', 'sprint/lang-demo')).code, 202, 'the owner request waits');
  hold = true;
  g1.open();
  await until(() => reading);
  assert.deepEqual(t.s.mergeBackRun('acme-web', 'sprint/lang-demo', B, { sprint: 'lang-demo' }), { wait: 'runs' });
  g2.open();
  await t.s.idle();
  assert.equal(t.fulls().length, 1, 'only the run of main');
  assert.deepEqual(suiteEvents(t).map((e) => [e.proj, e.sprint, e.result, e.reason]),
    [['acme-web', 'lang-demo', 'stopped', 'cannot read the tip of sprint/lang-demo on origin']]);
});

it('events: a busy root lock at the worktree setup sends one stopped event', async () => {
  const t = setup();
  t.busy.set(t.proj().root, { push: true, pulls: 0 });
  t.s.mergeBackRun('acme-web', OLD, C, mb);
  await t.s.idle();
  assert.equal(t.calls.run.length, 0);
  assert.deepEqual(suiteEvents(t).map((e) => [e.result, e.reason]), [['stopped', 'a git step of acme-web held the root lock']]);
});

it('events: a failed claim write and a failed final write each send one stopped event with their reason', async () => {
  const claim = setup();
  // a state file path that is a folder: the rename of each write fails
  mkdirSync(claim.stateFile(), { recursive: true });
  claim.s.mergeBackRun('acme-web', OLD, C, mb);
  await claim.s.idle();
  assert.equal(claim.calls.run.length, 0);
  assert.deepEqual(suiteEvents(claim).map((e) => [e.result, e.reason]), [['stopped', 'cannot save the suite state']]);
  let fin;
  fin = setup({ answer: async (c) => {
    if (c.kind === 'full') { rmSync(fin.stateFile(), { force: true }); mkdirSync(fin.stateFile(), { recursive: true }); }
    return null;
  } });
  fin.s.mergeBackRun('acme-web', OLD, C, mb);
  await fin.s.idle();
  assert.equal(fin.fulls().length, 1);
  assert.deepEqual(suiteEvents(fin).map((e) => [e.result, e.reason]), [['stopped', 'cannot save the suite result']]);
});

it('events: a due run sends none; a due run that mergeBackRun() marked while it ran sends exactly one', async () => {
  const t = setup();
  await t.tick();
  assert.ok(t.fulls().length >= 1, 'a due run ran');
  assert.deepEqual(t.calls.events, [], 'a due run of main sends no event');
  const g = gate();
  const u = setup({ tips: { main: C, 'sprint/lang-demo': B }, answer: async (c) => { if (c.kind === 'full') await g.p; return null; } });
  await u.s.suiteTick(u.ctx.allProjects(), new Map());
  await until(() => u.fulls().length === 1);
  assert.deepEqual(u.s.mergeBackRun('acme-web', 'main', C, { sprint: 'x' }), { wait: 'runs' });
  g.open();
  await u.s.idle();
  assert.equal(suiteEvents(u).length, 1);
  assert.equal(suiteEvents(u)[0].sprint, 'x');
});

it('events: a throwing addEvents keeps the saved result and logs', async (tc) => {
  const logs = tc.mock.method(console, 'log', () => {});
  const t = setup({ addEvents: () => { throw new Error('disk full'); } });
  t.s.mergeBackRun('acme-web', OLD, C, mb);
  await t.s.idle();
  assert.equal(t.state().branches[OLD].result, 'green');
  assert.ok(logs.mock.calls.some((c) => /the sprint-suite event is not sent \(disk full\)/.test(String(c.arguments[0]))));
});

it('view: the merge-back run has a row while it runs (mergeBack, running); after it ends no row, also after a failed tip read', async () => {
  const g = gate();
  const t = setup({ answer: async (c) => { if (c.kind === 'full') await g.p; return null; } });
  t.s.mergeBackRun('acme-web', OLD, C, mb);
  await until(() => t.fulls().length === 1);
  const row = t.s.view(t.ctx.allProjects()).find((r) => r.branch === OLD);
  assert.equal(row.running, true);
  assert.equal(row.mergeBack, true);
  assert.equal(row.queued, false);
  g.open();
  await t.s.idle();
  assert.equal(t.state().branches[OLD].result, 'green', 'the result is saved');
  assert.deepEqual(t.s.view(t.ctx.allProjects()).filter((r) => r.branch === OLD), []);
  // the tip read fails before any good read: the fallback lists only the run branches of branchesOf()
  t.o.failRead = true;
  await t.tick();
  const rows = t.s.view(t.ctx.allProjects());
  assert.deepEqual(rows.filter((r) => r.branch === OLD), []);
  assert.ok(rows.every((r) => r.mergeBack === false));
  // a poll after the failed read takes the branches of that read: no branchesOf() (no longSprints read) per poll
  const longSprints = t.ctx.longSprints;
  let looks = 0;
  t.ctx.longSprints = (...a) => { looks++; return longSprints(...a); };
  t.s.view(t.ctx.allProjects());
  t.s.view(t.ctx.allProjects());
  assert.equal(looks, 0, 'a poll reads no long sprints');
});

it('view: a queued merge-back request has a row with queued and mergeBack', async () => {
  const g = gate();
  const t = setup({ answer: async (c) => { if (c.kind === 'full') await g.p; return null; } });
  assert.equal((await t.s.runNow('acme-web', 'main')).code, 202);
  await until(() => t.fulls().length === 1);
  t.s.mergeBackRun('acme-web', OLD, C, mb);
  const row = t.s.view(t.ctx.allProjects()).find((r) => r.branch === OLD);
  assert.deepEqual([row.queued, row.running, row.mergeBack], [true, false, true]);
  const main = t.s.view(t.ctx.allProjects()).find((r) => r.branch === 'main');
  assert.equal(main.mergeBack, false);
  g.open();
  await t.s.idle();
});
