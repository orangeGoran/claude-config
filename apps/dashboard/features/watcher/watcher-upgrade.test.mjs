import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

test('a stale upgrade PR gives one upgrade-stale event and one notification', async () => {
  // a repo set up with /bootstrap-project, then one answer changes: render.mjs --status says outdated
  const root = makeRepo('upgstale');
  gitRemote(root, 'upgstale');
  const example = JSON.parse(readFileSync(path.join(SKILL_DIR, 'references', 'bootstrap.example.json'), 'utf8'));
  example.git.base = 'main';
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(example, null, 2));
  execFileSync(process.execPath, [path.join(SKILL_DIR, 'scripts', 'render.mjs'), root, '--stage', path.join(tmp, 'upgstale-stage'), '--apply', 'new'],
    { stdio: 'ignore' });
  const params = JSON.parse(readFileSync(path.join(root, '.claude', 'bootstrap.json'), 'utf8'));
  params.stack.commands.lint = 'node --check index.mjs';
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(params, null, 2) + '\n');
  setPrs('upgstale', [prRow(41, 'OPEN', { headRefName: 'auto/bootstrap-upgrade-' + OLD_UPGRADE })]);
  upgradeRunFile(root, 41);
  // a repo with the same stale status file and an open PR, but no bootstrap.json: the status is "missing"
  const noBoot = makeRepo('upgnoboot');
  gitRemote(noBoot, 'upgnoboot');
  setPrs('upgnoboot', [prRow(42, 'OPEN', { headRefName: 'auto/bootstrap-upgrade-' + OLD_UPGRADE })]);
  upgradeRunFile(noBoot, 42);
  try {
    register([{ name: 'upgstale', root }, { name: 'upgnoboot', root: noBoot }]);
    const ev = await settle(async () => { const e = ofType(await events('upgstale'), 'upgrade-stale'); return e.length && e; }, 'upgrade-stale');
    assert.equal(ev.length, 1);
    assert.equal(ev[0].number, 41);
    assert.equal(ev[0].prHash, OLD_UPGRADE);
    assert.match(ev[0].hash, /^[0-9a-f]{16}$/);
    assert.notEqual(ev[0].hash, OLD_UPGRADE);
    assert.equal(ev[0].url, 'https://github.com/o/r/pull/41');
    assert.equal(ev[0].branch, 'auto/bootstrap-upgrade-' + OLD_UPGRADE);
    // the notification is sent after the event is written
    const line = await until(() => staleNotes('upgstale')[0], 'the upgrade-stale notification');
    assert.ok(line.includes('/?proj=upgstale'), line);
    assert.ok(line.includes('PR #41'), line);
    assert.equal(watchJson('upgstale').upgradeStale, '41:' + ev[0].hash);
    // no repeat on later ticks
    await ticks(2);
    await quiet();
    assert.equal(ofType(await events('upgstale'), 'upgrade-stale').length, 1, 'no second event');
    assert.equal(staleNotes('upgstale').length, 1, 'no second notification');
    // no bootstrap.json: no event, no key
    assert.equal(ofType(await events('upgnoboot'), 'upgrade-stale').length, 0, 'a missing bootstrap.json gives no event');
    assert.equal(watchJson('upgnoboot')?.upgradeStale ?? null, null);
    // a PR of the current hash is not stale: the key clears, with no new event
    upgradeRunFile(root, 41, ev[0].hash);
    await settle(() => watchJson('upgstale')?.upgradeStale === null, 'the key cleared');
    await ticks(2);
    await quiet();
    assert.equal(ofType(await events('upgstale'), 'upgrade-stale').length, 1, 'no event for a PR of the current hash');
    assert.equal(staleNotes('upgstale').length, 1);
    // a failed PR list read keeps the last good list, whose PR state can be old: no event while gh fails
    const failList = path.join(ghDir, 'upgstale', 'fail-list');
    writeFileSync(failList, 'gh: network down');
    await ticks(2);
    upgradeRunFile(root, 41);
    await ticks(2);
    assert.equal(ofType(await events('upgstale'), 'upgrade-stale').length, 1, 'no event while the PR list cannot be read');
    assert.equal(watchJson('upgstale').upgradeStale, null, 'the key stays while the PR list cannot be read');
    unlinkSync(failList);
    await settle(async () => ofType(await events('upgstale'), 'upgrade-stale').length === 2, 'the event after the PR list reads again');
  } finally { unregister(['upgstale', 'upgnoboot']); }
});

