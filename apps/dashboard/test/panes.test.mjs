// Split panes 1c (page/js/shell/panes.js): split, focus, close, 4A, save and load, the tick of a pane without the
// focus, and renderDetail into a view without the focus. A small fake DOM stands in for the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// --- a small fake DOM: elements with classes, ids, dataset, listeners and children made from class="…" in innerHTML
class El {
  constructor(cls = '') {
    this.cls = new Set(cls.split(/\s+/).filter(Boolean)); this.attrs = {}; this.dataset = {}; this.kids = []; this.parent = null;
    this.on = {}; this.hidden = false; this.html = ''; this.style = { setProperty() {}, removeProperty() {} };
    const self = this;
    this.classList = {
      add: (...c) => c.forEach((x) => self.cls.add(x)), remove: (...c) => c.forEach((x) => self.cls.delete(x)),
      toggle: (c, on) => { const v = on === undefined ? !self.cls.has(c) : !!on; v ? self.cls.add(c) : self.cls.delete(c); return v; },
      contains: (c) => self.cls.has(c),
    };
  }
  set className(v) { this.cls = new Set(v.split(/\s+/).filter(Boolean)); }
  get id() { return this.attrs.id || ''; }
  set id(v) { this.attrs.id = v; }
  removeAttribute(n) { delete this.attrs[n]; }
  addEventListener(t, f) { (this.on[t] ||= []).push(f); }
  fire(t, e = {}) { for (const f of this.on[t] || []) f({ target: this, ...e }); }
  get innerHTML() { return this.html; }
  set innerHTML(h) {
    this.html = h; this.kids = [];
    for (const m of h.matchAll(/<(\w+)[^>]*? class="([^"]+)"/g)) { const k = new El(m[2]); k.parent = this; this.kids.push(k); }
  }
  get childElementCount() { return this.kids.length; }
  get firstElementChild() { return this.kids[0] || null; }
  all() { return this.kids.flatMap((k) => [k, ...k.all()]); }
  querySelector(sel) { return this.all().find((k) => k.cls.has(sel.slice(1))) || null; }
  closest(sel) { for (let e = this; e; e = e.parent) if (e.cls.has(sel.slice(1))) return e; return null; }
  after(el) { const p = this.parent; el.parent = p; p.kids.splice(p.kids.indexOf(this) + 1, 0, el); }
  remove() { const p = this.parent; if (p) p.kids.splice(p.kids.indexOf(this), 1); this.parent = null; }
  get offsetWidth() { return 0; }
  get nextSibling() { const p = this.parent; return p ? p.kids[p.kids.indexOf(this) + 1] || null : null; }
  get parentElement() { return this.parent; }
}
const PANE1 = '<div class="ptabs"><nav class="stabs"></nav><span class="pbtns"><button class="pbtn psplit"></button><button class="pbtn pclose"></button></span></div>' +
  '<div class="mainrow"><section class="pdetail"></section><div class="csplit pcsplit"></div><section class="pchat"></section></div>';

/** Makes the fake page with pane 1 and gives the page root. */
function fakePage(store = {}) {
  const panesEl = new El('panes'), pane = new El('pane focus');
  pane.parent = panesEl; panesEl.kids.push(pane);
  pane.innerHTML = PANE1;
  for (const k of pane.all()) k.parent = k.parent || pane;
  // the ids of pane 1, as page.html has them
  pane.querySelector('.stabs').id = 'stabs'; pane.querySelector('.pdetail').id = 'detail';
  pane.querySelector('.pcsplit').id = 'csplit'; pane.querySelector('.pchat').id = 'chat';
  globalThis.document = {
    body: new El(), querySelector: (s) => (s === '.pane' ? pane : null), getElementById: (id) => (id === 'panes' ? panesEl : null),
    createElement: () => new El(), addEventListener() {}, hidden: false,
  };
  globalThis.addEventListener = () => {};
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  return { panesEl, pane, store };
}
// fixes the parent links that the fake innerHTML parser makes flat (good enough for closest('.pane'))
const linkKids = (el) => { for (const k of el.kids) { k.parent = el; linkKids(k); } };

const { initPanes, panesApi, panesLoad, panesMerge, tabsInsert } = await import('../page/js/shell/panes.js');
const { viewBind } = await import('../page/js/shell/view.js');

