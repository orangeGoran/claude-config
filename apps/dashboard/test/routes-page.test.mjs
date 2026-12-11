// Unit tests of the page route and its generated assets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGE_NEEDS, pageRoutes, readPageModules, pageModuleRoutes, featurePageRoutes } from '../routes/page.mjs';
import { contextProblems } from '../core/router.mjs';
import { FEATURES } from '../features/index.mjs';

const SRC = readFileSync(new URL('../routes/page.mjs', import.meta.url), 'utf8');
const JS_DIR = fileURLToPath(new URL('../page/js/', import.meta.url));
const fakeCtx = () => ({ chat: { CHAT_MODES: ['example', 'review'] },
  shipyard: { BOOT: 'boot-test-1', RINGS: { example: 42 } }, QA_PORT: 4999 });
const fakeRes = () => ({ writeHead(status, headers) { this.status = status; this.headers = headers; },
  end(body) { this.body = body; } });

test('PAGE_NEEDS matches the context destructured by the module', () => {
  const keys = SRC.match(/const \{([^}]+)\} = ctx;/)[1].split(',').map((s) => s.trim());
  assert.deepEqual([...PAGE_NEEDS].sort(), keys.sort());
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, PAGE_NEEDS, 'page'), []);
  const { chat, ...rest } = ctx;
  assert.deepEqual(contextProblems(rest, PAGE_NEEDS, 'page'), ['page needs chat']);
});

test('page assets contain the context values and all plain modules', () => {
  const ctx = fakeCtx(), { PAGE, APP_JS, PAGE_MODULES } = pageRoutes(ctx);
  assert.ok(PAGE.includes('4999'));
  assert.ok(PAGE.includes('data:image/svg+xml,'));
  assert.ok(!PAGE.includes('{{QA_PORT}}') && !PAGE.includes('{{ICON}}'));
  for (const value of [ctx.chat.CHAT_MODES, ctx.shipyard.BOOT, ctx.shipyard.RINGS])
    assert.ok(APP_JS.includes(JSON.stringify(value)));
  assert.ok(!APP_JS.includes('/*@BOOT*/'));
  const filesBelow = (dir, prefix = '') => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory() && /^[a-z0-9-]+$/.test(entry.name)) return filesBelow(path.join(dir, entry.name), prefix + entry.name + '/');
    return entry.isFile() && /^[a-z0-9-]+\.js$/.test(entry.name) && prefix + entry.name !== 'main.js' ? [prefix + entry.name] : [];
  });
  const files = filesBelow(JS_DIR);
  assert.deepEqual([...PAGE_MODULES.keys()].sort(), files.sort());
  for (const name of files)
    assert.equal(PAGE_MODULES.get(name), readFileSync(path.join(JS_DIR, name), 'utf8'), name);
});

test('sendJs and pageRoute send their content with the correct types', async () => {
  const page = pageRoutes(fakeCtx()), js = fakeRes(), html = fakeRes();
  page.sendJs(js, 'example script');
  await page.pageRoute({ res: html });
  assert.equal(js.status, 200);
  assert.match(js.headers['Content-Type'], /^text\/javascript\b/);
  assert.equal(js.body, 'example script');
  assert.equal(html.status, 200);
  assert.match(html.headers['Content-Type'], /^text\/html\b/);
  assert.equal(html.body, page.PAGE);
});

test('old fleet URL re-exports the feature module', () => {
  const route = pageRoutes(fakeCtx(), FEATURES).routes.find((item) => item.method === 'GET' && item.path === '/js/drawers/fleet.js');
  assert.ok(route);
  const res = fakeRes();
  route.handler({ res });
  assert.equal(res.status, 200);
  assert.equal(res.headers['Content-Type'], 'text/javascript; charset=utf-8');
  assert.equal(res.headers['Cache-Control'], 'no-cache');
  assert.equal(res.body, "export * from '/features/fleet/drawer.js';\n");
});


test('deep page modules and listed feature files have safe exact routes', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'page-routes-'));
  try {
    mkdirSync(path.join(dir, 'one', 'two'), { recursive: true });
    writeFileSync(path.join(dir, 'one', 'two', 'deep.js'), 'export const deep = 1;');
    const modules = readPageModules(dir);
    assert.equal(modules.get('one/two/deep.js'), 'export const deep = 1;');
    const deepRoute = pageModuleRoutes(modules, (res, text) => res.end(text)).find((route) => route.path === '/page/js/one/two/deep.js');
    assert.ok(deepRoute);
    const deepRes = fakeRes();
    deepRoute.handler({ res: deepRes });
    assert.equal(deepRes.body, 'export const deep = 1;');
    mkdirSync(path.join(dir, 'example'));
    writeFileSync(path.join(dir, 'example', 'view.js'), 'export const view = 1;');
    const routes = featurePageRoutes([{ name: 'example', page: ['view.js', '../x.js'] }, { name: '../bad', page: ['view.js'] }], (res, text) => res.end(text), dir);
    assert.deepEqual(routes.map((route) => route.path), ['/features/example/view.js']);
    const res = fakeRes();
    routes[0].handler({ res });
    assert.equal(res.body, 'export const view = 1;');
    assert.equal(routes.find((route) => route.path === '/features/example/../x.js'), undefined);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});


test('generated feature module route serves the listed imports', () => {
  const route = pageRoutes(fakeCtx(), FEATURES).routes.find((item) => item.method === 'GET' && item.path === '/page/js/features.js');
  assert.ok(route);
  const res = fakeRes(); route.handler({ res });
  assert.equal(res.status, 200);
  assert.equal(res.headers['Content-Type'], 'text/javascript; charset=utf-8');
  assert.equal(res.headers['Cache-Control'], 'no-cache');
  assert.deepEqual([...res.body.matchAll(/from '([^']+)'/g)].map((m) => m[1]), FEATURES.flatMap(({ name, page = [] }) => page.map((file) => `../../features/${name}/${file}`)));
});
