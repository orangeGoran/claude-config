import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, holdLock, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

test('tick on demand: without the hook, or with the watcher off, POST /api/test/tick is not found', async () => {
  for (const [prefix, extra] of [['tk-off', { DASH_TEST_TICK: '' }], ['tk-nowatch', { DASH_WATCH_MS: '0' }]]) {
    const { s, p } = await tickServer(prefix, [], extra);
    try {
      const r = await tickRaw(p);
      assert.equal(r.status, 404, prefix);
      assert.deepEqual(await r.json(), { error: 'not found' });
    } finally { await stop(s); }
  }
});

test('tick on demand: no tick runs by itself; one request runs one tick that starts a met plan, and the counter counts', async () => {
  const w = metWorld('tk-one');
  const { s, p, h } = await tickServer('tk-one', w.entries);
  try {
    // real time: longer than the first tick of a timer (2 s)
    await sleep(3000);
    assert.equal(watchJson('tk-one-web', h), null, 'no tick ran: no state');
    assert.deepEqual(argsOf(w.web), []);
    assert.deepEqual(await tick(p), { tick: 1, ran: true });
    // the state is written before the answer; the launcher (a child process) logs its line after it
    assert.ok(watchJson('tk-one-web', h).launched.met, 'the plan started in that tick');
    await until(() => argsOf(w.web).length === 1, 'the launch');
    assert.deepEqual(await tick(p), { tick: 2, ran: true });
    await quiet();
    assert.deepEqual(argsOf(w.web), ['--to-pr met.md'], 'started once');
  } finally { await stop(s); }
});

test('tick on demand: two requests at once are answered one after another', async () => {
  const api = makeRepo('tk-line-api', { pipeline: false });
  setPrs('tk-line-api', [prRow(5, 'OPEN')]);
  writeFileSync(path.join(ghData('tk-line-api'), 'delay-pr-5'), '1500');
  const web = makeRepo('tk-line-web', { plans: { slow: planText(['tk-line-api PR #5 merged']) } });
  const { s, p } = await tickServer('tk-line', [{ name: 'tk-line-api', root: api }, { name: 'tk-line-web', root: web }]);
  try {
    const done = [];
    const a = tick(p).then((x) => { done.push('a'); return x; });
    const b = tick(p).then((x) => { done.push('b'); return x; });
    const [ra, rb] = await Promise.all([a, b]);
    assert.deepEqual(done, ['a', 'b'], 'b answers after a');
    assert.ok(rb.tick > ra.tick, JSON.stringify([ra, rb]));
    assert.match(ghCalls('tk-line-api'), /pulls\/5/, 'the slow PR read ran');
  } finally { await stop(s); }
});

test('tick on demand: a tick waits for the follow-up check of a ▶ Launch during its queue check', async () => {
  const root = makeRepo('tk-q', { plans: queuePlans('one', 'two') });
  const { s, p, h } = await tickServer('tk-q', [{ name: 'tk-q', root }], { DASH_TEST_QUEUE_DELAY_MS: '3000' });
  const delays = () => s.out().split('launch queue: test delay').length - 1;
  try {
    assert.deepEqual(await launchIn('tk-q', ['one'], 'pr', p), { ok: true });
    await until(() => !existsSync(itemPath('tk-q', 'one', h)) && delays() === 1, 'the check of ▶ Launch');
    const t = tick(p);
    await until(() => delays() === 2, 'the queue check of the tick');
    const t2 = Date.now();
    assert.deepEqual(await launchIn('tk-q', ['two'], 'pr', p), { ok: true });
    await t;
    // each check waits 3000 ms. With the wait for the follow-up, the answer comes about 6000 ms after the second log line
    // (the rest of the tick's own check, then the whole follow-up); without it, before 3000 ms. t2 is taken up to one poll
    // after the log line (150 ms, or more on a busy machine), so 4500 leaves 1500 ms on each side
    assert.ok(Date.now() - t2 >= 4500, 'the tick waited for its own check and the follow-up: ' + (Date.now() - t2) + ' ms');
    assert.equal(existsSync(itemPath('tk-q', 'two', h)), false, 'the follow-up check started two');
    assert.equal(delays(), 3);
  } finally { await stop(s); }
});

test('tick on demand: DASH_TEST_QUEUE_DELAY_MS does nothing without DASH_TEST_TICK', async () => {
  const root = makeRepo('tk-qoff', { plans: queuePlans('one') });
  const { s, p } = await tickServer('tk-qoff', [{ name: 'tk-qoff', root }], { DASH_TEST_TICK: '', DASH_TEST_QUEUE_DELAY_MS: '1000' });
  try {
    assert.deepEqual(await launchIn('tk-qoff', ['one'], 'pr', p), { ok: true });
    await until(() => argsOf(root).length === 1, 'the start');
    assert.equal(s.out().includes('launch queue: test delay'), false, 'no test delay without the hook');
  } finally { await stop(s); }
});

