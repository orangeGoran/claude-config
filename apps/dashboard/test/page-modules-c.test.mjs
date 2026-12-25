// Unit tests for extracted page modules, with made-up data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { esc } from '../page/js/text.js';
import * as diff from '../features/pr/diff.js';
import { initDividers } from '../features/pr/dividers.js';
import { firstInView, jumpToBottom, jumpToTop, pinLabel, pinLastAsk, pinnedAsk } from '../page/js/shell/list-helpers.js';
import * as ring from '../page/js/shell/favicon-ring.js';
import * as router from '../page/js/shell/router.js';
import * as launch from '../features/launch/launch-bar.js';
import * as log from '../features/chat/log.js';
import { noteClamp } from '../page/js/shell/sticky-note.js';
import { groupOffer } from '../features/plans/left-menu.js';
import { pageFromUrl } from '../features/insights/insights-math.js';
import { initKeys, initEscapeKeys } from '../page/js/shell/keys.js';

async function globals(values, fn) {
  const saved = Object.fromEntries(Object.keys(values).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  try {
    for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    return await fn();
  } finally {
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
}
function nodes() {
  const map = new Map();
  const byId = (id) => {
    if (!map.has(id)) map.set(id, { listeners: [], style: {}, innerHTML: '', scrollTop: 0, scrollHeight: 100, clientHeight: 50,
      classList: { contains: () => false, add() {}, remove() {} }, addEventListener(type, fn) { this.listeners.push(type); }, querySelectorAll: () => [] });
    return map.get(id);
  };
  return { byId, map };
}

test('diff parsing counts changes, renames and stable hashes; rendering escapes text', () => {
  const input = 'diff --git a/new.txt b/new.txt\nnew file mode 100644\n@@ -0,0 +1,2 @@\n+<hello>\n+world\ndiff --git a/old.txt b/old.txt\ndeleted file mode 100644\n@@ -1 +0,0 @@\n-old\ndiff --git a/a.txt b/b.txt\nrename to b.txt';
  const files = diff.parseDiff(input);
  assert.deepEqual(files.map((f) => [f.path, f.st, f.add, f.del]), [['new.txt', 'A', 2, 0], ['old.txt', 'D', 0, 1], ['b.txt', 'R', 0, 0]]);
  assert.equal(diff.parseDiff(input)[0].hash, files[0].hash);
  assert.deepEqual(diff.parseDiff(''), []);
  diff.initDiff({ esc, diffSplit: false });
  assert.match(diff.diffHtml(files[0]), /&lt;hello&gt;/);
  assert.doesNotMatch(diff.diffHtml(files[0]), /<hello>/);
  diff.initDiff({ esc, diffSplit: true });
  assert.match(diff.diffHtml(files[0]), /class="dsplit"/);
  assert.match(diff.diffHtml(files[0]), /aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"/, 'no diffRatio: equal halves');
  diff.initDiff({ esc, diffSplit: true, diffRatio: 0.3 });
  assert.match(diff.diffHtml(files[0]), /class="dsplit"[^>]*aria-valuenow="30"/);
  const changed = diff.parseDiff('diff --git a/a b/a\n@@ -2 +2 @@\n-old\n+new')[0];
  assert.deepEqual(diff.fullHunks(changed, 'first\nnew\nlast\n')[0].lines.map((l) => l[3]), ['first', 'old', 'new', 'last']);
});

test('the diff table shows one column at a window of 600 px or less, and the saved side by side pick stays', () => {
  const had = Object.hasOwn(globalThis, 'matchMedia'), old = globalThis.matchMedia;
  const changed = diff.parseDiff('diff --git a/a.txt b/a.txt\n@@ -1 +1 @@\n-old line\n+new line')[0];
  try {
    diff.initDiff({ esc, diffSplit: true });
    globalThis.matchMedia = (q) => ({ matches: q === '(max-width:600px)' });
    const narrow = diff.diffHtml(changed);
    assert.doesNotMatch(narrow, /dtab split/);
    assert.doesNotMatch(narrow, /dsplit/);
    assert.equal((narrow.match(/<col[ >]/g) || []).length, 3);
    globalThis.matchMedia = () => ({ matches: false });
    assert.match(diff.diffHtml(changed), /dtab split/);
  } finally { if (had) globalThis.matchMedia = old; else delete globalThis.matchMedia; }
});

test('dividers clamp ratios, restore width and save changes', async () => {
  const writes = [], listeners = [];
  const store = { getItem: (key) => key === 'dash-diff-ratio' ? 'bad' : '320', setItem: (k, v) => writes.push([k, v]) };
  class Observer { observe() {} }
  const document = { body: {}, querySelectorAll: () => [], addEventListener: (type) => listeners.push(type) };
  await globals({ localStorage: store, document, ResizeObserver: Observer, MutationObserver: Observer }, () => {
    const dividers = initDividers(() => null);
    assert.equal(dividers.diffRatio, 0.5);
    assert.equal(dividers.treeWidth, 320);
    dividers.setDiffRatio(-2, true); assert.equal(dividers.diffRatio, 0.1);
    dividers.setDiffRatio(2, true); assert.equal(dividers.diffRatio, 0.9);
    assert.deepEqual(writes, [['dash-diff-ratio', 0.1], ['dash-diff-ratio', 0.9]]);
    assert.deepEqual(listeners, ['pointerdown', 'dblclick', 'keydown']);
    assert.doesNotThrow(() => dividers.layoutSplit({ querySelector: () => null }));
    // layoutSplit also gives the .dsplit bar its ARIA value: the current ratio in percent
    const bar = { style: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
    const parts = { 'td.ln': { offsetWidth: 46 }, 'col.dlc': { style: {} }, '.dsplit': bar };
    const wrap = { clientWidth: 1092, querySelector: (sel) => parts[sel] || null };
    dividers.setDiffRatio(0.9);
    dividers.layoutSplit(wrap);
    assert.deepEqual(bar.attrs, { 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '90' });
    assert.deepEqual(listeners, ['pointerdown', 'dblclick', 'keydown']);
  });
});

test('dividers: the file list divider follows the width of each file list on screen (one per view)', async () => {
  const resize = [], mutation = [];
  class FakeResizeObserver {
    constructor(cb) { this.cb = cb; this.watched = []; this.dropped = []; resize.push(this); }
    observe(el) { this.watched.push(el); }
    unobserve(el) { this.dropped.push(el); }
  }
  class FakeMutationObserver { constructor(cb) { this.cb = cb; mutation.push(this); } observe() {} }
  let trees = [];
  const document = { body: {}, addEventListener() {},
    querySelectorAll: (sel) => (sel === '[data-v="ptree"]:not([data-obs])' ? trees.filter((t) => !t.dataset.obs) : []) };
  const fakeTree = () => {
    const bar = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
    return { bar, dataset: {}, isConnected: true, offsetWidth: 300,
      parentElement: { querySelector: (sel) => (sel === '.tsplit' ? bar : null) } };
  };
  const store = { getItem: () => null, setItem() {} };
  await globals({ localStorage: store, document, ResizeObserver: FakeResizeObserver, MutationObserver: FakeMutationObserver, innerWidth: 1000 }, () => {
    initDividers(() => null);
    assert.equal(resize.length, 3);
    assert.equal(mutation.length, 3);
    const first = fakeTree();
    trees = [first];
    mutation.forEach((m) => m.cb());
    const treeObs = resize.find((r) => r.watched.includes(first));
    assert.ok(treeObs, 'one ResizeObserver watches the file list');
    treeObs.cb([{ target: first }]);
    assert.equal(first.bar.attrs['aria-valuenow'], '30');
    assert.equal(first.bar.attrs['aria-valuemax'], '100');
    // a second view shows its own file list: both are watched
    const second = fakeTree();
    trees = [first, second];
    mutation.forEach((m) => m.cb());
    assert.deepEqual(treeObs.dropped, [], 'a file list on screen stays watched');
    assert.deepEqual(treeObs.watched, [first, second]);
    // a redraw replaces the first file list: the old one left the page and is dropped
    first.isConnected = false;
    mutation.forEach((m) => m.cb());
    assert.deepEqual(treeObs.dropped, [first], 'a redraw drops the old file list');
    second.isConnected = false;
    trees = [];
    mutation.forEach((m) => m.cb());
    assert.deepEqual(treeObs.dropped, [first, second], 'a file list that left the page is dropped');
  });
});

test('list helpers pick boxes at the view boundary and handle empty lists', () => {
  const boxes = [{ bottom: 10 }, { bottom: 20 }, { bottom: 30 }];
  assert.equal(firstInView(boxes, 20, (b) => b), 2);
  assert.equal(pinnedAsk(boxes, 20), 1);
  assert.equal(firstInView([], 20, (b) => b), -1);
  assert.equal(pinnedAsk(boxes, 0), -1);
});

test('the pin shows a message of the dashboard without its event tag, and calls only the owner\'s message yours', () => {
  const msg = (kind, textContent, cytext) => ({ textContent, classList: { contains: (c) => c === kind },
    querySelector: (sel) => (sel === '.cytext' && cytext != null ? { textContent: cytext } : null) });
  const event = pinLabel(msg('event', 'eventEvents since\n  10:00', 'Events since\n  10:00'));
  assert.equal(event.text, 'Events since 10:00');
  assert.match(event.title, /^Sent by the dashboard/);
  assert.deepEqual(pinLabel(msg('', ' Tell acme:\n hello ', 'Tell acme:\n hello')), { text: 'Tell acme: hello', title: 'Your message: click to scroll to it' });
  for (const none of [msg('', '', null), null]) assert.equal(pinLabel(none).text, 'Your message (image)');
});

test('the pinned chat message updates its label and title as the visible message changes', async () => {
  class Observer { observe() {} }
  const handlers = {}, label = {}, button = { hidden: true, offsetHeight: 20, firstChild: label,
    addEventListener: (type, f) => { handlers[type] = f; } };
  const wrap = { firstChild: button };
  const message = (event, text) => ({ classList: { contains: (c) => c === 'event' && event },
    textContent: event ? 'event' + text : text, querySelector: () => event ? { textContent: text } : null });
  let current = message(true, 'Events since\n10:00');
  const row = { getBoundingClientRect: () => ({ top: -50, bottom: -10 }), querySelector: () => current };
  const list = { before: (el) => assert.equal(el, wrap), querySelectorAll: () => [row],
    getBoundingClientRect: () => ({ top: 0 }), addEventListener: (type, f) => { handlers[type] = f; } };
  await globals({ document: { createElement: () => wrap }, requestAnimationFrame: (f) => f(), MutationObserver: Observer, ResizeObserver: Observer }, () => {
    pinLastAsk(list);
    assert.equal(button.hidden, false);
    assert.equal(label.textContent, 'Events since 10:00');
    assert.equal(button.title, 'Sent by the dashboard: click to scroll to it');
    current = message(false, 'Tell acme: hello');
    handlers.scroll();
    assert.equal(label.textContent, 'Tell acme: hello');
    assert.equal(button.title, 'Your message: click to scroll to it');
  });
});

test('favicon title combines mood, selected chat or PR and unseen alerts', async () => {
  const icon = { href: '/icon' }, listeners = {};
  const document = { title: '', addEventListener() {} };
  await globals({ document, window: { addEventListener: (type, fn) => { listeners[type] = fn; } } }, () => {
    ring.unseen.length = 0;
    ring.initFaviconRing(() => icon);
    ring.setMood({ live: 2 });
    ring.setSelTitle({ kind: 'chat', title: 'Ana Example' });
    assert.equal(document.title, '(2) Ana Example');
    ring.setSelTitle({ pr: { number: 12 }, file: '20261211-123456-demo.md' });
    assert.equal(document.title, '(2) #12 demo');
    ring.unseen.push('First', 'Second'); ring.paintTitle();
    assert.equal(document.title, '🔔 +1 Second — (2) #12 demo');
    listeners.focus(); assert.equal(document.title, '(2) #12 demo');
    ring.setMood({}); ring.setSelTitle(null);
    assert.equal(document.title, 'Shipyard'); assert.equal(icon.href, '/icon');
  });
});

test('router writes and reads the selected file and clears absent selection', async () => {
  const location = { pathname: '/dashboard', search: '' }, calls = [];
  const history = Object.fromEntries(['pushState', 'replaceState'].map((method) => [method, (_s, _t, url) => {
    calls.push(method); const parsed = new URL(url, 'https://example.test'); location.pathname = parsed.pathname; location.search = parsed.search;
  }]));
  const ctx = { pageFromUrl: () => 'dashboard', selected: 'demo-app/plan', prTab: { 'demo-app/plan': 'files' }, prFile: { 'demo-app/plan': 'src/a.js' }, boardOn: false, projScope: '', sessionTabs: [], lastPrDraw: 'old' };
  await globals({ location, history, localStorage: { getItem: () => null } }, () => {
    router.routerState.pageNow = 'dashboard'; router.initRouter(ctx); router.syncUrl();
    assert.deepEqual(calls, ['pushState']);
    ctx.selected = null; ctx.prTab = {}; ctx.prFile = {}; router.readUrl(false);
    assert.equal(ctx.selected, 'demo-app/plan'); assert.equal(ctx.prTab[ctx.selected], 'files'); assert.equal(ctx.prFile[ctx.selected], 'src/a.js');
    location.search = ''; router.readUrl(false); assert.equal(ctx.selected, null); assert.equal(ctx.lastPrDraw, null);
  });
});

/** A small page for the router: the address with its history, the elements and the operations; `o` changes the operations. */
const routerPage = (o = {}) => {
  const location = { pathname: '/dashboard', search: '' }, urls = [], els = {}, classes = new Set(), store = new Map();
  const go = (url) => { const u = new URL(url, 'https://example.test'); location.pathname = u.pathname; location.search = u.search; };
  const history = { pushState: (_s, _t, url) => { urls.push(url); go(url); }, replaceState: (_s, _t, url) => go(url) };
  const byId = (id) => (els[id] ||= { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } });
  const noop = () => {};
  const ctx = { byId, pageFromUrl, hasGroups: true, loads: [], loadInsights() { ctx.loads.push('insights'); }, loadGroups() { ctx.loads.push('groups'); },
    selected: null, prTab: {}, prFile: {}, boardOn: false, projScope: '', sessionTabs: [], lastPrDraw: null, readUrl: (atStart) => router.readUrl(atStart),
    ...Object.fromEntries(['closeLog', 'applyView', 'renderEmptyDetail', 'revealInSide', 'drawScopeBtn', 'renderList', 'renderDetail', 'renderBoard', 'scrollToSelected'].map((k) => [k, noop])), ...o };
  const document = { body: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } } };
  const localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  return { location, urls, els, classes, store, ctx, go, globals: { location, history, document, localStorage } };
};

test('router: Insights → Groups → Ship opens the plan that was open before Insights', async () => {
  const p = routerPage();
  await globals(p.globals, () => {
    router.initRouter(p.ctx); router.routerState.dashSearch = '';
    p.go('/dashboard?sel=demo-app%2Fplan&tab=files'); router.readUrl(true); router.applyPage();
    assert.equal(p.ctx.selected, 'demo-app/plan');
    router.showInsights();
    assert.equal(p.ctx.selected, null);
    router.showGroups();
    assert.deepEqual(p.urls, ['/insights', '/groups']);
    assert.deepEqual([...p.classes], ['groupsview']);
    router.syncUrl();
    assert.equal(p.location.pathname, '/groups', 'the page keeps its own address');
    router.showDashboard();
    assert.equal(p.ctx.selected, 'demo-app/plan'); assert.equal(p.ctx.prTab['demo-app/plan'], 'files');
    assert.deepEqual(p.ctx.loads, ['insights', 'groups']);
    assert.equal(p.classes.size, 0);
  });
});

test('router: /groups and a stored groups open the page, Back leaves it, and no epics feature gives the Dashboard', async () => {
  const p = routerPage();
  await globals(p.globals, () => {
    router.initRouter(p.ctx);
    p.go('/groups?sel=demo-app%2Fplan'); router.readUrl(true); router.applyPage();
    assert.equal(router.routerState.pageNow, 'groups'); assert.equal(p.ctx.selected, null);
    assert.equal(router.routerState.dashSearch, '?sel=demo-app%2Fplan', 'the plan of the link waits for Ship');
    assert.equal(p.store.get('dash-page'), 'groups');
    p.go('/dashboard?sel=demo-app%2Fplan'); router.readUrl(false); router.applyPage();   // Back
    assert.equal(router.routerState.pageNow, 'dashboard'); assert.equal(p.els.groups.hidden, true);
    p.store.set('dash-page', 'groups');
    p.go('/'); router.readUrl(true);
    assert.equal(router.routerState.pageNow, 'groups'); assert.equal(p.location.pathname, '/groups');
    p.ctx.hasGroups = false;
    for (const url of ['/', '/groups']) {
      p.go(url); router.readUrl(true);
      assert.equal(router.routerState.pageNow, 'dashboard', url); assert.equal(p.location.pathname, '/dashboard', url);
    }
  });
});

test('queue label counts plans outside the selected project', () => {
  const { byId } = nodes();
  const plans = [{ key: 'a', project: 'demo-app' }, { key: 'b', project: 'demo-web' }], picked = new Set(['a', 'b']);
  launch.initLaunchBar({ fastLaneSaves: () => null, byId, picked, find: (key) => plans.find((p) => p.key === key), projScope: 'demo-app', state: [] });
  assert.equal(launch.queuedLabel(), '2 queued (1 in other projects)');
  picked.clear(); assert.equal(launch.queuedLabel(), '0 queued');
});

test('the launch bar keeps the fast refresh time live for main.js, and main.js has working fallbacks', () => {
  const { byId } = nodes();
  let refreshed = 0;
  launch.initLaunchBar({ fastLaneSaves: () => null, byId, picked: new Set(), find: () => null, projScope: '', state: [], refresh: () => { refreshed++; } });
  assert.equal(launch.fastUntilNow(), 0);
  const before = Date.now();
  launch.afterLaunch();
  assert.ok(launch.fastUntilNow() >= before + 15000, 'afterLaunch moves the time that main.js reads');
  assert.equal(refreshed, 1);
  // main.js reads the time through the function (a destructured copy keeps 0), and its fallbacks have the shapes the callers use
  const main = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8');
  assert.match(main, /const fast = Date\.now\(\) < fastUntilNow\(\) \|\|/);
  assert.doesNotMatch(main, /\bfastUntil\b/);
  assert.match(main, /fastLaneSaves = \(\) => \(\{ set: async \(\) => true, ready: async \(\) => true \}\)/);
  assert.match(main, /collapsedProjects = new Set\(\)/);
  assert.match(main, /foldedParents = new Set\(\)/);
});

test('the log keeps its back action live for main.js (the Escape key goes back, not closed)', () => {
  const { byId } = nodes();
  log.initLog({ byId, logKey: 'demo-app/plan', selectionIn: () => false });
  const back = () => 'back';
  log.setBack(back);
  assert.equal(log.drawerBackNow(), back, 'setBack changes what main.js reads');
  assert.equal(byId('backBtn').style.display, '');
  log.setBack(null);
  assert.equal(log.drawerBackNow(), null);
  // main.js reads it through the function: a destructured copy of drawerBack keeps null
  const main = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8');
  assert.match(main, /get drawerBack\(\) \{ return drawerBackNow\(\); \}/);
  assert.match(main, /drawerBackNow = \(\) => null/);
});

test('log loads escaped rows, requests updates, and reset starts a fresh load', async () => {
  const { byId } = nodes(), urls = [];
  const response = { first: 0, total: 1, items: [{ i: 0, k: 'raw', text: '<Ana>' }] };
  await globals({ fetch: async (url) => { urls.push(url); return { json: async () => response }; } }, async () => {
    log.initLog({ byId, logKey: 'demo-app/plan', selectionIn: () => false }); log.resetLog();
    const plan = { project: 'demo-app', slug: 'plan' };
    await log.loadLogItems(plan); assert.match(byId('logbody').innerHTML, /&lt;Ana&gt;/);
    await log.loadLogItems(plan); assert.match(urls[1], /&from=0$/);
    log.resetLog(); await log.loadLogItems(plan); assert.doesNotMatch(urls[2], /&from=/);
    response.total = 0; response.items = []; log.resetLog(); await log.loadLogItems(plan);
    assert.equal(byId('logbody').innerHTML, 'No output yet.');
  });
});

test('log: the run usage asks again at most every 30 s, an open asks at once, and a late answer of another pane paints nothing', async () => {
  const { byId } = nodes(), urls = [];
  const answers = { report: 'Report of Ana', 'run-usage': 'Usage of Ana' };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  let hold = null;
  await globals({ fetch: async (url) => {
    urls.push(url);
    const kind = /^\/api\/([a-z-]+)\?/.exec(url)[1];
    if (hold && kind === 'run-usage') await hold;
    return { text: async () => answers[kind] };
  } }, async () => {
    log.initLog({ byId, find: () => ({ project: 'demo-app', slug: 'plan' }), selectionIn: () => false, md: (t) => '<p>' + t + '</p>' });
    log.openLog('demo-app/plan', 'run-usage'); await tick();
    assert.equal(urls.length, 1);
    assert.match(byId('logbody').innerHTML, /class="mdc logmd"><p>Usage of Ana/, 'the run usage is Markdown');
    await log.loadLog();
    assert.equal(urls.length, 1, 'a state tick inside 30 s asks nothing');
    log.openLog('demo-app/plan', 'run-usage'); await tick();
    assert.equal(urls.length, 2, 'an open asks at once');
    let go;
    hold = new Promise((r) => { go = r; });
    log.openLog('demo-app/plan', 'run-usage');
    log.openLog('demo-app/plan', 'report'); await tick();
    assert.match(byId('logbody').innerHTML, /Report of Ana/);
    go(); await tick(); await tick();
    assert.match(byId('logbody').innerHTML, /Report of Ana/, 'the late run usage answer paints nothing');
  });
});

test('log: the open run usage asks again after 30 s, and a "(no …)" answer is plain text', async () => {
  const { byId } = nodes(), urls = [];
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const realNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  try {
    await globals({ fetch: async (url) => { urls.push(url); return { text: async () => '(no run log)' }; } }, async () => {
      log.initLog({ byId, find: () => ({ project: 'demo-app', slug: 'plan' }), selectionIn: () => false, md: (t) => '<p>' + t + '</p>' });
      log.openLog('demo-app/plan', 'run-usage'); await tick();
      assert.equal(urls.length, 1);
      assert.equal(byId('logbody').textContent, '(no run log)');
      assert.doesNotMatch(byId('logbody').innerHTML, /logmd/, 'a "(no …)" answer takes the plain-text branch');
      now += 29_000; await log.loadLog();
      assert.equal(urls.length, 1, 'inside 30 s: no new ask');
      now += 2_000; await log.loadLog();
      assert.equal(urls.length, 2, 'after 30 s: a state tick asks again');
    });
  } finally { Date.now = realNow; }
});

test('log: with the Insights view the run usage asks for JSON and paints it; a "(no …)" answer stays plain text', async () => {
  const { byId } = nodes(), urls = [];
  const tick = () => new Promise((r) => setTimeout(r, 0));
  let answer = JSON.stringify({ stats: { steps: [] }, notes: [] });
  const seen = [];
  const runUsageHtml = (data, open) => { seen.push({ data, open }); return '<div class="ruview">usage of Ana</div>'; };
  await globals({ fetch: async (url) => { urls.push(url); return { text: async () => answer }; } }, async () => {
    log.initLog({ byId, find: () => ({ project: 'demo-app', slug: 'plan' }), selectionIn: () => false, md: (t) => '<p>' + t + '</p>', runUsageHtml });
    log.openLog('demo-app/plan', 'run-usage'); await tick();
    assert.match(urls[0], /&format=json$/);
    assert.equal(byId('logbody').innerHTML, '<div class="ruview">usage of Ana</div>');
    assert.deepEqual(seen[0].data, { stats: { steps: [] }, notes: [] });
    assert.ok(seen[0].open instanceof Set, 'the view gets the open folds');
    answer = '(no run log)';
    log.openLog('demo-app/plan', 'run-usage'); await tick();
    assert.equal(byId('logbody').textContent, '(no run log)');
    log.openLog('demo-app/plan', 'report'); await tick();
    assert.doesNotMatch(urls.at(-1), /format=json/, 'only the run usage asks for JSON');
  });
});

test('sticky note stays inside the viewport including an oversized note', () => {
  assert.deepEqual(noteClamp(-5, 400, 100, 80, 500, 300), { x: 0, y: 220 });
  assert.deepEqual(noteClamp(10, 10, 600, 400, 500, 300), { x: 0, y: 0 });
});

test('group offer requires two ungrouped projects of the same client', () => {
  const projects = [{ client: 'Ana Example' }, { client: 'Ana Example', group: 'team' }, { client: 'Other' }];
  assert.equal(groupOffer('Ana Example', projects), false);
  projects.push({ client: 'Ana Example', group: '' });
  assert.equal(groupOffer('Ana Example', projects), true);
  assert.equal(groupOffer('Ana Example', []), false);
});

test('keys register listeners and install the Shipyard hooks', async () => {
  const { byId } = nodes(), listeners = [];
  const document = { addEventListener: (type) => listeners.push(type), querySelector: () => null, querySelectorAll: () => [], documentElement: { classList: { add() {} } } };
  const window = {};
  await globals({ document, window }, () => {
    initEscapeKeys({ byId });
    initKeys({ byId, chatDraft: {}, chatImgs: {}, chatGroups: () => [], PAGE_BOOT: 'demo', plans: [], pcs: [], tabs: {}, palette: {} });
    assert.deepEqual(listeners, ['keydown', 'keydown']);
    for (const key of ['switchSession', 'nextSession', 'closeSession', 'reopenSession', 'openSearch', 'focusChat', 'toggleBoard', 'openSettings', 'toggleScout', 'toggleChecklist', 'toggleFleet', 'toggleTestLine', 'toggleTelegram', 'toggleNote', 'openQaReports', 'addProject', 'toggleAlerts', 'toggleTheme', 'useNativeMenu', 'newSession', 'appStatus', 'openUrl']) assert.equal(typeof window.dashboard[key], 'function', key);
    assert.deepEqual(window.dashboard.appStatus(), { needs: 0, working: 0, typing: false, boot: 'demo' });
  });
});

test('app entry stays small and uses every named import', () => {
  const source = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8');
  const imports = [...source.matchAll(/^import \{([^}]+)\} from [^\n]+$/gm)];
  const body = source.replace(/^import \{[^}]+\} from [^\n]+\n?/gm, '');
  const unused = imports.flatMap((match) => match[1].split(',').map((name) => name.trim().split(/\s+as\s+/).pop()))
    .filter((name) => !new RegExp('\\b' + name + '\\b').test(body));
  const lines = source.split('\n').length - (source.endsWith('\n') ? 1 : 0);
  assert.deepEqual({ linesWithinLimit: lines <= 800, unused }, { linesWithinLimit: true, unused: [] },
    `main.js has ${lines} lines; unused imports: ${unused.join(', ')}`);
});

