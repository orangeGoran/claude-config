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

test('records a generic run exit code, and keeps it after a restart', async () => {
  assert.deepEqual(await post('/api/launchers', {
    project: 'demo', launchers: [{ label: 'fails on purpose', cmd: 'exit 3' }],
  }), { ok: true });
  assert.deepEqual(await post('/api/launch-generic', { project: 'demo', slug: 'demo-plan', launcher: 0 }), { ok: true });

  const deadline = Date.now() + 20000;
  let p;
  do { await sleep(200); p = await onlyPlan(); } while (Date.now() < deadline && (!p.run || p.live));
  assert.equal(p.run.status, 'FAILED: exit 3', 'exit code observed while the server was up');

  // A restart drops the in-memory exit listener — the old failure mode was every
  // in-flight run degrading to "outcome unknown". Reproduce that by clearing the
  // record the listener wrote; the on-disk .exit file must still answer.
  const runsFile = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'runs.json');
  const runs = JSON.parse(readFileSync(runsFile, 'utf8'));
  assert.ok(existsSync(path.join(path.dirname(runsFile), 'demo-plan.exit')), '.exit file was written');
  delete runs['demo-plan'].exitCode;
  delete runs['demo-plan'].finishedAt;
  writeFileSync(runsFile, JSON.stringify(runs));

  await stop(server);
  server = await start();
  const after = await onlyPlan();
  assert.equal(after.run.status, 'FAILED: exit 3', 'exit code survived the restart');
  assert.equal(after.live, false);
});