test('tick on demand: a "did not start" check on the server state fails when the plan started', async () => {
  const w = metWorld('tk-neg');
  const { s, p, h } = await tickServer('tk-neg', w.entries);
  try {
    await ticks(1, p);
    assert.ok(watchJson('tk-neg-web', h).launched.met, 'the state says started at once, with no wait for the launcher');
  } finally { await stop(s); }
});

test('tick on demand: ▶ Launch with the hook and the queue on starts the plan with no tick request', async () => {
  const root = makeRepo('tk-launch', { plans: queuePlans('now') });
  const { s, p } = await tickServer('tk-launch', [{ name: 'tk-launch', root }]);
  try {
    assert.equal((await gateInfo(p)).on, true, 'the queue is on');
    assert.deepEqual(await launchIn('tk-launch', ['now'], 'pr', p), { ok: true });
    await until(() => argsOf(root).length === 1, 'the start');
    assert.deepEqual(argsOf(root), ['--to-pr now.md']);
  } finally { await stop(s); }
});

test('tick on demand: a cross-site request is refused and runs no tick', async () => {
  const { s, p } = await tickServer('tk-cross');
  try {
    assert.equal((await tick(p)).tick, 1);
    const r = await tickRaw(p, { Origin: 'http://evil.example.test' });
    assert.equal(r.status, 403);
    assert.equal(await r.text(), 'refused: cross-site request');
    assert.equal((await tick(p)).tick, 2, 'the refused request ran no tick');
  } finally { await stop(s); }
});

test('holdLock retries until a tick acquires the lock', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => new Response(JSON.stringify({ ran: ++calls >= 3 }), { status: 200 });
  try {
    await holdLock(12345, 5000);
    assert.equal(calls, 3);
  } finally { globalThis.fetch = originalFetch; }
});

test('tick on demand: a second server in the HOME of the main server answers ran false', async () => {
  const [p2, q2] = [await freePort(), await freePort()];
  const second = await startServer(envFor(home, p2, q2));
  extraServers.push(second);
  try {
    assert.equal((await tick()).ran, true, 'the main server holds the lock');
    assert.equal((await tick(p2)).ran, false);
    // a settle() on it names the lock in its timeout text, and holdLock() fails with the lock reason
    await assert.rejects(settle(() => false, 'never', 1000, p2), /last tick ran: false\)/);
    await assert.rejects(holdLock(p2, 1000), /timed out waiting for the test server on port \d+ holds the watcher lock/);
  } finally { await stop(second); }
});

test('tick on demand: settle() asks one tick per check, takes a thrown error as not yet, and times out', async () => {
  const { s, p } = await tickServer('tk-settle');
  try {
    const c0 = (await tick(p)).tick;
    let n = 0;
    assert.equal(await settle(() => ++n === 3 && 'yes', 'the third check', WAIT_MS, p), 'yes');
    assert.equal((await tick(p)).tick - c0 - 1, 3, 'three ticks for three checks');
    let m = 0;
    assert.equal(await settle(async () => { if (++m === 1) throw new Error('not yet'); return true; }, 'the second try', WAIT_MS, p), true);
    await assert.rejects(settle(() => false, 'never', 1000, p), /timed out waiting for never \(ticks asked: \d+, last tick ran: true\)/);
    // the own-HOME server holds its lock: holdLock() resolves
    await holdLock(p, 1000);
  } finally { await stop(s); }
});

test('tick on demand: the file asks for ticks and has no timer sleeps left', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const text = readdirSync(dir).filter((f) => /^watcher-.*\.test\.mjs$/.test(f) || f === 'watcher-helpers.mjs').map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');
  assert.ok(!text.includes('sleep(' + 'n * TICK'), 'the old ticks() sleep is gone');
  assert.ok(!text.includes('sleep(' + 'TICK'), 'no sleep of a few ticks');
  const helper = readFileSync(path.join(dir, 'watcher-helpers.mjs'), 'utf8');
  const env = helper.slice(helper.indexOf('const envFor = '), helper.indexOf('const startServer = '));
  assert.match(env, /DASH_TEST_TICK: '1'/, 'envFor() sets the hook');
});

test('the main HOME holds no project at the end: each test removes the projects it registers', () => {
  const projects = JSON.parse(readFileSync(regFile(), 'utf8')).projects;
  assert.ok(Array.isArray(projects), 'the registry has a projects list');
  assert.deepEqual(projects.map((e) => e.name), [], 'a test left these projects in the main HOME');
});
