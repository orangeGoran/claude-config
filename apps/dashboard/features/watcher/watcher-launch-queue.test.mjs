import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

// ---- the start log of the gap tests: the server time of each start ----
// like PIPE_SCRIPT, and each start appends "<launch-last.json with no spaces> <arguments>" to starts.log;
// noteStart() writes launch-last.json before the launcher starts, so the line holds the server time of this start
const START_SCRIPT = PIPE_SCRIPT +
  `printf '%s %s\\n' "$(tr -d ' \\n' < "$HOME/.claude/pipeline-dashboard/launch-last.json")" "$*" >> "$(dirname "$0")/starts.log"\n`;
/** Reads the start log of a repo as [{ at, args }]; a start line with a bad time gives at NaN. */
const startsOf = (root) => {
  const f = path.join(root, '.claude', 'scripts', 'starts.log');
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf8').split('\n').filter(Boolean).map((line) => {
    const cut = line.indexOf(' ');
    const word = cut < 0 ? line : line.slice(0, cut);
    const args = cut < 0 ? '' : line.slice(cut + 1);
    let at = NaN;
    try { const v = JSON.parse(word); if (v && typeof v === 'object' && typeof v.at === 'number') at = v.at; } catch {}
    return { at, args };
  });
};
/** Gives the first start of a repo whose arguments start with prefix, or undefined. */
const startOf = (root, prefix) => startsOf(root).find((s) => s.args.startsWith(prefix));
/** Waits with ticks on port p until done() is true, and gives the reasons of each queued state of the plan that it saw. */
const gapWait = async (name, slug, done, p) => {
  const reasons = [];
  await settle(async () => {
    const l = await launchOf(name, slug, p);
    if (l && l.state === 'queued') reasons.push(l.reason);
    return done();
  }, name + '/' + slug + ' to start after the gap', WAIT_MS, p);
  return reasons;
};
const GAP_REASON = /^next start in \d+ s$/;
/** Checks that each queued state seen has no reason or the gap reason: a missed state passes. */
const gapReasonsOk = (reasons, slug) => {
  for (const r of reasons) assert.ok(r === null || GAP_REASON.test(r), slug + ' was held only by the gap, not by: ' + r);
};
const SLOW = 'a launcher read a later start: the machine is too slow for this test';
/** Checks by the server times of the start log that start b came at least ms after start a. */
const gapBetween = (a, b, ms, what) => {
  assert.ok(Number.isFinite(a.at) && Number.isFinite(b.at), 'each start line holds the server time of its start: ' + a.at + ', ' + b.at);
  assert.notEqual(a.at, b.at, SLOW);
  assert.ok(b.at - a.at >= ms, what + ': ' + (b.at - a.at) + ' ms');
};

test('launch queue: a batch goes in line and starts one by one, in the order of the batch', async () => {
  const root = makeRepo('q-batch', { plans: queuePlans('one', 'two', 'three'), script: RUNNING_SCRIPT });
  try {
    const base = await runningNow();
    await setCap(base + 2);
    register([{ name: 'q-batch', root }]);
    // the batch order is one, two, three; the slug order would be one, three, two
    assert.deepEqual(await launchIn('q-batch', ['one', 'two', 'three']), { ok: true });
    await settle(() => argsOf(root).length === 2, 'two starts');
    assert.deepEqual(argsOf(root), ['--to-pr one.md', '--to-pr two.md']);
    const l = await inLineWith('q-batch', 'three', (x) => x.reason);
    assert.equal(l.position, 1);
    assert.equal(l.reason, `runs ${base + 2}/${base + 2}`);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root), ['--to-pr one.md', '--to-pr two.md'], 'the cap holds three');
    assert.equal((await launchOf('q-batch', 'three')).state, 'queued');
    report(root, 'one', 'PR OPEN — https://example.test/pr/1');
    await settle(() => argsOf(root).length === 3, 'three starts');
    assert.equal(argsOf(root)[2], '--to-pr three.md');
    assert.equal(existsSync(itemPath('q-batch', 'three')), false, 'the item file is gone');
  } finally { unregister(['q-batch']); await resetGate(); }
});

