// Tests of the 💬 Chats side view (features/chat/chats-side.js): the model, the count, the drawing and the row clicks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chatGroups, chatsModel, chatsCount, initChatsSide, renderChatSide, drawChatsBtn, openChatRow } from './chats-side.js';
import { sideState } from '../../page/js/shell/activity-bar.js';
import { pageCss } from '../../page/styles.mjs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// made-up group: acme and northwind in the group demo-group, solo with no group
const info = (over = {}) => ({
  group: 'demo-group',
  conductor: { on: true, live: true, busy: false, asks: false, ask: null },
  leads: [
    { project: 'acme', lead: 'lead-1', live: true, busy: true, asks: false },
    { project: 'northwind', lead: 'lead-1', live: true, busy: false, asks: true },
    { project: 'acme', lead: 'lead-2', live: true, busy: false, asks: false },
  ],
  sprints: [{ name: 'sprint-7', status: 'active', priority: 1, deadline: '2026-12-20', deadlineText: 'Dec 20', ticketsDone: 3, ticketsTotal: 8, projects: ['acme'] }],
  ...over,
});
const projects = (ci = info()) => [
  { name: 'acme', group: 'demo-group', chatsInfo: ci },
  { name: 'northwind', group: 'demo-group', chatsInfo: ci },
  { name: 'solo' },
];
const pc = (slug, project, over = {}) => ({ key: project + '/' + slug, slug, title: 'Chat ' + slug, project, kind: 'chat', lastActive: '2026-12-11T10:00:00Z', ...over });

test('chatGroups: one chatsInfo per group, in project order; a project with no group gives none', () => {
  const a = info(), b = { ...info(), group: 'other-group' };
  const got = chatGroups([{ name: 'acme', chatsInfo: a }, { name: 'northwind', chatsInfo: a }, { name: 'solo' }, { name: 'x', chatsInfo: b }]);
  assert.deepEqual(got.map((g) => g.group), ['demo-group', 'other-group']);
  assert.deepEqual(chatGroups(null), []);
});

test('chatsModel: the conductor, then all leads and project chats in 💬 Chats; a sprint gives no row', () => {
  const st = projects();
  const m = chatsModel(chatGroups(st), [pc('q1', 'acme'), pc('q2', 'solo', { archived: true })], { projects: st });
  assert.deepEqual(m.conductors.map((r) => [r.key, r.name, r.state, r.sub]), [['group:demo-group/conductor', 'demo-group conductor', 'idle', 'idle']]);
  assert.equal(m.sprints, undefined, 'the model has no sprint group');
  // asks first, then working, then idle (the project chat before the lead chat)
  assert.deepEqual(m.chats.map((r) => r.key), ['lead:northwind/lead-1', 'lead:acme/lead-1', 'acme/q1', 'lead:acme/lead-2']);
  assert.equal(m.chats[0].sub, 'asks you');
  assert.deepEqual(m.archived.map((r) => r.key), ['solo/q2'], 'an archived chat is only in 📦 Archived');
});

test('chatsModel: inside one state, a project chat comes before a lead chat', () => {
  const st = projects(info({ sprints: [], leads: [{ project: 'northwind', lead: 'lead-1', live: true, busy: false, asks: false }] }));
  const m = chatsModel(chatGroups(st), [pc('q1', 'acme', { lastActive: '2026-12-01T10:00:00Z' })], { projects: st });
  assert.deepEqual(m.chats.map((r) => [r.key, r.state]), [['acme/q1', 'idle'], ['lead:northwind/lead-1', 'idle']]);
});

test('chatsModel: the conductor state and its ask text; no conductor gives no row', () => {
  const ask = (c) => chatsModel(chatGroups(projects(info({ conductor: c }))), [], { projects: projects() }).conductors;
  assert.deepEqual(ask({ asks: true, ask: { at: '', text: '\n  Merge PR 12?\nmore' } }).map((r) => [r.state, r.sub]), [['asks', 'asks you: Merge PR 12?']]);
  assert.deepEqual(ask({ asks: true, ask: null }).map((r) => r.sub), ['asks you: a permission']);
  assert.deepEqual(ask({ busy: true }).map((r) => r.state), ['working']);
  assert.deepEqual(ask({ on: false, live: false }).map((r) => r.state), ['off']);
  assert.deepEqual(ask(null), []);
});

