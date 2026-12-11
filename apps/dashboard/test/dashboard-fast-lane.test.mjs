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

// a pipeline repo whose auto-pipeline.sh only records the arguments it was given;
// `describe` is the JSON its --describe case prints, or null for a script without one
const pipeRepo = async (name, describe, plans) => {
  const root = path.join(tmp, name);
  mkdirSync(path.join(root, '.plans', 'auto-runs'), { recursive: true });
  mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
  for (const slug of plans) writeFileSync(path.join(root, '.plans', slug + '.md'), '# Plan: ' + slug + '\n');
  writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'),
    (describe ? `case "$1" in\n  --describe) echo '${JSON.stringify(describe)}'; exit 0 ;;\nesac\n` : '') +
    'echo "$*" >> "$(dirname "$0")/args.log"\n');
  const reg = JSON.parse(readFileSync(path.join(home, '.claude', 'pipeline-projects.json'), 'utf8')).projects;
  assert.equal((await post('/api/registry', { projects: [...reg, { name, root, launchers: [] }] })).ok, true);
  return root;
};
const report = (root, slug, lines) =>
  writeFileSync(path.join(root, '.plans', 'auto-runs', slug + '.md'), '# Auto-run: ' + slug + '\n\n' + lines.join('\n') + '\n');

// waits until the script has recorded `n` calls
const argsLog = async (root, n) => {
  const f = path.join(root, '.claude', 'scripts', 'args.log');
  const deadline = Date.now() + 10000;
  let lines = [];
  while (Date.now() < deadline) {
    lines = existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n') : [];
    if (lines.length >= n) return lines;
    await sleep(100);
  }
  return lines;
};
const projState = async (name) => (await state()).find((p) => p.name === name);
const PR_MODES = { modes: [
  { id: 'verify', flag: '--stop-at-verify', label: 'stop at verify' },
  { id: 'commit', flag: '--full', label: 'full' },
  { id: 'pr', flag: '--to-pr', label: 'to PR — draft PR with a decision sheet' },
] };


// a pipeline repo whose plans carry lane lines; `fast` adds a `--fast)` case to the recording launcher
const LANE_FULL = '- **Lane**: full (R6 risky path: src/auth/jwt.ts)';
const laneRepo = async (name, fast, plans) => {
  const root = await pipeRepo(name, PR_MODES, Object.keys(plans));
  for (const [slug, line] of Object.entries(plans))
    writeFileSync(path.join(root, '.plans', slug + '.md'), '# Plan: ' + slug + '\n\n' + (line ? line + '\n' : '') + '\n## Steps\n');
  const script = path.join(root, '.claude', 'scripts', 'auto-pipeline.sh');
  writeFileSync(script, `case "$1" in\n  --describe) echo '${JSON.stringify(PR_MODES)}'; exit 0 ;;\n` +
    (fast ? '  --fast) ;;\n' : '') + 'esac\necho "$*" >> "$(dirname "$0")/args.log"\n');
  // the server caches the launcher check by mtimeMs: a new time makes it read the new text
  const t = new Date(Date.now() + 5000);
  utimesSync(script, t, t);
  return root;
};
const postStatus = async (p, data, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) });
  return { status: r.status, body: await r.json().catch(() => null) };
};


test('launch adds --fast for a fast plan only when the launcher has it and the owner did not pick full', async () => {
  const root = await laneRepo('fast-pipe', true, { 'fast-one': '- **Lane**: fast', 'fast-two': '- **Lane**: fast', 'full-one': LANE_FULL });
  assert.deepEqual(await post('/api/launch', { project: 'fast-pipe',
    items: [{ slug: 'fast-one', mode: 'pr' }, { slug: 'full-one', mode: 'pr' }] }), { ok: true });
  assert.deepEqual((await argsLog(root, 2)).sort(), ['--to-pr --fast fast-one.md', '--to-pr full-one.md']);

  assert.deepEqual(await post('/api/fast-lane', { project: 'fast-pipe', slug: 'fast-two', lane: 'full' }), { ok: true, lane: 'full' });
  assert.deepEqual(await post('/api/launch', { project: 'fast-pipe', items: [{ slug: 'fast-two', mode: 'pr' }] }), { ok: true });
  assert.equal((await argsLog(root, 3))[2], '--to-pr fast-two.md', 'the owner picked full: no --fast');

  // a launcher with no --fast) case never gets the flag
  const plain = await laneRepo('nofast-pipe', false, { 'fast-plan': '- **Lane**: fast' });
  assert.deepEqual(await post('/api/launch', { project: 'nofast-pipe', items: [{ slug: 'fast-plan', mode: 'pr' }] }), { ok: true });
  assert.deepEqual(await argsLog(plain, 1), ['--to-pr fast-plan.md']);
});

