// Unit tests of apps/dashboard/features/fast-lane/routes.mjs, the route module of the fast-lane switch (POST /api/fast-lane).
// A fake server context over a temporary folder: the real CTX lives in server.mjs, which listens when it is imported.
//
//   node --test apps/dashboard/features/fast-lane/routes-fast-lane.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fastLaneRoutes, FAST_LANE_NEEDS } from './routes.mjs';
import { contextProblems, routeProblems } from '../../core/router.mjs';

const SRC = readFileSync(new URL('./routes.mjs', import.meta.url), 'utf8');

/** A fake context over a new temporary project folder with a plan-meta.json. `done()` removes the folder. */
const fakeCtx = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'routes-fast-lane-'));
  const plansDir = path.join(dir, '.plans');
  mkdirSync(plansDir, { recursive: true });
  const metaFile = path.join(plansDir, 'plan-meta.json');
  const calls = { json: [], saves: 0 };
  const ctx = {
    dir, plansDir, metaFile, calls, done: () => rmSync(dir, { recursive: true, force: true }),
    json: (res, code, obj) => { calls.json.push({ code, obj }); return obj; },
    planPost: (fn) => fn,
    loadMeta: () => { try { return JSON.parse(readFileSync(metaFile, 'utf8')); } catch { return {}; } },
    saveMeta: (proj, m) => { calls.saves++; writeFileSync(metaFile, JSON.stringify(m, null, 2) + '\n'); },
  };
  ctx.proj = { name: 'demo-api', hasPipeline: true, plansDir };
  ctx.plan = (slug, ...head) => writeFileSync(path.join(plansDir, slug + '.md'), ['# Plan: ' + slug, '', ...head, '', '## Goal', ''].join('\n'));
  ctx.meta = () => (existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : null);
  return ctx;
};
const post = async (ctx, b, proj = ctx.proj) => {
  await fastLaneRoutes(ctx).routes[0].handler({ res: {}, b, proj });
  return ctx.calls.json.at(-1);
};

test('FAST_LANE_NEEDS: every ctx.<name> of the module and no other; a missing key is named; one good route row', () => {
  const used = new Set([...SRC.matchAll(/ctx\.([A-Za-z_]\w*)/g)].map((m) => m[1]));
  assert.deepEqual([...used].sort(), [...FAST_LANE_NEEDS].sort());
  const ctx = fakeCtx();
  try {
    assert.deepEqual(contextProblems(ctx, FAST_LANE_NEEDS, 'fast-lane'), []);
    const { saveMeta, ...less } = ctx;
    assert.deepEqual(contextProblems(less, FAST_LANE_NEEDS, 'fast-lane'), ['fast-lane needs saveMeta']);
    const { routes } = fastLaneRoutes(ctx);
    assert.deepEqual(routeProblems(routes), []);
    assert.deepEqual(routes.map((r) => r.method + ' ' + r.path), ['POST /api/fast-lane']);
  } finally { ctx.done(); }
});

test('features/fast-lane/routes.mjs imports only Node built-ins and repo files (AGENTS.md: no npm dependencies)', () => {
  const from = [...SRC.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(from.length > 0);
  assert.deepEqual(from.filter((s) => !s.startsWith('node:') && !s.startsWith('./') && !s.startsWith('../')), []);
});

test('a fast plan: full stores lane "full" and keeps hold and tags; fast removes the key; an entry with only lane is removed', async () => {
  const ctx = fakeCtx();
  try {
    ctx.plan('stress-patterns', '- **Lane**: fast');
    assert.deepEqual(await post(ctx, { slug: 'stress-patterns', lane: 'full' }), { code: 200, obj: { ok: true, lane: 'full' } });
    assert.deepEqual(ctx.meta(), { 'stress-patterns': { lane: 'full' } });
    assert.deepEqual(await post(ctx, { slug: 'stress-patterns', lane: 'fast' }), { code: 200, obj: { ok: true, lane: 'fast' } });
    assert.deepEqual(ctx.meta(), {});
    writeFileSync(ctx.metaFile, JSON.stringify({ 'stress-patterns': { hold: '2026-12-10T10:00:00.000Z', tags: ['x'] } }));
    await post(ctx, { slug: 'stress-patterns', lane: 'full' });
    assert.deepEqual(ctx.meta(), { 'stress-patterns': { hold: '2026-12-10T10:00:00.000Z', tags: ['x'], lane: 'full' } });
    await post(ctx, { slug: 'stress-patterns', lane: 'fast' });
    assert.deepEqual(ctx.meta(), { 'stress-patterns': { hold: '2026-12-10T10:00:00.000Z', tags: ['x'] } });
    // fast again with no lane key: nothing to write
    const saves = ctx.calls.saves;
    assert.equal((await post(ctx, { slug: 'stress-patterns', lane: 'fast' })).code, 200);
    assert.equal(ctx.calls.saves, saves);
  } finally { ctx.done(); }
});

test('a full plan: fast gives 409 and writes nothing; full gives 200 and writes nothing; no lane line: fast gives 409 "none"', async () => {
  const ctx = fakeCtx();
  try {
    ctx.plan('auth-fix', '- **Lane**: full (R6 risky path: src/auth/jwt.ts)');
    assert.deepEqual(await post(ctx, { slug: 'auth-fix', lane: 'fast' }),
      { code: 409, obj: { ok: false, output: "The plan's lane line is not fast: full (R6 risky path: src/auth/jwt.ts)." } });
    assert.equal(existsSync(ctx.metaFile), false);
    assert.deepEqual(await post(ctx, { slug: 'auth-fix', lane: 'full' }), { code: 200, obj: { ok: true, lane: 'full' } });
    assert.equal(existsSync(ctx.metaFile), false);
    assert.equal(ctx.calls.saves, 0);
    ctx.plan('no-lane');
    assert.deepEqual(await post(ctx, { slug: 'no-lane', lane: 'fast' }),
      { code: 409, obj: { ok: false, output: "The plan's lane line is not fast: none." } });
  } finally { ctx.done(); }
});

test('bad lane value, a project with no pipeline and a slug with no plan file', async () => {
  const ctx = fakeCtx();
  try {
    ctx.plan('stress-patterns', '- **Lane**: fast');
    assert.deepEqual(await post(ctx, { slug: 'stress-patterns', lane: 'quick' }), { code: 400, obj: { error: 'bad request' } });
    assert.deepEqual(await post(ctx, { slug: 'stress-patterns', lane: 'full' }, { ...ctx.proj, hasPipeline: false }),
      { code: 400, obj: { error: 'not a pipeline project' } });
    assert.deepEqual(await post(ctx, { slug: 'missing', lane: 'full' }), { code: 404, obj: { error: 'no plan' } });
    assert.equal(existsSync(ctx.metaFile), false);
    assert.ok(statSync(ctx.plansDir).isDirectory());
  } finally { ctx.done(); }
});
