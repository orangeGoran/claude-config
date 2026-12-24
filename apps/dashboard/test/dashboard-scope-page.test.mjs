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
import { scopeHas } from '../page/js/shell/scope.js';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from './dashboard-helpers.mjs';
import { planStamp, LEAD_SLUG, EVENTS_HEAD, batchText, SCOUT_NEEDS, FLEET_NEEDS, SPRINTS_NEEDS, taskLines, GITHUB_NEEDS, LAUNCH_NEEDS, FAST_LANE_NEEDS, insM, textM, mdM, slotWaiting } from './dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

test('project scope on the page: Stats keeps a pick, a hidden preview tab stays, the queue names hidden plans', async () => {
  const page = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + (await pageText()) + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const scope = scopeHas;
  const menu = readFileSync(new URL('../page/js/shell/scope-menu.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const scout = readFileSync(new URL('../features/scout/drawer.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const detail = readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const fn = (name) => pageBlock(name === 'renderDetail' ? detail : name === 'revealInSide' ? page : name === 'boardWithTag' ? scout : ['scopeSet', 'setProjScope', 'drawScopeBtn', 'drawScopeMenu'].includes(name) ? menu : page, 'function ' + name + '(', '\n}\n');
  // a pick made on Stats or Groups goes into the Dashboard query that Ship opens again, and drops a waiting plan outside the pick
  const set = fn('scopeSet');
  assert.match(set, /if \(routerState\.pageNow === 'groups'\) renderGroups\(\);/, 'the Groups page follows the pick');
  assert.match(set, /if \(routerState\.pageNow !== 'dashboard'\) \{[\s\S]*q\.set\('proj', scopeToUrl\(v\)\);[\s\S]*q\.delete\(k\);[\s\S]*routerState\.dashSearch = '\?' \+ q;/);
  assert.match(fn('setProjScope'), /if \(v\.startsWith\('group:'\)\) showChecklist\(v\.slice\(6\), false\);\n\s*if \(selected\) renderDetail/, 'a group pick picks the dock group and keeps the page');
  assert.match(fn('renderDetail'), /if \(look && pv && !scopeHas\(projScope, pv\.project, state\)\) previewTab = null;\n\s*\/\/ a checklist tab is pinned[^\n]*\n\s*if \(look && p\.kind !== 'ck'\) \(\{ tabs: sessionTabs, preview: previewTab \} = tabsPreview/, 'a hidden preview tab is kept, not replaced, and a checklist tab is never a preview tab');
  // a state load that leaves the open plan outside the pick (its project left the group) switches the pick to the plan
  assert.match(pageBlock(readFileSync(new URL('../page/js/shell/state-poll.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), 'async function refreshOnce(', '\n}\n'), /if \(sp && !scopeHas\(projScope, sp\.name, state\)\) \{ projScope = scopeFor\(projScope, sp\.name, state\); saveScope\(\); \}/);
  // the narrow checklist (the drawer) also clears the closed plan's view, chat and header switch
  assert.match(fn('showChecklist'), /renderChecklist\(true\);\n[^\n]*\n\s*markDetailProject\(null\); syncChat\(null\); drawHdTabs\(null\);[\s\S]*byId\('detail'\)\.innerHTML = '<span class="dim">Select a plan on the left\.<\/span>';\n\s*syncUrl\(\);\n\s*return;/);
  // the queue count: run queuedLabel with made-up plans
  const queuedLabel = new Function('picked', 'find', 'scopeHas', 'projScope', 'state', 'const ctx = { projScope, state };\n' + pageBlock(readFileSync(new URL('../features/launch/launch-bar.js', import.meta.url), 'utf8'), 'function queuedLabel(', '\n}\n') + '\n}\nreturn queuedLabel();');
  const projects = [{ name: 'acme-web' }, { name: 'demo' }];
  const find = (k) => ({ project: k.split('/')[0] });
  assert.equal(queuedLabel(new Set(['acme-web/a', 'acme-web/b', 'demo/c']), find, scope, 'demo', projects), '3 queued (2 in other projects)');
  assert.equal(queuedLabel(new Set(['demo/c']), find, scope, 'demo', projects), '1 queued');
  assert.equal(queuedLabel(new Set(['acme-web/a']), find, scope, '', projects), '1 queued', 'all projects hide nothing');
  assert.match(readFileSync(new URL('../page/js/ship/board.js', import.meta.url), 'utf8'), /<span class="dim" id="bqcount">' \+ esc\(queuedLabel\(\)\) \+ '<\/span>/, 'the Board toolbar uses the same count');
  // the picker label names the project, not only its short tag
  assert.match(fn('drawScopeBtn'), /: projPill\(s\) \+ ' ' \+ esc\(s\);/);
  // an open picker list follows the state, and its redraw keeps the focused row
  assert.match(readFileSync(new URL('../page/js/shell/state-poll.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), /if \(byId\('scopemenu'\)\.matches\(':popover-open'\)\) drawScopeMenu\(\);/);
  assert.match(fn('drawScopeMenu'), /const had = [^\n]*\n[^\n]*list\.innerHTML = [^\n]*\n\s*if \(had != null\)[^\n]*\.focus\(\);/);
  // a ?checklist= link acts once: it leaves the URL before the pick is set, so a reload keeps a later pick
  const ck = pageBlock(page, 'const checkWhenPainted = () => {', '\n    };');
  assert.ok(ck.indexOf("u.delete('checklist')") >= 0 && ck.indexOf('history.replaceState') < ck.indexOf("scopeSet('group:' + ckq)"));
  // the checklist has no Questions fold: a "PO answered" notification opens the answer on GitHub
  assert.ok(!ck.includes("u.get('q')") && !page.includes("ckFolds.set('questions'"));
});

test('project scope wiring: each view checks the pick where it draws, and the URL and the checklist follow it', async () => {
  const page = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + (await pageText()) + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const menu = readFileSync(new URL('../page/js/shell/scope-menu.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const rows = readFileSync(new URL('../page/js/ship/plan-rows.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const listSrc = readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const leftMenu = readFileSync(new URL('../features/plans/left-menu.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const prTabsSrc = readFileSync(new URL('../page/js/pr/tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const scout = readFileSync(new URL('../features/scout/drawer.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const lanes = readFileSync(new URL('../page/js/drawers/lanes.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const board = readFileSync(new URL('../page/js/ship/board.js', import.meta.url), 'utf8');
  const detail = readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const fn = (name) => pageBlock(name === 'renderDetail' ? detail : name === 'renderBoard' ? board : name === 'drawHdTabs' ? prTabsSrc : name === 'revealInSide' ? leftMenu : name === 'boardWithTag' ? scout : name === 'openLanes' ? lanes : ['visiblePlans', 'archivedMatches'].includes(name) ? rows : ['visibleWts', 'renderList'].includes(name) ? listSrc : ['scopeSet', 'setProjScope', 'drawScopeBtn', 'drawScopeMenu'].includes(name) ? menu : page, 'function ' + name + '(', '\n}\n');
  // sidebar: plans, archived matches, worktrees (all only for revealInSide) and the project heads
  assert.match(fn('visiblePlans'), /&& scopeHas\(projScope, p\.project, state\)\);/);
  assert.match(fn('archivedMatches'), /&& scopeHas\(projScope, p\.project, state\)\)/);
  assert.match(fn('visibleWts'), /\(all \|\| scopeHas\(projScope, w\.project, state\)\)/);
  assert.match(fn('revealInSide'), /visibleWts\(true\)/, 'an alert of another project keeps the search box');
  const list = fn('renderList');
  assert.match(list, /const shownProjs = state\.filter\(\(s\) => scopeHas\(projScope, s\.name, state\) &&/);
  // run strip and header counters count the pick; the tab icon counts every project
  assert.match(list, /setMood\(\{ live: plans\.filter\(\(p\) => p\.live\)\.length, inflight: plans\.filter\(isInflight\)\.length,\n\s*bad: plans\.filter\(isBad\)\.length, ready: plans\.filter\(isReady\)\.length \}\);/);
  assert.match(list, /const inPick = plans\.filter\(\(p\) => scopeHas\(projScope, p\.project, state\)\);\n\s*const live = inPick\.filter/);
  assert.match(list, /const ready = inPick\.filter\(isReady\);/);
  // a plan with a merged PR is in no strip group, also when its old run report says BLOCKED
  const cut = (n) => list.match(new RegExp('const ' + n + ' = (\\(p\\) => [^\\n]+);'))[1];
  const prMerged = (p) => !!(p.pr && p.pr.state === 'MERGED');
  const mk = (n) => new Function('outOf', 'prMerged', 'return ' + cut(n))((p) => p.out, prMerged);
  const isBad = mk('isBad'), isReady = mk('isReady');
  assert.equal(isBad({ out: 'failed', pr: { state: 'MERGED' } }), false, 'a merged PR is not in Stopped, blocked or failed');
  assert.equal(isBad({ out: 'failed', pr: { state: 'OPEN' } }), true);
  assert.equal(isBad({ out: 'failed' }), true);
  assert.equal(isReady({ out: 'needs-you', pr: { state: 'MERGED' } }), false, 'a merged PR is not in Waiting on you');
  assert.equal(isReady({ out: 'needs-you', pr: { state: 'OPEN' } }), true);
  assert.match(list, /const ckOn = ckPick\(ckGroups\(state\)\);/, 'the group bar of the dock\'s group is marked');
  // tabs: only the pick's tabs get a number; "+N other" shows also when every open tab is hidden
  // a checklist tab shows while the pick holds its group (shell/ck-tab.js ckTabInScope)
  assert.match(page, /const shownTabs = \(tabs = sessionTabs\) => tabsShown\(tabsPinFirst\(tabs, isCkKey\), \(k\) => \{ const p = find\(k\);\n\s*return !!p && \(p\.kind === 'ck' \? ckTabInScope\(projScope, p\.ckGroup, state\) : scopeHas\(projScope, p\.project, state\)\); \}\);/);
  const tabs = fn('drawStrip');
  assert.match(tabs, /S\.hidden = !list\.length && !hidden\.length;/);
  assert.match(tabs, /addEventListener\('click', \(\) => setProjScope\(''\)\)/);
  // Board: the cards of the pick
  assert.match(fn('renderBoard'), /const base = plans\.filter\(\(p\) => scopeHas\(projScope, p\.project, state\) && shownArch\(p\)/);
  assert.match(fn('boardWithTag'), /scopeSet\(''\);\n\s*closeLog\(\); openBoard\(\);/, 'every proposal: all projects');
  // open plan: the same key never switches the pick (scopeKey), a new key outside the pick does
  // a checklist tab (shell/ck-tab.js) picks its group unless the pick holds it; any other item switches to its project
  assert.match(fn('renderDetail'), /const sw = !p \? null : p\.kind === 'ck' \? \(projScope && projScope !== 'group:' \+ p\.ckGroup && \(state\.find\(\(s\) => s\.name === projScope\) \|\| \{\}\)\.group !== p\.ckGroup \? 'group:' \+ p\.ckGroup : null\)\n\s*: scopeOpenSwitch\(projScope, scopeKey, p\.key, p\.project, state\);\n\s*scopeKey = p \? p\.key : null;/);
  // URL: proj is always written; an owner pick pushes, a following pick replaces, a start link replaces everything
  const sync = fn('syncUrl');
  assert.match(sync, /proj: scopeToUrl\(projScope\) \};/);
  assert.match(sync, /same\('view'\) && same\('proj'\)\) return;/);
  assert.match(sync, /\|\| \(pickPush && !same\('proj'\)\);/);
  assert.match(sync, /push && !replaceAll \? history\.pushState/);
  assert.match(fn('readUrl'), /projScope = scopeFromUrl\(q\.get\('proj'\), projScope, atStart\);/);
  // a state load drops a pick that is gone
  assert.match(pageBlock(readFileSync(new URL('../page/js/shell/state-poll.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), 'async function refreshOnce(', '\n}\n'), /const sv = scopeValid\(projScope, state\);\n\s*if \(sv !== projScope\) \{ projScope = sv; saveScope\(\); \}/);
  // owner pick: a history entry; an open plan outside the pick closes (Board: the panel; else the first tab of the pick)
  const set = fn('setProjScope');
  assert.match(set, /^function setProjScope\(v\) \{\n  scopePush = true;/);
  assert.match(set, /selected = boardOn \? null : tabsShown\(sessionTabs, \(k\) => !!find\(k\) && scopeHas\(v, find\(k\)\.project, state\)\)\[0\] \|\| null;/);
  // checklist: the pick's own group first; with tab false only the dock shows it and the pick stays; the tab makes a pick
  // that does not hold the group into the group
  const ck = fn('showChecklist');
  assert.match(ck, /const g = groups\.includes\(group\) \? group : groups\.includes\(own\) \? own : ckPick\(groups\);/);
  assert.match(ck, /if \(!tab\) \{ renderList\(\); showDockChat\(\); return; \}/, 'the dock alone does not change the pick');
  assert.match(ck, /if \(projScope && projScope !== 'group:' \+ g && own !== g\) scopeSet\('group:' \+ g\);/);
  // empty area: no checklist there (it is in the dock); a group pick makes its group the dock's group
  const guide = readFileSync(new URL('../features/settings/guide.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const empty = pageBlock(guide, 'function renderEmptyDetail(', '\n}\n');
  assert.match(empty, /if \(pickGroup\) checkGroup = pickGroup;\n\s*syncChat\(null\);/);
  assert.doesNotMatch(empty, /renderChecklist/);
  // ?checklist= start link: only a group that exists, and no new history entry
  assert.match(page, /urlReplaceNext = true;\n\s*if \(ckGroups\(state\)\.includes\(ckq\)\) scopeSet\('group:' \+ ckq\);/);
  // ⚡: a project pick asks for its own batch; ⚡ All stays busy until its own request ends
  assert.match(lanes, /if \(projScope && !projScope\.startsWith\('group:'\)\) openLanes\(projScope\);\n\s*else if \(!lanesAllBusy\) openLanes\('\*'\);/);
  assert.match(fn('openLanes'), /if \(scope === '\*'\) \{ lanesAllBusy = true; drawScopeBtn\(\); \}/);
  assert.match(fn('openLanes'), /finally \{ if \(scope === '\*'\) lanesAllBusy = false; drawScopeBtn\(\); \}/);
  // Esc with the picker open closes only the picker
  assert.match(readFileSync(new URL('../page/js/shell/keys.js', import.meta.url), 'utf8'), /if \(byId\('scopemenu'\)\.matches\(':popover-open'\)\) return;/);
});

test('the Board filters load drops the old project filter', async () => {
  const page = readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '') + '\n' + (await pageText()) + '\n' + readFileSync(new URL('../features/checklist/panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('../features/tabs/session-tabs.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const m = /^function boardFLoad\(text\) \{[\s\S]*?\n\}$/m.exec(readFileSync(new URL('../page/js/ship/board.js', import.meta.url), 'utf8'));
  assert.ok(m, 'the page has boardFLoad');
  const boardFLoad = new Function(m[0] + '\nreturn boardFLoad;')();
  assert.deepEqual(boardFLoad('{"project":"p:demo","tag":"security","archived":true}'), { tag: 'security', archived: true });
  for (const bad of ['nope', 'null', '{"tag":3,"archived":"yes"}', '[]'])
    assert.deepEqual(boardFLoad(bad), { tag: '', archived: false }, bad);
});

