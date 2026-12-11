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

test('docs-media copies a dashboard that starts and serves the page, without the test folders', async () => {
  // a dynamic import after CHROME is set: without the IS_MAIN guard the import exits the test run
  const chromeBefore = process.env.CHROME;
  process.env.CHROME = '/nonexistent';
  const { copyDashboard } = await import('../../../scripts/docs-media.mjs');
  if (chromeBefore === undefined) delete process.env.CHROME; else process.env.CHROME = chromeBefore;

  const box = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-dash-copy-')));
  // a node_modules/ folder in the source (git ignores it) must not reach the copy
  const nodeModules = path.join(path.dirname(SCRIPT), '..', '..', 'scripts', 'node_modules');
  const madeNodeModules = !existsSync(nodeModules);
  if (madeNodeModules) { mkdirSync(nodeModules); writeFileSync(path.join(nodeModules, 'marker.txt'), 'test'); }
  let child;
  try {
    const dash = path.join(box, 'Workspace', 'claude-config');
    const script = copyDashboard(dash);
    assert.equal(existsSync(path.join(dash, 'scripts', 'node_modules')), false, 'scripts/node_modules is not copied');
    assert.equal(script, path.join(dash, 'apps', 'dashboard', 'server.mjs'));
    for (const f of ['apps/dashboard/server.mjs', 'apps/dashboard/page/js/main.js', 'apps/dashboard/chat-relay.mjs',
      'scripts/artifact-copies.mjs', 'scripts/page-versions.mjs', 'skills/bootstrap-project/scripts/render.mjs',
      '.claude/scripts/run-usage.mjs'])
      assert.ok(existsSync(path.join(dash, f)), `${f} is copied`);
    for (const app of readdirSync(path.join(dash, 'apps')))
      assert.equal(existsSync(path.join(dash, 'apps', app, 'test')), false, `apps/${app}/test is not copied`);

    const copyHome = path.join(box, 'home');
    mkdirSync(path.join(copyHome, '.claude'), { recursive: true });
    const copyPort = await freePort(), copyQaPort = await freePort();
    child = spawn(process.execPath, [script], {
      env: { ...process.env, HOME: copyHome, DASH_PORT: String(copyPort), QA_REPORTS_PORT: String(copyQaPort),
             DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', CLAUDE_TMP: path.join(box, 'claude-tmp'), QA_HOME: '',
             DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    child.stderr.on('data', (c) => (err += c));
    let res;
    for (const deadline = Date.now() + 15000; Date.now() < deadline && child.exitCode == null; await sleep(100)) {
      try { res = await fetch(`http://127.0.0.1:${copyPort}/`); break; } catch {}
    }
    assert.ok(res, 'the copied server answers: ' + err);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /id="stabs"/, 'the copy serves the page of this checkout');
  } finally {
    await stop(child);
    rmSync(box, { recursive: true, force: true });
    if (madeNodeModules) rmSync(nodeModules, { recursive: true, force: true });
  }
});

