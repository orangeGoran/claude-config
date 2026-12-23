// Unit tests for the extracted dashboard page modules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as alerts from '../page/js/alerts/alerts.js';
import * as guide from '../features/settings/guide.js';
import * as panel from '../features/settings/panel.js';
import { esc as escText } from '../page/js/text.js';

const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const nodes = new Map();
function byId(id) {
  if (!nodes.has(id)) nodes.set(id, {
    innerHTML: '', style: { removeProperty() {}, setProperty() {} },
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, setAttribute() {}, querySelectorAll: () => [],
  });
  return nodes.get(id);
}
// the plan view (page/js/shell/view.js) of the fake page: its root is #detail, its parts come from byId
const view = { root: byId('detail'), $: byId, id: (n) => n + '-v1', prDraw: null, sig: '', mono: {}, files: {} };
panel.initSettings({ byId, view, esc, escA: esc, projPill: () => '', chatTime: (x) => x });

test('alertBody reads current context values and handles a missing PR', () => {
  const old = { document: globalThis.document, window: globalThis.window, navigator: globalThis.navigator };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  globalThis.document = { hasFocus: () => false, addEventListener() {} };
  globalThis.window = { addEventListener() {} };
  let label = 'Ana Example';
  try {
    alerts.initAlerts({ byId, projLook: () => ({ short: label }), tabTitle: (p) => p.title });
    assert.equal(alerts.alertBody({ project: 'example.test', title: 'Plan', pr: { number: 12 } }), 'Ana Example · PR #12 / Plan');
    label = 'New label';
    assert.equal(alerts.alertBody({ project: 'example.test', title: 'Chat' }), 'New label / Chat');
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete globalThis[key];
      else Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
  }
});

test('upgrade run buttons show eligible report and chat and escape project names', () => {
  const html = panel.bootstrapRunButtons('<b>Ana</b>', { bootstrapRun: { hash: '0123456789abcdef', state: 'failed' }, upgradeChat: { slug: 'chat', hash: '0123456789abcdef' } });
  assert.match(html, /data-bsreport="&lt;b&gt;Ana&lt;\/b&gt;"/);
  assert.match(html, /data-upchat="&lt;b&gt;Ana&lt;\/b&gt;\/chat"/);
  assert.equal(panel.bootstrapRunButtons('example.test', {}), '');
  assert.equal(panel.bootstrapRunButtons('example.test', { bootstrapRun: { hash: 'bad', state: 'failed' }, upgradeChat: { archived: true } }), '');
});

test('upgrade strip describes current, failed and absent runs', () => {
  assert.deepEqual(panel.upgradeStripOf({ bootstrapRun: { state: 'running', step: 2 } }), { group: 'live', sub: 'step 2' });
  assert.deepEqual(panel.upgradeStripOf({ bootstrap: 'outdated', bootstrapRun: { state: 'failed' } }), { group: 'bad', sub: 'FAILED: see the report' });
  assert.equal(panel.upgradeStripOf(null), null);
  assert.equal(panel.upgradeStripOf({ bootstrap: 'current', bootstrapRun: { state: 'failed' } }), null);
});

test('upgrade chips escape names and show the default and running states', () => {
  assert.match(panel.bootstrapUpgradeChip('<b>Ana</b>', {}), /data-bsupgrade="&lt;b&gt;Ana&lt;\/b&gt;"/);
  assert.match(panel.bootstrapRunChip('example.test', {}, { state: 'running', step: '<b>' }), /&lt;b&gt;/);
  assert.match(panel.bootstrapRunChip('example.test', {}, null), /bootstrap update/);
});

test('collector chip shows a pending wave and handles no collector', () => {
  assert.equal(panel.bootstrapCollectChip('example.test', {}), '');
  const html = panel.bootstrapCollectChip('example.test', { bootstrapCollect: { wave: { hash: '<b>', projects: 1, updates: 2 } } });
  assert.match(html, /data-bscollect="&lt;b&gt;"/);
  assert.match(html, /1 project/);
  assert.match(html, /updates \(2\)/);
});

test('openSettings: reads GET /api/launch-gate once with no gate check, shows the cap box and no gate text', async () => {
  const realFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(url);
    const body = url === '/api/registry' ? [] : url === '/api/launch-gate' ? { on: true, maxRuns: 4, quotaPct: 85, gapMs: 30000, items: [] } : null;
    return { ok: body != null, json: async () => body };
  };
  panel.initSettings({ byId, view, esc, escA: esc, projPill: () => '', chatTime: (x) => x, setBack() {} });
  byId('logpane').classList.contains = () => false;
  try {
    await panel.openSettings();
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(urls.filter((u) => u.startsWith('/api/launch-gate')), ['/api/launch-gate'], 'one read, without ?check=1');
    const html = byId('logbody').innerHTML;
    assert.match(html, /id="gateMax"[^>]*value="4"/);
    assert.match(html, /id="gateQuota"[^>]*value="85"/);
    // the quota hint is the card's foot, outside the two-column grid of the card body
    assert.match(html, /id="gateQuota"[^>]*><\/div><div class="pcard-foot">New runs wait while/);
    assert.doesNotMatch(html, /A plan starts only when|Now:|gate check|Last check/);
  } finally {
    globalThis.fetch = realFetch;
    delete byId('logpane').classList.contains;
  }
});

