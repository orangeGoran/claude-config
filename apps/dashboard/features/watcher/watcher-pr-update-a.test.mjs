import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

// the plan of the tests with a live run, with the pid: the live check reads the processes of the whole computer
const LIVE = 'pr-live-' + process.pid;

test("PR update: the owner's chain — B and C get 1.6.0, then B gets 1.7.0 after a clean merge", async () => {
  const w = prWorld('pu-chain');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const c = prBranch(w, 'auto/pr-c', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    register([w.entry]);
    await seen(w.name);
    const mainA = mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    const ev = await waitPrUpdates(w.name, 2);
    assert.deepEqual(ev.map((e) => [e.number, e.result, e.version, e.after]).sort(), [[41, 'updated', '1.6.0', 40], [42, 'updated', '1.6.0', 40]]);
    for (const br of ['auto/pr-b', 'auto/pr-c']) {
      assert.equal(pkgAt(w, br).version, '1.6.0');
      const lock = lockAt(w, br);
      assert.equal(lock.version, '1.6.0');
      assert.equal(lock.packages[''].version, '1.6.0');
      assert.equal(git(w.origin, 'rev-parse', br + '^2'), mainA, 'the second parent is origin/main');
      assert.equal(git(w.origin, 'log', '-1', '--format=%s', br), 'chore: merge main into ' + br + ', version 1.6.0');
    }
    assert.equal(ev.find((e) => e.number === 41).sha, headOf(w, 'auto/pr-b'));
    assert.equal(ev.find((e) => e.number === 41).worktree, 'none');
    assert.equal(prNotes(w.name).length, 0, 'no notification for an update');
    // the rows carry the pushed heads, then C merges with a squash
    const b2 = headOf(w, 'auto/pr-b'), c2 = headOf(w, 'auto/pr-c');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b2), prow(w, 42, 'auto/pr-c', c2)]);
    await ticks(2);
    const mainC = mergeOnOrigin(w, 'auto/pr-c', { squash: true });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b2), prow(w, 42, 'auto/pr-c', c2, 'MERGED')]);
    const ev2 = await waitPrUpdates(w.name, 3);
    assert.deepEqual([ev2[2].number, ev2[2].result, ev2[2].version, ev2[2].after], [41, 'updated', '1.7.0', 42]);
    assert.equal(pkgAt(w, 'auto/pr-b').version, '1.7.0');
    assert.equal(lockAt(w, 'auto/pr-b').packages[''].version, '1.7.0');
    assert.equal(headOf(w, 'main'), mainC, 'the dashboard never pushes main');
  } finally { unregister([w.name]); }
});

test('PR update: a real version conflict takes our side and gives the next step', async () => {
  const w = prWorld('pu-patch');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const e = prBranch(w, 'auto/pr-e', { version: '1.4.1' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-e', e)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-e', e)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated', JSON.stringify(ev));
    assert.equal(ev.version, '1.5.1');
    assert.equal(pkgAt(w, 'auto/pr-e').version, '1.5.1');
    const lock = lockAt(w, 'auto/pr-e');
    assert.equal(lock.version, '1.5.1');
    assert.equal(lock.packages[''].version, '1.5.1');
    for (const f of ['package.json', 'package-lock.json'])
      assert.doesNotMatch(git(w.origin, 'show', 'auto/pr-e:' + f), /^(<{7}|={7}|>{7})/m);
  } finally { unregister([w.name]); }
});

test('PR update: a dependency line next to the version line is a real conflict', async () => {
  const w = prWorld('pu-deps', { deps: { x: '^1.0.0' } });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0', deps: { x: '^2.0.0' } });
    const f = prBranch(w, 'auto/pr-f', { version: '1.4.1', deps: { x: '^3.0.0' } });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-f', f)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-f', f)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'stopped');
    assert.equal(ev.kind, 'conflict');
    assert.ok(ev.files.includes('package-lock.json'), JSON.stringify(ev));
    assert.equal(headOf(w, 'auto/pr-f'), f);
  } finally { unregister([w.name]); }
});

