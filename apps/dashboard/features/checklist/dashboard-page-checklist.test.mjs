import { pageCss } from '../../page/styles.mjs';
// Smoke tests for apps/dashboard/server.mjs. Every run happens against a throwaway HOME
// and a throwaway repo, so the real registry and the real ~/.claude are never touched.
//
//   npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import { readdirSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, renameSync, linkSync, unlinkSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sameNameIn, writeVersioned } from '../../../../scripts/page-versions.mjs';
import { QA_ICON, QA_ICON_URI } from '../../../../skills/browser-usability-test/scripts/qa-icon.mjs';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from '../../test/dashboard-helpers.mjs';
import { planStamp, LEAD_SLUG, EVENTS_HEAD, batchText, SCOUT_NEEDS, FLEET_NEEDS, SPRINTS_NEEDS, taskLines, GITHUB_NEEDS, LAUNCH_NEEDS, FAST_LANE_NEEDS, insM, textM, mdM, slotWaiting } from '../../test/dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

import { ckSprintParts, sprintItem, sprintPage } from '../../test/dashboard-page-helpers.mjs';
import { icon } from '../../page/js/icons.js';

test('the page: the conductor bar posts the validation rounds, and the lead tabs of the dock row switch the chat of the conductor dock', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const body = `
    let state = [{ name: 'acme-api', group: 'acme' }], checkGroup = 'acme', ckGen = 0, ckBusy = 0, ckPending = '', selected = null, boardOn = false;
    const CK_DRAWER = 'checklist';
    const ckmain = { classList: { contains: (c) => c === 'ckmain' } };
    // a button with no slot has no data-slot (the sprint's Open <project> lead, and the Conductor tab)
    const button = (lead, slot) => ({ dataset: slot ? { lead, slot } : { lead }, on: null, addEventListener(type, fn) { this.on = fn; } });
    const bodyBtns = [], saved = [], reply = button(''), edit = button('');
    const localStorage = { setItem: (k, v) => saved.push([k, v]) };
    const rounds = { value: 'ask', on: null, addEventListener(type, fn) { this.on = fn; } };
    const fresh = { value: '200', on: null, addEventListener(type, fn) { this.on = fn; } };
    const boardBtn = { dataset: { board: 'example/1' }, on: null, addEventListener(type, fn) { this.on = fn; } };
    // the board form: each open keeps its group, its board and its save function
    const forms = [];
    const openBoardForm = (group, current, save) => forms.push({ group, current, save });
    const els = {
      detail: { innerHTML: '', scrollTop: 0, _ck: null, firstElementChild: ckmain, querySelectorAll: (sel) => (sel === '[data-lead]' ? bodyBtns : sel === '[data-ck-reply]' ? [reply] : []), querySelector: (sel) => (sel === '#ckEdit' ? edit : null) },
      // the conductor bar under the chat tabs: its rounds picker and its board button
      ckcond: { innerHTML: '', hidden: true, _h: null, popOpen: false, querySelector(sel) { return sel === '#ckRounds' ? rounds : sel === '#ckFresh' ? fresh : sel === '#ckBoard' ? boardBtn : sel === '#ckCondSet:popover-open' && this.popOpen ? {} : null; }, querySelectorAll: () => [] },
      // the row above the chat: it holds only the conductor bar
      ckchats: { hidden: true, moved: [], append(n) { this.moved.push(n); } },
      logpane: { classList: { contains: () => false } }, logtitle: { textContent: '' },
    };
    const byId = (id) => els[id];
    // the chat of the conductor dock: paintCkChats() finds its tab row and conductor bar inside the chat (data-c)
    const ch = { $: (n) => els[n] };
    // the conductor dock of features/checklist/dock.js: its sprint fold body is els.detail here, and its chat place holds ch
    const dock = { body: els.detail, pn: { ch } };
    // no checklist tab is open (selected is null): the dock is the only place that paints
    const ckTabKey = (g) => 'ck:' + g;
    const dockOn = () => true;
    const selectionIn = () => false;
    const esc = (x) => String(x);
    ${pick(/^const ckDrawer = .*$/m)}
    ${pick(/^const ckGroups = .*$/m)}
    ${pick(/^const ckPick = .*$/m)}
    ${pick(/^let ckChat = .*$/m)}
    const paintDock = () => ckPick(ckGroups(state));
    // each paint gives new buttons, as the real page does
    // the checklist has the sprint's Open acme-api lead button (no slot); the chat tabs: Conductor, slot lead, slot lead-2
    let lastPart = '';
    const checklistHtml = (d, chat, part) => { lastPart = part; bodyBtns.length = 0; bodyBtns.push(button('acme-api')); return 'G' + (chat ? chat.project + '/' + chat.slug : ''); };
    const ckCondBarHtml = (K) => 'B';
    const ckFolds = new Map();
    const ckChatTabsHtml = (K, chat) => 'T:' + (K.leads || []).length + ':' + (chat ? chat.project + '/' + chat.slug : '');
    // the lead tabs go to the tab row of the dock (dock.js); a lead tab click there calls pickLead() of initChecklistPanel()
    const dockLeads = [];
    const setDockLeads = (h, open, group) => dockLeads.push([h, open, group]);
    const pickLead = ${pick(/pickLead: \(lead\) => \{[^\n]*?showDockChat\(\); \}/).replace('pickLead: ', '')};
    ${pick(/^function paintCkChats\(K, pick, body\) \{[\s\S]*?\n\}$/m)}
    ${pick(/^function bindCkCond\(bar, pick, body\) \{[\s\S]*?\n\}$/m)}
    const bindJumpCard = () => {};
    const bindSprintBox = () => {};
    const bindHandover = () => {};
    // the peek and the search of features/checklist/peek.js
    const ckSearch = { q: '', composing: false, timer: 0 };
    const peekState = { sprints: [] };
    const peekSyncSteps = (s) => { peekState.sprints = s || []; };
    const openPeek = () => {};
    const bindCkSearch = () => {};
    const document = { activeElement: null };
    const synced = [];
    const syncChat = (p) => synced.push(p);
    const window = { matchMedia: () => ({ matches: false }) };
    let matchMedia = window.matchMedia;
    const routerState = { pageNow: 'dashboard' };
    const posts = [];
    // postAnswers: the next answers of post() (an Error is thrown); alerts throw unless catchAlerts is on
    const postAnswers = [], alerts = [];
    let catchAlerts = false;
    const post = async (url, data) => { posts.push([url, data]); const a = postAnswers.shift(); if (a instanceof Error) throw a; return a || {}; };
    const alert = (m) => { if (catchAlerts) return alerts.push(m); throw new Error('alert: ' + m); };
    const calls = [];
    // the lead slots of the next ledger answers; a test can drop one (setLeads)
    let leadsNow = [{ project: 'acme-api', lead: 'lead' }, { project: 'acme-api', lead: 'lead-2' }];
    const setLeads = (l) => { leadsNow = l; };
    const fetch = (url) => new Promise((res) => calls.push({ url, answer: () => res({ ok: true, status: 200,
      text: async () => JSON.stringify({ group: 'acme', conductor: { board: 'example/1', leads: leadsNow } }) }) }));
    ${pick(/^const LEAD_SLUG = .*$/m)}
    ${pick(/^function ckTargets\(pick\) \{[\s\S]*?\n\}$/m)}
    const markOpenPlan = () => {};   // open-mark.js has its own test
    ${pick(/^async function renderChecklist\(byUser\) \{[\s\S]*?\n\}$/m)}
    ${pick(/^async function showDockChat\(\) \{[\s\S]*?\n\}$/m)}
    ${pick(/^function showAllChat\(\) \{[\s\S]*?\n\}$/m)}
    ${pick(/^function pickGroup\(g\) \{.*$/m)}
    const pickGroupTab = ${pick(/pickGroup: \(g\) => \{[^\n]*?showDockChat\(\); \}/).replace('pickGroup: ', '')};
    const allOpen = ${pick(/allOpen: \(pick\) => [^\n]*?ckChatGroup === pick/).replace('allOpen: ', '')};
    // the conductor row of the Chats view: openChatRow() clears the lead chat, then showChecklist() picks the group
    const conductorRow = (g) => { ckChat = null; pickGroup(g); dock.body._ck = null; showDockChat(); };
    return { showAllChat, pickGroupTab, conductorRow, allOpen, reply, edit, alerts, catchAlerts: (on) => { catchAlerts = on; }, setState: (s) => { state = s; }, narrow: (on) => { window.matchMedia = () => ({ matches: on }); matchMedia = window.matchMedia; }, part: () => lastPart, renderChecklist, calls, synced, posts, dock, dockLeads, pickLead, bodyBtns, rounds, fresh, els, saved, boardBtn, forms, postAnswers, setLeads, ckSearch };`;
  const t = new Function(body)();
  const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
  const answerLast = async () => { await flush(); t.calls[t.calls.length - 1].answer(); await flush(); };

  const p = t.renderChecklist(true);
  // the conductor chat shows before GET /api/ledger answers: it loads its messages while the checklist loads
  assert.equal(t.calls.length, 1, 'the ledger request is on its way');
  assert.equal(t.calls[0].url, '/api/ledger?group=acme&stale=1', 'the page takes the last state build');
  assert.deepEqual(t.synced, [{ key: 'group:acme/conductor', group: 'acme', slug: 'conductor' }], 'the chat is bound before the answer');
  await answerLast(); await p;
  assert.deepEqual(t.synced.at(-1), { key: 'group:acme/conductor', group: 'acme', slug: 'conductor' });
  assert.deepEqual(t.dockLeads.at(-1), ['T:2:', false, 'acme'], 'the lead tabs go to the dock row, after the group tab, with the group tab open');
  // the conductor bar moves into the row above the chat, once
  assert.deepEqual(t.els.ckchats.moved, [t.els.ckcond], 'the bar is in the row above the chat');
  assert.equal(t.els.ckchats.hidden, false);
  assert.equal(t.part(), 'now', 'the dock paints only the now part of the checklist');
  // the acme-api lead tab: the lead chat shows beside the checklist, its tab is the current one, and the paint knows it
  t.pickLead({ project: 'acme-api', slug: 'lead' });
  assert.deepEqual(t.synced.at(-1), { key: 'lead:acme-api/lead', lead: 'acme-api', slug: 'lead' }, 'a lead tab shows its chat before the answer too');
  await answerLast();
  assert.deepEqual(t.synced.at(-1), { key: 'lead:acme-api/lead', lead: 'acme-api', slug: 'lead' });
  assert.equal(t.els.detail.innerHTML, '<div class="ckmain">Gacme-api/lead</div>');
  assert.deepEqual(t.dockLeads.at(-1), ['T:2:acme-api/lead', true, 'acme'], 'the lead tab is open, the group tab is not');
  // the lead-2 tab: that slot's chat (plan 3f D6), and the paint key changes with the slot
  t.pickLead({ project: 'acme-api', slug: 'lead-2' });
  await answerLast();
  assert.deepEqual(t.synced.at(-1), { key: 'lead:acme-api/lead-2', lead: 'acme-api', slug: 'lead-2' });
  assert.equal(t.els.detail.innerHTML, '<div class="ckmain">Gacme-api/lead-2</div>');
  // the shown slot leaves the ledger answer (lead-2 has no state and no chat any more): the conductor chat shows again
  t.setLeads([{ project: 'acme-api', lead: 'lead' }]);
  const gone = t.renderChecklist(true);
  await answerLast(); await gone;
  assert.deepEqual(t.synced.at(-1), { key: 'group:acme/conductor', group: 'acme', slug: 'conductor' }, 'a slot that is gone is not shown');
  assert.equal(t.els.detail.innerHTML, '<div class="ckmain">G</div>');
  t.setLeads([{ project: 'acme-api', lead: 'lead' }, { project: 'acme-api', lead: 'lead-2' }]);
  // the sprint's Open acme-api lead button has no data-slot: it opens slot lead
  t.bodyBtns[0].on();
  await answerLast();
  assert.deepEqual(t.synced.at(-1), { key: 'lead:acme-api/lead', lead: 'acme-api', slug: 'lead' });
  // ✕ of the lead tab (pickLead(null)) goes back to the conductor
  t.pickLead(null);
  await answerLast();
  assert.deepEqual(t.synced.at(-1), { key: 'group:acme/conductor', group: 'acme', slug: 'conductor' });
  // the rounds picker saves a number, and "ask" as null
  t.rounds.value = '2';
  await t.rounds.on();
  assert.deepEqual(t.posts.at(-1), ['/api/conductor', { group: 'acme', maxRounds: 2 }]);
  t.rounds.value = 'ask';
  await t.rounds.on();
  assert.deepEqual(t.posts.at(-1), ['/api/conductor', { group: 'acme', maxRounds: null }]);
  // the token limit field saves thousands as tokens; an empty field posts nothing
  t.fresh.value = '300';
  await t.fresh.on();
  assert.deepEqual(t.posts.at(-1), ['/api/conductor', { group: 'acme', freshAtTokens: 300000 }]);
  const n = t.posts.length;
  t.fresh.value = '';
  await t.fresh.on();
  assert.equal(t.posts.length, n, 'an empty field saves nothing');
  // the board button opens the board form with the group and the current board; opening it posts nothing
  const before = t.posts.length;
  t.boardBtn.on();
  assert.deepEqual([t.forms.at(-1).group, t.forms.at(-1).current], ['acme', 'example/1']);
  assert.equal(t.posts.length, before, 'opening the form changes nothing');
  // a save posts the board (or null) and gives ''; a refused save and a failed post give the text the form shows
  const save = t.forms.at(-1).save;
  assert.equal(await save('example/2'), '');
  assert.deepEqual(t.posts.at(-1), ['/api/conductor', { group: 'acme', board: 'example/2' }]);
  assert.equal(await save(null), '');
  assert.deepEqual(t.posts.at(-1), ['/api/conductor', { group: 'acme', board: null }]);
  t.postAnswers.push({ error: 'bad board' });
  assert.equal(await save('a/b/1'), 'bad board');
  t.postAnswers.push(new Error('offline'));
  assert.equal(await save('example/3'), 'Cannot save the board: offline');
  assert.equal(t.els.ckcond.innerHTML, 'B', 'the conductor bar shows under the chat tabs');
  // an open settings popover: a new lead tab does not paint the row or move the bar (that would close the popover)
  t.els.ckcond.popOpen = true;
  const moves = t.els.ckchats.moved.length, barH = t.els.ckcond._h;
  t.els.ckcond._h = 'old';
  t.setLeads([{ project: 'acme-api', lead: 'lead' }]);
  const pr = t.renderChecklist(true); await answerLast(); await pr;
  assert.equal(t.els.ckcond._h, 'old', 'the bar waits while the settings are open');
  assert.equal(t.els.ckchats.moved.length, moves, 'the bar does not move while the settings are open');
  assert.equal(t.dockLeads.at(-1)[0], 'T:1:', 'the dock row still paints: the popover is not in it');
  t.els.ckcond.popOpen = false;
  const pr2 = t.renderChecklist(true); await answerLast(); await pr2;
  assert.equal(t.els.ckcond._h, barH, 'the bar paints after the settings close');

  // Edit of Goals & rules opens the ledger of the group and paints again; a refused or failed open shows its text
  const asked = t.calls.length;
  await t.edit.on(); await answerLast();
  assert.deepEqual(t.posts.at(-1), ['/api/ledger/open', { group: 'acme' }]);
  assert.equal(t.calls.length, asked + 1, 'the checklist loads again');
  t.catchAlerts(true);
  t.postAnswers.push({ error: 'no such group' });
  await t.edit.on(); await answerLast();
  t.postAnswers.push(new Error('offline'));
  await t.edit.on(); await answerLast();
  assert.deepEqual(t.alerts, ['⚠️ no such group', '⚠️ Cannot open the ledger: offline']);
  t.catchAlerts(false);

  // the chat for all groups (tab All groups, its row of the Chats view)
  const ALL = { key: 'all:groups/global', all: true, slug: 'global' }, COND = { key: 'group:acme/conductor', group: 'acme', slug: 'conductor' };
  const LEAD = { key: 'lead:acme-api/lead', lead: 'acme-api', slug: 'lead' };
  const all = { live: false, busy: false, asks: false };
  const two = [{ name: 'acme-api', group: 'acme', chatsInfo: { group: 'acme', all } }, { name: 'beta-web', group: 'beta', chatsInfo: { group: 'beta', all } }];
  t.setState(two);
  const openAll = async () => { t.showAllChat(); assert.deepEqual(t.synced.at(-1), ALL, 'All groups shows at once'); await answerLast(); assert.deepEqual(t.synced.at(-1), ALL); };
  t.narrow(true);
  const seen = t.synced.length;
  t.showAllChat();
  assert.equal(t.synced.length, seen, 'a narrow screen has no dock: nothing happens');
  t.narrow(false);
  await openAll();
  assert.deepEqual([t.allOpen('acme'), t.allOpen('beta')], [true, false]);
  assert.equal(t.els.detail.innerHTML, '<div class="ckmain">G</div>', '"Needs you now" is painted with no lead');
  assert.deepEqual(t.dockLeads.at(-1), ['T:1:', false, 'acme'], 'no lead tab is open');
  const tick = t.renderChecklist(false); await answerLast(); await tick;
  assert.deepEqual([t.synced.at(-1), t.allOpen('acme')], [ALL, true], 'a state tick keeps it open');
  t.pickLead({ project: 'acme-api', slug: 'lead' }); await answerLast();
  assert.deepEqual([t.synced.at(-1), t.allOpen('acme')], [LEAD, false], 'a lead tab');
  await openAll();
  t.pickGroupTab('acme'); await answerLast();
  assert.deepEqual([t.synced.at(-1), t.allOpen('acme')], [COND, false], 'the tab of the same group');
  await openAll();
  t.reply.on(); await answerLast();
  assert.deepEqual(t.synced.at(-1), COND, 'Reply in chat');
  await openAll();
  t.conductorRow('acme'); await answerLast();
  assert.deepEqual(t.synced.at(-1), COND, 'a conductor row');
  await openAll();
  t.pickGroupTab('beta'); await answerLast();
  assert.deepEqual(t.synced.at(-1), { key: 'group:beta/conductor', group: 'beta', slug: 'conductor' }, 'the tab of another group');
  t.pickGroupTab('acme'); await answerLast();
  await openAll();
  // the group of the pick leaves the registry: the next group shows its own conductor
  t.setState(two.slice(1));
  const moved = t.renderChecklist(false); await answerLast(); await moved;
  assert.deepEqual(t.synced.at(-1), { key: 'group:beta/conductor', group: 'beta', slug: 'conductor' }, 'another group leaves All groups');
  t.setState(two); t.pickGroupTab('acme'); await answerLast();
  await openAll();
  t.setState([{ name: 'acme-api', group: 'acme', chatsInfo: { group: 'acme' } }]);
  const none = t.renderChecklist(false); await answerLast(); await none;
  assert.deepEqual(t.synced.at(-1), COND, 'no `all` in the state: the conductor shows');
});