test('Settings Save: a changed quota field posts only { quotaPct: 80 } and keeps the saved value from the answer', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const body = url === '/api/registry' ? [] : url === '/api/launch-gate' ? { on: true, maxRuns: 4, quotaPct: 85, gapMs: 30000, items: [] } : null;
    return { ok: body != null, json: async () => body };
  };
  const posts = [];
  const on = {};
  const keep = {};
  for (const id of ['gateQuota', 'saveReg']) {
    keep[id] = byId(id).addEventListener;
    byId(id).addEventListener = (type, fn) => { on[id + ':' + type] = fn; };
  }
  const post = async (url, body) => {
    posts.push({ url, body });
    // the registry save fails with an output, so the pane stays and Save can run again
    return url === '/api/launch-gate' ? { ok: true, maxRuns: 4, quotaPct: 80 } : { ok: false, output: 'not in this test' };
  };
  panel.initSettings({ byId, view, esc, escA: esc, projPill: () => '', chatTime: (x) => x, setBack() {}, post });
  byId('logpane').classList.contains = () => false;
  try {
    await panel.openSettings();
    await new Promise((r) => setTimeout(r, 20));
    byId('gateQuota').value = '80';
    on['gateQuota:input']();
    await on['saveReg:click']();
    assert.deepEqual(posts.filter((p) => p.url === '/api/launch-gate'), [{ url: '/api/launch-gate', body: { quotaPct: 80 } }],
      'only the changed key: maxRuns stays out');
    await on['saveReg:click']();
    assert.equal(posts.filter((p) => p.url === '/api/launch-gate').length, 1, 'the answer is the saved value: a second Save posts no gate change');
  } finally {
    globalThis.fetch = realFetch;
    delete byId('logpane').classList.contains;
    for (const id of Object.keys(keep)) byId(id).addEventListener = keep[id];
    delete byId('gateQuota').value;
  }
});

test('project chat detail escapes the title and distinguishes archived chats', () => {
  // the real esc() keeps quotes, so an esc() in the title attribute fails the hover text check
  panel.initSettings({ byId, view, esc: escText, escA: esc, projPill: () => '', chatTime: (x) => x, filesBtn: () => '', bindPrTabs() {}, drawHdTabs() {}, loadLocal: async () => false, prLocal: {} });
  const oldDocument = globalThis.document;
  globalThis.document = { body: { classList: { remove() {} } } };
  try {
    panel.renderProjectChatDetail({ project: 'example.test', title: '<b>"Ana"</b>', createdAt: 'today', type: 'plan' });
    const open = byId('detail').innerHTML;
    assert.ok(open.includes('title="&lt;b&gt;&quot;Ana&quot;&lt;/b&gt;"'), 'the hover text is escaped');
    assert.ok(open.includes('>&lt;b&gt;"Ana"&lt;/b&gt;</h2>'), 'the heading is escaped');
    assert.doesNotMatch(open, /<b>/);
    assert.match(open, /data-arch="1"[^>]*>.*Archive chat<\/button>/);
    panel.renderProjectChatDetail({ project: 'example.test', archived: true });
    const archived = byId('detail').innerHTML;
    assert.match(archived, /data-arch="0"[^>]*>.*Unarchive<\/button>/);
    assert.doesNotMatch(archived, /Archive chat/);
  } finally { globalThis.document = oldDocument; }
});

test('guide uses current context state and paints the selected demo scene', () => {
  const old = { document: globalThis.document, addEventListener: globalThis.addEventListener, setInterval: globalThis.setInterval };
  globalThis.document = { body: { classList: { remove() {} } } };
  globalThis.addEventListener = () => {};
  globalThis.setInterval = () => 0;
  let state = [];
  const ctx = { byId, view, get state() { return state; }, projScope: '', boardOn: false, syncUrl() {}, ckGroups: () => [], routerState: {}, syncChat() {}, drawHdTabs() {}, drawSessionTabs() {}, groupOffer: () => false };
  try {
    guide.initGuide(ctx);
    guide.renderEmptyDetail(false);
    assert.match(byId('detail').innerHTML, /Get started/);
    state = [{ name: 'example.test', client: 'Ana Example' }];
    guide.renderEmptyDetail(false);
    assert.match(byId('detail').innerHTML, /Select a plan/);
    guide.guideState.demoScene = 2;
    guide.paintDemo();
    assert.match(byId('demohost').innerHTML, /3 of 3/);
    assert.match(byId('demohost').innerHTML, /ready for review/);
  } finally {
    guide.guideState.demoScene = 0;
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  }
});

