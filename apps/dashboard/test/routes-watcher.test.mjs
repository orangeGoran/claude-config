import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems } from '../router.mjs';
import { watcherRoutes, WATCHER_NEEDS } from '../routes/watcher.mjs';

const src = readFileSync(new URL('../routes/watcher.mjs', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'watcher-unit-')); dirs.push(dir); return dir; };
const never = (name) => () => { throw new Error('unexpected ' + name); };
const fill = (ctx) => { for (const key of WATCHER_NEEDS) if (!(key in ctx)) ctx[key] = never(key); return ctx; };
test('context contract names every ctx read and exposes no routes', () => {
  const read = new Set([...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
  for (const match of src.matchAll(/const \{([^}]+)\} = ctx;/g))
    for (const key of match[1].split(',')) read.add(key.trim());
  assert.deepEqual([...read].sort(), [...WATCHER_NEEDS].sort());
  const ctx = fill({});
  assert.deepEqual(contextProblems(ctx, WATCHER_NEEDS, 'watcher'), []);
  const missing = { ...ctx }; delete missing[WATCHER_NEEDS[0]];
  assert.deepEqual(contextProblems(missing, WATCHER_NEEDS, 'watcher'), ['watcher needs ' + WATCHER_NEEDS[0]]);
  assert.deepEqual(watcherRoutes({ ...ctx, WATCH_MS: 0 }).routes, []);
});

const setup = (over = {}) => {
  const dir = temp();
  const empty = () => ({});
  const ctx = fill({ WATCH_MS: 0, TEST_TICK: true, QUEUE_MS: 0, launchedNow: new Map(),
    chatNow: empty, conductorNow: empty, launchNow: empty, ledgerNow: empty, sprintsNow: empty, fleetNow: empty,
    holdsLock: () => false, lockState: () => ({ gone: true }), allProjects: () => [], loadOrder: () => [], ...over });
  return { dir, ctx, api: watcherRoutes(ctx) };
};
test('ownsWatcher follows held, absent, stale, and live foreign locks', () => {
  let held = false, state = { gone: true };
  const { api } = setup({ holdsLock: () => held, lockState: () => state });
  assert.equal(api.ownsWatcher(), true);
  state = { stale: false }; assert.equal(api.ownsWatcher(), false);
  state = { stale: true }; assert.equal(api.ownsWatcher(), true);
  held = true; state = {}; assert.equal(api.ownsWatcher(), true);
});
test('empty order clears ready state and disabled start makes no timers', async () => {
  const { ctx, api } = setup(); ctx.startReady = new Set(['old']);
  assert.deepEqual(await api.refreshOrder([]), []); assert.deepEqual([...ctx.startReady], []);
  api.startWatcher(); assert.equal(api.watching, false);
});