test('the page: chatWho, chatQs and chatMetaKey name a plan chat by project and a conductor chat by group', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const t = new Function([pick(/^const chatWho = .*$/m), pick(/^const chatQs = .*$/m), pick(/^const chatMetaKey = .*$/m), pick(/^const hasChat = .*$/m)].join('\n') +
    '\nreturn { chatWho, chatQs, chatMetaKey, hasChat };')();
  const plan = { project: 'demo', slug: 'a-b' }, cond = { group: 'acme', slug: 'conductor' };
  assert.deepEqual(t.chatWho(plan), { project: 'demo', slug: 'a-b' });
  assert.equal(t.chatQs(plan), 'project=demo&slug=a-b');
  assert.equal(t.chatMetaKey(plan), 'demo');
  assert.deepEqual(t.chatWho(cond), { group: 'acme', slug: 'conductor' });
  assert.equal(t.chatQs(cond), 'group=acme&slug=conductor');
  assert.equal(t.chatMetaKey(cond), 'group:acme');
  assert.equal(t.chatQs({ project: 'a&b c', slug: 'x y' }), 'project=a%26b%20c&slug=x%20y');
  assert.equal(t.chatQs({ group: 'g&h', slug: 'conductor' }), 'group=g%26h&slug=conductor');
  assert.equal(t.hasChat(cond), true, 'a conductor always has a chat: its first message starts it');
  assert.equal(t.hasChat({ project: 'demo', slug: 'x' }), false);
});

