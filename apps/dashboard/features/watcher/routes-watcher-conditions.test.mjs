import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems } from '../../core/router.mjs';
import { watcherConditionsRoutes, WATCHER_CONDITIONS_NEEDS } from './watcher-conditions.mjs';

const src = readFileSync(new URL('./watcher-conditions.mjs', import.meta.url), 'utf8');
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
  for (const k of ['longSprints', 'sprintGone']) assert.ok(read.has(k), k);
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
test('subNoted: a key leaves only when its sprint is gone; a live, paused or hidden sprint keeps it', async () => {
  const asked = [];
  const { dir, api } = setup({
    longSprints: () => [{ name: 'wait', branch: 'sprint/wait', active: false }],
    sprintGone: (group, name) => { asked.push(group + '/' + name); return name === 'old'; },
  });
  // no pipeline: the base record fails with no git call
  const proj = { name: 'demo', root: dir, group: 'acme', hasPipeline: false, watchSubmodules: ['contracts'] };
  const saved = { subNoted: { 'contracts@sprint/wait': 'a', 'contracts@sprint/old': 'b', 'contracts@sprint/hidden': 'c' } };
  const next = {}, events = [];
  await api.checkWatchedSubs(proj, saved, next, events, new Map(), [proj], 'now');
  assert.deepEqual(next.subNoted, { 'contracts@sprint/wait': 'a', 'contracts@sprint/hidden': 'c' });
  assert.deepEqual(asked.sort(), ['acme/hidden', 'acme/old'], 'a sprint in the list is never asked');
  assert.deepEqual(events.map((e) => [e.type, e.sprint]), [['submodule-error', null]]);
});
test('subNoted and subErrNoted: a key leaves when its path leaves watchSubmodules', async () => {
  const { dir, api } = setup({
    longSprints: () => [{ name: 'wait', branch: 'sprint/wait', active: false }],
    sprintGone: () => false,
  });
  const proj = { name: 'demo', root: dir, group: 'acme', hasPipeline: false, watchSubmodules: ['contracts'] };
  const saved = { subNoted: { 'contracts@sprint/wait': 'a', 'schemas@sprint/wait': 'b' },
    subErrNoted: { 'contracts@sprint/wait': 'x', 'schemas@sprint/wait': 'y' } };
  const next = {};
  await api.checkWatchedSubs(proj, saved, next, [], new Map(), [proj], 'now');
  assert.deepEqual(next.subNoted, { 'contracts@sprint/wait': 'a' });
  assert.deepEqual(next.subErrNoted, { 'contracts@sprint/wait': 'x' });
  const none = {};
  await api.checkWatchedSubs({ ...proj, watchSubmodules: [] }, saved, none, [], new Map(), [proj], 'now');
  assert.deepEqual(none.subNoted, {}, 'an empty watch list keeps no key');
  assert.deepEqual(none.subErrNoted, {});
});
test('subErrNoted: a pause and a resume with the same sprint record error give no second submodule-error event', async () => {
  let active = true;
  const { dir, api } = setup({
    longSprints: () => [{ name: 'demo', branch: 'sprint/demo', active }],
    sprintGone: (group, name) => name === 'old',
  });
  // no pipeline: each record fails with the same error, with no git call
  const proj = { name: 'demo', root: dir, group: 'acme', hasPipeline: false, watchSubmodules: ['contracts'] };
  const tick = async (saved) => { const next = { ...saved }, events = []; await api.checkWatchedSubs(proj, saved, next, events, new Map(), [proj], 'now'); return { next, events }; };
  const t1 = await tick({ subErrNoted: { 'contracts@sprint/old': 'x' } });
  assert.deepEqual(t1.events.map((e) => e.sprint), [null, 'demo']);
  assert.deepEqual(t1.next.subErrNoted, { 'contracts@sprint/demo': 'needs .claude/scripts/auto-pipeline.sh' }, 'an ended sprint drops its key');
  active = false;
  const t2 = await tick(t1.next);
  assert.equal('contracts@sprint/demo' in t2.next.subs, false);
  assert.deepEqual(t2.events, []);
  active = true;
  const t3 = await tick(t2.next);
  assert.equal(t3.next.subs['contracts@sprint/demo'].error, 'needs .claude/scripts/auto-pipeline.sh');
  assert.deepEqual(t3.events, [], 'a resume with the same error gives no second event');
});
test('condition cache calls its producer once', () => {
  const { api } = setup(); const cache = new Map(); let calls = 0;
  assert.equal(api.once(cache, 'key', () => ++calls), 1);
  assert.equal(api.once(cache, 'key', () => ++calls), 1); assert.equal(calls, 1);
});
