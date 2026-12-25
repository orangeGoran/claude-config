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

test('a conductor or lead chat ask rings without Allow / Deny and opens its group checklist (source check: the conductor harness has no notifier)', () => {
  const src = readFileSync(new URL('../features/watcher/watcher-notify.mjs', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('const noteAsk = '), src.indexOf('\n};\n', src.indexOf('const noteAsk = ')));
  assert.ok(fn.length > 0, 'watcher-notify.mjs has noteAsk');
  // POST /api/chat/answer takes a conductor answer only with `group` and a lead answer only with `lead`, so the buttons would always fail
  assert.match(fn, /const extra = full && ASK_BUTTONS\.has\(tool\) && !proj\.isGroup && !proj\.isLead && !proj\.isAll \? \['-askProject'/);
  // ?sel=group:<name>/conductor and ?sel=lead:<name>/lead find no plan; ?checklist=<group> opens the checklist (the conductor chat, the lead line with Open);
  // the chat for all groups has no link: its click opens the dashboard
  assert.match(fn, /const query = proj\.isAll \? '' : proj\.isGroup \|\| proj\.isLead \? '\?checklist=' \+ encodeURIComponent\(proj\.group\) : selQuery\(proj, slug\);/);
  assert.match(fn, /notifySend\([^\n]*, query, \{ extra, group: 'plans-ask-' \+ id \}\)/);
  const page = readFileSync(new URL('../page/js/shell/keys.js', import.meta.url), 'utf8') + '\n' + readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('../page/js/shell/router.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  assert.match(page, /const ckq = q\.get\('checklist'\);/, 'the page opens ?checklist=<group>');
  // the start runs the link actions of its own URL; a notification click in Shipyard runs them through openUrl()
  assert.match(page, /\nlinkActions\(location\.search\);\n/);
  assert.match(page, /function openUrl\(href\) \{[\s\S]*?history\.pushState[\s\S]*?linkActions\(u\.search\);\n\s*return true;/);
  assert.match(page, /appStatus, openUrl \};/, 'openUrl is a window.dashboard hook');
});

test('a chat permission ask also goes to the Telegram ask card, next to noteAsk() and not inside it (source check: no real claude asks in a test)', () => {
  const src = readFileSync(new URL('../features/chat/chat-session.mjs', import.meta.url), 'utf8');
  const at = src.indexOf("j.request?.subtype === 'can_use_tool'");
  assert.ok(at > 0, 'chat-session.mjs has the can_use_tool branch');
  const branch = src.slice(at, src.indexOf('\n    } else if', at + 1));
  const ring = branch.indexOf('noteAsk(ch, j.request_id, j.request);');
  const tg = branch.indexOf('try { ctx.telegramNow()?.onAsk(ch, j.request_id, j.request); } catch {}');
  assert.ok(ring > 0, 'the branch rings the macOS ask');
  assert.ok(tg > ring, 'the Telegram ask card goes after noteAsk(), with the request id');
  // noteAsk() returns early when macOS notifications are off: the Telegram call must not live inside it
  const notify = readFileSync(new URL('../features/watcher/watcher-notify.mjs', import.meta.url), 'utf8');
  assert.ok(!notify.includes('onAsk('), 'watcher-notify.mjs does not send the Telegram card');
  assert.match(src, /export const CHAT_SESSION_NEEDS = \[[^\]]*'telegramNow'/);
});

test('the Allow / Deny tap reaches the real chatAnswer: CTX.chatAnswer calls chatAnswer of the chat actions (source check: the Telegram tests use a fake)', () => {
  const server = readFileSync(SCRIPT, 'utf8');
  assert.match(server, /chatAnswer: \(\.\.\.args\) => features\.chat\.actions\.chatAnswer\(\.\.\.args\)/, 'server.mjs CTX.chatAnswer');
  const index = readFileSync(new URL('../features/chat/index.mjs', import.meta.url), 'utf8');
  assert.match(index, /const actions = chatActionsRoutes\(ctx\);/);
  assert.match(index, /return \{[^}]*\bactions\b/, 'the chat feature gives its actions');
  const actions = readFileSync(new URL('../features/chat/chat-actions.mjs', import.meta.url), 'utf8');
  assert.match(actions, /\n  const chatAnswer = \(proj, slug, b\) => \{/, 'chatAnswer(proj, slug, { id, allow }) as the bot calls it');
  assert.match(actions, /\n  return \{[^}]*\bchatAnswer\b/, 'chat-actions.mjs gives chatAnswer');
});

test('notifierArgsFor: only Shipyard and a custom DASH_NOTIFIER get the ask flags, never terminal-notifier', () => {
  const src = readFileSync(new URL('../features/watcher/watcher-notify.mjs', import.meta.url), 'utf8');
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
  assert.equal(on('Upgrade PR stale', null), true, 'the watcher rings a stale upgrade PR of every project');
  for (const t of ['Upgrade PR stale', 'The agent asks for permission', 'Run failed', 'Run needs you', 'Run finished', 'The agent answered'])
    assert.equal(off(t, { hasPipeline: true }), false, t);
  // alertUser stops before the system notification (the card and the chime stay), and checkAlerts passes the plan
  const alert = src.match(/^(?:export )?async function alertUser\([\s\S]*?\n\}$/m)[0];
  assert.ok(alert.indexOf('if (serverRings(title, p)) return true;') > alert.indexOf('chime();'));
  assert.ok(alert.indexOf('if (serverRings(title, p)) return true;') < alert.indexOf('new Notification('));
  assert.match(src, /o === 'failed' \? 'bad' : o === 'needs-you' \? 'warn' : 'ok', p\);/);
  assert.match(src, /alertUser\('Run blocked', alertBody\(p\), p\.key, null, 'bad', p\)/);
  assert.match(src, /alertUser\('The agent asks for permission', alertBody\(p\), p\.key, 'chat', 'warn', p\);/);
  // a blocked run rings in the server as a failed run does (.plans/20261209-030144-blocked-run-state.md)
  assert.equal(on('Run blocked', { hasPipeline: true }), true);
  assert.equal(on('Run blocked', { hasPipeline: false }), false);
  assert.equal(off('Run blocked', { hasPipeline: true }), false);
});

// Builds checkAlerts() of page/js/alerts/alerts.js with its blocked-run helpers, a recording alertUser and the
// localStorage `store` (one Map for each browser; a new harness with the same store is a page reload).
function alertsHarness(store) {
  const src = readFileSync(new URL('../page/js/alerts/alerts.js', import.meta.url), 'utf8').replaceAll('ctx.', '').replaceAll('export ', '');
  const cut = (start) => {
    const at = src.indexOf(start);
    assert.ok(at >= 0, 'alerts.js has ' + start);
    return src.slice(at, src.indexOf('\n}\n', at) + 2);
  };
  const line = (re) => { const m = src.match(re); assert.ok(m, 'alerts.js has ' + re); return m[0]; };
  const code = [line(/^const wasBusy = \{\};.*$/m), line(/^const wasBlocked = \{\};.*$/m), line(/^const stopWait = new Set\(\);.*$/m),
    line(/^const LOST_SEEN = .*$/m), cut('function lostSeen('), cut('function markLost('), line(/^function blockMark\(.*$/m), cut('function blockedAlert('),
    cut('function alertBlocked('), cut('function alertOutcome('), cut('function checkAlerts(')].join('\n');
  const h = { plans: [], alerts: [] };
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  const env = {
    plans: () => h.plans, pcs: () => [], starting: () => false, outOf: (p) => p.outcome, alertBody: (p) => p.key,
    markAnswered: () => {}, onScreen: () => false, checkStaleUpgrades: () => {}, paintAfterMerge: undefined, localStorage,
    alertUser: (title) => { h.alerts.push(title); return Promise.resolve(true); },
  };
  const fn = new Function(...Object.keys(env), code.replace('[...plans, ...pcs]', '[...plans(), ...pcs()]') + '\nreturn checkAlerts;')(...Object.values(env));
  // one pass with the plan list `list`; it waits for the alerts of the pass to settle
  h.pass = async (list) => { h.alerts.length = 0; h.plans = list; fn(); await new Promise((r) => setImmediate(r)); return [...h.alerts]; };
  return h;
}

test('the page: checkAlerts() rings Run blocked once, no alert for an old lost run, one alert per lost PID (.plans/20261209-030144-blocked-run-state.md)', async () => {
  const stopped = (blocked, extra = {}) => ({ key: 'acme-web/plan-a', hasPipeline: true, live: false, outcome: 'failed', run: blocked ? { blocked } : {}, ...extra });
  const live = { key: 'acme-web/plan-a', hasPipeline: true, live: true, outcome: 'running', run: {} };
  const perm = { kind: 'permission', reason: 'BLOCKED: permission denied', next: 'Add an allow rule' };
  const lost = (pid, old) => ({ kind: 'lost', reason: 'the run process (pid ' + pid + ') is gone', next: 'Resume the run.', pid, ...(old ? { old: true } : {}) });
  // (1) the first pass with a plan that is already blocked: no alert
  let h = alertsHarness(new Map());
  assert.deepEqual(await h.pass([stopped(perm)]), []);
  // (2) a live run that stops blocked: one Run blocked
  h = alertsHarness(new Map());
  await h.pass([live]);
  assert.deepEqual(await h.pass([stopped(perm)]), ['Run blocked']);
  // (3) a stopped plan that becomes blocked: one alert, then nothing while nothing changes
  h = alertsHarness(new Map());
  assert.deepEqual(await h.pass([stopped(null)]), []);
  assert.deepEqual(await h.pass([stopped(perm)]), ['Run blocked']);
  assert.deepEqual(await h.pass([stopped(perm)]), []);
  // (4) a stopped plan that becomes an old lost run: no alert
  h = alertsHarness(new Map());
  await h.pass([stopped(null)]);
  assert.deepEqual(await h.pass([stopped(lost(11, true))]), []);
  // (5) a live run that stops as an old lost run: neither Run blocked nor Run failed
  h = alertsHarness(new Map());
  await h.pass([live]);
  assert.deepEqual(await h.pass([stopped(lost(11, true))]), []);
  // (6) a live run stops while the report still says running (inside the 60 s grace): no alert; then lost: one alert
  const store = new Map();
  h = alertsHarness(store);
  await h.pass([live]);
  assert.deepEqual(await h.pass([stopped(null, { outcome: 'running' })]), [], 'no Run finished while the report says running');
  assert.deepEqual(await h.pass([stopped(lost(22))]), ['Run blocked']);
  // (7) the same lost PID again: no alert, also after a page reload; a new PID rings
  assert.deepEqual(await h.pass([stopped(null)]), []);
  assert.deepEqual(await h.pass([stopped(lost(22))]), []);
  h = alertsHarness(store);
  assert.deepEqual(await h.pass([stopped(null)]), []);
  assert.deepEqual(await h.pass([stopped(lost(22))]), [], 'a reload keeps the lost PIDs that rang');
  assert.deepEqual(await h.pass([stopped(null)]), []);
  assert.deepEqual(await h.pass([stopped(lost(33))]), ['Run blocked']);
  // (8) a live run stops while the report still says running, then the report gives its outcome: that outcome rings once
  h = alertsHarness(new Map());
  await h.pass([live]);
  assert.deepEqual(await h.pass([stopped(null, { outcome: 'running' })]), []);
  assert.deepEqual(await h.pass([stopped(null, { outcome: 'needs-you' })]), ['Run needs you']);
  assert.deepEqual(await h.pass([stopped(null, { outcome: 'needs-you' })]), [], 'once');
  // (9) a run that goes live again before its report gives an outcome, and stops again: one alert, at the outcome
  h = alertsHarness(new Map());
  await h.pass([live]);
  await h.pass([stopped(null, { outcome: 'running' })]);
  await h.pass([live]);
  assert.deepEqual(await h.pass([{ ...live, live: false }]), [], 'the new stop says running again');
  assert.deepEqual(await h.pass([stopped(null)]), ['Run failed']);
  // (10) a lost PID followed by a new lost PID with no pass between (a resumed launcher died before the poll): one alert
  // for the new PID; a permission block that changes its text rings nothing more
  h = alertsHarness(new Map());
  await h.pass([stopped(null)]);
  assert.deepEqual(await h.pass([stopped(lost(44))]), ['Run blocked']);
  assert.deepEqual(await h.pass([stopped(lost(55))]), ['Run blocked'], 'a new lost PID rings');
  assert.deepEqual(await h.pass([stopped(lost(55))]), []);
  h = alertsHarness(new Map());
  await h.pass([stopped(null)]);
  assert.deepEqual(await h.pass([stopped(perm)]), ['Run blocked']);
  assert.deepEqual(await h.pass([stopped({ ...perm, reason: 'BLOCKED: permission denied for git' })]), []);
});

