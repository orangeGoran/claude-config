import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { projectRunsRoutes } from '../routes/project-runs.mjs';
import { projectPlansRoutes } from '../features/plans/project-plans.mjs';

const dir = mkdtempSync(path.join(os.tmpdir(), 'runs-unit-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const loadJson = (file, fallback = {}) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const plans = projectPlansRoutes({ loadJson });
const proj = { name: 'example', root: dir, plansDir: path.join(dir, 'plans'), doneDir: path.join(dir, 'done'),
  validDir: path.join(dir, 'valid'), stateDir: path.join(dir, 'state'), runsFile: path.join(dir, 'state/runs.json'),
  worktrees: path.join(dir, 'trees'), legacyWorktrees: path.join(dir, 'old'), logsDir: path.join(dir, 'logs') };
const chat = { chats: new Map(), parked: new Map(), planSessions: () => ({}), chatFile: () => path.join(dir, 'absent'), parkedWorking: () => false };
const ctx = { ...plans, HOME: dir, loadJson, chatNow: () => chat, loadSummaries: () => ({}), loadMeta: () => ({}),
  prsFor: () => ({}), prLists: {}, watchFile: () => path.join(dir, 'absent'), queueOn: () => false,
  loadOrder: () => [], planWaits: () => null, projectPlansNow: () => plans,
  launchNow: () => ({ launches: new Map(), queuedLaunch: () => null, lastGate: () => null }),
  conductorNow: () => ({}), sprintsNow: () => ({}), summarizingNow: () => null, summaryQueue: [], startReadyNow: () => [] };
const api = projectRunsRoutes(ctx);

test('exit files and generic runs use durable exit status', () => {
  assert.deepEqual(api.routes, []);
  assert.equal(api.pidAlive(2147483647), false);
  assert.equal(api.readExit(proj, 'one'), null);
  assert.deepEqual(api.genericRunInfo(proj, 'missing'), { run: null, live: false });
  api.saveRuns(proj, { one: { pid: 2147483647, startedAt: '2026-01-01' } });
  writeFileSync(api.runExitFile(proj, 'one'), '0\n');
  assert.equal(api.readExit(proj, 'one').code, 0);
  const result = api.genericRunInfo(proj, 'one');
  assert.equal(result.live, false);
  assert.equal(result.run.outcome, 'needs-you');
  assert.match(result.run.status, /^FINISHED/);
  writeFileSync(api.runExitFile(proj, 'one'), 'invalid');
  assert.equal(api.readExit(proj, 'one').code, -1);
});
test('listPlans reads a temporary plan and handles an empty folder', async () => {
  mkdirSync(proj.plansDir, { recursive: true });
  assert.deepEqual(await api.listPlans(proj), []);
  writeFileSync(path.join(proj.plansDir, 'two.md'), '# Plan: Ana Example\n');
  const rows = await api.listPlans(proj);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, 'Ana Example');
  assert.equal(rows[0].slug, 'two');
  assert.equal(rows[0].run, null);
});
