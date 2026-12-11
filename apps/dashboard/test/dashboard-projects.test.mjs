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

test('archives a plan and puts it back', async () => {
  assert.equal((await post('/api/clear-run', { project: 'demo', slug: 'demo-plan' })).ok, true);
  assert.equal((await post('/api/archive', { project: 'demo', slug: 'demo-plan' })).ok, true);
  assert.equal(existsSync(path.join(plansDir, 'done', 'demo-plan.md')), true);
  assert.equal((await onlyPlan()).archived, true);

  assert.equal((await post('/api/unarchive', { project: 'demo', slug: 'demo-plan' })).ok, true);
  assert.equal(existsSync(path.join(plansDir, 'demo-plan.md')), true);
  assert.equal((await onlyPlan()).archived, undefined);
});

test('scan suggests unregistered repos with a readiness level and a fix for each gap', async () => {
  const ws = path.join(tmp, 'ws');
  const ready = path.join(ws, 'acme', 'ready-repo');           // grouped → client "Acme"
  for (const d of ['.git', '.plans', '.claude/scripts', '.claude/skills/implement'])
    mkdirSync(path.join(ready, d), { recursive: true });
  writeFileSync(path.join(ready, '.plans', 'first.md'), '# Plan: First\n');
  writeFileSync(path.join(ready, '.claude', 'settings.json'), JSON.stringify({ permissions: { allow: ['Bash(npm test)'] } }));
  writeFileSync(path.join(ready, '.claude', 'scripts', 'run-skill.sh'), '#!/usr/bin/env bash\n');
  writeFileSync(path.join(ready, '.claude', 'skills', 'implement', 'SKILL.md'), '---\nname: implement\n---\n');
  writeFileSync(path.join(ready, 'CLAUDE.md'), '# Rules\n');
  const bare = path.join(ws, 'bare-repo');
  mkdirSync(path.join(bare, '.git'), { recursive: true });
  mkdirSync(path.join(bare, 'node_modules', 'dep', '.git'), { recursive: true }); // never descended into

  const scan = await (await get('/api/scan?dir=' + encodeURIComponent(ws))).json();
  const byName = Object.fromEntries(scan.candidates.map((c) => [c.name, c]));
  assert.deepEqual(Object.keys(byName).sort(), ['bare-repo', 'ready-repo']);
  // ready to launch; the one tip left is that it was set up by hand, not with /bootstrap-project
  assert.equal(byName['ready-repo'].level, 'amber');
  assert.deepEqual(byName['ready-repo'].checks.filter((c) => !c.ok).map((c) => c.id), ['bootstrap']);
  assert.equal(byName['ready-repo'].client, 'Acme');
  const b = byName['bare-repo'];
  assert.equal(b.level, 'red');
  const failing = b.checks.filter((c) => !c.ok).map((c) => c.id).sort();
  assert.deepEqual(failing, ['allow', 'bootstrap', 'claudemd', 'launch', 'plans', 'plansDir', 'skills']);
  assert.ok(b.checks.filter((c) => !c.ok).every((c) => c.fixPrompt || c.fixCmd), 'every gap has a fix');
  assert.match(b.fixAll, /^Get this repository ready/);

  // the already-registered fixture repo is not suggested again
  const again = await (await get('/api/scan?dir=' + encodeURIComponent(tmp))).json();
  assert.ok(!again.candidates.some((c) => c.root === repo));
  assert.equal((await get('/api/scan?dir=' + encodeURIComponent(path.join(tmp, 'nope')))).status, 400);
});

test('adding a project keeps existing entries and registers the wrapper launcher', async () => {
  const ready = path.join(tmp, 'ws', 'acme', 'ready-repo');
  const r = await post('/api/add-project', { root: ready, name: 'ready-repo', client: 'Acme', plansDir: path.join(ready, '.plans') });
  assert.equal(r.ok, true);
  assert.equal((await post('/api/add-project', { root: ready, name: 'other' })).ok, false, 'same root twice');
  assert.equal((await post('/api/add-project', { root: path.join(tmp, 'ws', 'bare-repo'), name: 'demo' })).ok, false, 'name taken');

  const reg = JSON.parse(readFileSync(path.join(home, '.claude', 'pipeline-projects.json'), 'utf8')).projects;
  assert.deepEqual(reg.map((e) => e.name), ['demo', 'ready-repo']);
  assert.deepEqual(reg[1].launchers, [{ label: 'Implement', cmd: 'bash .claude/scripts/run-skill.sh implement {plan}' }]);

  const s = await state();
  assert.equal(s.find((p) => p.name === 'ready-repo').setupLevel, 'amber');  // only the bootstrap tip
  assert.equal(s.find((p) => p.name === 'ready-repo').bootstrap, 'missing');
  assert.equal(s.find((p) => p.name === 'demo').setupLevel, 'red');  // fixture has no .git, no launcher
});

