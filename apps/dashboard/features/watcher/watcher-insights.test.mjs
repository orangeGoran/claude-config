import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

test('insights ledger: the watcher adds one line for a finished run, no second line on later ticks, and none for a generic project', async () => {
  const finishedRun = (root) => {
    const runs = path.join(root, '.plans', 'auto-runs');
    writeFileSync(path.join(runs, 'demo-run.log'), [
      JSON.stringify({ type: 'system', subtype: 'init', session_id: 'sess-ledger-1' }),
      JSON.stringify({ type: 'result', session_id: 'sess-ledger-1', model_usage_since_last_result: { 'model-demo': { costUSD: 1.5 } } }),
    ].join('\n') + '\n');
    writeFileSync(path.join(runs, 'demo-run.md'), '# Auto-pipeline run: demo-run\n\n- **Outcome**: needs-you\n\n## Status: PR OPEN\n');
  };
  const root = makeRepo('ledger-demo');
  const generic = makeRepo('ledger-generic', { pipeline: false });   // no auto-pipeline.sh: not in the ledger
  finishedRun(root);
  finishedRun(generic);
  const ledger = path.join(home, '.claude', 'pipeline-dashboard', 'insights.jsonl');
  const all = () => (existsSync(ledger) ? readFileSync(ledger, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const ours = () => all().filter((l) => l.project === 'ledger-demo' && l.slug === 'demo-run');
  try {
    register([{ name: 'ledger-generic', root: generic }, { name: 'ledger-demo', root }]);
    const found = await settle(() => ours().length && ours(), 'the ledger line of ledger-demo/demo-run');
    assert.equal(found.length, 1);
    assert.equal(found[0].cost, 1.5);
    assert.equal(found[0].outcome, 'needs-you');
    await ticks(3);
    assert.equal(ours().length, 1, 'later ticks add no second line');
    assert.equal(all().filter((l) => l.project === 'ledger-generic').length, 0, 'a generic-flavor project is not in the ledger');
  } finally { unregister(['ledger-demo', 'ledger-generic']); }
});

test('insights ledger: the watcher logs a run it cannot read once, also when the run fails again', async () => {
  const root = makeRepo('ledger-broken');
  const runs = path.join(root, '.plans', 'auto-runs');
  const bad = path.join(runs, 'broken-run.log');
  mkdirSync(bad);   // a folder: the read fails with EISDIR
  writeFileSync(path.join(runs, 'broken-run.md'), '# Auto-pipeline run: broken-run\n\n- **Outcome**: needs-you\n\n## Status: PR OPEN\n');
  const said = () => server.out().split('\n').filter((l) => l.includes('watcher: insights: cannot read') && l.includes(bad)).length;
  try {
    register([{ name: 'ledger-broken', root }]);
    await settle(() => said() >= 1, 'the cannot-read line');
    // a new file in the folder changes its time, so the run is tried (and fails) again
    writeFileSync(path.join(bad, 'more.txt'), 'x');
    await ticks(3);
    assert.equal(said(), 1, 'the same error path is logged once');
  } finally { unregister(['ledger-broken']); }
});

test('insights ledger: the watcher logs a session cache warning once, and again after a good tick', async () => {
  const pd = path.join(home, '.claude', 'pipeline-dashboard');
  const cache = path.join(pd, 'session-accounts.json');
  const txDir = path.join(home, '.claude', 'projects', 'proj-acct-watch');
  mkdirSync(pd, { recursive: true });
  mkdirSync(txDir, { recursive: true });
  writeFileSync(path.join(txDir, 'sess-acct-watch-1.jsonl'),
    JSON.stringify({ type: 'session-owner', accountUuid: 'acct-demo-1', sessionId: 'sess-acct-watch-1' }) + '\n'
    + JSON.stringify({ type: 'user', timestamp: '2026-12-21T10:00:00Z' }) + '\n');
  appendFileSync(path.join(pd, 'insights-chats.jsonl'), JSON.stringify({ v: 1, at: '2026-12-21T10:00:00Z', key: 'k-acct-watch-1', kind: 'project',
    session: 'sess-acct-watch-1', cost: null, tokens: { input: 1, cacheWrite: 0, cacheRead: 0, output: 1 } }) + '\n');
  rmSync(cache, { recursive: true, force: true });
  mkdirSync(cache);   // a folder: the save of the cache fails
  const said = () => server.out().split('\n').filter((l) => l.includes('watcher: insights: session accounts:')).length;
  const start = said();
  try {
    await settle(() => said() >= start + 1, 'the session cache warning');
    await ticks(2);
    assert.equal(said(), start + 1, 'the same warning is logged once');
    rmSync(cache, { recursive: true, force: true });
    await settle(() => existsSync(cache) && statSync(cache).isFile(), 'a good save of the session cache');
    rmSync(cache, { force: true });
    mkdirSync(cache);
    await settle(() => said() >= start + 2, 'the warning again after a good tick');
  } finally {
    rmSync(cache, { recursive: true, force: true });
    rmSync(txDir, { recursive: true, force: true });
  }
});