test('launch queue: an eligible item starts at once, and its item file is gone', async () => {
  const root = makeRepo('q-start', { plans: queuePlans('solo') });
  try {
    register([{ name: 'q-start', root }]);
    assert.deepEqual(await launchIn('q-start', ['solo']), { ok: true });
    await settle(() => argsOf(root).length === 1, 'the start', 2 * TICK + 3000);
    assert.deepEqual(argsOf(root), ['--to-pr solo.md']);
    await until(() => !existsSync(itemPath('q-start', 'solo')), 'the item removed');
  } finally { unregister(['q-start']); await resetGate(); }
});

test('launch queue: a high CPU load and low memory hold the line; a calm machine starts it', async () => {
  const root = makeRepo('q-load', { plans: queuePlans('held') });
  try {
    register([{ name: 'q-load', root }]);
    setLoad(HIGH);
    await launchIn('q-load', ['held']);
    await inLineWith('q-load', 'held', (l) => l.reason === 'CPU load 20.0/4');
    setLoad({ load: 1, cores: 8, memFree: 10 });
    await inLineWith('q-load', 'held', (l) => l.reason === 'memory 10% free');
    assert.deepEqual(argsOf(root), []);
    setLoad(CALM);
    await settle(() => argsOf(root).length === 1, 'the start');
    assert.deepEqual(argsOf(root), ['--to-pr held.md']);
  } finally { unregister(['q-load']); await resetGate(); }
});

test('launch queue: a plan moved to done/ leaves the line while the gate is closed, and the next plan moves up', async () => {
  const root = makeRepo('q-gone', { plans: queuePlans('first', 'second') });
  try {
    register([{ name: 'q-gone', root }]);
    setLoad(HIGH);
    await launchIn('q-gone', ['first', 'second']);
    await inLineWith('q-gone', 'second', (l) => l.position === 2 && l.reason === 'CPU load 20.0/4');
    mkdirSync(path.join(root, '.plans', 'done'), { recursive: true });
    renameSync(path.join(root, '.plans', 'first.md'), path.join(root, '.plans', 'done', 'first.md'));
    await settle(() => !existsSync(itemPath('q-gone', 'first')), 'the moved plan to leave the line');
    await inLineWith('q-gone', 'second', (l) => l.position === 1 && l.reason === 'CPU load 20.0/4');
    assert.deepEqual(argsOf(root), [], 'the closed gate still holds the line');
  } finally { unregister(['q-gone']); await resetGate(); }
});

test('launch queue: the gap between two starts, and a resume closes the gap too', async () => {
  const h2 = path.join(tmp, 'home-gap');
  mkdirSync(path.join(h2, '.claude'), { recursive: true });
  const root = makeRepo('q-gap', { plans: queuePlans('g1', 'g2', 'r', 'n'), script: START_SCRIPT });
  register([{ name: 'q-gap', root }], h2);
  const [p2, q2] = [await freePort(), await freePort()];
  const s2 = await startServer(envFor(h2, p2, q2, { DASH_LAUNCH_GAP_MS: '3000' }));
  extraServers.push(s2);
  try {
    assert.deepEqual(await launchIn('q-gap', ['g1', 'g2'], 'pr', p2), { ok: true });
    await settle(() => startOf(root, '--to-pr g1.md'), 'the first start', WAIT_MS, p2);
    // under load the test can miss the short "next start in" state: the server start times prove the gap
    const seenG2 = await gapWait('q-gap', 'g2', () => startOf(root, '--to-pr g2.md'), p2);
    gapReasonsOk(seenG2, 'g2');
    gapBetween(startOf(root, '--to-pr g1.md'), startOf(root, '--to-pr g2.md'), 3000, 'the second start waited the gap');
    assert.deepEqual([...argsOf(root)].sort(), ['--to-pr g1.md', '--to-pr g2.md']);
    // a resume starts at once and writes the last start, so the next plan from the line waits the gap again
    await sleep(3200);   // real time: the launch gap (3 s) of the second start ends
    const lastFile = path.join(h2, '.claude', 'pipeline-dashboard', 'launch-last.json');
    const before = JSON.parse(readFileSync(lastFile, 'utf8')).at;
    assert.deepEqual(await postTo(p2, '/api/resume', { project: 'q-gap', slug: 'r' }), { ok: true });
    assert.ok(JSON.parse(readFileSync(lastFile, 'utf8')).at > before, 'the resume wrote launch-last.json');
    await launchIn('q-gap', ['n'], 'pr', p2);
    await settle(() => startOf(root, '--resume r'), 'the resume', WAIT_MS, p2);
    const seenN = await gapWait('q-gap', 'n', () => startOf(root, '--to-pr n.md'), p2);
    gapReasonsOk(seenN, 'n');
    gapBetween(startOf(root, '--resume r'), startOf(root, '--to-pr n.md'), 3000, 'n waited the gap after the resume');
  } finally { await stop(s2); }
});

