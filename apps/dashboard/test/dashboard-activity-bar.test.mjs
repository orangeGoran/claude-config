// Unit tests of apps/dashboard/page/js/shell/activity-bar.js, the icon bar and the hidden plan list (a browser module
// that page/js/main.js imports), plus checks of the page files that wire it.
//
//   node --test apps/dashboard/test/dashboard-activity-bar.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sideStartHidden, sideStep, sidePressed, sideClick, sideState, initActivityBar, toggleSideBar, hideSideNarrow, showSideBar, showChats, revealSide, actTitles, viewKey, revealKey } from '../page/js/shell/activity-bar.js';
import { initKeys as initPageKeys, VIEW_KEYS } from '../page/js/shell/keys.js';
import { routerState, initRouter } from '../page/js/shell/router.js';
import { CSS_FILES, pageCss } from '../page/styles.mjs';
import { icon } from '../page/js/icons.js';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const PAGE = read('../page/page.html');
const MOD = read('../page/js/shell/activity-bar.js');
const KEYS = read('../page/js/shell/keys.js');
const MAIN = read('../page/js/main.js');
const block = (text, from, to) => {
  const a = text.indexOf(from), b = text.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, `the text has ${from} … ${to}`);
  return text.slice(a, b);
};

test('sideStartHidden: the saved choice on a wide window, always hidden at 600 px or less', () => {
  assert.equal(sideStartHidden(null, false), false);
  assert.equal(sideStartHidden('1', false), true);
  assert.equal(sideStartHidden(null, true), true);
  assert.equal(sideStartHidden('0', false), false);
});

test('sideStep: flips the list, or leaves a view that hides it and shows the list (D1)', () => {
  assert.deepEqual(sideStep(false, ''), { hidden: true, leave: '' });
  assert.deepEqual(sideStep(true, ''), { hidden: false, leave: '' });
  for (const [hidden, view] of [[true, 'board'], [false, 'insights'], [false, 'groups'], [false, 'review']])
    assert.deepEqual(sideStep(hidden, view), { hidden: false, leave: view });
});

test('sidePressed: 🗂 is pressed only while the list is on screen (D6)', () => {
  assert.equal(sidePressed(false, ''), true);
  assert.equal(sidePressed(true, ''), false);
  assert.equal(sidePressed(false, 'board'), false);
});

// a small fake page: the body class, the buttons, localStorage and the window width
function fakePage({ narrow = false, saved = null, view = null } = {}) {
  const classes = new Set();
  const attrs = {};
  const handlers = {};
  const store = new Map([...(saved == null ? [] : [['dash-side-hide', saved]]), ...(view == null ? [] : [['dash-side-view', view]])]);
  const el = (id) => ({ id, setAttribute: (k, v) => { attrs[id + '.' + k] = v; }, removeAttribute: (k) => { delete attrs[id + '.' + k]; },
    addEventListener: (t, f) => { handlers[id + '.' + t] = f; }, click: () => handlers[id + '.click']?.() });
  const els = Object.fromEntries(['actPlans', 'chatsBtn', 'chatlist', 'actSettings', 'pageDash', 'pageIns', 'pageGroups', 'side', 'rback', 'insights', 'groups'].map((id) => [id, el(id)]));
  globalThis.document = { body: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c), add: (c) => classes.add(c), remove: (c) => classes.delete(c) } }, querySelector: () => null };
  globalThis.matchMedia = (q) => ({ matches: narrow && q === '(max-width:600px)' });
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const page = { classes, attrs, handlers, store, els, boardOn: false, leaves: 0, observer: null };
  // the observer keeps its callback, so a test can play a body class change
  globalThis.MutationObserver = class { constructor(f) { page.observer = f; } observe() {} };
  els.rback.addEventListener('click', () => { classes.delete('review'); });
  routerState.pageNow = 'dashboard';
  page.chatDraws = 0;
  initActivityBar({ byId: (id) => els[id], view: { $: (id) => els[id] }, openSettings: () => { page.settings = true; }, leaveBoard: () => { page.boardOn = false; page.leaves++; }, renderChatSide: () => { page.chatDraws++; }, get boardOn() { return page.boardOn; } });
  return page;
}

test('sideClick: a click on the icon of the view that shows hides the side bar; else it shows that view (D6)', () => {
  assert.equal(sideClick('chats', 'chats', false, ''), 'hide');
  assert.equal(sideClick('plans', 'plans', false, ''), 'hide');
  assert.equal(sideClick('chats', 'plans', false, ''), 'show', 'the other view switches');
  assert.equal(sideClick('chats', 'chats', true, ''), 'show', 'a hidden side bar shows again');
  assert.equal(sideClick('chats', 'chats', false, 'board'), 'show', 'the Board hides the side bar: the click leaves it');
  assert.equal(sideClick('plans', 'plans', false, 'insights'), 'show');
});

