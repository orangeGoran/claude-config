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

const WAVE_HASH = 'feedc0de00000001';
const wavesFolder = () => path.join(home, '.claude', 'pipeline-dashboard', 'bootstrap-waves');
/** Writes a wave of two made-up projects that found the same feature. */
const writeTestWave = () => {
  mkdirSync(wavesFolder(), { recursive: true });
  const lines = [['nimbus-shop', 's1', '2026-11-27T10:00:00.000Z'], ['nimbus-web', 'w1', '2026-11-27T11:00:00.000Z']].flatMap(([p, run, at]) => {
    const base = { v: 1, run, runAt: at, at, templatesHash: WAVE_HASH, repo: path.join(tmp, p), project: p, renderHash: '1111222233334444', branch: 'auto/bootstrap-upgrade-1111222233334444' };
    return [{ ...base, kind: 'run', id: run + '#0', of: 1 },
      { ...base, kind: 'update', id: run + '#1', names: [p, 'Nimbus Example Co'], path: 'core/x.md', repoPath: '', feature: 'a run lock', why: 'every project needs it', excerpt: '' }];
  });
  writeFileSync(path.join(wavesFolder(), WAVE_HASH + '.jsonl'), lines.map((l) => JSON.stringify(l) + '\n').join(''));
};
const collectAll = () => appendFileSync(path.join(wavesFolder(), WAVE_HASH + '.jsonl'), JSON.stringify({ v: 1, kind: 'collected', at: new Date().toISOString(),
  templatesHash: WAVE_HASH, round: 1, branch: 'auto/bootstrap-collect-' + WAVE_HASH, collectId: 'c1', pr: null, ids: ['s1#1', 'w1#1'] }) + '\n');
/** Makes the throwaway collector repo (no origin: a run fails at the fetch) and registers it as the project "collector". */
const collectRepo = () => {
  const root = path.join(tmp, 'collect-repo');
  mkdirSync(path.join(root, '.claude'), { recursive: true });
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: root });
  const example = JSON.parse(readFileSync(path.join(path.dirname(SCRIPT), '../../skills/bootstrap-project/references/bootstrap.example.json'), 'utf8'));
  example.git.base = 'main';
  writeFileSync(path.join(root, '.claude/bootstrap.json'), JSON.stringify(example, null, 2));
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'collector', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] },
    { name: 'gone', client: 'Test', root: path.join(tmp, 'gone-repo'), plansDir: path.join(tmp, 'gone-repo', '.plans'), launchers: [] }] }));
  return { root, runs: path.join(root, '.plans', 'auto-runs'), restore: () => { writeFileSync(reg, was); rmSync(root, { recursive: true, force: true }); rmSync(wavesFolder(), { recursive: true, force: true }); } };
};


test('GET /api/state: the collector repo card has the newest pending wave; other cards have null', async () => {
  const c = collectRepo();
  try {
    writeTestWave();
    const all = await state();
    const p = all.find((x) => x.name === 'collector');
    assert.deepEqual(p.bootstrapCollect.wave, { hash: WAVE_HASH, updates: 2, projects: 2, at: '2026-11-27T11:00:00.000Z', round: 1 });
    assert.equal(p.bootstrapCollect.run, null);
    assert.equal(all.find((x) => x.name === 'demo').bootstrapCollect, null);
    assert.equal(all.find((x) => x.name === 'gone').bootstrapCollect, null, 'a missing folder does not break the state');
    collectAll();
    assert.equal((await state()).find((x) => x.name === 'collector').bootstrapCollect.wave, null);
    // a committed run whose branch has no collected line needs a resume; one with a line does not
    mkdirSync(c.runs, { recursive: true });
    const status = (branch) => writeFileSync(path.join(c.runs, 'bootstrap-collect.json'), JSON.stringify({ state: 'committed', hash: WAVE_HASH, branch }));
    status(`auto/bootstrap-collect-${WAVE_HASH}-2`);
    assert.equal((await state()).find((x) => x.name === 'collector').bootstrapCollect.resume, true);
    status(`auto/bootstrap-collect-${WAVE_HASH}`);
    assert.equal((await state()).find((x) => x.name === 'collector').bootstrapCollect.resume, false);
  } finally { c.restore(); }
});

