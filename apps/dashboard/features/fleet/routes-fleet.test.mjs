// Unit tests of apps/dashboard/features/fleet/routes.mjs, the route module of the fleet waves.
// A fake server context over a temporary folder: the real CTX lives in server.mjs, which listens when it is imported.
//
//   node --test apps/dashboard/features/fleet/routes-fleet.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fleetRoutes, FLEET_NEEDS, waveHeld } from './routes.mjs';
import { newWave, stepWave } from './fleet.mjs';
import { contextProblems, routeProblems } from '../../core/router.mjs';

const SRC = readFileSync(new URL('./routes.mjs', import.meta.url), 'utf8');

/** A fake context in a new temporary folder; every function key that a case must not call throws. */
const fakeCtx = (over = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'routes-fleet-'));
  const WAVE_TEMPLATES = path.join(dir, 'templates');
  mkdirSync(WAVE_TEMPLATES);
  const calls = [];
  const never = (name) => () => { throw new Error('the test must not call ' + name); };
  const ctx = {
    dir, calls,
    CENTRAL: path.join(dir, 'central'), WAVE_TEMPLATES,
    allProjects: () => [], ownRepo: () => false, holdsLock: () => false,
    fence: () => { throw new Error('fence'); },
    ownsWatcher: () => true,
    json: (res, code, obj) => calls.push({ res, code, obj }),
    bootstrapCache: new Map(), prLists: {},
    launchNow: () => ({ quotaHoldNow: () => null }),
    ...over,
  };
  for (const k of FLEET_NEEDS) if (ctx[k] === undefined) ctx[k] = never(k);
  return ctx;
};
const fleetFile = (ctx) => path.join(ctx.CENTRAL, 'bootstrap-fleet.json');

/** Runs `fn` with no GIT_DIR and no GIT_WORK_TREE (a git hook sets them), and puts them back after. */
const noGitEnv = (fn) => {
  const keep = { GIT_DIR: process.env.GIT_DIR, GIT_WORK_TREE: process.env.GIT_WORK_TREE };
  delete process.env.GIT_DIR;
  delete process.env.GIT_WORK_TREE;
  try { return fn(); } finally {
    for (const [k, v] of Object.entries(keep)) if (v !== undefined) process.env[k] = v;
  }
};

test('FLEET_NEEDS: the fake context has every key', () => {
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, FLEET_NEEDS, 'fleet'), []);
  rmSync(ctx.dir, { recursive: true, force: true });
});