test('the page: chatWho, chatQs, chatMetaKey, chatNoPlan and hasChat name a lead chat by its project', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const t = new Function([pick(/^const chatWho = .*$/m), pick(/^const chatQs = .*$/m), pick(/^const chatMetaKey = .*$/m),
    pick(/^const hasChat = .*$/m), pick(/^const chatNoPlan = .*$/m)].join('\n') + '\nreturn { chatWho, chatQs, chatMetaKey, hasChat, chatNoPlan };')();
  const lead = { lead: 'acme-api', slug: 'lead' }, plan = { project: 'demo', slug: 'a-b' }, cond = { group: 'acme', slug: 'conductor' };
  assert.deepEqual(t.chatWho(lead), { lead: 'acme-api', slug: 'lead' });
  assert.equal(t.chatQs(lead), 'lead=acme-api&slug=lead');
  assert.equal(t.chatMetaKey(lead), 'lead:acme-api');
  assert.equal(t.chatNoPlan(lead), true);
  assert.equal(t.hasChat(lead), true, 'a lead chat always has a chat: its first message starts it');
  assert.equal(t.chatNoPlan(cond), true);
  assert.equal(t.chatNoPlan(plan), false);
  assert.deepEqual(t.chatWho(plan), { project: 'demo', slug: 'a-b' });
  assert.deepEqual(t.chatWho(cond), { group: 'acme', slug: 'conductor' });
  // the chat for all groups: its key has a colon, so a project named "all" keeps its own key
  const all = { all: true, slug: 'global' };
  assert.deepEqual(t.chatWho(all), { all: 1, slug: 'global' });
  assert.equal(t.chatQs(all), 'all=1&slug=global');
  assert.equal(t.chatMetaKey(all), 'all:groups');
  assert.equal(t.chatMetaKey({ project: 'all', slug: 'global' }), 'all');
  assert.deepEqual([t.chatNoPlan(all), t.hasChat(all)], [true, true]);
});