test('PR update: a real conflict stops, the branch stays and the owner gets one notification', async () => {
  const w = prWorld('pu-conflict', { plans: { 'pr-d': '# Plan: pr-d\n' } });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0', file: 'README.md', text: 'line one from A\nline two\n' });
    const d = prBranch(w, 'auto/pr-d', { version: '1.5.0', file: 'README.md', text: 'line one from D\nline two\n' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 43, 'auto/pr-d', d)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 43, 'auto/pr-d', d)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'stopped');
    assert.equal(ev.kind, 'conflict');
    assert.deepEqual(ev.files, ['README.md']);
    assert.equal(headOf(w, 'auto/pr-d'), d, 'the branch stays as it was');
    await settle(() => prNotes(w.name).length, 'the stop notification');
    await ticks(2);
    await quiet();
    const n = prNotes(w.name);
    assert.equal(n.length, 1, 'one notification');
    assert.ok(n[0].includes('PR needs a merge') && n[0].includes('PR #43') && n[0].includes('/merge-parent'), n[0]);
    assert.equal((await prUpdateEvents(w.name)).length, 1, 'one event');
    // the chat's status line reads the stop from the plan row while the PR head is still d
    assert.deepEqual(watchJson(w.name).prStops['auto/pr-d'].files, ['README.md']);
    const row = await settle(async () => (await plan(w.name, 'pr-d'))?.prUpdate, 'the stop on the plan row');
    assert.deepEqual([row.state, row.kind, row.reason, row.files], ['stopped', 'conflict', 'merge conflict in README.md', ['README.md']]);
    const dirs = readdirSync(updateDir(w.name)).filter((x) => statSync(path.join(updateDir(w.name), x)).isDirectory());
    assert.deepEqual(dirs, [], 'no temporary worktree folder is left');
    assert.equal(git(w.root, 'worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).length, 1,
      'no update worktree is left in git');
  } finally { unregister([w.name]); }
});

test('PR update: a version file that is not a package.json stops with a version hint', async () => {
  const w = prWorld('pu-pyproject', { files: { [VALIDATE]: CV('pyproject.toml') } });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const c = prBranch(w, 'auto/pr-c', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    await ticks(3);
    assert.equal((await prUpdateEvents(w.name)).length, 1, 'one event per merge, not one per PR');
    assert.equal(ev.number, null);
    assert.equal(ev.result, 'stopped');
    assert.equal(ev.kind, 'version');
    assert.match(ev.reason, /pyproject\.toml is not a package\.json/);
    const n = prNotes(w.name);
    assert.equal(n.length, 1);
    assert.ok(n[0].includes('Set the version by hand'), n[0]);
    assert.equal(headOf(w, 'auto/pr-b'), b);
    assert.equal(headOf(w, 'auto/pr-c'), c);
  } finally { unregister([w.name]); }
});

test('PR update: a version file that is not a package.json makes no stop when no auto/ PR is open', async () => {
  const w = prWorld('pu-pyquiet', { files: { [VALIDATE]: CV('pyproject.toml') } });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED')]);
    await settle(async () => ofType(await events(w.name), 'pr-merged').length && !Object.keys(watchJson(w.name).prBases).length,
      'the base is read', 30000);
    await ticks(2);
    await quiet();
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.equal(prNotes(w.name).length, 0, 'no notification');
  } finally { unregister([w.name]); }
});

test('PR update: a lock file with no version for the version file is left as it is', async () => {
  const webPkg = (v) => JSON.stringify({ name: 'web', version: v }, null, 2) + '\n';
  const w = prWorld('pu-sublock', { files: { [VALIDATE]: CV('web/package.json'), 'web/package.json': webPkg('1.4.0') } });
  try {
    const a = prBranch(w, 'auto/pr-a', { file: 'web/package.json', text: webPkg('1.5.0') });
    const b = prBranch(w, 'auto/pr-b', { file: 'web/package.json', text: webPkg('1.5.0') });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated', JSON.stringify(ev));
    assert.equal(ev.version, '1.6.0');
    assert.equal(JSON.parse(git(w.origin, 'show', 'auto/pr-b:web/package.json')).version, '1.6.0');
    assert.deepEqual(lockAt(w, 'auto/pr-b'), lockAt(w, 'main'), 'the root lock file of another package stays');
  } finally { unregister([w.name]); }
});

test('PR update: a failed open-PR list keeps the queue', async () => {
  const w = prWorld('pu-faillist');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    writeFileSync(path.join(ghData(w.name), 'fail-open-list'), 'HTTP 502');
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    await settle(async () => ofType(await events(w.name), 'pr-merged').length, 'the pr-merged event');
    await ticks(3);
    assert.ok(watchJson(w.name).prBases.main, 'the base stays queued');
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.equal(headOf(w, 'auto/pr-b'), b);
    unlinkSync(path.join(ghData(w.name), 'fail-open-list'));
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated');
  } finally { unregister([w.name]); }
});

