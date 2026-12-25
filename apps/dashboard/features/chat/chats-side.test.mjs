// Tests of the 💬 Chats side view (features/chat/chats-side.js): the model, the count, the drawing and the row clicks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chatGroups, chatsModel, chatsCount, initChatsSide, renderChatSide, drawChatsBtn, openChatRow, revealChatRow, shortAge, textSearch, searchDeps } from './chats-side.js';
import { sideState, viewKey, revealKey } from '../../page/js/shell/activity-bar.js';
import { pageCss } from '../../page/styles.mjs';
import { icon } from '../../page/js/icons.js';
import { initPrTabs, chatMid } from '../../page/js/pr/tabs.js';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// the text search gets fake timers and a fake fetch before any test types in #chatq: a timer is recorded, never run by
// itself; a request is recorded with a promise that the test resolves
const net = { timers: [], cleared: [], urls: [], answers: [] };
searchDeps.setTimeout = (f, ms) => { net.timers.push({ f, ms }); return net.timers.length; };
searchDeps.clearTimeout = (id) => { net.cleared.push(id); };
searchDeps.fetch = (url) => { net.urls.push(url); return new Promise((res) => net.answers.push(res)); };
/** Resets the shared text search state and the fake records (shared page state: each test resets it first). */
const resetSearch = () => {
  Object.assign(textSearch, { id: '', seq: 0, timer: null, hits: new Map(), shown: '', composing: false });
  for (const k of Object.keys(net)) net[k].length = 0;
};
/** Runs the waiting timer of the text search (the newest one that is not cleared). */
const fireTimer = () => {
  const id = textSearch.timer;
  assert.ok(id !== null, 'a timer waits');
  net.timers[id - 1].f();
};
/** Answers request i with the hits (or an HTTP status), then lets the promise chain run. */
const answer = async (i, hits, status = 200) => {
  net.answers[i]({ ok: status === 200, status, json: async () => ({ hits }) });
  await new Promise((r) => setImmediate(r));
};
const flush = () => new Promise((r) => setImmediate(r));
resetSearch();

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

test('chatsModel: the conductor, then the project chats and the leads that ask in 💬 Chats; a sprint gives no row', () => {
  const st = projects();
  const m = chatsModel(chatGroups(st), [pc('q1', 'acme'), pc('q2', 'solo', { archived: true })], { projects: st });
  assert.deepEqual(m.conductors.map((r) => [r.key, r.name, r.state, r.sub]), [['group:demo-group/conductor', 'demo-group conductor', 'idle', 'idle']]);
  assert.equal(m.sprints, undefined, 'the model has no sprint group');
  // the project chats first, then the asking leads; the busy and the idle acme leads have no row (the conductor drives them)
  assert.deepEqual(m.chats.map((r) => r.key), ['acme/q1', 'lead:northwind/lead-1']);
  assert.equal(m.chats.find((r) => r.key === 'lead:northwind/lead-1').sub, 'asks you');
  assert.deepEqual(m.archived.map((r) => r.key), ['solo/q2'], 'an archived chat is only in Archived');
});

test('chatsModel: a lead gets a row only while it asks; it comes after the project chats', () => {
  const lead = (over) => projects(info({ sprints: [], leads: [{ project: 'northwind', lead: 'lead-1', live: true, busy: false, asks: false, ...over }] }));
  const rows = (st) => chatsModel(chatGroups(st), [pc('q1', 'acme', { lastActive: '2026-12-01T10:00:00Z' })], { projects: st }).chats.map((r) => [r.key, r.state]);
  assert.deepEqual(rows(lead({})), [['acme/q1', 'idle']], 'an idle lead has no row');
  assert.deepEqual(rows(lead({ busy: true })), [['acme/q1', 'idle']], 'a working lead has no row');
  assert.deepEqual(rows(lead({ busy: true, asks: true })), [['acme/q1', 'idle'], ['lead:northwind/lead-1', 'asks']], 'an asking lead has a row');
});

test('chatsModel: the conductor state and its ask text; no conductor gives no row', () => {
  const ask = (c) => chatsModel(chatGroups(projects(info({ conductor: c }))), [], { projects: projects() }).conductors;
  assert.deepEqual(ask({ asks: true, ask: { at: '', text: '\n  Merge PR 12?\nmore' } }).map((r) => [r.state, r.sub]), [['asks', 'asks you: a permission']], 'a permission ask wins');
  assert.deepEqual(ask({ asks: true, ask: null }).map((r) => r.sub), ['asks you: a permission']);
  assert.deepEqual(ask({ on: true, ask: { at: '', text: '\n  #273 runs.\nmore' } }).map((r) => [r.state, r.sub, r.unread]), [['idle', '#273 runs.', 0]],
    'a message to you is no ask: the row shows its first line');
  assert.deepEqual(ask({ busy: true }).map((r) => r.state), ['working']);
  assert.deepEqual(ask({ on: false, live: false }).map((r) => r.state), ['off']);
  assert.deepEqual(ask(null), []);
});

test('chatsModel: the project chat states and the sort (newest created first; the state and the last activity never move a row)', () => {
  const st = projects();
  const pcs = [
    pc('old', 'solo', { createdAt: '2026-12-01T10:00:00Z', lastActive: '2026-12-12T10:00:00Z' }),
    pc('new', 'solo', { createdAt: '2026-12-10T10:00:00Z', lastActive: '2026-12-10T11:00:00Z' }),
    pc('busy', 'solo', { createdAt: '2026-12-05T10:00:00Z', chatting: true }),
    pc('waits', 'solo', { createdAt: '2026-12-03T10:00:00Z', chatWaits: 1 }),
    pc('done', 'solo', { createdAt: '2026-12-08T10:00:00Z' }),
  ];
  const m = chatsModel([], pcs, { projects: st, answered: new Set(['solo/done']) });
  assert.deepEqual(m.chats.map((r) => [r.key, r.state]), [['solo/new', 'idle'], ['solo/done', 'answered'], ['solo/busy', 'working'], ['solo/waits', 'asks'], ['solo/old', 'idle']]);
  assert.equal(m.chats.find((r) => r.key === 'solo/waits').sub, 'solo · asks you');
  // the asking leads come after the project chats
  const g = chatsModel(chatGroups(st), [pc('x', 'acme', { createdAt: '2026-12-01T10:00:00Z', chatWaits: 1 })], { projects: st });
  assert.deepEqual(g.chats.map((r) => r.key), ['acme/x', 'lead:northwind/lead-1'], 'an asking lead does not jump up');
  const a = chatsModel([], [pc('a1', 'solo', { archived: true, createdAt: '2026-12-01T10:00:00Z', lastActive: '2026-12-12T10:00:00Z' }), pc('a2', 'solo', { archived: true, createdAt: '2026-12-02T10:00:00Z' })], { projects: st });
  assert.deepEqual(a.archived.map((r) => r.key), ['solo/a2', 'solo/a1'], 'archived: newest created first');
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
  assert.deepEqual(grp.chats.map((r) => r.key), ['acme/a', 'lead:northwind/lead-1']);
});

