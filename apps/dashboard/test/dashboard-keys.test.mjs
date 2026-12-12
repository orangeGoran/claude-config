// Tests of the dashboard keys (plan 4 of the dashboard navigation, #192): the next-ask key (Control+Shift+A), the ? key
// sheet, the key table of the guide and the Shipyard hooks nextAsk() and showChats(). Made-up data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KEYS, askList, nextAsk, askState, keySheetHtml } from '../page/js/shell/key-sheet.js';
import { initKeys, goNextAsk } from '../page/js/shell/keys.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const KEYS_SRC = read('../page/js/shell/keys.js');
const BAR_SRC = read('../page/js/shell/activity-bar.js');
const CHATS_SRC = read('../features/chat/chats-side.js');
const PALETTE_SRC = read('../features/palette/palette.js');
const PAGE_HTML = read('../page/page.html');
const MAIN_SRC = read('../page/js/main.js');
const DOC = read('../../../docs/plans-dashboard.md');

const row = (kind, key, state, extra = {}) => ({ kind, key, state, ...extra });

test('nextAsk: steps through the list and starts again after the last item', () => {
  const list = [{ key: 'a' }, { key: 'b' }, { key: 'c' }];
  assert.equal(nextAsk(list, '').key, 'a');
  assert.equal(nextAsk(list, 'a').key, 'b');
  assert.equal(nextAsk(list, 'c').key, 'a');
  assert.equal(nextAsk(list, 'gone').key, 'a');
  assert.equal(nextAsk([], 'a'), null);
});

test('askList: the order of the Chats side view, each key once, only the rows that ask, plans last', () => {
  const lead = row('lead', 'lead:acme-api/lead-2', 'asks', { group: 'acme', project: 'acme-api' });
  const model = {
    conductors: [row('conductor', 'cond:acme', 'asks', { group: 'acme' }), row('conductor', 'cond:beta', 'idle', { group: 'beta' })],
    sprints: [{ leads: [lead] }, { leads: [lead, row('lead', 'lead:acme-api/lead-3', 'working', { group: 'acme', project: 'acme-api' })] }],
    chats: [row('lead', 'lead:acme-web/lead-1', 'asks', { group: 'acme', project: 'acme-web' }), row('pc', 'pc:acme-web/q1', 'asks', { project: 'acme-web' })],
    archived: [row('pc', 'pc:acme-web/old', 'asks', { project: 'acme-web' })],
  };
  const list = askList(model, [{ key: 'acme-api/x' }, { key: 'pc:acme-web/q1' }]);
  assert.deepEqual(list.map((i) => i.key), ['cond:acme', 'lead:acme-api/lead-2', 'lead:acme-web/lead-1', 'pc:acme-web/q1', 'acme-api/x']);
  assert.deepEqual(list[1], { kind: 'lead', key: 'lead:acme-api/lead-2', group: 'acme', project: 'acme-api', lead: 'lead-2', sprint: '' });
  assert.equal(list[0].lead, '');
  assert.equal(list[3].lead, '');
  const own = askList({ chats: [row('lead', 'lead:acme-api/lead-4', 'asks', { group: 'acme', project: 'acme-api', lead: 'slot-4' })] }, []);
  assert.equal(own[0].lead, 'slot-4', 'the lead field of the row wins over the key');
  assert.deepEqual(list[4], { kind: 'plan', key: 'acme-api/x' });
  assert.deepEqual(askList({}, []), []);
});

test('KEYS and the key table of the guide name the same keys', () => {
  const start = DOC.indexOf('## Tabs and keyboard shortcuts');
  assert.ok(start >= 0, 'the guide has the section');
  const end = DOC.indexOf('\n## ', start + 5);
  const section = DOC.slice(start, end < 0 ? undefined : end);
  const cells = section.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Key |'))
    .map((l) => l.slice(2, l.indexOf(' |', 2)));
  const keys = KEYS.map((k) => k.keys);
  assert.deepEqual(keys.filter((k) => !cells.includes(k)), [], 'every KEYS row is in the guide');
  assert.deepEqual(cells.filter((c) => !keys.includes(c)), [], 'every guide row is in KEYS');
  for (const k of ['Control+Shift+A', '?', '/', '[ ]']) assert.ok(keys.includes(k), k);
});

