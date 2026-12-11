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

test('/api/ledger builds only its group, and a state build reads the process list once for all plans', async () => {
  const box = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'plans-dash-group-')));
  let child;
  try {
    const gHome = path.join(box, 'home'), psLog = path.join(box, 'ps.log');
    mkdirSync(path.join(gHome, '.claude'), { recursive: true });
    // two pipeline projects: alpha (group alpha, three active plans) and bravo (group bravo)
    const repo = (name) => {
      const root = path.join(box, name), plans = path.join(root, '.plans');
      mkdirSync(plans, { recursive: true });
      mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
      writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      return { name, client: 'Test', group: name, root, plansDir: plans, launchers: [] };
    };
    const alpha = repo('alpha'), bravo = repo('bravo');
    for (const s of ['a-one', 'a-two', 'a-three']) writeFileSync(path.join(alpha.plansDir, s + '.md'), '# Plan: ' + s + '\n');
    // a folder named like a plan: reading bravo's plans fails, so a build that reads bravo fails
    mkdirSync(path.join(bravo.plansDir, 'broken.md'));
    writeFileSync(path.join(gHome, '.claude', 'pipeline-projects.json'), JSON.stringify({ projects: [alpha, bravo] }));
    // ps writes one log line for each process-list read; ps -p still answers
    mkdirSync(path.join(box, 'bin'));
    writeFileSync(path.join(box, 'bin', 'ps'), '#!/bin/sh\ncase "$1" in -axww) echo read >> "$PS_LOG"; exit 0;; esac\nexec /bin/ps "$@"\n', { mode: 0o755 });
    mkdirSync(path.join(box, 'gh'));
    const gPort = await freePort(), gQaPort = await freePort();
    child = spawn(process.execPath, [SCRIPT], {
      env: { ...process.env, HOME: gHome, DASH_PORT: String(gPort), QA_REPORTS_PORT: String(gQaPort),
             DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', CLAUDE_TMP: path.join(box, 'claude-tmp'), QA_HOME: '',
             DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1', DASH_STATE_CACHE_MS: '0', PS_LOG: psLog,
             PATH: path.join(box, 'bin') + ':' + path.join(ghDir, 'bin') + ':' + process.env.PATH,
             FAKE_GH_DIR: path.join(box, 'gh') },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    child.stderr.on('data', (c) => (err += c));
    const at = (p) => fetch(`http://127.0.0.1:${gPort}${p}`);
    let up = false;
    for (const deadline = Date.now() + 15000; Date.now() < deadline && child.exitCode == null; await sleep(100)) {
      try { if ((await at('/api/usage')).ok) { up = true; break; } } catch {}
    }
    assert.ok(up, 'the server answers: ' + err);
    const reads = () => (existsSync(psLog) ? readFileSync(psLog, 'utf8').split('\n').filter(Boolean).length : 0);

    // the alpha ledger does not read bravo: it answers, while the full state fails on bravo's broken plan
    const before = reads();
    const r = await at('/api/ledger?group=alpha');
    assert.equal(r.status, 200, 'the alpha ledger does not build bravo: ' + err);
    const d = await r.json();
    assert.deepEqual(d.projects.map((p) => p.name), ['alpha']);
    assert.equal(reads() - before, 1, 'the three alpha plans share one process-list read');
    assert.equal((await at('/api/ledger?group=bravo')).status, 500);
    assert.equal((await at('/api/state')).status, 500, 'a full build reads bravo');
  } finally {
    await stop(child);
    rmSync(box, { recursive: true, force: true });
  }
});

