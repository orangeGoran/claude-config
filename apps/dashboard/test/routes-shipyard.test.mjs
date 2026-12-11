import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { shipyardRoutes, SHIPYARD_NEEDS } from '../routes/shipyard.mjs';
import { contextProblems, routeProblems } from '../core/router.mjs';

const dirs = [];
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
const fakeCtx = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'shipyard-test-')); dirs.push(dir);
  const calls = [], opened = [];
  return { dir, calls, opened, canNotify: () => true, WATCH_MS: 1, CENTRAL: dir, DASH_REPO: dir, ENV: {},
    pidGone: () => false, psCommand: () => 'app-build', redact: (s) => s.replaceAll('secret', '[redacted]'),
    json: (_res, code, body) => calls.push({ code, body }), planPost: (handler) => handler,
    openFolderInVsCode: (folder) => { opened.push(folder); return folder; },
    openInVsCode: (proj, slug) => { opened.push([proj, slug]); return proj.root; } };
};
const row = (mod, path) => mod.routes.find((r) => r.path === path);

test('context keys and route rows match the module', () => {
  const ctx = fakeCtx(), src = readFileSync(new URL('../routes/shipyard.mjs', import.meta.url), 'utf8');
  const destructured = src.match(/const \{ ([^}]+) \} = ctx;/)[1].split(', ');
  const reads = [...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set([...destructured, ...reads])].sort(), [...SHIPYARD_NEEDS].sort());
  assert.deepEqual(contextProblems(ctx, SHIPYARD_NEEDS, 'shipyard'), []);
  const mod = shipyardRoutes(ctx);
  assert.deepEqual(mod.routes.map((r) => `${r.method} ${r.path}`), ['GET /api/app', 'POST /api/app/build', 'POST /api/vscode-dash', 'POST /api/vscode-project', 'POST /api/vscode']);
  assert.deepEqual(routeProblems(mod.routes), []);
  assert.deepEqual(mod.RINGS, { asks: true, runs: true });
});

test('app state handles missing files and reports a completed redacted build', async () => {
  const ctx = fakeCtx(), mod = shipyardRoutes(ctx), get = row(mod, '/api/app');
  await get.handler({ res: 'R' });
  assert.equal(ctx.calls[0].body.boot, mod.BOOT);
  assert.equal(ctx.calls[0].body.build, null);
  writeFileSync(path.join(ctx.dir, 'app-build.json'), JSON.stringify({ startedAt: '2026-01-01', hash: 'abc' }));
  writeFileSync(path.join(ctx.dir, 'app-build.log'), 'Ana Example secret');
  writeFileSync(path.join(ctx.dir, 'app-build.exit'), '0');
  await get.handler({ res: 'R' });
  assert.equal(ctx.calls[1].body.build.state, 'done');
  assert.equal(ctx.calls[1].body.build.output, 'Ana Example [redacted]');
});

test('build route refuses a live lock without starting any build', async () => {
  const ctx = fakeCtx(), mod = shipyardRoutes(ctx);
  writeFileSync(path.join(ctx.dir, 'app-build.lock'), String(process.pid));
  await row(mod, '/api/app/build').handler({ res: 'R' });
  assert.equal(ctx.calls[0].body.ok, false);
});

test('VS Code routes call only fake open functions and reject a missing project', async () => {
  const ctx = fakeCtx(), mod = shipyardRoutes(ctx), proj = { name: 'ana', root: ctx.dir };
  await row(mod, '/api/vscode-dash').handler({ res: 'R' });
  await row(mod, '/api/vscode-project').handler({ res: 'R', proj: null });
  await row(mod, '/api/vscode-project').handler({ res: 'R', proj });
  await row(mod, '/api/vscode').handler({ res: 'R', proj, b: { slug: 'example' } });
  assert.deepEqual(ctx.opened, [ctx.dir, [proj, undefined], [proj, 'example']]);
  assert.equal(ctx.calls[1].code, 400);
});