test('FLEET_NEEDS is complete: the module reads no ctx key that the list does not name', () => {
  const read = new Set([...SRC.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
  assert.ok(read.size > 0);
  assert.deepEqual([...read].filter((k) => !FLEET_NEEDS.includes(k)), []);
});

test('features/fleet/routes.mjs imports only Node built-ins and repo files (AGENTS.md: no npm dependencies)', () => {
  const from = [...SRC.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(from.length > 0);
  assert.deepEqual(from.filter((s) => !s.startsWith('node:') && !s.startsWith('./') && !s.startsWith('../')), []);
});

test('fleetRoutes: exactly GET and POST /api/fleet, and a good route table', () => {
  const ctx = fakeCtx();
  const { routes } = fleetRoutes(ctx);
  assert.deepEqual(routes.map((r) => r.method + ' ' + r.path).sort(), ['GET /api/fleet', 'POST /api/fleet']);
  assert.deepEqual(routeProblems(routes), []);
  rmSync(ctx.dir, { recursive: true, force: true });
});

test('templatesState: a folder that is not a git repo is not ready, and says that the git check failed', () => {
  const ctx = fakeCtx();
  const t = noGitEnv(() => fleetRoutes(ctx).templatesState());
  assert.equal(t.ready, false);
  assert.match(t.why, /^the git check failed/);
  rmSync(ctx.dir, { recursive: true, force: true });
});

test('action: a dashboard that does not own the watcher refuses, and writes no fleet file', () => {
  const ctx = fakeCtx({ ownsWatcher: () => false });
  assert.deepEqual(fleetRoutes(ctx).action('pause'), { ok: false, output: 'The fleet runs in the dashboard that runs the watcher.' });
  assert.equal(existsSync(fleetFile(ctx)), false);
  rmSync(ctx.dir, { recursive: true, force: true });
});

test('action: pause with the watcher off writes the fleet file without the lock (the fence is not called)', () => {
  const ctx = fakeCtx({ ownsWatcher: () => true });
  const r = noGitEnv(() => fleetRoutes(ctx).action('pause'));
  assert.deepEqual(r, { ok: true });
  const f = JSON.parse(readFileSync(fleetFile(ctx), 'utf8'));
  assert.equal(f.paused, true);
  assert.deepEqual(f.waves, []);
  rmSync(ctx.dir, { recursive: true, force: true });
});

test('view: a fleet file that is not JSON gives not ready, the fix text and no wave', () => {
  const ctx = fakeCtx();
  mkdirSync(ctx.CENTRAL, { recursive: true });
  writeFileSync(fleetFile(ctx), 'not json');
  const v = noGitEnv(() => fleetRoutes(ctx).view());
  assert.equal(v.ready, false);
  assert.equal(v.why, 'bootstrap-fleet.json cannot be read: fix it or delete it');
  assert.equal(v.wave, null);
  rmSync(ctx.dir, { recursive: true, force: true });
});

test('view: quota gives the reason of the Claude usage hold, and null with no hold', () => {
  const reason = 'the weekly Claude window is at 94 % (limit 90 %)';
  const held = fakeCtx({ launchNow: () => ({ quotaHoldNow: () => ({ reason, window: 'weekly' }) }) });
  assert.equal(noGitEnv(() => fleetRoutes(held).view()).quota, reason);
  rmSync(held.dir, { recursive: true, force: true });
  const free = fakeCtx();
  assert.equal(noGitEnv(() => fleetRoutes(free).view()).quota, null);
  rmSync(free.dir, { recursive: true, force: true });
});

test('waveHeld: a Claude usage hold holds the wave; ready templates of the same hash with no hold do not', () => {
  const t = { ready: true, hash: 'h1' };
  const wave = { hash: 'h1' };
  assert.equal(waveHeld(t, wave, null), false);
  assert.equal(waveHeld(t, wave, { reason: 'weekly 94 %' }), true);
  assert.equal(waveHeld({ ready: false, hash: 'h1' }, wave, null), true);
  assert.equal(waveHeld({ ready: true, hash: 'h2' }, wave, null), true);
});

test('stepWave with a quota hold: no canary starts, and the collector does not start', () => {
  const now = new Date('2026-12-12T10:00:00Z');
  const quota = { reason: 'weekly 94 %' };
  const t = { ready: true, hash: 'h1' };
  const wave = newWave('h1', [{ name: 'acme-api', root: '/tmp/acme-api', differ: 2, renderHash: 'r1' }], now);
  const held = stepWave(wave, { paused: waveHeld(t, wave, quota), live: 0, now });
  assert.deepEqual(held.start, []);
  assert.equal(held.wave.canary, null);
  const free = stepWave(wave, { paused: waveHeld(t, wave, null), live: 0, now });
  assert.deepEqual(free.start, [{ name: 'acme-api', role: 'canary' }]);
  const ended = { ...wave, stage: 'collect', collect: null, members: { 'acme-api': { ...wave.members['acme-api'], state: 'merged', tried: true } } };
  const collectHeld = stepWave(ended, { paused: waveHeld(t, ended, quota), live: 0, now });
  assert.equal(collectHeld.collect, false);
  assert.equal(collectHeld.wave.collect, null);
  assert.equal(stepWave(ended, { paused: waveHeld(t, ended, null), live: 0, now }).collect, true);
});

test('fleetTick: while the Claude usage hold is on, no canary starts; the next tick with no hold starts it', () => {
  const upgrades = [];
  let hold = { reason: 'weekly quota 94% - no new runs', window: 'seven_day' };
  const ctx = fakeCtx({
    fence: () => {},
    launchNow: () => ({ quotaHoldNow: () => hold }),
    bootstrapRunOf: () => null,
    bootstrapUpgrade: (p) => { upgrades.push(p.name); return { ok: true }; },
    addEvents: () => {},
    notifyMac: () => {},
  });
  try {
    noGitEnv(() => {
      // ready templates: a clean checkout on the default base branch (develop), with HEAD on origin/develop
      writeFileSync(path.join(ctx.WAVE_TEMPLATES, 'AGENTS.md'), '# Example templates\n');
      const git = (...args) => execFileSync('git', ['-C', ctx.WAVE_TEMPLATES, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test',
        '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { stdio: 'ignore' });
      git('init', '-q', '-b', 'develop');
      git('add', '.');
      git('commit', '-q', '-m', 'templates');
      git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
      const fleet = fleetRoutes(ctx);
      const t = fleet.templatesState();
      assert.equal(t.ready, true, t.why);
      const root = path.join(ctx.dir, 'acme-api');
      const wave = newWave(t.hash, [{ name: 'acme-api', root, differ: 2, renderHash: 'r1' }], new Date());
      mkdirSync(ctx.CENTRAL, { recursive: true });
      writeFileSync(fleetFile(ctx), JSON.stringify({ v: 1, baseline: t.hash, paused: false, seen: null, force: null, waves: [wave] }));
      const projects = [{ name: 'acme-api', root }];
      fleet.tick(projects);
      assert.deepEqual(upgrades, [], 'no upgrade run starts while the quota holds');
      assert.equal(JSON.parse(readFileSync(fleetFile(ctx), 'utf8')).waves.at(-1).canary, null);
      hold = null;
      fleet.tick(projects);
      assert.deepEqual(upgrades, ['acme-api'], 'with no hold the canary starts');
    });
  } finally { rmSync(ctx.dir, { recursive: true, force: true }); }
});

test('POST /api/fleet row: an unknown action answers 400 bad action', async () => {
  const ctx = fakeCtx();
  const row = fleetRoutes(ctx).routes.find((r) => r.method === 'POST');
  const res = {};
  await row.handler({ res, b: { action: 'x' } });
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.calls[0].res, res);
  assert.equal(ctx.calls[0].code, 400);
  assert.deepEqual(ctx.calls[0].obj, { error: 'bad action' });
  rmSync(ctx.dir, { recursive: true, force: true });
});

test('action: exclude and include keep the list, change a waiting member, and leave a live member alone', () => {
  const projects = [{ name: 'acme-api', root: '/r/acme-api' }, { name: 'acme-web', root: '/r/acme-web' }];
  const ctx = fakeCtx({ allProjects: () => projects });
  try {
    const wave = newWave('3f9c0a11d2e4b876', [
      { name: 'acme-api', root: '/r/acme-api', differ: 2, renderHash: 'r1' },
      { name: 'acme-web', root: '/r/acme-web', differ: 5, renderHash: 'r2' }], new Date());
    wave.canary = 'acme-api';
    Object.assign(wave.members['acme-api'], { tried: true, state: 'running' });
    mkdirSync(ctx.CENTRAL, { recursive: true });
    writeFileSync(fleetFile(ctx), JSON.stringify({ v: 1, baseline: 'b', paused: false, seen: null, force: null, waves: [wave] }));
    const fleet = fleetRoutes(ctx);
    const read = () => JSON.parse(readFileSync(fleetFile(ctx), 'utf8'));
    assert.deepEqual(fleet.action('exclude', 'acme-web'), { ok: true });
    assert.deepEqual(fleet.action('exclude', 'acme-api'), { ok: true });
    let f = read();
    assert.deepEqual(f.excluded, ['acme-api', 'acme-web']);
    assert.equal(f.waves[0].members['acme-web'].state, 'excluded');
    assert.equal(f.waves[0].members['acme-api'].state, 'running', 'a live run goes on');
    assert.deepEqual(fleet.action('include', 'acme-web'), { ok: true });
    f = read();
    assert.deepEqual(f.excluded, ['acme-api']);
    assert.equal(f.waves[0].members['acme-web'].state, 'waiting');
    // an unknown project or no project is refused, and the list stays
    assert.deepEqual(fleet.action('exclude', 'nope'), { ok: false, output: 'unknown project' });
    assert.deepEqual(fleet.action('exclude'), { ok: false, output: 'unknown project' });
    assert.deepEqual(read().excluded, ['acme-api']);
    // a member excluded in a wave that is past its runs stays excluded on include: the next wave takes it
    f = read();
    f.waves[0].stage = 'collect';
    f.waves[0].members['acme-web'].state = 'excluded';
    writeFileSync(fleetFile(ctx), JSON.stringify(f));
    fleet.action('include', 'acme-web');
    assert.equal(read().waves[0].members['acme-web'].state, 'excluded');
    // the view gives the list and the row flag
    const v = noGitEnv(() => fleetRoutes({ ...ctx, bootstrapStatus: () => null }).view());
    assert.deepEqual(v.excluded, ['acme-api']);
    assert.deepEqual(v.projects.map((r) => [r.name, r.excluded]), [['acme-api', true], ['acme-web', false]]);
  } finally { rmSync(ctx.dir, { recursive: true, force: true }); }
});

test('POST /api/fleet row: exclude passes the project to the action', async () => {
  const ctx = fakeCtx({ allProjects: () => [{ name: 'acme-api', root: '/r/acme-api' }] });
  try {
    const row = noGitEnv(() => fleetRoutes(ctx)).routes.find((r) => r.method === 'POST');
    await noGitEnv(() => row.handler({ res: {}, b: { action: 'exclude', project: 'acme-api' } }));
    assert.deepEqual(ctx.calls[0].obj, { ok: true });
    assert.deepEqual(JSON.parse(readFileSync(fleetFile(ctx), 'utf8')).excluded, ['acme-api']);
  } finally { rmSync(ctx.dir, { recursive: true, force: true }); }
});
