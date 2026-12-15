import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registryRoutes, REGISTRY_NEEDS } from '../routes/registry.mjs';
import { contextProblems, routeProblems } from '../core/router.mjs';

const dirs = [];
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
const fakeCtx = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'registry-test-')); dirs.push(dir);
  const calls = [];
  return { dir, calls, REG_FILE: path.join(dir, 'registry.json'), CENTRAL: dir, ENV: { PATH: dir },
    loadJson: (f, fallback) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } },
    expand: (p) => p, safeName: (n) => typeof n === 'string' && /^[a-z0-9-]+$/.test(n),
    json: (_res, code, body) => calls.push({ code, body }) };
};
const row = (mod, method, path) => mod.routes.find((r) => r.method === method && r.path === path);

test('context keys and route rows match the module', () => {
  const ctx = fakeCtx(), src = readFileSync(new URL('../routes/registry.mjs', import.meta.url), 'utf8');
  const destructured = src.match(/const \{ ([^}]+) \} = ctx;/)[1].split(', ');
  const reads = [...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set([...destructured, ...reads])].sort(), [...REGISTRY_NEEDS].sort());
  assert.deepEqual(contextProblems(ctx, REGISTRY_NEEDS, 'registry'), []);
  const routes = registryRoutes(ctx).routes;
  assert.deepEqual(routes.map((r) => `${r.method} ${r.path}`), ['GET /api/registry', '* /api/discover', 'POST /api/registry', 'POST /api/launchers', 'POST /api/mute']);
  assert.deepEqual(routeProblems(routes), []);
});

test('registry helpers read, save, resolve and clean made-up projects', () => {
  const ctx = fakeCtx(), mod = registryRoutes(ctx);
  assert.deepEqual(mod.loadRegistry(), []);
  const entry = { name: 'ana', client: 'Ana Example', root: ctx.dir, group: 'TEAM' };
  assert.equal(mod.cleanEntry(entry).entry.group, 'team');
  assert.ok(mod.cleanEntry({}).warning);
  mod.saveRegistry([entry]);
  assert.deepEqual(mod.loadRegistry(), [entry]);
  assert.equal(mod.projByName('ana').plansDir, path.join(ctx.dir, '.plans'));
  assert.equal(mod.allProjects().length, 1);
  assert.deepEqual(mod.pipelineModes({ hasPipeline: false }), []);
});

test('the testWorkers key survives only as true through cleanEntry() and resolveProject()', () => {
  const ctx = fakeCtx(), mod = registryRoutes(ctx);
  const on = mod.cleanEntry({ name: 'ana', root: ctx.dir, testWorkers: true }).entry;
  assert.equal(on.testWorkers, true);
  assert.equal(mod.resolveProject(on).testWorkers, true);
  for (const value of ['yes', undefined]) {
    const e = { name: 'ana', root: ctx.dir, ...(value === undefined ? {} : { testWorkers: value }) };
    assert.equal(Object.hasOwn(mod.cleanEntry(e).entry, 'testWorkers'), false);
    assert.equal(mod.resolveProject(e).testWorkers, false);
  }
});

test('registry routes save settings, preserve mute and validate empty mute', async () => {
  const ctx = fakeCtx(), mod = registryRoutes(ctx), entry = { name: 'ana', root: ctx.dir, mute: true };
  mod.saveRegistry([entry]);
  await row(mod, 'POST', '/api/registry').handler({ res: 'R', b: { projects: [entry, entry] } });
  assert.equal(mod.mutedNow('ana'), true);
  assert.match(ctx.calls[0].body.warnings[0], /Duplicate/);
  await row(mod, 'POST', '/api/mute').handler({ res: 'R', b: { projects: [], mute: false } });
  assert.equal(ctx.calls[1].code, 400);
  await row(mod, 'POST', '/api/mute').handler({ res: 'R', b: { projects: ['ana'], mute: false } });
  assert.equal(mod.mutedNow('ana'), false);
  await row(mod, 'GET', '/api/registry').handler({ res: 'R' });
  assert.equal(ctx.calls[3].body[0]._hasPipeline, false);
});

test('discover and launcher routes use project files and filter empty commands', async () => {
  const ctx = fakeCtx(), mod = registryRoutes(ctx), proj = { name: 'ana', root: ctx.dir, hasPipeline: false };
  mod.saveRegistry([proj]);
  const skill = path.join(ctx.dir, '.claude/skills/demo'); mkdirSync(skill, { recursive: true });
  writeFileSync(path.join(skill, 'SKILL.md'), 'description: A sample skill\n');
  await row(mod, '*', '/api/discover').handler({ res: 'R', getProj: () => proj });
  assert.deepEqual(ctx.calls[0].body.skills, [{ name: 'demo', desc: 'A sample skill' }]);
  await row(mod, 'POST', '/api/launchers').handler({ res: 'R', proj, b: { launchers: [{ label: 'Run', cmd: 'demo' }, { cmd: ' ' }] } });
  assert.deepEqual(mod.loadRegistry()[0].launchers, [{ label: 'Run', cmd: 'demo' }]);
});
