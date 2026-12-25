// Two chats on one page: each chat object keeps its own parts (found by data-c in its root) and its own state.
// Made-up data only (project shop-api, plans refunds and checkout).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc } from '../page/js/text.js';
import * as panel from '../features/chat/panel.js';
import * as stream from '../features/chat/stream.js';
import * as composer from '../features/chat/composer.js';
import * as selected from '../features/pr/selected-lines.js';

const escA = (s) => esc(String(s)).replace(/"/g, '&quot;');
/** A fake element with the fields the chat code reads and writes. */
function el() {
  const e = {
    value: '', innerHTML: '', textContent: '', hidden: true, disabled: false, title: '', className: '', placeholder: '',
    dataset: {}, style: { setProperty() {}, removeProperty() {} }, scrollTop: 0, scrollHeight: 0, clientHeight: 0, offsetWidth: 0,
    children: [], selectionStart: 0, on: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener(t, f) { (e.on[t] ||= []).push(f); },
    querySelector: () => null, querySelectorAll: () => [], insertAdjacentHTML(_, h) { e.innerHTML += h; },
    setSelectionRange() {}, focus() { e.focused = true; }, setAttribute() {}, closest: () => e, remove() {},
    contains: () => false, getBoundingClientRect: () => ({ left: 0, right: 0 }),
  };
  return e;
}
/** A fake chat root: querySelector('[data-c="x"]') gives the part x of this root only. */
function root() {
  const r = el(), parts = {};
  r.parts = parts;
  r.querySelector = (sel) => { const m = /data-c="([^"]+)"/.exec(sel); return m ? (parts[m[1]] ||= el()) : null; };
  return r;
}
const streams = [];
globalThis.EventSource = class { constructor(url) { this.url = url; this.on = {}; this.closed = 0; streams.push(this); } addEventListener(t, f) { this.on[t] = f; } close() { this.closed++; } };
globalThis.ResizeObserver = class { observe() {} };
const docOn = {};
globalThis.document = { addEventListener(t, f) { docOn[t] = f; }, querySelector: () => null, documentElement: { style: { setProperty() {}, removeProperty() {} }, clientWidth: 1440 }, body: { classList: { add() {}, remove() {} }, style: { setProperty() {} } } };
globalThis.window = globalThis.window || { innerWidth: 1440, getSelection: () => null };
// one answer that fits both the meta load and the history load of a new chat
globalThis.fetch = async () => ({ json: async () => ({ ok: true, models: [], commands: [], session: 's0', first: 0, total: 0, items: [] }) });

const pageEls = {};
const byId = (id) => (pageEls[id] ||= el());
const posts = [];
const plans = { 'shop-api/refunds': { key: 'shop-api/refunds', project: 'shop-api', slug: 'refunds', file: 'refunds.md', sessions: ['s1'] },
  'shop-api/checkout': { key: 'shop-api/checkout', project: 'shop-api', slug: 'checkout', file: 'checkout.md', sessions: ['s2'] } };
const chatDraft = {}, chatImgs = {}, prData = {}, prDiff = {};
const ctx = {
  ch: null, selected: null, chatW: 0, chatMode: 'default', chatHist: {}, state: [], plans: [], wts: [],
  EVENTS_HEAD: '[events]', find: (k) => plans[k], byId, chatAnswered: new Set(), markAnswered() {}, renderList() {}, renderChatSide() {},
  escA, esc, projPill: (p) => esc(p), CHAT_MODES: [['default', 'Ask'], ['acceptEdits', 'Edit']], chatDraft, chatImgs, prData, prDiff,
  chatMetas: {}, chatMetaKey: (p) => p.project, post: async (url, b) => { posts.push({ url, b }); return { ok: true }; },
  chatJump() {}, keyOfPrLink: () => null, keepTab() {}, openSession() {}, copyText: async () => true,
  jumpToBottom() {}, pinLastAsk() {}, keepReadingPlace() {}, localSoon() {}, loadPr: async () => {},
  mdState: { issues: '' }, md: (t) => esc(t), mdLive: (t) => esc(t), isEventMsg: () => false, localOnly: () => false,
  stopIfNotReady: () => false, setReady() {}, clearHint() {}, Boolean,
};
// the stream, panel and composer read their partners from the same operations object, as main.js gives them
Object.assign(ctx, {
  chatLoad: stream.chatLoad, chatState: stream.chatState, paintLive: stream.paintLive, chatSendMsg: stream.chatSendMsg,
  chatMenu: composer.chatMenu, chatKey: composer.chatKey, chatAddImgs: composer.chatAddImgs, paintImgs: composer.paintImgs,
  chatNoPlan: panel.chatNoPlan, chatWho: panel.chatWho, chatQs: panel.chatQs, chatHistPush: panel.chatHistPush,
  paintSend: panel.paintSend, paintContext: panel.paintContext, paintIdle: panel.paintIdle, chatSetMode: panel.chatSetMode,
  paintSync: panel.paintSync, paintSel: selected.paintSel, setChatSel: selected.setChatSel, setChatWidth() {},
  icon: () => '', prFile: {},
});
// the modules start timers at init; the test has no use for them, and a live timer keeps the run open
const realInterval = globalThis.setInterval;
globalThis.setInterval = () => 0;
panel.initChatPanel(ctx);
stream.initChatStream(ctx);
composer.initChatComposer(ctx);
selected.initSelectedLines(ctx);
globalThis.setInterval = realInterval;