test('keySheetHtml: a title, a close button and one escaped table per group', () => {
  const html = keySheetHtml();
  assert.match(html, /<h2 id="keysdlgt">Keyboard shortcuts<\/h2>/);
  assert.match(html, /data-keys-close/);
  assert.equal((html.match(/<h3>/g) || []).length, new Set(KEYS.map((k) => k.group)).size);
  assert.equal((html.match(/<tr>/g) || []).length, KEYS.length);
  const bad = keySheetHtml([{ group: '<g>', keys: '<b>&', what: '"x"' }]);
  assert.ok(!bad.includes('<b>&'), 'the keys text is escaped');
  assert.match(bad, /&lt;g&gt;/);
  assert.match(bad, /&lt;b&gt;&amp;/);
});

// a fake page for initKeys(): every element exists; the test reads the keydown listener and the Shipyard hooks
function fakePage() {
  const els = new Map();
  const byId = (id) => {
    if (!els.has(id)) els.set(id, { id, open: false, innerHTML: '', listeners: [], classList: { contains: () => false, add() {} },
      addEventListener(type, fn) { this.listeners.push(fn); }, querySelector() { return { addEventListener() {} }; },
      showModal() { this.open = true; }, close() { this.open = false; }, click() {} });
    return els.get(id);
  };
  const keydowns = [];
  const document = { addEventListener: (type, fn) => { if (type === 'keydown') keydowns.push(fn); }, querySelector: () => null,
    querySelectorAll: () => [], documentElement: { classList: { add() {} } } };
  return { byId, keydowns, document };
}

async function withGlobals(values, fn) {
  const saved = Object.fromEntries(Object.keys(values).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  try {
    for (const [k, v] of Object.entries(values)) Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: v });
    return await fn();
  } finally {
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
}

function keyCtx(byId, model, plans, opened) {
  return { byId, chatDraft: {}, chatImgs: {}, PAGE_BOOT: 'demo', chatGroups: () => [], chatsModel: () => model,
    openChatRow: (item) => opened.push(['row', item.key]), openSession: (key) => opened.push(['plan', key]), chatAnswered: {},
    projScope: '', state: [{ name: 'acme-api' }], plans, pcs: [],
    tabs: { switchSession() {}, nextSession() {}, closeSession() {}, reopenSession() {}, IS_MAC: true },
    palette: { getTabSw: () => null, tabSwStep() {}, tabSwEnd() {}, paletteOpen: () => false, openSearch() {}, closeSearch() {} } };
}

test('Control+Shift+A and the nextAsk hook open the next item that asks, as a row click or a plan open does', async () => {
  const page = fakePage(), win = {}, opened = [];
  const model = { conductors: [row('conductor', 'cond:acme', 'asks', { group: 'acme' })], sprints: [], chats: [] };
  const plans = [{ key: 'acme-api/x', project: 'acme-api', chatWaits: 1 }, { key: 'acme-api/y', project: 'acme-api', chatWaits: 1, archived: true },
    { key: 'acme-api/z', project: 'acme-api', chatWaits: 0 }];
  await withGlobals({ document: page.document, window: win }, () => {
    askState.last = '';
    initKeys(keyCtx(page.byId, model, plans, opened));
    let prevented = 0;
    const press = (e) => page.keydowns.forEach((f) => f({ ctrlKey: false, shiftKey: false, metaKey: false, altKey: false, key: '', code: '',
      target: { closest: () => null }, preventDefault() { prevented++; }, stopPropagation() {}, ...e }));
    press({ ctrlKey: true, shiftKey: true, code: 'KeyA', key: 'A' });
    win.dashboard.nextAsk();
    goNextAsk();
    assert.deepEqual(opened, [['row', 'cond:acme'], ['plan', 'acme-api/x'], ['row', 'cond:acme']]);
    assert.equal(prevented, 1);
    press({ ctrlKey: true, shiftKey: true, metaKey: true, code: 'KeyA' });
    assert.equal(opened.length, 3, 'Ctrl+Shift+Cmd+A is not the key');
    assert.equal(typeof win.dashboard.showChats, 'function');
  });
});