// An init call at the top level runs while main.js loads: a const or let it reads as a plain value (not in a getter,
// a setter or an arrow function) must be declared above it, or the page stops with "Cannot access … before
// initialization" and shows no plans.
test('page entry: the init calls read no const or let before its declaration', () => {
  const lines = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8').split('\n');
  const declared = new Map();
  lines.forEach((line, i) => {
    const m = /^(const|let)\s+(.*)$/.exec(line);
    if (!m) return;
    // a const line declares one name; a let line can declare several, split at the top bracket level
    const parts = [''];
    let depth = 0;
    for (const c of m[2]) {
      if ('{([`'.includes(c)) depth++;
      if ('})]'.includes(c)) depth--;
      if (c === ',' && depth === 0 && m[1] === 'let') parts.push(''); else parts[parts.length - 1] += c;
    }
    for (const part of m[1] === 'const' ? parts.slice(0, 1) : parts) {
      const name = part.trim().split(/[\s=;]/)[0];
      if (/^[\w$]+$/.test(name) && !declared.has(name)) declared.set(name, i + 1);
    }
  });
  const early = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^(init[A-Z][\w$]*\(|const [\w$]+Operations = \{)/.test(lines[i])) continue;
    let text = '', j = i, depth = 0;
    do {
      text += lines[j] + '\n';
      for (const c of lines[j]) { if ('{('.includes(c)) depth++; if ('})'.includes(c)) depth--; }
      j++;
    } while (depth > 0 && j < lines.length);
    const now = text
      .replace(/\b(?:get|set)\s+[\w$]+\s*\([^)]*\)\s*\{[^{}]*\}/g, '')   // getters and setters run later
      .replace(/=>\s*\{[^{}]*\}/g, '').replace(/=>[^,}\n]*/g, '')        // so do arrow functions
      .replace(/[\w$]+\s*:/g, '');                                       // a key is not a read
    for (const m of now.matchAll(/[\w$]+/g)) {
      const at = declared.get(m[0]);
      if (at && at > i + 1) early.push(`line ${i + 1} reads ${m[0]}, declared at line ${at}`);
    }
  }
  assert.deepEqual(early, []);
});