test('launch queue: a check that only the gap holds checks again when the gap ends, not one queue interval later', async () => {
  const h2 = path.join(tmp, 'home-gap-timer');
  mkdirSync(path.join(h2, '.claude'), { recursive: true });
  const root = makeRepo('q-gap-timer', { plans: queuePlans('a1', 'a2'), script: START_SCRIPT });
  register([{ name: 'q-gap-timer', root }], h2);
  const [p2, q2] = [await freePort(), await freePort()];
  // the queue interval is 60 s: only the check of ▶ Launch and the gap timer can start a2 in this test
  // the 10 s gap leaves room for a slow first start, so the a2 launch still comes while the gap holds
  const s2 = await startServer(envFor(h2, p2, q2, { DASH_LAUNCH_GAP_MS: '10000', DASH_QUEUE_MS: '60000' }));
  extraServers.push(s2);
  try {
    // no tick requests here: the check of ▶ Launch and the gap retry start the plans by themselves
    assert.deepEqual(await launchIn('q-gap-timer', ['a1'], 'pr', p2), { ok: true });
    await until(() => startOf(root, '--to-pr a1.md'), 'the first start');
    assert.deepEqual(await launchIn('q-gap-timer', ['a2'], 'pr', p2), { ok: true });
    // read after the answer: the a2 item is in line by then, so a slow request cannot hide a launch after the gap
    const asked = Date.now();
    await until(() => startOf(root, '--to-pr a2.md'), 'the start when the gap ends', 30000);
    const [a1, a2] = [startOf(root, '--to-pr a1.md'), startOf(root, '--to-pr a2.md')];
    // the test and the server read the same clock
    assert.ok(asked - a1.at < 5000, 'the a2 launch came after the gap ended: the machine is too slow for this test (' + (asked - a1.at) + ' ms)');
    gapBetween(a1, a2, 10000, 'a2 waited the gap');
    assert.deepEqual([...argsOf(root)].sort(), ['--to-pr a1.md', '--to-pr a2.md']);
  } finally { await stop(s2); }
});

test('launch queue: DASH_QUEUE_MS=0 starts a launch at once, and the launch still writes the last start for the watcher gap', async () => {
  const h2 = path.join(tmp, 'home-noqueue');
  mkdirSync(path.join(h2, '.claude'), { recursive: true });
  const root = makeRepo('q-off', { plans: queuePlans('now') });
  register([{ name: 'q-off', root }], h2);
  const [p2, q2] = [await freePort(), await freePort()];
  const s2 = await startServer(envFor(h2, p2, q2, { DASH_QUEUE_MS: '0' }));
  extraServers.push(s2);
  try {
    const lastFile = path.join(h2, '.claude', 'pipeline-dashboard', 'launch-last.json');
    assert.equal(existsSync(lastFile), false);
    assert.deepEqual(await launchIn('q-off', ['now'], 'pr', p2), { ok: true });
    await until(() => argsOf(root).length === 1, 'the start');
    assert.deepEqual(argsOf(root), ['--to-pr now.md']);
    assert.equal(existsSync(path.join(h2, '.claude', 'pipeline-dashboard', 'launch-queue', 'q-off', 'now.json')), false, 'no item in line');
    assert.ok(JSON.parse(readFileSync(lastFile, 'utf8')).at > 0, 'the launch wrote launch-last.json');
  } finally { await stop(s2); }
});

