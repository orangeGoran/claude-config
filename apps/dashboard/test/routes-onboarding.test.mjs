import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { onboardingRoutes, ONBOARDING_NEEDS } from '../routes/onboarding.mjs';
import { contextProblems, routeProblems } from '../core/router.mjs';

const dirs = [];
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
const fakeCtx = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'onboarding-test-'));
  dirs.push(dir);
  const calls = [], projects = [];
  return { dir, calls, projects, HOME: dir, DASH_REPO: path.join(dir, 'dashboard'), COLLECT_REPO: dir,
    ENV: { PATH: dir }, REG_FILE: path.join(dir, 'registry.json'), loadJson: () => ({}),
    resolveProject: (e) => ({ plansDir: path.join(e.root, 'plans') }), loadRegistry: () => projects,
    saveRegistry: (items) => projects.splice(0, projects.length, ...items), expand: (p) => p,
    cleanEntry: (e) => e.name ? { entry: e } : { warning: 'bad name' }, prLists: {},
    chatNow: () => { throw Error('unexpected chat'); }, extWorktree: () => null, worktreeOf: () => '',
    json: (_res, code, body) => calls.push({ code, body }) };
};
const row = (module, path) => module.routes.find((r) => r.path === path);

test('context keys and route rows match the module', () => {
  const ctx = fakeCtx(), src = readFileSync(new URL('../routes/onboarding.mjs', import.meta.url), 'utf8');
  const destructured = src.match(/const \{ ([^}]+) \} = ctx;/)[1].split(', ');
  const reads = [...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set([...destructured, ...reads])].sort(), [...ONBOARDING_NEEDS].sort());
  assert.deepEqual(contextProblems(ctx, ONBOARDING_NEEDS, 'onboarding'), []);
  const routes = onboardingRoutes(ctx).routes;
  assert.deepEqual(routes.map((r) => `${r.method} ${r.path}`), ['* /api/onboarding', '* /api/scan', 'POST /api/add-project']);
  assert.deepEqual(routeProblems(routes), []);
});

test('health and scan find only a temporary project and handle missing files', async () => {
  const ctx = fakeCtx(), mod = onboardingRoutes(ctx), project = path.join(ctx.dir, 'ana-example');
  mkdirSync(path.join(project, '.git'), { recursive: true });
  assert.equal(mod.projectHealth(project, null).checks.find((c) => c.id === 'git').ok, true);
  assert.deepEqual(mod.bootstrapStatus(project), { state: 'missing' });
  assert.equal(mod.bootstrapRunOf(project), null);
  await row(mod, '/api/scan').handler({ res: 'R', url: new URL('http://test/api/scan?dir=' + encodeURIComponent(ctx.dir)) });
  assert.equal(ctx.calls[0].body.candidates[0].name, 'ana-example');
  await row(mod, '/api/scan').handler({ res: 'R', url: new URL('http://test/api/scan?dir=' + encodeURIComponent(path.join(ctx.dir, 'missing'))) });
  assert.equal(ctx.calls[1].code, 400);
});

test('add-project stores a project and rejects a duplicate or missing folder', async () => {
  const ctx = fakeCtx(), mod = onboardingRoutes(ctx), add = row(mod, '/api/add-project');
  const b = { name: 'ana', client: 'Ana Example', root: ctx.dir };
  await add.handler({ res: 'R', b });
  assert.equal(ctx.calls[0].body.ok, true);
  assert.equal(ctx.projects[0].client, 'Ana Example');
  await add.handler({ res: 'R', b });
  await add.handler({ res: 'R', b: { ...b, root: path.join(ctx.dir, 'missing') } });
  assert.equal(ctx.calls[1].body.output, 'Already on the dashboard.');
  assert.equal(ctx.calls[2].body.output, 'That folder does not exist.');
});

test('onboarding route returns the temporary registry and system checks', async () => {
  const ctx = fakeCtx(), mod = onboardingRoutes(ctx);
  await row(mod, '/api/onboarding').handler({ res: 'R' });
  assert.equal(ctx.calls[0].code, 200);
  assert.deepEqual(ctx.calls[0].body.projects, []);
  assert.deepEqual(ctx.calls[0].body.system.map((c) => c.id), ['node', 'claude', 'git', 'gh', 'jq']);
});