test('the page: checklistHtml shows the owner ask, the lead chats, the rounds picker and the go list', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  const body = [
    TEXT_SRC.BT, TEXT_SRC.esc, TEXT_SRC.icon, pick(/^const escA = .*$/m),
    pick(/^const CK_CHIP = .*$/m), pick(/^function ledgerBody\(text\) \{[\s\S]*?\n\}$/m),
    'const ckJumpOff = new Set();', pick(/^function jumpCardHtml\(items, off\) \{[\s\S]*?\n\}$/m),
    ckSprintParts(pick), pick(/^const LEAD_SLUG = .*$/m), pick(/^const ckLeadSlot = .*$/m), pick(/^function checklistHtml\(d, ckChat, part = 'all'\) \{[\s\S]*?\n\}$/m),
  ].join('\n');
  const t = new Function('projPill', 'inline', 'md', 'mdState', body + '\nreturn { checklistHtml, ckCondBarHtml };')(
    (name) => '<span class="ppill">' + name + '</span>', mdM.inline, mdM.md, mdM.mdState);
  const base = (conductor) => ({ group: 'acme', projects: [{ name: 'acme-api' }, { name: 'acme-web' }], ledger: { path: '~/x', exists: false, text: '' },
    chain: { tickets: [], untracked: [] }, questions: { items: [] }, conductor });
  const on = { on: true, freshAtTokens: 200000, queued: 0, sending: 0, paused: false, live: false, busy: false, asks: false, context: null,
    maxRounds: null, ask: null, leads: [], go: [], rounds: { min: 1, max: 4 }, fresh: { min: 50000, max: 1000000 } };

  const a = t.checklistHtml(base({ ...on, ask: { at: new Date(2026, 11, 1, 9, 40).toISOString(), text: 'Push the plan <b>now</b>' } }));
  const you = a.indexOf('Needs you now'), asked = a.indexOf('The conductor asks you');
  assert.ok(you >= 0 && asked > you, 'the ask shows in Needs you now');
  assert.ok(!a.includes('<b>now</b>') && a.includes('&lt;b&gt;now&lt;/b&gt;'), 'the ask text is escaped');
  assert.ok(a.includes('<span class="ck-ask-at" title="since 09:40 · answer in the conductor chat">09:40</span>'), 'the time of the ask, with its help in the tooltip');
  assert.ok(a.includes('<button class="mini ck-wide" data-ck-reply="1">Reply in chat</button>'), 'Reply in chat, hidden on a narrow screen');
  const two = t.checklistHtml(base({ ...on, ask: { at: 'x', text: 'Push the plan.\ngit add -- .plans/a.md' } }));
  assert.ok(two.includes('Push the plan.<br>git add -- .plans/a.md'), 'the owner message keeps its lines');
  // a long message in one paragraph: its first item shows, the rest folds; each lettered item gets its own line
  const long = '4 Dec 09:32. (A) Please confirm sprint intec. ' + 'x'.repeat(150) + ' (B) Push three plans. ' + 'y'.repeat(150) + ' (C) Six PRs wait.';
  const lg = t.checklistHtml(base({ ...on, ask: { at: 'x', text: long } }));
  assert.ok(lg.includes('<div class="ck-ask-sum">4 Dec 09:32.</div>'), 'the first line is the summary');
  assert.ok(lg.includes('<details class="ck-ask-more" data-ckfold="ask"><summary>Show the whole message (4 lines)</summary>'));
  assert.ok(lg.includes('<br>(A) Please confirm sprint intec.') && lg.includes('<br>(B) Push three plans.') && lg.includes('<br>(C) Six PRs wait.'));
  assert.ok(lg.indexOf('ck-ask-more') < lg.indexOf('data-ck-reply'), 'Reply in chat sits beside the fold');

  const leads = [{ project: 'acme-api', lead: 'lead', live: true, busy: true, asks: true }, { project: 'acme-web', lead: 'lead', live: false, busy: false, asks: false }];
  const l = t.checklistHtml(base({ ...on, leads }));
  assert.ok(l.includes('acme-api lead asks you'), 'a lead that asks shows in Needs you now');
  assert.match(l, /<button class="mini ck-wide" data-lead="acme-api" data-slot="lead">Open<\/button>/);
  assert.ok(!/data-lead="[^"]*"/.test(l.replace(/<button class="mini ck-wide" data-lead="[^"]*"[^>]*>/g, '')), 'every lead button is hidden on a narrow screen');
  assert.ok(!l.includes('ck-lead-st') && !t.ckCondBarHtml({ ...on, leads }).includes('acme-web'), 'the lead states are only on the chat tabs');
  assert.ok(!t.checklistHtml(base({ ...on, leads }), { project: 'acme-api', slug: 'lead' }).includes('data-lead=""'), 'no Conductor button in the checklist: the Conductor tab goes back');
  const idle = t.checklistHtml(base({ ...on, leads: [{ project: 'acme-api', lead: 'lead', live: true, busy: false, asks: false }] }));
  assert.ok(!idle.includes('Needs you now'), 'an idle lead needs nothing');
  assert.ok(idle.includes('<div class="ck-box ck-calm">Nothing needs you now.</div>'));

  // plan 3f D6: the slot that asks has its own Needs-you-now card, and its Open button opens that slot
  const slots = [{ project: 'acme-web', lead: 'lead', live: true, busy: false, asks: false }, { project: 'acme-web', lead: 'lead-2', live: true, busy: true, asks: true }];
  const s2 = t.checklistHtml(base({ ...on, leads: slots }));
  assert.ok(s2.includes('<b>acme-web lead-2 asks you</b><button class="mini ck-wide" data-lead="acme-web" data-slot="lead-2">Open</button>'), 'the Needs-you-now card names the slot');
  assert.ok(!s2.includes('acme-web lead asks you'), 'slot lead does not ask');
  // an entry with no lead field (an older server) is slot lead
  assert.ok(t.checklistHtml(base({ ...on, leads: [{ project: 'acme-api', live: true, asks: true }] })).includes('<b>acme-api lead asks you</b><button class="mini ck-wide" data-lead="acme-api" data-slot="lead">Open</button>'));

  // the conductor bar above the conductor chat: rounds, the go list (the checklist has no conductor box)
  assert.ok(!t.checklistHtml(base(on)).includes('ckRounds'));
  assert.match(t.ckCondBarHtml({ ...on, maxRounds: 2 }), /<option value="2" selected>2<\/option>/);
  assert.match(t.ckCondBarHtml(on), /<select id="ckRounds"><option value="ask" selected>ask<\/option>/);
  const opts = (h) => [...h.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(opts(t.ckCondBarHtml(on)), ['ask', '1', '2', '3', '4']);
  assert.deepEqual(opts(t.ckCondBarHtml({ ...on, rounds: { min: 2, max: 3 } })), ['ask', '2', '3'], 'the range comes from the server');
  // the token limit field: thousands of tokens, its range from the server; no range, no field
  assert.ok(t.ckCondBarHtml({ ...on, freshAtTokens: 300000 }).includes('<input type="number" id="ckFresh" min="50" max="1000" step="10" value="300"'));
  assert.ok(!t.ckCondBarHtml({ ...on, fresh: undefined }).includes('ckFresh'));

  // the board line of the Settings (plan 3c-2): Change with a board, Set board without one, the value escaped
  assert.ok(t.ckCondBarHtml({ ...on, board: 'example/1' }).includes('<div class="ck-rounds">Board: example/1 <button class="mini" id="ckBoard" data-board="example/1">Change</button></div>'));
  // the extra trusted PO logins: Add with none, the list and Change with some, every value escaped
  assert.ok(t.ckCondBarHtml(on).includes('<span class="dim">No extra PO logins</span> <button class="mini" id="ckTrusted" data-trusted="">Add</button></div>'));
  assert.ok(t.ckCondBarHtml({ ...on, trusted: ['ana-po', 'bea-po'] }).includes('PO logins: ana-po, bea-po <button class="mini" id="ckTrusted" data-trusted="ana-po, bea-po">Change</button></div>'));
  const evilT = t.ckCondBarHtml({ ...on, trusted: ['<b>x</b>"'] });
  assert.ok(!evilT.includes('<b>x</b>') && evilT.includes('data-trusted="&lt;b&gt;x&lt;/b&gt;&quot;"'));
  assert.ok(t.ckCondBarHtml({ ...on, board: null }).includes('<span class="dim">No board</span> <button class="mini" id="ckBoard" data-board="">Set board</button>'));
  const xb = t.ckCondBarHtml({ ...on, board: '<b>x</b>' });
  assert.ok(xb.includes('Board: &lt;b&gt;x&lt;/b&gt;') && !xb.includes('<b>x</b>'), 'the board value is escaped');

  // the plans the conductor started show their wait in the plan list, not in the bar
  const g = t.ckCondBarHtml({ ...on, go: [{ project: 'acme-api', slug: '20261201-090000-language-support', at: 'x', decisions: ['D1'], held: 'held by you' }] });
  assert.ok(!g.includes('language-support') && !g.includes('Started by the conductor') && !g.includes('<details'), 'no started-plans fold in the bar');
});

