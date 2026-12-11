import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from '../watcher/watcher-helpers.mjs';

test('fleet: the first tick is a baseline, templates that are not ready start nothing, a push starts the canary only, its merge the others and the collector', async () => {
  const w = await fleetWorld('fa', [['api', 0], ['web', 3]], { local: true });
  const helper = liveHelper();
  try {
    const f0 = await w.ready();
    assert.equal(w.file().baseline, w.hash());
    assert.deepEqual(w.file().waves, []);
    assert.equal(f0.ready, true, f0.why);
    await ticks(3, w.port);
    await quiet();
    assert.deepEqual(w.lines(), [], 'the baseline starts nothing');
    assert.ok(await w.differ('api') < await w.differ('web'), 'api has fewer changed files than web');
    assert.equal((await w.row('local')).state, 'no-github');

    // an uncommitted edit, a commit that is not pushed, another branch: not ready, nothing starts
    writeFileSync(path.join(w.tdir, 'core.md'), 'v2\n');
    await w.settle(async () => /uncommitted/.test((await w.fleet()).why || ''), 'the uncommitted reason');
    assert.equal((await w.fleet()).ready, false);
    git(w.tpl, 'add', '-A'); git(w.tpl, 'commit', '-qm', 'v2');
    await w.settle(async () => /not pushed/.test((await w.fleet()).why || ''), 'the not-pushed reason');
    git(w.tpl, 'checkout', '-q', '-b', 'side');
    await w.settle(async () => /not on main/.test((await w.fleet()).why || ''), 'the base-branch reason');
    git(w.tpl, 'checkout', '-q', 'main');
    await quiet();
    assert.deepEqual(w.lines(), []);
    assert.deepEqual(w.file().waves, []);

    // the push: one canary run, in the repo with fewer changed files
    w.saveHash();
    git(w.tpl, 'push', '-q');
    const h1 = w.hash();
    await w.settle(() => w.lines().length === 1, 'the canary start');
    assert.deepEqual(w.lines(), [w.repos.api.root]);
    const launch = ofType(await events(w.repos.api.name, w.port), 'wave-launch');
    assert.deepEqual(launch.map((e) => [e.hash, e.role]), [[h1, 'canary']]);
    w.pr('api', 12, 'OPEN');
    await w.settle(async () => { const r = await w.row('api'); return r.state === 'pr' && r.pr?.number === 12 && r.role === 'canary'; }, 'the canary PR row');
    const canaryNote = await w.settle(() => w.notes().find((l) => l.includes('Fleet · canary-pr')), 'the canary notification');
    assert.match(canaryNote, /canary/);
    assert.ok(canaryNote.includes('?fleet=1&n='), canaryNote);
    await ticks(3, w.port);
    await quiet();
    assert.equal(w.lines().length, 1, 'no follower before the canary merge');
    assert.equal(w.notes().filter((l) => l.includes('Fleet · canary-pr')).length, 1, 'one canary notification');

    // the merge: the follower starts, then the collector (no wave list: nothing to collect), then done
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.lines().length === 2, 'the follower start');
    assert.equal(w.lines()[1], w.repos.web.root);
    await w.settle(() => w.wave()?.stage === 'done', 'the wave end');
    assert.ok(w.wave().collect.at);
    assert.equal(w.wave().collect.output, 'nothing to collect');
    const doneNote = await w.settle(() => w.notes().find((l) => l.includes('Fleet · done')), 'the done notification');
    const collectNote = w.notes().find((l) => l.includes('Fleet · collect'));
    assert.ok(collectNote, 'a collect notification');
    assert.notEqual(groupOf(doneNote), groupOf(collectNote), 'the done notice has its own notifier group');
    assert.ok(!w.lines().includes(w.repos.local.root), 'never a member: ' + w.repos.local.root);
    // the follower PR merges too: no open PR is left for a later wave to adopt
    w.pr('web', 12, 'MERGED');

    // a commit that only deletes a template file starts a wave; with a wave list for its hash, the collector starts
    rmSync(path.join(w.tdir, 'extra.md'));
    const h2 = w.hash();
    const collect = path.join(tmp, 'fa-collect');
    mkdirSync(path.join(collect, '.claude'), { recursive: true });
    mkdirSync(path.join(collect, '.plans'), { recursive: true });
    git(collect, 'init', '-q', '-b', 'main');
    const waves = path.join(w.h, '.claude', 'pipeline-dashboard', 'bootstrap-waves');
    mkdirSync(waves, { recursive: true });
    writeFileSync(path.join(waves, h2 + '.jsonl'), [['nimbus-shop', 's1', '2026-11-27T10:00:00.000Z'], ['nimbus-web', 'w1', '2026-11-27T11:00:00.000Z']].flatMap(([p, run, at]) => {
      const base = { v: 1, run, runAt: at, at, templatesHash: h2, repo: path.join(tmp, p), project: p, renderHash: '1111222233334444', branch: 'auto/bootstrap-upgrade-1111222233334444' };
      return [{ ...base, kind: 'run', id: run + '#0', of: 1 },
        { ...base, kind: 'update', id: run + '#1', names: [p, 'Nimbus Example Co'], path: 'core/x.md', repoPath: '', feature: 'a run lock', why: 'every project needs it', excerpt: '' }];
    }).map((l) => JSON.stringify(l) + '\n').join(''));
    w.commitPush();
    await w.settle(() => w.file().waves.length === 2 && w.wave().hash === h2, 'the wave of the delete-only commit');
    await w.settle(() => existsSync(path.join(collect, '.plans', 'auto-runs', 'bootstrap-collect.json')), 'the collector start');
    await w.settle(() => w.wave().stage === 'done', 'the second wave end');

    // a newer hash supersedes a wave in its canary stage; the canary run of the older templates is not adopted
    await sleep(5500);   // the runs of the last wave are now older than the 5 s slack of the next one
    w.fake('api', { state: 'running', pid: helper.pid, hash: FAKE_HASH });
    const before3 = w.lines().length;
    const h3 = w.push('core.md', 'v3\n');
    await w.settle(() => w.wave().hash === h3 && w.member('api').state === 'running', 'the canary of the third wave runs');
    assert.equal(w.lines().length, before3 + 1);
    w.fake('api');
    const h4 = w.push('core.md', 'v4\n');
    await w.settle(() => w.file().waves.length === 4 && w.wave().hash === h4, 'the fourth wave');
    assert.equal(w.file().waves[2].stage, 'superseded');
    await ticks(4, w.port);
    await quiet();
    assert.equal(w.lines().length, before3 + 1, 'the live run of older templates holds the start');
    assert.equal(w.member('api').state, 'waiting');
    assert.equal(ofType(await events(w.repos.api.name, w.port), 'wave-launch').filter((e) => e.hash === h4).length, 0);
    assert.equal(w.file().waves[2].stage, 'superseded', 'a superseded wave stays so');
    // the old run ends: the next tick starts the repo for the new wave
    await stop(helper);
    await w.settle(() => w.lines().length === before3 + 2, 'the start after the old run ended');
    await w.settle(async () => ofType(await events(w.repos.api.name, w.port), 'wave-launch').some((e) => e.hash === h4), 'the wave-launch event of the new wave');
  } finally { await stop(helper); await stop(w.server); }
});

