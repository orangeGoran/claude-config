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

const { initPanes, panesApi, panesLoad, panesMerge, tabsInsert, pushedRatio, dockOver } = await import('../page/js/shell/panes.js');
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

test('renderDetail shows an escaped held-resume reason under the limit for stopped plans', async () => {
  const { initPlanDetail, renderDetail } = await import('../features/plans/plan-detail.js');
  const captured = new Error('markup captured');
  let html;
  const root = { set innerHTML(value) { html = value; throw captured; } };
  const view = { root, key: 'demo/a', id: (name) => name };
  const p = { key: 'demo/a', project: 'demo', client: 'demo', file: 'a.md', title: 'A', tags: [], hasPipeline: true,
    run: { limit: 'usage limit', lastEvent: 'stopped' }, resumeHeld: 'held <reason>' };
  initPlanDetail({
    view: {}, find: () => p, detailSig: () => '', markDetailProject() {}, mdState: {}, planIssues() {}, prTab: {},
    localOnly: () => false, outOf: () => 'failed', autoChips: () => '', esc: (s) => String(s).replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    escA: String, planOpen: new Set(), moreOpen: new Set(), STATUSES: [], TAG_SUGGESTIONS: [], projPill: () => '',
    inline: String, filesBtn: () => '', mergedLine: () => '', fastLaneSwitch: () => '',
    panes: { mark() {}, syncChat() {} },
  });
  for (const pr of [null, { url: 'https://example.test/pr/1' }]) {
    p.pr = pr;
    p.live = false;
    await assert.rejects(renderDetail(false, view), (err) => err === captured);
    assert.match(html, /usage limit<\/div>\s*<div class="laststep">auto-resume waits: held &lt;reason&gt;<\/div>/);
    p.live = true;
    await assert.rejects(renderDetail(false, view), (err) => err === captured);
    assert.doesNotMatch(html, /auto-resume waits:/);
  }
});

