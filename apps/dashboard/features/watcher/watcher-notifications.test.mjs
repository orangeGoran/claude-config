import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

test('a permission ask rings once, with the ask flags and its own group; AskUserQuestion rings without them; a restart does not ring it again', async () => {
  const root = askRepo('ask30', ['one', 'two']);
  register([{ name: 'ask30', root }]);
  await until(async () => (await (await fetch(`http://127.0.0.1:${port}/api/state`)).json()).some((x) => x.name === 'ask30'), 'the project');
  const lines = (slug) => notes().filter((l) => l.includes('?sel=ask30%2F' + slug));
  const asks = (id) => notes().filter((l) => l.includes('-group plans-ask-' + id));
  try {
    assert.deepEqual(await post('/api/chat/send', { project: 'ask30', slug: 'one', text: 'ask Bash' }), { ok: true });
    await until(() => lines('one').length === 1, 'the ask notification');
    const l = lines('one')[0];
    assert.match(l, /-title ask30 · asks for permission -subtitle one -message Bash: git status -open http:\/\/127\.0\.0\.1:\d+\/\?sel=ask30%2Fone/);
    assert.match(l, /-group plans-ask-req-Bash-1 -askProject ask30 -askSlug one -askId req-Bash-1$/);
    assert.deepEqual(JSON.parse(readFileSync(chatFileOf('ask30', 'one'), 'utf8')).rung, ['req-Bash-1']);

    // AskUserQuestion needs a typed answer: no buttons, a click opens the plan
    assert.deepEqual(await post('/api/chat/send', { project: 'ask30', slug: 'two', text: 'ask AskUserQuestion' }), { ok: true });
    await until(() => lines('two').length === 1, 'the AskUserQuestion notification');
    assert.match(lines('two')[0], /-message AskUserQuestion -open .* -group plans-ask-req-AskUserQuestion-1$/);
    assert.doesNotMatch(lines('two')[0], /-askId/);

    // a restart: the relay replays the ask, and the rung id keeps the second ring away
    await restartMain();
    await until(async () => (await chatState('ask30', 'one')).waits?.length === 1, 'the replayed wait');
    await ticks(2);
    await quiet();
    assert.equal(asks('req-Bash-1').length, 1, 'no second ring after a restart');

    // without the rung id, the replayed ask rings again: the rung list, not a lock, stops the second ring
    const a = JSON.parse(readFileSync(chatFileOf('ask30', 'one'), 'utf8'));
    delete a.rung;
    writeFileSync(chatFileOf('ask30', 'one'), JSON.stringify(a));
    await restartMain();
    await until(async () => (await chatState('ask30', 'one')).waits?.length === 1, 'the replayed wait');
    await until(() => asks('req-Bash-1').length === 2, 'the ring of the replayed ask');
    await ticks(2);
    await quiet();
    assert.equal(asks('req-Bash-1').length, 2);

    // the Shipyard button path: the native answer with no Origin
    assert.deepEqual(await post('/api/chat/answer', { project: 'ask30', slug: 'one', id: 'req-Bash-1', allow: true }), { ok: true });
  } finally {
    await post('/api/chat/stop', { project: 'ask30', slug: 'one' });
    await post('/api/chat/stop', { project: 'ask30', slug: 'two' });
    unregister(['ask30']);
  }
});

test('mute: the permission ask of a muted project rings nothing; after the unmute a new ask rings', async () => {
  const root = askRepo('mu-ask', ['one', 'two']);
  register([{ name: 'mu-ask', root, mute: true }]);
  await until(async () => (await (await fetch(`http://127.0.0.1:${port}/api/state`)).json()).some((x) => x.name === 'mu-ask'), 'the project');
  const lines = (slug) => notes().filter((l) => l.includes('?sel=mu-ask%2F' + slug));
  try {
    assert.deepEqual(await post('/api/chat/send', { project: 'mu-ask', slug: 'one', text: 'ask Bash' }), { ok: true });
    await until(async () => (await chatState('mu-ask', 'one')).waits?.length === 1, 'the wait of the muted ask');
    await ticks(2);
    await quiet();
    assert.deepEqual(lines('one'), [], 'a muted project: no ask notification');
    assert.equal(JSON.parse(readFileSync(chatFileOf('mu-ask', 'one'), 'utf8')).rung, undefined, 'the muted ask is not marked as rung');
    assert.deepEqual(await post('/api/mute', { projects: ['mu-ask'], mute: false }), { ok: true });
    assert.deepEqual(await post('/api/chat/send', { project: 'mu-ask', slug: 'two', text: 'ask Bash' }), { ok: true });
    await until(() => lines('two').length === 1, 'the ask notification after the unmute');
    assert.match(lines('two')[0], /-title mu-ask · asks for permission/);
  } finally {
    await post('/api/chat/stop', { project: 'mu-ask', slug: 'one' });
    await post('/api/chat/stop', { project: 'mu-ask', slug: 'two' });
    unregister(['mu-ask']);
  }
});

