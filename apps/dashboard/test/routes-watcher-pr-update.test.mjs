import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems } from '../router.mjs';
import { watcherPrUpdateRoutes, WATCHER_PR_UPDATE_NEEDS } from '../routes/watcher-pr-update.mjs';

const src = readFileSync(new URL('../routes/watcher-pr-update.mjs', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'watcher-unit-')); dirs.push(dir); return dir; };
const never = (name) => () => { throw new Error('unexpected ' + name); };
const fill = (ctx) => { for (const key of WATCHER_PR_UPDATE_NEEDS) if (!(key in ctx)) ctx[key] = never(key); return ctx; };
test('context contract names every ctx read and exposes no routes', () => {
  const read = new Set([...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
  for (const match of src.matchAll(/const \{([^}]+)\} = ctx;/g))
    for (const key of match[1].split(',')) read.add(key.trim());
  assert.deepEqual([...read].sort(), [...WATCHER_PR_UPDATE_NEEDS].sort());
  const ctx = fill({});
  assert.deepEqual(contextProblems(ctx, WATCHER_PR_UPDATE_NEEDS, 'watcher'), []);
  const missing = { ...ctx }; delete missing[WATCHER_PR_UPDATE_NEEDS[0]];
  assert.deepEqual(contextProblems(missing, WATCHER_PR_UPDATE_NEEDS, 'watcher'), ['watcher needs ' + WATCHER_PR_UPDATE_NEEDS[0]]);
  assert.deepEqual(watcherPrUpdateRoutes(ctx).routes, []);
});

const setup = (over = {}) => {
  const dir = temp(), localLocks = new Set(), chats = new Map(), launches = new Map();
  const ctx = fill({ PR_UPDATE_DIR: () => dir, SHA: /^[0-9a-f]{40}$/, DASH_REPO: dir,
    safeName: (s) => /^[a-z0-9-]+$/.test(s), pidAlive: (p) => p === process.pid,
    psCommand: () => 'fake command', ensureOwnCommand: () => 'fake command', fence: () => {},
    chatNow: () => ({ chats, parkedWorking: () => false }), launchNow: () => ({ launches }),
    pipelineLive: async () => false, isRunning: () => false, localLocks,
    gitRaw: async () => ({ ok: false, out: '', err: '' }), listOpenPrs: async () => ({ ok: true, prs: [] }),
    saveWatch: () => {}, addEvents: never('addEvents'), notifyMac: never('notifyMac'), prLists: {}, ...over });
  return { dir, ctx, chats, launches, api: watcherPrUpdateRoutes(ctx), proj: { name: 'demo', root: dir } };
};
test('held lock recognizes a live matching owner and rejects missing, stale and unsafe locks', () => {
  const { dir, api, proj } = setup();
  assert.equal(api.prUpdateHeld(proj, 'demo'), false);
  writeFileSync(path.join(dir, 'demo.lock'), JSON.stringify({ pid: process.pid, cmd: 'fake command' }));
  assert.equal(api.prUpdateHeld(proj, 'demo'), true);
  assert.equal(api.prUpdateHeld(proj, '../demo'), false);
  writeFileSync(path.join(dir, 'demo.lock'), JSON.stringify({ pid: -1, cmd: 'fake command' }));
  assert.equal(api.prUpdateHeld(proj, 'demo'), false);
});
test('empty queue removes stale locks without git or notification', async () => {
  const { dir, api, proj } = setup();
  writeFileSync(path.join(dir, 'old.lock'), '{}');
  const next = { prBases: {}, prUpdates: {}, prStops: {} };
  await api.updateQueuedPrs(proj, next, new Map());
  assert.deepEqual(next, { prBases: {}, prUpdates: {}, prStops: {} });
  assert.throws(() => readFileSync(path.join(dir, 'old.lock')), { code: 'ENOENT' });
});

test('queue takes and drops its PR lock when a chat is busy', async () => {
  const row = { headRefName: 'auto/demo', state: 'OPEN', baseRefName: 'main', headRepo: 'example/repo',
    baseRepo: 'example/repo', number: 12, headRefOid: 'abc' };
  const { dir, api, proj, chats } = setup({
    gitRaw: async () => ({ ok: true, out: '', err: '' }),
    listOpenPrs: async () => ({ ok: true, prs: [row] }),
  });
  chats.set('demo/demo', { busy: true, waits: new Set() });
  const next = { prBases: {}, prUpdates: { 'auto/demo': { base: 'main', at: new Date().toISOString() } }, prStops: {} };
  await api.updateQueuedPrs(proj, next, new Map());
  assert.equal(next.prUpdates['auto/demo'].lastReason, 'busy');
  assert.equal(api.prUpdateHeld(proj, 'demo'), false);
  assert.throws(() => readFileSync(path.join(dir, 'demo.lock')), { code: 'ENOENT' });
});
