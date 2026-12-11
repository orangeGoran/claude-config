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
import { planStamp } from '../contracts-jump.mjs';
import { LEAD_SLUG, EVENTS_HEAD, batchText } from '../conductor.mjs';
import { SCOUT_NEEDS } from '../routes/scout.mjs';
import { FLEET_NEEDS } from '../routes/fleet.mjs';
import { SPRINTS_NEEDS } from '../routes/sprints.mjs';
import { taskLines, GITHUB_NEEDS } from '../routes/github.mjs';
import { LAUNCH_NEEDS } from '../routes/launch.mjs';
import { FAST_LANE_NEEDS } from '../routes/fast-lane.mjs';
import * as insM from '../page/js/insights-math.js';
import * as textM from '../page/js/text.js';
import * as mdM from '../page/js/markdown.js';
import { slotWaiting } from '../page/js/slot-wait.js';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from './dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

test('the run strip shows bootstrap upgrade runs: running, failed or waiting on you (upgradeStripOf)', async () => {
  const page = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'settings', 'panel.js'), 'utf8');
  const m = /^export function upgradeStripOf\(sp\) \{[\s\S]*?\n\}$/m.exec(page);
  assert.ok(m, 'the page has upgradeStripOf');
  const of = new Function(m[0].replace(/^export /, '') + '\nreturn upgradeStripOf;')();
  const h = 'aaaaaaaaaaaaaaaa', pr = { number: 7, url: 'https://github.test/x/pull/7' };
  assert.equal(of({ bootstrap: 'outdated' }), null);
  assert.equal(of({ bootstrapRun: { state: 'running', step: 'render' } }).group, 'live', 'running shows also when up to date');
  assert.equal(of({ bootstrap: 'outdated', bootstrapRun: { state: 'failed', error: 'boom' } }).group, 'bad');
  assert.equal(of({ bootstrap: null, bootstrapRun: { state: 'failed' } }), null, 'an old failed run of an up-to-date project hides');
  assert.equal(of({ bootstrap: 'outdated', bootstrapHash: h, bootstrapRun: { state: 'pr', hash: h, pr, prState: 'OPEN' } }).group, 'ok');
  assert.match(of({ bootstrap: 'outdated', bootstrapHash: h, bootstrapRun: { state: 'pr', hash: h, pr, prState: 'MERGED' } }).sub, /pull/);
  assert.equal(of({ bootstrap: 'outdated', bootstrapHash: h, bootstrapRun: { state: 'pr', hash: h, pr, prState: 'CLOSED' } }), null);
  // an open PR of older templates is STALE in the bad group (a new run closes it)
  const nh = 'b'.repeat(16);
  const stale = of({ bootstrap: 'outdated', bootstrapHash: nh, bootstrapRun: { state: 'pr', hash: h, pr, prState: 'OPEN' } });
  assert.equal(stale.group, 'bad');
  assert.equal(stale.stale, true);
  assert.match(stale.sub, /^STALE — the templates or the answers changed since PR #7\./);
  for (const prState of ['CLOSED', 'MERGED', undefined])
    assert.equal(of({ bootstrap: 'outdated', bootstrapHash: nh, bootstrapRun: { state: 'pr', hash: h, pr, prState } }), null, 'older PR ' + prState);
  assert.equal(of({ bootstrap: 'outdated', bootstrapHash: null, bootstrapRun: { state: 'pr', hash: h, pr, prState: 'OPEN' } }), null,
    'a missing current hash is never STALE');
  assert.equal(of({ bootstrap: 'outdated', bootstrapHash: nh, bootstrapRun: { state: 'pr', pr, prState: 'OPEN' } }), null,
    'a run with no hash is never STALE');
  // the stale row shows its PR chip, like an ok row
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /\(pr && \(u\.group === 'ok' \|\| u\.stale\) \? prNumChip\(pr\) : ''\)/);
  // renderList adds the upgrade rows to the groups of the pick
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /stripGroup\('', '● Running now', sLive, [^\n]*, uLive\)/);
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /stripGroup\('bc', '✕ Stopped, blocked or failed', sBad, doneRow\('bad'\), uBad\)/);
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /stripGroup\('okc', '✓ Waiting on you', sReady, doneRow\('ok'\), uReady\)/);
  assert.match(readFileSync(new URL('../page/js/ship/plans.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', ''), /const ups = state\.filter\(\(s\) => scopeHas\(projScope, s\.name, state\)\)/);
});