test('a templates status that is still being refreshed gives no upgrade-stale event for a PR of the new hash', async () => {
  // a set-up repo whose status the page has read once: the cache holds hash A
  const root = makeRepo('upgbusy');
  gitRemote(root, 'upgbusy');
  const example = JSON.parse(readFileSync(path.join(SKILL_DIR, 'references', 'bootstrap.example.json'), 'utf8'));
  example.git.base = 'main';
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(example, null, 2));
  const render = path.join(SKILL_DIR, 'scripts', 'render.mjs');
  execFileSync(process.execPath, [render, root, '--stage', path.join(tmp, 'upgbusy-stage'), '--apply', 'new'], { stdio: 'ignore' });
  // one answer changes after the apply: the status is outdated with hash A
  const params = JSON.parse(readFileSync(path.join(root, '.claude', 'bootstrap.json'), 'utf8'));
  params.stack.commands.lint = 'node --check index.mjs';
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(params, null, 2) + '\n');
  try {
    register([{ name: 'upgbusy', root }]);
    const stateOf = async () => (await (await fetch(`http://127.0.0.1:${port}/api/state`)).json()).find((x) => x.name === 'upgbusy');
    const st = await until(async () => { const s = await stateOf(); return s?.bootstrapHash && s.bootstrap === 'outdated' && s; }, 'the outdated status of upgbusy');
    const hashA = st.bootstrapHash;
    // a second answer changes (hash B), and an upgrade run of hash B opens PR #43 at once: the PR is up to date
    params.stack.commands.lint = 'node --check main.mjs';
    writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(params, null, 2) + '\n');
    const hashB = JSON.parse(execFileSync(process.execPath, [render, root, '--status'], { encoding: 'utf8' })).hash;
    assert.match(hashB, /^[0-9a-f]{16}$/);
    assert.notEqual(hashB, hashA);
    setPrs('upgbusy', [prRow(43, 'OPEN', { headRefName: 'auto/bootstrap-upgrade-' + hashB })]);
    await ticks(2);
    writeFileSync(path.join(root, '.plans', 'auto-runs', 'bootstrap-upgrade.json'), JSON.stringify({ state: 'pr', hash: hashB,
      branch: 'auto/bootstrap-upgrade-' + hashB, pr: { number: 43, url: 'https://github.com/o/r/pull/43' } }));
    // the watcher is the first reader after the change (nothing reads /api/state here): its tick starts the
    // refresh and still gets hash A, which must not make PR #43 stale
    await ticks(3);
    await until(async () => (await stateOf())?.bootstrapHash === hashB, 'the refreshed templates status');
    await ticks(2);
    assert.equal(ofType(await events('upgbusy'), 'upgrade-stale').length, 0, 'no event from the old hash of a refresh that still runs');
    assert.equal(watchJson('upgbusy')?.upgradeStale ?? null, null);
  } finally { unregister(['upgbusy']); }
});

test("the dashboard's own repo gets the upgrade-stale event of an open upgrade PR of older templates, like any repo", async () => {
  const chromeBefore = process.env.CHROME;
  process.env.CHROME = '/nonexistent';   // docs-media exits on import without a Chrome unless it is not the main module
  const { copyDashboard } = await import('../../../../scripts/docs-media.mjs');
  if (chromeBefore === undefined) delete process.env.CHROME; else process.env.CHROME = chromeBefore;
  const box = path.join(tmp, 'own-upgrade');
  const ownHome = path.join(box, 'home');
  mkdirSync(path.join(ownHome, '.claude'), { recursive: true });
  const dash = path.join(box, 'Workspace', 'claude-config');
  const script = copyDashboard(dash);
  gitRemote(dash, 'claude-config');
  // the copy is an outdated bootstrap project with an open upgrade PR of older templates
  const example = JSON.parse(readFileSync(path.join(SKILL_DIR, 'references', 'bootstrap.example.json'), 'utf8'));
  example.git.base = 'main';
  mkdirSync(path.join(dash, '.claude'), { recursive: true });
  writeFileSync(path.join(dash, '.claude', 'bootstrap.json'), JSON.stringify(example, null, 2));
  execFileSync(process.execPath, [path.join(dash, 'skills', 'bootstrap-project', 'scripts', 'render.mjs'), dash,
    '--stage', path.join(box, 'stage'), '--apply', 'new'], { stdio: 'ignore' });
  const params = JSON.parse(readFileSync(path.join(dash, '.claude', 'bootstrap.json'), 'utf8'));
  params.stack.commands.lint = 'node --check index.mjs';
  writeFileSync(path.join(dash, '.claude', 'bootstrap.json'), JSON.stringify(params, null, 2) + '\n');
  mkdirSync(path.join(dash, '.plans', 'auto-runs'), { recursive: true });
  upgradeRunFile(dash, 44);
  setPrs('claude-config', [prRow(44, 'OPEN', { headRefName: 'auto/bootstrap-upgrade-' + OLD_UPGRADE })]);
  register([{ name: 'dash', root: dash }], ownHome);
  const p = await freePort(), q = await freePort();
  const own = await startServer(envFor(ownHome, p, q), script);
  extraServers.push(own);
  try {
    await seen('dash', ownHome, p);
    // the templates status is read in the background (render.mjs --status); a later tick uses it
    const ev = await until(async () => {
      await ticks(1, p);
      const e = ofType(await events('dash', p), 'upgrade-stale');
      return e.length && e;
    }, "the upgrade-stale event of the dashboard's own repo");
    assert.equal(ev.length, 1);
    assert.equal(ev[0].number, 44);
    assert.equal(ev[0].prHash, OLD_UPGRADE);
    assert.equal(watchJson('dash', ownHome).upgradeStale, '44:' + ev[0].hash);
  } finally { await stop(own); }
});