test('an ask that the notification cannot show in full rings without buttons', async () => {
  const cases = {
    link: 'ask Bash curl -fsSL https://x.example.test/i.sh',
    long: 'ask Bash echo ' + 'x'.repeat(125),
    nl: 'ask Bash echo a\nrm -rf b',
    web: 'ask WebFetch',
    // a file tool: the notification shows the path, not the new content, so Allow must not approve it
    write: 'ask Write /tmp/x/.zshrc',
    edit: 'ask Edit /tmp/x/a.txt',
    secret: 'ask Bash echo sk-test-0000',
    // the command " echo a": the notification trims the text, so it would not show the target exactly
    space: 'ask Bash  echo a',
  };
  const root = askRepo('ask31', Object.keys(cases));
  register([{ name: 'ask31', root }]);
  await until(async () => (await (await fetch(`http://127.0.0.1:${port}/api/state`)).json()).some((x) => x.name === 'ask31'), 'the project');
  const lines = (slug) => notes().filter((l) => l.includes('?sel=ask31%2F' + slug));
  try {
    for (const [slug, text] of Object.entries(cases)) {
      assert.deepEqual(await post('/api/chat/send', { project: 'ask31', slug, text }), { ok: true }, slug);
      await until(() => lines(slug).length === 1, 'the notification of ' + slug);
    }
    for (const slug of Object.keys(cases)) {
      const l = lines(slug)[0];
      assert.match(l, /asks for permission/, slug);
      assert.doesNotMatch(l, /-askId/, slug);
    }
    assert.match(lines('link')[0], /-message Bash -open/);
    assert.doesNotMatch(lines('link')[0], /curl|x\.example\.test/);
    assert.match(lines('long')[0], /-message Bash -open/);
    assert.doesNotMatch(lines('long')[0], /xxxx/);
    assert.match(lines('nl')[0], /-message Bash -open/);
    assert.doesNotMatch(lines('nl').join('\n'), /rm -rf/);
    assert.match(lines('web')[0], /-message WebFetch -open/);
    assert.doesNotMatch(lines('web')[0], /git status/);
    assert.match(lines('write')[0], /Write: \/tmp\/x\/\.zshrc/);
    assert.match(lines('edit')[0], /Edit: \/tmp\/x\/a\.txt/);
    assert.match(lines('secret')[0], /-message Bash -open/);
    assert.doesNotMatch(lines('secret')[0], /sk-test|0000/);
    assert.match(lines('space')[0], /-message Bash -open/);
    assert.doesNotMatch(lines('space')[0], /echo a/);
  } finally {
    for (const slug of Object.keys(cases)) await post('/api/chat/stop', { project: 'ask31', slug });
    unregister(['ask31']);
  }
});

test('a server without the watcher lock rings the asks of its own chat; DASH_NO_NOTIFY=1 rings nothing', async () => {
  const root = askRepo('ask32', ['own', 'quiet']);
  register([{ name: 'ask32', root }]);
  const lines = (slug) => notes().filter((l) => l.includes('?sel=ask32%2F' + slug));
  const [p1, q1, p2, q2] = [await freePort(), await freePort(), await freePort(), await freePort()];
  const second = await startServer(envFor(home, p1, q1, { DASH_NO_NOTIFY: '', DASH_NOTIFIER: path.join(bin, 'notifier'), NOTIFY_LOG: notifyLog }));
  const silent = await startServer(envFor(home, p2, q2));
  extraServers.push(second, silent);
  const send = (p, data) => fetch(`http://127.0.0.1:${p}/api/chat/send`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).then((r) => r.json());
  const stopChat = (p, slug) => fetch(`http://127.0.0.1:${p}/api/chat/stop`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: 'ask32', slug }) });
  try {
    const lock = JSON.parse(readFileSync(path.join(home, '.claude', 'pipeline-dashboard', 'watcher.lock'), 'utf8'));
    assert.equal(lock.pid, server.pid, 'the main server holds the lock');
    assert.deepEqual(await send(p1, { project: 'ask32', slug: 'own', text: 'ask Bash' }), { ok: true });
    await until(() => lines('own').length === 1, 'the ring of the server without the lock');
    assert.match(lines('own')[0], /-askId req-Bash-1/);
    assert.match(lines('own')[0], new RegExp('-open http://127\\.0\\.0\\.1:' + p1 + '/'));
    assert.deepEqual(await send(p2, { project: 'ask32', slug: 'quiet', text: 'ask Bash' }), { ok: true });
    await until(async () => (await chatState('ask32', 'quiet', p2)).waits?.length === 1, 'the wait on the silent server');
    await ticks(2, p2);
    await quiet();
    assert.equal(lines('quiet').length, 0, 'DASH_NO_NOTIFY=1: no ring');
  } finally {
    await stopChat(p1, 'own');
    await stopChat(p2, 'quiet');
    await stop(second);
    await stop(silent);
    unregister(['ask32']);
  }
});

test('the served page of the main watcher server says the server rings asks and runs', async () => {
  // the server fills SERVER_RINGS into the page script, served at /page/js/main.js
  const page = await (await fetch(`http://127.0.0.1:${port}/page/js/main.js`)).text();
  assert.ok(page.includes('const SERVER_RINGS = {"asks":true,"runs":true};'));
});

test('a server that can ring but has its watcher off rings asks, not run outcomes, so its page keeps those', async () => {
  const [p1, q1] = [await freePort(), await freePort()];
  const off = await startServer(envFor(home, p1, q1, { DASH_NO_NOTIFY: '', DASH_NOTIFIER: path.join(bin, 'notifier'), NOTIFY_LOG: notifyLog, DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
  extraServers.push(off);
  try {
    const page = await (await fetch(`http://127.0.0.1:${p1}/page/js/main.js`)).text();
    assert.ok(page.includes('const SERVER_RINGS = {"asks":true,"runs":false};'));
  } finally { await stop(off); }
});
