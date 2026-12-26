import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FEATURES, featureRoutes, featureNeeds } from '../features/index.mjs';
import { pageCss } from '../page/styles.mjs';
import { featurePageExports, featurePageProblems, featurePageRoutes, featurePagesModule, OLD_PAGE_PATH } from '../routes/page.mjs';
import { findRoute } from '../core/router.mjs';

test('feature builders run once and all context needs are checked', () => {
  const ctx = { present: 1 }, calls = [];
  const list = ['one', 'two'].map((name) => ({ name, needs: ['present', name], routes: (value) => {
    calls.push([name, value]); return { routes: [name] };
  } }));
  list.push({ name: 'no-routes' });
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

test('fast-lane old page URLs re-export the feature module', () => {
  const routes = featurePageRoutes(FEATURES, (res, body) => { res.body = body; });
  for (const prefix of ['/js/', '/page/js/']) {
    const route = findRoute(routes, 'GET', prefix + 'fast-lane.js');
    assert.ok(route);
    const res = {}; route.handler({ res });
    assert.equal(res.body, "export * from '/features/fast-lane/page.js';\n");
  }
});

test('tabs old page URLs re-export the feature module', () => {
  const routes = featurePageRoutes(FEATURES, (res, body) => { res.body = body; });
  for (const prefix of ['/js/', '/page/js/']) {
    const route = findRoute(routes, 'GET', prefix + 'shell/session-tabs.js');
    assert.ok(route);
    const res = {}; route.handler({ res });
    assert.equal(res.body, "export * from '/features/tabs/session-tabs.js';\n");
  }
});

test('sprint old page URLs re-export the feature modules', () => {
  const routes = featurePageRoutes(FEATURES, (res, body) => { res.body = body; });
  for (const prefix of ['/js/', '/page/js/']) {
    for (const file of ['sprints.js', 'sprint-share.js']) {
      const route = findRoute(routes, 'GET', prefix + 'checklist/' + file);
      assert.ok(route);
      const res = {}; route.handler({ res });
      assert.equal(res.body, `export * from '/features/sprints/${file}';\n`);
    }
  }
});

test('the old page path form accepts nested module paths and refuses others', () => {
  for (const ok of ['drawers/fleet.js', 'fleet.js', 'a/b/c-1.js']) assert.ok(OLD_PAGE_PATH.test(ok), ok);
  for (const bad of ['drawers/fleet_legacy.js', '../fleet.js', '/drawers/fleet.js', 'drawers/fleet.mjs', 'Drawers/fleet.js']) assert.ok(!OLD_PAGE_PATH.test(bad), bad);
});

test('feature entries and folders match and listed files exist', () => {
  const dir = new URL('../features/', import.meta.url);
  const folders = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  assert.equal(new Set(FEATURES.map((entry) => entry.name)).size, FEATURES.length);
  assert.deepEqual(FEATURES.map((entry) => entry.name).sort(), folders.sort());
  for (const { name, css = [], page = [], oldPage = {} } of FEATURES) {
    assert.ok(statSync(new URL(`${name}/`, dir)).isDirectory());
    for (const file of [...css, ...page]) assert.ok(readFileSync(new URL(`${name}/${file}`, dir)) instanceof Buffer);
    for (const [file, old] of Object.entries(oldPage)) {
      assert.ok(page.includes(file));
      assert.ok(OLD_PAGE_PATH.test(old), `${name}: old page path ${old} has a form the page route serves`);
      assert.throws(() => statSync(new URL(`../page/js/${old}`, import.meta.url)), `${name}: old page path ${old} is not a file of page/js/`);
      assert.ok(readFileSync(new URL(`${name}/${file}`, dir)) instanceof Buffer);
    }
  }
});


test('feature assets are included and served', () => {
  for (const { name, css = [], page = [] } of FEATURES) {
    const dir = new URL(`../features/${name}/`, import.meta.url);
    for (const file of css) assert.ok(pageCss().includes(readFileSync(new URL(file, dir), 'utf8')));
    for (const file of page) {
      const route = findRoute(featurePageRoutes(FEATURES, (res, body) => { res.body = body; }), 'GET', `/features/${name}/${file}`);
      assert.ok(route);
      const res = {}; route.handler({ res });
      assert.equal(res.body, readFileSync(new URL(file, dir), 'utf8'));
    }
  }
});

function featureImports(source, file, folder) {
  const paths = /\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]|(?:^|[;}])\s*import\s*['"]([^'"]+)['"]/gm;
  return [...source.matchAll(paths)].map((match) => match[1] || match[2] || match[3])
    .filter((name) => name.startsWith('.') && path.resolve(path.dirname(file), name).startsWith(folder));
}

