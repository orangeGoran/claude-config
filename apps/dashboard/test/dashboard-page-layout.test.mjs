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
import { sameNameIn, writeVersioned } from '../../../scripts/page-versions.mjs';
import { QA_ICON, QA_ICON_URI } from '../../../skills/browser-usability-test/scripts/qa-icon.mjs';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from './dashboard-helpers.mjs';
import { planStamp, LEAD_SLUG, EVENTS_HEAD, batchText, SCOUT_NEEDS, FLEET_NEEDS, SPRINTS_NEEDS, taskLines, GITHUB_NEEDS, LAUNCH_NEEDS, FAST_LANE_NEEDS, insM, textM, mdM, slotWaiting } from './dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

import { ckSprintParts, sprintItem, sprintPage } from './dashboard-page-helpers.mjs';

test('the page: appStatus() counts what needs you and what works, and sees unsent work', () => {
  const src = readFileSync(new URL('../page/js/shell/keys.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^function appStatus\(\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has appStatus()');
  // the real chatGroups() of features/chat/chats-side.js, cut from its text (a test/ file imports no new feature)
  const cg = readFileSync(new URL('../features/chat/chats-side.js', import.meta.url), 'utf8').match(/^export function chatGroups\(projects\) \{[\s\S]*?\n\}$/m);
  assert.ok(cg, 'chats-side.js has chatGroups()');
  const chatGroups = new Function(cg[0].replace('export ', '') + '\nreturn chatGroups;')();
  // a stand-in field: value and defaultValue as the page drew it
  const field = (id, value, defaultValue = '', more = {}) => ({ id, value, defaultValue, readOnly: false, disabled: false, type: 'text', ...more });
  const run = ({ plans = [], pcs = [], state = [], fields = [], draft = {}, imgs = {}, settingsOpen = false, dirty = false, boot = 'boot-1' } = {}) => {
    // the stand-in honours the selector for search inputs: a search field is found only when the selector asks for it
    const document = { querySelectorAll: (sel) => fields.filter((f) => f.type !== 'search' || sel.includes('input[type=search]')) };
    const byId = (id) => (id === 'logpane' ? { classList: { contains: () => settingsOpen } } : id === 'saveReg' ? (settingsOpen ? {} : null) : null);
    const boardCol = (p) => (p.needs ? 'needs' : p.failed ? 'failed' : 'todo');
    const starting = (p) => !!p.starting;
    return new Function('plans', 'pcs', 'state', 'chatGroups', 'boardCol', 'starting', 'byId', 'document', 'settingsDirty', 'chatDraft', 'chatImgs', 'PAGE_BOOT',
      m[0] + '\nreturn appStatus();')(plans, pcs, state, chatGroups, boardCol, starting, byId, document, () => dirty, draft, imgs, boot);
  };
  // the conductors and lead chats of a group count too (D8): a conductor that asks counts once, a busy lead works
  const group = { chatsInfo: { group: 'acme-group', conductor: { on: true, live: true, busy: false, asks: true, ask: { at: '2026-12-11T10:00:00Z', text: 'Merge PR 12?' } },
    leads: [{ project: 'acme', lead: 'lead-1', live: true, busy: true, asks: false }], sprints: [] } };
  const base = run({ plans: [{ needs: true }, { live: true }] });
  const withGroup = run({ plans: [{ needs: true }, { live: true }], state: [{ name: 'acme', ...group }, { name: 'northwind', ...group }] });
  assert.equal(withGroup.needs, base.needs + 1, 'the conductor that asks counts once, also with two projects in its group');
  assert.equal(withGroup.working, base.working + 1, 'the busy lead chat counts');
  const leadAsks = run({ state: [{ name: 'acme', chatsInfo: { group: 'g', conductor: null, leads: [{ project: 'acme', lead: 'lead-2', busy: false, asks: true }], sprints: [] } }] });
  assert.equal(leadAsks.needs, 1, 'a lead chat that asks needs you');
  assert.equal(leadAsks.working, 0);
  const s = run({ plans: [{ needs: true }, { live: true }, { chatting: true }, { starting: true }, {}, { failed: true, chatWaits: 1 }] });
  assert.equal(s.needs, 2, 'the Needs you column, plus a chat that asks in another column');
  assert.equal(s.working, 3);
  assert.equal(s.typing, false);
  assert.equal(s.boot, 'boot-1');
  // the project chats of the ⌘N sheet count too: one asks, one works, one is idle
  const c = run({ plans: [{ needs: true }], pcs: [{ chatWaits: 1 }, { chatting: true }, {}] });
  assert.equal(c.needs, 2, 'a project chat that asks needs you');
  assert.equal(c.working, 1, 'a busy project chat keeps the Mac awake');
  // unsent work
  assert.equal(run({ fields: [field('cin', 'draft')] }).typing, true);
  assert.equal(run({ fields: [field('cin', '  ')] }).typing, true, 'only spaces still differ from what the page drew');
  assert.equal(run({ fields: [field('other', 'x')] }).typing, true, 'a field that has no focus counts too');
  assert.equal(run({ fields: [field('lcmd', 'npm run x', '', { getClientRects: () => [] })] }).typing, true, 'a field off screen (a closed form) counts too');
  assert.equal(run({ settingsOpen: true, dirty: true }).typing, true, 'open Settings with unsaved rows');
  assert.equal(run({ draft: { 'acme/b': 'later' } }).typing, true, 'the draft of a chat that is not on screen');
  assert.equal(run({ imgs: { 'acme/b': [{ url: 'data:' }] } }).typing, true, 'a pasted image');
  // no unsent work
  assert.equal(run({ fields: [field('scandir', '~/Workspace', '~/Workspace')] }).typing, false, 'a field as drawn');
  assert.equal(run({ fields: [field('', 'cd x && claude', '', { readOnly: true })] }).typing, false, 'a read-only copy row');
  assert.equal(run({ fields: [field('d', 'x', '', { disabled: true })] }).typing, false, 'a disabled field');
  assert.equal(run({ fields: [field('', 'acme', '', { type: 'search' })] }).typing, false, 'a search filter (the closed project picker filter)');
  assert.equal(run({ fields: [field('q', 'acme'), field('palq', 'demo'), field('notetext', 'todo')] }).typing, false, 'the search boxes and the sticky note');
  assert.equal(run({ settingsOpen: true, dirty: false }).typing, false);
  assert.equal(run({ settingsOpen: false, dirty: true }).typing, false, 'Settings closed');
  assert.equal(run({ draft: { 'acme/b': '   ' }, imgs: { 'acme/b': [] } }).typing, false, 'a blank draft and no images');
});

test('the page: a saved Settings or launcher form leaves no fields that appStatus() counts as unsent work', () => {
  const src = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const drop = readFileSync(new URL('../features/chat/log.js', import.meta.url), 'utf8').replaceAll('export ', '').match(/^function dropLogForm\(\) \{.*\}$/m);
  assert.ok(drop, 'main.js has dropLogForm()');
  const el = { innerHTML: '<input type="text" value="x">', _raw: 'old' };
  new Function('byId', drop[0] + '\ndropLogForm();')(() => el);
  assert.equal(el.innerHTML, '', 'the form fields are gone');
  assert.equal(el._raw, null, 'the next report view draws again');
  // closeLog() only hides the pane, so each save path empties it first
  assert.ok(readFileSync(path.join(path.dirname(SCRIPT), 'features/settings/panel.js'), 'utf8').includes("if (r.ok) { dropLogForm(); closeLog(); refresh(); }"), 'Save changes in Settings');
  assert.ok(readFileSync(path.join(path.dirname(SCRIPT), 'features/settings/launcher.js'), 'utf8').includes('else { dropLogForm(); closeLog(); renderDetail(false); }'), 'Save launcher');
});

test('the page: ⏳ Starting shows only starting plans; the waiting group shows the owner\'s start order, then the line by place', () => {
  const src = readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const rows = readFileSync(new URL('../page/js/ship/plan-rows.js', import.meta.url), 'utf8').replaceAll('export ', '');
  const body = [rows.match(/^const startRank = .*$/m)[0], pick(/^ {2}const linePos = .*$/m), pick(/^ {2}const startSort = .*$/m),
    pick(/^ {2}const launching = .*$/m), pick(/^ {2}const waiting = .*$/m)].join('\n');
  const starting = (p) => p.launch && p.launch.state === 'starting';
  const inLine = (p) => p.launch && p.launch.state === 'queued';
  const inPick = [
    { key: 'demo/one', launch: { state: 'queued', position: 1 } },
    { key: 'demo/three', launch: { state: 'queued', position: 3 } },
    { key: 'demo/idle', launch: null },
    { key: 'demo/two', launch: { state: 'queued', position: 2 } },
    { key: 'demo/go', launch: { state: 'starting' } },
  ].map((p) => ({ hasPipeline: true, ...p }));
  const run = (list) => new Function('starting', 'inLine', 'slotWaiting', 'inPick', body + '\nreturn { launching, waiting };')(starting, inLine, slotWaiting, list);
  const keys = (l) => l.map((p) => p.key);
  assert.deepEqual(keys(run(inPick).launching), ['demo/go']);
  assert.deepEqual(keys(run(inPick).waiting), ['demo/one', 'demo/two', 'demo/three']);
  // the owner's order (startRank) wins over the place in the line; a plan with no rank comes after the ranked ones
  const ranked = inPick.map((p) => ({ ...p, startRank: { 'demo/three': 0, 'demo/one': 1 }[p.key] ?? null }));
  assert.deepEqual(keys(run(ranked).waiting), ['demo/three', 'demo/one', 'demo/two']);
});

test('the page: the run strip has the Ready, waiting for a run slot group with slotLabel rows and the Hold / Release button', () => {
  const src = readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const m = src.match(/^function renderList\(\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has renderList');
  const fn = m[0];
  assert.match(fn, /stripGroup\('wc', icon\('queue'\) \+ 'Ready, waiting for a run slot', sWaiting, waitRow, \[\], ordNote\)/);
  assert.match(fn, /stripGroup\('wc', icon\('wait'\) \+ 'Starting', sLaunching, \(p\) => stripRow\(p, 'warn', 'setting up…', ''\)\)/);
  assert.match(fn, /slotLabel\(p\)/);
  assert.match(fn, /data-hold="' \+ escA\(p\.key\) \+ '" data-on="' \+ \(p\.hold \? '0' : '1'\) \+ '">' \+ \(p\.hold \? icon\('play'\) \+ 'Release' : icon\('pause'\) \+ 'Hold'\)/);
  assert.match(fn, /post\('\/api\/hold', \{ project: p\.project, slug: p\.slug, hold: el\.dataset\.on === '1' \}, true\)/);
  assert.match(fn, /sWaiting\.length/, 'the strip shows when only waiting plans exist');
});

test('the page: an alert names the plan like its tab, not by its file name', () => {
  const src = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const selectedSrc = readFileSync(new URL('../features/pr/selected-lines.js', import.meta.url), 'utf8');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const alerts = readFileSync(new URL('../page/js/alerts/alerts.js', import.meta.url), 'utf8');
  const body = [pick(/^const tabTitle = .*$/m), alerts.replaceAll('ctx.', '').replace('export function alertBody', 'function alertBody').match(/^function alertBody.*$/m)[0]].join('\n');
  const alertBody = new Function('projLook', body + '\nreturn alertBody;')(() => ({ short: 'acme-web' }));
  assert.equal(alertBody({ project: 'acme-web', title: 'Claim type: empty and clear fields', slug: '20261123-204723-claim', pr: { number: 903 } }),
    'acme-web · PR #903 / Claim type: empty and clear fields');
  assert.equal(alertBody({ project: 'acme-web', title: '20261123-204723-claim', slug: '20261123-204723-claim' }), 'acme-web / claim');
  const calls = (src + '\n' + selectedSrc + '\n' + alerts).split('\n').filter((l) => /alertUser\('/.test(l) || /^\s+alertBody\(p\)|p\.project \+ ' \/ ' \+ p\.file, p\.key/.test(l));
  assert.ok(calls.length >= 4 && calls.every((l) => !/p\.file/.test(l)), 'no alert uses the file name');
});

test('the page: the merged card shows for a fresh merge or a worktree left on disk, until you close it', () => {
  const src = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const moduleSrc = readFileSync(new URL('../features/pr/merged-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const pick = (re) => { const m = (src + moduleSrc).match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const shows = new Function(pick(/^const MERGED_CARD_DAYS = .*$/m) + '\n' +
    pick(/^function mergedCardShows\(p, closed, now\) \{[\s\S]*?\n\}$/m) + '\nreturn mergedCardShows;')();
  const now = Date.parse('2026-11-25T12:00:00Z'), day = 86400000;
  const merged = (daysAgo, more = {}) => ({ key: 'acme/a', pr: { state: 'MERGED', mergedAt: new Date(now - daysAgo * day).toISOString() }, ...more });
  const none = new Set();
  assert.equal(shows(merged(1), none, now), true, 'merged yesterday');
  assert.equal(shows(merged(30), none, now), false, 'an old merge stays quiet');
  assert.equal(shows(merged(30, { worktree: true }), none, now), true, 'an old merge with its worktree still on disk');
  assert.equal(shows(merged(1), new Set(['acme/a']), now), false, 'closed with Okay, close');
  assert.equal(shows({ key: 'acme/a', pr: { state: 'OPEN' } }, none, now), false);
  assert.equal(shows({ key: 'acme/a' }, none, now), false);
  assert.equal(shows(null, none, now), false);
  // – hides the card without closing the plan; the merged line has a button that shows it again
  assert.match(src + moduleSrc, /if \(small\) \{ M\.hidden = true; return; \}/);
  assert.match(src + moduleSrc, /const mergedCardButton = \(p\) => mergedCardShows\(p, mergedClosed, Date\.now\(\)\)/);
  // a narrow window (600 px or less): the card starts hidden; Merged card shows it, – hides it again
  assert.ok(moduleSrc.includes('small = mergedCardHidden(p.key, mergedSmall, mergedOpened, mergedNarrow())'), 'paint reads the narrow rule');
  assert.ok(moduleSrc.includes('mergedOpened.add(b.dataset.mcopen)'), 'Merged card shows the card on a narrow window');
  assert.ok(moduleSrc.includes('mergedOpened.delete(p.key)'), '– hides it again on a narrow window');
  const init = moduleSrc.match(/^function initMergedCard\(operations\) \{[\s\S]*?\n\}$/m);
  assert.ok(init, 'merged-card.js has initMergedCard');
  assert.ok(init[0].includes('matchMedia(MERGED_NARROW)') && init[0].includes("addEventListener('change'"), 'the card follows a resize across 600 px');
  const css = readFileSync(new URL('../page/js/pr/merged.css', import.meta.url), 'utf8');
  const narrowRule = css.indexOf('@media (max-width:600px) { #mergedcard { right:16px; } }');
  assert.ok(narrowRule > css.indexOf('#mergedcard {') && css.indexOf('#mergedcard {') >= 0, 'a narrow window puts the card at the right edge, after the base rule');
  assert.equal(shows(merged(1, { kind: 'upgrade' }), none, now), true, 'a merged bootstrap upgrade run shows the card too');
  // one merged line for every detail view (plan, worktree, upgrade run), with the button
  assert.equal(((src + moduleSrc).match(/'<\/span>' \+ mergedCardButton\(p\) \+ '<a href="'/g) || []).length, 1, 'one merged line builder');
  assert.equal(((src + moduleSrc).match(/class="mergedline"/g) || []).length, 1, 'no copy of the merged line');
  assert.equal(((src + moduleSrc + readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + readFileSync(new URL('../features/pr/worktree-view.js', import.meta.url), 'utf8') + readFileSync(path.join(path.dirname(SCRIPT), 'features/settings/panel.js'), 'utf8')).match(/\$\{mergedLine\(p\)\}/g) || []).length, 3, 'the plan, worktree and upgrade views use it');
});

test('the page: the sticky note stays inside the window, and the page has its menu button and note', async () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'shell', 'sticky-note.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^function noteClamp\([\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has noteClamp');
  const noteClamp = new Function(m[0] + '\nreturn noteClamp;')();
  assert.deepEqual(noteClamp(100, 50, 240, 180, 1440, 900), { x: 100, y: 50 }, 'inside: unchanged');
  assert.deepEqual(noteClamp(1400, 880, 240, 180, 1440, 900), { x: 1200, y: 720 }, 'past the right and bottom edges');
  assert.deepEqual(noteClamp(-30, -10, 240, 180, 1440, 900), { x: 0, y: 0 }, 'past the left and top edges');
  assert.deepEqual(noteClamp(10, 10, 240, 180, 200, 100), { x: 0, y: 0 }, 'a window smaller than the note keeps its top bar visible');
  // the resize grip: a minimum size, and never past the window edge
  const ns = src.match(/^function noteSize\([\s\S]*?\n\}$/m);
  assert.ok(ns, 'main.js has noteSize');
  const noteSize = new Function(ns[0] + '\nreturn noteSize;')();
  assert.deepEqual(noteSize(320, 260, 100, 50, 1440, 900), { w: 320, h: 260 }, 'inside: the new size');
  assert.deepEqual(noteSize(40, 20, 100, 50, 1440, 900), { w: 160, h: 110 }, 'too small: the minimum size');
  assert.deepEqual(noteSize(900, 900, 1000, 500, 1440, 900), { w: 440, h: 400 }, 'too big: it stops at the right and bottom edges');
  assert.match(src, /byId\('notegrip'\)\.addEventListener\('pointerdown'/, 'the grip resizes the note');
  // the alert lock: a request that the browser always rejects must not loop (it froze the Mac app's page)
  const cl = readFileSync(new URL('../page/js/alerts/alerts.js', import.meta.url), 'utf8').match(/^function claimAlertLead\([\s\S]*?\n\}$/m);
  assert.ok(cl, 'main.js has claimAlertLead');
  const lockRun = (err) => new Function('navigator', 'setTimeout', 'let alertLead = false, alertLeadWait = null;\n' + cl[0] +
    '\nreturn { claim: claimAlertLead, lead: () => alertLead };');
  let calls = 0, timers = [];
  const rejecting = (name) => ({ locks: { request: () => { calls++; return Promise.reject(Object.assign(new Error('no'), { name })); } } });
  const broken = lockRun()(rejecting('InvalidStateError'), (f) => timers.push(f));
  broken.claim(false);
  await new Promise((r) => setImmediate(r));
  assert.equal(calls, 1, 'a broken lock is asked once, not in a loop');
  assert.equal(broken.lead(), true, 'with broken locks the tab rings itself');
  calls = 0; timers = [];
  const stolen = lockRun()(rejecting('AbortError'), (f) => timers.push(f));
  stolen.claim(false);
  await new Promise((r) => setImmediate(r));
  assert.equal(calls, 1, 'a stolen lock does not ask again in the same microtask');
  assert.equal(timers.length, 1, 'a stolen lock waits in line again on a timer');
  assert.equal(stolen.lead(), false, 'another tab has the lock');
  // the note runs away from the clicked part of the page
  const d = src.match(/^function noteDodge\([\s\S]*?\n\}$/m);
  assert.ok(d, 'main.js has noteDodge');
  const noteDodge = new Function(m[0] + '\n' + d[0] + '\nreturn noteDodge;')();
  const box = { l: 1000, t: 100, r: 1400, b: 300 };
  assert.equal(noteDodge(100, 100, 240, 180, box, 1440, 900, 12), null, 'the note does not cover the click: it stays');
  assert.deepEqual(noteDodge(1160, 90, 240, 180, box, 1440, 900, 12), { x: 1160, y: 312 }, 'it covers the click: it moves to the nearest free side (below)');
  const tall = { l: 1000, t: 0, r: 1440, b: 900 };
  assert.deepEqual(noteDodge(1160, 90, 240, 180, tall, 1440, 900, 12), { x: 748, y: 90 }, 'a full-height column: it moves to its left');
  assert.equal(noteDodge(0, 0, 240, 180, { l: 0, t: 0, r: 1440, b: 900 }, 1440, 900, 12), null, 'no better place: it stays');
  // the note moves to another district (plan list, middle page, chat) when you click the district it is in
  const dd = src.match(/^function noteDistrict\([\s\S]*?\n\}$/m);
  assert.ok(dd, 'main.js has noteDistrict');
  const noteDistrict = new Function(dd[0] + '\nreturn noteDistrict;')();
  const ds = (at = {}) => [{ id: 'list', l: 0, t: 50, r: 320, b: 900, at: at.list || 0 }, { id: 'main', l: 320, t: 50, r: 1040, b: 900, at: at.main || 0 },
    { id: 'chat', l: 1040, t: 50, r: 1440, b: 900, at: at.chat || 0 }];
  assert.deepEqual(noteDistrict(40, 50, 240, 180, ds(), 'list'), { x: 1120, y: 50 }, 'a click in the list: the note goes to the farthest district, at the same relative place');
  assert.deepEqual(noteDistrict(40, 50, 240, 180, ds({ chat: 5 }), 'list'), { x: 560, y: 50 }, 'it goes to the district you clicked longest ago');
  assert.equal(noteDistrict(1100, 400, 240, 180, ds(), 'list'), null, 'a click in another district: the note stays');
  assert.deepEqual(noteDistrict(980, 400, 240, 180, ds(), 'main'), { x: 1040, y: 400 }, 'mostly in the chat, over the edge of the clicked page: fully into the chat');
  assert.equal(noteDistrict(40, 50, 240, 180, ds().slice(0, 1), 'list'), null, 'no other district: it stays');
  // the side pane (logs, reports) is a district too: it cuts the districts that start left of it
  const nb = src.match(/^const noteDistricts = [^\n]*\n[\s\S]*?^function noteDistrictBoxes\(\) \{[\s\S]*?\n\}$/m);
  assert.ok(nb, 'main.js has noteDistricts and noteDistrictBoxes');
  const rects = { '#logpane': [920, 0, 1440, 900], aside: [0, 50, 320, 900], '#detail': [320, 50, 1440, 900] };
  const fakeDoc = { querySelector: (sel) => (rects[sel] ? { hidden: false, offsetWidth: 1, getBoundingClientRect: () => { const [l, t, r, b] = rects[sel]; return { left: l, top: t, right: r, bottom: b }; } } : null) };
  const boxes = new Function('document', nb[0] + '\nreturn noteDistrictBoxes;')(fakeDoc);
  assert.deepEqual(boxes().map((x) => [x.id, x.l, x.r]), [['pane', 920, 1440], ['list', 0, 320], ['main', 320, 920]], 'the open pane cuts the middle page at its left edge');
  assert.deepEqual(noteDistrict(1000, 300, 240, 180, boxes(), 'pane'), { x: 23, y: 329 }, 'a scroll in the side pane: the note leaves the pane, never to a place under it');
  rects['#logpane'] = null;
  assert.deepEqual(boxes().map((x) => [x.id, x.l, x.r]), [['list', 0, 320], ['main', 320, 1440]], 'a closed pane: the districts are as before');
  // the pane beside the chat (1440 px: .wrap padding 6, #csplit at x 968-974): the chat stays a district, the middle page is cut
  rects['#logpane'] = [450, 0, 968, 900];
  rects['#detail'] = [320, 50, 968, 900];
  rects['#chat'] = [974, 50, 1434, 900];
  assert.deepEqual(boxes().map((x) => [x.id, x.l, x.r]), [['pane', 450, 968], ['list', 0, 320], ['main', 320, 450], ['chat', 974, 1434]], 'the pane beside the chat');
  delete rects['#chat'];
  rects['#logpane'] = null;
  // the file view of a PR: the file list, the diff and the chat are three districts
  rects['[data-v="ptree"]'] = [320, 90, 620, 900];
  rects['#chat'] = [1040, 50, 1440, 900];
  rects['#detail'] = [320, 50, 1040, 900];
  delete rects.aside;
  assert.deepEqual(boxes().map((x) => [x.id, x.l, x.r]), [['tree', 320, 620], ['main', 620, 1040], ['chat', 1040, 1440]], 'the file list cuts the middle page at its right edge');
  assert.deepEqual(noteDistrict(320, 90, 240, 180, boxes(), 'tree'), { x: 1040, y: 50 }, 'a click in the file list: the note leaves the list');
  const fb = boxes(); fb.find((x) => x.id === 'chat').at = 5;
  assert.deepEqual(noteDistrict(320, 90, 240, 180, fb, 'tree'), { x: 620, y: 50 }, 'the chat was clicked last: the note goes to the diff, not under the file list');
  // 600 px or less: the file list sits above the diff, as wide as the page, and cuts the middle page at its bottom edge
  const wide = { ...rects };
  rects['[data-v="ptree"]'] = [0, 90, 600, 400]; rects['#detail'] = [0, 50, 600, 900]; delete rects['#chat'];
  assert.deepEqual(boxes().map((x) => [x.id, x.t, x.b]), [['tree', 90, 400], ['main', 400, 900]], 'the stacked file list cuts the middle page at its bottom edge');
  // the card border of .prfiles puts the list 1 px inside the middle page: still stacked, not a 1 px strip at the right
  rects['[data-v="ptree"]'] = [1, 91, 599, 400];
  assert.deepEqual(boxes().map((x) => [x.id, x.l, x.r, x.t]), [['tree', 1, 599, 91], ['main', 0, 600, 400]], 'a list 1 px inside the page is stacked');
  Object.assign(rects, wide);
  delete rects['[data-v="ptree"]'];
  assert.deepEqual(boxes().map((x) => [x.id, x.l, x.r]), [['main', 320, 1040], ['chat', 1040, 1440]], 'no file list: the middle page is whole');
  // a new random tilt each time the note lands at a new place: after a move away and after a drag
  const rt = src.match(/^const noteRetilt = \(\) => \{[^\n]*\};$/m);
  assert.ok(rt, 'main.js has noteRetilt');
  const tilts = new Function('const note = {};\n' + rt[0] + '\nreturn () => { noteRetilt(); return note.tilt; };')();
  for (let i = 0; i < 50; i++) { const t = Math.abs(tilts()); assert.ok(t >= 1.2 && t <= 2.2, 'tilt ' + t + ' is 1.2° to 2.2°'); }
  assert.match(src, /note\.x = p\.x; note\.y = p\.y; noteRetilt\(\);/, 'a move away tilts it again');
  assert.match(src, /noteRetilt\(\); placeNote\(\); saveNote\(\);/, 'a drag tilts it again');
  assert.match(src, /function noteRunAway\(e, scroll\) \{\n\s*if \(!note\.open \|\| note\.x == null \|\| e\.target\.closest\?\.\('#note, #notefab'\)\) return;/, 'a click or a scroll on the note itself does not move it');
  assert.match(src, /document\.addEventListener\('pointerdown', \(e\) => noteRunAway\(e, false\), true\);/, 'a click moves the note away');
  assert.match(src, /document\.addEventListener\('wheel', \(e\) => noteRunAway\(e, true\), \{ capture: true, passive: true \}\);/, 'a wheel scroll in a district moves the note away too');
  assert.match(src, /if \(!hit && scroll\) return;/, 'a scroll outside the districts (the header tab strip) does not move the note');
  // checkboxes in the note text
  const e = src.match(/^function noteEdit\([\s\S]*?\n\}$/m);
  assert.ok(e, 'main.js has noteEdit');
  const noteEdit = new Function(e[0] + '\nreturn noteEdit;')();
  assert.deepEqual(noteEdit('API:\n-', 6, ' '), { text: 'API:\n☐ ', pos: 7 }, '"-" and a space at a line start make a box');
  assert.equal(noteEdit('a-', 2, ' '), null, 'a "-" inside a line stays');
  assert.equal(noteEdit('--', 2, ' '), null, 'two dashes stay');
  assert.deepEqual(noteEdit('☐ merge', 7, 'Enter'), { text: '☐ merge\n☐ ', pos: 10 }, 'Enter continues the list');
  assert.deepEqual(noteEdit('☐ merge\n☐ ', 10, 'Enter'), { text: '☐ merge\n', pos: 8 }, 'Enter on an empty box ends the list');
  assert.equal(noteEdit('merge', 5, 'Enter'), null, 'Enter on a plain line is a plain Enter');
  assert.deepEqual(noteEdit('x\n☐ merge', 3, 'click'), { text: 'x\n☑ merge', pos: 3 }, 'a click on the box checks it');
  assert.deepEqual(noteEdit('☑ merge', 1, 'click'), { text: '☐ merge', pos: 1 }, 'a second click unchecks it');
  assert.equal(noteEdit('☐ merge', 5, 'click'), null, 'a click on the words does not toggle');
  const mm = src.match(/^function noteMirrorHtml\([\s\S]*?\n\}$/m);
  assert.ok(mm, 'main.js has noteMirrorHtml');
  const noteMirrorHtml = new Function(mm[0] + '\nreturn noteMirrorHtml;')();
  assert.equal(noteMirrorHtml('☑ merge #236\n☐ open <PR>\nplain'), '<s>☑ merge #236</s>\n☐ open &lt;PR&gt;\nplain\n', 'a ticked line is struck through, the text is escaped');
  const page = await pageText();
  assert.match(page, /id="noteBtn"/);
  assert.match(page, /id="note" class="note"[^>]*hidden/);
  assert.match(page, /id="notetext"/);
  // – minimizes the note to a round button; the button starts hidden and opens the note again
  assert.match(page, /id="notemin"/);
  assert.match(page, /id="notefab" class="notefab"[^>]*hidden/);
  assert.match(src, /el\.hidden = !note\.open \|\| note\.min;\n\s*fab\.hidden = !note\.open \|\| !note\.min;/);
  // the round button drags (past 5 px) and keeps its place; a click without a drag opens the note
  assert.match(src, /byId\('notefab'\)\.addEventListener\('pointerdown'[\s\S]{0,400}?< 5\) return;[\s\S]{0,200}?note\.x = ev\.clientX - dx; note\.y = ev\.clientY - dy; placeFab\(\);[\s\S]{0,300}?if \(fabDragged\) saveNote\(\);/);
  assert.match(src, /byId\('notefab'\)\.addEventListener\('click', \(\) => \{ if \(fabDragged\) \{ fabDragged = false; return; \} showNote\(true\); \}\);/);
});

test('the page: a viewport tag, so a phone uses its own width and the 600 px layout', () => {
  const html = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'page.html'), 'utf8');
  assert.match(html.split('<style>')[0], /<meta name="viewport" content="width=device-width, initial-scale=1">/);
});

test('the page: ‹ Plan in the review bar uses the accent text colour with 4.5:1 contrast, not the plain accent', () => {
  const css = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'pr', 'review.css'), 'utf8');
  assert.match(css, /\.rbar \[data-v="rback"\] \{ color:var\(--stfg\);/);
  assert.doesNotMatch(css, /\.rbar \[data-v="rback"\] \{ color:var\(--accent\)/);
});

test('the page: at 600 px or less the search box of the plan list has its own row, so its hint is not cut', () => {
  const css = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'shell', 'base.css'), 'utf8');
  const at = css.lastIndexOf('@media (max-width:600px) {');
  const block = css.slice(at, css.indexOf('\n  }\n', at));
  assert.match(block, /\.filters \{ flex-wrap:wrap; \}/);
  assert.match(block, /\.filters input \{ flex-basis:100%; \}/);
  // after the base rule (flex:1 sets a basis of 0), so it wins at the same specificity
  const base = css.indexOf('.filters input { flex:1;');
  assert.ok(base > 0 && base < at, 'after .filters input');
});

test('the page: Files changed at 600 px or less stacks the file list over the diff, wraps its header and gives the review bar a second row', () => {
  const css = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'pr', 'review.css'), 'utf8');
  // the old one-line rule sat before the base .rbar rules, which won over it
  assert.doesNotMatch(css, /@media \(max-width:600px\) \{ \.rbar \{[^}]*\} \}/);
  const at = css.indexOf('@media (max-width:600px) {');
  assert.ok(at > 0, 'a 600 px block');
  const end = css.indexOf('\n  }\n', at);
  assert.ok(end > at, 'the block ends');
  const block = css.slice(at, end);
  assert.match(block, /\.prfiles \{ flex-direction:column/);
  assert.match(block, /\.ptree \{[^}]*width:auto !important/);
  assert.match(block, /\.tsplit \{ display:none/);
  assert.match(block, /\.pdhead \{[^}]*flex-wrap:wrap/);
  assert.match(block, /\.pdhead \[data-split\] \{ display:none/);
  assert.match(block, /\.rbar \.rright \{[^}]*grid-column:1 \/ -1/);
  assert.match(block, /\.rbar \.ppill \{[^}]*text-overflow:ellipsis/);
  // the actions keep to one second row: the viewed count ends in … before a button wraps to a third row
  assert.match(block, /\.rbar \.rright \{[^}]*flex-wrap:nowrap/);
  assert.match(block, /\.rbar \.seen \{[^}]*text-overflow:ellipsis/);
  assert.match(block, /\.rbar \.btns \{ flex-wrap:nowrap/);
  // after every base rule it overrides, so it wins at the same specificity
  assert.ok(css.indexOf('[data-v="prview"].pvfiles .prfiles {') < at, 'after [data-v="prview"].pvfiles .prfiles');
  assert.ok(css.indexOf('.rbar .btns {') < at, 'after the base .rbar .btns');
});

test('the page: the side pane (logs, reports) is resizable like the chat, and remembers its width', () => {
  const src = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const html = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'page.html'), 'utf8');
  assert.match(html, /<div id="logpane">\n\s*<div class="csplit" id="lsplit" role="separator"/, 'the pane has a divider at its left edge');
  const selectedSrc = readFileSync(path.join(path.dirname(SCRIPT), 'features', 'pr', 'selected-lines.js'), 'utf8');
  const f = selectedSrc.match(/^function setLogWidth\([\s\S]*?\n\}$/m);
  assert.ok(f, 'main.js has setLogWidth');
  const L = { style: {} }, store = {};
  const ls = { setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const setLogWidth = new Function('byId', 'window', 'localStorage', f[0] + '\nreturn setLogWidth;')(() => L, { innerWidth: 1000 }, ls);
  setLogWidth(600, true);
  assert.equal(L.style.width, '600px'); assert.equal(store['dash-log-w'], '600');
  setLogWidth(100, false);
  assert.equal(L.style.width, '320px', 'never narrower than 320 px'); assert.equal(store['dash-log-w'], '600', 'a drag move does not save');
  setLogWidth(5000, true);
  assert.equal(L.style.width, '900px', 'never wider than 90% of the window');
  setLogWidth(0, true);
  assert.equal(L.style.width, '', 'double-click: the default width'); assert.equal(store['dash-log-w'], undefined);
  assert.match(selectedSrc, /try \{ setLogWidth\(\+localStorage\.getItem\('dash-log-w'\) \|\| 0\); \} catch \{\}/, 'the saved width comes back on load');
  assert.match(selectedSrc, /byId\('lsplit'\)\.addEventListener\('dblclick', \(\) => setLogWidth\(0, true\)\);/);
  assert.ok(selectedSrc.includes("setLogWidth(byId('logpane').getBoundingClientRect().right - ev.clientX)"), 'a drag reads the right edge of the pane, which sits left of the chat');
  assert.ok(!selectedSrc.includes('setLogWidth(window.innerWidth - ev.clientX)'), 'a drag does not read the window edge');
});

test('the page: the three page dividers tell their position to screen readers (aria-valuenow)', () => {
  const html = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'page.html'), 'utf8');
  for (const id of ['asplit', 'csplit', 'lsplit']) {
    const tag = html.match(new RegExp('<div class="csplit[^"]*" id="' + id + '"[^>]*>'));
    assert.ok(tag, id + ' is in page.html');
    assert.match(tag[0], /aria-valuemin="0"/, id);
    assert.match(tag[0], /aria-valuemax="100"/, id);
    assert.match(tag[0], /aria-valuenow="\d+"/, id);
  }
  const main = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8');
  assert.match(main, /^import \{ watchPageDividers \} from '\.\/shell\/divider-value\.js';$/m);
  assert.match(main, /^watchPageDividers\(byId\);$/m);
  // the table diff gets the live diff ratio, so its divider starts at the saved ratio, not at 50
  assert.match(main, /initDiff\(\{[^\n]*get diffRatio\(\) \{ return dividers\.diffRatio; \}/);
});

test('the page: Ready for review in Files changed goes back to the plan when GitHub did it', () => {
  const src = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const selectedSrc = readFileSync(path.join(path.dirname(SCRIPT), 'features', 'pr', 'selected-lines.js'), 'utf8');
  const pa = selectedSrc.match(/^async function prAct\([\s\S]*?\n\}$/m);
  assert.ok(pa, 'main.js has prAct');
  assert.match(pa[0], /\n  return !!r\.ok;\n\}$/, 'prAct says if GitHub did the action');
  assert.match(selectedSrc, /const ok = await prAct\(p, \{ action: 'ready' \}, v\);\n\s*\/\/[^\n]*\n\s*if \(ok && tab === 'files' && v\.\$\('prview'\)\?\.dataset\.of === p\.key \+ 'files#' \+ p\.pr\.number\) v\.\$\('rback'\)\?\.click\(\);/,
    'only a ready PR, only from the Files changed of the same PR, and the same way as ‹ Plan');
});

test('the page: the state tick asks for the last finished build', async (t) => {
  const { initStatePoll, refresh } = await import('../page/js/shell/state-poll.js');
  const asked = [], notes = [];
  t.mock.method(globalThis, 'fetch', async (url) => { asked.push(url); throw new Error('no server'); });
  initStatePoll({ connMsg: (m) => notes.push(m), firstPaint: true });
  await refresh();
  assert.deepEqual(asked, ['/api/state?stale=1']);
  assert.deepEqual(notes, ['reconnecting… no server']);
});

test('the page: a hidden window asks for the state every 30 s, and at once when it shows again', () => {
  const src = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8');
  assert.match(src, /if \(!fast && Date\.now\(\) - lastTick < \(document\.hidden \? 30000 : 5000\)\) return;/);
  assert.match(src, /addEventListener\('visibilitychange', \(\) => \{ if \(!document\.hidden\) \{ lastTick = Date\.now\(\); refresh\(\); \} \}\);/);
});

test('the page: the first paint and Back reveal and scroll to the open plan', () => {
  const src = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  assert.match(readFileSync(new URL('../page/js/shell/state-poll.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), /const reveal = !firstPaint && selected;\n\s*if \(reveal\) revealInSide\(selected\);\n\s*renderList\(\);\n\s*if \(reveal\) scrollToSelected\(\);/);
  const menu = readFileSync(new URL('../features/plans/left-menu.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  // a plan in the run strip is shown there, not in its project section; a click on a strip row does not scroll
  assert.match(menu, /function scrollToSelected\(\) \{\n[^\n]*\n\s*const strip = byId\('runstrip'\)\.querySelector\('\.rp\.sel'\);\n\s*if \(strip\) \{[\s\S]{0,300}?strip\.scrollIntoView\(\{ block: 'nearest' \}\); return;\n\s*\}/);
  // each run-strip group is a section, so its caption sticks while its rows scroll
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /const stripGroup = \(cls, cap, list, row, extra = \[\], note = ''\) => list\.length \+ extra\.length \? '<div class="sgsec"><div class="cap '/);
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /selected = el\.dataset\.go; revealInSide\(selected\); renderList\(\); renderDetail\(true\);\n/, 'strip click: no scroll');
  // the row lands below its project's sticky header, measured each time
  assert.match(menu, /function scrollToSelected\(\) \{[\s\S]*?querySelector\('\.phead'\);\n\s*el\.style\.scrollMarginTop = \(head \? head\.offsetHeight/);
  assert.match(src, /addEventListener\('popstate', \(\) => \{\n\s*readUrl\(false\); if \(selected\) revealInSide\(selected\);[^\n]*\n[^\n]*scrollToSelected\(\);/);
});

test('the page: an outdated project with no GitHub origin keeps the copy-prompt chip', () => {
  const src = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /sp\.bootstrap === 'outdated' && sp\.issuesUrl \? bootstrapUpgradeChip\(pr, sp\)/);
});

test('the page: renderChecklist paints only the newest answer and never a removed group, in the conductor dock or the drawer', async () => {
  const src = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const body = `
    let state = [], checkGroup = null, sel = false, ckGen = 0, ckBusy = 0, ckPending = '', selected = null, boardOn = false, drawerOpen = false;
    const CK_DRAWER = '☑ checklist';
    const ckmain = { classList: { contains: (c) => c === 'ckmain' } };
    const els = {
      detail: { innerHTML: '', scrollTop: 0, _ck: null, firstElementChild: ckmain, querySelectorAll: (s) => clickables[s] || [], querySelector: (s) => clickables[s] || null },
      logbody: { innerHTML: '', scrollTop: 0, _ck: null, firstElementChild: ckmain, querySelectorAll: () => [], querySelector: () => null },
      logpane: { classList: { contains: () => drawerOpen } }, logtitle: { get textContent() { return CK_DRAWER; } },
      ckEdit: { addEventListener() {} },
      ckTrusted: { value: '', addEventListener() {} }, ckTrustedSave: { addEventListener() {} },
    };
    const byId = (id) => els[id];
    const selectionIn = () => sel;
    const esc = (x) => String(x);
    ${pick(/^const ckDrawer = .*$/m)}
    ${pick(/^const ckGroups = .*$/m)}
    ${pick(/^const ckPick = .*$/m)}
    ${pick(/^let ckChat = .*$/m)}
    const checklistHtml = (d) => 'G:' + d.group + '/' + d.n;
    const paintCkChats = () => {};   // the chat tabs: the chat-tabs test covers them
    const bindJumpCard = () => {};
    const bindSprintBox = () => {};
    const bindHandover = () => {};
    // the peek and the search of features/checklist/peek.js
    const ckSearch = { q: '', composing: false, timer: 0 };
    const peekState = { sprints: [] };
    const peekSyncSteps = (s) => { peekState.sprints = s || []; };
    const peeks = [];
    const openPeek = (...a) => peeks.push(a);
    const bindCkSearch = () => {};
    const document = { activeElement: null };
    // the clickable parts of the painted checklist (by selector), the sprints shown, the full-page opens
    const clickables = {}, sprints = [], opened = [];
    const ckShowSprint = (b, s) => sprints.push(s);
    const closeLog = () => opened.push('closeLog');
    const renderList = () => opened.push('list');
    const renderDetail = () => opened.push('detail');
    // the conductor chat beside the checklist (a wide screen: matchMedia says no)
    const synced = [];
    const syncChat = (p) => synced.push(p);
    let narrow = false;
    const window = { matchMedia: () => ({ matches: narrow }) };
    const matchMedia = window.matchMedia;
    const routerState = { pageNow: 'dashboard' };
    const post = async () => ({});
    const calls = [];
    const fetch = (url) => new Promise((res) => calls.push({ url, answer: (n) => res({ ok: true, status: 200,
      text: async () => JSON.stringify({ group: new URL(url, 'http://x').searchParams.get('group'), n }) }),
      fail: () => res({ ok: false, status: 502, text: async () => JSON.stringify({ error: 'boom' }) }) }));
    // the conductor dock of features/checklist/dock.js: its sprint fold body is els.detail here; it shows while a group
    // exists on a wide screen, and paintDock() gives the picked group
    const dock = { body: els.detail, pn: { ch: null } };
    const dockOn = () => !narrow && ckGroups(state).length > 0;
    const paintDock = () => { const g = ckGroups(state); return g.length ? ckPick(g) : null; };
    const ckTabKey = (g) => 'ck:' + g;
    ${pick(/^const LEAD_SLUG = .*$/m)}
    ${pick(/^function ckTargets\(pick\) \{[\s\S]*?\n\}$/m)}
    const markOpenPlan = () => {};   // open-mark.js has its own test
    ${pick(/^async function renderChecklist\(byUser\) \{[\s\S]*?\n\}$/m)}
    return { renderChecklist, calls, els, synced, ckSearch, clickables, sprints, opened, peeks, document,
      get selected() { return selected; },
      set(o) { if ('groups' in o) state = o.groups.map((g, i) => ({ name: 'p' + i, group: g }));
        if ('pick' in o) checkGroup = o.pick; if ('sel' in o) sel = o.sel; if ('selected' in o) selected = o.selected;
        if ('drawer' in o) drawerOpen = o.drawer; if ('narrow' in o) narrow = o.narrow; if ('page' in o) routerState.pageNow = o.page;
        } };`;
  const t = new Function(body)();
  const shown = (el = t.els.detail) => el.innerHTML.replace(/^<div class="ckmain">|<\/div>$/g, '');
  const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

  // no group: nothing to fetch (renderEmptyDetail shows how to make one)
  await t.renderChecklist(true);
  assert.equal(t.calls.length, 0);
  assert.equal(t.els.detail.innerHTML, '');

  // an older answer never paints over a newer one (A, then B; B answers first)
  t.set({ groups: ['a', 'b'], pick: 'a' });
  const p1 = t.renderChecklist(true);
  t.set({ pick: 'b' });
  const p2 = t.renderChecklist(true);
  t.calls[1].answer(1); await flush();
  assert.equal(shown(), 'G:b/1');
  t.calls[0].answer(1); await Promise.all([p1, p2]);
  assert.equal(shown(), 'G:b/1', 'the older answer for a is dropped');

  // a refresh tick waits for a request on its way that asks for the same groups and pick
  const p3 = t.renderChecklist(true);
  const n = t.calls.length;
  await t.renderChecklist();
  assert.equal(t.calls.length, n, 'no second request while the same one is on its way');
  t.calls[n - 1].answer(2); await p3;
  assert.equal(shown(), 'G:b/2');

  // the picked group is removed while its answer is on its way: the old answer never paints
  const p4 = t.renderChecklist(true);
  const old = t.calls[t.calls.length - 1];
  t.set({ groups: ['a'] });
  const p5 = t.renderChecklist();
  assert.equal(t.calls.length, n + 2, 'the tick starts a request for the remaining group');
  old.answer(3); await flush();
  assert.equal(shown(), 'G:b/2', 'the answer for the removed group b does not paint');
  t.calls[t.calls.length - 1].answer(4); await Promise.all([p4, p5]);
  assert.equal(shown(), 'G:a/4');
  // the dock shows the conductor chat of the picked group under the checklist
  assert.deepEqual(t.synced.at(-1), { key: 'group:a/conductor', group: 'a', slug: 'conductor' });
  // the Insights page keeps the dock and its chat
  t.set({ page: 'insights' });
  const pi = t.renderChecklist(true);
  t.calls[t.calls.length - 1].answer(4); await pi;
  assert.deepEqual(t.synced.at(-1), { key: 'group:a/conductor', group: 'a', slug: 'conductor' }, 'Insights keeps the conductor chat');
  t.set({ page: 'dashboard' });
  // a screen of 600 px or less hides the dock: no request and no paint
  t.set({ narrow: true });
  const asks = t.calls.length;
  await t.renderChecklist(true);
  assert.equal(t.calls.length, asks, 'no request while the dock is hidden');
  t.set({ narrow: false });

  // a refresh tick never paints over a text selection; a call by the owner does
  t.set({ sel: true });
  const tick = t.renderChecklist();
  t.calls[t.calls.length - 1].answer(5); await tick;
  assert.equal(shown(), 'G:a/4', 'tick held by the selection');
  const own = t.renderChecklist(true);
  t.calls[t.calls.length - 1].answer(6); await own;
  assert.equal(shown(), 'G:a/6', 'the owner’s call paints over the selection');
  t.set({ sel: false });


  // a plan opened on the left: the dock still paints (it is not in the panes)
  const p6 = t.renderChecklist(true);
  t.set({ selected: 'p0/x' });
  t.calls[t.calls.length - 1].answer(6); await p6;
  assert.equal(shown(), 'G:a/6');
  t.set({ selected: null });

  // a narrow screen: the drawer shows the checklist and gets the paint, the right area stays as it is
  t.set({ drawer: true });
  const syncs = t.synced.length;
  const p7 = t.renderChecklist(true);
  t.calls[t.calls.length - 1].answer(8); await p7;
  assert.equal(shown(t.els.logbody), 'G:a/8');
  assert.equal(shown(), 'G:a/6');
  assert.equal(t.synced.length, syncs, 'the drawer shows no conductor chat');
  t.set({ drawer: false });

  // an input method builds a word in the search box: a tick starts no request, and an answer that arrives then paints nothing
  const p8 = t.renderChecklist(true);
  t.ckSearch.composing = true;
  const asked = t.calls.length;
  await t.renderChecklist();
  assert.equal(t.calls.length, asked, 'no tick request while a word is built');
  t.calls[t.calls.length - 1].answer(9); await p8;
  assert.equal(shown(), 'G:a/6', 'the answer that arrived while a word was built is not painted');
  // the word ends: the owner's repaint paints the newest answer
  t.ckSearch.composing = false;
  const p9 = t.renderChecklist(true);
  t.calls[t.calls.length - 1].answer(10); await p9;
  assert.equal(shown(), 'G:a/10');
  // a failed request that ends while a word is built does not paint its error over the search box
  const pe = t.renderChecklist(true);
  t.ckSearch.composing = true;
  t.calls[t.calls.length - 1].fail(); await pe;
  assert.equal(shown(), 'G:a/10', 'the error waits for the end of the word');
  t.ckSearch.composing = false;
  // a word whose box left the page (no compositionend): the next tick ends the word and paints again
  t.ckSearch.composing = true; t.ckSearch.box = { isConnected: false };
  const p10 = t.renderChecklist();
  assert.equal(t.ckSearch.composing, false, 'the word of a removed box ends');
  t.calls[t.calls.length - 1].answer(11); await p10;
  assert.equal(shown(), 'G:a/11');
  // a query belongs to its group: a paint of the same group keeps it, another group clears it
  t.ckSearch.q = 'picker';
  const p11 = t.renderChecklist(true);
  t.calls[t.calls.length - 1].answer(12); await p11;
  assert.equal(t.ckSearch.q, 'picker', 'the same group keeps the query');
  t.set({ groups: ['a', 'b'], pick: 'b' });
  const p12 = t.renderChecklist(true);
  assert.equal(t.ckSearch.q, '', 'another group opens with no query');
  t.calls[t.calls.length - 1].answer(13); await p12;

  // the cursor stays in the search box over a paint, at the same place, with no scroll
  const focused = [];
  const nb = { focus: (o) => focused.push(o), setSelectionRange: (a, b) => focused.push([a, b]) };
  t.clickables['#ckq'] = nb;
  t.document.activeElement = { id: 'ckq', selectionStart: 2, selectionEnd: 4 };
  t.ckSearch.q = 'pi';
  const p13 = t.renderChecklist(true);
  t.calls[t.calls.length - 1].answer(14); await p13;
  assert.deepEqual(focused, [{ preventScroll: true }, [2, 4]]);
  t.document.activeElement = null;
  delete t.clickables['#ckq'];

  // the focus stays on the same control of a sprint card footer over a paint: the merge setting box of the same sprint, and
  // the engine select of the same step and sprint; a control outside the painted body gets no focus back
  const FOOT = 'select[data-sprint-engine], input[data-sprint-auto]';
  const foot = (dataset) => ({ dataset, matches: (s) => s === FOOT, focus(o) { focused.push([dataset, o]); } });
  const hasBefore = t.els.detail.contains;
  const paintWith = async (active, inBody, next, n) => {
    focused.length = 0;
    t.document.activeElement = active;
    t.els.detail.contains = () => inBody;
    t.clickables[FOOT] = next;
    const p = t.renderChecklist(true);
    t.calls[t.calls.length - 1].answer(n); await p;
    return focused.map(([d]) => d);
  };
  const autoA = { sprintAuto: 'try-out' }, autoB = { sprintAuto: 'lang-demo' };
  const engA = { sprintEngine: 'test', sprint: 'try-out' }, engB = { sprintEngine: 'verify', sprint: 'try-out' };
  const next = () => [engA, engB, autoB, autoA].map((d) => foot({ ...d }));
  assert.deepEqual(await paintWith(foot(autoA), true, next(), 20), [autoA], 'the merge setting box keeps the focus');
  assert.deepEqual(focused[0][1], { preventScroll: true });
  assert.deepEqual(await paintWith(foot(engB), true, next(), 21), [engB], 'the engine select keeps the focus');
  assert.deepEqual(await paintWith(foot(autoA), false, next(), 22), [], 'a control outside the body');
  t.document.activeElement = null;
  t.els.detail.contains = hasBefore;
  delete t.clickables[FOOT];

  // a sprint pill click while a query is set clears it; while an input method still builds a word, the word ends with
  // the query, so the box does not keep the text of a query that is gone
  const mk = (dataset) => ({ dataset, on: {}, addEventListener(type, fn) { this.on[type] = fn; } });
  const pill = mk({ ckspr: 'lang-demo' });
  const row = mk({ sopen: 'p0/x', peekSprint: 'lang-demo' }), you = mk({ sopen: 'p0/y' });
  Object.assign(t.clickables, { '[data-ckspr]': [pill], '[data-sopen]': [row, you] });
  t.ckSearch.q = 'picker';
  const p14 = t.renderChecklist(true);
  t.calls[t.calls.length - 1].answer(15); await p14;
  t.ckSearch.q = 'invoか'; t.ckSearch.composing = true;
  pill.on.click();
  assert.deepEqual([t.ckSearch.q, t.ckSearch.composing, t.sprints], ['', false, ['lang-demo']], 'a pill click clears the query and ends the word');

  // a sprint row link opens the peek; another plan link opens the full page
  const ev = { preventDefault() {}, stopPropagation() {} };
  row.on.click(ev);
  assert.deepEqual(t.peeks.map((a) => [a[1], a[2]]), [['p0/x', 'lang-demo']]);
  assert.deepEqual(t.opened, [], 'the peek does not open the full page');
  you.on.click(ev);
  assert.equal(t.peeks.length, 1);
  assert.deepEqual([t.selected, t.opened], ['p0/y', ['list', 'detail']], 'the full page, with no drawer to close');
  t.peeks[0][3]('p0/x');
  assert.equal(t.selected, 'p0/x', 'Open full page of the peek opens that plan');
});

test('the page: closeLog empties the drawer, so a closed checklist drawer leaves no second search box #ckq', () => {
  const src = readFileSync(new URL('../features/chat/log.js', import.meta.url), 'utf8');
  const m = /^export function closeLog\(\) \{[\s\S]*?\n\}$/m.exec(src);
  assert.ok(m, 'log.js has closeLog');
  const body = m[0].replace('export ', '').replaceAll('ctx.', '');
  const t = new Function(`
    let logKey = 'p/x', backs = [], open = true, resets = 0;
    const els = { logbody: { innerHTML: '<div class="ckmain"><input id="ckq"></div>', _raw: 'x', _ck: 'key' },
      logpane: { classList: { remove: (c) => { if (c === 'open') open = false; } } } };
    const byId = (id) => els[id];
    const setBack = (b) => backs.push(b);
    const resetLog = () => resets++;
    ${body}
    return { closeLog, els, get open() { return open; }, get logKey() { return logKey; }, get resets() { return resets; } };`)();
  t.closeLog();
  assert.deepEqual([t.els.logbody.innerHTML, t.els.logbody._raw, t.els.logbody._ck], ['', null, null], 'the body is empty');
  assert.deepEqual([t.open, t.logKey, t.resets], [false, null, 1], 'the drawer is closed as before');
});

test('the page: a value in an attribute is escaped with escA(), so a quote in a project name or a tag cannot end it', () => {
  const dir = path.join(path.dirname(SCRIPT), 'page');
  // the renderer lives in page/js/, so each module of the page is scanned too
  const files = [['app.js', path.join(dir, 'js/main.js')],
    ...readdirSync(path.join(dir, 'js')).filter((f) => f.endsWith('.js')).map((f) => ['js/' + f, path.join(dir, 'js', f)])];
  // esc() keeps the quote: name="' + esc(x) + '" breaks when x has a "
  const bad = files.flatMap(([name, file]) => readFileSync(file, 'utf8').split('\n').map((l, i) => [name + ':' + (i + 1), l]))
    .filter(([, l]) => /\s[\w-]+="' \+ esc\(|="\$\{esc\(/.test(l));
  assert.deepEqual(bad.map(([n]) => n), []);
});

test('the page: a bare #123 in the conductor chat links to the repo named before it, and a lead chat to its project', () => {
  const src = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const WEB = 'https://github.com/example/acme-web/issues/', API = 'https://github.com/example/acme-api/issues/';
  const state = [{ name: 'acme-web', group: 'acme', issuesUrl: WEB }, { name: 'acme-api', group: 'acme', issuesUrl: API }, { name: 'solo', group: 'one', issuesUrl: 'https://github.com/example/solo/issues/' }];
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  try {
    const t = new Function('state', 'plans', 'wts', 'inline', 'mdState', [
      "const projLook = (n) => ({ short: n.replace('acme-', '') });", pick(/^function repoNames\([\s\S]*?\n\}$/m),
      pick(/^function planIssues\([\s\S]*?\n\}$/m), pick(/^function chatIssues\(p\) \{[\s\S]*?\n\}$/m),
      'return { inline, chatIssues, planIssues, set: (v) => { mdState.issues = v; } };'].join('\n'))(
      state, [{ project: 'acme-api', pr: { number: 77, url: 'https://github.com/example/acme-api/pull/77' } }], [], mdM.inline, mdM.mdState);
    const link = (u, n) => '<a href="' + u + n + '" target="_blank">#' + n + '</a>';
    t.set(t.chatIssues({ group: 'acme' }));
    assert.equal(t.inline('Web #1035 (item 3) and #1027 (item 9).'), 'Web ' + link(WEB, 1035) + ' (item 3) and ' + link(WEB, 1027) + ' (item 9).');
    assert.equal(t.inline('Api #336 (item 2) and #338.'), 'Api ' + link(API, 336) + ' (item 2) and ' + link(API, 338) + '.');
    assert.equal(t.inline('acme-web #5, then api #6'), 'acme-web ' + link(WEB, 5) + ', then api ' + link(API, 6), 'the last name before the number wins');
    assert.equal(t.inline('see #77'), 'see <a href="https://github.com/example/acme-api/pull/77" target="_blank">#77</a>', 'no name: the one local PR with that number');
    assert.equal(t.inline('see #12'), 'see #12', 'no name and no local PR: no guessed link');
    assert.equal(t.inline('webhook #12'), 'webhook #12', 'a name inside another word does not count');
    // a kept link still shows its text to the name search: a name in a link text or a bare address counts
    assert.equal(t.inline('[acme-web PR](https://example.test/a) and #8'),
      '<a href="https://example.test/a" target="_blank">acme-web PR</a> and ' + link(WEB, 8), 'a name in a link text counts');
    assert.equal(t.inline('https://github.com/example/acme-web/pull/5 and #9'),
      '<a href="https://github.com/example/acme-web/pull/5" target="_blank">https://github.com/example/acme-web/pull/5</a> and ' + link(WEB, 9),
      'a name in a bare address counts');
    assert.equal(t.chatIssues({ group: 'one' })(4, 'x'), 'https://github.com/example/solo/issues/4', 'a group with one repo needs no name');
    assert.equal(t.chatIssues({ lead: 'acme-api', slug: 'lead' })(4, 'see '), API + 4, 'a lead chat uses its project');
    assert.equal(t.chatIssues({ issuesUrl: WEB }), WEB, 'a plan chat uses its own repo');
    assert.equal(t.chatIssues({ group: 'none' }), '', 'a group with no repo: no links');
    // the chat for all groups: no repo is its own, so a bare number never gets a guessed link; a full link stays
    assert.equal(t.chatIssues({ all: true, slug: 'global' }), '');
    t.set(t.chatIssues({ all: true, slug: 'global' }));
    for (const s of ['acme-web #9', 'PR #9', 'see #9']) assert.equal(t.inline(s), s);
    assert.equal(t.inline('[PR #9](https://github.com/example/acme-web/pull/9)'), '<a href="https://github.com/example/acme-web/pull/9" target="_blank">PR #9</a>');
    state.length = 1;
    assert.equal(t.chatIssues({ all: true, slug: 'global' }), '', 'also with one repo in the state');
    assert.match(src, /function chatItemHtml\(it, c\) \{\n  const keep = mdState\.issues; mdState\.issues = chatIssues\(c && c\.p\);/, 'chat items use the chat\'s repos, not the open plan\'s');
  } finally { mdM.mdState.issues = ''; mdM.mdState.prImg = null; }
});

test('the page: a bare #123 in a plan links to the sibling repo named directly before it, else to the plan\'s own repo', () => {
  const src = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/contracts-jump/jump-card.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/view.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = src.match(re); assert.ok(m, 'main.js has ' + re); return m[0]; };
  const WEB = 'https://github.com/example/acme-solver-web/issues/', API = 'https://github.com/example/acme-solver-api/issues/';
  const SOLO = 'https://github.com/example/solo/issues/';
  mdM.mdState.issues = ''; mdM.mdState.prImg = null;
  try {
    const t = new Function('state', 'plans', 'wts', 'inline', 'mdState', [
      // the real short tags are not the last name part: "ac-web" of acme-solver-web
      "const projLook = (n) => ({ short: n.replace('acme-solver-', 'ac-') });", pick(/^function repoNames\([\s\S]*?\n\}$/m),
      pick(/^function planIssues\([\s\S]*?\n\}$/m), pick(/^function chatIssues\(p\) \{[\s\S]*?\n\}$/m),
      'return { inline, chatIssues, planIssues, set: (v) => { mdState.issues = v; } };'].join('\n'))(
      [{ name: 'acme-solver-web', group: 'acme', issuesUrl: WEB }, { name: 'acme-solver-api', group: 'acme', issuesUrl: API },
        { name: 'acme-old-web', group: 'acme2', issuesUrl: SOLO }, { name: 'solo', issuesUrl: SOLO }], [], [], mdM.inline, mdM.mdState);
    const link = (u, n) => '<a href="' + u + n + '" target="_blank">#' + n + '</a>';
    t.set(t.planIssues('acme-solver-api', API));
    assert.equal(t.inline('key findings in 8D D4 (web #516, plan 1 of 4)'), 'key findings in 8D D4 (web ' + link(WEB, 516) + ', plan 1 of 4)', 'the last name part counts');
    assert.equal(t.inline('Web: #7 and ac-web #8'), 'Web: ' + link(WEB, 7) + ' and ac-web ' + link(WEB, 8), 'a colon between, and the short tag');
    assert.equal(t.inline('acme-solver-web #9'), 'acme-solver-web ' + link(WEB, 9), 'the project name');
    assert.equal(t.inline('web #5, then #6'), 'web ' + link(WEB, 5) + ', then ' + link(API, 6), 'a name further back does not count');
    assert.equal(t.inline('see #4, webhook #3'), 'see ' + link(API, 4) + ', webhook ' + link(API, 3), 'no name, or a name inside a word: the own repo');
    assert.equal(t.planIssues('solo', SOLO), SOLO, 'a project with no group keeps its own address');
    assert.equal(t.chatIssues({ project: 'acme-solver-api', issuesUrl: API })(2, 'web '), WEB + 2, 'a plan chat names a sibling the same way');
    t.set(t.chatIssues({ group: 'acme' }));
    assert.equal(t.inline('Web #1035 and Api #336'), 'Web ' + link(WEB, 1035) + ' and Api ' + link(API, 336), 'the conductor knows the last name part too');
    for (const re of [/mdState\.issues = planIssues\(p\.project, p\.issuesUrl\);\n  let tab = prTab/, /mdState\.issues = planIssues\(p\.project, p\.issuesUrl\);\n  const title = inline\(p\.title\);/])
      assert.match(src + '\n' + readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../page/js/ship/board.js', import.meta.url), 'utf8'), re, 'the plan panel and the board cards use planIssues()');
  } finally { mdM.mdState.issues = ''; mdM.mdState.prImg = null; }
});

