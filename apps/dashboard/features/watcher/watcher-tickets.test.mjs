import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, resumeWhenFree, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

/**
 * As gitRemote(), for a repo whose plans start from the launch line, which fetches origin: the origin is a local bare repo
 * with `main` pushed, and its path ends in `github.com/example/<name>.git`, so the server reads it as a GitHub repo.
 */
const localRemote = (root, name) => {
  const origin = path.join(tmp, 'github.com', 'example', name + '.git');
  mkdirSync(path.dirname(origin), { recursive: true });
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'commit', '-q', '--allow-empty', '-m', 'start');
  git(root, 'remote', 'add', 'origin', origin);
  git(root, 'push', '-q', '-u', 'origin', 'main');
};

test('cross-repo tickets: a launch and a resume get the related repos of the group; no group gives an empty value', async () => {
  const slug = '20261128-090000-x';
  const web = makeRepo('ct-web', { plans: { [slug]: planText([]) }, script: RELATED_SCRIPT });
  localRemote(web, 'ct-web');
  const api = makeRepo('ct-api', { pipeline: false });
  gitRemote(api, 'ct-api');
  const nogit = makeRepo('ct-nogit', { pipeline: false });
  const other = makeRepo('ct-other', { pipeline: false });
  gitRemote(other, 'ct-other');
  const lone = makeRepo('ct-lone', { plans: { [slug]: planText([]) }, script: RELATED_SCRIPT });
  localRemote(lone, 'ct-lone');
  const want = { group: 'ct-group', self: 'example/ct-web', related: [{ repo: 'example/ct-api', project: 'ct-api', short: '' }] };
  try {
    register([{ name: 'ct-web', root: web, group: 'ct-group' }, { name: 'ct-api', root: api, group: 'ct-group' },
      { name: 'ct-nogit', root: nogit, group: 'ct-group' }, { name: 'ct-other', root: other, group: 'ct-group2' },
      { name: 'ct-lone', root: lone }]);
    await post('/api/launch', { project: 'ct-web', items: [{ slug, mode: 'pr' }] });
    await until(() => relatedLog(web).length === 1, 'the launch line');
    assert.deepEqual(JSON.parse(relatedLog(web)[0]), want);
    // the roots of the other projects of the group (also one with no git remote), not of another group
    await until(() => localLog(web).length === 1, 'the launch line of the group roots');
    assert.deepEqual(localLog(web)[0].split('|').sort(), [api, nogit].sort());
    await resumeWhenFree('ct-web', slug);
    await until(() => relatedLog(web).length === 2, 'the resume line');
    assert.deepEqual(JSON.parse(relatedLog(web)[1]), want);
    // Clean up run with the artifacts removes the run files of the tickets too
    const runs = path.join(web, '.plans', 'auto-runs');
    for (const f of ['-related.json', '-pr-body-live.md']) writeFileSync(path.join(runs, slug + f), 'x');
    assert.equal((await post('/api/cleanup', { project: 'ct-web', slug, artifacts: true })).ok, true);
    for (const f of ['-related.json', '-pr-body-live.md']) assert.ok(!existsSync(path.join(runs, slug + f)), 'removed: ' + slug + f);
    await post('/api/launch', { project: 'ct-lone', items: [{ slug, mode: 'pr' }] });
    await until(() => relatedLog(lone).length === 1, 'the line of the project with no group');
    assert.equal(relatedLog(lone)[0], '');
    await until(() => localLog(lone).length === 1, 'the roots line of the project with no group');
    assert.equal(localLog(lone)[0], '', 'no group: no roots');
  } finally { unregister(['ct-web', 'ct-api', 'ct-nogit', 'ct-other', 'ct-lone']); }
});

