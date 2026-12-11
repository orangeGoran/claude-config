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

test('a scout proposal: Confirm starts /skill-1-plan in a new chat in the repo root, Dismiss archives it', async () => {
  const until = async (fn, what) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };
  const log = path.join(ghDir, 'claude-calls.log');
  const calls = () => existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
  const before = calls().length;
  for (const s of ['20261120-070000-scout-ci-red-fix-ci', '20261120-070001-scout-flaky-e2e']) {
    writeFileSync(path.join(plansDir, s + '.md'), '# Scout: ' + s + '\n\n## Summary\n\nCI is red.\n');
    assert.deepEqual(await post('/api/meta', { project: 'demo', slug: s, status: 'proposed', tags: ['scout'] }), { ok: true });
  }
  const plan = async (s) => (await state())[0].plans.find((p) => p.slug === s);
  try {
    // only a proposal can be confirmed
    assert.equal((await post('/api/scout/confirm', { project: 'demo', slug: 'demo-plan' })).ok, false);

    const a = '20261120-070000-scout-ci-red-fix-ci';
    assert.deepEqual(await post('/api/scout/confirm', { project: 'demo', slug: a }), { ok: true });
    const start = await until(() => calls().slice(before).find((l) => l.startsWith('-p ') && l.includes('--input-format')), 'the chat to start');
    assert.doesNotMatch(start, /--resume/, 'a new session, not one of the repo root');
    const chat = await until(async () => { const c = await (await get('/api/chat?project=demo&slug=' + a)).json(); return c.current && c; }, 'the session id');
    assert.equal(chat.current.id, 'ses-probe');
    const p = await plan(a);
    assert.equal(p.status, null, 'the proposal leaves the Proposed column');
    assert.equal(p.asked, true, 'the plan has a chat now');
    const sent = JSON.parse(readFileSync(path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask', a + '.json'), 'utf8'));
    assert.equal(sent.root, true);
    assert.deepEqual(sent.own, ['ses-probe']);
    await post('/api/chat/stop', { project: 'demo', slug: a });

    const b = '20261120-070001-scout-flaky-e2e';
    assert.deepEqual(await post('/api/scout/dismiss', { project: 'demo', slug: b }), { ok: true });
    assert.equal(existsSync(path.join(plansDir, 'done', b + '.md')), true);
    assert.equal((await plan(b)).status, 'dismissed');
    assert.equal((await post('/api/scout/dismiss', { project: 'demo', slug: b })).ok, false, 'twice is refused');
  } finally {
    for (const f of [path.join(plansDir, '20261120-070000-scout-ci-red-fix-ci.md'), path.join(plansDir, 'done', '20261120-070001-scout-flaky-e2e.md')])
      rmSync(f, { force: true });
  }
});

// --- project chats (the ⌘N sheet): a chat in the repo root with no plan file ---
test('the Scout drawer lists the missing setup steps, runs the scout and shows its last run and log', async () => {
  const scoutState = async () => (await get('/api/scout')).json();
  let s = await scoutState();
  assert.equal(s.config, false);
  assert.equal(s.installed, false);
  assert.equal((await post('/api/scout/run', {})).ok, false, 'no config, no run');

  writeFileSync(path.join(home, '.claude', 'scout.json'), JSON.stringify({ projects: {
    demo: { base: 'main', checks: ['stuck-prs'], aws: { profile: 'demo-scout', region: 'eu-west-1', logGroups: ['/x'] } },
    ghost: { checks: ['stuck-prs'] } } }));
  s = await scoutState();
  assert.equal(s.config, true);
  assert.deepEqual(s.projects.map((p) => [p.name, p.registered, p.aws && p.aws.ok]), [['demo', true, false], ['ghost', false, null]]);
  mkdirSync(path.join(home, '.aws'), { recursive: true });
  writeFileSync(path.join(home, '.aws', 'config'), '[profile demo-scout]\nregion = eu-west-1\n');
  assert.equal((await scoutState()).projects[0].aws.ok, true, 'the profile is found by name, no key is read');

  // a run of the one project on the dashboard: its failed check shows in the log and in the last run
  writeFileSync(path.join(home, '.claude', 'scout.json'), JSON.stringify({ projects: { demo: { base: 'main', checks: ['stuck-prs'] } } }));
  assert.equal((await post('/api/scout/run', {})).ok, true);
  const deadline = Date.now() + 20000;
  do { await sleep(200); s = await scoutState(); } while (Date.now() < deadline && s.running);
  assert.equal(s.running, false);
  assert.match(s.log, /demo: 0 finding\(s\), 0 new proposal\(s\)/);
  assert.ok(s.projects[0].lastRun, 'the last run is shown');
  assert.match(s.projects[0].lastRun.warnings.join(' '), /gh pr list/, 'the fake gh answers no JSON, so the check is reported as failed');
});

test('the Scout drawer names the scout script and its docs in this checkout, and both files exist', async () => {
  const s = await (await get('/api/scout')).json();
  const real = (p) => p.replace(/^~(?=\/|$)/, home);
  assert.match(s.script, /\/apps\/scout\/scout\.mjs$/);
  assert.match(s.docs, /\/docs\/scout\.md$/);
  assert.ok(existsSync(real(s.script)), `${s.script} exists`);
  assert.ok(existsSync(real(s.docs)), `${s.docs} exists`);
});

test('the Scout drawer counts the daily job as installed only while the script of its plist exists', async () => {
  const plist = path.join(home, 'Library', 'LaunchAgents', 'com.plans-dashboard.scout.plist');
  const xml = (script) => '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n\t<key>Label</key>\n\t<string>com.plans-dashboard.scout</string>\n'
    + `\t<key>ProgramArguments</key>\n\t<array>\n\t\t<string>${process.execPath}</string>\n\t\t<string>${script}</string>\n\t</array>\n</dict>\n</plist>\n`;
  mkdirSync(path.dirname(plist), { recursive: true });
  try {
    writeFileSync(plist, xml(path.join(home, 'Workspace', 'claude-config', 'moved-away', 'scout.mjs')));
    assert.equal((await (await get('/api/scout')).json()).installed, false, 'a plist from before the move shows the --install step again');
    writeFileSync(plist, xml(path.join(path.dirname(SCRIPT), '..', 'scout', 'scout.mjs')));
    assert.equal((await (await get('/api/scout')).json()).installed, true);
    // a plist the dashboard cannot read a script from is still an installed job
    writeFileSync(plist, '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>Label</key><string>com.plans-dashboard.scout</string></dict></plist>\n');
    assert.equal((await (await get('/api/scout')).json()).installed, true, 'a plist without ProgramArguments counts as installed');
    rmSync(plist);
    assert.equal((await (await get('/api/scout')).json()).installed, false, 'no plist, no job');
  } finally {
    rmSync(plist, { force: true });
  }
});

test('Unmute lets the scout count a muted check or finding again from now', async () => {
  const f = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'scout.json');
  writeFileSync(f, JSON.stringify({ findings: {}, learn: { mutedChecks: { 'stuck-prs': 'you dismissed its last 5 proposals' },
    mutedKeys: { 'ci-red:CI': { title: 'Fix CI', why: 'proposed 3 times, never confirmed' } }, stats: {} }, checkRuns: { 'stuck-prs': { runs: 9, found: 9, quiet: 0 } } }));
  let s = await (await get('/api/scout')).json();
  assert.ok(s.projects.find((p) => p.name === 'demo').learn.mutedChecks['stuck-prs']);
  assert.deepEqual(await post('/api/scout/unmute', { project: 'demo', check: 'stuck-prs' }), { ok: true });
  assert.deepEqual(await post('/api/scout/unmute', { project: 'demo', key: 'ci-red:CI' }), { ok: true });
  assert.equal((await post('/api/scout/unmute', { project: 'nope', check: 'x' })).ok, false);
  const st = JSON.parse(readFileSync(f, 'utf8'));
  assert.deepEqual(Object.keys(st.unmuted).sort(), ['check:stuck-prs', 'key:ci-red:CI']);
  assert.deepEqual(st.learn.mutedChecks, {});
  assert.deepEqual(st.learn.mutedKeys, {});
  s = await (await get('/api/scout')).json();
  assert.equal(s.projects.find((p) => p.name === 'demo').checkRuns['stuck-prs'].runs, 9);
});

