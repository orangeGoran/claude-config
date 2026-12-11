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

const deadPid = async () => {
  const c = spawn(process.execPath, ['-e', '']);
  await new Promise((r) => c.once('exit', r));
  return c.pid;
};
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('GET /api/app gives the boot id, the hash of the shell source and no build; the page carries the boot id', async () => {
  const { shellHash } = await import('../../plans-mac/build.mjs');
  const a = await appState();
  assert.equal(typeof a.boot, 'string');
  assert.ok(a.boot.length > 0);
  assert.equal(a.shellHash, shellHash(PLANS_MAC));
  assert.match(a.shellHash, /^[0-9a-f]{64}$/);
  assert.equal(a.build, null);
  const page = await pageText();
  assert.ok(page.includes('const PAGE_BOOT = ' + JSON.stringify(a.boot) + ';'), 'the page has the boot of its server');
  // the test server has DASH_NO_NOTIFY=1 and the watcher off: the page keeps its own notifications
  assert.ok(page.includes('const SERVER_RINGS = {"asks":false,"runs":false};'));
  // the slug of lead chat slot 1 comes from conductor.mjs (plan 3f D6)
  assert.ok(page.includes('const LEAD_SLUG = ' + JSON.stringify(LEAD_SLUG) + ';'), 'the page has the server LEAD_SLUG');
  assert.ok(page.includes('const EVENTS_HEAD = ' + JSON.stringify(EVENTS_HEAD) + ';'), 'the page has the server EVENTS_HEAD');
  await stop(server);
  server = await start();
  const b = await appState();
  assert.notEqual(b.boot, a.boot, 'a restart gives a new boot id');
  assert.ok((await pageText()).includes('const PAGE_BOOT = ' + JSON.stringify(b.boot) + ';'));
  // only GET and POST /api/app/build exist
  assert.equal((await get('/api/app/build')).status, 404);
});

test('POST /api/app/build runs one build: a second POST is refused, the lock holds the build PID, and the state goes running → done', async () => {
  clearBuildFiles();
  buildMode('slow');
  const calls = buildCalls();
  assert.deepEqual(await buildPost(), { ok: true });
  assert.deepEqual(await buildPost(), { ok: false, output: 'A build is already running.' });
  const pid = await waitFor(() => { try { const t = readFileSync(appBuildFile('lock'), 'utf8'); return /^\d+$/.test(t) && +t; } catch { return false; } }, 'the PID in the lock');
  assert.doesNotThrow(() => process.kill(pid, 0), 'the lock PID lives');
  assert.match(execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }), /^app-build/);
  const running = (await appState()).build;
  assert.equal(running.state, 'running');
  assert.equal(running.endedAt, null);
  const b = await buildEnd();
  assert.equal(b.state, 'done');
  assert.match(b.output, /building…/);
  assert.match(b.output, /done/);
  const { shellHash } = await import('../../plans-mac/build.mjs');
  assert.equal(b.hash, shellHash(PLANS_MAC));
  assert.ok(b.startedAt && b.endedAt);
  assert.equal(readFileSync(appBuildFile('exit'), 'utf8'), '0');
  assert.ok(!existsSync(appBuildFile('lock')), 'the build removed its lock');
  assert.equal(buildCalls(), calls + 1);
});

test('POST /api/app/build on two servers at the same time starts one build', async () => {
  buildMode('slow');
  const [p2, q2] = [await freePort(), await freePort()];
  const second = await start(p2, q2);
  try {
    const calls = buildCalls();
    const r = await Promise.all([buildPost(port), buildPost(p2)]);
    assert.equal(r.filter((x) => x.ok).length, 1, JSON.stringify(r));
    assert.deepEqual(r.find((x) => !x.ok), { ok: false, output: 'A build is already running.' });
    await buildEnd();
    assert.equal(buildCalls(), calls + 1);

    // a stale lock (its PID is gone) and two POSTs at the same time: one moves it away and builds, the other is refused
    writeFileSync(appBuildFile('lock'), String(await deadPid()));
    const r2 = await Promise.all([buildPost(port), buildPost(p2)]);
    assert.equal(r2.filter((x) => x.ok).length, 1, JSON.stringify(r2));
    assert.equal((await buildEnd()).state, 'done');
    assert.equal(buildCalls(), calls + 2);
  } finally {
    await stop(second);
  }
});