test('💬 shows the Chats view, saves it and draws the list; a second 💬 hides the side bar; 🗂 goes back to the plans', () => {
  const p = fakePage();
  assert.equal(sideState.view, 'plans');
  assert.equal(p.attrs['chatsBtn.aria-pressed'], 'false');
  p.handlers['chatsBtn.click']();
  assert.equal(sideState.view, 'chats');
  assert.equal(p.classes.has('sidechats'), true);
  assert.equal(p.store.get('dash-side-view'), 'chats');
  assert.equal(p.attrs['chatsBtn.aria-pressed'], 'true');
  assert.equal(p.attrs['actPlans.aria-pressed'], 'false');
  assert.ok(p.chatDraws > 0, 'the open Chats view draws its list');
  p.handlers['chatsBtn.click']();
  assert.equal(p.classes.has('sidehide'), true, 'a second 💬 hides the side bar');
  assert.equal(p.store.get('dash-side-hide'), '1');
  p.handlers['actPlans.click']();
  assert.equal(p.classes.has('sidehide'), false);
  assert.equal(p.classes.has('sidechats'), false);
  assert.equal(p.store.get('dash-side-view'), 'plans');
  assert.equal(p.store.has('dash-side-hide'), false);
  // 💬 on the Board leaves the Board and shows the chats
  p.boardOn = true;
  p.handlers['chatsBtn.click']();
  assert.equal(p.leaves, 1);
  assert.equal(sideState.view, 'chats');
  // a saved Chats view comes back after a reload
  assert.equal(fakePage({ view: 'chats' }).classes.has('sidechats'), true);
  assert.equal(fakePage({ view: 'odd' }).classes.has('sidechats'), false, 'a bad saved value gives the plans');
});

test('showChats (View → Chats, D7): shows the Chats view from the plans, a hidden side bar or the Board, and never hides it', () => {
  const p = fakePage();
  showChats();
  assert.equal(sideState.view, 'chats', 'from the plan list it switches to the chats');
  assert.equal(p.classes.has('sidechats'), true);
  assert.equal(p.classes.has('sidehide'), false);
  assert.equal(p.store.get('dash-side-view'), 'chats');
  // a second press keeps the Chats view on screen (a second 💬 click would hide the side bar)
  showChats();
  assert.equal(p.classes.has('sidehide'), false, 'a second showChats does not hide the side bar');
  assert.equal(sideState.hidden, false);
  assert.equal(p.store.has('dash-side-hide'), false);
  assert.equal(sideState.view, 'chats');
  // a hidden side bar shows again with the chats
  toggleSideBar();
  assert.equal(p.classes.has('sidehide'), true);
  showChats();
  assert.equal(p.classes.has('sidehide'), false, 'a hidden side bar shows again');
  assert.equal(p.store.has('dash-side-hide'), false);
  assert.equal(sideState.view, 'chats');
  // the Board hides the side bar: showChats leaves the Board and shows the chats
  p.boardOn = true;
  showChats();
  assert.equal(p.leaves, 1, 'the Board closes');
  assert.equal(p.boardOn, false);
  assert.equal(p.attrs['chatsBtn.aria-pressed'], 'true');
});

test('a narrow window: a chat row tap hides the side bar again', () => {
  const p = fakePage({ narrow: true, view: 'chats' });
  toggleSideBar();
  assert.equal(p.classes.has('sidehide'), false);
  p.handlers['chatlist.click']({ target: { closest: () => null } });
  assert.equal(p.classes.has('sidehide'), false, 'a tap outside a row keeps the side bar');
  p.handlers['chatlist.click']({ target: { closest: (q) => (q === '[data-chat-row]' ? {} : null) } });
  assert.equal(p.classes.has('sidehide'), true);
});

test('toggleSideBar: hides and shows the list, saves the choice on a wide window and paints 🗂', () => {
  const p = fakePage();
  assert.equal(p.classes.has('sidehide'), false);
  assert.equal(p.attrs['actPlans.aria-pressed'], 'true');
  toggleSideBar();
  assert.equal(p.classes.has('sidehide'), true);
  assert.equal(p.store.get('dash-side-hide'), '1');
  assert.equal(p.attrs['actPlans.aria-pressed'], 'false');
  p.handlers['actPlans.click']();
  assert.equal(p.classes.has('sidehide'), false);
  assert.equal(p.store.has('dash-side-hide'), false, 'a shown list removes the key');
});

test('a saved hidden list starts hidden; a narrow window starts hidden and saves nothing (D2)', () => {
  assert.equal(fakePage({ saved: '1' }).classes.has('sidehide'), true);
  const p = fakePage({ narrow: true });
  assert.equal(p.classes.has('sidehide'), true);
  toggleSideBar();
  assert.equal(p.classes.has('sidehide'), false);
  assert.equal(p.store.has('dash-side-hide'), false);
  // a plan row tap hides the list again; a tick of the queue box keeps it
  const row = { closest: (q) => (q === '.item[data-key]' ? {} : null), dataset: {} };
  p.handlers['side.click']({ target: { ...row, dataset: { check: 'demo/plan' } } });
  assert.equal(p.classes.has('sidehide'), false, 'the queue box keeps the list');
  p.handlers['side.click']({ target: row });
  assert.equal(p.classes.has('sidehide'), true, 'a plan row hides the list');
  assert.equal(p.store.has('dash-side-hide'), false);
});