test('fleet: a failed canary blocks the wave, Next canary goes on, a closed canary PR blocks, Retry starts it again; errors are redacted', async () => {
  const w = await fleetWorld('fb', [['api', 0], ['web', 3], ['docs', 6]]);
  try {
    await w.ready();
    const d = [await w.differ('api'), await w.differ('web'), await w.differ('docs')];
    assert.ok(d[0] < d[1] && d[1] < d[2], 'the files counts differ: ' + d);
    w.fake('api', { state: 'failed', hash: FAKE_HASH, error: SECRET_ERROR });
    w.push('core.md', 'v2\n');
    await w.settle(() => w.wave()?.stage === 'blocked', 'the blocked wave');
    assert.match(w.wave().why, /canary fb-api failed/);
    assert.deepEqual(w.lines(), [w.repos.api.root]);
    const blocked = await w.settle(() => { const l = w.notes().filter((x) => x.includes('Fleet · blocked')); return l.length && l; }, 'the blocked notification');
    assert.equal(blocked.length, 1);
    const failedEv = await w.settle(async () => { const e = ofType(await events(w.repos.api.name, w.port), 'wave-launch-failed'); return e.length && e; }, 'the wave-launch-failed event');
    for (const text of [readFileSync(w.fleetFile, 'utf8'), JSON.stringify(await w.fleet()), blocked[0], JSON.stringify(failedEv)]) {
      assert.ok(!text.includes('abc') && !text.includes('sk-test-0000'), 'redacted: ' + text.slice(0, 300));
    }
    await ticks(3, w.port);
    await quiet();
    assert.equal(w.lines().length, 1, 'no follower while blocked');

    // Next canary: web
    assert.deepEqual(await w.act('next'), { ok: true });
    await w.settle(() => w.lines().length === 2, 'the next canary');
    assert.equal(w.lines()[1], w.repos.web.root);
    await w.settle(() => w.member('web')?.state === 'pr', 'the web canary PR');
    // its PR closed: blocked; Retry is refused for a closed PR, Next canary works
    w.pr('web', 12, 'CLOSED');
    await w.settle(() => w.wave().stage === 'blocked' && w.wave().why === 'canary PR #12 was closed', 'the closed canary');
    const retry = await w.act('retry');
    assert.equal(retry.ok, false);
    assert.deepEqual(await w.act('next'), { ok: true });
    await w.settle(() => w.lines().length === 3, 'the third canary');
    assert.equal(w.lines()[2], w.repos.docs.root);
    w.pr('docs', 12, 'MERGED');
    await w.settle(() => w.wave().stage === 'done', 'the wave end: no follower is left');
    assert.equal(w.file().waves[0].members[w.repos.api.name].state, 'failed', 'a rejected canary stays failed');
    assert.equal(w.file().waves[0].members[w.repos.web.name].state, 'closed', 'a rejected canary stays closed');

    // a newer hash supersedes a blocked wave too (after the 5 s slack, so the runs of the first wave do not count)
    await sleep(5500);
    const h2 = w.push('core.md', 'v3\n');
    await w.settle(() => w.wave().hash === h2 && w.wave().stage === 'blocked', 'the second wave blocks on the failed canary');
    const h3 = w.push('core.md', 'v4\n');
    await w.settle(() => w.wave().hash === h3 && w.wave().stage === 'blocked', 'the third wave blocks');
    assert.equal(w.file().waves.at(-2).stage, 'superseded');
    const apiStarts = w.lines().filter((l) => l === w.repos.api.root).length;
    // Retry canary after the fix: the same repo starts again, and its failed run is set aside
    w.fake('api', { hash: FAKE_HASH });
    const failedRun = w.run('api').runId;
    assert.match(failedRun, /^[0-9a-f-]{36}$/);
    assert.deepEqual(await w.act('retry'), { ok: true });
    assert.equal(w.wave().members[w.repos.api.name].skipRun, failedRun, 'the failed run is set aside');
    await w.settle(() => w.lines().filter((l) => l === w.repos.api.root).length === apiStarts + 1, 'the retried canary start');
    await w.settle(() => w.member('api').state === 'pr', 'the retried canary PR');
  } finally { await stop(w.server); }
});