test('chatsModel: a chat with a model title shows it and a search finds the first message line too', () => {
  const st = projects();
  const pcs = [pc('q1', 'solo', { title: 'Stacked plans do not start', asked: 'it seems like stacking/chain is still not working' }),
    pc('q2', 'solo', { title: 'Same text', asked: 'Same text' })];
  const by = (q) => chatsModel(chatGroups(st), pcs, { projects: st, q });
  const r = by('').chats.find((x) => x.key === 'solo/q1');
  assert.deepEqual([r.name, r.asked], ['Stacked plans do not start', 'it seems like stacking/chain is still not working']);
  assert.deepEqual(by('chain').chats.map((x) => x.key), ['solo/q1'], 'the first message line matches');
  assert.deepEqual(by('do not start').chats.map((x) => x.key), ['solo/q1'], 'the model title matches');
  assert.equal(by('').chats.find((x) => x.key === 'solo/q2').asked, '', 'a first line equal to the title gives no asked text');
});

test('the state poll keeps the server text of asked on a project chat (a true there broke escA in the row)', () => {
  const src = read('../../page/js/shell/state-poll.js');
  const pcsMap = src.slice(src.indexOf('ctx.pcs = '), src.indexOf('.sort(byLastActive)'));
  assert.ok(pcsMap.includes('...c,'), 'the mapping spreads the server chat');
  assert.doesNotMatch(pcsMap, /\basked:/, 'no field after the spread overwrites asked');
});

test('chatsModel: the search matches the title, the project, the group and the ask text', () => {
  const st = projects(info({ conductor: { asks: true, ask: { at: '', text: 'Deploy the invoice fix?' } } }));
  const pcs = [pc('q1', 'solo', { title: 'Invoice export' }), pc('q2', 'solo', { title: 'Login bug', archived: true })];
  const by = (q) => chatsModel(chatGroups(st), pcs, { projects: st, q });
  const inv = by('INVOICE');
  assert.deepEqual([inv.conductors.length, inv.chats.map((r) => r.key)], [1, ['solo/q1']]);
  assert.deepEqual(by('northwind lead').chats.map((r) => r.key), ['lead:northwind/lead-1'], 'a lead matches by its name');
  assert.deepEqual(by('lead-2').chats, [], 'a lead that does not ask has no row to find');
  assert.deepEqual(by('sprint-7').chats, [], 'a sprint name finds nothing');
  assert.deepEqual(by('login').archived.map((r) => r.key), ['solo/q2']);
  const none = by('zzz');
  assert.deepEqual([none.conductors, none.chats, none.archived].map((l) => l.length), [0, 0, 0]);
});

test('chatsModel: the search finds a project chat by its session id or its slug, also an archived one', () => {
  const pcs = [pc('chat-20261201-100000', 'solo', { ids: ['3cf49154-0000-4000-8000-000000000001'] }),
    pc('chat-20261202-100000', 'solo', { archived: true, ids: ['9ab00000-0000-4000-8000-000000000002', '9ab00000-0000-4000-8000-000000000003'] })];
  const by = (q) => chatsModel([], pcs, { projects: projects(), q });
  assert.deepEqual(by('3CF49154-0000-4000-8000-000000000001').chats.map((r) => r.key), ['solo/chat-20261201-100000'], 'the whole id, any case');
  assert.deepEqual(by('9ab00000-0000-4000-8000-000000000003').archived.map((r) => r.key), ['solo/chat-20261202-100000'], 'an older session of the chat');
  assert.deepEqual(by('chat-20261201').chats.map((r) => r.key), ['solo/chat-20261201-100000'], 'the slug');
});

test('chatsCount: conductors and 💬 Chats rows; Archived never counts', () => {
  const st = projects(info({ conductor: { asks: true, ask: null } }));
  const m = chatsModel(chatGroups(st), [pc('w', 'solo', { chatWaits: 1 }), pc('b', 'solo', { chatting: true }), pc('x', 'solo', { chatWaits: 1, archived: true })], { projects: st });
  assert.deepEqual(chatsCount(m), { asks: 3, unread: 0, working: 1 }, 'asks: conductor, northwind lead, chat w; working: chat b only (the busy acme lead works in the background)');
  // unread: the chats with answers not read yet; a chat that asks counts once, as an ask; an archived one never
  const pcs = [pc('u', 'solo'), pc('v', 'solo'), pc('w', 'solo', { chatWaits: 1 }), pc('x', 'solo', { archived: true })];
  const answered = new Set(['solo/u', 'solo/v', 'solo/w', 'solo/x']);
  const u = chatsModel([], pcs, { projects: [{ name: 'solo' }], answered, unread: new Map([['solo/u', 3]]) });
  assert.deepEqual(u.chats.map((r) => [r.key, r.unread]), [['solo/u', 3], ['solo/v', 1], ['solo/w', 1]], 'a missing count is 1');
  assert.deepEqual(chatsCount(u), { asks: 1, unread: 2, working: 0 });
});

