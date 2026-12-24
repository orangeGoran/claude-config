import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
 * the later ones print the run mark of the plan `a`; `calls()` counts them and `setFails(n)` changes the limit.
 */
const withFakePs = async (fails, fn) => {
  const fdir = testTmpDir('runs-ps-');
  const bin = path.join(fdir, 'bin'), count = path.join(fdir, 'calls'), limit = path.join(fdir, 'fails');
  const setFails = (n) => writeFileSync(limit, n + '\n');
  mkdirSync(bin);
  writeFileSync(count, '');
  setFails(fails);
  writeFileSync(path.join(bin, 'ps'), `#!/bin/sh\necho x >> '${count}'\nn=$(wc -l < '${count}')\nread f < '${limit}'\n`
    + `[ "$n" -le "$f" ] && exit 1\necho 'skill-auto-pipeline a.md'\n`, { mode: 0o755 });
  writeFileSync(path.join(bin, 'lsof'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const oldPath = process.env.PATH;
  process.env.PATH = bin + path.delimiter + oldPath;
  const papi = projectRunsRoutes(ctx);
  try { await fn({ live: () => papi.pipelineLive(proj, 'a'), calls: () => readFileSync(count, 'utf8').split('\n').length - 1, setFails }); }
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