test('the page: every chat request names its chat through chatWho, chatQs or chatMetaKey', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  // the three helpers themselves are the only place that builds the project form
  const rest = src.replace(/^const (chatWho|chatQs|chatMetaKey) = .*$/gm, '');
  assert.doesNotMatch(rest, /\/api\/chat[\w/]*\?project=/, 'a /api/chat URL builds project= by hand');
  assert.doesNotMatch(rest, /project: c\.p\.project|project: ch\.p\.project/, 'a chat body names the project by hand');
  assert.doesNotMatch(rest, /chatMetas\[[\w.]*\.project\]/, 'chatMetas is keyed by the project by hand');
});

test('the page: ckCondBarHtml shows the conductor bar with its state, its switch, its counts and its fold; the checklist has no conductor box', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  const body = [
    TEXT_SRC.BT, TEXT_SRC.esc, TEXT_SRC.icon, pick(/^const escA = .*$/m),
    'const md = (s) => inline(s);', pick(/^const CK_CHIP = .*$/m), pick(/^function ledgerBody\(text\) \{[\s\S]*?\n\}$/m),
    'const ckJumpOff = new Set();', pick(/^function jumpCardHtml\(items, off\) \{[\s\S]*?\n\}$/m),
    ckSprintParts(pick), pick(/^const LEAD_SLUG = .*$/m), pick(/^function checklistHtml\(d, ckChat, part = 'all'\) \{[\s\S]*?\n\}$/m),
  ].join('\n');
  const t = new Function('projPill', 'inline', 'mdState', body + '\nreturn { checklistHtml, ckCondBarHtml };')(
    (name) => '<span class="ppill">' + name + '</span>', mdM.inline, mdM.mdState);
  const base = (conductor, group = 'acme') => ({ group, projects: [{ name: 'acme-api' }], ledger: { path: '~/x', exists: false, text: '' },
    chain: { tickets: [], untracked: [] }, questions: { items: [] }, ...(conductor ? { conductor } : {}) });
  const on = { on: true, freshAtTokens: 200000, queued: 2, sending: 0, paused: false, live: false, busy: false, asks: false, context: { used: 41000, max: 1000000 } };
  const h = t.ckCondBarHtml(on);
  // the tab names the conductor and the chat footer shows the context: the bar starts with the state, the count is its tooltip
  assert.ok(h.startsWith('<div class="ck-cond-top"><span class="ck-cond-st" title="2 events wait">closed</span>'));
  assert.ok(t.ckCondBarHtml({ ...on, live: true, busy: true }).includes('<span class="ck-cond-st" title="2 events wait">working</span>'), 'the state of the conductor chat');
  assert.ok(!h.includes('<b>Conductor</b>') && !h.includes('context') && !h.includes('ck-cond-n'), 'no name, no context, no count line');
  assert.match(h, /<input type="checkbox" id="ckCond" checked aria-label="Conductor on: it gets the events of this group and starts by itself"><i aria-hidden="true"><\/i>on<\/label>/);
  // the settings are set once: a ⚙ button in the top row opens them in a popover, so they take no room in the bar
  assert.ok(h.includes('<button type="button" class="mini ck-cond-gear" popovertarget="ckCondSet" aria-haspopup="true" title="Conductor settings" aria-label="Conductor settings">'), 'the ⚙ button');
  assert.ok(h.slice(0, h.indexOf('</div>')).includes('ck-cond-gear'), 'the ⚙ button is in the top row');
  assert.ok(h.includes('<div class="hdmenu ck-cond-set" id="ckCondSet" popover aria-label="Conductor settings"><b>Conductor settings</b><label class="ck-rounds" title="On: the lead chats run in the permission mode Auto'), 'the Auto mode switch is in the popover');
    assert.ok(h.includes('<input type="checkbox" id="ckLeadAuto"> Auto mode for lead chats</label>'), 'the lead Auto switch is in the fold, off by default');
  const pop = h.slice(h.indexOf('id="ckCondSet"'));
  for (const id of ['ckLeadAuto', 'ckRounds', 'ckBoard', 'ckTrusted']) assert.ok(pop.includes('id="' + id + '"') && h.indexOf('id="' + id + '"') > h.indexOf('id="ckCondSet"'), id + ' is in the popover');
  assert.ok(h.endsWith('</div></div>'), 'the popover closes the bar');
  assert.ok(!h.includes('paused') && !h.includes('asks you'));
  // the bar sits in the chat tab row: paused is a chip in its one line, before the closing tag of the top row
  const ps = t.ckCondBarHtml({ ...on, paused: true });
  assert.ok(ps.includes('</button><span class="chip bad" title="Send the conductor a message to go on">paused</span></div>'), 'paused is a chip at the end of the top row');
  assert.ok(t.ckCondBarHtml({ ...on, asks: true }).includes('<span class="chip bad" title="2 events wait">asks you</span>'));
  assert.match(t.ckCondBarHtml({ ...on, on: false }), /<input type="checkbox" id="ckCond" aria-label="[^"]+"><i aria-hidden="true"><\/i>off<\/label>/);
  assert.equal(t.ckCondBarHtml(null), '', 'no conductor field, no bar');
  assert.ok(!t.checklistHtml(base(on)).includes('ckCond') && !t.checklistHtml(base(on)).includes('ck-cond'), 'the checklist has no conductor box');
  const x = t.checklistHtml(base(on, '<b>x</b>'));
  assert.ok(!x.includes('<b>x</b>') && x.includes('&lt;b&gt;x&lt;/b&gt;'));
});