test('the header switch starts at the plan list\'s right edge and keeps its x in Files changed', () => {
  const dir = path.join(path.dirname(SCRIPT), 'page');
  const css = pageCss(), js = readFileSync(path.join(dir, 'js/main.js'), 'utf8'), topMenu = readFileSync(path.join(dir, 'js/shell/top-menu.js'), 'utf8');
  assert.match(css, /\.mainhd \.hdl \{[^}]*width:max-content;/, 'the group fits its content');
  // alignHeaderSwitch with made-up boxes: the switch (group right edge + gap) lands on the plan list's right edge
  const src = pageBlock(topMenu, 'function alignHeaderSwitch(', '\n}\n') + '\n}\nreturn alignHeaderSwitch;';
  const run = (hdlLeft, sideRight, sideW, winW, review = false) => {
    const hdl = { style: { minWidth: review ? '382px' : '' }, parentElement: {}, getBoundingClientRect: () => ({ left: hdlLeft }) };
    const side = { offsetWidth: sideW, getBoundingClientRect: () => ({ right: sideRight }) };
    const document = { body: { classList: { contains: (c) => c === 'review' && review } }, querySelector: (q) => (q === 'aside' ? side : hdl) };
    new Function('document', 'getComputedStyle', 'window', src)(document, () => ({ columnGap: '10px' }), { innerWidth: winW })();
    return hdl.style.minWidth;
  };
  assert.equal(run(14, 406, 400, 1400), '382px', 'browser: 14px header padding');
  assert.equal(run(80, 406, 400, 1400), '316px', 'Shipyard: 80px room for the window buttons');
  assert.equal(run(14, 406, 0, 1400), '', 'plan list hidden (Board): the group fits its content');
  assert.equal(run(14, 406, 400, 500), '', 'narrow window: the header wraps');
  assert.equal(run(500, 406, 400, 1400), '', 'no room: the group fits its content');
  assert.match(css, /#dashCodeBtn \{ background:transparent; border-color:transparent; \}/, 'Code has no fill');
  assert.equal(run(14, 406, 0, 1400, true), '382px', 'Files changed with no edge measured yet: the width stays');
  // one page: Plan measures the edge, then Files changed hides the plan list and the header padding changes
  const box = { left: 80, review: false, sideW: 400, winW: 1400 };
  const hdl = { style: { minWidth: '' }, parentElement: {}, getBoundingClientRect: () => ({ left: box.left }) };
  const side = { get offsetWidth() { return box.sideW; }, getBoundingClientRect: () => ({ right: box.sideW ? 406 : 0 }) };
  const doc = { body: { classList: { contains: (c) => c === 'review' && box.review } }, querySelector: (q) => (q === 'aside' ? side : hdl) };
  const win = { get innerWidth() { return box.winW; } };
  const align = new Function('document', 'getComputedStyle', 'window', src)(doc, () => ({ columnGap: '10px' }), win);
  align();
  assert.equal(hdl.style.minWidth, '316px', 'Shipyard Plan: 80px room for the window buttons');
  Object.assign(box, { review: true, sideW: 0 });
  align();
  assert.equal(hdl.style.minWidth, '316px', 'Files changed hides the plan list: the switch keeps its x');
  box.left = 14;
  align();
  assert.equal(hdl.style.minWidth, '382px', 'Files changed, full screen (14px padding): the switch still ends at the old plan list edge');
  box.winW = 500;
  align();
  assert.equal(hdl.style.minWidth, '', 'Files changed, narrow window: the header wraps');
  Object.assign(box, { review: false, sideW: 400, winW: 1400, left: 80 });
  align();
  assert.equal(hdl.style.minWidth, '316px', 'back to Plan: measured again');
  // Files changed keeps the main header (switch, usage) and its bar has no second switch
  assert.ok(!/body\.review > header/.test(css), 'the header stays in Files changed');
  assert.ok(!/class="rsw"/.test(js), 'the Files bar has no switch of its own');
  assert.match(readFileSync(new URL('../page/js/ship/plan-detail.js', import.meta.url), 'utf8').replaceAll('ctx.', ''), /drawHdTabs\(p, tab\);/, 'the header switch shows the open tab');
  assert.match(readFileSync(path.join(dir, 'js/pr/tabs.js'), 'utf8').replaceAll('ctx.', ''), /prTabs\(p, tab === 'files' \? 'files' : 'plan', 'hd'\)/);
  // the branch status line sits right above the chat box, under the waits
  const bind = pageBlock(readFileSync(path.join(dir, 'js/chat/panel.js'), 'utf8'), 'function chatBind(', '\n}\n');
  assert.ok(bind.indexOf('id="cwaits"') < bind.indexOf('id="csyncl"') && bind.indexOf('id="csyncl"') < bind.indexOf('class="cbox"'), 'sync line above the box');
});

test('the header has the project picker between Code and the switch, the title is Shipyard, Code is an icon', async () => {
  const page = await pageText();
  assert.match(page, /<title>Shipyard<\/title>/);
  const hdl = pageBlock(page, '<div class="hdl">', '<div id="hdtabs">');
  assert.ok(hdl.indexOf('id="dashCodeBtn"') >= 0 && hdl.indexOf('id="dashCodeBtn"') < hdl.indexOf('id="scopeBtn"'), 'the picker comes after Code, inside .hdl');
  assert.match(hdl, /<button id="dashCodeBtn" class="hdbtn" title="[^"]+" aria-label="Open this dashboard's code in VS Code"><svg [^]*?<\/svg><\/button>/, 'Code is an icon only');
  assert.match(page, /<div id="scopemenu" class="hdmenu scopemenu" popover/);
  assert.match(page, /<h1 id="onbtitle"[^>]*>Shipyard<\/h1>/);
  assert.doesNotMatch(page, /id="bfProj"/, 'the Board has no Project dropdown');
  assert.match(readFileSync(new URL('../page/js/shell/favicon-ring.js', import.meta.url), 'utf8'), /baseTitle = 'Shipyard'/);
});

