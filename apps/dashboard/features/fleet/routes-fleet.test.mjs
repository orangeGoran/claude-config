// Unit tests of apps/dashboard/features/fleet/routes.mjs, the route module of the fleet waves.
// A fake server context over a temporary folder: the real CTX lives in server.mjs, which listens when it is imported.
//
//   node --test apps/dashboard/features/fleet/routes-fleet.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fleetRoutes, FLEET_NEEDS } from './routes.mjs';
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