test('fleet: Start wave works once, Pause holds new starts, 2 runs at a time, a restart keeps the wave, and only the watcher dashboard acts', async () => {
  const w = await fleetWorld('fc', [['a', 0], ['b', 2], ['c', 4], ['d', 6]]);
  const helper = liveHelper();
  let second = null;
  try {
    await w.ready();
    const d = [];
    for (const s of ['a', 'b', 'c', 'd']) d.push(await w.differ(s));
    assert.ok(d[0] < d[1] && d[1] < d[2] && d[2] < d[3], 'the files counts differ: ' + d);
    // Start wave with an uncommitted edit is refused with the reason; retry and next need a blocked wave
    writeFileSync(path.join(w.tdir, 'core.md'), 'dirty\n');
    const dirty = await w.act('start');
    assert.equal(dirty.ok, false);
    assert.match(dirty.output, /uncommitted/);
    git(w.tpl, 'checkout', '-q', '--', 'templates');
    for (const a of ['retry', 'next']) assert.equal((await w.act(a)).ok, false, a);

    assert.deepEqual(await w.act('start'), { ok: true });
    await w.settle(() => w.lines().length === 1, 'the canary of Start wave');
    assert.deepEqual(w.lines(), [w.repos.a.root]);
    const again = await w.act('start');
    assert.deepEqual(again, { ok: false, output: 'a wave for this hash exists' });
    for (const a of ['retry', 'next']) assert.equal((await w.act(a)).ok, false, a + ' on a wave that is not blocked');

    // Pause: the canary merge starts nothing
    assert.deepEqual(await w.act('pause'), { ok: true });
    w.pr('a', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'followers', 'the followers stage');
    await ticks(3, w.port);
    await quiet();
    assert.equal(w.lines().length, 1, 'paused: no follower start');
    assert.equal((await w.fleet()).paused, true);

    // Resume: 2 runs at a time
    for (const s of ['b', 'c', 'd']) w.fake(s, { state: 'running', pid: helper.pid });
    assert.deepEqual(await w.act('resume'), { ok: true });
    await w.settle(() => w.lines().length === 3, 'two follower starts');
    assert.deepEqual(w.lines().slice(1).sort(), [w.repos.b.root, w.repos.c.root], 'the first two followers by name');
    await ticks(3, w.port);
    await quiet();
    assert.equal(w.lines().length, 3, 'at most 2 runs at a time');

    // a restart keeps the wave: no second start per repo
    await stop(w.server);
    await w.start();
    const lock = path.join(w.h, '.claude', 'pipeline-dashboard', 'watcher.lock');
    await w.settle(() => { try { return JSON.parse(readFileSync(lock, 'utf8')).pid === w.server.pid; } catch { return false; } }, 'the restarted server holds the lock');
    await ticks(6, w.port);
    await quiet();
    assert.equal(w.lines().length, 3, 'no repeated start after the restart');
    assert.equal(w.wave().stage, 'followers');

    // a second dashboard on the same HOME does not hold the watcher lock: it refuses actions
    const p2 = await freePort(), q2 = await freePort();
    second = await startServer(envFor(w.h, p2, q2, w.extra));
    extraServers.push(second);
    assert.deepEqual(await w.act('pause', p2), { ok: false, output: 'The fleet runs in the dashboard that runs the watcher.' });
    assert.equal(w.file().paused, false);

    // one run ends: the next follower starts
    w.setRun('b', { ...w.run('b'), state: 'pr' });
    await w.settle(() => w.lines().length === 4, 'the third follower');
    assert.equal(w.lines()[3], w.repos.d.root);
  } finally { await stop(helper); await stop(second); await stop(w.server); }
});