test('the page: checklistHtml shows what needs you first, escapes every value, links tickets and PRs, and keeps mdState.issues', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  const body = [
    TEXT_SRC.BT, TEXT_SRC.esc, TEXT_SRC.icon, pick(/^const escA = .*$/m),
    'const seenIssues = [];',
    'const md = (s) => { seenIssues.push(mdState.issues); return "<div class=\\"md\\">" + inline(s) + "</div>"; };',
    pick(/^const CK_CHIP = .*$/m), pick(/^function ledgerBody\(text\) \{[\s\S]*?\n\}$/m),
    'const ckJumpOff = new Set();',
    pick(/^function jumpCardHtml\(items, off\) \{[\s\S]*?\n\}$/m),
    ckSprintParts(pick),
    pick(/^const LEAD_SLUG = .*$/m), pick(/^function checklistHtml\(d, ckChat, part = 'all'\) \{[\s\S]*?\n\}$/m),
  ].join('\n');
  const t = new Function('projPill', 'inline', 'mdState', body + '\nreturn { checklistHtml, seen: () => seenIssues, cur: () => mdState.issues };')(
    (name) => '<span class="ppill">' + name + '</span>', mdM.inline, mdM.mdState);
  const OTHER = 'https://github.com/example/other/issues/';
  mdM.mdState.issues = OTHER;
  try {
  const goal = (over = {}) => ({
    group: 'acme-product',
    projects: [{ name: 'acme-api', short: '', color: '' }, { name: 'acme-web', short: '', color: '' }],
    ledger: { path: '~/.claude/pipeline-dashboard/groups/acme-product/ledger.md', exists: true,
      text: '# Ledger: acme-product\n\nGoals, holds and notes of this group. The dashboard computes the tickets, plans and PRs by itself.\n\n## Goals\n\n- Invoice export before 15 Dec, see #41\n\n## Holds\n\n## Notes\n', truncated: false },
    chain: { tickets: [{ key: 'example/acme-api#41', url: 'https://github.com/example/acme-api/issues/41', done: false, plans: [
      { project: 'acme-api', slug: '20261127-100000-invoice-export', title: 'Invoice export', step: 'needs-you',
        pr: { number: 7, state: 'OPEN', url: 'https://example.test/pull/7' }, waits: null, archived: false },
      { project: 'acme-web', slug: '20261127-110000-invoice-screen', title: 'Fix #41', step: 'waiting', pr: null,
        waits: [{ text: 'acme-api PR #7 merged', met: false, error: null }], archived: false },
    ] }, { key: 'example/acme-api#52', url: 'https://github.com/example/acme-api/issues/52', done: false, plans: [
      { project: 'acme-api', slug: '20261127-100000-invoice-export', title: 'Invoice export', step: 'needs-you',
        pr: { number: 7, state: 'OPEN', url: 'https://example.test/pull/7' }, waits: null, archived: false },
    ] }], untracked: [] },
    questions: { source: 'github', items: [], errors: [], full: false, note: 'No PO questions on the tickets of this group yet.', trusted: [] },
    ...over,
  });
  const h = t.checklistHtml(goal());
  assert.ok(!h.includes('<select'), 'no group picker: the group bars in the sidebar pick the group');
  assert.ok(h.includes('<h2>' + icon('checklist') + 'acme-product</h2>'));
  assert.ok(h.includes('acme-api · acme-web — updates every 5 s'));
  // "Needs you now" lists a plan in two tickets once, with its PR; a waiting plan is in no list (no Tickets box)
  const you = h.slice(h.indexOf('Needs you now'), h.indexOf('data-ckv="sprint"'));
  assert.equal(you.split('class="ck-yt" href="#" data-sopen="acme-api/20261127-100000-invoice-export"').length - 1, 1);
  assert.ok(you.includes('<a class="ck-pr" href="#" data-sopen="acme-api/20261127-100000-invoice-export" data-ptab="plan" title="Open the plan of PR #7">PR #7</a>'));
  // a plan in no sprint: its two tickets show as plain numbers, each once
  assert.ok(you.includes('<span class="ck-mtks"><span class="ck-mtk" title="example/acme-api#41">#41</span> <span class="ck-mtk" title="example/acme-api#52">#52</span></span>'));
  assert.ok(!h.includes('invoice-screen') && !h.includes('<h3>Tickets</h3>'), 'a waiting plan is not shown');
  assert.ok(!h.includes('No PO questions on the tickets of this group yet.'), 'no Questions box');
  assert.ok(!h.includes('None yet. Questions from agents'));
  assert.match(h, /<\/details><button class="mini" id="ckEdit"/, 'Edit is beside the Goals fold');
  for (const [, title] of h.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/g)) assert.doesNotMatch(title, /<button/, 'no button inside a fold title');
  const poQuestions = () => {
  // the checklist has no Questions box: the PO answers go to the conductor as po-answer events, not to the owner's page
  const qi = (over) => ({ id: 's1-q1', plan: 's1', project: 'acme-web', kind: 'check-after-push', n: 1, text: 'Default sort of the new list.',
    options: ['A', 'B'], shipped: 'A', ticket: 'example/acme-web#31', ticketUrl: 'https://github.com/example/acme-web/issues/31',
    url: 'https://github.com/example/acme-web/issues/31#issuecomment-1', askedAt: '2026-12-01T10:00:00Z', state: 'open', answer: null, note: null, ...over });
  const qh = t.checklistHtml(goal({ questions: { source: 'github', note: '', full: true, trusted: ['ana-po'], errors: [], items: [qi()] } }));
  assert.ok(!qh.includes('<h3>Questions') && !qh.includes('data-ckfold="questions"') && !qh.includes('Default sort of the new list.'), 'no Questions box');
  assert.ok(!qh.includes('id="ckTrusted"'), 'the PO logins are in the conductor settings, not in the checklist');
  };
  // the ledger shows the written goal under its heading; the template title, help line and empty sections are gone
  assert.ok(h.includes('Goals &amp; rules'));
  assert.ok(h.includes('Invoice export before 15 Dec'));
  assert.ok(!h.includes('Ledger: acme-product') && !h.includes('Goals, holds and notes of this group'));
  assert.ok(!h.includes('## Holds') && !h.includes('## Notes'));
  assert.ok(!h.includes('pipeline-dashboard/groups/acme-product/ledger.md<'), 'the file path is only in the ✎ Edit tooltip');
  // a bare #41 in the ledger or in a title is not linked to the issues of the plan that is open
  assert.deepEqual(t.seen(), ['']);
  assert.equal(t.cur(), OTHER);
  assert.ok(!h.includes(OTHER + '41'));
  // nothing waits for the owner: no "Needs you now" part
  assert.ok(!t.checklistHtml(goal({ chain: { tickets: [], untracked: [] } })).includes('Needs you now'));
  assert.match(t.checklistHtml(goal({ chain: { tickets: [], untracked: [] } })), /Nothing needs you now\./);

  const bad = '<img src=x onerror=alert(1)>';
  const q = 'https://github.com/x/y"onmouseover="a/issues/41';
  const x = t.checklistHtml(goal({ group: bad, projects: [{ name: bad }], chain: { tickets: [{ key: 'x/y#41', url: q, done: false, plans: [
    { project: 'acme-api', slug: 's1', title: bad, step: 'needs-you', pr: { number: 9, state: 'OPEN', url: q }, waits: null, archived: false },
  ] }], untracked: [] } }));
  assert.ok(!x.includes('<img'), 'markup is escaped');
  assert.ok(!x.includes('onmouseover="'), 'a " in a URL is &quot;');
  // the escaped values are still shown: the group name and the title; the PR URL is not in the card (the PR opens inside)
  const shownBad = '&lt;img src=x onerror=alert(1)&gt;';
  assert.ok(x.includes('<h2>' + icon('checklist') + shownBad + '</h2>'), 'the group name is shown, escaped');
  assert.ok(x.includes('data-sopen="acme-api/s1"') && x.split(shownBad).length > 2, 'the title is shown, escaped');
  assert.ok(!x.includes('github.com/x/y') && x.includes('data-sopen="acme-api/s1" data-ptab="plan" title="Open the plan of PR #9">PR #9</a>'), 'no PR URL, the PR opens the plan');

  for (const ledger of [{ path: '~/x', exists: false, text: '', truncated: false },
    { path: '~/x', exists: true, text: '# Ledger: acme-product\n\nGoals, holds and notes of this group. x\n\n## Goals\n\n## Holds\n\n## Notes\n', truncated: false }])
    assert.match(t.checklistHtml(goal({ ledger })), /Nothing written yet\. ✎ Edit adds the goals/, 'a missing or empty ledger says how to start');
  const err = t.checklistHtml(goal({ ledger: { path: '~/x', exists: true, text: '', truncated: false, error: 'Cannot read the ledger: <EACCES>' } }));
  assert.ok(err.includes('Cannot read the ledger: &lt;EACCES&gt;'));
  assert.match(t.checklistHtml(goal({ ledger: { path: '~/x', exists: true, text: '## Goals\n\nA\n', truncated: true } })), /larger than 256 KB/);
  assert.equal(t.cur(), OTHER, 'mdState.issues is back after each call');
  // the Contracts jump box is at the end of the now part, only when the answer has watched paths
  assert.ok(!h.includes('Contracts jump'), 'no contracts: no box');
  const j = t.checklistHtml(goal({ contracts: [{ project: 'acme-web', path: 'contracts', branch: 'main', pin: 'a'.repeat(40), tip: 'b'.repeat(40),
    state: 'now', recommended: [], drafts: [], blockers: [] }] }));
  assert.ok(j.indexOf('Needs you now') < j.indexOf('<h3>Contracts jump</h3>') && j.indexOf('<h3>Contracts jump</h3>') < j.indexOf('data-ckv="sprint"'));
  // needs-triage pipeline tickets: rows in "Needs you now", also when no plan needs the owner
  assert.ok(!h.includes('ck-triage'), 'no triage field: no triage row');
  const empty = { tickets: [], untracked: [] };
  const tr = t.checklistHtml(goal({ chain: empty, triage: {
    items: [{ project: 'acme-web', repo: 'acme/web', number: 89, title: '<b>Total</b> is null', url: 'https://github.com/acme/web/issues/89' }],
    errors: [{ project: 'acme-api', error: 'HTTP 502 <x>' }], full: true } }));
  const box = tr.slice(0, tr.indexOf('data-ckv="sprint"'));
  for (const s of ['Needs you now', 'ck-triage', '<b>Triage (1)</b>', 'href="https://github.com/acme/web/issues/89"', '>#89' + icon('external', 'after') + '</a>',
    '&lt;b&gt;Total&lt;/b&gt; is null', 'acme-api: HTTP 502 &lt;x&gt;', 'A repo has more triage tickets: only its newest 100 are shown.'])
    assert.ok(box.includes(s), 'in the now part: ' + s);
  assert.ok(!tr.includes('<b>Total</b>'), 'the issue title is escaped');
  assert.ok(!t.checklistHtml(goal({ chain: empty, triage: { items: [], errors: [], full: false } })).includes('Needs you now'),
    'no plan and no triage ticket: no box');
  // the PO questions run last: each render calls md() once, and the mdState.issues check above counts those calls
  poQuestions();
  // the error lines of the checklist and its siblings are red; the pill text is mixed with --fg for contrast
  const css = pageCss();
  // the error line of the Start sprint dialog (#spconfirmerr, in #boarddlg outside .ckv) is red too
  assert.match(css, /\.ckv \.bad, #grperr, #boarderr, #spconfirmerr, \.instable td\.bad, #mergedcard pre\.bad \{ color:var\(--bad\); \}/);
  assert.match(css, /\.ppill \{[^}]*color:color-mix\(in srgb, var\(--pc\) 55%, var\(--fg\)\);/);
  } finally { mdM.mdState.issues = ''; }
});