test('newStaleUpgrades gives each stale upgrade PR once per templates hash', () => {
  const run = { state: 'pr', hash: 'a'.repeat(16), pr: { number: 440, url: 'https://example.test/pr/440' }, prState: 'OPEN' };
  const stale = { name: 'acme-api', bootstrap: 'outdated', bootstrapHash: 'b'.repeat(16), bootstrapRun: run,
    upgradeChat: { hash: 'a'.repeat(16), slug: 'bootstrap-upgrade-' + 'a'.repeat(16) } };
  const fresh = { name: 'acme-web', bootstrap: 'outdated', bootstrapHash: 'a'.repeat(16), bootstrapRun: run };
  const got = alerts.newStaleUpgrades([stale, fresh, null], [], panel.upgradeStripOf);
  assert.deepEqual(got, [{ name: 'acme-api', number: 440, seen: 'acme-api|' + 'b'.repeat(16), chat: 'acme-api/bootstrap-upgrade-' + 'a'.repeat(16) }]);
  // a key that rang already gives nothing; a new templates hash rings again
  assert.deepEqual(alerts.newStaleUpgrades([stale], [got[0].seen], panel.upgradeStripOf), []);
  const again = alerts.newStaleUpgrades([{ ...stale, bootstrapHash: 'c'.repeat(16), upgradeChat: { ...stale.upgradeChat, archived: true } }], [got[0].seen], panel.upgradeStripOf);
  assert.deepEqual(again, [{ name: 'acme-api', number: 440, seen: 'acme-api|' + 'c'.repeat(16), chat: '' }]);
});

test('opensOpen opens only the cards that ask the owner to act', () => {
  assert.equal(alerts.opensOpen('warn'), true, 'needs you, permission ask, stale upgrade');
  assert.equal(alerts.opensOpen('bad'), true, 'failed or blocked run');
  assert.equal(alerts.opensOpen('ok'), false, 'finished run or an answer starts hidden');
  assert.equal(alerts.opensOpen(undefined), false);
});

test('pillParts offers Hide all while a card is open, and Clear all always', () => {
  const card = (id, open) => ({ id, open });
  const allOpen = alerts.pillParts([card('a', true), card('b', true)], false);
  assert.equal(allOpen.hidden, false);
  assert.match(allOpen.html, /class="clr solo" data-hide[^>]*>Hide all<\/span> <span class="clr" data-clear/);
  const mixed = alerts.pillParts([card('a', true), card('b', false), card('c', false)], false);
  assert.match(mixed.html, /<\/svg>2 .*data-hide.*data-clear/);
  assert.match(mixed.title, /^2 hidden alerts\. /);
  const allHidden = alerts.pillParts([card('a', false), card('b', false)], false);
  assert.doesNotMatch(allHidden.html, /data-hide/, 'nothing open: no Hide all');
  assert.match(allHidden.html, /data-clear/);
  assert.match(alerts.pillParts([card('a', false)], true).html, /^Hide 1 /, 'the open tray keeps its Hide N');
  assert.equal(alerts.pillParts([card('a', true)], false).hidden, true, 'one open card: no pill');
});

test('pillParts counts the after-merge cards as hidden cards, and Clear all does not offer to clear them', () => {
  const only = alerts.pillParts([], false, 6);
  assert.equal(only.hidden, false, 'after-merge cards alone show the pill');
  assert.match(only.html, /<\/svg>6$/);
  assert.match(only.title, /^6 merged PRs with steps left\. /);
  const both = alerts.pillParts([{ id: 'a', open: false }], false, 1);
  assert.match(both.html, /<\/svg>2 .*The after-merge steps stay\./);
  assert.match(both.title, /^1 hidden alert, 1 merged PR with steps left\. /);
  assert.equal(alerts.pillParts([], true, 6).html, 'Hide 6');
  assert.equal(alerts.pillParts([], false, 0).hidden, true);
});

test('capOpen keeps only the newest open cards open and drops no card', () => {
  const cards = [['a', true], ['b', false], ['c', true], ['d', true], ['e', true]].map(([id, open]) => ({ id, open }));
  assert.deepEqual(alerts.capOpen(cards).map((c) => c.id + (c.open ? '+' : '-')), ['a-', 'b-', 'c+', 'd+', 'e+']);
  assert.equal(cards[0].open, true, 'the input stays unchanged');
});