test('jump buttons: top shows once the list is scrolled down, bottom shows away from the end, and a click scrolls there', async () => {
  class Observer { observe() {} }
  const make = async (jump, scrollTop) => {
    const on = {}, went = [], b = { hidden: true, addEventListener: (_, f) => { on.click = f; } };
    const wrap = { firstChild: b };
    const L = { scrollTop, scrollHeight: 2000, clientHeight: 500, after: (el) => assert.equal(el, wrap),
      addEventListener: (type, f) => { on[type] = f; }, scrollTo: (o) => went.push(o.top) };
    await globals({ document: { createElement: () => wrap }, requestAnimationFrame: (f) => f(), MutationObserver: Observer, ResizeObserver: Observer }, () => {
      jump(L);
      on.click();
    });
    return { hidden: b.hidden, went, html: wrap.innerHTML };
  };
  const top = await make(jumpToTop, 900);
  assert.equal(top.hidden, false);
  assert.deepEqual(top.went, [0]);
  assert.match(top.html, /Jump to top/);
  assert.equal((await make(jumpToTop, 0)).hidden, true, 'at the top there is nothing to jump to');
  const bottom = await make(jumpToBottom, 900);
  assert.equal(bottom.hidden, false);
  assert.deepEqual(bottom.went, [2000]);
  assert.equal((await make(jumpToBottom, 1500)).hidden, true, 'at the end');
});