test('engine per step: a launch and a resume get the engine env; a Codex window at 93 % turns codex into claude with a note', async () => {
  const slug = '20261210-090000-engine-steps';
  const ENGINE_SCRIPT = PIPE_SCRIPT + `printf '%s\\n' "$AUTO_PIPELINE_ENGINE_IMPLEMENT|$AUTO_PIPELINE_ENGINE_TEST|$AUTO_PIPELINE_ENGINE_CODE_REVIEW|$AUTO_PIPELINE_ENGINE_TEST_REVIEW|$AUTO_PIPELINE_ENGINE_NOTE" >> "$(dirname "$0")/engine.log"\n`;
  const root = makeRepo('eng-web', { plans: { [slug]: planText([]) }, script: ENGINE_SCRIPT });
  const engineLog = () => { const f = path.join(root, '.claude', 'scripts', 'engine.log'); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').slice(0, -1) : []; };
  const enginesFile = path.join(home, '.claude', 'pipeline-dashboard', 'engines.json');
  const codexDir = path.join(home, '.codex');
  try {
    mkdirSync(path.dirname(enginesFile), { recursive: true });
    writeFileSync(enginesFile, JSON.stringify({ implement: 'codex', 'test-review': 'codex' }));
    register([{ name: 'eng-web', root }]);
    await post('/api/launch', { project: 'eng-web', items: [{ slug, mode: 'pr' }] });
    await until(() => engineLog().length === 1, 'the launch line');
    assert.equal(engineLog()[0], 'codex|claude|claude|codex|');
    await resumeWhenFree('eng-web', slug);
    await until(() => engineLog().length === 2, 'the resume line');
    assert.equal(engineLog()[1], 'codex|claude|claude|codex|');
    // a Codex session file with the weekly window at 93 %: the next resume falls back to claude, with the reason
    const day = path.join(codexDir, 'sessions', '2026', '12', '09');
    mkdirSync(day, { recursive: true });
    const resetsAt = Math.floor(Date.now() / 1000) + 24 * 60 * 60;
    writeFileSync(path.join(day, 's.jsonl'), JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', rate_limits: {
      limit_id: 'codex', primary: { used_percent: 93, window_minutes: 10080, resets_at: resetsAt } } } }) + '\n');
    await resumeWhenFree('eng-web', slug);
    await until(() => engineLog().length === 3, 'the resume line at 93 %');
    assert.equal(engineLog()[2], 'claude|claude|claude|claude|codex near its limit: seven_day 93%');
  } finally {
    unregister(['eng-web']);
    rmSync(enginesFile, { force: true });
    rmSync(codexDir, { recursive: true, force: true });
  }
});