const bindTwo = () => {
  for (const c of panel.boundChats()) panel.chatUnbind(c);
  const r1 = root(), r2 = root();
  const c1 = panel.chatBind(plans['shop-api/refunds'], r1), c2 = panel.chatBind(plans['shop-api/checkout'], r2);
  return { c1, c2, r1, r2 };
};

test('chatBind gives each chat its own root, parts and state, and boundChats() lists both', () => {
  const { c1, c2, r1, r2 } = bindTwo();
  assert.equal(c1.$('cin'), r1.parts.cin);
  assert.equal(c2.$('cin'), r2.parts.cin);
  assert.notEqual(c1.$('cin'), c2.$('cin'));
  assert.notEqual(c1.hist, c2.hist);
  assert.notEqual(c1.menu, c2.menu);
  assert.deepEqual(panel.boundChats(), [c1, c2]);
  assert.match(r1.innerHTML, /data-c="cin"/);
  assert.doesNotMatch(r1.innerHTML, /id="(cin|clog|citems|cwaits|cmenu)"/);
});

test('the all-groups chat pill explains that it passes owner messages to conductors', () => {
  const r = root();
  const c = panel.chatBind({ key: 'all:groups/global', all: true, slug: 'global' }, r);
  assert.match(r.innerHTML, /title="The chat for all project groups\. It reads, and passes your messages to the conductors\.">[^]*?All groups<\/span>/);
  panel.chatUnbind(c);
});

test('the / and @ menu of one chat does not touch the other chat', () => {
  const { c1, c2 } = bindTwo();
  ctx.chatMetas['shop-api'] = { models: [], commands: [{ name: 'plan' }] };
  prDiff[c2.key] = { files: [{ path: 'src/refunds/refund.ts' }] };
  c1.$('cin').value = '/pl'; c1.$('cin').selectionStart = 3;
  c2.$('cin').value = '@ref'; c2.$('cin').selectionStart = 4;
  composer.chatMenu(c1);
  composer.chatMenu(c2);
  assert.match(c1.$('cmenu').innerHTML, /\/plan/);
  assert.match(c2.$('cmenu').innerHTML, /refund\.ts/);
  composer.chatMenuUse(c2, 0);
  assert.equal(c2.$('cin').value, '@src/refunds/refund.ts ');
  assert.equal(chatDraft[c2.key], '@src/refunds/refund.ts ');
  assert.equal(c1.$('cin').value, '/pl');
  assert.equal(chatDraft[c1.key], undefined);
});

test('a sent message ends the history step of its own chat only', () => {
  const { c1, c2 } = bindTwo();
  c1.hist.at = 2; c2.hist.at = 1;
  panel.chatHistPush(c2, 'Ana Example asks for a refund test');
  assert.equal(c2.hist.at, -1);
  assert.equal(c1.hist.at, 2);
  assert.deepEqual(ctx.chatHist[c2.key], ['Ana Example asks for a refund test']);
});