test('the log serves a run as chat rows: tools, errors, subagents, plain output, pages', async () => {
  const dir = path.join(home, '.claude', 'pipeline-dashboard', 'logs', 'demo');
  mkdirSync(dir, { recursive: true });
  const cwd = '/work/tree';
  const call = (id, command, parent = null) => JSON.stringify({ type: 'assistant', parent_tool_use_id: parent, message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } });
  const done = (id, content, extra = {}, parent = null) => JSON.stringify({ type: 'user', parent_tool_use_id: parent, message: { content: [{ type: 'tool_result', tool_use_id: id, content, ...extra }] } });
  const file = path.join(dir, 'log-demo.log');
  writeFileSync(file, [
    'Packages: +962',
    'Done in 7.1s',
    JSON.stringify({ type: 'system', subtype: 'init', model: 'opus', cwd }),
    JSON.stringify({ type: 'system', subtype: 'task_progress' }),
    JSON.stringify({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Running **tests**' }, { type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: cwd + '/src/a.ts' } }] } }),
    done('r1', 'line one\nline two'),
    call('b1', 'grep x', null),
    done('b1', 'This command requires approval', { is_error: true }),
    JSON.stringify({ type: 'user', parent_tool_use_id: null, isSynthetic: true, message: { content: [{ type: 'text', text: 'Base directory for this skill: /s/review' }] } }),
    JSON.stringify({ type: 'user', parent_tool_use_id: 'task1', message: { content: [{ type: 'text', text: 'You are reviewing' }] } }),
    JSON.stringify({ type: 'assistant', parent_tool_use_id: 'task1', message: { content: [{ type: 'text', text: 'Subagent words' }] } }),
    call('s1', 'ls', 'task1'),
    done('s1', 'a.ts', {}, 'task1'),
    call('open', 'sleep 60'),
    JSON.stringify({ type: 'result', subtype: 'success', result: 'All done', is_error: false }),
    'no line end yet',
  ].join('\n'));
  const q = 'project=demo&slug=log-demo';
  const r = await (await get('/api/log?' + q)).json();
  const items = r.items;
  assert.deepEqual(items.map((it) => it.k), ['raw', 'note', 'agent', 'tool', 'tool', 'note', 'note', 'tool', 'tool', 'note', 'raw']);
  assert.equal(items[0].text, 'Packages: +962\nDone in 7.1s');
  assert.equal(items[3].sum, 'src/a.ts', 'paths are relative to the run folder');
  assert.equal(items[3].out, 'line one\nline two', 'output keeps its line breaks');
  assert.equal(items[4].err, true);
  assert.match(items[5].text, /^Skill loaded: review/);
  assert.equal(items[6].sub, true);
  assert.equal(items[6].body, 'Subagent words');
  assert.equal(items[7].sub, true);
  assert.equal(items[7].out, 'a.ts');
  assert.equal(items[8].done, false, 'a call without a result is still running');
  assert.equal(items[9].body, 'All done');
  assert.equal(items.at(-1).text, 'no line end yet', 'output without its line end still shows');
  assert.ok(!JSON.stringify(items).includes('You are reviewing'), "a subagent's prompt is left out");

  // pages: the end first, then what comes before it
  const page = await (await get('/api/log?' + q + '&limit=4')).json();
  assert.deepEqual([page.total, page.first, page.items.length], [11, 7, 4]);
  const older = await (await get('/api/log?' + q + '&before=7&limit=4')).json();
  assert.deepEqual([older.first, older.items[0].i], [3, 3]);

  // what the run writes next is read on the next look
  writeFileSync(file, readFileSync(file, 'utf8') + ' and now it has\n');
  assert.equal((await (await get('/api/log?' + q + '&from=10')).json()).items[0].text, 'no line end yet and now it has');
  assert.deepEqual(await (await get('/api/log?project=demo&slug=no-such-run')).json(), { total: 0, first: 0, items: [] });
});

test('a launcher can report its own status, outcome and links via $PLAN_REPORT', async () => {
  const run = async (cmd) => {
    assert.deepEqual(await post('/api/launchers', { project: 'demo', launchers: [{ label: 'reports', cmd }] }), { ok: true });
    assert.deepEqual(await post('/api/launch-generic', { project: 'demo', slug: 'demo-plan', launcher: 0 }), { ok: true });
    const deadline = Date.now() + 20000;
    let p;
    do { await sleep(200); p = await onlyPlan(); } while (Date.now() < deadline && (!p.run || p.live));
    return p.run;
  };
  const pr = await run(`printf '## Status: PR OPEN — 2 DECISIONS WAITING\\n- **Outcome**: needs-you\\n` +
    `- **Link**: Open PR | https://github.com/acme/api/pull/7\\n' > "$PLAN_REPORT"`);
  assert.equal(pr.status, 'PR OPEN — 2 DECISIONS WAITING');
  assert.equal(pr.outcome, 'needs-you');
  assert.deepEqual(pr.links, [{ label: 'Open PR', url: 'https://github.com/acme/api/pull/7' }]);

  // a run that dies after writing "running" is judged by its exit code; a new run
  // also starts without the last run's report
  const died = await run(`echo '- **Outcome**: running' > "$PLAN_REPORT"; exit 4`);
  assert.equal(died.status, 'FAILED: exit 4');
  assert.equal(died.outcome, 'failed');
  assert.deepEqual(died.links, []);

  // no report at all: as before
  const plain = await run('true');
  assert.equal(plain.status, 'FINISHED — review the result');
  assert.equal(plain.outcome, 'needs-you');
  assert.equal((await post('/api/clear-run', { project: 'demo', slug: 'demo-plan' })).ok, true);
});

test('a pipeline launch shows as starting, then as failed with the launcher output', async () => {
  const pipe = path.join(tmp, 'pipe-repo');
  mkdirSync(path.join(pipe, '.plans'), { recursive: true });
  mkdirSync(path.join(pipe, '.claude', 'scripts'), { recursive: true });
  writeFileSync(path.join(pipe, '.plans', 'pipe-plan.md'), '# Plan: Pipe\n');
  // stands in for the repo's auto-pipeline.sh stopping during its own setup
  writeFileSync(path.join(pipe, '.claude', 'scripts', 'auto-pipeline.sh'),
    'sleep 1\necho "FATAL: pnpm is not runnable"\nexit 1\n');
  const reg = JSON.parse(readFileSync(path.join(home, '.claude', 'pipeline-projects.json'), 'utf8')).projects;
  assert.equal((await post('/api/registry', { projects: [...reg, { name: 'pipe', root: pipe, launchers: [] }] })).ok, true);
  const pipePlan = async () => (await state()).find((p) => p.name === 'pipe').plans[0];

  assert.deepEqual(await post('/api/launch', { project: 'pipe', items: [{ slug: 'pipe-plan', mode: 'verify' }] }), { ok: true });
  assert.equal((await pipePlan()).launch.state, 'starting', 'shown before the launcher has done anything');

  const deadline = Date.now() + 10000;
  let p;
  do { await sleep(200); p = await pipePlan(); } while (Date.now() < deadline && p.launch.state === 'starting');
  assert.equal(p.launch.state, 'failed');
  assert.match(p.launch.output, /FATAL: pnpm is not runnable/);
});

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

test('a run gives the start of its last pipeline session, else its Launched line, as local time', async () => {
  const root = await pipeRepo('since-pipe', null, ['relaunched', 'launched-only', 'no-start']);
  report(root, 'relaunched', ['- **Launched**: 2026-12-01 08:00:00', '', '## Status: RUNNING', '', '## Timeline', '',
    '- 2026-12-01 08:00:01 — pipeline session started (pid 11)', '- 08:30:00 — phase 1 Implement starts',
    '- 2026-12-01 09:15:30 — pipeline session started (pid 22)']);
  report(root, 'launched-only', ['- **Launched**: 2026-12-02 10:20:30', '', '## Status: RUNNING']);
  report(root, 'no-start', ['## Status: RUNNING']);
  const plans = (await projState('since-pipe')).plans;
  const at = (slug) => plans.find((p) => p.slug === slug).run.startedAt;
  assert.equal(at('relaunched'), new Date(2026, 11, 1, 9, 15, 30).toISOString(), 'the last session wins');
  assert.equal(at('launched-only'), new Date(2026, 11, 2, 10, 20, 30).toISOString());
  assert.equal(at('no-start'), null);
});

test('a pipeline run gives its phase from the status chain, and a later "starts" line of a resumed run wins', async () => {
  const root = await pipeRepo('phase-pipe', null, ['fresh', 'tested', 'resumed', 'verify-mode', 'shipping', 'status-lines', 'finishing']);
  // a resumed run with no "starts" line: the furthest "status <X>" line of the timeline counts
  report(root, 'status-lines', ['- **Mode**: pr (to PR)', '', '## Status: RUNNING', '', '## Timeline', '',
    '- 12:20:16 — Step 0 preflight passed; status RUNNING', '- 12:49:59 — status IMPLEMENTED', '- 13:21:07 — status TESTED']);
  // the finish step runs after the PR is open and sets the status back to RUNNING
  report(root, 'finishing', ['- **Mode**: pr (to PR)', '', '## Status: RUNNING', '', '## Timeline', '',
    '- 12:49:59 — status IMPLEMENTED', '- 14:40:00 — draft PR https://example.test/pull/1; status PR OPEN', '- 14:44:00 — finish part 1: started']);
  report(root, 'fresh', ['- **Mode**: pr (to PR)', '', '## Status: RUNNING']);
  report(root, 'tested', ['- **Mode**: pr (to PR)', '', '## Status: TESTED']);
  // a resume sets the status back to RUNNING; the timeline still says where the run is
  report(root, 'resumed', ['- **Mode**: commit (full)', '', '## Status: RUNNING', '', '## Timeline', '',
    '- 10:00:00 — phase 1 Implement starts', '- 11:00:00 — Implement done; phase 2 Test starts']);
  report(root, 'verify-mode', ['- **Mode**: verify (stop at verify)', '', '## Status: VERIFIED — AWAITING REVIEW']);
  report(root, 'shipping', ['- **Mode**: pr (to PR)', '', '## Status: DOCUMENTED', '', '## Timeline', '', '- 12:00:00 — Commit abc; item 7 Ship starts']);
  const plans = (await projState('phase-pipe')).plans;
  const ph = (slug) => plans.find((p) => p.slug === slug).run.phase;
  assert.deepEqual(ph('fresh'), { name: 'Implement', n: 1, of: 5 });
  assert.deepEqual(ph('tested'), { name: 'Verify', n: 3, of: 5 });
  assert.deepEqual(ph('resumed'), { name: 'Test', n: 2, of: 5 });
  assert.deepEqual(ph('verify-mode'), { name: 'Verify', n: 3, of: 3 }, 'the last phase of the mode, not past it');
  assert.deepEqual(ph('shipping'), { name: 'Ship', n: 5, of: 5 });
  assert.deepEqual(ph('status-lines'), { name: 'Verify', n: 3, of: 5 });
  assert.deepEqual(ph('finishing'), { name: 'Finish', n: 5, of: 5 });
});

test('a plan the launcher skips shows as failed with the reason, though the launcher exits 0', async () => {
  const root = await pipeRepo('skip-pipe', null, ['skip-me', 'skip-me-too']);
  // older output with multi-byte characters must not push the new output out of the slice
  writeFileSync(path.join(root, '.plans', 'auto-runs', '_dashboard.log'), 'old — line\n'.repeat(200));
  const reason = 'SKIP: plan not on origin/develop: .plans/skip-me-too.md — push it first';
  writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), `echo "${reason}"\nexit 0\n`);
  const plans = async () => (await state()).find((p) => p.name === 'skip-pipe').plans;

  assert.deepEqual(await post('/api/launch', { project: 'skip-pipe',
    items: [{ slug: 'skip-me', mode: 'verify' }, { slug: 'skip-me-too', mode: 'verify' }] }), { ok: true });
  const deadline = Date.now() + 10000;
  let ps;
  do { await sleep(100); ps = await plans(); } while (Date.now() < deadline && ps.some((p) => p.launch?.state === 'starting'));

  const skipped = ps.find((p) => p.slug === 'skip-me-too');
  assert.equal(skipped.launch.state, 'failed');
  assert.equal(skipped.launch.output, reason);
  assert.equal(ps.find((p) => p.slug === 'skip-me').launch, null, 'the other plan in the batch was not skipped');
});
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