test('build state files: bad JSON reads as none, and stale locks (old and empty, a PID of another program, a gone PID) do not block', async () => {
  buildMode('ok');
  clearBuildFiles();
  writeFileSync(appBuildFile('json'), 'not json');
  const a = await get('/api/app');
  assert.equal(a.status, 200);
  assert.equal((await a.json()).build, null);
  assert.deepEqual(await buildPost(), { ok: true });
  assert.equal((await buildEnd()).state, 'done');

  // an empty lock older than 60 s: the shell never started
  writeFileSync(appBuildFile('lock'), '');
  const old = new Date(Date.now() - 120000);
  utimesSync(appBuildFile('lock'), old, old);
  assert.deepEqual(await buildPost(), { ok: true });
  assert.equal((await buildEnd()).state, 'done');

  // a young empty lock: the shell may still start, so it holds
  writeFileSync(appBuildFile('lock'), '');
  assert.deepEqual(await buildPost(), { ok: false, output: 'A build is already running.' });
  rmSync(appBuildFile('lock'));

  // a live PID of a program that is not a build (this test process)
  writeFileSync(appBuildFile('lock'), String(process.pid));
  assert.notEqual((await appState()).build.state, 'running');
  assert.deepEqual(await buildPost(), { ok: true });
  assert.equal((await buildEnd()).state, 'done');

  // the build PID is gone and it wrote no exit file
  writeFileSync(appBuildFile('json'), JSON.stringify({ startedAt: new Date().toISOString(), hash: 'abc' }));
  rmSync(appBuildFile('exit'), { force: true });
  writeFileSync(appBuildFile('lock'), String(await deadPid()));
  const b = (await appState()).build;
  assert.equal(b.state, 'failed');
  assert.match(b.output, /The build stopped\.$/);
  assert.equal(b.hash, 'abc');
  assert.deepEqual(await buildPost(), { ok: true });
  assert.equal((await buildEnd()).state, 'done');
});

test('a failed build shows its error, and a long output keeps its last 4000 characters', async () => {
  buildMode('fail');
  assert.deepEqual(await buildPost(), { ok: true });
  const f = await buildEnd();
  assert.equal(f.state, 'failed');
  assert.match(f.output, /error: swiftc failed/);
  assert.equal(readFileSync(appBuildFile('exit'), 'utf8'), '1');
  buildMode('long');
  assert.deepEqual(await buildPost(), { ok: true }, 'a failed build does not block the next one');
  const l = await buildEnd();
  assert.equal(l.state, 'failed');
  assert.match(l.output, /error: the last line\n?$/);
  assert.ok(l.output.length <= 4000, 'at most 4000 characters, got ' + l.output.length);
  assert.doesNotMatch(l.output, /line 0 \./, 'the start of the output is cut');
});

test('GET /api/app hides a secret that the build printed (redact() on each line)', async () => {
  buildMode('secret');
  assert.deepEqual(await buildPost(), { ok: true });
  const b = await buildEnd();
  assert.equal(b.state, 'done');
  assert.match(b.output, /signing with token=\[redacted\]/);
  assert.doesNotMatch(b.output, /sk-test-0000/);
});

test('a server restart during a build: the new server refuses a second build and then reads the end state', async () => {
  buildMode('slow');
  const calls = buildCalls();
  assert.deepEqual(await buildPost(), { ok: true });
  await stop(server);
  server = await start();
  assert.deepEqual(await buildPost(), { ok: false, output: 'A build is already running.' });
  const b = await buildEnd();
  assert.equal(b.state, 'done');
  assert.match(b.output, /building…\ndone/);
  assert.equal(buildCalls(), calls + 1);
});

