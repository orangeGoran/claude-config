import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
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
  assert.deepEqual(mod.routes.map((r) => `${r.method} ${r.path}`), ['GET /api/app', 'POST /api/app/build', 'POST /api/vscode-dash', 'POST /api/vscode-project', 'POST /api/vscode', 'GET /open']);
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

/** Gives a fake response that keeps the status, the headers and the body. */
const fakeRes = () => ({ code: null, headers: null, body: '', writeHead(code, headers) { this.code = code; this.headers = headers; }, end(b = '') { this.body += b; } });
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
/** Makes a fake Shipyard.app in the context folder; links=true gives its Info.plist the shipyard:// link type. */
const fakeApp = (ctx, links) => {
  const app = path.join(ctx.dir, 'Shipyard.app');
  mkdirSync(path.join(app, 'Contents'), { recursive: true });
  writeFileSync(path.join(app, 'Contents', 'Info.plist'), links ? '<array>\n<string>shipyard</string>\n</array>' : '<dict></dict>');
  ctx.ENV.DASH_APP_PATH = app;
};
const openGet = async (ctx, ua, search) => {
  const res = fakeRes();
  await row(shipyardRoutes(ctx), '/open').handler({ req: { headers: { 'user-agent': ua } }, res, url: new URL('http://x/open' + search) });
  return res;
};

test('GET /open on a Mac with a Shipyard that takes links sends the shipyard:// link and keeps a browser link', async () => {
  const ctx = fakeCtx(); fakeApp(ctx, true);
  const res = await openGet(ctx, MAC, '?checklist=shop%20a%3C');
  assert.equal(res.code, 200);
  assert.match(res.headers['Content-Type'], /^text\/html/);
  assert.ok(res.body.includes('location.href = "shipyard://open/?checklist=shop%20a%3C";'), res.body);
  assert.ok(res.body.includes('<a href="/?checklist=shop%20a%3C">Open it here instead</a>'), res.body);
  const sel = await openGet(ctx, MAC, '?sel=shop-api%2F0413-export');
  assert.ok(sel.body.includes('"shipyard://open/?sel=shop-api%2F0413-export"'));
});

test('GET /open goes to the dashboard page (302) for a phone, a missing app and an old app without the link type', async () => {
  const phone = fakeCtx(); fakeApp(phone, true);
  const missing = fakeCtx(); missing.ENV.DASH_APP_PATH = path.join(missing.dir, 'none.app');
  const old = fakeCtx(); fakeApp(old, false);
  for (const [ctx, ua] of [[phone, PHONE], [missing, MAC], [old, MAC], [phone, undefined]]) {
    const res = await openGet(ctx, ua, '?checklist=shop');
    assert.equal(res.code, 302);
    assert.equal(res.headers.Location, '/?checklist=shop');
    assert.equal(res.body, '');
  }
});