test('feature import scan finds multiline, dynamic, export and side-effect imports', () => {
  const folder = path.resolve('/example/features/sample') + path.sep;
  const file = '/example/page/view.js';
  for (const source of ["import {\n thing\n} from '../features/sample/drawer.js';", "import('../features/sample/drawer.js')", "export { thing } from '../features/sample/drawer.js';", "import '../features/sample/drawer.js';", "const x = 1; import '../features/sample/drawer.js';"])
    assert.deepEqual(featureImports(source, file, folder), ['../features/sample/drawer.js']);
  assert.deepEqual(featureImports("// features/sample/drawer.js\nconst text = 'features/fleet/drawer.js';", file, folder), []);
});

test('each feature file that a listed page file imports is listed too, or the browser gets a 404', () => {
  const dir = new URL('../features/', import.meta.url).pathname;
  const missing = [];
  for (const { name, page = [] } of FEATURES) {
    const folder = path.join(dir, name) + path.sep;
    for (const file of page) {
      const full = path.join(folder, file);
      for (const spec of featureImports(readFileSync(full, 'utf8'), full, folder)) {
        const target = path.relative(folder, path.resolve(path.dirname(full), spec));
        if (!page.includes(target)) missing.push(`${name}/${file} imports ${target}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

const KNOWN_USES = {
  // The keyboard and palette use live settings and guide bindings.
  // Page modules and tests still use chat helpers.
  'page/js/shell/keys.js': ['settings', 'chat'],
  // Palette actions use the settings and guide.
  // Palette commands and labels use the tab module at load time.
  'features/palette/palette.js': ['settings', 'tabs', 'chat'],
  // The settings form shows the card of the slot shares below the run limit.
  'features/settings/panel.js': ['launch'],
  // The shared page module tests cover settings and guide.
  'test/page-modules-b.test.mjs': ['settings'],
  // The legacy CLI forwards to Insights.
  'insights.mjs': ['insights'],
  // Shared page test helpers load the Insights math.
  'test/dashboard-page-helpers.mjs': ['insights'],
  // Question helpers serve GitHub and watcher lists.
  // GitHub checks sprint ticket overlaps.
  // PR board checks sprint overlaps.
  'features/pr/routes.mjs': ['sprints', 'checklist'],
  'routes/gh-lists.mjs': ['checklist'],
  'features/conductor/routes-conductor.test.mjs': ['checklist'],
  // The checklist module tests import jump and sprint cards.
  // Shared page tests cover PR helpers.
  'test/chat-pr-checklist-modules.test.mjs': ['contracts-jump', 'sprints', 'checklist', 'chat', 'pr'],
  // The two-chat test drives the chat modules and the selected lines of the PR view together.
  'test/chat-object.test.mjs': ['chat', 'pr'],
  'test/view-object.test.mjs': ['pr', 'settings'],
  'test/panes.test.mjs': ['plans', 'tabs'],
  // The dashboard and CLI use conductor constants and pure helpers.
  // The dashboard starts QA and reads sprint helpers.
  'server.mjs': ['sprints', 'qa', 'watcher', 'conductor', 'checklist'],
  // dash epics prints the text of the epics.
  'bin/dash.mjs': ['conductor', 'epics'],
  // The epics read the PO marker, the owner questions of a run report and the end mark of a sprint issue.
  'features/epics/epics.mjs': ['checklist', 'conductor', 'sprints'],
  // The merge list of all groups follows the conductor's saved merge order.
  'features/epics/routes.mjs': ['conductor'],
  // The route test writes a merge order file.
  'features/epics/routes-all-groups.test.mjs': ['conductor'],
  // The title test imports the function that makes the title of a PO question.
  'features/epics/epics.test.mjs': ['conductor'],
  // The server test uses the conductor's test server and fake claude, and the grant file of a commit click.
  'features/global-chat/global-chat-server.test.mjs': ['conductor', 'chat'],
  // The card test draws an answer with the row function of the chat log.
  'features/global-chat/link-card.test.mjs': ['chat'],
  // Server routes and feature builders use conductor helpers.
  // Plan reports read the lane.
  'features/plans/project-plans.mjs': ['fast-lane', 'conductor'],
  'features/checklist/routes.mjs': ['conductor'],
  'routes/page.mjs': ['conductor'],
  'features/chat/chat-session.mjs': ['conductor'],
  // A lead request records the origin of the tickets the lead creates.
  'features/chat/chat-actions.mjs': ['conductor'],
  'features/watcher/watcher-notify.mjs': ['conductor'],
  'features/sprints/routes.mjs': ['conductor'],
  // Finish and merge reads the PR text and the checks with the rules of the merge setting of a sprint.
  'features/merge-handover/routes.mjs': ['pr', 'sprints'],
  // Its server test shares the watcher harness.
  'features/merge-handover/watcher-handover.test.mjs': ['watcher'],
  // The checklist shows the hand-over controls in its Merge section.
  'features/checklist/view.js': ['merge-handover'],
  'features/checklist/panel.js': ['merge-handover'],
  // The merge step of a sprint reads the PR boxes, the merge order and the owner questions, and the lane of a run.
  'features/sprints/auto-merge-sync.mjs': ['pr', 'conductor', 'fast-lane'],
  // Its rule tests use the real box reader and the real question readers.
  'features/sprints/auto-merge.test.mjs': ['pr', 'conductor'],
  // Sprint server tests share the conductor harness.
  'features/sprints/conductor-sprints-a.test.mjs': ['conductor'],
  'features/sprints/conductor-sprints-b.test.mjs': ['conductor'],
  // Feature hook tests share the watcher test harness.
  'features/contracts-jump/watcher-contracts-jump.test.mjs': ['watcher'],
  'features/fleet/watcher-fleet.test.mjs': ['watcher'],
  'features/sprints/watcher-sprints.test.mjs': ['watcher'],
  'features/sprints/watcher-merge-back.test.mjs': ['watcher'],
  'features/sprints/watcher-po-review.test.mjs': ['watcher'],
  'features/sprints/watcher-auto-merge.test.mjs': ['watcher'],
  'test/watcher-chat.test.mjs': ['watcher'],
  'features/conductor/watcher-dash-push.test.mjs': ['watcher'],
  'features/test-line/watcher-branch-suite.test.mjs': ['watcher'],
  // The ask-po server test shares the watcher harness and reads the PO marker.
  'features/conductor/watcher-ask-po.test.mjs': ['watcher', 'checklist'],
  // The dash resume server test shares the watcher harness.
  'features/conductor/watcher-run-resume.test.mjs': ['watcher'],
  // dash ask-po writes the PO marker and checks the PO login with the question helpers.
  'features/conductor/ask-po.mjs': ['checklist'],
  // The watcher route test imports its builder.
  'test/routes-watcher.test.mjs': ['watcher'],
  // The conductor parses sprint tickets.
  'features/conductor/routes.mjs': ['sprints'],
  // A lead request reads the Sprint line of the plans it names.
  'features/conductor/lead-origin.mjs': ['sprints'],
  // GitHub route tests parse sprint references.
  // PR board tests use sprint references.
  'features/pr/routes-github.test.mjs': ['sprints'],
  // The page and server share image URL cases.
  'test/markdown.test.mjs': ['pr'],
  // The watcher checks upstream contracts.
  'features/watcher/watcher-conditions.mjs': ['contracts-jump'],
  // Project chats stamp plan names.
  'features/chat/project-chat.mjs': ['contracts-jump'],
  // The registry parses contract subpaths.
  'routes/registry.mjs': ['contracts-jump'],
  // The merge-back reads the submodule branch and the repo key of the contracts.
  'features/sprints/merge-back.mjs': ['contracts-jump'],
  // Watcher tests create and inspect jump plans.
  // Project plan rows read the lane from run reports.
  'features/watcher/watcher-helpers.mjs': ['contracts-jump'],
  'page/js/ship/board.js': ['chat'],
  // Shared page tests cover plan menu helpers; the router test uses the real pageFromUrl().
  'test/page-modules-c.test.mjs': ['chat', 'pr', 'launch', 'plans', 'insights'],
  // The launch queue reads the lane when a plan starts.
  'features/launch/routes.mjs': ['fast-lane'],
  // Pause all reads the process list as the Stop action does.
  'features/pause-all/routes.mjs': ['stop-run'],
  // The Pause all tests use the real launch line and the real Stop action.
  'features/pause-all/pause-all.test.mjs': ['launch', 'stop-run'],
  // Dashboard tests import the plan tree.
  'test/dashboard-plans.test.mjs': ['plans'],
  // Project run tests build plan state.
  'test/routes-project-runs.test.mjs': ['plans'],
  // Shared action test covers jump and archive.
  'features/plans/routes-plan-actions.test.mjs': ['contracts-jump'],
  // Project run rows read the plan lane and sprint tickets.
  'routes/project-runs.mjs': ['fast-lane', 'sprints'],
  // Project state checks whether the launcher supports the fast lane.
  'routes/project-state.mjs': ['fast-lane'],
  // The watcher test checks the lane chip.
  'test/watch.test.mjs': ['fast-lane'],
};

test('feature imports outside their folders are listed', () => {
  const dashboard = path.resolve('apps/dashboard');
  const allowed = new Set(['features/index.mjs', 'test/dashboard-helpers.mjs'].map((f) => path.join(dashboard, f)));
  const seen = new Set();
  const scan = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== 'node_modules') scan(file); continue; }
      if (!/\.(?:mjs|js)$/.test(file) || allowed.has(file)) continue;
      const source = readFileSync(file, 'utf8');
      for (const { name } of FEATURES) {
        const folder = path.join(dashboard, 'features', name) + path.sep;
        if (file.startsWith(folder) || !featureImports(source, file, folder).length) continue;
        const importer = path.relative(dashboard, file).split(path.sep).join('/');
        assert.ok(KNOWN_USES[importer]?.includes(name), `${importer} imports ${name}`);
        seen.add(`${importer}:${name}`);
      }
    }
  };
  scan(dashboard);
  scan(path.resolve('test'));
  for (const [importer, names] of Object.entries(KNOWN_USES)) {
    for (const name of names) assert.ok(seen.has(`${importer}:${name}`), `stale known use: ${importer} imports ${name}`);
  }
});

test('core files do not import features or commands', () => {
  const dashboard = path.resolve('apps/dashboard');
  const core = path.join(dashboard, 'core');
  const forbidden = ['features', 'bin'].map((name) => path.join(dashboard, name) + path.sep);
  const scan = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) scan(file);
      else if (/\.(?:mjs|js)$/.test(file)) {
        for (const folder of forbidden) assert.deepEqual(featureImports(readFileSync(file, 'utf8'), file, folder), [], file);
      }
    }
  };
  scan(core);
});


test('feature page export scan finds declarations and named exports', () => {
  const source = `export function one() {}
export async function two() {}
export function* three() {}
export const four = 1;
export let five = 1;
export var six = 1;
export class Seven {}
export { eight, nine as ten };`;
  assert.deepEqual(featurePageExports(source), ['one', 'two', 'three', 'four', 'five', 'six', 'Seven', 'eight', 'ten']);
});

test('feature page problems list duplicate exports across files', () => {
  const features = [{ name: 'example', page: ['one.js', 'two.js'] }];
  const files = { 'one.js': 'export const same = 1;', 'two.js': 'export { other as same };' };
  const read = (name, file) => { assert.equal(name, 'example'); return files[file]; };
  assert.deepEqual(featurePageProblems(features, read), ['example: duplicate export same in one.js and two.js']);
  files['two.js'] = 'export const different = 1;';
  assert.deepEqual(featurePageProblems(features, read), []);
  assert.deepEqual(featurePageProblems(FEATURES, (name, file) => readFileSync(new URL(`../features/${name}/${file}`, import.meta.url), 'utf8')), []);
});

test('generated feature pages contain only listed imports and no throws', () => {
  const source = featurePagesModule(FEATURES);
  const imports = [...source.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(imports, FEATURES.flatMap(({ name, page = [] }) => page.map((file) => `../../features/${name}/${file}`)));
  assert.ok(!featurePagesModule(FEATURES.filter((f) => f.name !== 'scout')).includes('../../features/scout/'));
  assert.ok(!source.includes('throw'));
});

test('main imports the generated feature module and no feature files', () => {
  const source = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8');
  assert.match(source, /import \{ FEATURE_PAGES \} from '\.\/features\.js'/);
  assert.doesNotMatch(source, /(?:from\s*|import\s*\()(['"])[^'"]*features\//);
});

test('main defaults to the dashboard when insights is absent', () => {
  const source = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8');
  const binding = source.split('\n').find((line) => line.includes('pageFromUrl =') && line.includes('FEATURE_PAGES.insights'));
  assert.ok(binding);
  const pageFromUrl = new Function('FEATURE_PAGES', 'emptyFeature', `${binding}\nreturn pageFromUrl;`)({}, () => '');
  assert.equal(pageFromUrl(), 'dashboard');
});


test('feature page export scan finds every variable across nested values and lines', () => {
  const source = `export const first = call(1, 2), same = [1, 2];
export let third =\n  { text: 'a,b', list: [1, 2] },
  fourth = "a,b";
export var fifth = 1,
  sixth = (a, b) => ({ a, b });`;
  assert.deepEqual(featurePageExports(source), ['first', 'same', 'third', 'fourth', 'fifth', 'sixth']);
});

test('feature page problems detect duplicates in later variable bindings', () => {
  const features = [{ name: 'example', page: ['one.js', 'two.js'] }];
  const files = { 'one.js': 'export const first = 1, same = 2;', 'two.js': 'export const same = 3;' };
  assert.deepEqual(featurePageProblems(features, (_, file) => files[file]), ['example: duplicate export same in one.js and two.js']);
});

test('feature page bindings have defaults and missing features hide their buttons', () => {
  const source = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8');
  const lines = source.split('\n').filter((line) => /^const \{.*\} = FEATURE_PAGES/.test(line));
  assert.ok(lines.length > 0);
  for (const line of lines) {
    assert.match(line, /\|\| \{\};\s*$/, line);
    const bindings = line.slice(line.indexOf('{') + 1, line.lastIndexOf('} = FEATURE_PAGES'));
    // Remove nested default expressions before splitting the bindings.
    let depth = 0, quote = '', escaped = false, part = '';
    for (const ch of bindings + ',') {
      if (quote) { if (escaped) escaped = false; else if (ch === '\\') escaped = true; else if (ch === quote) quote = ''; }
      else if (ch === '"' || ch === "'" || ch === '`') quote = ch;
      else if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) depth--;
      else if (ch === ',' && !depth) { assert.match(part.trim(), /^[A-Za-z_$][\w$]*\s*=/, line); part = ''; }
      else if (!depth) part += ch;
    }
  }
  for (const feature of ['scout', 'fleet']) {
    assert.ok(source.includes(`if (!FEATURE_PAGES.${feature}) document.getElementById('${feature}Btn').hidden = true;`));
  }
});

test('each feature page binding of main.js is an export of that feature', () => {
  // a binding with no export falls back to its default, and the page loses that part with no error
  const source = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8');
  const lines = source.split('\n').filter((line) => /^const \{.*\} = FEATURE_PAGES\.[\w-]+ \|\| \{\};/.test(line));
  assert.ok(lines.length > 0);
  const missing = [];
  for (const line of lines) {
    const name = line.match(/FEATURE_PAGES\.([\w-]+)/)[1];
    const feature = FEATURES.find((f) => f.name === name);
    assert.ok(feature, name);
    const exported = new Set((feature.page || []).flatMap((file) => featurePageExports(readFileSync(new URL(`../features/${name}/${file}`, import.meta.url), 'utf8'))));
    let depth = 0, quote = '', escaped = false, part = '';
    for (const ch of line.slice(line.indexOf('{') + 1, line.lastIndexOf('} = FEATURE_PAGES')) + ',') {
      if (quote) { if (escaped) escaped = false; else if (ch === '\\') escaped = true; else if (ch === quote) quote = ''; }
      else if (ch === '"' || ch === "'" || ch === '`') quote = ch;
      else if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) depth--;
      else if (ch === ',' && !depth) { const key = part.split('=')[0].trim(); if (!exported.has(key)) missing.push(name + '.' + key); part = ''; }
      else if (!depth) part += ch;
    }
  }
  assert.deepEqual(missing, []);
});

test('the gap between the panels keeps the width of panel-frame.css after the feature CSS', () => {
  const css = pageCss();
  const last = (prop) => [...css.matchAll(/(?:^|\})\s*\.csplit\s*\{([^}]*)\}/g)].map((m) => m[1].match(new RegExp('(?:^|;|\\s)' + prop + '\\s*:\\s*([^;]+)'))?.[1].trim()).filter(Boolean).at(-1);
  assert.equal(last('width'), '6px');
  assert.equal(last('margin'), '0');
});