test('fleet: a run started with the chip is adopted, an open upgrade PR from before the wave is adopted, and a bad fleet file stops the fleet', async () => {
  const w = await fleetWorld('fd', [['api', 0], ['web', 3], ['docs', 6]]);
  try {
    await w.ready();
    const d = [await w.differ('api'), await w.differ('web'), await w.differ('docs')];
    assert.ok(d[0] < d[1] && d[1] < d[2], 'the files counts differ: ' + d);
    const h1 = w.push('core.md', 'v2\n');
    await w.settle(() => w.lines().length === 1, 'the canary start');
    // the owner starts web with its chip during the wave: its status has the wave's templates
    w.setRun('web', { state: 'pr', templatesHash: h1, hash: w.repos.web.bh, runId: 'chip-1', startedAt: new Date().toISOString(),
      branch: w.branch('web'), pr: { number: 21, url: 'https://github.com/example/fd-web/pull/21' } });
    await w.settle(async () => (await w.row('web')).state === 'pr', 'the chip run adopted');
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'done', 'the first wave end');
    assert.deepEqual(w.lines(), [w.repos.api.root, w.repos.docs.root], 'web was not started');
    assert.equal(w.file().waves[0].members[w.repos.web.name].pr.number, 21);

    // an open upgrade PR of the same rendered files, from a run of one day ago, counts for the canary
    w.setRun('api', { state: 'pr', templatesHash: 'eeeeeeeeeeeeeeee', hash: w.repos.api.bh, runId: 'old-1', startedAt: ago(86400000),
      branch: w.branch('api'), pr: { number: 30, url: 'https://github.com/example/fd-api/pull/30' } });
    w.pr('api', 30, 'OPEN');
    w.pr('docs', 12, 'MERGED');
    await sleep(5500);   // the docs run of the first wave is now older than the 5 s slack: it needs a new start
    const h2 = w.push('core.md', 'v3\n');
    await w.settle(() => w.wave()?.hash === h2 && w.member('api')?.state === 'pr' && w.member('api').pr?.number === 30, 'the open PR adopted');
    await ticks(3, w.port);
    await quiet();
    assert.equal(w.lines().length, 2, 'no run for the adopted PR');
    assert.equal(w.member('api').state, 'pr');
    w.pr('api', 30, 'MERGED');
    await w.settle(() => w.lines().length === 3, 'the follower after the adopted PR merged');
    assert.equal(w.lines()[2], w.repos.docs.root);
    await w.settle(() => w.wave().stage === 'done', 'the second wave end');

    // a fleet file that cannot be read: nothing changes, the drawer says why, the actions are refused, one log line
    writeFileSync(w.fleetFile, '{"waves":');
    w.push('core.md', 'v4\n');
    const badLines = () => w.server.out().split('bootstrap-fleet.json cannot be read').length - 1;
    await w.settle(() => badLines() >= 1, 'the log line of the bad fleet file');
    await ticks(4, w.port);
    await quiet();
    assert.equal(readFileSync(w.fleetFile, 'utf8'), '{"waves":');
    assert.equal(w.lines().length, 3);
    const f = await w.fleet();
    assert.equal(f.ready, false);
    assert.equal(f.why, 'bootstrap-fleet.json cannot be read: fix it or delete it');
    assert.deepEqual(await w.act('pause'), { ok: false, output: 'bootstrap-fleet.json cannot be read: fix it or delete it' });
    assert.equal(badLines(), 1, 'logged once over several ticks');
  } finally { await stop(w.server); }
});