test('PR update: more than 1000 open PRs keeps the queue', async () => {
  const w = prWorld('pu-many');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const many = Array.from({ length: 1000 }, (_, i) => prow(w, 100 + i, 'auto/many-' + i, 'c'.repeat(40)));
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), ...many]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), ...many]);
    await settle(async () => ofType(await events(w.name), 'pr-merged').length, 'the pr-merged event', 30000);
    await ticks(3);
    assert.ok(watchJson(w.name).prBases.main, 'the base stays queued');
    assert.deepEqual(watchJson(w.name).prUpdates, {});
    assert.equal((await prUpdateEvents(w.name)).length, 0);
  } finally { unregister([w.name]); }
});

test('PR update: a row head that is not the branch head waits, then updates', async () => {
  const w = prWorld('pu-head');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    // the row keeps prRow()'s made-up a…a head
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prRow(41, 'OPEN', { headRefName: 'auto/pr-b', headRepo: 'example/' + w.name, baseRepo: 'example/' + w.name })]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prRow(41, 'OPEN', { headRefName: 'auto/pr-b', headRepo: 'example/' + w.name, baseRepo: 'example/' + w.name })]);
    await settle(() => watchJson(w.name)?.prUpdates?.['auto/pr-b']?.lastReason, 'the queued PR', 30000);
    await ticks(3);
    assert.equal(watchJson(w.name).prUpdates['auto/pr-b'].lastReason, 'the branch changed');
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.equal(headOf(w, 'auto/pr-b'), b);
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated');
  } finally { unregister([w.name]); }
});

test('PR update: a nested auto/ branch is skipped and the queue goes on', async () => {
  const w = prWorld('pu-nested');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const t = prBranch(w, 'auto/team/feature', { version: '1.5.0' });
    const rows = (s) => [prow(w, 40, 'auto/pr-a', a, s), prow(w, 41, 'auto/pr-b', b), prow(w, 44, 'auto/team/feature', t)];
    setPrs(w.name, rows('OPEN'));
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, rows('MERGED'));
    const ev = await waitPrUpdates(w.name, 2);
    const nested = ev.find((e) => e.branch === 'auto/team/feature');
    assert.equal(nested.result, 'skipped');
    assert.equal(nested.reason, 'not a plan branch');
    assert.equal(ev.find((e) => e.branch === 'auto/pr-b').result, 'updated');
    assert.equal(headOf(w, 'auto/team/feature'), t);
    assert.ok(!existsSync(path.join(updateDir(w.name), 'team')), 'no folder or lock with a / is made');
    assert.ok(readdirSync(updateDir(w.name)).every((x) => !x.startsWith('team')));
  } finally { unregister([w.name]); }
});

test('PR update: the version file is read from the base that is merged', async () => {
  const w = prWorld('pu-movedbase');
  const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)', 'skill-auto-pipeline ' + LIVE + '.md'], { stdio: 'ignore' });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/' + LIVE, { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/' + LIVE, b)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/' + LIVE, b)]);
    await settle(() => watchJson(w.name)?.prUpdates?.['auto/' + LIVE]?.lastReason === 'busy', 'the busy PR', 30000);
    commitOnMain(w, VALIDATE, CV('pyproject.toml'));
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'stopped');
    assert.equal(ev.kind, 'version');
    assert.equal(headOf(w, 'auto/' + LIVE), b);
  } finally { helper.kill(); unregister([w.name]); }
});

test('PR update: a stale lock file does not hold the plan', async () => {
  const w = prWorld('pu-stale');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const c = prBranch(w, 'auto/pr-c', { version: '1.5.0' });
    const rows = (s) => [prow(w, 40, 'auto/pr-a', a, s), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)];
    setPrs(w.name, rows('OPEN'));
    register([w.entry]);
    await seen(w.name);
    // a PID that has exited, and a file that is not JSON
    const deadPid = +execFileSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
    mkdirSync(updateDir(w.name), { recursive: true });
    writeFileSync(path.join(updateDir(w.name), 'pr-b.lock'), JSON.stringify({ pid: deadPid, cmd: 'node server.mjs' }));
    writeFileSync(path.join(updateDir(w.name), 'pr-c.lock'), 'not json');
    for (const slug of ['pr-b', 'pr-c']) {
      const r = await fetch(`http://127.0.0.1:${port}/api/launch`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project: w.name, items: [{ slug, mode: 'pr' }] }) });
      assert.equal(r.status, 200, slug + ' is not held by a stale lock');
    }
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, rows('MERGED').map((r, i) => (i ? { ...r, state: 'OPEN', mergedAt: null } : r)));
    const ev = await waitPrUpdates(w.name, 2);
    assert.deepEqual(ev.map((e) => e.result), ['updated', 'updated']);
    assert.ok(!existsSync(path.join(updateDir(w.name), 'pr-b.lock')));
    assert.ok(!existsSync(path.join(updateDir(w.name), 'pr-c.lock')));
  } finally { unregister([w.name]); }
});