test('renderDetail says why a ready plan does not start, escaped; a running plan and a plan in line get no such line', async () => {
  const { initPlanDetail, renderDetail } = await import('../features/plans/plan-detail.js');
  const { slotWaiting, slotReason } = await import('../page/js/slot-wait.js');
  const captured = new Error('markup captured');
  let html, p;
  const root = { set innerHTML(value) { html = value; throw captured; } };
  const view = { root, key: 'demo/a', id: (name) => name };
  const base = { key: 'demo/a', project: 'demo', client: 'demo', file: 'a.md', title: 'A', tags: [], hasPipeline: true };
  initPlanDetail({
    view: {}, find: () => p, detailSig: () => '', markDetailProject() {}, mdState: {}, planIssues() {}, prTab: {},
    localOnly: () => false, outOf: () => '', modeOf: () => 'pr', autoChips: () => '', esc: (s) => String(s).replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    escA: String, planOpen: new Set(), moreOpen: new Set(), STATUSES: [], TAG_SUGGESTIONS: [], projPill: () => '',
    inline: String, filesBtn: () => '', mergedLine: () => '', fastLaneSwitch: () => '', slotWaiting, lineWhy: slotReason,
    panes: { mark() {}, syncChat() {} },
  });
  const draw = async (over) => {
    p = { ...base, ...over };
    await assert.rejects(renderDetail(false, view), (err) => err === captured);
    return html;
  };
  const waits = [{ met: true }];
  assert.match(await draw({ waits, pushWait: 'waits for the <push> of a.md' }), /<div class="laststep">not started: waits for the &lt;push&gt; of a\.md<\/div>/);
  assert.match(await draw({ waits, hold: '2026-01-01T00:00:00Z' }), /not started: held by you</);
  assert.match(await draw({ go: { held: 'waits for the PO' } }), /not started: waits for the PO</);
  assert.doesNotMatch(await draw({ waits: [{ met: false }] }), /not started:/, 'its waits are not met');
  assert.doesNotMatch(await draw({ waits, run: { lastEvent: 'x' } }), /not started:/, 'it has a run');
  assert.doesNotMatch(await draw({ waits, launch: { state: 'queued', position: 1 } }), /not started:/, 'the In line button has the reason');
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

// --- the checklist of a group as a tab (shell/ck-tab.js): ck:<group> ---
const { ckTabItem, ckTabKey, isCkKey, ckTabInScope } = await import('../page/js/shell/ck-tab.js');
const CK_STATE = [{ name: 'shop-api', group: 'shop', client: 'Ana Example' }, { name: 'shop-web', group: 'shop' }, { name: 'blog', group: '' }];

test('ck-tab: the key ck:<group> gives a tab item while the group has a project; it is no plan key and the pick shows it', async () => {
  assert.equal(ckTabKey('shop'), 'ck:shop');
  assert.ok(isCkKey('ck:shop') && !isCkKey('shop-api/20261213-plan') && !isCkKey(null));
  assert.deepEqual(ckTabItem('ck:shop', CK_STATE), { key: 'ck:shop', kind: 'ck', ckGroup: 'shop', project: 'shop-api', client: 'Ana Example',
    title: 'shop', slug: 'shop', file: 'Checklist of shop (shop-api, shop-web)' });
  assert.equal(ckTabItem('ck:gone', CK_STATE), undefined, 'a group with no project gives no item');
  assert.equal(ckTabItem('shop-api/a', CK_STATE), undefined);
  assert.equal(ckTabItem('ck:shop', CK_STATE).group, undefined, 'no group field: a chat item with group is a conductor chat');
  assert.ok(ckTabInScope('', 'shop', CK_STATE) && ckTabInScope('group:shop', 'shop', CK_STATE) && ckTabInScope('shop-web', 'shop', CK_STATE));
  assert.ok(!ckTabInScope('blog', 'shop', CK_STATE) && !ckTabInScope('group:other', 'shop', CK_STATE));
  // the state tick keeps the tab before the first state and while its group is gone (its first part is no project)
  globalThis.navigator ??= { platform: 'MacIntel' };
  const { tabsPrune } = await import('../features/tabs/session-tabs.js');
  assert.deepEqual(tabsPrune(['ck:shop', 'shop-api/gone'], () => false, ['shop-api', 'shop-web']), ['ck:shop']);
  // a reload brings the tab back: dash-panes keeps the key
  assert.deepEqual(panesLoad(JSON.stringify({ panes: [{ tabs: ['ck:shop', 'shop-api/a'], sel: 'ck:shop' }] })).panes[0], { tabs: ['ck:shop', 'shop-api/a'], sel: 'ck:shop', preview: null });
});

/** Gives the operations of renderDetail for the checklist tab tests; `log` records the calls. */
function ckDetailOps(log, over = {}) {
  const items = { 'ck:shop': ckTabItem('ck:shop', CK_STATE), 'shop-api/a': { key: 'shop-api/a', project: 'shop-api' } };
  return {
    find: (k) => items[k], detailSig: (k) => 'sig:' + k, applyView() {}, routerState: { pageNow: 'dashboard' }, setPage() {},
    scopeOpenSwitch: () => null, scopeSet: (v) => log.push('scope ' + v), syncUrl() {}, paintMergedCard() {}, renderEmptyDetail: () => log.push('empty'),
    tabsPreview: (t) => ({ tabs: t, preview: null }), tabsOpen: (t, k) => (t.includes(k) ? t : [...t, k]), scopeHas: () => true,
    saveTabs: () => log.push('saveTabs'), touchTab() {}, drawSessionTabs() {}, markDetailProject() {}, drawHdTabs() {},
    syncChat: (p) => log.push('syncChat ' + (p && p.key)), renderChecklist: (byUser) => log.push('renderChecklist ' + byUser),
    state: CK_STATE, projScope: '', scopeKey: null, sessionTabs: [], previewTab: null, tabPreviewNext: false, ...over,
  };
}

test('ck-tab: the focused pane draws the sprints tab, adds the tab, picks the group and hides the pane chat', async () => {
  const { initPlanDetail, renderDetail } = await import('../features/plans/plan-detail.js');
  fakePage();
  const root = new El('pdetail'), v = viewBind(root), log = [];
  const ops = ckDetailOps(log, { view: v, selected: 'ck:shop', projScope: 'blog', panes: { owner: () => null, mark() {} } });
  initPlanDetail(ops);
  await renderDetail(true, v);
  assert.ok(root.firstElementChild?.cls.has('ckmain'), 'the checklist draws into the view of the pane');
  assert.equal(ops.checkGroup, 'shop', 'renderChecklist paints the group of the tab');
  assert.deepEqual(ops.sessionTabs, ['ck:shop'], 'the checklist is a tab of the focused pane');
  assert.ok(log.includes('scope group:shop'), 'a pick outside the group becomes the group, as showChecklist does');
  assert.equal(log.filter((x) => x.startsWith('renderChecklist')).at(-1), 'renderChecklist true', 'the owner opened it: a new answer paints');
  assert.ok(log.includes('syncChat null'), 'the pane chat hides: the conductor chat is in the conductor dock');
  assert.ok(!log.some((x) => x.startsWith('syncChat ck:')), 'the tab item itself gets no chat');
  // the same tab again (a second open, a state tick): the drawing stays, the tab list stays the same
  root.firstElementChild.html = 'tickets';
  await renderDetail(false, v);
  assert.equal(root.firstElementChild.html, 'tickets', 'the last drawing stays while the answer loads');
  assert.deepEqual(ops.sessionTabs, ['ck:shop'], 'a second open adds no second tab');
  assert.equal(log.at(-1), 'renderChecklist false');
});

test('ck-tab: 4A: a checklist tab of the other pane opens there', async () => {
  const { initPlanDetail, renderDetail } = await import('../features/plans/plan-detail.js');
  fakePage();
  const v = viewBind(new El('pdetail')), log = [], other = { name: 'pane 2' };
  initPlanDetail(ckDetailOps(log, { view: v, selected: 'ck:shop',
    panes: { owner: (k) => (k === 'ck:shop' ? other : null), open: (pn, k) => log.push('open ' + pn.name + ' ' + k), mark() {} } }));
  await renderDetail(true, v);
  assert.deepEqual(log, ['open pane 2 ck:shop']);
});

test('ck-tab: a pane without the focus keeps its last sprints drawing and has no chat', async () => {
  const { initPlanDetail, renderDetail } = await import('../features/plans/plan-detail.js');
  fakePage();
  const root = new El('pdetail'), other = viewBind(root), log = [], bound = [];
  root.innerHTML = '<div class="ckmain"></div>';
  root.firstElementChild.html = 'sprint cards';
  other.focus = false; other.key = 'ck:shop';
  initPlanDetail(ckDetailOps(log, { view: viewBind(new El('pdetail')), selected: 'shop-api/a',
    panes: { owner: () => null, mark() {}, syncChat: (vw, c) => bound.push([vw, c]) } }));
  await renderDetail(false, other);
  assert.equal(root.firstElementChild.html, 'sprint cards', 'the drawing stays');
  assert.deepEqual(bound, [[other, null]], 'no chat in that pane: the conductor chat is in the conductor dock');
  assert.ok(!log.some((x) => x.startsWith('renderChecklist')), 'no paint into the focused pane');
});

test('ck-tab: the focus on a pane with a sprints tab paints its changed answer; the tab is pinned and stays in its pane', async () => {
  const page = fakePage();
  const ck = ckTabItem('ck:shop', CK_STATE);
  const { g, ctx, calls } = fakeCtx(page, { 'ck:shop': ck, 'shop-api/a': { rev: 1 } });
  const painted = [];
  ctx.renderChecklist = (byUser) => painted.push([ctx.checkGroup, byUser]);
  initPanes(ctx);
  g.sessionTabs = ['shop-api/a', 'ck:shop']; g.selected = 'ck:shop';
  click(page.pane, '.psplit');   // pane 2 has the focus
  press(page.pane);   // back to pane 1, which shows the checklist tab
  assert.deepEqual(painted.at(-1), ['shop', false], 'its group, and only a changed answer (the press still clicks)');
  assert.equal(panesApi.menuMove('ck:shop'), null, 'the tab menu offers no Split right or Move');
  await panesApi.moveOut('ck:shop');
  assert.deepEqual([g.sessionTabs, g.selected], [['shop-api/a', 'ck:shop'], 'ck:shop'], 'the checklist tab stays in its pane');
  assert.ok(panesApi.menuMove('shop-api/a'), 'a plan tab can still move');
});

test('pushedRatio: a chat at its smallest width pushes the pane line right, never left of its start, at most to 0.85', () => {
  // row 1006 px with a 6 px gap: 1000 px to share, so 100 px is a share of 0.1
  assert.equal(pushedRatio(0.5, 0, 1006, 6), 0.5, 'no push keeps the start');
  assert.equal(pushedRatio(0.5, -80, 1006, 6), 0.5, 'a drag back never takes the line left of its start');
  assert.ok(Math.abs(pushedRatio(0.5, 100, 1006, 6) - 0.6) < 1e-9, '100 px more for the left pane');
  assert.equal(pushedRatio(0.5, 5000, 1006, 6), 0.85, 'the right pane keeps its smallest share');
});

test('dockOver: the dock gives room only past the largest share of the left pane, enough for the line to reach the pointer', () => {
  // row from 100 px, 1000 px wide: the line can go to 100 + 0.85 × 1000 = 950 px by itself
  assert.equal(dockOver(900, 100, 1000), 0, 'the panes take the drag');
  assert.equal(dockOver(950, 100, 1000), 0, 'at the largest share');
  // at 1035 px the row must be 1100 px wide: 0.85 × 1100 = 935, 100 + 935 = 1035
  assert.ok(Math.abs(dockOver(1035, 100, 1000) - 100) < 1e-9, 'the dock gives 100 px');
});