// the calls of hideSideNarrow() from the plan view: features/plans/plan-detail-phone.test.mjs
test('hideSideNarrow: hides the side bar at 600 px or less and saves nothing; a wide window keeps it', () => {
  const p = fakePage({ narrow: true, saved: '1' });
  toggleSideBar();
  assert.equal(p.classes.has('sidehide'), false);
  hideSideNarrow();
  assert.equal(p.classes.has('sidehide'), true);
  assert.equal(p.store.get('dash-side-hide'), '1', 'the desktop choice stays');
  const fresh = fakePage({ narrow: true });
  toggleSideBar();
  hideSideNarrow();
  assert.equal(fresh.classes.has('sidehide'), true);
  assert.equal(fresh.store.has('dash-side-hide'), false, 'nothing is saved');
  const wide = fakePage();
  hideSideNarrow();
  assert.equal(wide.classes.has('sidehide'), false, 'a wide window shows both');
  assert.equal(wide.store.has('dash-side-hide'), false);
});

test('at 600 px or less the open side bar takes the whole width and the plan column hides', () => {
  const phone = block(read('../page/js/shell/activity-bar.css'), '@media (max-width:600px) {', '\n  }');
  assert.match(phone, /\n\s+aside \{ flex:1; width:auto; max-width:none; \}/);
  assert.match(phone, /body:not\(\.sidehide\):not\(\.boardview\):not\(\.insightsview\):not\(\.groupsview\):not\(\.review\) \.maincol \{ display:none; \}/, 'not in a view that hides the list itself');
});

test('a narrow window keeps the saved desktop choice: two presses neither remove nor write dash-side-hide (D2)', () => {
  const p = fakePage({ narrow: true, saved: '1' });
  toggleSideBar();
  assert.equal(p.classes.has('sidehide'), false);
  assert.equal(p.store.get('dash-side-hide'), '1', 'showing the list on a phone keeps the desktop choice');
  toggleSideBar();
  assert.equal(p.classes.has('sidehide'), true);
  assert.equal(p.store.get('dash-side-hide'), '1');
});

test('🗂 is not pressed while the Board or Files changed hides the list: the body class observer paints it again (D6)', () => {
  const p = fakePage();
  assert.equal(p.attrs['actPlans.aria-pressed'], 'true');
  assert.equal(typeof p.observer, 'function', 'initActivityBar watches the body class');
  p.boardOn = true; p.observer();
  assert.equal(p.attrs['actPlans.aria-pressed'], 'false', 'the Board hides the list');
  p.boardOn = false; p.classes.add('review'); p.observer();
  assert.equal(p.attrs['actPlans.aria-pressed'], 'false', 'Files changed hides the list');
  p.classes.delete('review'); p.observer();
  assert.equal(p.attrs['actPlans.aria-pressed'], 'true');
});

test('toggleSideBar in Stats opens the Dashboard, then closes a Board that the Dashboard query brings back (D1)', () => {
  const p = fakePage({ saved: '1' });
  const noop = () => {};
  globalThis.history = { pushState: (s, t, url) => { p.pushed = url; } };
  initRouter({ byId: (id) => p.els[id], selected: null, readUrl: () => { p.boardOn = true; }, revealInSide: noop, drawScopeBtn: noop,
    applyView: noop, renderList: noop, renderDetail: noop, renderBoard: noop, scrollToSelected: noop, loadInsights: noop });
  routerState.pageNow = 'insights'; routerState.dashSearch = '?view=board';
  toggleSideBar();
  assert.equal(routerState.pageNow, 'dashboard', 'Stats opens the Dashboard');
  assert.equal(p.pushed, '/dashboard?view=board');
  assert.equal(p.leaves, 1, 'the Board that the query brought back closes');
  assert.equal(p.classes.has('sidehide'), false);
  assert.equal(p.store.has('dash-side-hide'), false);
});

test('Groups: its icon opens the page and marks it, 🗂 is not pressed there, and ⌘B opens the Dashboard with the list', () => {
  const p = fakePage({ saved: '1' });
  const noop = () => {}, urls = [];
  let loads = 0, stopped = 0;
  globalThis.location = { search: '?sel=demo/x' };
  globalThis.history = { pushState: (s, t, url) => { urls.push(url); } };
  initRouter({ byId: (id) => p.els[id], selected: 'demo/x', readUrl: noop, revealInSide: noop, drawScopeBtn: noop, applyView: noop, renderList: noop,
    renderDetail: noop, renderBoard: noop, scrollToSelected: noop, renderEmptyDetail: noop, loadInsights: noop, loadGroups: () => { loads++; } });
  const click = { preventDefault: () => { stopped++; } };
  p.handlers['pageGroups.click']({ ...click, metaKey: true });
  assert.equal(routerState.pageNow, 'dashboard', '⌘ click leaves the link to the browser');
  p.handlers['pageGroups.click'](click);
  p.handlers['pageGroups.click'](click);
  assert.deepEqual([routerState.pageNow, urls, loads, stopped], ['groups', ['/groups'], 1, 2], 'a second click changes nothing');
  assert.ok(p.classes.has('groupsview') && !p.classes.has('insightsview'));
  assert.deepEqual([p.els.groups.hidden, p.els.insights.hidden], [false, true]);
  assert.equal(p.attrs['pageGroups.aria-current'], 'page');
  assert.ok(!('pageDash.aria-current' in p.attrs) && !('pageIns.aria-current' in p.attrs), 'one icon is current');
  p.observer();
  assert.equal(p.attrs['actPlans.aria-pressed'], 'false', 'the page hides the list');
  toggleSideBar();
  assert.equal(routerState.pageNow, 'dashboard');
  assert.deepEqual(urls, ['/groups', '/dashboard?sel=demo/x']);
  assert.equal(p.classes.has('sidehide'), false, 'the list shows');
  assert.equal(p.attrs['pageDash.aria-current'], 'page');
});

