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

test('a conductor or lead chat ask rings without Allow / Deny and opens its group checklist (source check: the conductor harness has no notifier)', () => {
  const src = readFileSync(new URL('../routes/watcher-notify.mjs', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('const noteAsk = '), src.indexOf('\n};\n', src.indexOf('const noteAsk = ')));
  assert.ok(fn.length > 0, 'watcher-notify.mjs has noteAsk');
  // POST /api/chat/answer takes a conductor answer only with `group` and a lead answer only with `lead`, so the buttons would always fail
  assert.match(fn, /const extra = full && ASK_BUTTONS\.has\(tool\) && !proj\.isGroup && !proj\.isLead \? \['-askProject'/);
  // ?sel=group:<name>/conductor and ?sel=lead:<name>/lead find no plan; ?checklist=<group> opens the checklist (the conductor chat, the lead line with Open)
  assert.match(fn, /const query = proj\.isGroup \|\| proj\.isLead \? '\?checklist=' \+ encodeURIComponent\(proj\.group\) : selQuery\(proj, slug\);/);
  assert.match(fn, /notifySend\([^\n]*, query, \{ extra, group: 'plans-ask-' \+ id \}\)/);
  const page = readFileSync(new URL('../page/js/shell/keys.js', import.meta.url), 'utf8') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  assert.match(page, /const ckq = q\.get\('checklist'\);/, 'the page opens ?checklist=<group>');
  // the start runs the link actions of its own URL; a notification click in Shipyard runs them through openUrl()
  assert.match(page, /\nlinkActions\(location\.search\);\n/);
  assert.match(page, /function openUrl\(href\) \{[\s\S]*?history\.pushState[\s\S]*?linkActions\(u\.search\);\n\s*return true;/);
  assert.match(page, /appStatus, openUrl \};/, 'openUrl is a window.dashboard hook');
});

test('notifierArgsFor: only Shipyard and a custom DASH_NOTIFIER get the ask flags, never terminal-notifier', () => {
  const src = readFileSync(new URL('../routes/watcher-notify.mjs', import.meta.url), 'utf8');
  const m = src.match(/^const notifierArgsFor = .*;$/m);
  assert.ok(m, 'watcher-notify.mjs has notifierArgsFor');
  const SHIP = '/home-x/Applications/Shipyard.app/Contents/MacOS/Shipyard';
  const forFile = new Function('SHIPYARD_NOTIFIER', m[0] + '\nreturn notifierArgsFor;')(SHIP);
  const args = ['-title', 't', '-message', 'm'], extra = ['-askProject', 'acme', '-askSlug', 'one', '-askId', 'req-test-1'];
  assert.deepEqual(forFile(SHIP, args, extra, undefined), [...args, ...extra]);
  assert.deepEqual(forFile('/opt/homebrew/bin/terminal-notifier', args, extra, undefined), args);
  assert.deepEqual(forFile('/usr/local/bin/terminal-notifier', args, extra, undefined), args);
  assert.deepEqual(forFile('/x/notifier', args, extra, '/x/notifier'), [...args, ...extra], 'a custom DASH_NOTIFIER');
  assert.deepEqual(forFile('/usr/local/bin/terminal-notifier', args, extra, ''), args, 'no custom notifier: an empty value matches nothing');
  // notifySend gives notifyFirst this selector
  assert.match(src, /notifyFirst\(custom \? \[custom\] : NOTIFIERS, \(f\) => notifierArgsFor\(f, args, extra, custom\)\)/);
});


test('the page: serverRings() skips the page notification only where the server rings', () => {
  const src = readFileSync(new URL('../page/js/alerts/alerts.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^const serverRings = [\s\S]*?;$/m);
  assert.ok(m, 'main.js has serverRings');
  const rings = (r) => new Function('SERVER_RINGS', m[0] + '\nreturn serverRings;')(r);
  const on = rings({ asks: true, runs: true }), off = rings({ asks: false, runs: false });
  assert.equal(on('The agent asks for permission', { hasPipeline: false }), true);
  assert.equal(on('Run failed', { hasPipeline: true }), true);
  assert.equal(on('Run needs you', { hasPipeline: true }), true);
  assert.equal(on('Run failed', { hasPipeline: false }), false, 'the watcher rings run outcomes only for pipeline projects');
  assert.equal(on('Run needs you', { hasPipeline: false }), false);
  assert.equal(on('Run finished', { hasPipeline: true }), false);
  assert.equal(on('The agent answered', { hasPipeline: true }), false);
  for (const t of ['The agent asks for permission', 'Run failed', 'Run needs you', 'Run finished', 'The agent answered'])
    assert.equal(off(t, { hasPipeline: true }), false, t);
  // alertUser stops before the system notification (the card and the chime stay), and checkAlerts passes the plan
  const alert = src.match(/^(?:export )?async function alertUser\([\s\S]*?\n\}$/m)[0];
  assert.ok(alert.indexOf('if (serverRings(title, p)) return;') > alert.indexOf('chime();'));
  assert.ok(alert.indexOf('if (serverRings(title, p)) return;') < alert.indexOf('new Notification('));
  assert.match(src, /o === 'failed' \? 'bad' : o === 'needs-you' \? 'warn' : 'ok', p\);/);
  assert.match(src, /alertUser\('The agent asks for permission', alertBody\(p\), p\.key, 'chat', 'warn', p\);/);
});