test('the page: jumpCardHtml shows each state, keeps the unticked boxes and escapes every value', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const body = [TEXT_SRC.BT, TEXT_SRC.esc, TEXT_SRC.icon, pick(/^const escA = .*$/m),
    pick(/^function jumpCardHtml\(items, off\) \{[\s\S]*?\n\}$/m)].join('\n');
  const t = new Function('projPill', body + '\nreturn { jumpCardHtml };')((name) => '<span class="ppill">' + name + '</span>');
  const pin = 'a'.repeat(40), tip = 'b'.repeat(40);
  const card = (over) => ({ project: 'acme-web', path: 'contracts', branch: 'main', pin, tip, relation: 'behind', behind: true,
    upstream: 'acme-api', error: null, state: 'batch', recommended: [], drafts: [], blockers: [], ...over });
  const batch = card({ recommended: [{ number: 41, title: 'Add invoice fields', url: 'https://example.test/pull/41' },
    { number: 42, title: 'Rename total', url: 'https://example.test/pull/42' }], drafts: [{ number: 44, title: 'WIP', url: 'https://example.test/pull/44' }] });
  const h = t.jumpCardHtml([batch], new Set());
  assert.ok(h.includes('Contracts jump'));
  assert.ok(h.includes('Recommended: one jump after #41, #42 (#44 is a draft, left out)'));
  assert.equal((h.match(/data-jpr=/g) || []).length, 2);
  assert.equal((h.match(/ checked>/g) || []).length, 2);
  assert.equal((h.match(/data-jconfirm=/g) || []).length, 1);
  assert.ok(h.includes('aaaaaaa → bbbbbbb'));
  const off = t.jumpCardHtml([batch], new Set(['acme-web\ncontracts#42']));
  assert.match(off, /data-jpr="41" checked>/);
  assert.match(off, /data-jpr="42">/, 'the unticked #42 has no checked');
  const two = t.jumpCardHtml([card({ recommended: batch.recommended, drafts: [{ number: 44 }, { number: 45 }] })], new Set());
  assert.ok(two.includes('(#44, #45 are drafts, left out)'));
  const now = t.jumpCardHtml([card({ state: 'now' })], new Set());
  assert.ok(now.includes('Jump now to bbbbbbb'));
  assert.ok(now.includes('data-jconfirm'));
  // open drafts are named: "no open PR" would be wrong while they are open
  const nowDraft = t.jumpCardHtml([card({ state: 'now', drafts: [{ number: 44 }] })], new Set());
  assert.ok(nowDraft.includes('No open, non-draft PR upstream (#44 is a draft, left out). Jump now to bbbbbbb'), nowDraft);
  assert.ok(t.jumpCardHtml([card({ state: 'up-to-date', drafts: [{ number: 44 }, { number: 45 }] })], new Set())
    .includes('(#44, #45 are drafts, left out)'));
  const slug = '20261128-091500-contracts-jump-contracts';
  const blocked = t.jumpCardHtml([card({ state: 'blocked', blockers: [{ slug, archived: false, pr: null, pushed: false, push: 'git push origin main' }] })], new Set());
  assert.ok(blocked.includes('data-sopen="acme-web/' + slug + '"'));
  assert.ok(blocked.includes('not on origin yet' + icon('x', 'after')));
  assert.ok(blocked.includes('git push origin main'));
  assert.ok(!blocked.includes('data-jconfirm'), 'no Confirm while a jump plan is on its way');
  const unread = t.jumpCardHtml([card({ state: 'blocked', blockers: [{ slug: null, error: 'HTTP 502' }] })], new Set());
  assert.ok(unread.includes('Cannot read the open PRs of this repo: HTTP 502'));
  assert.ok(!t.jumpCardHtml([card({ state: 'diverged' })], new Set()).includes('data-jconfirm'));
  const bad = '<img src=x onerror=alert(1)>';
  const e = t.jumpCardHtml([card({ state: 'error', error: bad })], new Set());
  assert.ok(!e.includes('<img') && e.includes('&lt;img src=x'));
  const tb = t.jumpCardHtml([card({ recommended: [{ number: 41, title: bad, url: 'https://example.test/pull/41' }] })], new Set());
  assert.ok(!tb.includes('<img') && tb.includes('&lt;img src=x'));
  assert.equal(t.jumpCardHtml([], new Set()), '');
  assert.equal(t.jumpCardHtml(undefined, new Set()), '');
  // a base item and a sprint item of one path: two cards, two Confirm buttons with their own keys
  const pair = t.jumpCardHtml([card({ state: 'now', sprint: null }), card({ state: 'now', sprint: 'demo', branch: 'sprint/demo' })], new Set());
  assert.deepEqual([...pair.matchAll(/data-jconfirm="([^"]*)"/g)].map((m) => m[1]), ['acme-web\ncontracts', 'acme-web\ncontracts\ndemo']);
  assert.ok(pair.includes('<b>contracts</b> · sprint demo') && pair.includes('(origin/sprint/demo)'));
});