test('chatSendMsg sends the text and the selected lines of its own chat', async () => {
  const { c1, c2 } = bindTwo();
  c1.sel = { from: 'dom', side: 'plan', file: 'refunds.md', text: 'step 3' };
  c1.$('cin').value = 'first chat text';
  c2.$('cin').value = 'second chat text';
  posts.length = 0;
  await stream.chatSendMsg(c2);
  const send = posts.find((x) => x.url === '/api/chat/send');
  assert.equal(send.b.text, 'second chat text');
  assert.equal(send.b.slug, 'checkout');
  assert.equal(send.b.selection, null);
  assert.equal(c1.$('cin').value, 'first chat text');
  assert.equal(c1.sel.text, 'step 3');
  posts.length = 0;
  await stream.chatSendMsg(c1);
  const send1 = posts.find((x) => x.url === '/api/chat/send');
  assert.equal(send1.b.selection.text, 'step 3');
  assert.equal(c1.sel, null, 'a sent selection is cleared');
});

test('the text of an empty chat hides while the first sent message waits, and shows again without it', () => {
  const { c1 } = bindTwo();
  const none = el();
  none.hidden = false;
  c1.$('citems').querySelector = (sel) => (sel === '.askempty' ? none : null);
  c1.sent = [{ ok: false, text: 'Ana Example asks a question' }];
  stream.paintLive(c1);
  assert.equal(none.hidden, true);
  c1.sent = [];
  stream.paintLive(c1);
  assert.equal(none.hidden, false);
});

test('a step box tick (stay) keeps the place of the log; a typed message goes to the end', async () => {
  const { c1 } = bindTwo();
  const L = c1.$('clog');
  L.scrollHeight = 3000; L.clientHeight = 500; L.scrollTop = 400; c1.follow = true;
  await stream.chatSendMsg(c1, '2 done', undefined, undefined, { stay: true });
  assert.equal(L.scrollTop, 400, 'the log stays at the ticked step');
  assert.equal(c1.follow, false, 'the answer does not pull the log to the end');
  c1.$('cin').value = 'Ana Example asks a question';
  await stream.chatSendMsg(c1);
  assert.equal(L.scrollTop, 3000);
  assert.equal(c1.follow, true);
});

test('a history answer for a chat that left the page is dropped', async () => {
  const { c1, c2 } = bindTwo();
  await new Promise((r) => setTimeout(r, 5));   // the first loads that chatBind() started end first
  let release;
  const wait = new Promise((r) => { release = r; });
  const keep = globalThis.fetch;
  globalThis.fetch = async () => { await wait; return { json: async () => ({ session: 's9', first: 0, total: 1, items: [{ i: 0, k: 'agent', text: 'refund done' }] }) }; };
  const p1 = stream.chatLoad(c1, 'init'), p2 = stream.chatLoad(c2, 'init');
  panel.chatUnbind(c1);
  release();
  await Promise.all([p1, p2]);
  globalThis.fetch = keep;
  assert.doesNotMatch(c1.$('citems').innerHTML, /refund done/);
  assert.match(c2.$('citems').innerHTML, /refund done/);
});

test('paintSync() with no chat paints the status line of every bound chat', () => {
  const { c1, c2 } = bindTwo();
  for (const k of [c1.key, c2.key]) {
    plans[k].pr = { number: 7, state: 'OPEN', base: 'main' };
    prData[k] = { state: 'OPEN', behindBy: 2, baseRefName: 'main', from: JSON.stringify(plans[k].pr) };
  }
  panel.paintSync();
  assert.equal(c1.$('csyncl').hidden, false);
  assert.equal(c2.$('csyncl').hidden, false);
  assert.match(c2.$('csynctx').textContent, /2 commits behind/);
  for (const k of [c1.key, c2.key]) { delete plans[k].pr; delete prData[k]; }
});

test('refresh makes a new chat object in the same root; the old one stops once and the focus follows', () => {
  const { c1, c2, r1 } = bindTwo();
  ctx.ch = c1;
  c1.sel = { from: 'dom', side: 'text', file: '', text: 'keep me' };
  const oldStream = c1.es;
  const n = panel.chatRebind(c1);
  assert.equal(c1.live, false);
  assert.equal(oldStream.closed, 1);
  assert.equal(n.root, r1);
  assert.equal(ctx.ch, n);
  assert.equal(n.sel.text, 'keep me');
  assert.deepEqual(panel.boundChats(), [c2, n]);
  panel.chatRebind(c1);   // a second click on the old object does nothing
  assert.equal(oldStream.closed, 1);
  assert.deepEqual(panel.boundChats(), [c2, n]);
  ctx.ch = null;
});