/** Gives the page operations of a fake main.js: the globals live in `g`, and `calls` records the drawing calls. */
function fakeCtx(page, items = {}) {
  linkKids(page.pane);
  const g = { selected: null, sessionTabs: [], previewTab: null, ch: null, view: viewBind(page.pane.querySelector('.pdetail')) };
  const calls = { renderDetail: [], syncChat: [], unbind: [] };
  const ctx = {
    byId: () => null, find: (k) => items[k], icon: (n) => '<i>' + n + '</i>', applyView() {}, syncUrl() {}, renderList() {},
    renderDetail: (load, v = g.view) => { calls.renderDetail.push({ v, key: v === g.view ? g.selected : v.key }); },
    drawSessionTabs() {}, drawHdTabs() {}, saveTabs() {}, tabsPrune: (tabs, known) => tabs.filter(known),
    detailSig: (k, p) => k + ':' + (p ? p.rev : ''), syncChat: (p, pn) => calls.syncChat.push({ p, pn }), chatUnbind: (c) => calls.unbind.push(c),
    boundChats: () => [], watchChat() {}, bindTabStrip() {}, bindChatDivider() {}, state: [{ name: 'shop' }],
    get view() { return g.view; }, set view(v) { g.view = v; }, get selected() { return g.selected; }, set selected(v) { g.selected = v; },
    get sessionTabs() { return g.sessionTabs; }, set sessionTabs(v) { g.sessionTabs = v; }, get previewTab() { return g.previewTab; }, set previewTab(v) { g.previewTab = v; },
    get ch() { return g.ch; }, set ch(v) { g.ch = v; },
  };
  return { g, ctx, calls };
}
/** Gives the pane elements of the page row (the line between two panes is not a pane). */
const paneEls = (page) => page.panesEl.kids.filter((k) => k.cls.has('pane'));
const press = (paneEl) => paneEl.fire('pointerdown');
const click = (paneEl, cls) => paneEl.querySelector(cls).fire('click');

test('panesLoad: one or two panes, no key in two panes, a bad text gives null', () => {
  assert.equal(panesLoad('nope'), null);
  assert.equal(panesLoad('{"panes":[]}'), null);
  const v = panesLoad(JSON.stringify({ panes: [{ tabs: ['shop/a', 'shop/b', 7], sel: 'shop/b', preview: 'shop/x' }, { tabs: ['shop/b', 'shop/c'], sel: 'shop/b' }, { tabs: ['shop/d'] }], focus: 5 }));
  assert.deepEqual(v, { panes: [{ tabs: ['shop/a', 'shop/b'], sel: 'shop/b', preview: null }, { tabs: ['shop/c'], sel: null, preview: null }], focus: 0, ratio: 0.5 });
  assert.deepEqual(panesMerge(['shop/a', 'shop/b'], ['shop/b', 'shop/c']), ['shop/a', 'shop/b', 'shop/c']);
});

test('Split right makes pane 2 and gives it the focus; a press moves the focus back with the globals and the ids', () => {
  const page = fakePage();
  const { g, ctx, calls } = fakeCtx(page);
  initPanes(ctx);
  g.sessionTabs = ['shop/a', 'shop/b']; g.selected = 'shop/a'; g.ch = { key: 'shop/a' };
  const v1 = g.view;
  click(page.pane, '.psplit');
  assert.equal(panesApi.count(), 2);
  const pane2 = paneEls(page)[1];
  assert.ok(pane2.cls.has('focus') && !page.pane.cls.has('focus'), 'pane 2 has the focus line');
  assert.deepEqual([g.selected, g.sessionTabs, g.ch], [null, [], null], 'the globals hold the empty pane 2');
  assert.notEqual(g.view, v1, 'ctx.view is the view of pane 2');
  assert.equal(pane2.querySelector('.pdetail').id, 'detail', 'the ids follow the focus');
  assert.equal(page.pane.querySelector('.pdetail').id, '');
  assert.equal(calls.renderDetail.at(-1).v, g.view, 'Split right draws the new pane');
  assert.ok(page.pane.querySelector('.psplit').hidden && !page.pane.querySelector('.pclose').hidden, 'two panes: × shows, Split right hides');
  // the strips: pane 1 keeps its tabs
  assert.deepEqual(panesApi.strips().map((s) => s.tabs), [['shop/a', 'shop/b'], []]);
  g.sessionTabs = ['shop/c']; g.selected = 'shop/c';
  press(page.pane);
  assert.deepEqual([g.selected, g.sessionTabs, g.ch.key, g.view], ['shop/a', ['shop/a', 'shop/b'], 'shop/a', v1], 'pane 1 gets its globals back');
  assert.equal(page.pane.querySelector('.pchat').id, 'chat');
  assert.deepEqual(panesApi.strips()[1].tabs, ['shop/c'], 'pane 2 keeps its tabs');
});