test('PR update: a fork PR with the same branch name is not touched', async () => {
  const w = prWorld('pu-fork');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const fork = prow(w, 41, 'auto/pr-b', b, 'OPEN', { headRepo: 'someone/web' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), fork]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), fork]);
    await settle(() => watchJson(w.name)?.prBases && !Object.keys(watchJson(w.name).prBases).length
      && ofType(readFileSync(path.join(stateDir(w.name), 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)), 'pr-merged').length,
    'the base is read', 30000);
    await ticks(2);
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.deepEqual(watchJson(w.name).prUpdates, {});
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { unregister([w.name]); }
});

test('PR update: a stale lock-file version is fixed after a clean merge', async () => {
  const w = prWorld('pu-lockfix');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const g = prBranch(w, 'auto/pr-g', { version: '1.6.0', lockVersion: '1.4.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-g', g)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-g', g)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated', JSON.stringify(ev));
    assert.equal(ev.version, '1.6.0');
    assert.equal(pkgAt(w, 'auto/pr-g').version, '1.6.0');
    const lock = lockAt(w, 'auto/pr-g');
    assert.equal(lock.version, '1.6.0');
    assert.equal(lock.packages[''].version, '1.6.0');
  } finally { unregister([w.name]); }
});

test('PR update: an empty VERSION_FILE means merge only', async () => {
  const w = prWorld('pu-noversion', { files: { [VALIDATE]: CV('') } });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.4.1' });
    const c = prBranch(w, 'auto/pr-c');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    const ev = await waitPrUpdates(w.name, 2);
    const eb = ev.find((e) => e.number === 41), ec = ev.find((e) => e.number === 42);
    assert.equal(eb.result, 'stopped');
    assert.equal(eb.kind, 'conflict');
    assert.equal(ec.result, 'updated');
    assert.equal('version' in ec, false);
    assert.equal(pkgAt(w, 'auto/pr-c').version, '1.5.0', 'the base version, unchanged');
  } finally { unregister([w.name]); }
});

test('PR update: a queue saved before a restart runs after it', async () => {
  const w = prWorld('pu-restart');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    mkdirSync(stateDir(w.name), { recursive: true });
    const at = new Date().toISOString();
    writeFileSync(path.join(stateDir(w.name), 'watch.json'), JSON.stringify({ prs: { 40: { state: 'MERGED' }, 41: { state: 'OPEN' } },
      since: ago(3600000), checkedAt: at, prBases: { main: { after: 40, branch: 'auto/pr-a', at } } }));
    register([w.entry]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated');
    assert.equal(ev.after, 40);
    assert.equal(ofType(await events(w.name), 'pr-merged').length, 0, 'no second pr-merged event');
  } finally { unregister([w.name]); }
});

test('PR update: a base that cannot be read is dropped after 24 hours', async () => {
  const w = prWorld('pu-gonebase');
  try {
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 41, 'auto/pr-b', b)]);
    mkdirSync(stateDir(w.name), { recursive: true });
    const old = ago(25 * 3600000), now = new Date().toISOString();
    // `gone` is a deleted base branch: its fetch fails on every tick
    writeFileSync(path.join(stateDir(w.name), 'watch.json'), JSON.stringify({ prs: { 41: { state: 'OPEN' } },
      since: ago(3600000), checkedAt: now,
      prBases: { gone: { after: 40, branch: 'auto/pr-a', at: old } },
      prUpdates: { 'auto/pr-b': { number: 41, base: 'gone', after: 40, at: old, head: b } } }));
    register([w.entry]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.deepEqual([ev.number, ev.result, ev.base], [41, 'skipped', 'gone']);
    assert.match(ev.reason, /^not updated for 24 hours: cannot read origin\/gone/);
    await settle(() => { const j = watchJson(w.name); return j && !Object.keys(j.prBases).length && !Object.keys(j.prUpdates).length; },
      'an empty queue');
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { unregister([w.name]); }
});