test('launch queue: a re-launch after "didn\'t start" goes in line again and starts', async () => {
  const skip = PIPE_SCRIPT + 'echo "SKIP: again.md has a worktree"\n';
  const root = makeRepo('q-again', { plans: queuePlans('again'), script: skip });
  try {
    register([{ name: 'q-again', root }]);
    await launchIn('q-again', ['again']);
    await until(async () => (await launchOf('q-again', 'again'))?.state === 'failed', 'the failed launch');
    writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), PIPE_SCRIPT);
    setLoad(HIGH);
    await launchIn('q-again', ['again']);
    assert.equal((await launchOf('q-again', 'again')).state, 'queued', 'the old failure does not hide the line');
    await ticks(2);
    assert.equal((await launchOf('q-again', 'again')).state, 'queued');
    // the re-launch cleared the old "didn't start": out of the line again, the plan has no launch state
    assert.deepEqual(await post('/api/unqueue', { project: 'q-again', slug: 'again' }), { ok: true, removed: true });
    assert.equal(await launchOf('q-again', 'again'), null, 'the old failure is gone');
    await launchIn('q-again', ['again']);
    setLoad(CALM);
    await settle(() => argsOf(root).length === 2, 'the second start');
    assert.equal(existsSync(itemPath('q-again', 'again')), false);
  } finally { unregister(['q-again']); await resetGate(); }
});

test('launch queue: an old mark with no launcher goes back in line and starts', async () => {
  const root = makeRepo('q-retry', { plans: queuePlans('stale') });
  try {
    register([{ name: 'q-retry', root }]);
    mkdirSync(path.join(queueDir(), 'q-retry'), { recursive: true });
    // a mark of 11 minutes ago, no report, no worktree, no launcher process: the start never happened
    writeFileSync(itemPath('q-retry', 'stale'), JSON.stringify({
      id: 'feedbeef00112233', project: 'q-retry', slug: 'stale', mode: 'pr', at: new Date().toISOString(), startedAt: Date.now() - 11 * 60 * 1000,
    }));
    await settle(() => argsOf(root).length === 1, 'the start after the retry');
    assert.deepEqual(argsOf(root), ['--to-pr stale.md']);
    assert.equal(existsSync(itemPath('q-retry', 'stale')), false);
  } finally { unregister(['q-retry']); await resetGate(); }
});

test('launch queue: a launch that throws keeps the plan in line at its place, with no mark', async () => {
  const root = makeRepo('q-throw', { plans: queuePlans('boom') });
  const runs = path.join(root, '.plans', 'auto-runs');
  try {
    // the launcher log cannot be opened: launchPipeline() throws
    rmSync(runs, { recursive: true, force: true });
    writeFileSync(runs, 'not a folder');
    register([{ name: 'q-throw', root }]);
    await launchIn('q-throw', ['boom']);
    await until(() => /launch queue: q-throw\/boom did not launch/.test(server.out()), 'the log line of the failed launch');
    const item = readItemFile('q-throw', 'boom');
    assert.equal(item.startedAt, undefined, 'the mark is removed');
    assert.deepEqual(argsOf(root), []);
    rmSync(runs, { force: true });
    mkdirSync(runs, { recursive: true });
    await settle(() => argsOf(root).length === 1, 'the start once the log can be written');
    assert.equal(readFileSync(path.join(root, '.claude', 'scripts', 'args.log'), 'utf8').trim(), '--to-pr boom.md');
  } finally { unregister(['q-throw']); await resetGate(); }
});

test('launch queue: a generic launch writes the last start, and a live run of a done plan counts toward the cap', async () => {
  const root = makeRepo('q-gen', { pipeline: false, plans: queuePlans('gen') });
  try {
    register([{ name: 'q-gen', root, launchers: [{ label: 'noop', cmd: 'true' }] }]);
    const base = await runningNow();
    const lastFile = path.join(home, '.claude', 'pipeline-dashboard', 'launch-last.json');
    const before = Date.now();
    assert.equal((await post('/api/launch-generic', { project: 'q-gen', slug: 'gen', launcher: 0 })).ok, true);
    assert.ok(JSON.parse(readFileSync(lastFile, 'utf8')).at >= before, 'the generic launch wrote launch-last.json');
    await until(async () => (await runningNow()) === base, 'the end of the generic run');
    // a plan moved to done/ whose generic run is still live (its pid is this test process)
    mkdirSync(path.join(root, '.plans', 'done'), { recursive: true });
    writeFileSync(path.join(root, '.plans', 'done', 'old-gen.md'), '# Plan: old-gen\n');
    mkdirSync(stateDir('q-gen'), { recursive: true });
    const runsFile = path.join(stateDir('q-gen'), 'runs.json');
    const runsNow = JSON.parse(readFileSync(runsFile, 'utf8'));
    writeFileSync(runsFile, JSON.stringify({ ...runsNow, 'old-gen': { pid: process.pid, label: 'noop', cmd: 'true', startedAt: new Date().toISOString(), exitCode: null } }));
    await until(async () => (await runningNow()) === base + 1, 'the live run of the done plan counted');
  } finally { unregister(['q-gen']); await resetGate(); }
});