test('4A: a tab of the other pane opens there, the pane blinks, and the first pane keeps its open plan', () => {
  const page = fakePage();
  const { g, ctx, calls } = fakeCtx(page);
  initPanes(ctx);
  g.sessionTabs = ['shop/a']; g.selected = 'shop/a';
  click(page.pane, '.psplit');
  g.sessionTabs = ['shop/b']; g.selected = 'shop/b';
  press(page.pane);   // pane 1 has the focus, pane 2 has shop/b
  const pane2 = paneEls(page)[1];
  const other = panesApi.owner('shop/b');
  assert.ok(other, 'shop/b lives in pane 2');
  assert.equal(panesApi.owner('shop/a'), null, 'a tab of the focused pane has no other owner');
  g.selected = 'shop/b';   // the caller (a palette row) set the key before renderDetail sent it to pane 2
  panesApi.open(other, 'shop/b', false, 'shop/a');
  assert.ok(pane2.cls.has('focus') && pane2.cls.has('blink'));
  assert.equal(g.selected, 'shop/b');
  assert.equal(calls.renderDetail.at(-1).key, 'shop/b');
  assert.equal(panesApi.strips()[0].sel, 'shop/a', 'pane 1 still shows shop/a');
});

test('× closes a pane: its tabs move to the other pane and its chat leaves the page; the last tab of a pane closes it', () => {
  const page = fakePage();
  const { g, ctx, calls } = fakeCtx(page);
  initPanes(ctx);
  g.sessionTabs = ['shop/a']; g.selected = 'shop/a';
  click(page.pane, '.psplit');
  g.sessionTabs = ['shop/b', 'shop/c']; g.selected = 'shop/b'; g.ch = { key: 'shop/b' };
  press(page.pane);
  const pane2 = paneEls(page)[1];
  click(pane2, '.pclose');
  assert.equal(panesApi.count(), 1);
  assert.deepEqual(g.sessionTabs, ['shop/a', 'shop/b', 'shop/c']);
  assert.equal(calls.unbind.at(-1).key, 'shop/b', 'the chat of the closed pane is unbound');
  assert.ok(!page.panesEl.kids.includes(pane2));
  assert.ok(!page.pane.querySelector('.psplit').hidden, 'one pane: Split right shows again');
  // the last tab of the focused pane closed with two panes open: the pane closes
  click(page.pane, '.psplit');
  g.sessionTabs = [];
  assert.equal(panesApi.closeEmpty(), true);
  assert.equal(panesApi.count(), 1);
  assert.equal(panesApi.closeEmpty(), false, 'one pane never closes');
});

test('the layout is saved as dash-panes and comes back after a reload', () => {
  const store = {};
  let page = fakePage(store);
  let f = fakeCtx(page);
  initPanes(f.ctx);
  f.g.sessionTabs = ['shop/a']; f.g.selected = 'shop/a';
  click(page.pane, '.psplit');
  f.g.sessionTabs = ['shop/b']; f.g.selected = 'shop/b'; f.g.previewTab = 'shop/b';
  panesApi.save();
  assert.deepEqual(JSON.parse(store['dash-panes']), { panes: [{ tabs: ['shop/a'], sel: 'shop/a', preview: null }, { tabs: ['shop/b'], sel: 'shop/b', preview: 'shop/b' }], focus: 1, ratio: 0.5 });
  // a reload: two panes again, pane 2 has the focus and its tabs
  page = fakePage(store);
  f = fakeCtx(page);
  initPanes(f.ctx);
  assert.equal(panesApi.count(), 2);
  assert.deepEqual([f.g.sessionTabs, f.g.selected], [['shop/b'], 'shop/b']);
  assert.deepEqual(panesApi.strips()[0], { S: page.pane.querySelector('.stabs'), tabs: ['shop/a'], sel: 'shop/a', preview: null, focus: false });
  assert.equal(f.calls.renderDetail.length, 0, 'the start draws nothing: the first state draws');
});

test('with no dash-panes, the old dash-tabs stay in pane 1', () => {
  const page = fakePage({});
  const { g, ctx } = fakeCtx(page);
  g.sessionTabs = ['shop/old'];   // initSessionTabs loaded them from dash-tabs
  initPanes(ctx);
  assert.equal(panesApi.count(), 1);
  assert.deepEqual(g.sessionTabs, ['shop/old']);
});