test('PR update: a PR closed during the update gets no push, and the lock blocks a launch', async () => {
  const w = prWorld('pu-closed');
  const [p2, q2] = [await freePort(), await freePort()];
  const second = await startServer(envFor(home, p2, q2, { DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
  extraServers.push(second);
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    writeFileSync(path.join(ghData(w.name), 'delay-pr-41'), '8000');
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    // the tick holds in the slow check before the push: the test acts during it
    const t = tick();
    await until(() => /pulls\/41 /.test(ghCalls(w.name)), 'the check before the push', 30000);
    const call = (p, route, data) => fetch(`http://127.0.0.1:${p}${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data) }).then(async (r) => ({ status: r.status, body: await r.json() }));
    for (const [route, data] of [['/api/launch', { project: w.name, items: [{ slug: 'pr-b', mode: 'pr' }] }],
      ['/api/resume', { project: w.name, slug: 'pr-b' }], ['/api/cleanup', { project: w.name, slug: 'pr-b' }]]) {
      const r = await call(port, route, data);
      assert.equal(r.status, 409, route);
      assert.match(r.body.output, /PR update is running/, route);
    }
    const r2 = await call(p2, '/api/launch', { project: w.name, items: [{ slug: 'pr-b', mode: 'pr' }] });
    assert.equal(r2.status, 409, 'the second dashboard sees the lock file');
    assert.match(r2.body.output, /PR update is running/);
    // Push, Discard and the chat refuse with their lock texts, in this dashboard and in the second one
    for (const p of [port, p2]) {
      for (const route of ['/api/local-push', '/api/local-discard']) {
        const r = await call(p, route, { project: w.name, slug: 'pr-b', head: 'a'.repeat(40), sig: 'b'.repeat(40) });
        assert.equal(r.body.ok, false, route);
        assert.equal(r.body.output, 'A Push, Discard or PR update is running in this plan already.', route);
      }
      const chat = await call(p, '/api/chat/send', { project: w.name, slug: 'pr-b', text: 'hello' });
      assert.equal(chat.body.ok, false);
      assert.equal(chat.body.output, 'A Push, Discard or PR update is running in this plan. Send it when that has finished.');
    }
    writeFileSync(path.join(ghData(w.name), 'pr-41.json'), JSON.stringify({ merged_at: null, state: 'closed', baseRefName: 'main' }));
    await t;
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'skipped');
    assert.equal(ev.reason, 'the PR changed during the update');
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { await stop(second); unregister([w.name]); }
});

test('PR update: a PR merged or moved to another base before the push gets no push', async () => {
  const w = prWorld('pu-changed');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const c = prBranch(w, 'auto/pr-c', { version: '1.5.0' });
    const rows = (s) => [prow(w, 40, 'auto/pr-a', a, s), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)];
    setPrs(w.name, rows('OPEN'));
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, rows('MERGED'));
    // the open-PR list still shows both as open on main; the single-PR read before the push does not
    writeFileSync(path.join(ghData(w.name), 'pr-41.json'), JSON.stringify({ merged_at: new Date().toISOString(), state: 'closed', baseRefName: 'main' }));
    writeFileSync(path.join(ghData(w.name), 'pr-42.json'), JSON.stringify({ merged_at: null, state: 'open', baseRefName: 'develop' }));
    const ev = await waitPrUpdates(w.name, 2);
    for (const n of [41, 42]) {
      const e = ev.find((x) => x.number === n);
      assert.equal(e.result, 'skipped', JSON.stringify(e));
      assert.equal(e.reason, 'the PR changed during the update');
    }
    assert.equal(headOf(w, 'auto/pr-b'), b);
    assert.equal(headOf(w, 'auto/pr-c'), c);
  } finally { unregister([w.name]); }
});

test('PR update: turning it off clears a saved queue', async () => {
  const w = prWorld('pu-offqueue', { entry: { autoUpdatePrs: false } });
  try {
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 41, 'auto/pr-b', b)]);
    mkdirSync(stateDir(w.name), { recursive: true });
    const at = new Date().toISOString();
    writeFileSync(path.join(stateDir(w.name), 'watch.json'), JSON.stringify({ prs: { 41: { state: 'OPEN' } }, since: ago(3600000), checkedAt: at,
      prBases: { main: { after: 40, branch: 'auto/pr-a', at } },
      prUpdates: { 'auto/pr-b': { number: 41, base: 'main', after: 40, at, head: b } } }));
    register([w.entry]);
    await settle(() => { const j = watchJson(w.name); return j && j.checkedAt !== at && !Object.keys(j.prBases).length && !Object.keys(j.prUpdates).length; },
      'the cleared queue', 30000);
    await ticks(2);
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { unregister([w.name]); }
});

test('PR update: a queued PR that waited 24 hours is dropped with its last reason', async () => {
  const w = prWorld('pu-expired');
  try {
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 41, 'auto/pr-b', b)]);
    mkdirSync(stateDir(w.name), { recursive: true });
    const old = ago(25 * 3600000), now = new Date().toISOString();
    writeFileSync(path.join(stateDir(w.name), 'watch.json'), JSON.stringify({ prs: { 41: { state: 'OPEN' } }, since: ago(3600000), checkedAt: now,
      prUpdates: { 'auto/pr-b': { number: 41, base: 'main', after: 40, at: old, head: b, lastReason: 'busy' } } }));
    register([w.entry]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.deepEqual([ev.number, ev.result, ev.reason], [41, 'skipped', 'not updated for 24 hours: busy']);
    assert.equal(headOf(w, 'auto/pr-b'), b, 'no push');
  } finally { unregister([w.name]); }
});

test('PR update: a PR that holds the base already is up to date, and old update files are cleaned', async () => {
  const w = prWorld('pu-uptodate');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    // made after the merge: it holds the new main already
    const b = prBranch(w, 'auto/pr-b', { version: '1.6.0' });
    // the leftovers of a server that died: a temporary worktree folder and a temporary lock file
    const deadPid = +execFileSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
    mkdirSync(path.join(updateDir(w.name), 'pr-z.' + deadPid), { recursive: true });
    writeFileSync(path.join(updateDir(w.name), 'pr-z.lock.' + deadPid), '{}');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'up-to-date');
    assert.equal('sha' in ev, false);
    assert.equal(headOf(w, 'auto/pr-b'), b, 'no push');
    assert.ok(!existsSync(path.join(updateDir(w.name), 'pr-z.' + deadPid)), 'the dead folder is removed');
    assert.ok(!existsSync(path.join(updateDir(w.name), 'pr-z.lock.' + deadPid)), 'the dead temporary lock file is removed');
  } finally { unregister([w.name]); }
});

test('PR update: a version conflict in the lock file only, with no version step in the PR, stops with a version hint', async () => {
  const w = prWorld('pu-nostep');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    // package.json stays at the merge base's 1.4.0; only the lock file's version lines change
    const k = prBranch(w, 'auto/pr-k', { version: '1.4.0', lockVersion: '1.4.9' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-k', k)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-k', k)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'stopped', JSON.stringify(ev));
    assert.equal(ev.kind, 'version');
    assert.equal(ev.reason, 'the version lines conflict, but the PR made no version step');
    assert.equal(headOf(w, 'auto/pr-k'), k);
    const n = await settle(() => prNotes(w.name)[0], 'the stop notification');
    assert.ok(n.includes('Set the version by hand'), n);
  } finally { unregister([w.name]); }
});

test('PR update: the temporary update worktree does not show in the worktree list', async () => {
  const w = prWorld('pu-wtlist', { githubPath: true });
  const extra = path.join(tmp, 'pu-wtlist-extra');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    // the check before the push waits long enough for the worktree list to load (its first read comes after the worktree is made; then it is cached for 30 s)
    writeFileSync(path.join(ghData(w.name), 'delay-pr-41'), '25000');
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    // the tick holds in the slow check before the push: the test reads the worktree list during it
    const t = tick();
    await until(() => /pulls\/41 /.test(ghCalls(w.name)), 'the check before the push', 30000);
    const tmpWt = readdirSync(updateDir(w.name)).find((x) => statSync(path.join(updateDir(w.name), x)).isDirectory());
    assert.ok(tmpWt, 'the temporary worktree exists while the update waits');
    // a worktree made now shows once the list was read again, so the list was read while the update worktree existed
    git(w.root, 'worktree', 'add', '-q', '--detach', extra, 'main');
    const list = await until(async () => {
      const st = await (await fetch(`http://127.0.0.1:${port}/api/state`)).json();
      const wts = (st.find((x) => x.name === w.name) || {}).worktrees || [];
      return wts.some((x) => x.path === extra) && wts;
    }, 'the refreshed worktree list', 25000);
    assert.ok(list.every((x) => !x.path.includes(path.sep + 'pr-update' + path.sep)), JSON.stringify(list.map((x) => x.path)));
    await t;
    await waitPrUpdates(w.name, 1);
  } finally {
    try { git(w.root, 'worktree', 'remove', '--force', extra); } catch {}
    unregister([w.name]);
  }
});

test('PR update: at most 3 PRs update in one tick, the 4th in the next', async () => {
  const w = prWorld('pu-cap');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const heads = {};
    for (const n of [41, 42, 43, 44]) heads[n] = prBranch(w, 'auto/pr-' + n, { version: '1.5.0' });
    const rows = (s) => [prow(w, 40, 'auto/pr-a', a, s), ...[41, 42, 43, 44].map((n) => prow(w, n, 'auto/pr-' + n, heads[n]))];
    setPrs(w.name, rows('OPEN'));
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, rows('MERGED'));
    const ev = await waitPrUpdates(w.name, 4);
    assert.deepEqual(ev.map((e) => e.result), ['updated', 'updated', 'updated', 'updated']);
    // the check before each push is one `pulls/<n>` call; a new tick starts with the `sort=updated` read
    const calls = ghCalls(w.name).split('\n');
    const at = (re, from = 0) => calls.findIndex((l, i) => i >= from && re.test(l));
    const third = at(/pulls\/43 /), fourth = at(/pulls\/44 /);
    assert.ok(third >= 0 && fourth > third, 'both checks ran');
    const tickBetween = at(/sort=updated/, third);
    assert.ok(tickBetween > third && tickBetween < fourth, 'the 4th update ran in a later tick');
  } finally { unregister([w.name]); }
});