test('toggleSideBar in the Board or Files changed leaves that view and shows the hidden list (D1); showSideBar does too and saves nothing (D8)', () => {
  const p = fakePage({ saved: '1' });
  p.boardOn = true;
  toggleSideBar();
  assert.equal(p.leaves, 1, 'the Board closes');
  assert.equal(p.classes.has('sidehide'), false);
  assert.equal(p.store.has('dash-side-hide'), false);
  p.classes.add('review');
  toggleSideBar();
  assert.equal(p.classes.has('review'), false, 'Files changed goes back to the plan');
  assert.equal(p.classes.has('sidehide'), false);
  toggleSideBar();
  assert.equal(p.store.get('dash-side-hide'), '1');
  p.boardOn = true;
  showSideBar();
  assert.equal(p.leaves, 2);
  assert.equal(sideState.hidden, false);
  assert.equal(p.store.get('dash-side-hide'), '1', 'the tour saves nothing');
  p.handlers['actSettings.click']();
  assert.equal(p.settings, true, '⚙ opens Settings');
  // the tour points at the plan list and the launch bar: from the Chats view it shows the Plans view, and saves nothing
  const c = fakePage({ view: 'chats' });
  assert.equal(c.classes.has('sidechats'), true);
  showSideBar();
  assert.equal(sideState.view, 'plans');
  assert.equal(c.classes.has('sidechats'), false);
  assert.equal(c.store.get('dash-side-view'), 'chats', 'the saved view stays');
});

test('the page: the icon bar before the plan list, and the header without the switch, ＋ and 💬', () => {
  const nav = block(PAGE, '<nav id="actbar"', '</nav>');
  assert.ok(PAGE.indexOf('<nav id="actbar"') < PAGE.indexOf('<aside>'), 'the icon bar comes before the plan list');
  const at = ['actPlans', 'chatsBtn', 'pageDash', 'pageIns', 'pageGroups', 'actSettings'].map((id) => nav.indexOf('id="' + id + '"'));
  assert.ok(at.every((i, n) => i >= 0 && (n === 0 || i > at[n - 1])), 'the six icons, in order');
  // one line-icon set: each button holds one inline SVG of the class actico, and no emoji is left
  assert.equal((nav.match(/<svg class="actico" viewBox="0 0 24 24" aria-hidden="true">/g) || []).length, 6, 'six SVG icons');
  assert.doesNotMatch(nav, /\p{Extended_Pictographic}/u, 'no emoji icon');
  assert.match(pageCss(), /\.actico \{[^}]*stroke:currentColor;/, 'the icons take the text color');
  const hdl = block(PAGE, '<div class="hdl">', '<div class="hright">');
  for (const id of ['home', 'newBtn', 'chatsBtn']) assert.doesNotMatch(hdl, new RegExp('id="' + id + '"'), id + ' leaves the header');
});

