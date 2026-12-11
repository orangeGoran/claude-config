import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FEATURES, featureRoutes, featureNeeds } from '../features/index.mjs';
import { pageCss } from '../page/styles.mjs';
import { featurePageRoutes } from '../routes/page.mjs';
import { findRoute } from '../router.mjs';

test('feature builders run once and all context needs are checked', () => {
  const ctx = { present: 1 }, calls = [];
  const list = ['one', 'two'].map((name) => ({ name, needs: ['present', name], routes: (value) => {
    calls.push([name, value]); return { routes: [name] };
  } }));
  assert.deepEqual(featureNeeds(list, ctx), ['one needs one', 'two needs two']);
  assert.deepEqual(featureRoutes(list, ctx), { one: { routes: ['one'] }, two: { routes: ['two'] } });
  assert.deepEqual(calls, [['one', ctx], ['two', ctx]]);
  assert.deepEqual(featureNeeds(list, { present: 1, one: 2, two: 3 }), []);
});

test('feature CSS follows core CSS in feature and file order', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'feature-css-'));
  try {
    for (const name of ['one', 'two']) mkdirSync(path.join(dir, name));
    for (const [name, file, text] of [['one', 'a.css', 'first'], ['one', 'b.css', 'second'], ['two', 'c.css', 'third']])
      writeFileSync(path.join(dir, name, file), text);
    const list = [{ name: 'one', css: ['a.css', 'b.css'] }, { name: 'two', css: ['c.css'] }];
    assert.equal(pageCss(list, pathToFileURL(dir + path.sep)), pageCss([]) + 'firstsecondthird');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('feature page routes serve only listed files with valid names', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'feature-page-'));
  try {
    mkdirSync(path.join(dir, 'example'));
    writeFileSync(path.join(dir, 'example', 'view.js'), 'example module');
    const list = [{ name: 'example', page: ['view.js'] }, { name: '../bad', page: ['view.js'] }];
    const routes = featurePageRoutes(list, (res, body) => { res.status = 200; res.body = body; }, dir);
    const route = findRoute(routes, 'GET', '/features/example/view.js');
    assert.ok(route);
    const res = {}; route.handler({ res });
    assert.deepEqual(res, { status: 200, body: 'example module' });
    assert.equal(findRoute(routes, 'GET', '/features/example/other.js'), null);
    assert.equal(findRoute(routes, 'GET', '/features/../bad/view.js'), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('feature entries and folders match and listed files exist', () => {
  const dir = new URL('../features/', import.meta.url);
  const folders = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  assert.equal(new Set(FEATURES.map((entry) => entry.name)).size, FEATURES.length);
  assert.deepEqual(FEATURES.map((entry) => entry.name).sort(), folders.sort());
  for (const { name, css, page } of FEATURES) {
    assert.ok(statSync(new URL(`${name}/`, dir)).isDirectory());
    for (const file of [...css, ...page]) assert.ok(readFileSync(new URL(`${name}/${file}`, dir)) instanceof Buffer);
  }
});


test('fleet assets are included and served', () => {
  const dir = new URL('../features/fleet/', import.meta.url);
  assert.ok(pageCss().includes(readFileSync(new URL('fleet.css', dir), 'utf8')));
  const route = findRoute(featurePageRoutes(FEATURES, (res, body) => { res.body = body; }), 'GET', '/features/fleet/drawer.js');
  assert.ok(route);
  const res = {}; route.handler({ res });
  assert.equal(res.body, readFileSync(new URL('drawer.js', dir), 'utf8'));
});

test('only the feature entry, page entry and test header import fleet', () => {
  const dashboard = path.resolve('apps/dashboard');
  const fleet = path.join(dashboard, 'features/fleet') + path.sep;
  const allowed = new Set(['features/index.mjs', 'page/js/main.js', 'test/dashboard-helpers.mjs'].map((f) => path.join(dashboard, f)));
  const scan = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (!file.startsWith(fleet) && file + path.sep !== fleet) scan(file); continue; }
      if (!/\.(?:mjs|js)$/.test(file) || allowed.has(file)) continue;
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (!/^\s*(?:import|export)\b/.test(line)) continue;
        for (const match of line.matchAll(/['"]([^'"]+)['"]/g)) {
          if (match[1].startsWith('.')) assert.ok(!path.resolve(path.dirname(file), match[1]).startsWith(fleet), `${file}: ${line}`);
        }
      }
    }
  };
  scan(dashboard);
  scan(path.resolve('test'));
});