test('PR update: a refused push stops with a git hint and leaves the branch', async () => {
  const w = prWorld('pu-refused');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    // a ref lock on the remote: the branch reads as before, but a push to it fails
    const refLock = path.join(w.origin, 'refs', 'heads', 'auto', 'pr-b.lock');
    writeFileSync(refLock, '');
    try {
      setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
      const [ev] = await waitPrUpdates(w.name, 1);
      assert.equal(ev.result, 'stopped', JSON.stringify(ev));
      assert.equal(ev.kind, 'git');
      assert.match(ev.reason, /^git push refused/);
      const n = await settle(() => prNotes(w.name)[0], 'the stop notification');
      assert.ok(n.includes('The next merge tries again'), n);
    } finally { unlinkSync(refLock); }
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { unregister([w.name]); }
});

test('PR update: the watcher does not auto-start a plan that a PR update holds', async () => {
  const w = prWorld('pu-autostart', { plans: { 'pr-h': planText(['pu-autostart PR #40 merged']) } });
  // the plan goes to origin: a met plan that is not on origin/main waits for the push (#313)
  git(w.root, 'add', '.plans/pr-h.md'); git(w.root, 'commit', '-qm', 'plan pr-h'); git(w.root, 'push', '-q', 'origin', 'main');
  const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore' });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a)]);
    register([w.entry]);
    await seen(w.name);
    await sleep(300);
    // a lock file of another live server of this HOME: the PID runs the command the file names
    const cmd = execFileSync('ps', ['-p', String(helper.pid), '-o', 'command='], { encoding: 'utf8' }).trim();
    mkdirSync(updateDir(w.name), { recursive: true });
    writeFileSync(path.join(updateDir(w.name), 'pr-h.lock'), JSON.stringify({ pid: helper.pid, cmd }));
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED')]);
    await settle(async () => ofType(await events(w.name), 'wait-met').length, 'the wait-met event', 30000);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(w.root), [], 'no auto-start while the PR update holds the plan');
    helper.kill();
    const lines = await settle(() => argsOf(w.root).length && argsOf(w.root), 'the auto-start after the holder stops', 30000);
    assert.deepEqual(lines, ['--to-pr pr-h.md']);
  } finally { helper.kill(); unregister([w.name]); }
});

