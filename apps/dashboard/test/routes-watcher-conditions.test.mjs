import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems } from '../router.mjs';
import { watcherConditionsRoutes, WATCHER_CONDITIONS_NEEDS } from '../routes/watcher-conditions.mjs';

const src = readFileSync(new URL('../routes/watcher-conditions.mjs', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'watcher-unit-')); dirs.push(dir); return dir; };
const never = (name) => () => { throw new Error('unexpected ' + name); };
const fill = (ctx) => { for (const key of WATCHER_CONDITIONS_NEEDS) if (!(key in ctx)) ctx[key] = never(key); return ctx; };
test('context contract names every ctx read and exposes no routes', () => {
  const read = new Set([...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
  for (const match of src.matchAll(/const \{([^}]+)\} = ctx;/g))
    for (const key of match[1].split(',')) read.add(key.trim());
  assert.deepEqual([...read].sort(), [...WATCHER_CONDITIONS_NEEDS].sort());
  const ctx = fill({});
  assert.deepEqual(contextProblems(ctx, WATCHER_CONDITIONS_NEEDS, 'watcher'), []);
  const missing = { ...ctx }; delete missing[WATCHER_CONDITIONS_NEEDS[0]];
  assert.deepEqual(contextProblems(missing, WATCHER_CONDITIONS_NEEDS, 'watcher'), ['watcher needs ' + WATCHER_CONDITIONS_NEEDS[0]]);
  assert.deepEqual(watcherConditionsRoutes({ ...ctx, PR_JQ: '[]' }).routes, []);
});

const setup = (over = {}) => {
  const dir = temp();
  const ctx = fill({ DASH_REPO: dir, PR_JQ: '[]', STALE_RUN_MS: 1000, prLists: {}, pipelineModes: () => [],
    gh: async () => ({ ok: true, out: '{"merged_at":"2020-01-01"}' }), ...over });
  return { dir, ctx, api: watcherConditionsRoutes(ctx) };
};
test('PR wait condition reports met and unmet without real gh', async () => {
  const { dir, ctx, api } = setup(); const proj = { name: 'demo', root: dir };
  assert.deepEqual(await api.checkCondition(proj, '', { kind: 'pr', project: 'demo', number: 1 }, new Map(), [proj]), { met: true, error: null });
  ctx.gh = never('replacement'); // the module captured the fake at construction
  const other = setup({ gh: async () => ({ ok: true, out: '{"merged_at":null}' }) });
  assert.deepEqual(await other.api.checkCondition(proj, '', { kind: 'pr', project: 'demo', number: 2 }, new Map(), [proj]), { met: false, error: null });
  assert.deepEqual(await api.checkCondition(proj, '', { kind: 'pr', project: 'missing' }, new Map(), [proj]), { met: false, error: 'unknown project', fix: true });
});
test('empty PR data, modes, and watched submodules are handled', async () => {
  const { dir, api } = setup({ gh: async () => ({ ok: true, out: '[]' }) });
  const proj = { name: 'demo', root: dir };
  assert.deepEqual(await api.readUpdatedPrs(proj, { since: '2020-01-01' }), []);
  assert.equal(api.autoMode(proj), undefined);
  const next = {}, events = [];
  await api.checkWatchedSubs(proj, {}, next, events, new Map(), [], 'now');
  assert.deepEqual(next.subs, {}); assert.deepEqual(events, []);
});
test('condition cache calls its producer once', () => {
  const { api } = setup(); const cache = new Map(); let calls = 0;
  assert.equal(api.once(cache, 'key', () => ++calls), 1);
  assert.equal(api.once(cache, 'key', () => ++calls), 1); assert.equal(calls, 1);
});