test('the build endpoints refuse other websites, and the server refuses a build off macOS', async () => {
  const self = `127.0.0.1:${port}`;
  const calls = buildCalls();
  assert.equal(await raw('POST', '/api/app/build', { Host: self, Origin: 'https://evil.example.test' }), 403);
  assert.equal(await raw('POST', '/api/app/build', { Host: self, 'Sec-Fetch-Site': 'cross-site' }), 403);
  assert.equal(await raw('GET', '/api/app', { Host: self, Origin: 'https://evil.example.test' }), 403);
  assert.equal(await raw('GET', '/api/app', { Host: self, 'Sec-Fetch-Site': 'cross-site' }), 403);
  await sleep(300);
  assert.equal(buildCalls(), calls, 'no build started');
  // the test servers always have DASH_BUILD_APP, so the off-macOS refusal is read from the source
  const src = readFileSync(new URL('../routes/shipyard.mjs', import.meta.url), 'utf8');
  assert.match(src, /const appBuildStart = \(\) => \{\s*if \(process\.platform !== 'darwin' && !process\.env\.DASH_BUILD_APP\) return \{ ok: false, output: 'Shipyard builds only on macOS\.' \};/);
});

test('moveStaleBuildLock: moves the stale lock away, and puts back a lock that another server made in between', () => {
  const src = readFileSync(new URL('../routes/shipyard.mjs', import.meta.url), 'utf8');
  const m = src.match(/^  const moveStaleBuildLock = \(old\) => \{[\s\S]*?\n  \};$/m);
  assert.ok(m, 'shipyard.mjs has moveStaleBuildLock');
  const dir = mkdtempSync(path.join(tmp, 'lock-'));
  const APP_BUILD = { lock: path.join(dir, 'app-build.lock') };
  const fs = { renameSync, readFileSync, statSync, linkSync, unlinkSync };
  const move = new Function('APP_BUILD', 'renameSync', 'readFileSync', 'statSync', 'linkSync', 'unlinkSync', m[0] + '\nreturn moveStaleBuildLock;')(
    APP_BUILD, fs.renameSync, fs.readFileSync, fs.statSync, fs.linkSync, fs.unlinkSync);
  const judge = () => ({ text: readFileSync(APP_BUILD.lock, 'utf8').trim(), mtimeMs: statSync(APP_BUILD.lock).mtimeMs });
  // the lock is the one judged stale: it goes, and no moved copy stays
  writeFileSync(APP_BUILD.lock, '99999');
  assert.equal(move(judge()), true);
  assert.ok(!existsSync(APP_BUILD.lock));
  assert.deepEqual(readdirSync(dir), []);
  // another server replaced it after the check (new text): it comes back, and the caller refuses
  writeFileSync(APP_BUILD.lock, '99999');
  const old = judge();
  writeFileSync(APP_BUILD.lock, '');
  assert.equal(move(old), false);
  assert.equal(readFileSync(APP_BUILD.lock, 'utf8'), '', 'the new lock is back in place');
  assert.deepEqual(readdirSync(dir), ['app-build.lock']);
  // no lock any more (another server moved it first): refuse
  rmSync(APP_BUILD.lock);
  assert.equal(move(old), false);
  rmSync(dir, { recursive: true, force: true });
});

test('GET /api/app reads only the end of a big build log', async () => {
  clearBuildFiles();
  mkdirSync(path.dirname(appBuildFile('json')), { recursive: true });
  writeFileSync(appBuildFile('json'), JSON.stringify({ startedAt: new Date().toISOString(), hash: 'abc' }));
  // 200 KB of old lines, then the last line; the exit file says the build failed
  writeFileSync(appBuildFile('log'), ('old line ' + 'x'.repeat(90) + '\n').repeat(2000) + 'error: the very last line\n');
  writeFileSync(appBuildFile('exit'), '1');
  const b = (await appState()).build;
  assert.equal(b.state, 'failed');
  assert.match(b.output, /error: the very last line\n?$/);
  assert.ok(b.output.length <= 4000);
  // the 4000-character cut can start in a line; every line after the first is a whole line of the log
  for (const l of b.output.split('\n').slice(1).filter(Boolean)) assert.match(l, /^(old line x{90}|error: the very last line)$/);
  clearBuildFiles();
});

