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
test('listPlans: a plan of a long sprint with the wrong Base line gets sprintBaseHold; a plan with no sprint gets null', async () => {
  const gdir = mkdtempSync(path.join(os.tmpdir(), 'runs-group-'));
  try {
    const gproj = { ...proj, group: 'acme', root: gdir, plansDir: path.join(gdir, 'plans'), doneDir: path.join(gdir, 'done'),
      validDir: path.join(gdir, 'valid'), stateDir: path.join(gdir, 'state'), runsFile: path.join(gdir, 'state/runs.json') };
    mkdirSync(gproj.plansDir, { recursive: true });
    writeFileSync(path.join(gproj.plansDir, 'in-demo.md'), '# Plan: In demo\n\n- **Sprint**: demo\n- **Base**: main\n\n## Goal\n\nDo it.\n');
    writeFileSync(path.join(gproj.plansDir, 'no-sprint.md'), '# Plan: No sprint\n\n- **Base**: main\n\n## Goal\n\nDo it.\n');
    const long = { name: 'demo', sprint: { status: 'active', kind: 'long', errors: [] } };
    const loads = [];
    const gapi = projectRunsRoutes({ ...ctx,
      sprintsNow: () => ({ load: (g) => { loads.push(g); return [long]; },
        // the saved merge hold of the watcher (sprint-merge.mjs mergeWait()): the row carries it as sprintMergeWait
        mergeWait: (p, s) => (p === gproj.name && s === 'in-demo' ? 'waits for the merge of origin/main into sprint/demo' : null) }),
      // a fake check (sprintBaseProblem() has its own tests in features/sprints): it proves the group, the plan text
      // and the loaded list reach it
      conductorNow: () => ({ sprintBaseHold: (g, text, list) => (g === 'acme' && list[0] === long && text.includes('- **Sprint**: demo')
        ? 'the plan is in the long sprint demo: its Base line must be sprint/demo' : null) }) });
    const rows = await gapi.listPlans(gproj);
    const by = Object.fromEntries(rows.map((r) => [r.slug, r.sprintBaseHold]));
    assert.deepEqual(by, { 'in-demo': 'the plan is in the long sprint demo: its Base line must be sprint/demo', 'no-sprint': null });
    // the sprint files are read once for all plans of the project
    assert.deepEqual(loads, ['acme']);
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.slug, r.sprintMergeWait])),
      { 'in-demo': 'waits for the merge of origin/main into sprint/demo', 'no-sprint': null });
    // a sprint list that cannot be read gives no hold (null), not a false one
    const bad = projectRunsRoutes({ ...ctx, sprintsNow: () => ({ load: () => { throw new Error('unreadable'); }, mergeWait: () => null }),
      conductorNow: () => ({ sprintBaseHold: () => 'must not be called' }) });
    assert.ok((await bad.listPlans(gproj)).every((r) => r.sprintBaseHold === null));
  } finally { rmSync(gdir, { recursive: true, force: true }); }
});
test('listPlans: the push wait of watch.json pushWaits is the row field pushWait (#313)', async () => {
  const pdir = mkdtempSync(path.join(os.tmpdir(), 'runs-push-'));
  try {
    const pproj = { ...proj, root: pdir, plansDir: path.join(pdir, 'plans'), doneDir: path.join(pdir, 'done'),
      validDir: path.join(pdir, 'valid'), stateDir: path.join(pdir, 'state'), runsFile: path.join(pdir, 'state/runs.json') };
    mkdirSync(pproj.plansDir, { recursive: true });
    for (const s of ['a', 'b']) writeFileSync(path.join(pproj.plansDir, s + '.md'), '# Plan: ' + s + '\n');
    const wfile = path.join(pdir, 'watch.json');
    const papi = projectRunsRoutes({ ...ctx, watchFile: () => wfile });
    writeFileSync(wfile, JSON.stringify({ pushWaits: { a: 'waits for the push to origin/main' } }));
    const pushOf = async () => Object.fromEntries((await papi.listPlans(pproj)).map((r) => [r.slug, r.pushWait]));
    assert.deepEqual(await pushOf(), { a: 'waits for the push to origin/main', b: null });
    // a value that is not a string gives null
    writeFileSync(wfile, JSON.stringify({ pushWaits: { a: true, b: { why: 'x' } } }));
    assert.deepEqual(await pushOf(), { a: null, b: null });
    // no watch.json gives null
    rmSync(wfile);
    assert.deepEqual(await pushOf(), { a: null, b: null });
  } finally { rmSync(pdir, { recursive: true, force: true }); }
});
