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
import { PAGE_NEEDS } from '../routes/page.mjs';
import * as insM from '../page/js/insights-math.js';
import * as textM from '../page/js/text.js';
import * as mdM from '../page/js/markdown.js';
import { slotWaiting } from '../page/js/slot-wait.js';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from './dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

test('the Scout and Fleet code lives in routes/: server.mjs only spreads their rows into ROUTES', () => {
  const server = readFileSync(SCRIPT, 'utf8');
  assert.doesNotMatch(server, /const scoutStatus\b/);
  assert.doesNotMatch(server, /const fleetTick\b/);
  assert.doesNotMatch(server, /path: '\/api\/scout/);
  assert.doesNotMatch(server, /path: '\/api\/fleet'/);
  assert.ok(server.includes('...scout.routes'));
  assert.ok(server.includes('...fleet.routes'));
});

test('the sprints code lives in routes/sprints.mjs: server.mjs spreads its rows and calls it through the module object', () => {
  const server = readFileSync(SCRIPT, 'utf8');
  assert.doesNotMatch(server, /const loadSprints\b/);
  assert.doesNotMatch(server, /const sprintTick\b/);
  assert.doesNotMatch(server, /path: '\/api\/sprint/);
  // a call left at one of the six outside call sites would fail only at request or watcher time
  assert.doesNotMatch(server, /\b(loadSprints|activeSprints|sprintTick|sprintsState)\(/);
  const watcher = readFileSync(new URL('../routes/watcher.mjs', import.meta.url), 'utf8');
  for (const s of ['...sprints.routes', 'sprints.state(', 'sprints.load(']) assert.ok(server.includes(s), s);
  for (const s of ['sprints.tick(', 'sprints.active(']) assert.ok(watcher.includes(s), s);
});

test('CTX names every key that the route modules need, and a missing key stops the server at startup', () => {
  const server = readFileSync(SCRIPT, 'utf8');
  const m = /const CTX = Object\.freeze\(\{([\s\S]*?)\}\);/.exec(server);
  assert.ok(m, 'server.mjs builds CTX with Object.freeze({ … })');
  // a key with a value (`sprintsLoad: (group) => …`) counts by its name
  const keys = m[1].split(',').map((k) => k.split(':')[0].trim().replace(/^get (\w+)\(\).*$/, '$1')).filter(Boolean);
  assert.deepEqual([...SCOUT_NEEDS, ...FLEET_NEEDS, ...SPRINTS_NEEDS, ...GITHUB_NEEDS, ...LAUNCH_NEEDS, ...FAST_LANE_NEEDS, ...PAGE_NEEDS].filter((k) => !keys.includes(k)), []);
  // the check runs before the modules are built, and it exits
  assert.ok(server.includes("contextProblems(CTX, SCOUT_NEEDS, 'scout')"), 'the check reads SCOUT_NEEDS');
  assert.ok(server.includes("contextProblems(CTX, FLEET_NEEDS, 'fleet')"), 'the check reads FLEET_NEEDS');
  assert.ok(server.includes("contextProblems(CTX, SPRINTS_NEEDS, 'sprints')"), 'the check reads SPRINTS_NEEDS');
  assert.ok(server.includes("contextProblems(CTX, GITHUB_NEEDS, 'github')"), 'the check reads GITHUB_NEEDS');
  assert.ok(server.includes("contextProblems(CTX, LAUNCH_NEEDS, 'launch')"), 'the check reads LAUNCH_NEEDS');
  assert.ok(server.includes("contextProblems(CTX, PAGE_NEEDS, 'page')"), 'the check reads PAGE_NEEDS');
  assert.ok(server.includes("contextProblems(CTX, FAST_LANE_NEEDS, 'fast-lane')"), 'the check reads FAST_LANE_NEEDS');
  assert.ok(server.indexOf('if (ctxErrs.length)') < server.indexOf('const fastLane = fastLaneRoutes(CTX);'));
  assert.ok(server.includes('...fastLane.routes,'), 'the fast-lane row is in ROUTES');
  assert.ok(server.includes("if (ctxErrs.length) { console.error('Bad server context:\\n' + ctxErrs.join('\\n')); process.exit(1); }"),
    'a missing key prints "Bad server context" and exits with code 1');
  assert.ok(server.indexOf('if (ctxErrs.length)') < server.indexOf('const scout = scoutRoutes(CTX);'));
  assert.ok(server.indexOf('if (ctxErrs.length)') < server.indexOf('const launch = launchRoutes(CTX);'));
});