test('fleet: while the PR list cannot be read, an old merged PR on the reused branch does not count as the canary merge', async () => {
  const w = await fleetWorld('fg', [['api', 0], ['web', 3]]);
  const failList = () => path.join(ghDir, w.repos.api.name, 'fail-list');
  try {
    await w.ready();
    // the first wave: api's PR #12 on auto/bootstrap-upgrade-<api hash> merges, web follows and merges too
    w.push('core.md', 'v2\n');
    await w.settle(() => w.lines().length === 1, 'the first canary');
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'done', 'the first wave end');
    w.pr('web', 12, 'MERGED');
    await sleep(5500);   // the runs of the first wave are older than the 5 s slack of the next one
    // the next wave reuses the branch: its new run opens PR #13 there, but gh fails, so the list still says #12 MERGED
    writeFileSync(failList(), 'gh: network down');
    w.fake('api', { number: 13 });
    w.push('core.md', 'v3\n');
    await w.settle(() => w.lines().length === 3, 'the second canary');
    assert.equal(w.lines()[2], w.repos.api.root);
    await w.settle(() => w.run('api').pr?.number === 13, 'the new run status');
    await ticks(5, w.port);
    await quiet();
    assert.notEqual(w.member('api').state, 'merged', 'no merge while the PR list cannot be read');
    assert.equal(w.wave().stage, 'canary');
    assert.equal(w.lines().length, 3, 'no follower start');
    // gh works again and shows the new open PR: the canary waits for its merge
    w.pr('api', 13, 'OPEN');
    unlinkSync(failList());
    await w.settle(() => w.member('api')?.state === 'pr' && w.member('api').pr?.number === 13, 'the canary PR #13');
    assert.equal(w.lines().length, 3);
  } finally { try { unlinkSync(failList()); } catch {} await stop(w.server); }
});

