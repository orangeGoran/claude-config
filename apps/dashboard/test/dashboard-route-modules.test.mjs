import { FEATURES } from '../features/index.mjs';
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
import { PAGE_NEEDS } from '../routes/page.mjs';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from './dashboard-helpers.mjs';
import { planStamp, LEAD_SLUG, EVENTS_HEAD, batchText, SCOUT_NEEDS, FLEET_NEEDS, SPRINTS_NEEDS, taskLines, GITHUB_NEEDS, LAUNCH_NEEDS, FAST_LANE_NEEDS, insM, textM, mdM, slotWaiting } from './dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

test('Scout and Fleet route modules supply their rows to ROUTES', () => {
  const server = readFileSync(SCRIPT, 'utf8');
  assert.doesNotMatch(server, /const scoutStatus\b/);
  assert.doesNotMatch(server, /const fleetTick\b/);
  assert.doesNotMatch(server, /path: '\/api\/scout/);
  assert.doesNotMatch(server, /path: '\/api\/fleet'/);
  assert.ok(FEATURES.some((entry) => entry.name === 'scout' && entry.needs === SCOUT_NEEDS && entry.routes?.name === 'scoutRoutes'));
  assert.ok(server.includes('...FEATURES.flatMap((entry) => features[entry.name]?.routes || [])'));
  assert.ok(FEATURES.some((entry) => entry.name === 'fleet' && entry.needs === FLEET_NEEDS && entry.routes?.name === 'fleetRoutes'));
});

test('the sprints code lives in features/sprints/routes.mjs: server.mjs spreads its rows and calls it through the module object', () => {
  const server = readFileSync(SCRIPT, 'utf8');
  assert.doesNotMatch(server, /const loadSprints\b/);
  assert.doesNotMatch(server, /const sprintTick\b/);
  assert.doesNotMatch(server, /path: '\/api\/sprint/);
  // a call left at one of the six outside call sites would fail only at request or watcher time
  assert.doesNotMatch(server, /\b(loadSprints|activeSprints|sprintTick|sprintsState)\(/);
  const watcher = readFileSync(new URL('../features/watcher/watcher.mjs', import.meta.url), 'utf8');
  for (const s of ['...FEATURES.flatMap(', 'features.sprints.state(', 'features.sprints.load(']) assert.ok(server.includes(s), s);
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
  // the check reads CTX through checkCtx, which skips only the chat keys that the chat feature fills after it is built
  assert.match(server, /const checkCtx = new Proxy\(CTX, \{ get\(target, key\) \{ return deferredChatKeys\.has\(key\) && key in target \? true : target\[key\]; \} \}\);/);
  // after the features are built, a deferred chat key without a value stops the server
  assert.ok(server.indexOf('const chatErrs = [...deferredChatKeys].filter((key) => CTX[key] === undefined)') > server.indexOf('const features = featureRoutes(FEATURES, CTX);'), 'the deferred chat keys are checked after the build');
  assert.ok(server.includes("if (chatErrs.length) { console.error('Bad server context:\\n' + chatErrs.join('\\n')); process.exit(1); }"));
  assert.ok(server.includes('featureNeeds(FEATURES, checkCtx)'), 'the check reads feature needs');
  assert.ok(FEATURES.some((entry) => entry.name === 'sprints' && entry.needs === SPRINTS_NEEDS && entry.routes?.name === 'sprintsRoutes'), 'the check reads SPRINTS_NEEDS');
  assert.ok(server.includes("contextProblems(checkCtx, GITHUB_NEEDS, 'github')"), 'the check reads GITHUB_NEEDS');
  assert.ok(server.includes("contextProblems(checkCtx, LAUNCH_NEEDS, 'launch')"), 'the check reads LAUNCH_NEEDS');
  assert.ok(server.includes("contextProblems(checkCtx, PAGE_NEEDS, 'page')"), 'the check reads PAGE_NEEDS');
  assert.ok(FEATURES.some((entry) => entry.name === 'fast-lane' && entry.needs === FAST_LANE_NEEDS && entry.routes?.name === 'fastLaneRoutes'), 'the feature check reads FAST_LANE_NEEDS');
  assert.ok(server.indexOf('if (ctxErrs.length)') < server.indexOf('const features = featureRoutes(FEATURES, CTX);'));
  assert.ok(server.includes('...FEATURES.flatMap((entry) => features[entry.name]?.routes || [])'), 'the fast-lane row is in ROUTES');
  assert.ok(server.includes("if (ctxErrs.length) { console.error('Bad server context:\\n' + ctxErrs.join('\\n')); process.exit(1); }"),
    'a missing key prints "Bad server context" and exits with code 1');
  assert.ok(server.indexOf('if (ctxErrs.length)') < server.indexOf('const features = featureRoutes(FEATURES, CTX);'));
  assert.ok(server.indexOf('if (ctxErrs.length)') < server.indexOf('const launch = launchRoutes(CTX);'));
});

