import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems, routeProblems } from '../core/router.mjs';

const dirs = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'route-unit-')); dirs.push(dir); return dir; };
const loadJson = (f, fallback) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } };
import { dashPushRoutes, DASH_PUSH_NEEDS } from '../routes/dash-push.mjs';
const dashpushRoutes = dashPushRoutes;
const fakeCtx = () => {
  const dir = temp();
  const ctx = Object.fromEntries(DASH_PUSH_NEEDS.map((k) => [k, () => { throw new Error('unexpected ' + k); }]));
  return Object.assign(ctx, { dir, chats: new Map(), prLists: {}, conductorNow: () => ({ ownsConductors: () => true, hasRoundLog: () => true }), safeName: (s) => /^[a-z0-9-]+$/.test(s), pipelineBase: () => 'main', tilde: (p) => p });
};

const SRC = readFileSync(new URL('../routes/dash-push.mjs', import.meta.url), 'utf8');
test('DASH_PUSH_NEEDS covers every context read and reports a missing key', () => {
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, DASH_PUSH_NEEDS, 'dash-push'), []);
  for (const key of DASH_PUSH_NEEDS) {
    const copy = { ...ctx }; delete copy[key];
    assert.deepEqual(contextProblems(copy, DASH_PUSH_NEEDS, 'dash-push'), ['dash-push needs ' + key]);
  }
  const destructured = SRC.match(/const \{([^}]+)\} = ctx;/)[1].split(',').map((s) => s.trim());
  const direct = [...SRC.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set([...destructured, ...direct])].filter((k) => !DASH_PUSH_NEEDS.includes(k)), []);
});
test('route rows have the expected methods and paths', () => {
  const { routes } = dashpushRoutes(fakeCtx());
  assert.deepEqual(routes.map((r) => r.method + ' ' + r.path), ['POST /api/conductor/push', 'POST /api/conductor/merge-parent']);
  assert.deepEqual(routeProblems(routes), []);
});

test('root git lock tracks pushes and pulls independently', () => {
  const d = dashPushRoutes(fakeCtx());
  assert.deepEqual(d.busyOf('root'), { push: false, pulls: 0 });
  d.busySet('root', { push: false, pulls: 2 });
  assert.deepEqual(d.busyOf('root'), { push: false, pulls: 2 });
  d.busySet('root', { push: false, pulls: 0 });
  assert.deepEqual(d.busyOf('root'), { push: false, pulls: 0 });
});
test('push selects only the plan and its own non-ignored validation files', async () => {
  const ctx = fakeCtx(), root = ctx.dir, plansDir = path.join(root, '.plans'), doneDir = path.join(plansDir, 'done'), validDir = path.join(plansDir, '.validations');
  for (const dir of [plansDir, doneDir, validDir]) mkdirSync(dir, { recursive: true });
  for (const [dir, name] of [[plansDir, 'demo.md'], [doneDir, 'demo-long.md'], [validDir, 'demo-round.md'], [validDir, 'demo-long-round.md'], [validDir, 'demo-ignored.md']]) writeFileSync(path.join(dir, name), 'text');
  const seen = [];
  ctx.projByName = () => ({ name: 'demo', group: 'sample', hasPipeline: true, root, plansDir, doneDir, validDir });
  ctx.gitIn = async (_root, args) => { seen.push(args); if (args[0] === 'check-ignore') return { ok: args.at(-1).endsWith('ignored.md') }; if (args[0] === 'rev-parse') return { ok: true, out: args[1] === '--abbrev-ref' ? 'main' : 'sha' }; if (args[0] === 'hash-object') return { ok: true, out: 'blob' }; if (args[0] === 'diff') return { ok: true, out: '' }; if (args[0] === 'ls-files') return { ok: true, out: '' }; return { ok: true, out: '' }; };
  ctx.gitRaw = async () => ({ ok: true, out: '> **Master plan.**\n' });
  const result = await dashPushRoutes(ctx).conductorPush({ project: 'demo', slugs: ['demo'] });
  assert.equal(result.body.ok, true);
  const hashed = seen.filter((a) => a[0] === 'hash-object').map((a) => a.at(-1));
  assert.deepEqual(hashed, ['.plans/demo.md', '.plans/.validations/demo-round.md']);
});
