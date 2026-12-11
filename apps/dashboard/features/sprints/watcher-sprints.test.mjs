import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from '../../test/watcher-helpers.mjs';

for (const [status, first] of [['active', 'zzz'], ['proposed', 'aaa']]) {
  test('sprints: with sprint s1 ' + status + ', the first free slot goes to ' + first, async () => {
    const tag = status === 'active' ? 'a' : 'p';
    const api = makeRepo('api41' + tag, { pipeline: false });
    setPrs('api41' + tag, [prRow(1, 'MERGED')]);
    const wait = ['api41' + tag + ' PR #1 merged'];
    const web = makeRepo('web41' + tag, { plans: {
      aaa: sprintPlanText(wait, []),
      zzz: sprintPlanText(wait, ['- **Sprint**: s1', '- **Tickets**: #41']),
    } });
    writeSprint('sp41' + tag, 's1', { status });
    try {
      register([{ name: 'api41' + tag, root: api }, { name: 'web41' + tag, root: web, group: 'sp41' + tag }]);
      await settle(async () => ofType(await events('web41' + tag), 'wait-met').length === 2, 'two wait-met');
      const args = await settle(() => argsOf(web).length && argsOf(web), 'the first start');
      assert.equal(args[0], '--to-pr ' + first + '.md');
      await settle(() => argsOf(web).length === 2, 'the second start, at a later tick');
    } finally { unregister(['api41' + tag, 'web41' + tag]); }
  });
}


test('sprints: a Waits for plan of a paused sprint does not start; after Resume it starts', async () => {
  const api = makeRepo('api41z', { pipeline: false });
  setPrs('api41z', [prRow(1, 'MERGED')]);
  const web = makeRepo('web41z', { plans: { zzz: sprintPlanText(['api41z PR #1 merged'], ['- **Sprint**: s1', '- **Tickets**: #41']) } });
  writeSprint('sp41z', 's1', { status: 'paused' });
  try {
    register([{ name: 'api41z', root: api }, { name: 'web41z', root: web, group: 'sp41z' }]);
    await settle(async () => ofType(await events('web41z'), 'wait-met').length === 1, 'the wait is met');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), [], 'the plan of the paused sprint did not start');
    // the row tells the page why it waits (slot-wait.js: "sprint s1 is paused")
    const row = await plan('web41z', 'zzz');
    assert.equal(row.sprintPaused, true);
    assert.equal(row.sprint, 's1');
    writeSprint('sp41z', 's1');
    assert.equal((await plan('web41z', 'zzz')).sprintPaused, false, 'Resume clears the flag');
    const args = await settle(() => argsOf(web).length && argsOf(web), 'the start after Resume');
    assert.equal(args[0], '--to-pr zzz.md');
  } finally { unregister(['api41z', 'web41z']); }
});

test('sprints: dash launch refuses a plan whose sprint is not active, and a plan with no sprint while everything else waits', async () => {
  const sp = (name) => sprintPlanText([], ['- **Sprint**: ' + name, '- **Tickets**: #41']);
  const r = goRepo('gos', 'gosg', { s9plan: sp('s9'), nosprint: goPlan(), runs: goPlan(), late: goPlan(), errplan: sp('s2'),
    ticketplan: sprintPlanText([], ['- **Tickets**: #41']) });
  try {
    await seen('gos');
    r.push('s9plan', 'nosprint', 'runs', 'late', 'errplan', 'ticketplan'); r.validate('s9plan', 'nosprint', 'runs', 'late', 'errplan', 'ticketplan');
    writeSprint('gosg', 's9', { status: 'proposed' });
    assert.deepEqual(await launchGo('gos', 's9plan'), { status: 409, body: { error: "the plan's sprint s9 is proposed" } });
    writeSprint('gosg', 's9', { status: 'paused' });
    assert.deepEqual(await launchGo('gos', 's9plan'), { status: 409, body: { error: "the plan's sprint s9 is paused" } });
    rmSync(path.join(home, '.claude', 'pipeline-dashboard', 'groups', 'gosg', 'sprints', 's9.md'));
    assert.deepEqual(await launchGo('gos', 's9plan'), { status: 409, body: { error: "the plan's sprint s9 is missing" } });
    writeSprint('gosg', 's2', { checkpoints: ['#99'] });
    assert.deepEqual(await launchGo('gos', 'errplan'), { status: 409, body: { error: "the plan's sprint s2 is active with errors" } });
    writeSprint('gosg', 's1');
    assert.deepEqual(await launchGo('gos', 'nosprint'), { status: 409, body: { error: 'sprint s1 is active and everything else waits: put the plan in a sprint, or start it by hand' } });
    for (const s of ['s9plan', 'errplan', 'nosprint']) assert.equal(existsSync(path.join(goDir('gos'), s + '.json')), false, s);
    // a plan with no Sprint line for a ticket of the active sprint is sprint work: not held
    setLoad(HIGH);
    assert.equal((await launchGo('gos', 'ticketplan')).body.queued, true);
    assert.equal((await goList('gosg')).find((g) => g.slug === 'ticketplan').held, null);
    rmSync(path.join(goDir('gos'), 'ticketplan.json'));
    setLoad(CALM);
    const d = dashRun('launch', 'gos', 'nosprint');
    assert.equal(d.code, 1);
    assert.match(d.stderr, /dash: 409 sprint s1 is active and everything else waits/);
    setLoad(HIGH);   // the queued plans stay in the go list while the tests read it
    writeSprint('gosg', 's1', { ee: 'runs' });
    assert.deepEqual((await launchGo('gos', 'runs')).body.queued, true);
    // the owner sets the sprint to "everything else waits" after the launch: the go plan is held, and does not start
    writeSprint('gosg', 's1');
    const waitsWhy = 'sprint s1 is active and everything else waits: put the plan in a sprint, or start it by hand';
    assert.equal((await goList('gosg')).find((g) => g.slug === 'runs').held, waitsWhy);
    setLoad(CALM);
    await ticks(4);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the held go plan did not start');
    setLoad(HIGH);
    writeSprint('gosg', 's1', { deadline: sprintTime(new Date(Date.now() - 5 * 60000)) });
    assert.deepEqual((await launchGo('gos', 'late')).body.queued, true, 'after the deadline the sprint no longer blocks');
  } finally { setLoad(CALM); unregister(['gos']); }
});