test('fleet: a template edit in progress holds the next starts of a wave; the wave goes on when the templates are back', async () => {
  const w = await fleetWorld('fh', [['api', 0], ['web', 3]]);
  try {
    await w.ready();
    w.push('core.md', 'v2\n');
    await w.settle(() => w.lines().length === 1, 'the canary');
    await w.settle(() => w.member('api')?.state === 'pr', 'the canary PR');
    // an uncommitted edit, then the canary merge: the follower would render the edited templates, so it waits
    writeFileSync(path.join(w.tdir, 'core.md'), 'an edit in progress\n');
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'followers', 'the followers stage');
    await ticks(5, w.port);
    await quiet();
    assert.equal(w.lines().length, 1, 'no follower start while the templates are not ready');
    assert.equal((await w.fleet()).ready, false);
    // the edit is undone: the templates are the wave's again, and the follower starts
    git(w.tpl, 'checkout', '-q', '--', 'templates');
    await w.settle(() => w.lines().length === 2, 'the follower after the edit was undone');
    assert.equal(w.lines()[1], w.repos.web.root);
  } finally { await stop(w.server); }
});

test('fleet: the start answers — a live chip run from before the wave counts, a status error fails, a refused start fails, a removed project is skipped', async () => {
  const w = await fleetWorld('fi', [['api', 0], ['docs', 3], ['gone', 6], ['web', 9]]);
  const helper = liveHelper();
  try {
    await w.ready();
    // a chip run of the new templates started 6 s before the wave and still runs: the start answers "already live"
    writeFileSync(path.join(w.tdir, 'core.md'), 'v2\n');
    const h = w.hash();
    w.setRun('api', { state: 'running', templatesHash: h, hash: w.repos.api.bh, runId: 'chip-early', startedAt: new Date().toISOString(),
      pid: helper.pid, branch: w.branch('api'), pr: null });
    await sleep(6000);
    w.commitPush();
    await w.settle(() => w.wave()?.hash === h && w.member('api')?.state === 'running', 'the early chip run counts for the canary', 20000);
    assert.deepEqual(w.lines(), [], 'no second run');
    assert.equal(w.member('api').launchedAt, w.run('api').startedAt);
    // before the followers start: web's answers break (status error), docs cannot start (its run folder is a file),
    // and gone leaves the registry
    writeFileSync(path.join(w.repos.web.root, '.claude', 'bootstrap.json'), 'not json');
    await w.settle(async () => (await (await fetch(`http://127.0.0.1:${w.port}/api/state`)).json()).find((p) => p.name === w.repos.web.name)?.bootstrap === 'error', 'the status error of web');
    rmSync(path.join(w.repos.docs.root, '.plans', 'auto-runs'), { recursive: true, force: true });
    writeFileSync(path.join(w.repos.docs.root, '.plans', 'auto-runs'), 'a file, not a folder');
    unregister([w.repos.gone.name], w.h);
    await until(async () => !(await (await fetch(`http://127.0.0.1:${w.port}/api/state`)).json()).some((p) => p.name === w.repos.gone.name),
      'the server reads the registry without gone');
    w.setRun('api', { ...w.run('api'), state: 'pr', pr: { number: 12, url: 'https://github.com/example/fi-api/pull/12' } });
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'done', 'the wave end');
    const m = w.wave().members;
    assert.equal(m[w.repos.docs.name].state, 'failed');
    assert.match(m[w.repos.docs.name].error, /could not start/);
    assert.deepEqual([m[w.repos.gone.name].state, m[w.repos.gone.name].error], ['skipped', 'not registered any more']);
    assert.equal(m[w.repos.web.name].state, 'failed');
    assert.match(m[w.repos.web.name].error, /^bootstrap status: /);
    for (const s of ['docs', 'web']) {
      const ev = ofType(await events(w.repos[s].name, w.port), 'wave-launch-failed');
      assert.equal(ev.length, 1, s);
      assert.equal(ev[0].hash, h);
    }
    assert.deepEqual(w.lines(), [], 'none of them started a run');
    assert.match((await w.settle(() => w.notes().find((l) => l.includes('Fleet · done')), 'the done notice')), /2 failed/);
  } finally { await stop(helper); await stop(w.server); }
});