test('state gives the lane of each plan, the owner pick, the run lane and whether the launcher has --fast', async () => {
  const root = path.join(tmp, 'fast-pipe');
  report(root, 'full-one', ['- **Mode**: pr (to PR)', '- **Lane**: full (guard: R6 risky path: src/auth/token.ts)', '## Status: RUNNING']);
  const p = await projState('fast-pipe');
  assert.equal(p.fastLaunch, true);
  const row = (slug) => p.plans.find((x) => x.slug === slug);
  assert.deepEqual(row('fast-one').planLane, { value: 'fast', why: null, text: 'fast' });
  assert.deepEqual(row('full-one').planLane, { value: 'full', why: 'R6 risky path: src/auth/jwt.ts', text: 'full (R6 risky path: src/auth/jwt.ts)' });
  assert.equal(row('fast-one').fastLanePick, null);
  assert.equal(row('fast-two').fastLanePick, 'full', 'the /api/fast-lane pick of the launch test');
  assert.deepEqual(row('full-one').run.lane,
    { value: 'full', why: 'guard: R6 risky path: src/auth/token.ts', text: 'full (guard: R6 risky path: src/auth/token.ts)' });
  assert.equal((await projState('nofast-pipe')).fastLaunch, false);
});

test('/api/fast-lane goes through planPost and the cross-site check; /api/meta keeps the pick', async () => {
  await laneRepo('pick-pipe', true, { 'fast-a': '- **Lane**: fast', 'full-a': LANE_FULL });
  const body = (slug, lane) => ({ project: 'pick-pipe', slug, lane });
  assert.equal((await postStatus('/api/fast-lane', body('fast-a', 'full'))).status, 200);
  const conflict = await postStatus('/api/fast-lane', body('full-a', 'fast'));
  assert.equal(conflict.status, 409);
  assert.match(conflict.body.output, /not fast: full \(R6 risky path: src\/auth\/jwt\.ts\)/);
  assert.equal((await postStatus('/api/fast-lane', body('fast-a', 'quick'))).status, 400);
  assert.equal((await postStatus('/api/fast-lane', body('../x', 'full'))).status, 400);
  assert.equal((await postStatus('/api/fast-lane', body('no-such-plan', 'full'))).status, 404);
  assert.equal(await raw('POST', '/api/fast-lane', { Host: `127.0.0.1:${port}`, Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    JSON.stringify(body('fast-a', 'fast'))), 403);

  // a status or tag edit keeps the pick
  assert.deepEqual(await post('/api/meta', { project: 'pick-pipe', slug: 'fast-a', status: 'ready', tags: ['x'] }), { ok: true });
  const row = (await projState('pick-pipe')).plans.find((x) => x.slug === 'fast-a');
  assert.equal(row.fastLanePick, 'full');
  assert.deepEqual(row.tags, ['x']);
  assert.equal(row.status, 'ready');
});

test('resume of a fast plan passes no --fast: the launcher reads the report', async () => {
  const root = await laneRepo('fast-resume-pipe', true, { 'fast-r': '- **Lane**: fast' });
  report(root, 'fast-r', ['- **Mode**: pr (to PR)', '- **Lane**: fast', '## Status: BLOCKED: gate failed']);
  await post('/api/resume', { project: 'fast-resume-pipe', slug: 'fast-r' });
  assert.deepEqual(await argsLog(root, 1), ['--resume fast-r --to-pr']);
});

