import { pageCss } from '../page/styles.mjs';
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

test('the page has the tab strip, the palette and the window.dashboard hooks', async () => {
  const page = await pageText() + '\n' + readFileSync(new URL('../page/js/shell/keys.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/new-session.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  assert.match(page, /<nav id="stabs"[^>]* hidden><\/nav>/);
  assert.match(page, /id="palette"[^>]* hidden/);
  assert.match(page, /:is\(#stabs, \.stabs\)\[hidden\], #palette\[hidden\] \{ display:none; \}/);
  // the window never scrolls sideways: each pane scrolls inside itself
  assert.match(page, /html, body \{ overflow:hidden; \}/);
  assert.ok(!/body\.review #stabs \{ display:none; \}/.test(page), 'Files changed keeps the open-plan tabs');
  const hooks = /window\.dashboard = \{([^}]*)\}/.exec(page);
  assert.ok(hooks, 'window.dashboard = { … }');
  // each hook calls its own function, and each goes through the gate that the keyboard path uses
  const body = hooks[1].replace(/\s+/g, ' ');
  for (const [name, target] of [['switchSession', 'tabHook(switchSession)'], ['nextSession', 'tabHook(nextSession)'],
    ['closeSession', 'tabHook(() => closeSession())'], ['reopenSession', 'tabHook(reopenSession)'], ['openSearch', 'searchHook'],
    ['focusChat', 'tabHook(focusChat)'], ['toggleBoard', 'tabHook(toggleBoard)'], ['openSettings', 'tabHook(() => openSettings())']])
    assert.ok(body.includes(name + ': ' + target), `${name}: ${target}`);
  // Shipyard's status poll reads appStatus with no gate: it only reads
  assert.match(body, /(?:^|,)\s*appStatus\s*(?:,|$)/);
  assert.match(page, /function appStatus\(\) \{/);
  // the Mac app's ⌘L uses the one focusChat() of the page (a second declaration would replace it); ⇧⌘B works as the Board button
  assert.equal((page.match(/function focusChat\(/g) || []).length, 1, 'one focusChat()');
  assert.match(page, /function focusChat\(\) \{\s*syncChat\(find\(selected\)\);\s*ch\?\.\$\('cin'\)\?\.focus\(\);\s*\}/);
  assert.match(page, /function toggleBoard\(\) \{ byId\('boardBtn'\)\.click\(\); \}/);
  const settings = readFileSync(path.join(path.dirname(SCRIPT), 'features', 'settings', 'panel.js'), 'utf8');
  // ⌘, (and the ⚙ button) on an open settings form with unsaved edits keeps the form; the dirty check is the one "＋ Add project" uses
  assert.match(settings, /async function openSettings\(\) \{\s*if \(byId\('logpane'\)\.classList\.contains\('open'\) && byId\('saveReg'\) && settingsDirty\(\)\) return;/);
  // the launch queue's "Runs at the same time" field, the engine selects and the slot shares count as an edit too
  assert.match(settings, /settingsDirty = \(\) => JSON\.stringify\(rows\) !== savedRows \|\| gateMax !== gateSaved \|\|\s*gateQuota !== gateQuotaSaved \|\| JSON\.stringify\(engines\) !== enginesSaved \|\| sharesChanged\(sharesSaved, sharesNow\) \|\|\s*workersDirty\(\) \|\| \(!!line && budgetVal !== budgetSaved\) \|\| budgetBadInput\(\);/);
  assert.match(settings, /const gq = byId\('gateQuota'\);\s*if \(gq\) gq\.addEventListener\('input', \(\) => \{ gateQuota = gq\.value === '' \? null : Number\(gq\.value\); \}\);/);
  assert.match(settings, /if \(settingsDirty\(\) && !confirm\('Leave settings without saving your changes\?'\)\) return;/);
  // the gates: tab hooks do nothing under an overlay or the open palette; the palette hook only under an overlay
  assert.match(page, /const tabHook = \(f\) => \(\.\.\.a\) => \{ if \(!keysOwned\(\) && !paletteOpen\(\)\) f\(\.\.\.a\); \};/);
  assert.match(page, /const searchHook = \(\) => \{ if \(!keysOwned\(\)\) openSearch\(\); \};/);
  // Ctrl+Tab opens the next tab and Ctrl+Shift+Tab the previous one, in the gated global key listener
  assert.match(page, /if \(e\.ctrlKey && !e\.metaKey && !e\.altKey && e\.key === 'Tab'\) \{ e\.preventDefault\(\); return tabSwStep\(e\.shiftKey\); \}/);
  assert.match(page, /if \(tabSw && e\.key === 'Control'\) tabSwEnd\(true\)/, 'letting go of Ctrl opens the highlighted tab');
  assert.match(page, /<div id="tabmenu" class="hdmenu" popover="manual" role="menu"/, 'the right-click menu of a tab: manual, so the mouse up of the right-click does not close it');
  // a tab or palette pick shows the plan in the side list, as an alert does (folded project, hiding search)
  assert.match(page, /function openSession\(key\) \{[^}]*revealInSide\(key\); renderList\(\); renderDetail\(true\); scrollToSelected\(\);/);
});

test('the page: an event message of a conductor chat gets its own colour (isEventMsg)', async () => {
  const page = await pageText() + '\n' + readFileSync(new URL('../page/js/shell/keys.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/new-session.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const pick = (re) => { const m = page.match(re); assert.ok(m, 'found ' + re); return m[0]; };
  const t = new Function(pick(/^const EVENTS_HEAD = .*$/m) + '\n' + pick(/^const isEventMsg = .*$/m) + '\nreturn { isEventMsg };')();
  const ev = batchText([{ at: Date.UTC(2026, 11, 7, 14), type: 'pr-merged', project: 'acme-api', pr: 7, title: 'Title 7' }]).text;
  assert.ok(ev.startsWith(EVENTS_HEAD), ev);
  const group = { group: 'acme', slug: 'conductor' };
  assert.equal(t.isEventMsg(group, ev), true, 'an event batch of the conductor');
  assert.equal(t.isEventMsg(group, 'You are the conductor of acme.\n\n' + ev), true, 'the intro of a fresh session with its events');
  assert.equal(t.isEventMsg(group, 'what is the status?'), false, 'a message of the owner');
  assert.equal(t.isEventMsg(group, 'look at the ' + ev), false, 'the head in the middle of a line is not an event message');
  assert.equal(t.isEventMsg({ lead: 'acme-api', slug: 'lead' }, ev), false, 'a lead chat gets no event messages');
  assert.equal(t.isEventMsg({ project: 'acme-api', slug: 'chat-1' }, ev), false);
  assert.equal(t.isEventMsg(group, undefined), false, 'a message with only images');
  assert.match(page, /\(isEventMsg\(c\.p, it\.text\) \? '<div class="amsg you event' \+ fold/, 'the "you" bubble takes the event class');
});

test('the page: the new-session sheet functions (sheetProjects, newKeyOf, submitKeyOf, waitForItem)', async () => {
  const page = await pageText() + '\n' + readFileSync(new URL('../page/js/shell/keys.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/new-session.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const t = new Function(pageBlock(page, '// --- new session sheet ---', '// --- end new session sheet ---') +
    '; return { sheetProjects, newKeyOf, submitKeyOf, bgKeyOf, waitForItem, draftEmpty, draftToSave, draftFromSaved };')();
  // the draft: empty test, saved form without the url, and back with the url
  assert.equal(t.draftEmpty({ text: '  ', proj: 'demo', imgs: [] }), true, 'a project alone is no draft');
  assert.equal(t.draftEmpty({ text: 'Hi', proj: '', imgs: [] }), false);
  assert.equal(t.draftEmpty({ text: '', proj: '', imgs: [{}] }), false);
  const img = { media_type: 'image/png', data: 'AAAA', url: 'data:image/png;base64,AAAA' };
  const d = { text: 'Why?', proj: 'demo-api', imgs: [img] };
  assert.deepEqual(t.draftToSave(d), { text: 'Why?', proj: 'demo-api', imgs: [{ media_type: 'image/png', data: 'AAAA' }] });
  assert.deepEqual(t.draftToSave(d, false).imgs, [], 'a full store saves no images');
  assert.deepEqual(t.draftFromSaved(JSON.parse(JSON.stringify(t.draftToSave(d)))), d, 'a saved draft comes back the same');
  assert.deepEqual(t.draftFromSaved(null), { text: '', proj: '', imgs: [] });
  assert.deepEqual(t.draftFromSaved({ text: 5, imgs: [{ data: 1 }, null] }), { text: '', proj: '', imgs: [] }, 'bad values give an empty draft');
  // sheetProjects: the projects of the pick (the open project first when it is in the pick), then the other projects
  const st = [{ name: 'acme-api', group: 'acme' }, { name: 'solo' }, { name: 'acme-web', group: 'acme' }];
  const has = (scope, name, projects) => !scope || scope === name || (scope.startsWith('group:') && projects.find((p) => p.name === name)?.group === scope.slice(6));
  assert.deepEqual(t.sheetProjects(st, 'group:acme', 'acme-web', has), { pick: ['acme-web', 'acme-api'], other: ['solo'] });
  assert.deepEqual(t.sheetProjects(st, 'group:acme', 'solo', has), { pick: ['acme-api', 'acme-web'], other: ['solo'] }, 'an open project outside the pick stays in other');
  assert.deepEqual(t.sheetProjects(st, '', null, has), { pick: ['acme-api', 'solo', 'acme-web'], other: [] }, 'all projects keep the state order');
  // newKeyOf: ⌃N on macOS, Alt+N elsewhere
  const k = (o) => ({ code: 'KeyN', key: 'n', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o });
  assert.equal(t.newKeyOf(k({ ctrlKey: true }), true), true);
  assert.equal(t.newKeyOf(k({ metaKey: true }), true), false);
  assert.equal(t.newKeyOf(k({ ctrlKey: true, shiftKey: true }), true), false);
  assert.equal(t.newKeyOf(k({ altKey: true }), true), false);
  assert.equal(t.newKeyOf(k({ altKey: true }), false), true);
  assert.equal(t.newKeyOf(k({ ctrlKey: true }), false), false);
  assert.equal(t.newKeyOf(k({ ctrlKey: true, code: 'KeyM' }), true), false);
  assert.equal(t.newKeyOf(k({ ctrlKey: true, altKey: true }), true), false, 'Ctrl+Alt+N is not ⌃N');
  assert.equal(t.newKeyOf(k({ ctrlKey: true, altKey: true }), false), false, 'Ctrl+Alt+N is not Alt+N');
  // submitKeyOf: Enter (and ⌘Enter on macOS, Ctrl+Enter elsewhere), never Shift+Enter or while an input method builds a word
  const e = (o) => ({ key: 'Enter', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, ...o });
  assert.equal(t.submitKeyOf(e({ metaKey: true }), true), true);
  assert.equal(t.submitKeyOf(e({ ctrlKey: true }), true), false);
  assert.equal(t.submitKeyOf(e({ metaKey: true, isComposing: true }), true), false);
  assert.equal(t.submitKeyOf(e({ metaKey: true, shiftKey: true }), true), false);
  assert.equal(t.submitKeyOf(e({ ctrlKey: true }), false), true);
  assert.equal(t.submitKeyOf(e({ metaKey: true }), false), false);
  assert.equal(t.submitKeyOf(e({}), true), true, 'a plain Enter starts');
  assert.equal(t.submitKeyOf(e({}), false), true);
  assert.equal(t.submitKeyOf(e({ shiftKey: true }), true), false, 'Shift+Enter is a new line');
  assert.equal(t.submitKeyOf(e({ isComposing: true }), true), false);
  assert.equal(t.submitKeyOf(e({ altKey: true }), true), false);
  // bgKeyOf: ⌥Enter / Alt+Enter starts in the background; no other modifier, never while an input method builds a word
  assert.equal(t.bgKeyOf(e({ altKey: true })), true);
  assert.equal(t.bgKeyOf(e({})), false, 'a plain Enter is the normal start');
  assert.equal(t.bgKeyOf(e({ altKey: true, shiftKey: true })), false);
  assert.equal(t.bgKeyOf(e({ altKey: true, metaKey: true })), false);
  assert.equal(t.bgKeyOf(e({ altKey: true, ctrlKey: true })), false);
  assert.equal(t.bgKeyOf(e({ altKey: true, isComposing: true })), false);
  // waitForItem: one refresh is not trusted
  let n = 0;
  assert.equal(await t.waitForItem('demo/chat-1', async () => { n++; }, () => n >= 3, async () => {}), true);
  assert.equal(n, 3);
  n = 0;
  assert.equal(await t.waitForItem('demo/chat-1', async () => { n++; }, () => false, async () => {}), false);
  assert.equal(n, 21);
});

test('the page: the new-session sheet wiring (keys, hook, palette, project chat items and start)', async () => {
  const page = await pageText() + '\n' + readFileSync(new URL('../page/js/shell/keys.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/chat/new-session.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const hooks = /window\.dashboard = \{([^}]*)\}/.exec(page)[1].replace(/\s+/g, ' ');
  assert.ok(hooks.includes('newSession: newHook'), 'window.dashboard.newSession');
  assert.match(page, /const newHook = \(\) => \{ if \(!keysOwned\(\)\) openNewSession\(\); \};/);
  assert.match(page, /const keysOwned = [^;]*byId\('newdlg'\)\.open/);
  assert.match(page, /const keysOwned = [^;]*byId\('boarddlg'\)\.open/, 'the board form owns the keys');
  assert.match(page, /if \(newKeyOf\(e, IS_MAC\)\) \{ e\.preventDefault\(\); return openNewSession\(\); \}/);
  assert.match(page, /const PALETTE_ACTIONS = \[\s*\{ id: 'new', /);
  assert.match(page, /const find = [^;]*pcs\.find\(/);
  assert.match(page, /const hasChat = [^;]*p\.kind === 'chat'/);
  assert.match(readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), /if \(p\.kind === 'chat'\) \{ if \(tab === 'files'\) return renderLocalTab\(p, v\); v\.prDraw = null; return renderProjectChatDetail\(p, v\); \}/,
    'a project chat draws its head, or Files (the files it changed in the repo root)');
  assert.match(page, /const items = onlyChats \? pcs : \[\.\.\.pcs, \.\.\.plans, \.\.\.wts\];/);
  assert.match(page, /const rows = paletteMatch\(inp\.value\.toLowerCase\(\), items, acts, tabs, paletteMode\);[\s\S]*?paletteSections\(rows, /);
  // the Chats button of the icon bar (an SVG line icon) opens the Chats side view; ⌘K "Chats: show all" still opens the palette chat list
  assert.match(pageBlock(page, '<nav id="actbar"', '</nav>'), /<button id="chatsBtn" class="actbtn"[^>]*aria-label="Chats"><svg class="actico"[^>]*aria-hidden="true">[\s\S]*?<\/svg><span id="chatsN"/);
  const actBar = readFileSync(fileURLToPath(new URL('../page/js/shell/activity-bar.js', import.meta.url)), 'utf8');
  assert.match(actBar, /byId\('chatsBtn'\)\.addEventListener\('click', \(\) => showSideView\('chats'\)\);/);
  const topMenu = readFileSync(fileURLToPath(new URL('../page/js/shell/top-menu.js', import.meta.url)), 'utf8');
  assert.doesNotMatch(topMenu, /chatsBtn/, 'the top menu no longer binds 💬');
  assert.match(page, /\{ id: 'chats', label: 'Chats: show all', run: \(\) => openSearch\('chat'\) \}/);
  // ‹ Back in the head of a project chat closes it (goHome) and keeps its tab
  const settingsPanel = readFileSync(new URL('../features/settings/panel.js', import.meta.url), 'utf8');
  assert.match(settingsPanel, /<button type="button" data-v="pcBack" class="pcback" title="Close the chat\. Its tab stays in the top bar\.">‹ Back<\/button>/);
  assert.match(settingsPanel, /v\.\$\('pcBack'\)\.addEventListener\('click', \(\) => goHome\(\)\);/);
  assert.match(page, /'No chats yet\. Press ＋ New in 💬 Chats, or '/);
  assert.match(page, /const acts = onlyChats \? \[\] :/);
  // every palette row starts with its kind
  assert.match(page, /return '<span class="palk">' \+ kindName\(p\) \+ '<\/span><div class="palp">/);
  assert.match(readFileSync(new URL('../page/js/alerts/alerts.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), /function checkAlerts\(\) \{[^}]*for \(const p of \[\.\.\.plans, \.\.\.pcs\]\)/);
  // archived project chats are only in the 💬 list, not in the sidebar's Archived
  assert.match(readFileSync(new URL('../page/js/ship/plan-rows.js', import.meta.url), 'utf8'), /return \[\.\.\.ctx\.plans, \.\.\.ctx\.ups\]\.filter\(\(p\) => p\.archived/);
  // the start: no mode in the body, one start at a time, the dialog emptied, the item waited for before it opens
  const start = page.slice(page.indexOf('async function sheetStart('), page.indexOf('async function sheetLaunch('));
  assert.match(start, /if \(sheetBusy\) return;/);
  // a start that answers after Clear does not close or empty the sheet; a sent draft is emptied (the project stays)
  assert.match(start, /D\.close\(\); D\.innerHTML = ''; clearDraft\(\);/);
  assert.match(start, /gen = sheetGen;/);
  assert.ok(start.indexOf('if (!same) { refresh(); return; }') >= 0 && start.indexOf('if (!same) { refresh(); return; }') < start.indexOf("D.close(); D.innerHTML = '';"),
    'a stale start returns before it closes and empties the sheet');
  assert.match(start, /post\('\/api\/project-chat', \{ project, type, text, images, mode: chatMode, model: 'default' \}\)/, 'a project chat starts in the mode the page last used and in the default model');
  assert.match(start, /D\.close\(\); D\.innerHTML = '';/);
  assert.ok(start.indexOf('await waitForItem(key, refresh, find,') >= 0 && start.indexOf('await waitForItem(key, refresh, find,') < start.indexOf('openSession(key)'));
  // the textarea has its own key listener: the global one returns while the sheet owns the keys
  assert.match(page, /if \(bgKeyOf\(e\)\) \{ e\.preventDefault\(\); sheetStart\(pick, true\); \} else if \(submitKeyOf/);
  // Start in background: the sheet closes, the list refreshes, and the page does not open the new chat
  assert.match(page, /<input type="checkbox" id="newbg"' \+ \(bgPicked\(\) \? ' checked' : ''\) \+ '> Start in background<\/label>/, 'a checkbox, as the merge box of a PR');
  assert.match(page, /addEventListener\('submit', \(e\) => \{ e\.preventDefault\(\); sheetStart\(pick, byId\('newbg'\)\.checked\); \}\);/);
  assert.match(page, /else if \(submitKeyOf\(e, IS_MAC\)\) \{ e\.preventDefault\(\); sheetStart\(pick, byId\('newbg'\)\.checked\); \}/);
  assert.match(page, /localStorage\.setItem\('dash-new-bg', e\.target\.checked \? '1' : ''\)/, 'the checkbox is remembered in this browser');
  assert.ok(start.indexOf('if (bg) { refresh(); return; }') > start.indexOf("D.close(); D.innerHTML = '';") &&
    start.indexOf('if (bg) { refresh(); return; }') < start.indexOf('await waitForItem('), 'a background start closes the sheet and returns before it opens the chat');
  // the sheet offers only Ask and New plan: a ready plan launches from the board or the plan view
  assert.match(page, /const NEW_CHOICES = \[\['ask', 'Ask about the project'\], \['plan', 'New plan'\]\];/);
  assert.doesNotMatch(page, /sheetLaunch|readyToLaunch/);
  // the Archive button of a project chat's detail: archived from data-arch, and the tab closes only on an archive
  const settings = readFileSync(path.join(path.dirname(SCRIPT), 'features', 'settings', 'panel.js'), 'utf8');
  const det = settings.slice(settings.indexOf('function renderProjectChatDetail('), settings.indexOf('function upgradeStripOf('));
  // the archive itself (POST, close the tab only on an archive, refresh) is setChatArchived() of page/js/chat-archive.js
  assert.match(det, /setChatArchived\(p, v\.\$\('pcArch'\)\.dataset\.arch === '1', \{ post, closeSession, refresh \}\)/);
  assert.match(det, /\$\{p\.archived\s*\? '<button data-v="pcArch" data-arch="0"[^\n]*' \+ icon\('unarchive'\) \+ 'Unarchive<\/button>'\s*: '<button data-v="pcArch" data-arch="1"[^\n]*' \+ ARCHIVE_ICON \+ 'Archive chat<\/button>'\}/);
  // the sidebar holds no project chats (2A): no Chats section, and revealInSide leaves a chat alone
  assert.doesNotMatch(page, /pchatSectionHtml|pchatItemHtml|visibleChats|data-chatfold/);
  assert.match(readFileSync(new URL('../features/plans/left-menu.js', import.meta.url), 'utf8'), /if \(!p \|\| p\.kind === 'chat' \|\| p\.kind === 'ck'\) return;/);
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /arch\.map\(\(p\) => itemHtml\(p, true\)\)/);
  // a project chat's tab: working, answered or idle (no run words), and its dot follows the chat only
  assert.match(page, /if \(p\.kind === 'chat'\) return p\.chatting \? \['live', 'working'\] : chatAnswered\.has\(p\.key\) \? \['ok', 'answered'\] : \['', 'idle'\];/);
  assert.match(page, /: p\.kind === 'upgrade' \|\| p\.kind === 'chat' \? \(p\.chatting \? 'live' : ''\) : dotClass\(p\);/);
  assert.match(readFileSync(new URL('../page/js/shell/state-poll.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), /\(s\.chats \|\| \[\]\)\.some\(\(c\) => s\.name \+ '\/' \+ c\.slug === selected\)/, 'the pick follows an open project chat');
  // a switch of the choice, a close and a reload keep the draft (text, project, images); Clear empties text and images
  const open = page.slice(page.indexOf('function openNewSession('), page.indexOf('async function sheetStart('));
  assert.doesNotMatch(open, /if \(!D\.open\) \{ sheetDraft = /, 'a new open does not empty the draft');
  assert.match(page, /let sheetDraft = loadDraft\(\);/);
  assert.match(open, /ta\.value = sheetDraft\.text;/);
  assert.match(open, /ta\.addEventListener\('input', \(\) => \{ sheetDraft\.text = ta\.value; saveDraft\(\); paintClear\(\); \}\);/);
  assert.match(open, /<button type="button" id="newclear"[^>]*>Clear<\/button>/);
  assert.match(open, /byId\('newclear'\)\.addEventListener\('click', \(\) => \{\s*clearDraft\(\);\s*if \(ta\) ta\.value = '';\s*paintSheetImgs\(\);/);
  // a pasted or dropped picture goes into the sheet's draft and with the start
  assert.match(open, /ta\.addEventListener\('paste', [\s\S]*?sheetAddImgs\(fs\);/);
  assert.match(open, /form\.addEventListener\('drop', [\s\S]*?sheetAddImgs\(fs\);/);
  assert.match(start, /const images = sheetDraft\.imgs\.map\(\(x\) => \(\{ media_type: x\.media_type, data: x\.data \}\)\);/);
  // the palette's New chat row opens the sheet on Ask with the typed words
  assert.match(page, /if \(onlyChats \|\| inp\.value\.trim\(\)\) rows\.push\(\{ kind: 'new' \}\);/);
  assert.match(page, /if \(r\.kind === 'new'\) return openNewSession\('ask', q\);/);
  // the sheet closes only on a click that starts and ends on the backdrop, not in its padding or after a drag
  assert.match(page, /const out = e\.target === e\.currentTarget && newDownOut && outsideOf\(e\.currentTarget, e\);/);
  assert.match(page, /byId\('newdlg'\)\.addEventListener\('mousedown', \(e\) => \{ newDownOut = e\.target === e\.currentTarget && outsideOf\(e\.currentTarget, e\); \}\);/);
  // Esc in an open dialog closes only the dialog: the page's Esc handler does not also close the plan, the log or Files changed
  const esc = page.slice(page.indexOf("if (e.key !== 'Escape') return;"), page.indexOf('// nothing else is open: Esc closes the open plan'));
  assert.ok(esc.indexOf("if (document.querySelector('dialog[open]')) return;") >= 0 &&
    esc.indexOf("if (document.querySelector('dialog[open]')) return;") < esc.indexOf("classList.contains('review')"), 'the dialog check comes first');
  // the browser tab title of a project chat is its title, not its slug
  assert.match(readFileSync(new URL('../page/js/shell/favicon-ring.js', import.meta.url), 'utf8'), /p\.kind === 'chat' \? p\.title \|\| p\.slug/);
  assert.doesNotMatch(page, /id="newBtn"/);
  assert.match(page, /<dialog id="newdlg" aria-labelledby="newdlgt"><\/dialog>/);
  // a project chat title is a sentence: the row and the detail title wrap between words, not inside them
  // (.item .name and h2.fname use word-break:break-all for file names: "fonts" broke into "f onts")
  // one compact head row: the title (its full path on hover), the kind, no repeated project pill or start time
  assert.match(settings, /<h2 class="fname pctitle" title="[^"]*">\$\{esc\(p\.title\)\}<\/h2>/);
  assert.doesNotMatch(settings.slice(settings.indexOf('function renderProjectChatDetail'), settings.indexOf('function upgradeStripOf')), /class="crumb"|started \$\{/, 'no crumb and no start time in the head');
  const css = pageCss();
  assert.match(css, /h2\.fname\.pctitle \{ word-break:normal; overflow-wrap:anywhere; \}/);
  assert.ok(css.indexOf('h2.fname.pctitle {') > css.indexOf('.item .name {'), 'the rule comes after .item .name, so it wins');
});

test('the page: a sent slash command with args on new lines leaves the live area when the log has it', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^function sentLanded\(s, it\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has sentLanded');
  const sentLanded = new Function(m[0] + '\nreturn sentLanded;')();
  const sent = { text: '/merge-parent\n\nFix findings from the report.', from: 10 };
  // the server writes a command as "<command-name> <command-args>"
  assert.equal(sentLanded(sent, { i: 12, text: '/merge-parent Fix findings from the report.' }), true);
  assert.equal(sentLanded({ text: 'plain text', from: 3 }, { i: 3, text: 'plain text\n' }), true);
  assert.equal(sentLanded(sent, { i: 9, text: '/merge-parent Fix findings from the report.' }), false, 'an older message with the same text');
  assert.equal(sentLanded(sent, { i: 12, text: '/merge-parent Something else' }), false);
});

test("the page: the chat's session tabs", () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^function chatTabsHtml\(tabs, on, busy, runWord = 'run'\) \{[\s\S]*?\n\}$/m);
  const ea = src.match(/^const escA = .*$/m);
  assert.ok(m && ea, 'main.js has chatTabsHtml and escA');
  const chatTabsHtml = new Function(TEXT_SRC.esc + '\n' + TEXT_SRC.icon + '\n' + ea[0] + '\n' + m[0] + '\nreturn chatTabsHtml;')();
  const run = { id: 'ses-mine', kind: 'run', at: 0, last: '' }, copy = { id: 'ses-copy', kind: 'copy', at: 0, last: '<b>x</b>' };
  assert.equal(chatTabsHtml([run], 'ses-mine', false), '', 'one open tab: the row stays hidden');
  assert.equal((chatTabsHtml([run], 'ses-gone', false).match(/class="ctab/g) || []).length, 1, 'the way back to the run');
  const html = chatTabsHtml([run, copy], 'ses-copy', false);
  // a conductor has no runs: its main tab says "session"
  const cond = chatTabsHtml([run, copy], 'ses-copy', false, 'session');
  assert.match(cond, />session ses-mine<\/button>/);
  assert.doesNotMatch(cond, />run /);
  assert.match(html, />run ses-mine<\/button>/, 'a plan chat keeps "run"');
  const btns = html.match(/<button[^>]*>.*?<\/button>/g);
  assert.equal(btns.length, 2);
  assert.match(btns[0], />run ses-mine<\/button>$/, 'the run tab has no ×');
  assert.match(btns[1], />copy ses-copy <span class="ctabx" data-close="ses-copy" [^>]*>×<\/span><\/button>$/, 'a copy tab has a ×');
  assert.match(btns[0], /class="ctab" [^>]*aria-pressed="false"/);
  assert.match(btns[1], /class="ctab on" [^>]*aria-pressed="true"/);
  assert.match(btns[0], /data-id="ses-mine"/);
  assert.match(btns[1], /data-id="ses-copy"/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.doesNotMatch(html, / disabled/);
  const busy = chatTabsHtml([run, copy], 'ses-copy', true).match(/<button[^>]*>/g);
  assert.ok(busy.length === 2 && busy.every((b) => / disabled/.test(b)), 'busy disables every tab');
  // a tab whose claude works gets a dot, one that asks a "?", and two working tabs show their count
  assert.doesNotMatch(html, /ctabdot|ctabask|ctabsn/, 'no tab works: no marks');
  const one = chatTabsHtml([run, { ...copy, working: true }], 'ses-mine', false);
  assert.match(one, /<span class="ctabdot" aria-label="working"><svg class="ico solo"[^>]*>[\s\S]*?<\/svg><\/span> copy ses-copy <span class="ctabx"/);
  assert.doesNotMatch(one, /ctabsn/, 'one working tab: no count');
  const two = chatTabsHtml([{ ...run, working: true }, { ...copy, working: true, asks: true }], 'ses-mine', false);
  assert.match(two, /<span class="ctabask" aria-label="asks">\?<\/span> copy ses-copy <span class="ctabx"/);
  assert.match(two, /Asks for a permission: open this tab to answer\./);
  assert.match(two, /<span class="ctabsn">2 working<\/span>$/);
  assert.doesNotMatch(src, /id="cnew"/);
  // during a turn only the open tab's last change time moves: the buttons stay, only the titles change
  const t = src.match(/^function tabsTitlesOnly\(was, now\) \{[\s\S]*?\n\}$/m);
  assert.ok(t, 'main.js has tabsTitlesOnly');
  const tabsTitlesOnly = new Function(t[0] + '\nreturn tabsTitlesOnly;')();
  const later = chatTabsHtml([run, { ...copy, at: 60000 }], 'ses-copy', true);
  const busyHtml = chatTabsHtml([run, copy], 'ses-copy', true);
  assert.notEqual(later, busyHtml);
  assert.equal(tabsTitlesOnly(busyHtml, later), true, 'a new time: titles only');
  assert.equal(tabsTitlesOnly(busyHtml, chatTabsHtml([run, copy], 'ses-mine', true)), false, 'another open tab: a new row');
  assert.equal(tabsTitlesOnly(busyHtml, html), false, 'the end of the turn enables the tabs: a new row');
  assert.equal(tabsTitlesOnly(undefined, busyHtml), false, 'the first paint');
  assert.equal(tabsTitlesOnly(busyHtml, busyHtml), false);
  assert.match(src, /if \(tabsTitlesOnly\(T\.dataset\.html, tabsHtml\)\)/, 'chatState uses it');
});

test('the page: a PR link in a chat opens the local plan of that PR; another link stays a link', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../features/chat/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/palette/palette.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + readFileSync(new URL('../features/chat/stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const rows = readFileSync(new URL('../page/js/ship/plan-rows.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const m = rows.match(/^const keyOfPrLink = \(href\) => \{[\s\S]*?\n\};$/m);
  assert.ok(m, 'main.js has keyOfPrLink');
  const plan = { key: 'acme/20260101-000000-demo', pr: { number: 331, url: 'https://github.com/example/acme-api/pull/331' } };
  const wt = { key: 'acme/wt.fix', kind: 'wt', pr: { number: 40, url: 'https://github.com/example/acme-api/pull/40' } };
  const other = { key: 'web/20260101-000000-x', pr: { number: 331, url: 'https://github.com/example/acme-web/pull/331' } };
  const keyOf = new Function('plans', 'wts', m[0] + '\nreturn keyOfPrLink;')([other, plan], [wt]);
  assert.equal(keyOf('https://github.com/example/acme-api/pull/331'), plan.key, 'the plan of the PR, in its own repo');
  assert.equal(keyOf('https://github.com/Example/Acme-Api/pull/331/files'), plan.key, 'case and /files do not matter');
  assert.equal(keyOf('https://github.com/example/acme-api/issues/331'), plan.key, 'an issue link GitHub sends on to the PR');
  assert.equal(keyOf('https://github.com/example/acme-web/pull/331'), other.key, 'the same number in another repo');
  assert.equal(keyOf('https://github.com/example/acme-api/pull/40'), wt.key, 'a worktree item when no plan has the PR');
  assert.equal(keyOf('https://github.com/example/acme-api/pull/999'), null, 'no local plan: the link opens GitHub');
  assert.equal(keyOf('https://example.test/pull/331'), null);
  assert.equal(keyOf(null), null);
  assert.match(src, /keyOfPrLink\(a\.getAttribute\('href'\)\)[\s\S]{0,120}openSession\(go\)/, 'the chat log click uses it');
});

