import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

test('mute: POST /api/mute sets and clears mute, and Settings never change it', async () => {
  const oldText = readFileSync(regFile(), 'utf8');
  const a = makeRepo('mu-a');
  const b = makeRepo('mu-b');
  try {
    register([{ name: 'mu-a', root: a }, { name: 'mu-b', root: b }]);
    assert.deepEqual(await post('/api/mute', { projects: ['mu-a'], mute: true }), { ok: true });
    assert.equal(regEntry('mu-a').mute, true);
    assert.equal('mute' in regEntry('mu-b'), false);
    const st = await (await fetch(`http://127.0.0.1:${port}/api/state`)).json();
    assert.equal(st.find((x) => x.name === 'mu-a').mute, true);
    assert.equal(st.find((x) => x.name === 'mu-b').mute, false);
    // ⚙ Settings opened now: its rows say mu-a is muted and mu-b is not
    const stale = (await (await fetch(`http://127.0.0.1:${port}/api/registry`)).json()).map((e) => ({ ...e, _orig: e.name }));
    // two saves at the same time both land
    const both = await Promise.all([post('/api/mute', { projects: ['mu-b'], mute: true }), post('/api/mute', { projects: ['mu-a'], mute: false })]);
    assert.deepEqual(both, [{ ok: true }, { ok: true }]);
    assert.equal(regEntry('mu-b').mute, true);
    assert.equal('mute' in regEntry('mu-a'), false);
    // bad bodies change nothing
    for (const bad of [{ mute: true }, { projects: [], mute: true }, { projects: ['gone'], mute: true },
      { projects: ['../../x'], mute: true }, { projects: ['mu-a'], mute: 'yes' },
      // more than MUTE_MAX (100) names: the page sends a larger group in parts
      { projects: Array(101).fill('mu-a'), mute: true }]) {
      const r = await postRaw('/api/mute', bad);
      assert.equal(r.status, 400, JSON.stringify(bad));
      assert.equal(r.text, '{"error":"bad mute"}');
    }
    // a cross-site request is refused and changes nothing
    const evil = await postRaw('/api/mute', { projects: ['mu-a'], mute: true }, { Origin: 'https://evil.example' });
    assert.equal(evil.status, 403);
    assert.equal('mute' in regEntry('mu-a'), false);
    // Settings save the stale rows: the stored mute values stay, a posted mute is not kept
    assert.equal((await post('/api/registry', { projects: stale })).ok, true);
    assert.equal(regEntry('mu-b').mute, true, 'the stored mute stays');
    assert.equal('mute' in regEntry('mu-a'), false, 'a posted mute: true is not kept');
    // a rename in Settings (new name, old _orig) keeps the mute
    const rows = (await (await fetch(`http://127.0.0.1:${port}/api/registry`)).json()).map((e) => ({ ...e, _orig: e.name }));
    const renamed = rows.map((e) => (e.name === 'mu-b' ? { ...e, name: 'mu-b2' } : e));
    assert.equal((await post('/api/registry', { projects: renamed })).ok, true);
    assert.equal(regEntry('mu-b2').mute, true, 'a renamed entry keeps its mute');
    assert.equal(regEntry('mu-b'), undefined);
  } finally { writeFileSync(regFile(), oldText); }
});

test('mute: a muted project gets events but no notification', async () => {
  const web = makeRepo('mu-web', { plans: { a: '# Plan: a\n' } });
  report(web, 'a', 'RUNNING');
  const lines = () => notes().filter((l) => l.includes('?sel=mu-web%2Fa'));
  try {
    register([{ name: 'mu-web', root: web, mute: true }]);
    await settle(() => watchJson('mu-web')?.outcomes, 'the first tick');
    report(web, 'a', 'PR OPEN — https://example.test/pr/3');
    await settle(async () => ofType(await events('mu-web'), 'run-outcome').some((e) => e.slug === 'a' && e.outcome === 'needs-you'), 'needs-you');
    await ticks(2);
    await quiet();
    assert.deepEqual(lines(), [], 'a muted project gets no notification');
    // unmuted: the next outcome change notifies
    writeFileSync(regFile(), JSON.stringify({ projects: registry().map((e) => (e.name === 'mu-web' ? { name: e.name, root: e.root } : e)) }));
    await ticks(1);
    report(web, 'a', 'FAILED: test');
    await settle(() => lines().some((l) => l.includes('-title mu-web · run failed')), 'the notification after the unmute');
  } finally { unregister(['mu-web']); }
});

test('mute: a triage notification is skipped only when every entry on the repo is muted', async () => {
  const a = makeRepo('mt-dup-a', { pipeline: false });
  const b = makeRepo('mt-dup-b', { pipeline: false });
  for (const r of [a, b]) { git(r, 'init', '-q'); git(r, 'remote', 'add', 'origin', 'https://github.com/example/mt-dup.git'); }
  setIssues('mt-dup-a', [issue(5)]);
  try {
    register([{ name: 'mt-dup-a', root: a, group: 'mt-group', mute: true }, { name: 'mt-dup-b', root: b, group: 'mt-group' }]);
    await settle(() => JSON.stringify(watchJson('mt-dup-a')?.triage) === '[5]', 'the baseline [5]');
    // the reader mt-dup-a is muted, mt-dup-b on the same repo is not: the notification comes, with the label of mt-dup-b
    setIssues('mt-dup-a', [issue(5), issue(6, '2026-11-28T10:00:00Z')]);
    await settle(async () => ofType(await events('mt-dup-a'), 'triage-ticket').length === 1, 'the event of #6');
    await settle(() => triNotes('mt-dup-b', 6).length === 1, 'the notification of #6');
    assert.deepEqual(triNotes('mt-dup-a', 6), [], 'no notification names the muted reader');
    // every entry on the repo muted: the event comes, the notification does not
    writeFileSync(regFile(), JSON.stringify({ projects: registry().map((e) => (e.name === 'mt-dup-b' ? { ...e, mute: true } : e)) }));
    await ticks(1);
    setIssues('mt-dup-a', [issue(5), issue(6, '2026-11-28T10:00:00Z'), issue(7, '2026-11-28T11:00:00Z')]);
    await settle(async () => ofType(await events('mt-dup-a'), 'triage-ticket').length === 2, 'the event of #7');
    await ticks(2);
    await quiet();
    assert.deepEqual([...triNotes('mt-dup-a', 7), ...triNotes('mt-dup-b', 7)], []);
    assert.equal(triNotes('mt-dup-b', 6).length, 1);
  } finally { unregister(['mt-dup-a', 'mt-dup-b']); }
});