test('PR update: a clean merge with no package.json version is pushed', async () => {
  const w = prWorld('pu-nopkg', { pkg: false });
  try {
    const a = prBranch(w, 'auto/pr-a');
    const b = prBranch(w, 'auto/pr-b');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    const mainA = mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated');
    assert.equal('version' in ev, false);
    assert.equal(git(w.origin, 'rev-parse', 'auto/pr-b^2'), mainA);
    assert.equal(git(w.origin, 'log', '-1', '--format=%s', 'auto/pr-b'), 'chore: merge main into auto/pr-b');
  } finally { unregister([w.name]); }
});

test('PR update: off with autoUpdatePrs false', async () => {
  const w = prWorld('pu-off', { entry: { autoUpdatePrs: false } });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b)]);
    await settle(async () => ofType(await events(w.name), 'pr-merged').length, 'the pr-merged event');
    await ticks(3);
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.deepEqual(watchJson(w.name).prBases, {});
    assert.equal(headOf(w, 'auto/pr-b'), b);
  } finally { unregister([w.name]); }
});

test('PR update: only open auto/ PRs on the same base', async () => {
  const w = prWorld('pu-filter');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const x = prBranch(w, 'feature/x', { version: '1.5.0' });
    const dv = prBranch(w, 'auto/pr-dev', { version: '1.5.0' });
    const cl = prBranch(w, 'auto/pr-closed', { version: '1.5.0' });
    const rows = (s) => [prow(w, 40, 'auto/pr-a', a, s), prow(w, 41, 'feature/x', x), prow(w, 42, 'auto/pr-dev', dv, 'OPEN', { baseRefName: 'develop' }),
      prow(w, 43, 'auto/pr-closed', cl, 'CLOSED')];
    setPrs(w.name, rows('OPEN'));
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, rows('MERGED'));
    await settle(async () => ofType(await events(w.name), 'pr-merged').length && !Object.keys(watchJson(w.name).prBases).length, 'the base is read', 30000);
    await ticks(2);
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.deepEqual(watchJson(w.name).prBases, {});
    assert.deepEqual(watchJson(w.name).prUpdates, {});
    assert.deepEqual([headOf(w, 'feature/x'), headOf(w, 'auto/pr-dev'), headOf(w, 'auto/pr-closed')], [x, dv, cl]);
  } finally { unregister([w.name]); }
});