test('next ask follows the project pick, ignores the plan search, and does nothing while the key sheet is open', async () => {
  const page = fakePage(), win = {}, opened = [], calls = [];
  const model = { conductors: [], sprints: [], chats: [] };
  const plans = [{ key: 'acme-api/x', project: 'acme-api', chatWaits: 1 }, { key: 'acme-web/w', project: 'acme-web', chatWaits: 1 }];
  await withGlobals({ document: page.document, window: win }, () => {
    askState.last = '';
    const ctx = keyCtx(page.byId, model, plans, opened);
    ctx.projScope = 'acme-web';
    ctx.chatAnswered = { 'acme-web/w': 1 };
    ctx.chatsModel = (...a) => { calls.push(a); return model; };
    initKeys(ctx);
    goNextAsk();
    goNextAsk();
    assert.deepEqual(opened, [['plan', 'acme-web/w'], ['plan', 'acme-web/w']], 'a plan outside the project pick never opens');
    assert.equal(calls[0][1], ctx.pcs);
    assert.deepEqual(calls[0][2], { scope: 'acme-web', projects: ctx.state, q: '', answered: ctx.chatAnswered }, 'the pick, no search text, the answered chats');
    page.byId('keysdlg').open = true;
    page.keydowns.forEach((f) => f({ ctrlKey: true, shiftKey: true, metaKey: false, altKey: false, key: 'A', code: 'KeyA',
      target: { closest: () => null }, preventDefault() {}, stopPropagation() {} }));
    win.dashboard.nextAsk();
    assert.equal(opened.length, 2, 'the open key sheet owns the keys and the Shipyard hooks');
  });
});

test('the ? key opens the key sheet only outside text boxes and dialogs', async () => {
  const page = fakePage(), win = {};
  await withGlobals({ document: page.document, window: win }, () => {
    initKeys(keyCtx(page.byId, { conductors: [], sprints: [], chats: [] }, [], []));
    const press = (target, extra = {}) => page.keydowns.forEach((f) => f({ ctrlKey: false, shiftKey: true, metaKey: false, altKey: false, key: '?', code: 'Slash',
      target, preventDefault() {}, stopPropagation() {}, ...extra }));
    press({ closest: (sel) => (sel === 'input, textarea, select' ? {} : null) });
    assert.equal(page.byId('keysdlg').open, false, 'a ? in a text box stays text');
    press({ closest: () => null, isContentEditable: true });
    assert.equal(page.byId('keysdlg').open, false, 'a ? in an editable element stays text');
    press({ closest: () => null }, { isComposing: true });
    assert.equal(page.byId('keysdlg').open, false, 'a ? while an input method builds a word stays text');
    page.document.querySelector = (sel) => (sel.includes(':popover-open') ? {} : null);
    press({ closest: () => null });
    assert.equal(page.byId('keysdlg').open, false, 'a ? while a menu (the tab menu, a manual popover) is open does nothing');
    page.document.querySelector = () => null;
    press({ closest: () => null });
    assert.equal(page.byId('keysdlg').open, true);
    assert.match(page.byId('keysdlg').innerHTML, /Keyboard shortcuts/);
  });
});

test('page wiring: the hooks, the dialog, the palette action and the Chats side view', () => {
  assert.match(KEYS_SRC, /showChats: tabHook\(showChats\)/);
  assert.match(KEYS_SRC, /nextAsk: tabHook\(goNextAsk\)/);
  assert.match(KEYS_SRC, /byId\('keysdlg'\)\.open/, 'keysOwned() covers the key sheet');
  assert.match(KEYS_SRC, /e\.ctrlKey && e\.shiftKey[^\n]*KeyA[^\n]*goNextAsk\(\)/);
  assert.match(KEYS_SRC, /isContentEditable/);
  assert.match(KEYS_SRC, /e\.key === '\?'[^\n]*dialog\[open\][^\n]*openKeySheet\(\)/);
  // keys.js reads the chat model through its context (FEATURE_PAGES in main.js), never by an import of the chat feature
  assert.match(KEYS_SRC, /c\.chatsModel\(c\.chatGroups\(c\.state\)/);
  assert.doesNotMatch(KEYS_SRC, /from '[^']*chats-side\.js'/);
  assert.match(MAIN_SRC, /chatsModel = [^\n]*openChatRow = emptyFeature[^\n]*FEATURE_PAGES\.chat/);
  // main.js hands the next-ask parts to initKeys() and the palette (a missing one throws only in the browser)
  assert.match(MAIN_SRC, /initKeys\(\{[^\n]*chatsModel, openChatRow, openSession, chatAnswered/);
  assert.match(MAIN_SRC, /initPalette\(\{[^\n]*goNextAsk/);
  assert.match(BAR_SRC, /export function showChats\(\) \{\s*if \(sideClick\('chats', sideState\.view, sideState\.hidden, blockedNow\(\)\) === 'show'\) showSideView\('chats'\);/);
  assert.match(CHATS_SRC, /export function openChatRow\(item\)/);
  assert.match(CHATS_SRC, /openChatRow\(\{ \.\.\.b\.dataset \}\)/);
  assert.match(PALETTE_SRC, /id: 'nextask'[^\n]*ctx\.goNextAsk\(\)/);
  assert.match(PAGE_HTML, /<dialog id="keysdlg"/);
});