test('launch queue: the same slug removed and added again with another mode gets a new id and runs the new mode', async () => {
  const root = makeRepo('q-mode', { plans: queuePlans('swap') });
  try {
    register([{ name: 'q-mode', root }]);
    setLoad(HIGH);
    await launchIn('q-mode', ['swap'], 'verify');
    const first = readItemFile('q-mode', 'swap');
    assert.equal(first.mode, 'verify');
    assert.match(first.id, /^[0-9a-f]{16}$/);
    assert.deepEqual(await post('/api/unqueue', { project: 'q-mode', slug: 'swap' }), { ok: true, removed: true });
    await launchIn('q-mode', ['swap'], 'pr');
    const second = readItemFile('q-mode', 'swap');
    assert.notEqual(second.id, first.id);
    assert.equal(second.mode, 'pr');
    setLoad(CALM);
    await settle(() => argsOf(root).length === 1, 'the start');
    assert.deepEqual(argsOf(root), ['--to-pr swap.md']);
  } finally { unregister(['q-mode']); await resetGate(); }
});

test('launch queue: an item marked by a crash is not started twice, and is dropped when its worktree shows', async () => {
  const root = makeRepo('q-crash', { plans: queuePlans('marked') });
  try {
    register([{ name: 'q-crash', root }]);
    const base = await runningNow();
    mkdirSync(path.join(queueDir(), 'q-crash'), { recursive: true });
    writeFileSync(itemPath('q-crash', 'marked'), JSON.stringify({
      id: 'abcdef0123456789', project: 'q-crash', slug: 'marked', mode: 'pr', at: new Date().toISOString(), startedAt: Date.now(),
    }));
    // its launcher may still be in its preflight: the fresh mark counts as a run, so it holds a full cap
    assert.equal(await runningNow(), base + 1, 'a fresh mark counts toward the cap');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root), [], 'a fresh mark waits');
    assert.ok(existsSync(itemPath('q-crash', 'marked')), 'the item stays');
    mkdirSync(path.join(tmp, 'worktrees', 'q-crash', 'marked'), { recursive: true });
    await settle(() => !existsSync(itemPath('q-crash', 'marked')), 'the drop');
    assert.deepEqual(argsOf(root), []);
    assert.notEqual((await launchOf('q-crash', 'marked'))?.state, 'failed', 'a marked item that got a worktree did start');
    // a start whose run ended (report, no worktree) before the server came back: an old mark is dropped, not retried
    writeFileSync(path.join(root, '.plans', 'done-run.md'), '# Plan: done-run\n');
    writeFileSync(itemPath('q-crash', 'done-run'), JSON.stringify({
      id: '0123abcd0123abcd', project: 'q-crash', slug: 'done-run', mode: 'pr', at: new Date().toISOString(), startedAt: Date.now() - 11 * 60 * 1000,
    }));
    report(root, 'done-run', 'PR OPEN — https://example.test/pr/9');
    await settle(() => !existsSync(itemPath('q-crash', 'done-run')), 'the drop of the finished start');
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(root), [], 'the finished start is not launched again');
    assert.notEqual((await launchOf('q-crash', 'done-run'))?.state, 'failed');
  } finally { unregister(['q-crash']); await resetGate(); }
});

