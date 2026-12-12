// Unit tests for the extracted dashboard page modules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as alerts from '../page/js/alerts/alerts.js';
import * as guide from '../features/settings/guide.js';
import * as panel from '../features/settings/panel.js';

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
panel.initSettings({ byId, esc, escA: esc, projPill: () => '', chatTime: (x) => x });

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

test('gateHintText: no answer, queue off, a fresh check, a check that runs now with and without a last check', () => {
  const now = 1_800_000_000_000;
  const gate = { open: false, reason: '6 runs at the same time (cap 6)', running: 6, load: 1, cores: 8, memFree: 60 };
  assert.equal(panel.gateHintText(null, now), 'The launch gate cannot be read now.');
  assert.equal(panel.gateHintText({ on: false }, now), 'The launch queue is off (the watcher is off): plans start at once.');
  assert.equal(panel.gateHintText({ on: true, minFreePct: 20, gate, gateAt: now, checking: false }, now),
    'A plan starts only when fewer runs run, the CPU load is below 8 and more than 20 % memory is free. Now: 6 runs at the same time (cap 6).');
  assert.equal(panel.gateHintText({ on: true, minFreePct: 20, gate: { ...gate, reason: null }, gateAt: now, checking: false }, now),
    'A plan starts only when fewer runs run, the CPU load is below 8 and more than 20 % memory is free. Now: room for a run.');
  assert.equal(panel.gateHintText({ on: true, minFreePct: 20, gate: null, gateAt: null, checking: true }, now),
    'The gate check runs now (the computer is busy).');
  assert.equal(panel.gateHintText({ on: true, minFreePct: 20, gate, gateAt: now - 12000, checking: true }, now),
    'The gate check runs now (the computer is busy). Last check 12 s ago: 6 runs at the same time (cap 6).');
  assert.equal(panel.gateHintText({ on: true, minFreePct: 20, gate: { ...gate, reason: null }, gateAt: now + 5000, checking: true }, now),
    'The gate check runs now (the computer is busy). Last check 0 s ago: room for a run.');
});

test('followGate: reads the gate again while the check runs, stops at checking false, null, a closed form or maxTries', async () => {
  const busy = { on: true, checking: true }, done = { on: true, checking: false };
  const run = async (first, answers, { aliveFor = Infinity, maxTries } = {}) => {
    const shown = [], waits = [];
    let reads = 0, checks = 0;
    await panel.followGate(first, {
      fetchGate: async () => { reads++; return answers.shift(); },
      show: (g) => shown.push(g),
      alive: () => checks++ < aliveFor,
      sleep: async (ms) => { waits.push(ms); },
      ...(maxTries ? { maxTries } : {}),
    });
    return { shown, waits, reads };
  };
  // a finished check: no read
  assert.deepEqual(await run(done, [busy]), { shown: [], waits: [], reads: 0 });
  assert.deepEqual(await run(null, [busy]), { shown: [], waits: [], reads: 0 });
  // two busy answers, then a finished one: three reads, 2 s apart, each answer shown
  let r = await run(busy, [busy, busy, done, busy]);
  assert.deepEqual(r.shown, [busy, busy, done]);
  assert.deepEqual(r.waits, [2000, 2000, 2000]);
  // an answer that cannot be read is shown (the "cannot be read" text) and ends the follow-up
  r = await run(busy, [null, done]);
  assert.deepEqual(r.shown, [null]);
  // a form that closes during the wait: no read
  r = await run(busy, [done], { aliveFor: 0 });
  assert.deepEqual(r, { shown: [], waits: [2000], reads: 0 });
  // a form that closes during the read: the answer is not shown
  r = await run(busy, [done], { aliveFor: 1 });
  assert.deepEqual(r, { shown: [], waits: [2000], reads: 1 });
  // a check that never ends: at most maxTries reads
  r = await run(busy, Array(10).fill(busy), { maxTries: 3 });
  assert.equal(r.reads, 3);
});

test('openSettings: after a checking true answer the gate hint follows the check; a second open stops the first follow-up', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const realFetch = globalThis.fetch;
  let gateReads = 0, answers = [];
  globalThis.fetch = async (url) => {
    const body = url === '/api/registry' ? [] : url === '/api/launch-gate' ? (gateReads++, answers.shift()) : null;
    return { ok: body != null, json: async () => body };
  };
  panel.initSettings({ byId, esc, escA: esc, projPill: () => '', chatTime: (x) => x, setBack() {} });
  byId('logpane').classList.contains = () => true;
  const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  try {
    const gate = { open: true, reason: null, running: 0, load: 0.1, cores: 8, memFree: 80 };
    const busy = { on: true, maxRuns: 6, minFreePct: 20, gate: null, gateAt: null, checking: true, items: [] };
    const done = { ...busy, gate, gateAt: Date.now(), checking: false };
    answers = [busy, busy, done, busy];
    await panel.openSettings();
    assert.match(byId('logbody').innerHTML, /id="gateHint">The gate check runs now/);
    t.mock.timers.tick(2000); await flush();
    assert.equal(gateReads, 2);
    assert.equal(byId('gateHint').textContent, 'The gate check runs now (the computer is busy).');
    t.mock.timers.tick(2000); await flush();
    assert.equal(gateReads, 3);
    assert.match(byId('gateHint').textContent, /Now: room for a run\.$/);
    t.mock.timers.tick(2000); await flush();
    assert.equal(gateReads, 3, 'no read after a checking false answer');
    // two opens while the check runs: only the follow-up of the second open reads the gate
    gateReads = 0; answers = [busy, busy, done];
    await panel.openSettings();
    await panel.openSettings();
    assert.equal(gateReads, 2);
    t.mock.timers.tick(2000); await flush();
    assert.equal(gateReads, 3, 'the follow-up of the first open stopped');
  } finally {
    globalThis.fetch = realFetch;
    delete byId('logpane').classList.contains;
  }
});

test('project chat detail escapes names and distinguishes archived chats', () => {
  const oldDocument = globalThis.document;
  globalThis.document = { body: { classList: { remove() {} } } };
  try {
    panel.renderProjectChatDetail({ client: '<b>Ana</b>', project: 'example.test', title: 'Hello', createdAt: 'today', type: 'plan' });
    assert.match(byId('detail').innerHTML, /&lt;b&gt;Ana&lt;\/b&gt;/);
    assert.match(byId('detail').innerHTML, /New plan/);
    panel.renderProjectChatDetail({ project: 'example.test', archived: true });
    assert.match(byId('detail').innerHTML, /Unarchive/);
    assert.match(byId('detail').innerHTML, /Question/);
  } finally { globalThis.document = oldDocument; }
});

test('guide uses current context state and paints the selected demo scene', () => {
  const old = { document: globalThis.document, addEventListener: globalThis.addEventListener, setInterval: globalThis.setInterval };
  globalThis.document = { body: { classList: { remove() {} } } };
  globalThis.addEventListener = () => {};
  globalThis.setInterval = () => 0;
  let state = [];
  const ctx = { byId, get state() { return state; }, projScope: '', boardOn: false, syncUrl() {}, ckGroups: () => [], routerState: {}, syncChat() {}, drawHdTabs() {}, drawSessionTabs() {}, groupOffer: () => false };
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