// a small fake page for the drawing and the clicks
function fakeSide({ state = projects(), pcs = [], scope = '', selected = null, answered = new Set(), unread = new Map(), openChatKey = null } = {}) {
  const handlers = {};
  const el = (id) => ({ id, value: '', innerHTML: '', textContent: '', className: '', hidden: false, title: '',
    addEventListener: (t, f) => { handlers[id + '.' + t] = f; } });
  const els = Object.fromEntries(['chatsN', 'chatsBusy', 'chatsBtn', 'chatlist', 'chatq', 'chatNew', 'chatRead', 'detail'].map((id) => [id, el(id)]));
  const page = { els, handlers, calls: [], selecting: false, ckChat: undefined, ckChatGroup: undefined, openChatKey };
  initChatsSide({
    byId: (id) => els[id], escA: (x) => String(x).replace(/"/g, '&quot;'), selectionIn: () => page.selecting,
    openSession: (k) => page.calls.push(['openSession', k]), openNewSession: () => page.calls.push(['new']),
    showChecklist: (g) => page.calls.push(['showChecklist', g, page.ckChat]), showAllChat: () => page.calls.push(['showAllChat']),
    chatAnswered: answered, chatUnread: unread, unreadChanged: () => page.calls.push(['changed']),
    markUnread: (k, on) => { page.calls.push(['markUnread', k, on]); if (on) { answered.add(k); unread.set(k, 1); } else { answered.delete(k); unread.delete(k); } },
    markAnswered: (k, on) => { page.calls.push(['markAnswered', k, on]); if (on) { answered.add(k); unread.set(k, (unread.get(k) || 0) + 1); } },
    get openChatKey() { return page.openChatKey; },
    get state() { return state; }, get pcs() { return pcs; }, get projScope() { return scope; }, get selected() { return selected; },
    set ckChat(v) { page.ckChat = v; }, set ckChatGroup(v) { page.ckChatGroup = v; },
    find: (k) => pcs.find((c) => c.key === k),
    post: async (url, data) => { page.calls.push(['post', url, data]); return { ok: true }; },
    closeSession: (k) => page.calls.push(['close', k]), refresh: async () => page.calls.push(['refresh']),
  });
  return page;
}
const rowTarget = (dataset) => ({ target: { closest: (q) => (q === '[data-chat-row]' ? { dataset } : null) } });

test('drawChatsBtn: the count is the rows that need you, in the pick; red when something asks; work does not count', () => {
  const st = projects();
  let p = fakeSide({ state: st, pcs: [pc('s', 'solo', { chatWaits: 1 }), pc('b', 'solo', { chatting: true })] });
  drawChatsBtn();
  assert.deepEqual([p.els.chatsN.textContent, p.els.chatsN.className, p.els.chatsN.hidden], ['2', 'chip bad', false], 'the northwind lead and the solo chat ask');
  assert.equal(p.els.chatsBtn.title, 'Chats (' + viewKey(2) + '): 2 ask you · 1 working' + ' · Control+Shift+A: the next one that asks · ' + revealKey() + ': show the open chat');
  assert.equal(p.els.chatRead.hidden, true, 'no unread chat: no Mark all read');
  assert.equal(p.els.chatsBusy.hidden, false, 'a count and the working dots show together');
  p = fakeSide({ state: st, scope: 'acme' });
  drawChatsBtn();
  assert.deepEqual([p.els.chatsN.hidden, p.els.chatsBusy.hidden], [true, true], 'only the busy acme lead in the acme pick: no count, and a lead gives no working dots');
  assert.equal(p.els.chatsBtn.title, 'Chats (' + viewKey(2) + ')' + ' · Control+Shift+A: the next one that asks · ' + revealKey() + ': show the open chat');
  p = fakeSide({ state: [{ name: 'solo' }], pcs: [pc('a', 'solo'), pc('b', 'solo')], answered: new Set(['solo/a', 'solo/b']) });
  drawChatsBtn();
  assert.deepEqual([p.els.chatsN.textContent, p.els.chatsN.className, p.els.chatRead.hidden], ['2', 'chip unread', false], 'two unread chats, in the accent color');
  assert.equal(p.els.chatsBtn.title, 'Chats (' + viewKey(2) + '): 2 unread' + ' · Control+Shift+A: the next one that asks · ' + revealKey() + ': show the open chat');
  p = fakeSide({ state: [{ name: 'solo' }] });
  drawChatsBtn();
  assert.deepEqual([p.els.chatsN.hidden, p.els.chatsBusy.hidden], [true, true], 'no count and no dots with nothing to show');
});

test('renderChatSide: draws the list only in the Chats view, keeps a selection and marks the open chat', () => {
  sideState.view = 'plans';
  const p = fakeSide({ pcs: [pc('q1', 'solo'), pc('q2', 'solo', { archived: true })], selected: 'solo/q1' });
  renderChatSide();
  assert.equal(p.els.chatlist.innerHTML, '', 'the plans view draws no chat list');
  sideState.view = 'chats';
  renderChatSide();
  const h = p.els.chatlist.innerHTML;
  const at = (t) => h.indexOf('class="csgrp' + (t === 'Archived' ? ' csfold' : '') + '"');
  assert.ok(h.indexOf('>Conductors <') >= 0 && h.indexOf('>Conductors <') < h.indexOf('>Chats <') && h.indexOf('>Chats <') < h.indexOf('</svg>Archived <'), 'the three groups in order');
  assert.ok(at('Conductors') >= 0 && at('Archived') > at('Conductors'), 'the heads are section heads');
  assert.doesNotMatch(h, /☑|🧭|💬|📦/, 'line icons, no emoji');
  assert.match(h, /<span class="csic" aria-hidden="true"><svg class="ico csico"/, 'a row icon is an inline SVG');
  assert.doesNotMatch(h, /Sprints|sprint-7|csbar|cslead/, 'no sprint group and no sprint row');
  assert.match(h, /data-key="solo\/q1" [^>]*aria-current="true"/);
  assert.match(h, /class="csrow" data-chat-row data-kind="lead" data-key="lead:northwind\/lead-1"/, 'an asking lead is a plain 💬 Chats row');
  assert.doesNotMatch(h, /data-key="lead:acme\//, 'the busy and the idle leads have no row');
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
  const dot = () => (p.els.chatlist.innerHTML.match(/data-key="solo\/q1"[\s\S]*?class="(csdot \w+|csunread)"/) || [])[1];
  renderChatSide();
  assert.equal(dot(), 'csunread', 'the agent answered: the row shows its unread count');
  // chatBind() in panel.js: markAnswered(key, false) takes the key out of the same Set, then ctx.renderChatSide()
  answered.delete('solo/q1');
  renderChatSide();
  assert.equal(dot(), 'csdot idle', 'after the read the next paint shows the row idle');
  sideState.view = 'plans';
});

test('renderChatSide: a project chat opened from Lead history has the lead icon, a plain project chat the chat icon', () => {
  sideState.view = 'chats';
  const p = fakeSide({ pcs: [pc('q1', 'solo', { fromLead: true }), pc('q3', 'solo')] });
  renderChatSide();
  const iconOf = (key) => (p.els.chatlist.innerHTML.match(new RegExp('data-key="' + key + '"[\\s\\S]*?<span class="csic" aria-hidden="true">([\\s\\S]*?)</span>')) || [])[1];
  assert.equal(iconOf('solo/q1'), icon('lead', 'csico'));
  assert.equal(iconOf('solo/q3'), icon('chat', 'csico'));
  // a past lead session opened only to read (no message sent yet) has no row
  const q = fakeSide({ pcs: [pc('q4', 'solo', { fromLead: true, leadRead: true })] });
  renderChatSide();
  assert.doesNotMatch(q.els.chatlist.innerHTML, /data-key="solo\/q4"/);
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

test('the chat for all groups is the first row, also with a project pick; a click opens it; none with no `all`, all: false or a narrow screen', () => {
  const st = projects(info({ all: { live: true, busy: false, asks: true } })), groups = chatGroups(st);
  const m = chatsModel(groups, [], { projects: st });
  assert.deepEqual(m.conductors.map((r) => [r.key, r.kind, r.name, r.state]), [['all:groups/global', 'all', 'All groups', 'asks'], ['group:demo-group/conductor', 'conductor', 'demo-group conductor', 'idle']]);
  assert.deepEqual(chatsModel(groups, [], { projects: st, scope: 'solo' }).conductors.map((r) => r.kind), ['all'], 'the pick does not hide it');
  assert.deepEqual(chatsModel(groups, [], { projects: st, q: 'all gr' }).conductors.map((r) => r.kind), ['all'], 'the search finds its name');
  assert.deepEqual(chatsModel(groups, [], { projects: st, q: 'northwind' }).conductors, []);
  const asks = (o) => chatsCount(chatsModel(groups, [], { projects: st, ...o })).asks;
  assert.deepEqual([asks({}), asks({ all: false })], [2, 1], 'the row and the northwind lead; then the lead only');
  assert.ok(!chatsModel(groups, [], { projects: st, all: false }).conductors.some((r) => r.kind === 'all'));
  assert.ok(!chatsModel(chatGroups(projects()), [], { projects: st }).conductors.some((r) => r.kind === 'all'));
  const had = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia');
  try {
    globalThis.matchMedia = (q) => ({ matches: q === '(max-width: 600px)' });
    assert.equal(asks({}), 1, 'a narrow screen hides the dock: no row and no count');
    globalThis.matchMedia = () => ({ matches: false });
    assert.equal(asks({}), 2);
  } finally { if (had) Object.defineProperty(globalThis, 'matchMedia', had); else delete globalThis.matchMedia; }
  const p = fakeSide({ state: st });
  p.handlers['chatlist.click'](rowTarget({ kind: 'all', key: 'all:groups/global', group: '' }));
  assert.deepEqual(p.calls, [['showAllChat']]);
  assert.match(read('../../page/js/main.js'), /initChatsSide\(\{[^\n]*\bshowAllChat,/);
});

test('the page: the side view markup, the wiring and the CSS', () => {
  const page = read('../../page/page.html');
  const aside = page.slice(page.indexOf('<aside>'), page.indexOf('</aside>'));
  assert.match(aside, /<div id="chatside" class="chatside">[\s\S]*<button id="chatNew" class="primary"[^>]*>\{\{ico:plus\}\}New<\/button>[\s\S]*<input id="chatq" type="search"[\s\S]*<div id="chatlist" role="list" aria-label="Chats"><\/div>/);
  const main = read('../../page/js/main.js');
  assert.match(main, /const \{ initChatsSide = emptyFeature, renderChatSide = emptyFeature, chatGroups = \(\) => \[\] \} = FEATURE_PAGES\.chat \|\| \{\};/);
  // keys.js gets chatGroups from main.js (FEATURE_PAGES, with a fallback of no groups), not by an import of the feature
  assert.match(main, /initKeys\(\{[^\n]*\bchatGroups,/);
  assert.doesNotMatch(read('../../page/js/shell/keys.js'), /from '[^']*chats-side\.js'/);
  assert.match(read('../../page/js/shell/state-poll.js'), /renderChatSide\(\);/);
  assert.match(read('../../page/js/shell/scope-menu.js'), /ctx\.renderBar\(\); ctx\.renderChatSide\(\);/);
  const board = read('../../page/js/ship/board.js');
  const apply = board.slice(board.indexOf('export function applyView('), board.indexOf('export function showBoard('));
  assert.match(apply, /document\.body\.classList\.toggle\('chatmid', !boardOn && chatMid\(find\(selected\)\)\);/);
  assert.match(read('../../page/js/shell/panes.js'), /v\.pane\?\.el\.classList\.toggle\('chatmid', chatMid\(p\)\);/);
  assert.match(apply, /ctx\.renderChatSide\?\.\(\);/);
  // opening an answered chat marks it read and paints the Chats rows at once, not at the next state tick (F9);
  // a text check: chatBind() needs the whole chat DOM, and the run-time paint is proved by the answered-Set test above
  assert.match(read('./panel.js'), /markAnswered\(p\.key, false\); renderList\(\); ctx\.renderChatSide\(\);/);
  assert.match(main, /const chatOperations = \{[\s\S]*?get renderChatSide\(\) \{ return renderChatSide; \}/);
  assert.match(read('../../page/js/shell/keys.js'), /for \(const g of ctx\.chatGroups\(ctx\.state\)\)/, 'appStatus() reads chatGroups(state)');
  const css = pageCss();
  // the focused pane follows body.chatmid (so the Conductor view, which clears it, keeps the chat at the right); another pane its own class
  assert.ok(css.includes('body.chatmid:not(.boardview) .pane.focus :is(#chat, .pchat), body:not(.boardview) .pane.chatmid:not(.focus) :is(#chat, .pchat) { flex:1 1 0; min-height:0; width:auto !important;'));
  assert.ok(!/body:not\(\.boardview\) \.pane\.chatmid (\.mainrow|:is)/.test(css), 'no rule follows a stale .chatmid of the focused pane');
  assert.ok(css.includes('body.chatmid #toasts, body.chatmid #mergedcard { right:16px; }'));
  assert.ok(css.includes('body.sidechats aside > .sidescroll'));
  assert.match(css, /\.pcback \{/);
  assert.match(read('../index.mjs'), /css: \['panel\.css', 'new-session\.css', 'chats-side\.css'\]/);
});

test('shortAge: a short age for the right edge of a row', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  const at = (min) => now - min * 60000;
  assert.deepEqual([0, 30 * 1000 / 60000, 5, 59, 60, 23 * 60 + 59, 24 * 60, 6 * 1440, 7 * 1440, 30 * 1440].map((m) => shortAge(at(m), now)),
    ['now', 'now', '5m', '59m', '1h', '23h', '1d', '6d', '1w', '4w']);
  assert.equal(shortAge(0, now), '', 'no time, no age');
  assert.equal(shortAge(now + 60000, now), 'now', 'a time in the future counts as now');
});

test('chatsModel: an idle project chat shows only its project; a busy one adds its state', () => {
  const m = chatsModel([], [pc('i', 'solo'), pc('w', 'solo', { chatting: true })], { projects: [{ name: 'solo' }] });
  assert.deepEqual(m.chats.map((r) => [r.key, r.sub]), [['solo/i', 'solo'], ['solo/w', 'solo · working…']]);
});

test('renderChatSide: a project chat row shows its age and its state; an asking lead row shows no age', () => {
  sideState.view = 'chats';
  const p = fakeSide({ pcs: [pc('q1', 'solo', { lastActive: new Date(Date.now() - 2 * 3600000).toISOString(), chatWaits: 1 })] });
  renderChatSide();
  const h = p.els.chatlist.innerHTML;
  assert.match(h, /data-key="solo\/q1"[^>]*data-state="asks"[\s\S]*?<span class="csage">2h<\/span><i class="csdot asks"/);
  assert.match(h, /data-key="lead:northwind\/lead-1"[^>]*data-state="asks"><span class="csic"[\s\S]*?<span class="csmeta"><i class="csdot asks"/);
  sideState.view = 'plans';
});

test('renderChatSide: the unread count, the hover toggle and Mark all read', () => {
  sideState.view = 'chats';
  const answered = new Set(['solo/a']), unread = new Map([['solo/a', 3]]);
  const p = fakeSide({ state: [{ name: 'solo' }], pcs: [pc('a', 'solo'), pc('b', 'solo')], answered, unread });
  renderChatSide();
  let h = p.els.chatlist.innerHTML;
  assert.match(h, /class="csrow isunread"[^>]*data-key="solo\/a"[\s\S]*?<span class="csunread" title="3 unread answers">3<\/span>/);
  assert.match(h, /data-unread-toggle data-key="solo\/a" data-on="0" title="Mark as read"/, 'an unread chat offers Mark as read');
  assert.match(h, /data-unread-toggle data-key="solo\/b" data-on="1" title="Mark as unread"/, 'a read chat offers Mark as unread');
  assert.doesNotMatch(h, /<button[^>]*data-chat-row[^>]*>(?:(?!<\/button>)[\s\S])*data-unread-toggle/, 'the toggle is not inside the row button');
  const toggle = (key, on) => p.handlers['chatlist.click']({ target: { closest: (q) => (q === '[data-unread-toggle]' ? { dataset: { key, on } } : null) } });
  toggle('solo/b', '1');
  assert.deepEqual(p.calls.slice(-2), [['markUnread', 'solo/b', true], ['changed']]);
  h = p.els.chatlist.innerHTML;
  assert.match(h, /data-key="solo\/b"[\s\S]*?<span class="csunread" title="1 unread answer">1<\/span>/, 'marked unread by hand: count 1');
  assert.equal(p.els.chatRead.hidden, false);
  p.handlers['chatRead.click']();
  assert.deepEqual(answered.size, 0, 'Mark all read clears every unread chat of the pick');
  assert.equal(p.els.chatRead.hidden, true);
  assert.doesNotMatch(p.els.chatlist.innerHTML, /csunread/);
  sideState.view = 'plans';
});

test('a project chat row has an archive button: it archives the chat and closes its tab; an archived row unarchives', async () => {
  sideState.view = 'chats';
  const p = fakeSide({ pcs: [pc('q1', 'solo'), pc('q2', 'solo', { archived: true })] });
  renderChatSide();
  const h = p.els.chatlist.innerHTML;
  assert.match(h, /class="cstog csarc" data-chat-arch="1" data-key="solo\/q1" title="Archive this chat \(the transcript stays\)"/);
  assert.doesNotMatch(h, /data-chat-arch="1" data-key="lead:/, 'a lead row gets no archive button');
  const btn = { dataset: { key: 'solo/q1', chatArch: '1' }, disabled: false };
  p.handlers['chatlist.click']({ target: { closest: (q) => (q === '[data-chat-arch]' ? btn : null) } });
  assert.doesNotMatch(p.els.chatlist.innerHTML, /data-key="solo\/q1"/, 'the row moves into the folded Archived at once, before the answer');
  assert.match(p.els.chatlist.innerHTML, /Archived <span class="cscnt">2<\/span>/);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(btn.disabled, true, 'a second click waits for the answer');
  assert.deepEqual(p.calls.filter((c) => c[0] !== 'openSession'), [
    ['close', 'solo/q1'], ['post', '/api/project-chat/archive', { project: 'solo', slug: 'q1', archived: true }], ['refresh']]);
  p.handlers['chatlist.click']({ target: { closest: (q) => (q === '[data-arch-fold]' ? {} : null) } });
  assert.match(p.els.chatlist.innerHTML, /data-chat-arch="0" data-key="solo\/q2" title="Unarchive/);
});

test('a pinned chat shows first under Pinned; the pin button pins and unpins without closing the tab; an archived chat has none', async () => {
  sideState.view = 'chats';
  const pcs = [pc('q1', 'solo', { createdAt: '2026-12-02T10:00:00Z' }), pc('q2', 'solo', { createdAt: '2026-12-01T10:00:00Z', pinned: true }),
    pc('q3', 'solo', { archived: true, pinned: true })];
  const m = chatsModel([], pcs, { projects: projects() });
  const p = fakeSide({ pcs });
  assert.deepEqual(m.chats.map((r) => [r.key, r.pinned]), [['solo/q2', true], ['solo/q1', false]], 'pinned first, then newest created');
  renderChatSide();
  const h = p.els.chatlist.innerHTML;
  assert.ok(h.indexOf('Pinned <span class="cscnt">1</span>') < h.indexOf('data-key="solo/q2"') && h.indexOf('data-key="solo/q2"') < h.indexOf('Chats <span class="cscnt">2</span>'), 'Pinned, then Chats (with the asking lead)');
  assert.match(h, /class="cstog cspin" data-chat-pin="0" data-key="solo\/q2" title="Unpin this chat"/);
  assert.match(h, /class="cstog cspin" data-chat-pin="1" data-key="solo\/q1" title="Pin this chat to the top"/);
  assert.doesNotMatch(h, /data-chat-pin="\d" data-key="solo\/q3"/, 'an archived row gets no pin button');
  const btn = { dataset: { key: 'solo/q1', chatPin: '1' }, disabled: false };
  p.handlers['chatlist.click']({ target: { closest: (q) => (q === '[data-chat-pin]' ? btn : null) } });
  assert.match(p.els.chatlist.innerHTML, /Pinned <span class="cscnt">2<\/span>/, 'the row moves at once, before the answer');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(p.calls, [['post', '/api/project-chat/pin', { project: 'solo', slug: 'q1', pinned: true }], ['refresh']]);
});

test('the archive button folds the row away first, then archives (no jump of a row height in one frame)', async () => {
  sideState.view = 'chats';
  const p = fakeSide({ pcs: [pc('q1', 'solo'), pc('q2', 'solo')] });
  renderChatSide();
  let finish;
  const anim = [];
  const li = { style: {}, getBoundingClientRect: () => ({ height: 51 }),
    animate: (frames, opts) => { anim.push([frames, opts]); return { finished: new Promise((r) => { finish = r; }) }; } };
  const btn = { dataset: { key: 'solo/q1', chatArch: '1' }, disabled: false, closest: (q) => (q === '.csli' ? li : null) };
  p.handlers['chatlist.click']({ target: { closest: (q) => (q === '[data-chat-arch]' ? btn : null) } });
  assert.deepEqual(anim[0][0], [{ height: '51px', opacity: 1 }, { height: '0px', opacity: 0 }]);
  assert.equal(li.style.overflow, 'clip');
  assert.match(p.els.chatlist.innerHTML, /data-chat-arch="1" data-key="solo\/q1"/, 'the row stays in Chats while it folds');
  assert.deepEqual(p.calls.filter((c) => c[0] === 'post'), [], 'nothing is posted before the fold ends');
  finish();
  await new Promise((r) => setTimeout(r, 0));
  assert.match(p.els.chatlist.innerHTML, /data-chat-arch="0" data-key="solo\/q1"/, 'after the fold the row is in Archived');
  assert.equal(p.calls.filter((c) => c[0] === 'post').length, 1);
  sideState.view = 'plans';
});

test('drawChatsBtn: a new conductor message is one unread answer, once; not while that chat is on screen; leads do not count as working', () => {
  const store = {};
  const prev = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  try {
    const st = projects(info({ conductor: { on: true, live: true, busy: true, asks: false, ask: { at: '2026-12-13T13:40:00Z', text: '#273 runs.' } },
      leads: [{ project: 'acme', lead: 'lead-1', live: true, busy: true, asks: false }] }));
    const key = 'group:demo-group/conductor';
    let p = fakeSide({ state: st });
    drawChatsBtn();
    assert.deepEqual(p.calls.filter((c) => c[0] === 'markAnswered'), [['markAnswered', key, true]], 'a new message: one unread');
    assert.deepEqual([p.els.chatsN.textContent, p.els.chatsN.className, p.els.chatsBusy.hidden], ['1', 'chip unread', true],
      'orange 1, not a red ask; the busy conductor and lead give no working dots');
    drawChatsBtn();
    assert.equal(p.calls.filter((c) => c[0] === 'markAnswered').length, 1, 'the same message counts once');
    // the next message arrives while the conductor chat is on screen: it is read already
    st[0].chatsInfo.conductor.ask = { at: '2026-12-13T14:00:00Z', text: 'PR #91 is open.' };
    p = fakeSide({ state: st, openChatKey: key });
    drawChatsBtn();
    assert.equal(p.calls.filter((c) => c[0] === 'markAnswered').length, 0, 'on screen: no unread mark');
    // the hover toggle shows on a conductor row too
    sideState.view = 'chats';
    renderChatSide();
    assert.match(p.els.chatlist.innerHTML, /data-unread-toggle data-key="group:demo-group\/conductor"/);
    sideState.view = 'plans';
  } finally {
    if (prev === undefined) delete globalThis.localStorage; else globalThis.localStorage = prev;
  }
});

test('revealChatRow (⇧⌘E): opens Archived for an archived chat, clears a search that hides the row and scrolls it into view', () => {
  sideState.view = 'chats';
  const p = fakeSide({ pcs: [pc('q1', 'solo'), pc('q2', 'solo', { archived: true })] });
  const scrolled = [];
  // the fake list gives one row button per data-key of its HTML; scrollIntoView records the key
  p.els.chatlist.querySelectorAll = () => [...p.els.chatlist.innerHTML.matchAll(/data-chat-row [^>]*?data-key="([^"]*)"/g)]
    .map((m) => ({ dataset: { key: m[1] }, scrollIntoView: (o) => scrolled.push([m[1], o.block]) }));
  renderChatSide();
  // the fold is module state: close it when an earlier test left it open
  if (/aria-expanded="true"/.test(p.els.chatlist.innerHTML)) p.handlers['chatlist.click']({ target: { closest: (q) => (q === '[data-arch-fold]' ? {} : null) } });
  assert.doesNotMatch(p.els.chatlist.innerHTML, /data-key="solo\/q2"/, 'Archived starts closed');
  p.els.chatq.value = 'q1';
  revealChatRow('solo/q2');
  assert.equal(p.els.chatq.value, '', 'a search that hides the row is cleared');
  assert.match(p.els.chatlist.innerHTML, /data-chat-row [^>]*data-key="solo\/q2"/, 'the Archived fold opens');
  assert.deepEqual(scrolled, [['solo/q2', 'nearest']]);
  p.els.chatq.value = 'solo';
  revealChatRow('solo/q1');
  assert.equal(p.els.chatq.value, 'solo', 'a search that shows the row stays');
  assert.deepEqual(scrolled.at(-1), ['solo/q1', 'nearest']);
  sideState.view = 'plans';
});

test('the row hover buttons and Jump to bottom are centred without a transform (the pressed-button rule sets transform)', () => {
  const css = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const rule = (text, sel) => (text.match(new RegExp('\\n\\s*' + sel.replace('.', '\\.') + ' \\{([^}]*)\\}')) || [])[1];
  assert.match(css('../../page/js/shell/buttons.css'), /button:active[^{]*\{[^}]*transform:/, 'the pressed rule still moves a button');
  for (const [file, sel] of [['./chats-side.css', '.cstog'], ['../../page/js/pr/merged.css', '.jumpbtn']]) {
    const r = rule(css(file), sel);
    assert.ok(r, sel + ' rule found');
    assert.doesNotMatch(r, /transform/, sel + ' must not centre itself with a transform');
  }
});

test('chatMid: a project chat fills the middle, except in its Files view, where the chat stays at the right with its divider', () => {
  const prTab = {};
  initPrTabs({ prTab });
  const chat = { kind: 'chat', key: 'example-app/chat-20261216-230900' };
  assert.equal(chatMid(chat), true, 'the chat under its title strip');
  prTab[chat.key] = 'files';
  assert.equal(chatMid(chat), false, 'Files: the diff in the middle, the chat at the right');
  prTab[chat.key] = 'plan';
  assert.equal(chatMid(chat), true, '‹ Chat: back in the middle');
  assert.equal(chatMid({ kind: 'plan', key: 'example-app/demo' }), false);
  assert.equal(chatMid(null), false);
});

test('chatsModel: textHits makes a row of a chat that fails the title search; a title hit keeps its row; the pick still filters', () => {
  const st = projects();
  const pcs = [pc('q1', 'solo'), pc('q2', 'solo', { title: 'Deploy notes' }), pc('q3', 'solo', { archived: true }), pc('q4', 'acme')];
  const textHits = new Map([['solo/q1', 'we deploy on Friday'], ['solo/q2', 'not shown'], ['solo/q3', 'old deploy'], ['acme/q4', 'acme deploy']]);
  const m = chatsModel([], pcs, { projects: st, q: 'deploy', textHits });
  const q1 = m.chats.find((r) => r.key === 'solo/q1');
  assert.deepEqual([q1.textHit, q1.snippet, q1.name], [true, 'we deploy on Friday', 'Chat q1'], 'a row found by its text');
  const q2 = m.chats.find((r) => r.key === 'solo/q2');
  assert.deepEqual([q2.textHit, q2.snippet], [undefined, undefined], 'a title hit keeps its normal row');
  assert.deepEqual(m.archived.map((r) => [r.key, r.snippet]), [['solo/q3', 'old deploy']], 'an archived text hit goes to Archived');
  const solo = chatsModel([], pcs, { projects: st, scope: 'solo', q: 'deploy', textHits });
  assert.ok(!solo.chats.some((r) => r.key === 'acme/q4'), 'the pick still filters a text hit');
  assert.deepEqual(chatsModel([], pcs, { projects: st, q: '', textHits }).chats.filter((r) => r.textHit), [], 'no search: no text-hit row');
});

// a page with two projects (solo, acme) and three chats whose titles do not hold the word "deploy"
const searchPage = () => {
  resetSearch();
  sideState.view = 'chats';
  const st = [{ name: 'solo' }, { name: 'acme' }];
  const p = fakeSide({ state: st, pcs: [pc('q1', 'solo'), pc('q2', 'solo', { archived: true }), pc('a1', 'acme')] });
  p.st = st;
  p.type = (v) => { p.els.chatq.value = v; p.handlers['chatq.input'](); };
  p.els.chatlist.querySelectorAll = () => [...p.els.chatlist.innerHTML.matchAll(/data-chat-row [^>]*?data-key="([^"]*)"/g)]
    .map((m) => ({ dataset: { key: m[1] }, scrollIntoView: () => {} }));
  return p;
};

test('text search: the timer starts only for 3+ trimmed characters; the URL holds the text and the picked names; the row shows the snippet with marks', async () => {
  const p = searchPage();
  p.type('ab');
  p.type('  ab  ');
  assert.equal(net.timers.length, 0, 'under 3 trimmed characters: no timer');
  p.type('fix(chat) deploy');
  assert.deepEqual(net.timers.map((t) => t.ms), [250], 'one timer of 250 ms');
  assert.equal(net.urls.length, 0, 'no request before the timer runs');
  fireTimer();
  await flush();
  assert.deepEqual(net.urls, ['/api/chat-search?q=' + encodeURIComponent('fix(chat) deploy') + '&projects=' + encodeURIComponent('solo,acme')]);
  p.type('deploy');
  fireTimer();
  await flush();
  await answer(1, [{ project: 'solo', slug: 'q1', snippet: 'we <b>deploy</b> on Friday' }]);
  const h = p.els.chatlist.innerHTML;
  assert.match(h, /data-key="solo\/q1"/, 'the row shows by its text only');
  assert.ok(h.includes('<span class="cssnip">we &lt;b&gt;<mark class="qhit">deploy</mark>&lt;/b&gt; on Friday</span>'), 'the snippet line is escaped and marked');
  // the snippet line is dim, so its marks take the normal text color (contrast 4.5:1); the rule comes after mark.qhit
  const css = pageCss();
  const snipMark = css.indexOf('.csrow .cssnip mark.qhit { color:var(--fg); background:color-mix(in srgb, var(--warn) 30%, transparent); }');
  assert.ok(snipMark > css.indexOf('mark.qhit {'), 'the snippet mark rule follows the page-wide mark.qhit rule');
  assert.doesNotMatch(h, /data-key="acme\/a1"/);
  // a change to 2 characters clears the hits at once, with no wait
  p.type('de');
  assert.equal(textSearch.hits.size, 0);
  assert.equal(textSearch.timer, null);
  assert.doesNotMatch(p.els.chatlist.innerHTML, /cssnip/);
  sideState.view = 'plans';
});

test('text search: an older answer changes nothing; a newer text drops the running request', async () => {
  const p = searchPage();
  p.type('deploy');
  fireTimer();
  await flush();
  p.type('deployed');
  fireTimer();
  await flush();
  assert.equal(net.urls.length, 2);
  await answer(0, [{ project: 'solo', slug: 'q1', snippet: 'old deploy' }]);
  assert.equal(textSearch.hits.size, 0, 'the older answer is dropped');
  assert.doesNotMatch(p.els.chatlist.innerHTML, /cssnip/);
  await answer(1, [{ project: 'solo', slug: 'q1', snippet: 'deployed now' }]);
  assert.match(p.els.chatlist.innerHTML, /<mark class="qhit">deployed<\/mark> now/);
  sideState.view = 'plans';
});

test('text search: a pick change with the same text starts a new search, also while a request runs; the old answer is dropped', async () => {
  const p = searchPage();
  p.type('deploy');
  fireTimer();
  await flush();
  p.st.splice(1, 1); // the pick is now solo only
  renderChatSide();
  assert.ok(textSearch.timer !== null, 'the same text with another pick starts a new timer');
  fireTimer();
  await flush();
  assert.equal(net.urls[1], '/api/chat-search?q=deploy&projects=solo');
  await answer(0, [{ project: 'acme', slug: 'a1', snippet: 'acme deploy' }]);
  assert.equal(textSearch.hits.size, 0, 'the answer of the old pick is dropped');
  await answer(1, [{ project: 'solo', slug: 'q1', snippet: 'solo deploy' }]);
  assert.deepEqual([...textSearch.hits.keys()], ['solo/q1']);
  sideState.view = 'plans';
});

test('text search: a clear, a change to 2 characters or an empty pick while a request runs: its late answer changes nothing', async () => {
  for (const after of [(p) => p.type(''), (p) => p.type('de'), (p) => { p.st.length = 0; renderChatSide(); }]) {
    const p = searchPage();
    p.type('deploy');
    fireTimer();
    await flush();
    after(p);
    await answer(0, [{ project: 'solo', slug: 'q1', snippet: 'we deploy' }]);
    assert.equal(textSearch.hits.size, 0);
    assert.doesNotMatch(p.els.chatlist.innerHTML, /cssnip/);
  }
  sideState.view = 'plans';
});

test('text search: an empty pick sends no request', () => {
  resetSearch();
  sideState.view = 'chats';
  const p = fakeSide({ state: [], pcs: [] });
  p.els.chatq.value = 'deploy';
  p.handlers['chatq.input']();
  assert.deepEqual([net.timers.length, net.urls.length], [0, 0]);
  sideState.view = 'plans';
});

test('text search: no timer while an input method builds a word; compositionend paints and starts it', () => {
  const p = searchPage();
  p.type('dep');
  assert.equal(net.timers.length, 1);
  p.handlers['chatq.compositionstart']();
  assert.equal(textSearch.timer, null, 'compositionstart stops the waiting timer');
  p.type('deplo');
  assert.equal(net.timers.length, 1, 'no timer while composing');
  p.els.chatq.value = 'deploy';
  p.handlers['chatq.compositionend']();
  assert.equal(net.timers.length, 2, 'compositionend starts the timer');
  assert.equal(textSearch.id, 'deploy\nsolo,acme');
  sideState.view = 'plans';
});

test('text search: typing that leaves the title rows the same still starts the search; an error answer does not ask again', async () => {
  const p = searchPage();
  p.type('zzz');
  const before = p.els.chatlist.innerHTML;
  p.type('zzzz');
  assert.equal(p.els.chatlist.innerHTML, before, 'the same rows');
  assert.equal(net.timers.length, 2, 'a new timer for the new text');
  assert.deepEqual(net.cleared, [1], 'the old timer is cleared');
  fireTimer();
  await flush();
  await answer(0, [], 500);
  renderChatSide();
  assert.equal(net.timers.length, 2, 'an error answer: no new timer on the next paint');
  sideState.view = 'plans';
});

test('revealChatRow (⇧⌘E) keeps a search that shows the row only by its text', async () => {
  const p = searchPage();
  p.type('deploy');
  fireTimer();
  await flush();
  await answer(0, [{ project: 'solo', slug: 'q1', snippet: 'we deploy' }]);
  revealChatRow('solo/q1');
  assert.equal(p.els.chatq.value, 'deploy', 'the search stays');
  revealChatRow('acme/a1');
  assert.equal(p.els.chatq.value, '', 'a search that hides the row is cleared');
  sideState.view = 'plans';
});