test('launch queue: Remove from line, and the bad requests of /api/unqueue', async () => {
  const root = makeRepo('q-rm', { plans: queuePlans('gone') });
  try {
    register([{ name: 'q-rm', root }]);
    setLoad(HIGH);
    await launchIn('q-rm', ['gone']);
    assert.equal((await launchOf('q-rm', 'gone')).state, 'queued');
    assert.deepEqual(await post('/api/unqueue', { project: 'q-rm', slug: 'gone' }), { ok: true, removed: true });
    assert.equal(await launchOf('q-rm', 'gone'), null);
    setLoad(CALM);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root), []);
    assert.deepEqual(await post('/api/unqueue', { project: 'q-rm', slug: 'gone' }), { ok: true, removed: false });
    const raw = (data, headers = {}) => fetch(`http://127.0.0.1:${port}/api/unqueue`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) });
    const bad = await raw({ project: 'q-rm', slug: '../../x' });
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { error: 'bad request' });
    assert.equal((await raw({ project: 'nope-q', slug: 'gone' })).status, 400);
    assert.equal((await raw({ project: 'q-rm', slug: 'gone' }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/unqueue`)).status, 404);
  } finally { unregister(['q-rm']); await resetGate(); }
});

test('launch queue: off when the watcher is off — /api/launch-gate says so, /api/unqueue answers 409', async () => {
  const h = path.join(tmp, 'home-qoff');
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  // its own repo folder: the DASH_QUEUE_MS=0 test above left its start in the args.log of the q-off folder
  const root = makeRepo('q-watch-off', { plans: queuePlans('now') });
  register([{ name: 'q-watch-off', root }], h);
  const [p, q] = [await freePort(), await freePort()];
  const s = await startServer(envFor(h, p, q, { DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
  extraServers.push(s);
  try {
    const g = await gateInfo(p);
    assert.equal(g.on, false);
    assert.equal(g.gate, null);
    const r = await fetch(`http://127.0.0.1:${p}/api/unqueue`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: 'q-watch-off', slug: 'now' }) });
    assert.equal(r.status, 409);
    assert.deepEqual(await r.json(), { error: 'the launch queue is off' });
    // the queue is off: ▶ Launch starts at once, as before
    assert.deepEqual(await launchIn('q-watch-off', ['now'], 'pr', p), { ok: true });
    await until(() => argsOf(root).length === 1, 'the start');
    assert.deepEqual(argsOf(root), ['--to-pr now.md']);
    assert.equal(existsSync(queueDir(h)), false, 'no line written');
  } finally { await stop(s); }
});

test('launch queue: the line owns a plan in line — the watcher does not start it when its Waits for line becomes true', async () => {
  const api = makeRepo('api-qown', { pipeline: false });
  setPrs('api-qown', [prRow(1, 'OPEN')]);
  // a started plan gets its report at once, as a real launcher writes one: a plan with no trace of its start
  // (no report, no worktree, no launch) would look new to the watcher, with or without the line
  const root = makeRepo('q-own', { plans: { owned: planText(['api-qown PR #1 merged']), met: planText(['api-qown PR #2 merged']) }, script: RUNNING_SCRIPT });
  setPrs('api-qown', [prRow(1, 'OPEN'), prRow(2, 'MERGED')]);
  try {
    setLoad(HIGH);
    register([{ name: 'api-qown', root: api }, { name: 'q-own', root }]);
    await settle(async () => ofType(await events('q-own'), 'wait-met').length, 'the wait-met of met');
    // "met" is met already, the gate is closed; it is put in line by hand before the gate opens
    await launchIn('q-own', ['owned', 'met']);
    setPrs('api-qown', [prRow(1, 'MERGED'), prRow(2, 'MERGED')]);
    await settle(async () => ofType(await events('q-own'), 'wait-met').length === 2, 'the wait-met of owned');
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(root), []);
    setLoad(CALM);
    await settle(() => argsOf(root).length === 2, 'both start from the line');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root).sort(), ['--to-pr met.md', '--to-pr owned.md'], 'each started once');
    assert.deepEqual(ofType(await events('q-own'), 'auto-launch'), [], 'no auto-start of a plan in line');
  } finally { unregister(['api-qown', 'q-own']); await resetGate(); }
});

test('launch queue: a busy chat holds its plan in line, and the chat is not ended', async () => {
  const root = makeRepo('q-chat', { plans: queuePlans('talk') });
  mkdirSync(path.join(stateDir('q-chat'), 'ask'), { recursive: true });
  writeFileSync(path.join(stateDir('q-chat'), 'ask', 'talk.json'), JSON.stringify({ root: true }));
  try {
    register([{ name: 'q-chat', root }]);
    assert.deepEqual(await post('/api/chat/send', { project: 'q-chat', slug: 'talk', text: 'hold on' }), { ok: true });
    await settle(async () => (await plan('q-chat', 'talk')).chatting, 'the chat to be busy');
    await launchIn('q-chat', ['talk']);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root), [], 'no start while the chat works');
    const held = await launchOf('q-chat', 'talk');
    assert.equal(held.state, 'queued');
    assert.equal(held.reason, 'waits for its chat', 'the row says why, also with an open gate');
    assert.equal((await plan('q-chat', 'talk')).chatting, true, 'the chat still works');
    assert.deepEqual(await post('/api/chat/stop', { project: 'q-chat', slug: 'talk' }), { ok: true });
    await settle(() => argsOf(root).length === 1, 'the start after the chat');
  } finally { unregister(['q-chat']); await resetGate(); }
});