test('cross-repo tickets: the watcher reads needs-triage issues, notifies each new one once, and keeps its baseline', async () => {
  const root = makeRepo('ct-tri', { pipeline: false });
  gitRemote(root, 'ct-tri');
  setIssues('ct-tri', [issue(89)]);
  const triEvents = async () => ofType(await events('ct-tri'), 'triage-ticket');
  try {
    register([{ name: 'ct-tri', root, group: 'ct-group3' }]);
    // the first read is a baseline: no event, no notification
    await settle(() => JSON.stringify(watchJson('ct-tri')?.triage) === '[89]', 'the baseline [89]');
    assert.deepEqual(await triEvents(), []);
    assert.deepEqual(triNotes('ct-tri', 89), []);
    assert.ok(ghCalls('ct-tri').includes('repos/{owner}/{repo}/issues?labels=from-pipeline,needs-triage&state=open&per_page=100'), 'the triage query');
    // a new issue: one event and one notification that opens the checklist of the group
    setIssues('ct-tri', [issue(89), issue(90, '2026-11-28T10:00:00Z')]);
    const ev = await settle(async () => { const e = await triEvents(); return e.length && e; }, 'the triage-ticket event');
    assert.deepEqual({ ...ev[0], at: undefined }, { at: undefined, project: 'ct-tri', type: 'triage-ticket', number: 90,
      title: 'Total is null', url: 'https://example.test/issues/90' });
    await settle(() => triNotes('ct-tri', 90).length === 1, 'the notification of #90');
    assert.ok(triNotes('ct-tri', 90)[0].includes('?checklist=ct-group3&issue=90'), triNotes('ct-tri', 90)[0]);
    await ticks(2);
    await quiet();
    assert.equal(triNotes('ct-tri', 90).length, 1, 'one notification');
    assert.equal((await triEvents()).length, 1, 'one event');
    // GET /api/ledger has the triage items, newest first
    const led = await settle(async () => { const r = await getLedger('ct-group3'); return r.body?.triage?.items?.length === 2 && r.body; }, 'the ledger triage');
    assert.deepEqual(led.triage.items[0], { project: 'ct-tri', repo: 'example/ct-tri', number: 90, title: 'Total is null',
      url: 'https://example.test/issues/90', createdAt: '2026-11-28T10:00:00Z' });
    assert.equal(led.triage.items[1].number, 89);
    assert.deepEqual(led.triage.errors, []);
    assert.equal(led.triage.full, false);
    // the route guard of every /api/* route
    assert.equal((await getLedger('ct-group3', { Origin: 'https://evil.example' })).status, 403);
    // a failed read keeps the baseline and the items of the last good read
    writeFileSync(path.join(ghData('ct-tri'), 'fail-issues'), 'HTTP 502: Bad Gateway');
    const bad = await settle(async () => { const r = await getLedger('ct-group3'); return r.body?.triage?.errors?.length && r.body; }, 'the triage error');
    assert.equal(bad.triage.errors[0].project, 'ct-tri');
    assert.match(bad.triage.errors[0].error, /^HTTP 502/);
    assert.equal(bad.triage.items.length, 2, 'the items of the last good read stay');
    await ticks(2);
    assert.deepEqual(watchJson('ct-tri').triage, [89, 90]);
    assert.equal((await triEvents()).length, 1);
    unlinkSync(path.join(ghData('ct-tri'), 'fail-issues'));
    setIssues('ct-tri', [issue(90, '2026-11-28T10:00:00Z')]);
    await settle(() => JSON.stringify(watchJson('ct-tri')?.triage) === '[90]', 'the triage [90]');
    assert.equal((await triEvents()).length, 1, 'a closed issue gives no event');
    // a full page: an issue that drops off the page and comes back does not notify again
    const page = Array.from({ length: 100 }, (_, i) => issue(1000 + i));
    setIssues('ct-tri', page, true);
    await settle(async () => (await triEvents()).some((e) => e.number === 1000), 'the event of #1000');
    await settle(() => (watchJson('ct-tri')?.triage || []).includes(1099), 'the full baseline');
    setIssues('ct-tri', page.slice(1), true);
    await ticks(2);
    assert.ok(watchJson('ct-tri').triage.includes(1000), 'the full page keeps the old number');
    setIssues('ct-tri', page, true);
    await ticks(2);
    assert.equal((await triEvents()).filter((e) => e.number === 1000).length, 1, 'no second event for #1000');
    // the 99-item page above was full too: wait for the tick that read the 100-item page again (a slow tick takes over 1 s)
    const full = await settle(async () => { const r = await getLedger('ct-group3'); return r.body?.triage?.full && r.body.triage.items?.length === 100 && r.body; }, 'full: true with the 100-item page');
    assert.equal(full.triage.items.length, 100);
  } finally { unregister(['ct-tri']); }
});

