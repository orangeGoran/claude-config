import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REQUESTS } from '../core/request-log.mjs';
import { projectRunsRoutes } from '../routes/project-runs.mjs';
import { projectPlansRoutes } from '../features/plans/project-plans.mjs';
import { RM_RETRY } from './teardown.mjs';
import { testTmpDir } from '../../../test/test-tmp.mjs';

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
  pipelineBase: () => 'develop', loadOrder: () => [], planWaits: () => null, projectPlansNow: () => plans,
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
test('listPlans: baseBranch is the Base line, else the base of the runs of a pipeline project; an archived plan has it too', async () => {
  const bdir = mkdtempSync(path.join(os.tmpdir(), 'runs-base-'));
  try {
    const bproj = { ...proj, root: bdir, plansDir: path.join(bdir, 'plans'), doneDir: path.join(bdir, 'done'), autoRunsDir: path.join(bdir, 'plans', 'auto-runs'),
      validDir: path.join(bdir, 'valid'), stateDir: path.join(bdir, 'state'), runsFile: path.join(bdir, 'state/runs.json'), worktrees: path.join(bdir, 'trees') };
    for (const d of [bproj.plansDir, bproj.doneDir]) mkdirSync(d, { recursive: true });
    writeFileSync(path.join(bproj.plansDir, 'line.md'), '# Plan: Line\n\n- **Base**: sprint/demo\n');
    writeFileSync(path.join(bproj.plansDir, 'none.md'), '# Plan: None\n');
    writeFileSync(path.join(bproj.doneDir, 'old.md'), '# Plan: Old\n\n- **Base**: sprint/old\n');
    const of = async (hasPipeline) => Object.fromEntries((await api.listPlans({ ...bproj, hasPipeline })).map((r) => [r.slug, r.baseBranch]));
    assert.deepEqual(await of(true), { line: 'sprint/demo', none: 'develop', old: 'sprint/old' });
    assert.deepEqual(await of(false), { line: 'sprint/demo', none: null, old: 'sprint/old' });
  } finally { rmSync(bdir, { recursive: true, force: true }); }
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
test('listPlans: the held auto-resume of watch.json resumeHolds is the row field resumeHeld (#394)', async () => {
  const pdir = mkdtempSync(path.join(os.tmpdir(), 'runs-held-'));
  try {
    const pproj = { ...proj, root: pdir, plansDir: path.join(pdir, 'plans'), doneDir: path.join(pdir, 'done'),
      validDir: path.join(pdir, 'valid'), stateDir: path.join(pdir, 'state'), runsFile: path.join(pdir, 'state/runs.json') };
    mkdirSync(pproj.plansDir, { recursive: true });
    for (const s of ['a', 'b']) writeFileSync(path.join(pproj.plansDir, s + '.md'), '# Plan: ' + s + '\n');
    const wfile = path.join(pdir, 'watch.json');
    const papi = projectRunsRoutes({ ...ctx, watchFile: () => wfile });
    const heldOf = async () => Object.fromEntries((await papi.listPlans(pproj)).map((r) => [r.slug, r.resumeHeld]));
    writeFileSync(wfile, JSON.stringify({ resumeHolds: { a: { key: 'session:s1', kinds: ['gate'], kind: 'gate', reason: 'all run slots are in use (run slots 1/1)', at: 1 } } }));
    assert.deepEqual(await heldOf(), { a: 'all run slots are in use (run slots 1/1)', b: null });
    // a live row shows no held resume: a run of a works now (this test process is its live pid)
    papi.saveRuns(pproj, { a: { pid: process.pid, startedAt: '2026-01-01' } });
    const liveRow = (await papi.listPlans(pproj)).find((r) => r.slug === 'a');
    assert.equal(liveRow.live, true);
    assert.equal(liveRow.resumeHeld, null, 'a live row has no resumeHeld');
    rmSync(pproj.runsFile);
    assert.deepEqual(await heldOf(), { a: 'all run slots are in use (run slots 1/1)', b: null }, 'the hold shows again once the run is gone');
    // a pruned record (reason null), a record that is not an object, and a map that is not an object give null
    writeFileSync(wfile, JSON.stringify({ resumeHolds: { a: { key: 'session:s1', kinds: ['gate'], kind: null, reason: null }, b: 'gate' } }));
    assert.deepEqual(await heldOf(), { a: null, b: null });
    writeFileSync(wfile, JSON.stringify({ resumeHolds: 'gate' }));
    assert.deepEqual(await heldOf(), { a: null, b: null });
    // an old watch.json with no resumeHolds, and no watch.json
    writeFileSync(wfile, JSON.stringify({ pushWaits: {} }));
    assert.deepEqual(await heldOf(), { a: null, b: null });
    rmSync(wfile);
    assert.deepEqual(await heldOf(), { a: null, b: null });
  } finally { rmSync(pdir, { recursive: true, force: true }); }
});
test('listPlans: shareWait of a fresh gate check, resumeHeld of a run that Pause all stopped, and autoStarted', async () => {
  const pdir = mkdtempSync(path.join(os.tmpdir(), 'runs-share-'));
  try {
    const pproj = { ...proj, group: 'acme', root: pdir, plansDir: path.join(pdir, 'plans'), doneDir: path.join(pdir, 'done'),
      validDir: path.join(pdir, 'valid'), stateDir: path.join(pdir, 'state'), runsFile: path.join(pdir, 'state/runs.json') };
    mkdirSync(pproj.plansDir, { recursive: true });
    for (const s of ['a', 'b']) writeFileSync(path.join(pproj.plansDir, s + '.md'), '# Plan: ' + s + '\n');
    const wfile = path.join(pdir, 'watch.json');
    const TEXT = 'waits for beta: 0 of its 2 slots are in use (slot shares)';
    const order = ['example/z'], asked = [];
    let gate = null;
    const papi = projectRunsRoutes({ ...ctx, GATE_FRESH_MS: 60000, watchFile: () => wfile, loadOrder: () => order, startReadyNow: () => new Set(),
      sprintsNow: () => ({ load: () => [], mergeWait: () => null }), conductorNow: () => ({ sprintBaseHold: () => null }),
      launchNow: () => ({ launches: new Map(), queuedLaunch: () => null, lastGate: () => gate,
        shareWait: (g, group, key, o) => { asked.push([g === gate, group, key, o]); return key === 'example/a' ? TEXT : null; } }) });
    const fields = async () => Object.fromEntries((await papi.listPlans(pproj)).map((r) => [r.slug, [r.shareWait, r.resumeHeld]]));
    assert.deepEqual(await fields(), { a: [null, null], b: [null, null] }, 'no gate check yet');
    // a fresh check: the text of the gate module, asked with the group, the plan key and the order that was read already
    gate = { open: true, reason: null, at: Date.now(), share: { paused: new Set() } };
    assert.deepEqual(await fields(), { a: [TEXT, null], b: [null, null] });
    assert.deepEqual(asked.find((x) => x[2] === 'example/a'), [true, 'acme', 'example/a', order]);
    // a run that Pause all stopped shows the share text also as its held resume; the saved hold of the watcher wins
    gate.share.paused.add('example/a').add('example/b');
    assert.deepEqual(await fields(), { a: [TEXT, TEXT], b: [null, null] });
    writeFileSync(wfile, JSON.stringify({ launched: { b: { at: 1 } }, resumeHolds: { a: { reason: 'the plan is on hold' } } }));
    assert.deepEqual(await fields(), { a: [TEXT, 'the plan is on hold'], b: [null, null] });
    assert.deepEqual(Object.fromEntries((await papi.listPlans(pproj)).map((r) => [r.slug, r.autoStarted])), { a: false, b: true });
    rmSync(wfile);
    // an old check gives no text
    gate.at = Date.now() - 61000;
    assert.deepEqual(await fields(), { a: [null, null], b: [null, null] });
    // a live row waits for nothing
    gate.at = Date.now();
    papi.saveRuns(pproj, { a: { pid: process.pid, startedAt: '2026-01-01' } });
    assert.deepEqual(await fields(), { a: [null, null], b: [null, null] });
  } finally { rmSync(pdir, { recursive: true, force: true }); }
});
test('listPlans: a settled plan file is parsed once until its mtime, size or inode changes; a moved plan drops its entry', async () => {
  const cdir = mkdtempSync(path.join(os.tmpdir(), 'runs-cache-'));
  try {
    const cproj = { ...proj, root: cdir, plansDir: path.join(cdir, 'plans'), doneDir: path.join(cdir, 'done'),
      validDir: path.join(cdir, 'valid'), stateDir: path.join(cdir, 'state'), runsFile: path.join(cdir, 'state/runs.json') };
    mkdirSync(cproj.plansDir, { recursive: true });
    mkdirSync(cproj.doneDir, { recursive: true });
    const capi = projectRunsRoutes(ctx);
    const old = new Date(Date.now() - 60000);
    const file = path.join(cproj.plansDir, 'a.md');
    writeFileSync(file, '# Plan: Aaaa\n\n- **Tickets**: #41\n');
    utimesSync(file, old, old);
    const rowA = async () => (await capi.listPlans(cproj)).find((r) => r.slug === 'a');
    const first = await rowA();
    assert.equal(first.title, 'Aaaa');
    assert.deepEqual(first.tickets, [{ repo: null, number: 41 }]);
    // a row gets its own ticket objects: a change to a row does not reach the next build
    first.tickets[0].number = 99;
    first.tickets.push({ repo: null, number: 7 });
    assert.deepEqual((await rowA()).tickets, [{ repo: null, number: 41 }]);
    // the same size, mtime and inode: the cached parse holds (the proof that the file is not read again)
    writeFileSync(file, '# Plan: Bbbb\n\n- **Tickets**: #41\n');
    utimesSync(file, old, old);
    assert.equal((await rowA()).title, 'Aaaa');
    // another mtime: the file is read again
    const older = new Date(Date.now() - 120000);
    utimesSync(file, older, older);
    assert.equal((await rowA()).title, 'Bbbb');
    // a file changed in the last 2 s is not kept: the next build reads it again
    writeFileSync(file, '# Plan: Cccc\n');
    assert.equal((await rowA()).title, 'Cccc');
    assert.equal(capi.planCache.has(file), false);
    // a plan moved to done/ shows as an archived row with its parsed lines, and the entry of its old path goes
    utimesSync(file, old, old);
    await rowA();
    assert.equal(capi.planCache.has(file), true);
    const moved = path.join(cproj.doneDir, 'a.md');
    renameSync(file, moved);
    const row = await rowA();
    assert.equal(row.archived, true);
    assert.equal(row.title, 'Cccc');
    assert.equal(capi.planCache.has(file), false);
    assert.equal(capi.planCache.has(moved), true);
    // an archived plan keeps no text in the cache
    assert.equal(capi.planCache.get(moved).text, null);
  } finally { rmSync(cdir, { recursive: true, force: true }); }
});
test('listPlans: a lost run that a busy chat works on stays running with the hidden lostChat; with no chat it is lost', async () => {
  const ldir = mkdtempSync(path.join(os.tmpdir(), 'runs-lost-'));
  try {
    const lproj = { ...proj, hasPipeline: true, root: ldir, plansDir: path.join(ldir, 'plans'), doneDir: path.join(ldir, 'done'),
      autoRunsDir: path.join(ldir, 'plans', 'auto-runs'), validDir: path.join(ldir, 'valid'), stateDir: path.join(ldir, 'state'),
      runsFile: path.join(ldir, 'state/runs.json'), worktrees: path.join(ldir, 'trees') };
    mkdirSync(lproj.autoRunsDir, { recursive: true });
    writeFileSync(path.join(lproj.plansDir, 'a.md'), '# Plan: a\n');
    const rep = path.join(lproj.autoRunsDir, 'a.md');
    // the launcher's session line of a PID that is never alive, and a report 2 minutes old
    writeFileSync(rep, '# Auto-pipeline run: a\n\n- **Outcome**: running\n\n## Status: RUNNING\n\n## Timeline\n\n'
      + '- 2026-12-16 10:00:00 — pipeline session started (pid 2147483646)\n');
    const old = new Date(Date.now() - 2 * 60000);
    utimesSync(rep, old, old);
    const lchat = { ...chat, chats: new Map([['example/a', { busy: true, bg: new Set(), waits: new Set() }]]) };
    const busy = (await projectRunsRoutes({ ...ctx, chatNow: () => lchat }).listPlans(lproj)).find((r) => r.slug === 'a').run;
    assert.equal(busy.outcome, 'running');
    assert.equal(busy.blocked, undefined);
    assert.equal(busy.lostChat, true);
    assert.equal(JSON.stringify(busy).includes('lostChat'), false, '/api/state does not send it');
    const lost = (await projectRunsRoutes(ctx).listPlans(lproj)).find((r) => r.slug === 'a').run;
    assert.equal(lost.outcome, 'failed');
    assert.equal(lost.blocked?.kind, 'lost');
    assert.equal(lost.lostChat, undefined);
  } finally { rmSync(ldir, { recursive: true, force: true }); }
});
/**
 * Runs `fn({ live, calls, setFails })` with a fake `ps` and `lsof` first in PATH. The first `fails` calls of `ps` exit 1,
 * the later ones print the run mark of the plan `a`; `calls()` counts them and `setFails(n)` changes the limit. After
 * `hold()` each `ps` waits (at most 10 s) until `release()`.
 */
const withFakePs = async (fails, fn) => {
  const fdir = testTmpDir('runs-ps-');
  const bin = path.join(fdir, 'bin'), count = path.join(fdir, 'calls'), limit = path.join(fdir, 'fails'), held = path.join(fdir, 'held');
  const setFails = (n) => writeFileSync(limit, n + '\n');
  mkdirSync(bin);
  writeFileSync(count, '');
  setFails(fails);
  writeFileSync(path.join(bin, 'ps'), `#!/bin/sh\necho x >> '${count}'\nn=$(wc -l < '${count}')\nread f < '${limit}'\n`
    + `i=0; while [ -e '${held}' ] && [ $i -lt 200 ]; do sleep 0.05; i=$((i+1)); done\n[ "$n" -le "$f" ] && exit 1\necho 'skill-auto-pipeline a.md'\n`, { mode: 0o755 });
  writeFileSync(path.join(bin, 'lsof'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const oldPath = process.env.PATH;
  process.env.PATH = bin + path.delimiter + oldPath;
  const papi = projectRunsRoutes(ctx);
  try { await fn({ live: () => papi.pipelineLive(proj, 'a'), calls: () => readFileSync(count, 'utf8').split('\n').length - 1, setFails,
    hold: () => writeFileSync(held, ''), release: () => rmSync(held) }); }
  finally { process.env.PATH = oldPath; rmSync(fdir, RM_RETRY); }
};
test('pipelineLive: a failed process read is tried again once', async () => {
  await withFakePs(1, async ({ live, calls }) => {
    assert.equal(await live(), true);
    assert.equal(calls(), 2);
  });
});
test('pipelineLive: calls that start together share the second try', async () => {
  await withFakePs(1, async ({ live, calls }) => {
    assert.deepEqual(await Promise.all([1, 2, 3, 4, 5].map(live)), [true, true, true, true, true]);
    assert.equal(calls(), 2);
  });
});
test('pipelineLive: two failed reads give false, and the next call reads again', async () => {
  await withFakePs(1000, async ({ live, calls, setFails }) => {
    assert.equal(await live(), false);
    assert.equal(calls(), 2);
    setFails(0);
    assert.equal(await live(), true);
    assert.equal(calls(), 3);
  });
});
/** Runs `fn(p)` with a made-up project in its own folder that has the plan files `active` and `archived` (slugs). */
const withPlans = async ({ active = [], archived = [], hasPipeline = false }, fn) => {
  const pdir = mkdtempSync(path.join(os.tmpdir(), 'runs-turns-'));
  try {
    const p = { ...proj, hasPipeline, root: pdir, plansDir: path.join(pdir, 'plans'), doneDir: path.join(pdir, 'done'),
      autoRunsDir: path.join(pdir, 'plans', 'auto-runs'), validDir: path.join(pdir, 'valid'), stateDir: path.join(pdir, 'state'),
      runsFile: path.join(pdir, 'state/runs.json'), worktrees: path.join(pdir, 'trees'), legacyWorktrees: path.join(pdir, 'old') };
    for (const d of [p.autoRunsDir, p.doneDir, p.stateDir]) mkdirSync(d, { recursive: true });
    for (const s of active) writeFileSync(path.join(p.plansDir, s + '.md'), '# Plan: ' + s + '\n');
    for (const s of archived) writeFileSync(path.join(p.doneDir, s + '.md'), '# Plan: ' + s + '\n');
    return await fn(p);
  } finally { rmSync(pdir, { recursive: true, force: true }); }
};
const TWENTY = Array.from({ length: 20 }, (_, i) => 'p' + String(i).padStart(2, '0'));
/**
 * Runs `fn(slow)` while a setImmediate counter goes up, and gives { out, marks }. slow() works 5 ms and saves the
 * counter, so two different marks prove that the event loop was free between two rows.
 */
const countTurns = async (fn) => {
  let turns = 0, on = true;
  const next = () => { turns++; if (on) setImmediate(next); };
  setImmediate(next);
  const marks = [];
  const slow = () => { marks.push(turns); for (const end = performance.now() + 5; performance.now() < end;); };
  try { return { out: await fn(slow), marks }; } finally { on = false; }
};
test('listPlans: 20 archived plans with slow rows give the event loop free between the rows', async () => {
  await withPlans({ archived: TWENTY }, async (p) => {
    const { out, marks } = await countTurns((slow) => projectRunsRoutes({ ...ctx,
      chatNow: () => ({ ...chat, planSessions: () => { slow(); return {}; } }) }).listPlans(p));
    assert.deepEqual(out.map((r) => r.slug), TWENTY);
    assert.ok(out.every((r) => r.archived));
    assert.equal(marks.length, 20);
    assert.ok(new Set(marks).size >= 3, 'the counter went up at two or more places between the rows');
  });
});
test('listPlans: 20 active plans give the event loop free before, in and after the live check, with one ps read', async () => {
  await withPlans({ active: TWENTY, hasPipeline: true }, async (p) => {
    const cases = {
      before: (slow) => ({ pipelineRunInfo: () => { slow(); return null; } }),
      'in': (slow) => ({ chatNow: () => ({ ...chat, chats: { has: () => { slow(); return false; }, get: () => undefined } }) }),
      after: (slow) => ({ chatNow: () => ({ ...chat, planSessions: () => { slow(); return {}; } }) }),
    };
    for (const [name, over] of Object.entries(cases)) await withFakePs(0, async ({ calls }) => {
      const { out, marks } = await countTurns((slow) => projectRunsRoutes({ ...ctx, ...over(slow) }).listPlans(p));
      assert.deepEqual(out.map((r) => r.slug), TWENTY, name);
      assert.ok(out.every((r) => !r.archived && !r.live), name);
      assert.equal(marks.length, 20, name);
      assert.ok(new Set(marks).size >= 3, name + ': the counter went up at two or more places between the rows');
      assert.equal(calls(), 1, name + ': one process read for all rows');
    });
  });
});
test('listPlans: a project with no pipeline gives the event loop free while it reads the run reports', async () => {
  await withPlans({ active: TWENTY }, async (p) => {
    api.saveRuns(p, Object.fromEntries(TWENTY.map((s) => [s, { pid: 2147483647, startedAt: '2026-01-01', exitCode: 0 }])));
    for (const s of TWENTY) writeFileSync(api.runReportFile(p, s), '# Run\n');
    const { out, marks } = await countTurns((slow) => projectRunsRoutes({ ...ctx,
      parseReport: (text) => { slow(); return plans.parseReport(text); } }).listPlans(p));
    assert.deepEqual(out.map((r) => r.slug), TWENTY);
    assert.ok(out.every((r) => r.run?.outcome === 'needs-you'));
    assert.equal(marks.length, 20);
    assert.ok(new Set(marks).size >= 3, 'the counter went up at two or more places between the rows');
  });
});
test('listPlans: a launch entry that goes away while its row waits still shows, and its resumed run is not lost', async () => {
  await withPlans({ active: ['c', 'd'], hasPipeline: true }, async (p) => withFakePs(0, async () => {
    // the old session of d is dead and its report is 2 minutes old: without the launch entry the run is lost
    const rep = path.join(p.autoRunsDir, 'd.md'), old = new Date(Date.now() - 2 * 60000);
    writeFileSync(rep, '# Auto-pipeline run: d\n\n- **Outcome**: running\n\n## Status: RUNNING\n\n## Timeline\n\n'
      + '- 2026-12-16 10:00:00 — pipeline session started (pid 2147483646)\n');
    utimesSync(rep, old, old);
    const launches = new Map([['example/d', { state: 'starting', at: 1 }]]);
    const rows = await projectRunsRoutes({ ...ctx, launchNow: () => ({ launches, queuedLaunch: () => null, lastGate: () => null }),
      // the row of c: the launcher of d exits now
      chatNow: () => ({ ...chat, planSessions: (_p, slug) => { if (slug === 'c') launches.delete('example/d'); return {}; } }) }).listPlans(p);
    assert.equal(launches.size, 0);
    const d = rows.find((r) => r.slug === 'd');
    assert.deepEqual(d.launch, { state: 'starting', at: 1 });
    assert.equal(d.run.outcome, 'running');
    assert.equal(d.run.blocked, undefined);
  }));
});
test('listPlans: a launcher that exits during the process read shows as starting; one that fails then shows as failed', async () => {
  await withPlans({ active: ['c', 'd'], hasPipeline: true }, async (p) => withFakePs(0, async ({ calls, hold, release }) => {
    const launches = new Map([['example/c', { state: 'starting', at: 1 }], ['example/d', { state: 'starting', at: 1 }]]);
    hold();
    const build = projectRunsRoutes({ ...ctx, launchNow: () => ({ launches, queuedLaunch: () => null, lastGate: () => null }) }).listPlans(p);
    for (let i = 0; i < 500 && !calls(); i++) await new Promise((ok) => setTimeout(ok, 10));
    assert.equal(calls(), 1, 'the build reads the processes now');
    launches.delete('example/c');
    launches.set('example/d', { state: 'failed', at: 2, output: 'exit 1' });
    release();
    const by = Object.fromEntries((await build).map((r) => [r.slug, r.launch]));
    assert.equal(by.c?.state, 'starting');
    assert.deepEqual(by.d, { state: 'failed', at: 2, output: 'exit 1' });
  }));
});
test('listPlans: an active file that is deleted during the loop has no row; a file that cannot be read still fails', async () => {
  await withPlans({ active: ['c', 'd', 'e'] }, async (p) => {
    const gone = path.join(p.plansDir, 'd.md');
    const dapi = projectRunsRoutes({ ...ctx, loadJson: (file, fallback) => {
      // genericRunInfo() of c reads runs.json: d goes away after the folder was read
      if (file === p.runsFile) rmSync(gone, { force: true });
      return loadJson(file, fallback);
    } });
    assert.deepEqual((await dapi.listPlans(p)).map((r) => r.slug), ['c', 'e']);
    mkdirSync(gone);
    await assert.rejects(api.listPlans(p), { code: 'EISDIR' });
  });
});
test('listPlans: an older call that ends last keeps the shared branch map of the newer one', async () => {
  await withPlans({ active: ['c'], hasPipeline: true }, async (p) => withFakePs(0, async () => {
    const file = path.join(p.plansDir, 'c.md');
    let release, reads = 0;
    const gate = new Promise((ok) => { release = ok; });
    const bapi = projectRunsRoutes({ ...ctx, sprintsNow: () => ({ load: () => [], mergeWait: () => null }),
      conductorNow: () => ({ goList: async () => { if (++reads === 1) await gate; return []; }, sprintBaseHold: () => null }) });
    const gp = { ...p, group: 'demo-group' };
    writeFileSync(file, '# Plan: c\n\n- **Branch**: feature/new\n');
    const old = {}, first = bapi.listPlans(gp, old);
    await bapi.listPlans(gp);
    assert.deepEqual(plans.planBranches[p.root], { c: 'feature/new' });
    writeFileSync(file, '# Plan: c\n\n- **Branch**: feature/old\n');
    release();
    await first;
    assert.deepEqual(old, { c: 'feature/old' }, 'the older call fills its own map');
    assert.deepEqual(plans.planBranches[p.root], { c: 'feature/new' });
    await bapi.listPlans(gp);
    assert.deepEqual(plans.planBranches[p.root], { c: 'feature/old' }, 'a later call sets the map again');
  }));
});
const ago = (ms) => new Date(Date.now() - ms);
const MIN = 60000, HOUR = 60 * MIN;
/** Writes `text` to `file` with a modify time `ms` in the past (default 1 hour), and makes its folder. */
const writeOld = (file, text, ms = HOUR) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
  utimesSync(file, ago(ms), ago(ms));
};
/**
 * Runs `fn({ calls, setLsof, bin })` with a fake `ps` that lists no process and a fake `lsof` first in PATH. `lsof` is the
 * shell text of the fake after its call count; `setLsof(text)` changes it, `calls()` counts its calls.
 */
const withFakeLsof = async (lsof, fn) => {
  const fdir = testTmpDir('runs-lsof-');
  const bin = path.join(fdir, 'bin'), count = path.join(fdir, 'calls');
  mkdirSync(bin);
  writeFileSync(count, '');
  writeFileSync(path.join(bin, 'ps'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const setLsof = (text) => writeFileSync(path.join(bin, 'lsof'), `#!/bin/sh\necho x >> '${count}'\n${text}\n`, { mode: 0o755 });
  setLsof(lsof);
  const oldPath = process.env.PATH;
  process.env.PATH = bin + path.delimiter + oldPath;
  try { return await fn({ calls: () => readFileSync(count, 'utf8').split('\n').length - 1, setLsof, bin }); }
  finally { process.env.PATH = oldPath; rmSync(fdir, RM_RETRY); }
};
/**
 * Runs `fn(t)` with the plans `a` and `b` of a project whose rows are kept in memory (ROW_RECHECK_MS). Each plan has a
 * transcript folder of 1 hour ago with the session `s1`. `t.build()` gives `{ read, by }`: the slugs whose disk part was
 * read (one planSessions() call each), and the rows by slug. `t.over(slug)` adds fields to the planSessions() result.
 */
const withRows = async ({ active = ['a', 'b'], archived = [], hasPipeline = true, more = {}, lsof = 'exit 0', opts }, fn) =>
  withPlans({ active, archived, hasPipeline }, async (plain) => withFakeLsof(lsof, async (tools) => {
    const p = { ...plain, logsDir: path.join(plain.root, 'logs') };
    const read = [], extra = {};
    const tdir = (slug) => path.join(p.root, 'transcripts', slug);
    const session = (slug, id, text = 'a', ms = HOUR) => writeOld(path.join(tdir(slug), id + '.jsonl'), text, ms);
    // each call gives the folder another settled mtime, as an added session does some time later
    let step = 0;
    const settle = (slug) => { const at = ago(2 * HOUR - MIN * step++); utimesSync(tdir(slug), at, at); };
    const chatFile = (_p, slug) => path.join(p.stateDir, 'ask', slug + '.json');
    const rchat = { ...chat, chats: new Map(), parked: new Map(), chatFile, planSessions: (pr, slug) => {
      read.push(slug);
      return { transcriptDir: tdir(slug), sessions: rapi.sessionsIn(tdir(slug), pr.hasPipeline ? null : rapi.sessionIdsInLog(pr, slug)), ...extra[slug] };
    } };
    const rapi = projectRunsRoutes({ ...ctx, ROW_RECHECK_MS: 60000, chatNow: () => rchat, ...more }, opts);
    for (const s of [...active, ...archived]) { session(s, 's1'); settle(s); }
    const build = async () => {
      read.length = 0;
      const rows = await rapi.listPlans(p);
      return { read: [...read].sort(), rows, by: Object.fromEntries(rows.map((r) => [r.slug, r])) };
    };
    return fn({ p, build, tdir, session, settle, chatFile, chat: rchat, extra, tools });
  }));
test('listPlans: the disk part of an active and an archived row is read once, and both builds give equal rows', async () => {
  await withRows({ active: ['a'], archived: ['z'] }, async ({ build }) => {
    const first = await build(), second = await build();
    assert.deepEqual(first.read, ['a', 'z']);
    assert.deepEqual(second.read, []);
    assert.deepEqual(second.rows, first.rows);
    assert.equal(second.by.z.archived, true);
    assert.deepEqual(second.by.a.sessions.map((s) => s.id), ['s1']);
  });
});
test('listPlans: a change of one source reads only its own row again', async () => {
  await withRows({}, async ({ p, build, session, settle, chatFile }) => {
    await build();
    const steps = [
      ['the chat file is added', () => writeOld(chatFile(p, 'a'), '{}'), (r) => r.asked === true],
      ['the chat file changes', () => writeOld(chatFile(p, 'a'), '{"n":1}', 2 * HOUR), (r) => r.asked === true],
      ['the worktree is added', () => mkdirSync(path.join(p.worktrees, 'a'), { recursive: true }), (r) => r.worktree === true],
      ['the worktree goes to the legacy folder', () => { mkdirSync(p.legacyWorktrees); renameSync(path.join(p.worktrees, 'a'), path.join(p.legacyWorktrees, 'a')); },
        (r) => r.worktree === true],
      ['the worktree is removed', () => rmSync(path.join(p.legacyWorktrees, 'a'), { recursive: true }), (r) => r.worktree === false],
      ['a validation report is added', () => writeOld(path.join(p.validDir, 'a-validation-claude-1.md'), 'ok'), (r) => r.validations === 1],
      ['a session file is added', () => { session('a', 's2'); settle('a'); }, (r) => r.sessions.length === 2],
    ];
    for (const [name, change, shows] of steps) {
      change();
      const now = await build();
      assert.deepEqual(now.read, ['a'], name);
      assert.ok(shows(now.by.a), name + ': the row shows it');
      assert.deepEqual((await build()).read, [], name + ': the new value is kept');
    }
  });
});
test('listPlans: a project with no pipeline reads a row again when its run log changes or goes away', async () => {
  await withRows({ hasPipeline: false }, async ({ p, build, session, settle, tools }) => {
    const log = path.join(p.logsDir, 'a.log');
    session('a', 's2');
    settle('a');
    writeOld(log, '{"session_id":"s1"}\n');
    assert.deepEqual((await build()).by.a.sessions.map((s) => s.id), ['s1']);
    assert.deepEqual((await build()).read, []);
    writeOld(log, '{"session_id":"s1"}\n{"session_id":"s2"}\n');
    const more = await build();
    assert.deepEqual(more.read, ['a']);
    assert.equal(more.by.a.sessions.length, 2);
    rmSync(log);
    const gone = await build();
    assert.deepEqual(gone.read, ['a']);
    assert.deepEqual(gone.by.a.sessions, []);
    assert.equal(tools.calls(), 0, 'no lsof for a project with no pipeline');
  });
});
test('listPlans: a changed status, summary and pull request show with no new read of the row', async () => {
  let meta = {}, summaries = {}, prs = {};
  await withRows({ more: { loadMeta: () => meta, loadSummaries: () => summaries, prsFor: () => prs } }, async ({ build }) => {
    assert.equal((await build()).by.a.status, null);
    meta = { a: { status: 'approved' } };
    summaries = { a: 'Ana Example' };
    prs = { 'auto/a': { number: 7, state: 'OPEN' } };
    const now = await build();
    assert.deepEqual(now.read, []);
    assert.deepEqual([now.by.a.status, now.by.a.summary, now.by.a.pr.number], ['approved', 'Ana Example', 7]);
  });
});
test('listPlans: a row on which something works now is not kept', async () => {
  const twice = async ({ build }, name) => {
    await build();
    assert.deepEqual((await build()).read, ['a'], name);
  };
  await withRows({}, async (t) => { t.session('a', 's1', 'a', MIN); await twice(t, 'a session of 1 minute ago'); });
  await withRows({}, async (t) => { writeOld(path.join(t.p.validDir, 'a-validation-claude-1.md'), '', MIN); await twice(t, 'an empty report of 1 minute ago'); });
  await withRows({}, async (t) => { t.extra.a = { addDirs: ['/example'] }; await twice(t, 'an upgrade chat'); });
  await withRows({}, async (t) => { t.chat.parked.set('example/a', {}); await twice(t, 'a parked chat'); });
  await withRows({ opts: { cwdsMs: 0 } }, async (t) => {
    t.tools.setLsof(`echo 'n${path.join(t.p.worktrees, 'a')}'`);
    await twice(t, 'a claude process in the worktree');
  });
  // the run mark alone: no chat, no claude folder and an old transcript
  await withRows({}, async (t) => {
    writeFileSync(path.join(t.tools.bin, 'ps'), "#!/bin/sh\necho 'claude -p /skill-auto-pipeline a.md'\n", { mode: 0o755 });
    assert.deepEqual((await t.build()).rows.map((r) => [r.slug, r.live]).sort(), [['a', true], ['b', false]]);
    await twice(t, 'a headless run');
  });
});
test('listPlans: while the folders of the claude processes are not known, no row is kept', async () => {
  await withRows({ lsof: 'exec sleep 20', opts: { lsofMs: 200, cwdsMs: 60000 } }, async ({ build, tools }) => {
    assert.equal((await build()).by.a.live, false, 'an old transcript is not live');
    assert.deepEqual((await build()).read, ['a', 'b']);
    // 0 on a loaded computer: the limit can stop the shell before it writes its line
    assert.ok(tools.calls() <= 1, 'the second build uses the same "not known" answer');
  });
});
test('listPlans: a worktree that comes during the read is not kept with the old folder list', async () => {
  let hit = null;
  await withRows({ more: { validationRounds: (p, slug) => { if (slug === 'a' && hit) { mkdirSync(hit, { recursive: true }); hit = null; } return 0; } } },
    async ({ p, build }) => {
      const wt = hit = path.join(p.worktrees, 'a');
      assert.equal((await build()).by.a.worktree, true);
      rmSync(wt, { recursive: true });
      const now = await build();
      assert.deepEqual(now.read, ['a']);
      assert.equal(now.by.a.worktree, false);
    });
});
test('listPlans: an open chat reads its row in each build; after it closes, the value from before the chat does not come back', async () => {
  await withRows({}, async ({ build, chat: rchat, session, settle, tdir }) => {
    assert.equal((await build()).by.a.sessions[0].size, 1);
    rchat.chats.set('example/a', { busy: false, bg: new Set(), waits: new Set() });
    assert.deepEqual((await build()).read, ['a']);
    assert.deepEqual((await build()).read, ['a']);
    // the session grows with no sign in its folder
    const at = statSync(tdir('a')).mtime;
    session('a', 's1', 'abc');
    utimesSync(tdir('a'), at, at);
    rchat.chats.clear();
    const now = await build();
    assert.deepEqual(now.read, ['a']);
    assert.equal(now.by.a.sessions[0].size, 3);
    assert.deepEqual((await build()).read, []);
  });
});
test('listPlans: a change to the sessions of a row does not reach the next build', async () => {
  await withRows({}, async ({ build }) => {
    for (const n of [1, 2]) {
      const { by } = await build();
      assert.equal(by.a.sessions[0].id, 's1', 'build ' + n);
      by.a.sessions[0].id = 'changed';
      by.a.sessions.push({ id: 'more' });
    }
    assert.deepEqual((await build()).by.a.sessions.map((s) => s.id), ['s1']);
  });
});
test('listPlans: a plan that moves to done/ shows as archived with its own title and no old value', async () => {
  await withRows({}, async ({ p, build }) => {
    mkdirSync(path.join(p.worktrees, 'a'), { recursive: true });
    assert.equal((await build()).by.a.worktree, true);
    renameSync(path.join(p.plansDir, 'a.md'), path.join(p.doneDir, 'a.md'));
    rmSync(path.join(p.worktrees, 'a'), { recursive: true });
    const { by, rows } = await build();
    assert.equal(rows.length, 2);
    assert.deepEqual([by.a.archived, by.a.title, by.a.worktree], [true, 'a', false]);
  });
});
test('listPlans: ROW_RECHECK_MS 0 reads each row in each build', async () => {
  await withRows({ active: ['a'], archived: ['z'], more: { ROW_RECHECK_MS: 0 } }, async ({ build }) => {
    assert.deepEqual((await build()).read, ['a', 'z']);
    assert.deepEqual((await build()).read, ['a', 'z']);
  });
});
/** Writes a transcript of the worktree of `slug` that changed `ms` ago, where the live check looks for it. */
const transcript = (p, slug, ms) => writeOld(path.join(api.transcriptDirFor(path.join(p.worktrees, slug)), 's1.jsonl'), 'a', ms);
test('pipelineLive: calls that start together share one lsof, and its output counts also with exit 1', async () => {
  await withPlans({ hasPipeline: true }, async (p) => withFakeLsof(`echo 'n${path.join(p.worktrees, 'a')}'\nexit 1`, async ({ calls }) => {
    transcript(p, 'a', MIN);
    const lapi = projectRunsRoutes(ctx);
    assert.deepEqual(await Promise.all([1, 2, 3, 4, 5].map(() => lapi.pipelineLive(p, 'a'))), [true, true, true, true, true]);
    assert.equal(calls(), 1);
  }));
});
test('pipelineLive: a computer with no lsof gives not live', async () => {
  await withPlans({ hasPipeline: true }, async (p) => withFakeLsof('exit 0', async ({ bin }) => {
    transcript(p, 'a', MIN);
    rmSync(path.join(bin, 'lsof'));
    const both = process.env.PATH;
    process.env.PATH = bin;
    try { assert.equal(await projectRunsRoutes(ctx).pipelineLive(p, 'a'), false); } finally { process.env.PATH = both; }
  }));
});
test('pipelineLive: with an lsof that the time limit stops, the transcript decides, and no new lsof starts in the window', async () => {
  await withPlans({ hasPipeline: true }, async (p) => withFakeLsof('exec sleep 20', async ({ calls }) => {
    transcript(p, 'a', MIN);
    transcript(p, 'b', 11 * MIN);
    // the limit gives a slow computer time to start the shell; the window is long, so it cannot end between the two calls
    const lapi = projectRunsRoutes(ctx, { lsofMs: 3000, cwdsMs: 60000 });
    assert.equal(await lapi.pipelineLive(p, 'a'), true);
    assert.equal(calls(), 1, 'the first lsof started');
    assert.equal(await lapi.pipelineLive(p, 'b'), false);
    assert.equal(await lapi.claudeProcessCwds(), null);
    assert.equal(calls(), 1, 'the cached timeout starts no new lsof');
  }));
});
test('pipelineLive: after an lsof that stopped, a good answer decides again', async () => {
  await withPlans({ hasPipeline: true }, async (p) => withFakeLsof('exec sleep 20', async ({ calls, setLsof }) => {
    transcript(p, 'a', MIN);
    const lapi = projectRunsRoutes(ctx, { lsofMs: 3000, cwdsMs: 0 });
    assert.equal(await lapi.pipelineLive(p, 'a'), true);
    const before = calls();
    setLsof("echo 'n/example/other'");
    assert.equal(await lapi.pipelineLive(p, 'a'), false);
    assert.equal(calls(), before + 1);
  }));
});
test('claudeProcessCwds: the request log counts each lsof; exit 1 is ok, a read that the time limit stops failed', async () => {
  await withFakeLsof("echo 'n/example/a'\nexit 1", async ({ setLsof }) => {
    const counts = () => {
      const row = REQUESTS.rows('/nonexistent/request-log', 2).find((r) => r.kind === 'run' && r.name === 'lsof');
      return { ok: row?.status.ok || 0, stopped: row?.status.stopped || 0, bad: row?.bad || 0 };
    };
    const lapi = projectRunsRoutes(ctx, { lsofMs: 3000, cwdsMs: 0 });
    const a = counts();
    await lapi.claudeProcessCwds();
    const b = counts();
    assert.deepEqual(b, { ...a, ok: a.ok + 1 });
    setLsof('exec sleep 20');
    assert.equal(await lapi.claudeProcessCwds(), null);
    assert.deepEqual(counts(), { ok: b.ok, stopped: b.stopped + 1, bad: b.bad + 1 });
  });
});
test('claudeProcessCwds: the event loop is free while lsof runs', async () => {
  await withFakeLsof("sleep 0.3\necho 'n/example/a'", async () => {
    let turns = 0, on = true;
    const next = () => { turns++; if (on) setImmediate(next); };
    setImmediate(next);
    try { assert.deepEqual([...await projectRunsRoutes(ctx).claudeProcessCwds()], ['/example/a']); } finally { on = false; }
    assert.ok(turns > 1, 'the counter went up ' + turns + ' times');
  });
});
test('sessionsIn: a missing folder gives []; the folder is read again only when its mtime changes; sizes are new on each call', () => {
  const sdir = mkdtempSync(path.join(os.tmpdir(), 'runs-sessions-'));
  try {
    const sapi = projectRunsRoutes(ctx);
    assert.deepEqual(sapi.sessionsIn(path.join(sdir, 'absent'), null), []);
    const old = new Date(Date.now() - 60000);
    writeFileSync(path.join(sdir, 's1.jsonl'), 'a');
    writeFileSync(path.join(sdir, 'notes.txt'), 'x');
    utimesSync(sdir, old, old);
    assert.deepEqual(sapi.sessionsIn(sdir, null).map((s) => [s.id, s.size]), [['s1', 1]]);
    // a session that grows shows its new size, also while the folder list is cached
    writeFileSync(path.join(sdir, 's1.jsonl'), 'abc');
    assert.deepEqual(sapi.sessionsIn(sdir, null).map((s) => [s.id, s.size]), [['s1', 3]]);
    // a file added with the folder mtime put back: the cached list holds (the proof that the folder is not read again)
    writeFileSync(path.join(sdir, 's2.jsonl'), 'b');
    utimesSync(sdir, old, old);
    assert.deepEqual(sapi.sessionsIn(sdir, null).map((s) => s.id), ['s1']);
    // a new folder mtime reads the folder again; `only` limits the list
    const older = new Date(Date.now() - 120000);
    utimesSync(sdir, older, older);
    assert.deepEqual(sapi.sessionsIn(sdir, null).map((s) => s.id).sort(), ['s1', 's2']);
    assert.deepEqual(sapi.sessionsIn(sdir, new Set(['s2'])).map((s) => s.id), ['s2']);
    // a session removed after the folder read is skipped, not an empty list
    rmSync(path.join(sdir, 's2.jsonl'));
    utimesSync(sdir, older, older);
    assert.deepEqual(sapi.sessionsIn(sdir, null).map((s) => s.id), ['s1']);
  } finally { rmSync(sdir, { recursive: true, force: true }); }
});