test('launch queue: a parked plan and a cleaned plan start; a plan with a worktree is removed with a reason', async () => {
  const root = makeRepo('q-kinds', { plans: queuePlans('parkd', 'clnd', 'wtree') });
  report(root, 'clnd', 'CLEANED — worktree removed');
  mkdirSync(path.join(tmp, 'worktrees', 'q-kinds', 'wtree'), { recursive: true });
  try {
    register([{ name: 'q-kinds', root }]);
    assert.deepEqual(await post('/api/meta', { project: 'q-kinds', slug: 'parkd', status: 'parked' }), { ok: true });
    await launchIn('q-kinds', ['parkd', 'clnd', 'wtree']);
    await settle(() => argsOf(root).length === 2, 'two starts');
    assert.deepEqual(argsOf(root).sort(), ['--to-pr clnd.md', '--to-pr parkd.md']);
    const l = await settle(async () => { const x = await launchOf('q-kinds', 'wtree'); return x?.state === 'failed' && x; }, 'the removed item');
    assert.match(l.output, /^removed from the launch line: /);
    assert.equal(existsSync(itemPath('q-kinds', 'wtree')), false);
  } finally { unregister(['q-kinds']); await resetGate(); }
});

test('launch queue: Settings — the cap is checked, saved and read back; cross-site posts are refused', async () => {
  try {
    const raw = (data, headers = {}) => fetch(`http://127.0.0.1:${port}/api/launch-gate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) });
    for (const maxRuns of [0, 'x', 51, 2.5]) {
      const r = await raw({ maxRuns });
      assert.equal(r.status, 400);
      assert.deepEqual(await r.json(), { error: 'maxRuns must be 1 to 50' });
    }
    await setCap(3);
    const g = await gateInfo();
    assert.equal(g.maxRuns, 3);
    assert.equal(g.on, true);
    assert.deepEqual(Object.keys(g.gate).sort(), ['budget', 'cores', 'load', 'memFree', 'open', 'quota', 'reason', 'running']);
    assert.equal(g.minFreePct, 20);
    assert.equal(g.quotaPct, 90);
    // the answer that ⚙ Settings reads has no gate check
    const plain = await (await fetch(`http://127.0.0.1:${port}/api/launch-gate`)).json();
    assert.deepEqual(Object.keys(plain).sort(), ['gapMs', 'items', 'maxRuns', 'minFreePct', 'on', 'quotaPct']);
    assert.equal(plain.maxRuns, 3);
    assert.equal((await raw({ maxRuns: 4 }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await gateInfo()).maxRuns, 3);
  } finally { await resetGate(); }
});

test('launch queue: a second server on the same HOME adds a plan; only the lock holder starts it, once', async () => {
  const root = makeRepo('q-two', { plans: queuePlans('shared') });
  const [p3, q3] = [await freePort(), await freePort()];
  let s3;
  try {
    register([{ name: 'q-two', root }]);
    s3 = await startServer(envFor(home, p3, q3));
    extraServers.push(s3);
    assert.deepEqual(await launchIn('q-two', ['shared'], 'pr', p3), { ok: true });
    await settle(() => argsOf(root).length === 1, 'the start');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root), ['--to-pr shared.md'], 'started once');
    // the lock holder keeps a "didn't start" in memory; a re-launch through the second server shows in line there too
    const skipRoot = makeRepo('q-two-skip', { plans: queuePlans('again2'), script: PIPE_SCRIPT + 'echo "SKIP: again2.md has a worktree"\n' });
    register([{ name: 'q-two-skip', root: skipRoot }]);
    await launchIn('q-two-skip', ['again2']);
    await settle(async () => (await launchOf('q-two-skip', 'again2'))?.state === 'failed', 'the failed launch in the holder');
    setLoad(HIGH);
    assert.deepEqual(await launchIn('q-two-skip', ['again2'], 'pr', p3), { ok: true });
    assert.equal((await launchOf('q-two-skip', 'again2')).state, 'queued', 'the holder shows the shared line, not its old failure');
  } finally { await stop(s3); unregister(['q-two', 'q-two-skip']); await resetGate(); }
});