test('chatsModel: the project chat states and the sort (state, then newest first)', () => {
  const st = projects();
  const pcs = [
    pc('old', 'solo', { lastActive: '2026-12-01T10:00:00Z' }),
    pc('new', 'solo', { lastActive: '2026-12-10T10:00:00Z' }),
    pc('busy', 'solo', { chatting: true }),
    pc('waits', 'solo', { chatWaits: 1 }),
    pc('done', 'solo'),
  ];
  const m = chatsModel([], pcs, { projects: st, answered: new Set(['solo/done']) });
  assert.deepEqual(m.chats.map((r) => [r.key, r.state]), [['solo/waits', 'asks'], ['solo/busy', 'working'], ['solo/done', 'answered'], ['solo/new', 'idle'], ['solo/old', 'idle']]);
  assert.equal(m.chats[0].sub, 'solo · asks you');
});

test('chatsModel: the project pick; a conductor shows when one project of its group is in the pick', () => {
  const st = projects();
  const pcs = [pc('a', 'acme'), pc('s', 'solo')];
  const solo = chatsModel(chatGroups(st), pcs, { scope: 'solo', projects: st });
  assert.deepEqual([solo.conductors.length, solo.chats.map((r) => r.key)], [0, ['solo/s']]);
  const nw = chatsModel(chatGroups(st), pcs, { scope: 'northwind', projects: st });
  assert.equal(nw.conductors.length, 1, 'the group conductor shows for one project of the group');
  assert.deepEqual(nw.chats.map((r) => r.key), ['lead:northwind/lead-1'], 'the acme chats and leads stay out');
  const grp = chatsModel(chatGroups(st), pcs, { scope: 'group:demo-group', projects: st });
  assert.deepEqual(grp.chats.map((r) => r.key), ['lead:northwind/lead-1', 'lead:acme/lead-1', 'acme/a', 'lead:acme/lead-2']);
});

test('chatsModel: the search matches the title, the project, the group and the ask text', () => {
  const st = projects(info({ conductor: { asks: true, ask: { at: '', text: 'Deploy the invoice fix?' } } }));
  const pcs = [pc('q1', 'solo', { title: 'Invoice export' }), pc('q2', 'solo', { title: 'Login bug', archived: true })];
  const by = (q) => chatsModel(chatGroups(st), pcs, { projects: st, q });
  const inv = by('INVOICE');
  assert.deepEqual([inv.conductors.length, inv.chats.map((r) => r.key)], [1, ['solo/q1']]);
  assert.deepEqual(by('lead-2').chats.map((r) => r.key), ['lead:acme/lead-2'], 'a lead matches by its name');
  assert.deepEqual(by('sprint-7').chats, [], 'a sprint name finds nothing');
  assert.deepEqual(by('login').archived.map((r) => r.key), ['solo/q2']);
  const none = by('zzz');
  assert.deepEqual([none.conductors, none.chats, none.archived].map((l) => l.length), [0, 0, 0]);
});

test('chatsCount: conductors and 💬 Chats rows; 📦 Archived never counts', () => {
  const st = projects(info({ conductor: { asks: true, ask: null } }));
  const m = chatsModel(chatGroups(st), [pc('w', 'solo', { chatWaits: 1 }), pc('b', 'solo', { chatting: true }), pc('x', 'solo', { chatWaits: 1, archived: true })], { projects: st });
  assert.deepEqual(chatsCount(m), { asks: 3, working: 2 }, 'asks: conductor, northwind lead, chat w; working: acme lead-1, chat b');
});