test('PR update: a live run waits, and is updated when it stops', async () => {
  const w = prWorld('pu-live');
  const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)', 'skill-auto-pipeline ' + LIVE + '.md'], { stdio: 'ignore' });
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/' + LIVE, { version: '1.5.0' });
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/' + LIVE, b)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/' + LIVE, b)]);
    await settle(() => watchJson(w.name)?.prUpdates?.['auto/' + LIVE], 'the queued PR', 30000);
    await ticks(3);
    assert.equal((await prUpdateEvents(w.name)).length, 0);
    assert.equal(watchJson(w.name).prUpdates['auto/' + LIVE].lastReason, 'busy');
    assert.equal(headOf(w, 'auto/' + LIVE), b);
    helper.kill();
    const [ev] = await waitPrUpdates(w.name, 1);
    assert.equal(ev.result, 'updated');
  } finally { helper.kill(); unregister([w.name]); }
});

test('PR update: the run worktree moves forward when clean, and a dirty one is skipped', async () => {
  const w = prWorld('pu-wt');
  try {
    const a = prBranch(w, 'auto/pr-a', { version: '1.5.0' });
    const b = prBranch(w, 'auto/pr-b', { version: '1.5.0' });
    const c = prBranch(w, 'auto/pr-c', { version: '1.5.0' });
    git(w.root, 'fetch', '-q', 'origin');
    const wtB = path.join(tmp, 'worktrees', w.name, 'pr-b'), wtC = path.join(tmp, 'worktrees', w.name, 'pr-c');
    git(w.root, 'worktree', 'add', '-q', '-b', 'auto/pr-b', wtB, 'origin/auto/pr-b');
    git(w.root, 'worktree', 'add', '-q', '-b', 'auto/pr-c', wtC, 'origin/auto/pr-c');
    writeFileSync(path.join(wtC, 'README.md'), 'an edit of the owner\n');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    register([w.entry]);
    await seen(w.name);
    mergeOnOrigin(w, 'auto/pr-a');
    setPrs(w.name, [prow(w, 40, 'auto/pr-a', a, 'MERGED'), prow(w, 41, 'auto/pr-b', b), prow(w, 42, 'auto/pr-c', c)]);
    const ev = await waitPrUpdates(w.name, 2);
    const eb = ev.find((e) => e.number === 41), ec = ev.find((e) => e.number === 42);
    assert.equal(eb.result, 'updated');
    assert.equal(eb.worktree, 'moved');
    assert.equal(git(wtB, 'rev-parse', 'HEAD'), headOf(w, 'auto/pr-b'));
    assert.equal(ec.result, 'skipped');
    assert.equal(ec.reason, 'the run worktree has 1 changed files');
    assert.equal(headOf(w, 'auto/pr-c'), c);
    assert.equal(prNotes(w.name).length, 0, 'no notification for a skip');
  } finally { unregister([w.name]); }
});