test('the selection chip of one chat clears only that chat, and a selection made in a chat that left goes nowhere', async () => {
  const { c1, c2 } = bindTwo();
  ctx.ch = c1;
  selected.setChatSel({ from: 'dom', side: 'text', file: '', text: 'refund rule' });
  assert.equal(c1.sel.text, 'refund rule');
  assert.equal(c2.sel, null);
  assert.match(c1.$('csel').innerHTML, /data-c="cselx"/);
  selected.setChatSel({ from: 'dom', side: 'text', file: '', text: 'checkout rule' }, c2);
  c2.$('cselx').on.click[0]({ stopPropagation() {} });
  assert.equal(c2.sel, null);
  assert.equal(c1.sel.text, 'refund rule');
  // a mouse up in the plan of chat 1, then chat 1 leaves the page before the deferred read runs
  const keepSel = window.getSelection;
  window.getSelection = () => ({ toString: () => 'late text', anchorNode: null });
  c1.sel = null;
  docOn.mouseup({ target: { closest: (s) => (s === '#detail' ? {} : null) } });
  panel.chatUnbind(c1);
  ctx.ch = c2;
  await new Promise((r) => setTimeout(r, 5));
  window.getSelection = keepSel;
  assert.equal(c1.sel, null);
  assert.equal(c2.sel, null);
  // no chat on screen: a Monaco selection does nothing and does not throw
  ctx.ch = null;
  selected.chatPickFromEditor(null, 'new', 'a.ts', { isEmpty: () => true });
});

test('a mode that one chat reports does not change the mode that another chat sends', async () => {
  const { c1, c2 } = bindTwo();
  ctx.chatMode = 'acceptEdits';
  c1.$('cmode').value = 'acceptEdits';
  c2.$('cmode').value = 'acceptEdits';
  // chat 2 reports "Ask before edits" (for example, its Plan mode ended)
  stream.chatState(c2, { mode: 'default', model: 'default' });
  assert.equal(c2.$('cmode').value, 'default');
  assert.equal(c1.$('cmode').value, 'acceptEdits');
  assert.equal(ctx.chatMode, 'acceptEdits', 'the page-wide start value of a new chat stays');
  c1.$('cin').value = 'Ana Example checks the refund';
  posts.length = 0;
  await stream.chatSendMsg(c1);
  assert.equal(posts.find((x) => x.url === '/api/chat/send').b.mode, 'acceptEdits');
  c2.$('cin').value = 'second chat';
  posts.length = 0;
  await stream.chatSendMsg(c2);
  assert.equal(posts.find((x) => x.url === '/api/chat/send').b.mode, 'default');
});

test('the short session id copies the full id, and a state event with no change keeps the row', () => {
  const { c1 } = bindTwo();
  const sid = '9051be4c-0000-4000-8000-000000000001';
  stream.chatState(c1, { session: sid, mode: 'default', model: 'default' });
  const W = c1.$('cwho');
  assert.ok(W.innerHTML.includes('<span class="copytip" role="button" tabindex="0" data-copy-tip="' + sid + '"'), W.innerHTML);
  assert.ok(W.innerHTML.includes('>9051be4c</span>'), 'the row shows the first 8 characters');
  W.innerHTML += '<i>tip</i>';
  stream.chatState(c1, { session: sid, mode: 'default', model: 'default' });
  assert.ok(W.innerHTML.endsWith('<i>tip</i>'), 'the same state does not paint the row again, so the Copied! tooltip stays');
});

test('Shift+Tab steps from the mode of its own chat', () => {
  const { c1, c2 } = bindTwo();
  ctx.chatMode = 'acceptEdits';
  c1.$('cmode').value = 'default';
  c2.$('cmode').value = 'acceptEdits';
  posts.length = 0;
  composer.chatKey(c1, { key: 'Tab', shiftKey: true, preventDefault() {} });
  assert.equal(posts.find((x) => x.url === '/api/chat/mode').b.mode, 'acceptEdits');
  assert.equal(c2.$('cmode').value, 'acceptEdits');
});