test('launch queue: a restart keeps the line and its place', async () => {
  const root = makeRepo('q-rest', { plans: queuePlans('kept') });
  try {
    register([{ name: 'q-rest', root }]);
    setLoad(HIGH);
    await launchIn('q-rest', ['kept']);
    const before = await inLineWith('q-rest', 'kept', (l) => l.reason);
    await restartMain();
    const after = await inLineWith('q-rest', 'kept', () => true);
    assert.equal(after.position, before.position);
    assert.equal(after.at, before.at);
    setLoad(CALM);
    await settle(() => argsOf(root).length === 1, 'the start');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(root), ['--to-pr kept.md']);
  } finally { unregister(['q-rest']); await resetGate(); }
});

test('launch queue: a bad queue file is skipped and kept; a drop leaves a log line', async () => {
  const root = makeRepo('q-bad', { plans: queuePlans('good') });
  const badFile = path.join(queueDir(), 'q-bad', 'bad.json');
  try {
    register([{ name: 'q-bad', root }]);
    mkdirSync(path.dirname(badFile), { recursive: true });
    writeFileSync(badFile, '{');
    // an item of a project that is not registered
    mkdirSync(path.join(queueDir(), 'ghost-q'), { recursive: true });
    writeFileSync(itemPath('ghost-q', 'lost'), JSON.stringify({ id: '0011223344556677', project: 'ghost-q', slug: 'lost', mode: 'pr', at: new Date().toISOString() }));
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/state`)).status, 200);
    await launchIn('q-bad', ['good']);
    await settle(() => argsOf(root).length === 1, 'the good item starts');
    assert.ok(existsSync(badFile), 'the bad file stays');
    await settle(() => !existsSync(itemPath('ghost-q', 'lost')), 'the drop of the unknown project');
    assert.match(server.out(), /launch queue: removed ghost-q\/lost: no project/);
  } finally { unregister(['q-bad']); await resetGate(); }
});

test('launch queue: a queue error gives a fixed 500 with no path', async () => {
  const root = makeRepo('q-err', { plans: queuePlans('err') });
  try {
    register([{ name: 'q-err', root }]);
    rmSync(queueDir(), { recursive: true, force: true });
    writeFileSync(queueDir(), 'not a folder');
    const r = await fetch(`http://127.0.0.1:${port}/api/launch`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: 'q-err', items: [{ slug: 'err', mode: 'pr' }] }) });
    assert.equal(r.status, 500);
    assert.deepEqual(await r.json(), { error: 'launch queue error' });
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/state`)).status, 200, 'the state still answers');
  } finally { rmSync(queueDir(), { force: true }); unregister(['q-err']); await resetGate(); }
});

test('launch queue: a "running" report with no process holds its place one minute, then the next plan takes it', async () => {
  const root = makeRepo('q-dead', { plans: queuePlans('dead', 'next') });
  report(root, 'dead', 'RUNNING');
  try {
    register([{ name: 'q-dead', root }]);
    const base = await runningNow();
    await setCap(base);
    await launchIn('q-dead', ['next']);
    await inLineWith('q-dead', 'next', (l) => l.reason === `runs ${base}/${base}`);
    assert.deepEqual(argsOf(root), [], 'a fresh "running" report still counts');
    // the run died two minutes ago: its report was not written since, and no process runs it
    const old = (Date.now() - 2 * 60 * 1000) / 1000;
    utimesSync(path.join(root, '.plans', 'auto-runs', 'dead.md'), old, old);
    await settle(() => argsOf(root).length === 1, 'the next plan to take the place');
    assert.deepEqual(argsOf(root), ['--to-pr next.md']);
  } finally { unregister(['q-dead']); await resetGate(); }
});

test('launch queue: a resume is not held by a full cap', async () => {
  const root = makeRepo('q-res', { plans: queuePlans('busy', 'back') });
  report(root, 'busy', 'RUNNING');
  try {
    register([{ name: 'q-res', root }]);
    await setCap(Math.max(1, await runningNow()));
    assert.equal((await gateInfo()).gate.open, false);
    assert.deepEqual(await post('/api/resume', { project: 'q-res', slug: 'back' }), { ok: true });
    await settle(() => argsOf(root).some((a) => a.startsWith('--resume back')), 'the resume');
  } finally { unregister(['q-res']); await resetGate(); }
});