test('classifies runs by the Outcome line, else by the status words, and reads Mode and Link', async () => {
  const root = await pipeRepo('outcome-pipe', PR_MODES, ['pr-open', 'pr-verified', 'old-verified', 'old-blocked', 'old-running']);
  report(root, 'pr-open', ['- **Mode**: pr (to PR)', '## Status: PR OPEN — 3 DECISIONS WAITING', '- **Outcome**: needs-you',
    '- **Link**: Open PR | https://github.com/acme/api/pull/42', '- **Link**: no url here']);
  report(root, 'pr-verified', ['- **Mode**: pr (to PR)', '## Status: VERIFIED', '- **Outcome**: running']);
  report(root, 'old-verified', ['- **Mode**: verify (stop at verify)', '## Status: VERIFIED']);
  report(root, 'old-blocked', ['## Status: BLOCKED: tests fail']);
  report(root, 'old-running', ['## Status: IMPLEMENTED']);
  const runs = Object.fromEntries((await projState('outcome-pipe')).plans.map((p) => [p.slug, p.run]));

  assert.equal(runs['pr-open'].outcome, 'needs-you');
  assert.equal(runs['pr-open'].status, 'PR OPEN — 3 DECISIONS WAITING');
  assert.equal(runs['pr-open'].mode, 'pr');
  assert.deepEqual(runs['pr-open'].links, [{ label: 'Open PR', url: 'https://github.com/acme/api/pull/42' }]);
  assert.equal(runs['pr-verified'].outcome, 'running', 'VERIFIED is not the end of a pr run');
  assert.equal(runs['old-verified'].outcome, 'needs-you');
  assert.equal(runs['old-verified'].mode, 'verify');
  assert.equal(runs['old-blocked'].outcome, 'failed');
  assert.equal(runs['old-blocked'].mode, null);
  assert.deepEqual(runs['old-blocked'].links, []);
  assert.equal(runs['old-running'].outcome, 'running');
});