test('cross-repo tickets: one triage reader per repo, and a project that leaves its group gets a new baseline', async () => {
  const a = makeRepo('ct-dup-a', { pipeline: false });
  const b = makeRepo('ct-dup-b', { pipeline: false });
  for (const r of [a, b]) { git(r, 'init', '-q'); git(r, 'remote', 'add', 'origin', 'https://github.com/example/ct-dup.git'); }
  setIssues('ct-dup-a', [issue(5)]);
  // a baseline of ct-dup-b from a time when it was the reader: stale, it must not count when b reads again
  mkdirSync(stateDir('ct-dup-b'), { recursive: true });
  writeFileSync(path.join(stateDir('ct-dup-b'), 'watch.json'), JSON.stringify({ triage: [1] }));
  try {
    register([{ name: 'ct-dup-a', root: a, group: 'ct-group5' }, { name: 'ct-dup-b', root: b, group: 'ct-group5' }]);
    await settle(() => JSON.stringify(watchJson('ct-dup-a')?.triage) === '[5]', 'the baseline [5]');
    setIssues('ct-dup-a', [issue(5), issue(6, '2026-11-28T10:00:00Z')]);
    await settle(async () => ofType(await events('ct-dup-a'), 'triage-ticket').length === 1, 'the event of #6');
    await settle(() => triNotes('ct-dup-a', 6).length === 1, 'the notification of #6');
    await ticks(2);
    await quiet();
    assert.equal(ofType(await events('ct-dup-a'), 'triage-ticket').length, 1);
    assert.equal(ofType(await events('ct-dup-b'), 'triage-ticket').length, 0, 'the second entry reads nothing');
    assert.equal(triNotes('ct-dup-b', 6).length, 0);
    assert.equal(triNotes('ct-dup-a', 6).length, 1);
    assert.ok(!ghCalls('ct-dup-b').includes('/issues?'), 'no triage call from the second entry');
    assert.equal(watchJson('ct-dup-b').triage, null, 'the second entry keeps no baseline');
    const led = await getLedger('ct-group5');
    assert.deepEqual(led.body.triage.items.filter((i) => i.number === 6).length, 1, 'the issue is listed once');
    // a failed read of the shared repo gives one error row, not one per registry entry
    writeFileSync(path.join(ghData('ct-dup-a'), 'fail-issues'), 'HTTP 502: Bad Gateway');
    const bad = await settle(async () => { const r = await getLedger('ct-group5'); return r.body?.triage?.errors?.length && r.body; }, 'the triage error of ct-dup');
    assert.deepEqual(bad.triage.errors.map((e) => e.project), ['ct-dup-a']);
    unlinkSync(path.join(ghData('ct-dup-a'), 'fail-issues'));
    // ct-dup-a leaves the group: ct-dup-b reads now, with a new baseline, so #5 and #6 do not notify again
    setIssues('ct-dup-b', [issue(5), issue(6, '2026-11-28T10:00:00Z')]);
    writeFileSync(regFile(), JSON.stringify({ projects: registry().map((e) => (e.name === 'ct-dup-a' ? { name: e.name, root: e.root } : e)) }));
    await settle(() => watchJson('ct-dup-a')?.triage === null, 'triage null after the group is removed');
    await settle(() => JSON.stringify(watchJson('ct-dup-b')?.triage) === '[5,6]', 'the new baseline of ct-dup-b');
    await ticks(1);
    await quiet();
    assert.equal(ofType(await events('ct-dup-b'), 'triage-ticket').length, 0, 'the new reader gives no event for old issues');
    assert.equal(triNotes('ct-dup-b', 6).length, 0);
  } finally { unregister(['ct-dup-a', 'ct-dup-b']); }
});

test('cross-repo tickets: the notification subtitle has no link and no secret of the issue title', async () => {
  const root = makeRepo('ct-sub', { pipeline: false });
  gitRemote(root, 'ct-sub');
  setIssues('ct-sub', [issue(1)]);
  try {
    register([{ name: 'ct-sub', root, group: 'ct-group6' }]);
    await settle(() => JSON.stringify(watchJson('ct-sub')?.triage) === '[1]', 'the baseline [1]');
    setIssues('ct-sub', [issue(1), { ...issue(2), title: 'Total is null https://example.test/x?y=1 token=sk-test-0000' }]);
    const line = await settle(() => triNotes('ct-sub', 2)[0], 'the notification of #2');
    assert.ok(line.includes('-subtitle Total is null token=[redacted] -message'), line);
    assert.ok(!line.includes('example.test/x') && !line.includes('sk-test-0000'), line);
  } finally { unregister(['ct-sub']); }
});

test('cross-repo tickets: a project with no group makes no triage call', async () => {
  const root = makeRepo('ct-solo', { pipeline: false });
  gitRemote(root, 'ct-solo');
  try {
    register([{ name: 'ct-solo', root }]);
    await seen('ct-solo');
    assert.ok(!ghCalls('ct-solo').includes('/issues?'), ghCalls('ct-solo'));
    assert.equal(watchJson('ct-solo').triage, null);
  } finally { unregister(['ct-solo']); }
});