test('the tick draws a pane without the focus from its own key, only when its item changed', () => {
  const page = fakePage();
  const items = { 'shop/a': { key: 'shop/a', rev: 1 }, 'shop/b': { key: 'shop/b', rev: 1 } };
  const { g, ctx, calls } = fakeCtx(page, items);
  initPanes(ctx);
  g.sessionTabs = ['shop/a']; g.selected = 'shop/a';
  click(page.pane, '.psplit');
  g.sessionTabs = ['shop/b']; g.selected = 'shop/b';
  press(page.pane);   // pane 1 (shop/a) has the focus; pane 2 shows shop/b
  calls.renderDetail.length = 0;
  panesApi.tick();
  assert.equal(calls.renderDetail.length, 1);
  const { v, key } = calls.renderDetail[0];
  assert.notEqual(v, g.view, 'the view of pane 2');
  assert.equal(key, 'shop/b', 'its own key, not ctx.selected (shop/a)');
  v.sig = ctx.detailSig('shop/b', items['shop/b']);
  panesApi.tick();
  assert.equal(calls.renderDetail.length, 1, 'no change, no drawing');
  items['shop/b'].rev = 2;
  panesApi.tick();
  assert.equal(calls.renderDetail.length, 2, 'a changed item draws again');
  // a gone tab: the pane shows its empty view
  delete items['shop/b'];
  panesApi.tick();
  assert.deepEqual(panesApi.strips()[1].tabs, []);
  assert.match(v.root.innerHTML, /Open a plan from the list/);
});

test('renderDetail into a view without the focus draws its own key and leaves the URL and the tabs alone', async () => {
  const { initPlanDetail, renderDetail } = await import('../features/plans/plan-detail.js');
  const root = new El('pdetail'), pane = new El('pane'); root.parent = pane; pane.kids.push(root);
  const focusedView = viewBind(new El('pdetail')), other = viewBind(root);
  other.focus = false; other.key = 'shop/chat';
  const drawn = [], urls = [], tabs = [];
  const items = { 'shop/chat': { key: 'shop/chat', kind: 'chat', project: 'shop' }, 'shop/a': { key: 'shop/a', project: 'shop' } };
  initPlanDetail({
    view: focusedView, selected: 'shop/a', find: (k) => items[k], detailSig: (k) => 'sig:' + k, syncUrl: () => urls.push(1), drawSessionTabs: () => tabs.push(1),
    markDetailProject() {}, mdState: {}, planIssues() {}, prTab: {}, localOnly: () => false, renderProjectChatDetail: (p, v) => drawn.push([p.key, v]),
    panes: { owner: () => null, mark() {}, syncChat() {}, empty: (v) => drawn.push(['empty', v]) },
  });
  await renderDetail(false, other);
  assert.deepEqual(drawn, [['shop/chat', other]]);
  assert.equal(other.sig, 'sig:shop/chat');
  assert.deepEqual([urls.length, tabs.length], [0, 0], 'no URL change and no tab add for a pane without the focus');
  other.key = 'shop/gone';
  await renderDetail(false, other);
  assert.deepEqual(drawn.at(-1), ['empty', other], 'a gone item shows the empty view of that pane');
});

test('tabsInsert puts a tab before or after another tab, or at the end', () => {
  assert.deepEqual(tabsInsert(['a', 'b'], 'x', 'a', false), ['x', 'a', 'b']);
  assert.deepEqual(tabsInsert(['a', 'b'], 'x', 'a', true), ['a', 'x', 'b']);
  assert.deepEqual(tabsInsert(['a', 'b'], 'x', null), ['a', 'b', 'x']);
  assert.deepEqual(tabsInsert(['a', 'x', 'b'], 'x', 'b', true), ['a', 'b', 'x'], 'a tab that is there moves');
});