// a small fake page for the drawing and the clicks
function fakeSide({ state = projects(), pcs = [], scope = '', selected = null, answered = new Set() } = {}) {
  const handlers = {};
  const el = (id) => ({ id, value: '', innerHTML: '', textContent: '', className: '', hidden: false, title: '',
    addEventListener: (t, f) => { handlers[id + '.' + t] = f; } });
  const els = Object.fromEntries(['chatsN', 'chatsBtn', 'chatlist', 'chatq', 'chatNew', 'detail'].map((id) => [id, el(id)]));
  const page = { els, handlers, calls: [], selecting: false, ckChat: undefined, ckChatGroup: undefined };
  initChatsSide({
    byId: (id) => els[id], escA: (x) => String(x).replace(/"/g, '&quot;'), selectionIn: () => page.selecting,
    openSession: (k) => page.calls.push(['openSession', k]), openNewSession: () => page.calls.push(['new']),
    showChecklist: (g) => page.calls.push(['showChecklist', g, page.ckChat]),
    chatAnswered: answered, get state() { return state; }, get pcs() { return pcs; }, get projScope() { return scope; }, get selected() { return selected; },
    set ckChat(v) { page.ckChat = v; }, set ckChatGroup(v) { page.ckChatGroup = v; },
  });
  return page;
}
const rowTarget = (dataset) => ({ target: { closest: (q) => (q === '[data-chat-row]' ? { dataset } : null) } });

test('drawChatsBtn: the count follows the pick; red when something asks, blue when only work runs', () => {
  const st = projects();
  let p = fakeSide({ state: st, pcs: [pc('s', 'solo', { chatWaits: 1 })] });
  drawChatsBtn();
  assert.deepEqual([p.els.chatsN.textContent, p.els.chatsN.className, p.els.chatsN.hidden], ['2', 'chip bad', false], 'the northwind lead and the solo chat ask');
  assert.equal(p.els.chatsBtn.title, 'Chats (2), 2 ask you, 1 working · Control+Shift+A: the next one that asks');
  p = fakeSide({ state: st, scope: 'acme' });
  drawChatsBtn();
  assert.deepEqual([p.els.chatsN.textContent, p.els.chatsN.className], ['1', 'chip live'], 'only the busy acme lead in the acme pick');
  p = fakeSide({ state: [{ name: 'solo' }] });
  drawChatsBtn();
  assert.equal(p.els.chatsN.hidden, true, 'no count with nothing to show');
});

test('renderChatSide: draws the list only in the Chats view, keeps a selection and marks the open chat', () => {
  sideState.view = 'plans';
  const p = fakeSide({ pcs: [pc('q1', 'solo'), pc('q2', 'solo', { archived: true })], selected: 'solo/q1' });
  renderChatSide();
  assert.equal(p.els.chatlist.innerHTML, '', 'the plans view draws no chat list');
  sideState.view = 'chats';
  renderChatSide();
  const h = p.els.chatlist.innerHTML;
  assert.ok(h.indexOf('☑ Conductors') >= 0 && h.indexOf('☑ Conductors') < h.indexOf('💬 Chats') && h.indexOf('💬 Chats') < h.indexOf('📦 Archived'), 'the three groups in order');
  assert.doesNotMatch(h, /Sprints|sprint-7|csbar|cslead/, 'no sprint group and no sprint row');
  assert.match(h, /data-key="solo\/q1" [^>]*aria-current="true"/);
  assert.match(h, /class="csrow" data-chat-row data-kind="lead" data-key="lead:acme\/lead-1"/, 'a lead of a sprint project is a plain 💬 Chats row');
  assert.match(h, /data-arch-fold aria-expanded="false"/);
  assert.doesNotMatch(h, /data-key="solo\/q2"/, 'the archived fold starts closed');
  // the fold opens; a search opens it too
  p.handlers['chatlist.click']({ target: { closest: (q) => (q === '[data-arch-fold]' ? {} : null) } });
  assert.match(p.els.chatlist.innerHTML, /data-key="solo\/q2"/);
  // a text selection in the list keeps the old HTML
  p.selecting = true; p.els.chatq.value = 'zzz';
  p.handlers['chatq.input']();
  assert.match(p.els.chatlist.innerHTML, /data-key="solo\/q2"/);
  p.selecting = false;
  p.handlers['chatq.input']();
  assert.match(p.els.chatlist.innerHTML, /No chat matches\./);
  sideState.view = 'plans';
});

test('renderChatSide: a row reads the shared answered Set, so a paint after the chat is read shows it idle (F9)', () => {
  sideState.view = 'chats';
  const answered = new Set(['solo/q1']);
  const p = fakeSide({ pcs: [pc('q1', 'solo')], answered });
  const dot = () => (p.els.chatlist.innerHTML.match(/data-key="solo\/q1"[\s\S]*?class="csdot (\w+)"/) || [])[1];
  renderChatSide();
  assert.equal(dot(), 'answered', 'the agent answered: the row dot says answered');
  // chatBind() in panel.js: markAnswered(key, false) takes the key out of the same Set, then ctx.renderChatSide()
  answered.delete('solo/q1');
  renderChatSide();
  assert.equal(dot(), 'idle', 'after the read the next paint shows the row idle');
  sideState.view = 'plans';
});

test('renderChatSide: a fold click during a search keeps the fold the owner left', () => {
  sideState.view = 'chats';
  const p = fakeSide({ pcs: [pc('q2', 'solo', { archived: true })] });
  const fold = () => p.handlers['chatlist.click']({ target: { closest: (q) => (q === '[data-arch-fold]' ? {} : null) } });
  renderChatSide();
  if (/aria-expanded="true"/.test(p.els.chatlist.innerHTML)) fold();
  assert.doesNotMatch(p.els.chatlist.innerHTML, /data-key="solo\/q2"/, 'the fold is closed');
  p.els.chatq.value = 'q2';
  p.handlers['chatq.input']();
  assert.match(p.els.chatlist.innerHTML, /data-key="solo\/q2"/, 'the search opens the fold');
  fold();
  assert.match(p.els.chatlist.innerHTML, /data-key="solo\/q2"/, 'the click changes nothing while the search is on');
  p.els.chatq.value = '';
  p.handlers['chatq.input']();
  assert.doesNotMatch(p.els.chatlist.innerHTML, /data-key="solo\/q2"/, 'the fold is closed again after the search');
  sideState.view = 'plans';
});

test('renderChatSide: a paint puts the keyboard focus back on the row with the same key', () => {
  sideState.view = 'chats';
  const p = fakeSide({ pcs: [pc('q1', 'solo')] });
  renderChatSide();
  const list = p.els.chatlist, focused = [];
  const old = { dataset: { key: 'solo/q1' }, matches: () => false };
  const fresh = { dataset: { key: 'solo/q1' }, focus: (o) => focused.push(o) };
  list.contains = (x) => x === old;
  list.querySelectorAll = (q) => (q === '[data-chat-row]' ? [{ dataset: { key: 'other' } }, fresh] : []);
  globalThis.document = { activeElement: old };
  try {
    p.els.chatq.value = 'q1';
    p.handlers['chatq.input']();
    assert.deepEqual(focused, [{ preventScroll: true }], 'the new button of the focused row gets the focus');
    globalThis.document = { activeElement: { dataset: { key: 'solo/q1' } } };
    p.els.chatq.value = '';
    p.handlers['chatq.input']();
    assert.equal(focused.length, 1, 'a focus outside the list stays where it is');
  } finally {
    delete globalThis.document;
    sideState.view = 'plans';
  }
});

test('a row click opens its item: the chat as a tab, the conductor and lead in the checklist of the group', () => {
  const p = fakeSide();
  p.handlers['chatlist.click'](rowTarget({ kind: 'chat', key: 'solo/q1' }));
  p.ckChat = 'old';
  p.handlers['chatlist.click'](rowTarget({ kind: 'conductor', key: 'group:demo-group/conductor', group: 'demo-group' }));
  p.handlers['chatlist.click'](rowTarget({ kind: 'lead', key: 'lead:acme/lead-1', group: 'demo-group', project: 'acme', lead: 'lead-1' }));
  assert.deepEqual(p.calls, [
    ['openSession', 'solo/q1'],
    ['showChecklist', 'demo-group', null],
    ['showChecklist', 'demo-group', { project: 'acme', slug: 'lead-1' }],
  ]);
  assert.equal(p.ckChatGroup, 'demo-group');
  p.handlers['chatNew.click']();
  assert.deepEqual(p.calls.at(-1), ['new'], '＋ New opens the new-session sheet');
});

test('openChatRow: the next-ask key opens an item as a row click does (D2)', () => {
  const p = fakeSide();
  openChatRow({ kind: 'chat', key: 'solo/q1', group: '', project: 'solo', lead: '' });
  openChatRow({ kind: 'lead', key: 'lead:acme/lead-2', group: 'demo-group', project: 'acme', lead: 'lead-2' });
  openChatRow(null);
  assert.deepEqual(p.calls, [['openSession', 'solo/q1'], ['showChecklist', 'demo-group', { project: 'acme', slug: 'lead-2' }]]);
  assert.equal(p.ckChatGroup, 'demo-group');
  const side = read('./chats-side.js');
  assert.match(side, /if \(b\) openChatRow\(\{ \.\.\.b\.dataset \}\);/, 'the row click calls the shared export');
});

test('the page: the side view markup, the wiring and the CSS', () => {
  const page = read('../../page/page.html');
  const aside = page.slice(page.indexOf('<aside>'), page.indexOf('</aside>'));
  assert.match(aside, /<div id="chatside" class="chatside">[\s\S]*<button id="chatNew" class="primary"[^>]*>＋ New<\/button>[\s\S]*<input id="chatq" type="search"[\s\S]*<div id="chatlist" role="list" aria-label="Chats"><\/div>/);
  const main = read('../../page/js/main.js');
  assert.match(main, /const \{ initChatsSide = emptyFeature, renderChatSide = emptyFeature, chatGroups = \(\) => \[\] \} = FEATURE_PAGES\.chat \|\| \{\};/);
  // keys.js gets chatGroups from main.js (FEATURE_PAGES, with a fallback of no groups), not by an import of the feature
  assert.match(main, /initKeys\(\{[^\n]*\bchatGroups,/);
  assert.doesNotMatch(read('../../page/js/shell/keys.js'), /from '[^']*chats-side\.js'/);
  assert.match(read('../../page/js/shell/state-poll.js'), /renderChatSide\(\);/);
  assert.match(read('../../page/js/shell/scope-menu.js'), /ctx\.renderBar\(\); ctx\.renderChatSide\(\);/);
  const board = read('../../page/js/ship/board.js');
  const apply = board.slice(board.indexOf('export function applyView('), board.indexOf('export function showBoard('));
  assert.match(apply, /document\.body\.classList\.toggle\('chatmid', !boardOn && find\(selected\)\?\.kind === 'chat'\);/);
  assert.match(apply, /ctx\.renderChatSide\?\.\(\);/);
  // opening an answered chat marks it read and paints the Chats rows at once, not at the next state tick (F9);
  // a text check: chatBind() needs the whole chat DOM, and the run-time paint is proved by the answered-Set test above
  assert.match(read('./panel.js'), /markAnswered\(p\.key, false\); renderList\(\); ctx\.renderChatSide\(\);/);
  assert.match(main, /const chatOperations = \{[\s\S]*?get renderChatSide\(\) \{ return renderChatSide; \}/);
  assert.match(read('../../page/js/shell/keys.js'), /for \(const g of ctx\.chatGroups\(ctx\.state\)\)/, 'appStatus() reads chatGroups(state)');
  const css = pageCss();
  assert.ok(css.includes('body.chatmid #chat { flex:1 1 0; min-height:0; width:auto !important;'));
  assert.ok(css.includes('body.chatmid #toasts, body.chatmid #mergedcard { right:16px; }'));
  assert.ok(css.includes('body.sidechats aside > .sidescroll'));
  assert.match(css, /\.pcback \{/);
  assert.match(read('../index.mjs'), /css: \['panel\.css', 'new-session\.css', 'chats-side\.css'\]/);
});