test('fleet: a wave takes only a status checked after the new hash showed; the collector output is redacted', async () => {
  // the collector repo path runs through a file, so its start fails with a message that holds the path
  const blocker = path.join(tmp, 'fj-collect-file');
  writeFileSync(blocker, 'a file, not a folder');
  const w = await fleetWorld('fj', [['api', 0], ['web', 3]], { collect: path.join(blocker, 'token=abc') });
  try {
    await w.ready();
    assert.equal((await w.row('web')).state, 'not-in-wave', 'web is outdated before the push');
    // web's answers go back to the applied ones (up to date) at the moment of the push, with a wave list for the new hash
    const params = JSON.parse(readFileSync(path.join(w.repos.web.root, '.claude', 'bootstrap.json'), 'utf8'));
    params.stack.commands.lint = JSON.parse(readFileSync(path.join(SKILL_DIR, 'references', 'bootstrap.example.json'), 'utf8')).stack.commands.lint;
    writeFileSync(path.join(w.tdir, 'core.md'), 'v2\n');
    const h = w.hash();
    const waves = path.join(w.h, '.claude', 'pipeline-dashboard', 'bootstrap-waves');
    mkdirSync(waves, { recursive: true });
    const base = { v: 1, run: 's1', runAt: '2026-11-27T10:00:00.000Z', at: '2026-11-27T10:00:00.000Z', templatesHash: h, repo: path.join(tmp, 'nimbus-shop'),
      project: 'nimbus-shop', renderHash: '1111222233334444', branch: 'auto/bootstrap-upgrade-1111222233334444' };
    writeFileSync(path.join(waves, h + '.jsonl'), [{ ...base, kind: 'run', id: 's1#0', of: 1 }, { ...base, kind: 'update', id: 's1#1',
      names: ['nimbus-shop', 'Nimbus Example Co'], path: 'core/x.md', repoPath: '', feature: 'a run lock', why: 'every project needs it', excerpt: '' }]
      .map((l) => JSON.stringify(l) + '\n').join(''));
    writeFileSync(path.join(w.repos.web.root, '.claude', 'bootstrap.json'), JSON.stringify(params, null, 2) + '\n');
    w.commitPush();
    await w.settle(() => w.wave()?.hash === h, 'the wave');
    assert.deepEqual(Object.keys(w.wave().members), [w.repos.api.name], 'web is up to date now: not a member');
    await w.settle(() => w.member('api')?.state === 'pr', 'the canary PR');
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'done', 'the wave end');
    const out = w.wave().collect.output;
    assert.match(out, /could not start/);
    assert.ok(out.includes('token=[redacted]') && !out.includes('token=abc'), out);
  } finally { await stop(w.server); }
});

test('fleet: a dirty first tick is still a baseline; the same edit pushed starts nothing, a later change starts a wave', async () => {
  const w = await fleetWorld('fe', [['api', 0]], { dirty: true });
  try {
    await w.ready();
    assert.equal(w.file().baseline, w.hash(), 'the baseline is the hash of the dirty files');
    assert.equal((await w.fleet()).ready, false);
    w.commitPush();
    await ticks(4, w.port);
    await quiet();
    assert.deepEqual(w.file().waves, [], 'the hash did not change');
    assert.deepEqual(w.lines(), []);
    // the canary project is muted: its notices go through it and are not sent; the wave notices still are
    writeFileSync(regFile(w.h), JSON.stringify({ projects: registry(w.h).map((e) => (e.name === w.repos.api.name ? { ...e, mute: true } : e)) }));
    w.push('core.md', 'v2\n');
    await w.settle(() => w.lines().length === 1, 'the wave of the later change');
    assert.deepEqual(w.lines(), [w.repos.api.root]);
    await w.settle(() => w.member('api')?.state === 'pr', 'the canary PR');
    w.pr('api', 12, 'MERGED');
    await w.settle(() => w.wave()?.stage === 'done', 'the wave end');
    await w.settle(() => w.notes().some((l) => l.includes('Fleet · done')), 'the done notification');
    assert.ok(w.wave().notified.includes('canary-pr:' + w.repos.api.name), 'the canary notice was due');
    assert.equal(w.notes().filter((l) => l.includes('Fleet · canary-pr')).length, 0, 'a muted canary sends no canary notice');
    assert.equal(w.notes().filter((l) => l.includes('Fleet · collect')).length, 1, 'the wave notices are never muted');
  } finally { await stop(w.server); }
});