test('tab menu Split right: a new right pane takes the tab; the old pane opens its next tab; the only tab cannot move', async () => {
  const page = fakePage();
  const { g, ctx, calls } = fakeCtx(page, { 'shop/a': { rev: 1 }, 'shop/b': { rev: 1 } });
  initPanes(ctx);
  g.sessionTabs = ['shop/a']; g.selected = 'shop/a';
  assert.equal(panesApi.menuMove('shop/a'), null, 'the only tab of the only pane has no Split right');
  g.sessionTabs = ['shop/a', 'shop/b']; g.selected = 'shop/b'; g.ch = { key: 'shop/b' };
  assert.equal(panesApi.menuMove('shop/b'), 'Split right');
  await panesApi.moveOut('shop/b');
  assert.equal(panesApi.count(), 2);
  const pane2 = paneEls(page)[1];
  assert.ok(pane2.cls.has('focus'), 'the new right pane has the focus');
  assert.deepEqual([g.sessionTabs, g.selected], [['shop/b'], 'shop/b'], 'the tab lives in the new pane only');
  assert.equal(calls.unbind.at(-1).key, 'shop/b', 'the chat of the moved tab left the old pane');
  assert.deepEqual(panesApi.strips().map((x) => [x.tabs, x.sel]), [[['shop/a'], 'shop/a'], [['shop/b'], 'shop/b']]);
  assert.ok(calls.renderDetail.some((c) => c.v !== g.view && c.key === 'shop/a'), 'the old pane draws its next tab');
  assert.equal(calls.renderDetail.filter((c) => c.v === g.view).at(-1).key, 'shop/b', 'the new pane draws the moved tab');
});

test('two panes: Move to the other pane moves the tab; a pane with no tab left closes', async () => {
  const page = fakePage();
  const { g, ctx } = fakeCtx(page, { 'shop/a': { rev: 1 }, 'shop/b': { rev: 1 }, 'shop/c': { rev: 1 } });
  initPanes(ctx);
  g.sessionTabs = ['shop/a', 'shop/b']; g.selected = 'shop/a';
  click(page.pane, '.psplit');
  g.sessionTabs = ['shop/c']; g.selected = 'shop/c';
  press(page.pane);
  assert.equal(panesApi.menuMove('shop/a'), 'Move to the other pane');
  await panesApi.moveOut('shop/a');
  assert.deepEqual([g.sessionTabs, g.selected], [['shop/c', 'shop/a'], 'shop/a'], 'the tab goes to the end of the other pane and opens');
  assert.deepEqual(panesApi.strips().find((x) => !x.focus).tabs, ['shop/b']);
  // the last tab of pane 1 moves: pane 1 closes
  press(paneEls(page)[0]);
  await panesApi.moveOut('shop/b');
  assert.equal(panesApi.count(), 1);
  assert.deepEqual([g.sessionTabs, g.selected], [['shop/c', 'shop/a', 'shop/b'], 'shop/b']);
});

test('the line between two panes shares the width, is saved, and goes with the second pane', () => {
  const store = {};
  const page = fakePage(store);
  const { g, ctx } = fakeCtx(page);
  initPanes(ctx);
  g.sessionTabs = ['shop/a']; g.selected = 'shop/a';
  click(page.pane, '.psplit');
  const gapEl = page.panesEl.kids[1];
  assert.ok(gapEl.cls.has('pgap'), 'the line sits between the panes');
  assert.deepEqual(paneEls(page).map((p) => p.style.flex), ['50 1 0', '50 1 0']);
  gapEl.fire('keydown', { key: 'ArrowRight', preventDefault() {} });
  assert.deepEqual(paneEls(page).map((p) => p.style.flex), ['52 1 0', '48 1 0']);
  assert.equal(JSON.parse(store['dash-panes']).ratio, 0.52, 'the share is saved');
  assert.ok(paneEls(page).every((p) => parseFloat(p.style.flex) >= 1), 'each weight is 1 or more, so a pane left alone fills the row');
  for (let i = 0; i < 30; i++) gapEl.fire('keydown', { key: 'ArrowRight', preventDefault() {} });
  assert.equal(JSON.parse(store['dash-panes']).ratio, 0.85, 'each pane keeps some width');
  gapEl.fire('dblclick');
  assert.equal(JSON.parse(store['dash-panes']).ratio, 0.5, 'double-click: half and half');
  assert.equal(panesLoad(JSON.stringify({ panes: [{ tabs: [] }, { tabs: [] }], ratio: 0.7 })).ratio, 0.7);
  assert.equal(panesLoad(JSON.stringify({ panes: [{ tabs: [] }], ratio: 'x' })).ratio, 0.5);
  click(paneEls(page)[1], '.pclose');
  assert.ok(!page.panesEl.kids.some((k) => k.cls.has('pgap')), 'one pane: no line');
  assert.equal(page.pane.style.flex, '', 'one pane takes the whole row');
});