test('the wiring: ⌘B, the Shipyard hook, the init call, the palette text and the CSS', () => {
  const key = KEYS.indexOf("if (!nativeMenu && (IS_MAC ? e.metaKey : e.ctrlKey) && e.code === 'KeyB' && !e.altKey && !e.shiftKey) { e.preventDefault(); return toggleSideBar(); }");
  assert.ok(key > KEYS.indexOf('if (open) return;') && KEYS.indexOf('if (open) return;') > 0, '⌘B comes after the palette check (D7: not in Shipyard)');
  assert.match(KEYS, /toggleSideBar: tabHook\(toggleSideBar\)/);
  assert.match(MAIN, /initActivityBar\(\{ byId, openSettings, leaveBoard, /);
  const palette = read('../features/palette/palette.js');
  assert.ok(palette.includes("'No chats yet. Press ＋ New in 💬 Chats, or ' + (IS_MAC ? '⌃N' : 'Alt+N') + '.'"), 'the empty chat list names ＋ New and the new-session key');
  assert.ok(pageCss().includes('body.sidechats aside > .sidescroll'), 'the Chats view hides the plan list');
  // the Chats side view starts before the icon bar, so the first applySide() can draw it
  assert.ok(MAIN.indexOf('initChatsSide({') > 0 && MAIN.indexOf('initChatsSide({') < MAIN.indexOf('initActivityBar({'));
  assert.equal(CSS_FILES[CSS_FILES.indexOf('js/shell/base.css') + 1], 'js/shell/activity-bar.css');
  assert.ok(pageCss().includes('body.sidehide aside, body.sidehide #asplit { display:none; }'));
});

// The keys that an init call in main.js passes: shorthand names, `name:` keys and getters or setters.
const initKeys = (name) => {
  const at = MAIN.indexOf(name + '({');
  assert.ok(at > 0, name + ' is called in main.js');
  let depth = 0, i = at + name.length + 1;
  for (; i < MAIN.length; i++) { if (MAIN[i] === '{') depth++; else if (MAIN[i] === '}' && --depth === 0) break; }
  const body = MAIN.slice(at + name.length + 2, i);
  const keys = new Set();
  for (const m of body.matchAll(/(?:^\s*|[,{]\s*)(?:(?:get|set)\s+)?([A-Za-z_$][\w$]*)\s*(?=[,(:}]|$)/gm)) keys.add(m[1]);
  return keys;
};

test('every ctx.<name> that a rewired page module reads is passed by its init call in main.js', () => {
  // a key that the call drops makes ctx.<name> undefined, and the first use throws (ctx.escA in the header usage pill)
  const mods = { initTopMenu: '../page/js/shell/top-menu.js', initActivityBar: '../page/js/shell/activity-bar.js', initChatsSide: '../features/chat/chats-side.js', initBoard: '../page/js/ship/board.js' };
  for (const [fn, file] of Object.entries(mods)) {
    const keys = initKeys(fn);
    const used = new Set([...read(file).matchAll(/\bctx\.([A-Za-z_$][\w$]*)/g)].map((m) => m[1]));
    for (const u of used) assert.ok(keys.has(u), fn + ' in main.js passes ' + u + ' (read as ctx.' + u + ' in ' + file + ')');
  }
});

test('a page module that binds no byId calls only ctx.byId (a bare byId threw in findTabControl after ‹ Back and a tab click)', () => {
  const files = ['../features/tabs/session-tabs.js', '../features/chat/chats-side.js', '../page/js/shell/activity-bar.js', '../page/js/shell/top-menu.js', '../page/js/ship/board.js'];
  for (const f of files) {
    const src = read(f);
    if (/(?:const|let|var|function)[^;=\n]*\bbyId\b|\{[^}]*\bbyId\b[^}]*\}\s*=/.test(src)) continue;
    assert.doesNotMatch(src, /(?:^|[^.\w$])byId\(/m, f + ' calls a bare byId(');
  }
});

test('the open-plan tabs are in the tab row of each pane, not in the header (split panes)', () => {
  const html = read('../page/page.html');
  const hd = block(html, '<header class="mainhd">', '</header>');
  assert.ok(!hd.includes('stabs'), 'the header has no tab strip');
  assert.match(html, /<div class="pane focus" data-pane="0">\n  <div class="ptabs"><nav id="stabs" class="stabs" aria-label="Open plans" hidden><\/nav>/, 'pane 1 starts with its tab row');
  assert.ok(!read('../page/js/shell/base.css').includes('header.mainhd #stabs'), 'no header rule for the strip is left');
});

test('at 600 px or less the header usage pills and quota chips wrap, so the header is never wider than the screen', () => {
  const phone = block(read('../page/js/shell/base.css'), '@media (max-width:600px) {', '\n  }');
  assert.match(phone, /\.mainhd \.hright \{ flex-shrink:1; flex-wrap:wrap; max-width:100%;/, 'the right group shrinks and wraps');
  assert.match(phone, /\.mainhd \.hdusage \{ flex-wrap:wrap;/, 'the pills and chips wrap');
  // two classes beat `.hdusage { display:inline-flex; gap:6px; }` of features/plans/plan-tree.css, which loads later
  assert.ok(pageCss().includes('.hdusage { display:inline-flex; gap:6px; }'));
});

test('the header usage: a Claude hold chip before the pills, a Codex hold chip after the Codex pill, reasons escaped; no hold, no chip', async () => {
  const src = block(read('../page/js/shell/top-menu.js'), 'const USAGE_LONG = ', '/** Wires the shared header') + '\nreturn usagePeek;';
  const esc = (v) => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const paint = async (answer) => {
    const el = { innerHTML: '' };
    const ctx = { byId: (id) => (id === 'hdusage' ? el : null), escA: esc, ago: () => 'now' };
    await new Function('ctx', 'fetch', 'icon', src)(ctx, async () => ({ ok: true, json: async () => answer }), icon)();
    return el.innerHTML;
  };
  const w = { windows: [{ name: 'seven_day', pct: 94 }] };
  const h = await paint({ claude: w, codex: w, hold: { reason: 'weekly quota 94% - <b>no</b> new runs' }, codexHold: { reason: 'Codex "weekly" quota' } });
  const stop = h.indexOf(icon('pause') + 'no new runs'), codexPill = h.indexOf('<path fill="currentColor"'), codexChip = h.indexOf(icon('pause') + 'Codex steps on Claude');
  assert.ok(stop >= 0 && codexPill > stop && codexChip > codexPill, 'order: Claude hold chip, pills, Codex hold chip');
  assert.match(h, /^<span class="bad" title="weekly quota 94% - &lt;b&gt;no&lt;\/b&gt; new runs"/);
  assert.match(h, /<span class="warn" title="Codex &quot;weekly&quot; quota" aria-label="Codex &quot;weekly&quot; quota"><svg class="ico"[^>]*>[\s\S]*?<\/svg>Codex steps on Claude<\/span>$/);
  const none = await paint({ claude: w, codex: w, hold: null, codexHold: null });
  assert.doesNotMatch(none, /no new runs|Codex steps on Claude/);
  // the pills turn red at the saved limit (quotaPct), else at 90 %
  const at = (pct, quotaPct) => paint({ claude: { windows: [{ name: 'seven_day', pct }] }, codex: null, hold: null, codexHold: null, quotaPct });
  assert.match(await at(82, 80), /^<span class="bad"/, '82 % with the limit at 80 % is red');
  assert.match(await at(92, 95), /^<span class="warn"/, '92 % with the limit at 95 % is not red yet');
  assert.match(await at(90, undefined), /^<span class="bad"/, 'no quotaPct: red at 90 %');
  assert.match(await at(89, undefined), /^<span class="warn"/);
  // the Codex pill uses the same saved limit
  const codexAt = await paint({ claude: null, codex: { windows: [{ name: 'seven_day', pct: 82 }] }, hold: null, codexHold: null, quotaPct: 80 });
  assert.match(codexAt, /<span class="bad" title="Codex/, 'Codex 82 % with the limit at 80 % is red');
});

test('the header usage: each pill opens its account menu, which names the signed-in account (escaped) and offers the sign-in', async () => {
  const src = block(read('../page/js/shell/top-menu.js'), 'const USAGE_LONG = ', '/** Wires the shared header') + '\nreturn { usagePeek, acctHtml };';
  const esc = (v) => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const el = { innerHTML: '' };
  const ctx = { byId: (id) => (id === 'hdusage' ? el : null), escA: esc, ago: () => 'now' };
  const answer = { claude: { windows: [{ name: 'seven_day', pct: 20 }], account: { email: 'ana@example.test', org: '<Example> Org', plan: 'Max' } },
    codex: { windows: [], account: null }, hold: null, codexHold: null };
  const { usagePeek, acctHtml } = new Function('ctx', 'fetch', 'icon', src)(ctx, async () => ({ ok: true, json: async () => answer }), icon);
  await usagePeek();
  assert.match(el.innerHTML, /^<span class="" title="Claude\n[^"]*Signed in as ana@example\.test[^"]*" aria-label="[^"]*" data-acct="Claude" role="button" tabindex="0"/);
  assert.match(el.innerHTML, /<span title="Codex: [^"]*Click: sign in" data-acct="Codex" role="button"/);
  const claude = acctHtml('Claude');
  assert.match(claude, /Signed in as ana@example\.test<br><span class="dim">&lt;Example&gt; Org · Max<\/span>/);
  assert.match(claude, /<button data-login="claude" data-add="1"[^>]*>[\s\S]*Add an account<\/button><button data-login="claude" title[^>]*>[\s\S]*Sign in again<\/button>/);
  assert.doesNotMatch(claude, /data-use=/, 'one account: nothing to switch to');
  answer.claude.accounts = [{ key: 'main', email: 'ana@example.test', active: true, windows: [] },
    { key: 'a2', email: 'ben@example.test', org: '<Ben> Org', active: false, windows: [{ name: 'seven_day', pct: 40, resetsAt: Date.now() + 125 * 60000 - 1000 }, { name: 'five_hour', pct: 5 }] },
    { key: 'a3', email: 'cy@example.test', org: null, active: false, windows: [] }];
  await usagePeek();
  const two = acctHtml('Claude');
  assert.match(two, /<button data-use="a2"[^>]*>[\s\S]*Use ben@example\.test<br><span class="dim">&lt;Ben&gt; Org<br>5-hour: 5% used<br>Weekly: 40% used, resets in 2h 5m<\/span><\/button>/);
  assert.match(two, /Use cy@example\.test<br><span class="dim">No usage reading yet<\/span>/);
  assert.equal(two.split('data-use=').length, 3, 'the account in use has no button');
  assert.match(acctHtml('Codex'), /Signed in as nobody[\s\S]*<button data-login="codex"[^>]*>[\s\S]*Sign in<\/button>/);
});

test('the account menu shows the used percent and the time until the reset of each window, the 5-hour one first', async () => {
  const src = block(read('../page/js/shell/top-menu.js'), 'const USAGE_LONG = ', '/** Wires the shared header') + '\nreturn { usagePeek, acctHtml };';
  const now = Date.parse('2026-12-23T10:00:00Z'), min = 60000;
  const FakeDate = class extends Date { static now() { return now; } };
  const answer = { claude: { windows: [{ name: 'seven_day', pct: 20, resetsAt: now + (3 * 1440 + 4 * 60 + 5) * min }, { name: 'five_hour', pct: 26, resetsAt: now + 130 * min }], account: null },
    codex: { windows: [{ name: 'five_hour', pct: 0, resetsAt: now - min, reset: true }, { name: 'seven_day', pct: 68, resetsAt: now + 20000 }], account: null } };
  const ctx = { byId: () => ({ innerHTML: '' }), escA: String, ago: () => 'now' };
  const { usagePeek, acctHtml } = new Function('ctx', 'fetch', 'icon', 'Date', src)(ctx, async () => ({ ok: true, json: async () => answer }), icon, FakeDate);
  assert.match(acctHtml('Claude'), /No usage reading yet/);
  await usagePeek();
  assert.match(acctHtml('Claude'), /<b>5-hour<\/b>: 26% used<br><span class="dim">resets in 2h 10m \([^)]+\)<\/span>[\s\S]*<b>Weekly<\/b>: 20% used<br><span class="dim">resets in 3d 4h \(/);
  assert.match(acctHtml('Codex'), /<b>5-hour<\/b>: 0% used<br><span class="dim">reset since the last reading<\/span>[\s\S]*<b>Weekly<\/b>: 68% used<br><span class="dim">resets in 1m \(/);
});

test('the module rules: the narrow row rule, the shared leave, and no save on a narrow window', () => {
  const side = block(MOD, "byId('side').addEventListener('click'", '});');
  assert.match(side, /e\.target\.closest\('\.item\[data-key\]'\)/);
  assert.match(side, /e\.target\.dataset\.check/);
  assert.match(block(MOD, 'export function toggleSideBar(', '\n}\n'), /leaveBlocking\(\)/);
  assert.match(block(MOD, 'export function showSideBar(', '\n}\n'), /leaveBlocking\(\)/);
  const leave = block(MOD, 'function leaveBlocking(', '\n}\n');
  assert.match(leave, /for \(let pass = 0; pass < 3; pass\+\+\) \{\n\s+const view = blockedNow\(\);/, 'each pass checks the view again, also after showDashboard()');
  assert.match(block(MOD, 'export function toggleSideBar(', '\n}\n'), /if \(!narrow\(\)\) \{\n\s+try \{ sideState\.hidden \? localStorage\.setItem\(SIDE_KEY, '1'\) : localStorage\.removeItem\(SIDE_KEY\); \} catch \{\}/);
  assert.match(MOD, /const SIDE_KEY = 'dash-side-hide';/);
});

test('the divider drag measures from the list edge; the tour shows the list', () => {
  assert.match(read('../features/pr/selected-lines.js'), /setSideWidth\(ev\.clientX - document\.querySelector\('aside'\)\.getBoundingClientRect\(\)\.left\)/);
  const tour = read('../features/settings/tour.js');
  const start = block(tour, 'export function startTour(', '\n}\n');
  assert.match(start, /setPage\('dashboard'\); syncUrl\(\);[^\n]*\n  showSideBar\(\);/);
  // the first step is the icon bar; with the Shipyard menu, the menu step points at the header group (#home is gone)
  const steps = block(tour, 'const TOUR = [', '\n];');
  assert.match(steps, /^const TOUR = \[\n  \{ el: \(\) => byId\('actbar'\), title: 'The icon bar',/);
  // on a phone only one of the two shows, so each step shows its own part
  assert.match(steps, /showSideBar\(\); return document\.querySelector\('aside'\);/);
  assert.match(steps, /hideSideNarrow\(\); return byId\('detail'\);/);
  assert.match(steps, /showSideBar\(\); return document\.querySelector\('\.launchbar'\);/);
  assert.match(steps, /ctx\.nativeMenu \? document\.querySelector\('\.mainhd \.hdl'\) : byId\('hdmenuBtn'\)/);
  assert.doesNotMatch(steps, /'home'/);
});

test('revealSide: shows the asked side view, saves it, leaves the Board and never hides the side bar', () => {
  const p = fakePage({ saved: '1' });
  p.boardOn = true;
  revealSide('chats');
  assert.equal(sideState.view, 'chats');
  assert.equal(p.store.get('dash-side-view'), 'chats');
  assert.equal(p.classes.has('sidehide'), false);
  assert.equal(p.store.has('dash-side-hide'), false, 'the shown side bar is saved');
  assert.equal(p.leaves, 1, 'the Board closes');
  revealSide('chats');
  assert.equal(p.classes.has('sidehide'), false, 'a second call does not hide the side bar');
  revealSide('plans');
  assert.equal(sideState.view, 'plans');
});

// the global keys over the fake page of fakePage(): every other element of byId() is a closed dummy
function keysOn(page, over = {}) {
  const dummy = { open: false, classList: { contains: () => false } };
  const keydowns = [], calls = [];
  document.addEventListener = (t, f) => { if (t === 'keydown') keydowns.push(f); };
  document.querySelectorAll = () => [];
  document.documentElement = { classList: { add() {} } };
  globalThis.window = {};
  const items = { 'acme/x': { key: 'acme/x', project: 'acme' }, 'solo/q1': { key: 'solo/q1', project: 'solo', kind: 'chat' } };
  const ctx = { byId: (id) => page.els[id] || dummy, chatDraft: {}, chatImgs: {}, PAGE_BOOT: 'demo', chatGroups: () => [], chatsModel: () => ({ conductors: [], chats: [] }),
    openChatRow() {}, openSession() {}, chatAnswered: {}, projScope: '', state: [], plans: [], pcs: [], selected: null,
    find: (k) => items[k], revealInSide: (k) => calls.push(['revealInSide', k]), renderList: () => calls.push(['renderList']),
    scrollToSelected: () => calls.push(['scroll']), revealChatRow: (k) => calls.push(['chatRow', k]),
    tabs: { switchSession() {}, nextSession() {}, closeSession() {}, reopenSession() {}, IS_MAC: true },
    palette: { getTabSw: () => null, tabSwStep() {}, tabSwEnd() {}, paletteOpen: () => false, openSearch() {}, closeSearch() {} }, ...over };
  initPageKeys(ctx);
  let prevented = 0;
  const press = (e) => keydowns.forEach((f) => f({ ctrlKey: false, shiftKey: false, metaKey: false, altKey: false, key: '', code: '',
    target: { closest: () => null }, preventDefault() { prevented++; }, stopPropagation() {}, ...e }));
  return { ctx, calls, press, prevented: () => prevented };
}

test('⇧⌘E shows the open plan in the plan list, the open project chat in Chats, and with nothing open only the side bar', () => {
  const p = fakePage({ saved: '1', view: 'chats' });
  const k = keysOn(p, { selected: 'acme/x' });
  k.press({ metaKey: true, shiftKey: true, code: 'KeyE', key: 'E' });
  assert.equal(sideState.view, 'plans');
  assert.equal(p.classes.has('sidehide'), false);
  assert.deepEqual(k.calls, [['revealInSide', 'acme/x'], ['renderList'], ['scroll']], 'the folds open, then the list draws, then it scrolls');
  k.ctx.selected = 'solo/q1';
  k.calls.length = 0;
  k.press({ metaKey: true, shiftKey: true, code: 'KeyE' });
  assert.equal(sideState.view, 'chats');
  assert.deepEqual(k.calls, [['chatRow', 'solo/q1']]);
  k.ctx.selected = null;
  k.calls.length = 0;
  toggleSideBar();
  k.press({ metaKey: true, shiftKey: true, code: 'KeyE' });
  assert.equal(p.classes.has('sidehide'), false, 'nothing open: the side bar shows');
  assert.equal(sideState.view, 'chats', 'in the view it had');
  assert.deepEqual(k.calls, []);
  k.press({ ctrlKey: true, shiftKey: true, code: 'KeyE' });
  k.press({ metaKey: true, code: 'KeyE' });
  assert.equal(k.prevented(), 3, 'Ctrl+Shift+E (on macOS) and ⌘E are not the key');
  assert.equal(typeof window.dashboard.revealOpen, 'function');
});

test('⌥⌘1 … ⌥⌘4 show Plans, Chats, Ship and Stats; Alt+Shift+1 … 4 on other systems', () => {
  assert.deepEqual(VIEW_KEYS, ['plans', 'chats', 'ship', 'stats']);
  const p = fakePage({ saved: '1' });
  const urls = [];
  globalThis.location = { search: '' };
  globalThis.history = { pushState: (a, b, url) => urls.push(url) };
  const noop = () => {};
  initRouter({ byId: (id) => p.els[id], loadInsights: noop, closeLog: noop, applyView: noop, renderEmptyDetail: noop, readUrl: noop,
    revealInSide: noop, drawScopeBtn: noop, renderList: noop, renderDetail: noop, renderBoard: noop, scrollToSelected: noop });
  const k = keysOn(p);
  k.press({ metaKey: true, altKey: true, code: 'Digit2', key: '™' });
  assert.equal(sideState.view, 'chats');
  assert.equal(p.classes.has('sidehide'), false);
  k.press({ metaKey: true, altKey: true, code: 'Digit2' });
  assert.equal(p.classes.has('sidehide'), false, 'a second press never hides the side bar');
  k.press({ metaKey: true, altKey: true, code: 'Digit1' });
  assert.equal(sideState.view, 'plans');
  k.press({ metaKey: true, altKey: true, shiftKey: true, code: 'Digit2' });
  assert.equal(sideState.view, 'plans', '⌥⇧⌘2 is not the key');
  k.press({ metaKey: true, altKey: true, code: 'Digit4' });
  assert.equal(routerState.pageNow, 'insights');
  k.press({ metaKey: true, altKey: true, code: 'Digit4' });
  assert.deepEqual(urls, ['/insights'], 'a second press on Stats changes nothing');
  k.press({ metaKey: true, altKey: true, code: 'Digit3' });
  assert.equal(routerState.pageNow, 'dashboard');
  assert.deepEqual(urls, ['/insights', '/dashboard']);
  k.press({ altKey: true, shiftKey: true, code: 'Digit4' });
  assert.equal(routerState.pageNow, 'dashboard', 'Alt+Shift+4 is the key only on other systems');
  k.press({ metaKey: true, altKey: true, code: 'Digit5' });
  assert.equal(k.prevented(), 6, 'only 1 … 4');
  assert.equal(typeof window.dashboard.showView, 'function');
});

test('the icon bar hover texts name the keys of the system: ⌘ on macOS, Ctrl and Alt+Shift elsewhere', () => {
  assert.deepEqual(actTitles(true), {
    actPlans: 'Plans (⌥⌘1) · ⌘B: show or hide the side bar · ⇧⌘E: show the open plan or chat',
    pageDash: 'Ship: the plans (⌥⌘3)',
    pageIns: 'Stats: the run log (⌥⌘4)',
    pageGroups: 'Groups: the epics, the merge list and the slots of all groups',
  });
  assert.deepEqual(actTitles(false), {
    actPlans: 'Plans (Alt+Shift+1) · Ctrl+B: show or hide the side bar · Ctrl+Shift+E: show the open plan or chat',
    pageDash: 'Ship: the plans (Alt+Shift+3)',
    pageIns: 'Stats: the run log (Alt+Shift+4)',
    pageGroups: 'Groups: the epics, the merge list and the slots of all groups',
  });
  assert.equal(viewKey(2, true), '⌥⌘2');
  assert.equal(revealKey(false), 'Ctrl+Shift+E');
  // initActivityBar writes the texts of this system on the buttons
  const p = fakePage();
  for (const [id, text] of Object.entries(actTitles())) assert.equal(p.els[id].title, text, id);
  // page.html holds the macOS texts until the script runs
  for (const [id, text] of Object.entries(actTitles(true))) assert.ok(PAGE.includes('id="' + id + '"') && PAGE.includes('title="' + text + '"'), id);
});
