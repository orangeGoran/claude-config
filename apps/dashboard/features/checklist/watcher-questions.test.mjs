import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from '../../test/watcher-helpers.mjs';

test('PO questions: the watcher reads the ticket comments, the first read is a baseline, and a new answer gives one event and one notification', async () => {
  const root = pqRepo('pq-web', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  setComments('pq-web', 31, [q]);
  try {
    register([{ name: 'pq-web', root, group: 'pq-group' }]);
    await baseline('pq-web', ['example/pq-web#31']);
    assert.deepEqual(await poEvents('pq-web'), []);
    assert.ok(ghCalls('pq-web').includes('api repos/example/pq-web/issues/31/comments?per_page=100 --paginate --jq'), ghCalls('pq-web'));
    const Q = await settle(async () => { const x = await ledgerQ('pq-group'); return x?.items?.length === 1 && x; }, 'the ledger item');
    assert.equal(Q.source, 'github-comments');
    assert.deepEqual(Q.errors, []);
    assert.equal(Q.full, false);
    assert.equal(Q.note, '');
    assert.deepEqual(Q.trusted, []);
    const it = Q.items[0];
    assert.deepEqual([it.id, it.plan, it.project, it.kind, it.n, it.text, it.state, it.shipped, it.ticket, it.ticketUrl, it.url],
      ['s1-q1', 's1', 'pq-web', 'check-after-push', 1, 'Default sort of the new list.', 'open', 'A', 'example/pq-web#31',
        'https://github.com/example/pq-web/issues/31', q.url]);
    // the PO answers
    const a = poReply(31, '1B, the finance team sorts by amount');
    setComments('pq-web', 31, [q, a]);
    const ev = await settle(async () => { const e = await poEvents('pq-web'); return e.length && e; }, 'the po-answer event');
    assert.deepEqual({ ...ev[0], at: undefined }, { at: undefined, project: 'pq-web', type: 'po-answer', slug: 's1', id: 's1-q1',
      ticket: 'example/pq-web#31', n: 1, choice: 'B', shipped: 'A', by: 'ana-po', url: a.url, kind: 'check-after-push' });
    await settle(() => poNotes('pq-web', 31).length === 1, 'the notification');
    const note = poNotes('pq-web', 31)[0];
    // the click opens the PO's answer on GitHub, not the dashboard
    assert.ok(note.includes(a.url) && !note.includes('&q='), note);
    assert.ok(note.includes('q1: B (not the shipped A) by ana-po'), note);
    assert.ok(note.includes('Default sort of the new list.'), note);
    const led = await ledgerQ('pq-group');
    assert.equal(led.items[0].state, 'answered');
    assert.deepEqual(led.items[0].answer, { choice: 'B', by: 'ana-po', at: a.createdAt, url: a.url });
    // real time: the comments are read again only after QUESTION_TTL
    await sleep(QUESTION_MS);
    await ticks(2);
    await quiet();
    assert.equal((await poEvents('pq-web')).length, 1, 'one event');
    assert.equal(poNotes('pq-web', 31).length, 1, 'one notification');
  } finally { unregister(['pq-web']); }
});

test('PO questions: an answer that was there before the first read makes no event, and a restart makes none either', async () => {
  const root = pqRepo('pq-pre', { s1: ticketPlan(['- **Tickets**: #31']) });
  setComments('pq-pre', 31, [poComment('s1-q1', 's1', 31), poReply(31, '1B')]);
  try {
    register([{ name: 'pq-pre', root, group: 'pq-pre-group' }]);
    await baseline('pq-pre', ['example/pq-pre#31']);
    assert.equal(watchJson('pq-pre').questions.states['example/pq-pre#31']['s1-q1'], 'answered:B');
    const led = await settle(async () => { const x = await ledgerQ('pq-pre-group'); return x?.items?.length === 1 && x; }, 'the ledger item');
    assert.equal(led.items[0].state, 'answered');
    assert.deepEqual(await poEvents('pq-pre'), []);
    await restartMain();
    await settle(() => commentCalls('pq-pre', 31) >= 2, 'a read after the restart');
    // real time: the comments are read again only after QUESTION_TTL
    await sleep(QUESTION_MS);
    await ticks(2);
    await quiet();
    assert.deepEqual(await poEvents('pq-pre'), [], 'no event after the restart');
    assert.equal(poNotes('pq-pre', 31).length, 0);
  } finally { unregister(['pq-pre']); }
});

test('PO questions: an untrusted reply and a quoted reply do not count', async () => {
  const root = pqRepo('pq-untr', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  setComments('pq-untr', 31, [q]);
  try {
    register([{ name: 'pq-untr', root, group: 'pq-untr-group' }]);
    await baseline('pq-untr', ['example/pq-untr#31']);
    const n0 = commentCalls('pq-untr', 31);
    setComments('pq-untr', 31, [q, poReply(31, '1B', 'eve-guest', 'NONE'), poReply(31, '> Reply with 1A or 1B', 'bea-dev'),
      poReply(31, 'I moved this to step 1b of the plan', 'bea-dev')]);
    await settle(() => commentCalls('pq-untr', 31) > n0, 'a read of the replies');
    await ticks(2);
    assert.equal((await ledgerQ('pq-untr-group')).items[0].state, 'open');
    assert.deepEqual(await poEvents('pq-untr'), []);
  } finally { unregister(['pq-untr']); }
});

test('PO questions: a failed read keeps the baseline and shows the error', async () => {
  const root = pqRepo('pq-fail', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  setComments('pq-fail', 31, [q]);
  const failFile = path.join(ghData('pq-fail'), 'fail-comments-31');
  try {
    register([{ name: 'pq-fail', root, group: 'pq-fail-group' }]);
    await baseline('pq-fail', ['example/pq-fail#31']);
    writeFileSync(failFile, 'HTTP 502: Bad Gateway');
    const bad = await settle(async () => { const x = await ledgerQ('pq-fail-group'); return x?.errors?.length && x; }, 'the read error');
    assert.deepEqual(bad.errors[0], { project: 'pq-fail', ticket: 'example/pq-fail#31', error: 'HTTP 502: Bad Gateway' });
    assert.equal(bad.items.length, 1, 'the item of the last good read stays');
    assert.equal(bad.items[0].state, 'open');
    setComments('pq-fail', 31, [q, poReply(31, '1B')]);
    // real time: the comments are read again only after QUESTION_TTL
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.deepEqual(await poEvents('pq-fail'), [], 'no event while the read fails');
    unlinkSync(failFile);
    await settle(async () => (await poEvents('pq-fail')).length === 1, 'the event after the read works again');
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.equal((await poEvents('pq-fail')).length, 1);
    assert.deepEqual((await ledgerQ('pq-fail-group')).errors, []);
  } finally { unregister(['pq-fail']); }
});

test('PO questions: a bad comment list fails the whole read', async () => {
  const root = pqRepo('pq-raw', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  setComments('pq-raw', 31, [q]);
  const rawFile = path.join(ghData('pq-raw'), 'raw-comments-31');
  try {
    register([{ name: 'pq-raw', root, group: 'pq-raw-group' }]);
    await baseline('pq-raw', ['example/pq-raw#31']);
    const states = JSON.stringify(watchJson('pq-raw').questions.states);
    const a = poReply(31, '1B');
    setComments('pq-raw', 31, [q, a]);
    writeFileSync(rawFile, JSON.stringify(q) + '\n' + JSON.stringify(a) + '\nnot json\n');
    const bad = await settle(async () => { const x = await ledgerQ('pq-raw-group'); return x?.errors?.length && x; }, 'the bad list error');
    assert.equal(bad.errors[0].error, 'gh gave a bad comment list');
    assert.equal(bad.items[0].state, 'open', 'a part read sets no answer');
    await ticks(2);
    assert.equal(JSON.stringify(watchJson('pq-raw').questions.states), states);
    assert.deepEqual(await poEvents('pq-raw'), []);
    unlinkSync(rawFile);
    await settle(async () => (await poEvents('pq-raw')).length === 1, 'the event after a good read');
    // real time: the comments are read again only after QUESTION_TTL
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.equal((await poEvents('pq-raw')).length, 1);
  } finally { unregister(['pq-raw']); }
});

test('PO questions: the question belongs to the project of its plan, and a project with no group reads nothing', async () => {
  const web = pqRepo('pq-own-web', { s1: ticketPlan(['- **Tickets**: #31']) });
  const api = pqRepo('pq-own-api', { s9: ticketPlan(['- **Tickets**: example/pq-own-web#31']) });
  const solo = pqRepo('pq-solo', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  for (const n of ['pq-own-web', 'pq-own-api', 'pq-solo']) setComments(n, 31, [q]);
  try {
    register([{ name: 'pq-own-web', root: web, group: 'pq-own-group' }, { name: 'pq-own-api', root: api, group: 'pq-own-group' },
      { name: 'pq-solo', root: solo }]);
    await baseline('pq-own-web', ['example/pq-own-web#31']);
    await baseline('pq-own-api', ['example/pq-own-web#31']);
    const a = poReply(31, '1A');
    for (const n of ['pq-own-web', 'pq-own-api']) setComments(n, 31, [q, a]);
    await settle(async () => (await poEvents('pq-own-web')).length === 1, 'the event in pq-own-web');
    // real time: the comments are read again only after QUESTION_TTL
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.deepEqual(await poEvents('pq-own-api'), [], 'no event in the other repo');
    assert.equal((await poEvents('pq-own-web')).length, 1);
    const led = await ledgerQ('pq-own-group');
    assert.equal(led.items.length, 1, 'the item is listed once');
    assert.equal(led.items[0].project, 'pq-own-web');
    // the call of the other repo's ticket names that repo
    const calls = ghCalls('pq-own-web') + ghCalls('pq-own-api');
    assert.ok(calls.includes('repos/example/pq-own-web/issues/31/comments?'), calls);
    await seen('pq-solo');
    assert.ok(!ghCalls('pq-solo').includes('/issues/31/comments'), 'no group: no comment read');
    assert.equal(watchJson('pq-solo').questions, null);
  } finally { unregister(['pq-own-web', 'pq-own-api', 'pq-solo']); }
});

test('PO questions: archived plans count while their PR is open or merged in the last 14 days', async () => {
  const day = 24 * 3600 * 1000;
  const root = pqRepo('pq-arch', {}, { a1: ticketPlan(['- **Tickets**: #32']), a2: ticketPlan(['- **Tickets**: #33']) });
  setPrs('pq-arch', [prRow(5, 'MERGED', { headRefName: 'auto/a1', mergedAt: ago(3 * day) }),
    prRow(6, 'MERGED', { headRefName: 'auto/a2', mergedAt: ago(20 * day) })]);
  // the question text has a link: the notification shows the text without it
  const q0 = poComment('a1-q1', 'a1', 32);
  const q = { ...q0, body: q0.body.replace('Default sort of the new list.', 'Default sort, see https://example.test/spec?token=x of the list.') };
  setComments('pq-arch', 32, [q]);
  setComments('pq-arch', 33, [poComment('a2-q1', 'a2', 33)]);
  try {
    register([{ name: 'pq-arch', root, group: 'pq-arch-group' }]);
    await settle(() => (watchJson('pq-arch')?.questions?.tickets || []).includes('example/pq-arch#32'), 'the baseline of #32');
    setComments('pq-arch', 32, [q, poReply(32, '1B')]);
    await settle(async () => (await poEvents('pq-arch')).length === 1, 'the event of the archived plan');
    assert.equal((await poEvents('pq-arch'))[0].slug, 'a1');
    await settle(() => poNotes('pq-arch', 32).length === 1, 'the notification of #32');
    const note = poNotes('pq-arch', 32)[0];
    assert.ok(note.includes('-subtitle Default sort, see of the list. -message'), note);
    assert.ok(!note.includes('example.test/spec') && !note.includes('token=x'), 'no link in the notification: ' + note);
    assert.equal(commentCalls('pq-arch', 33), 0, 'a PR merged 20 days ago: not read');
    assert.ok(!watchJson('pq-arch').questions.tickets.includes('example/pq-arch#33'));
  } finally { unregister(['pq-arch']); }
});

test('PO questions: a ledger request starts no read, and one tick reads at most 20 tickets', async () => {
  const root = pqRepo('pq-bud', { s1: ticketPlan(['- **Tickets**: #31']) });
  setComments('pq-bud', 31, [poComment('s1-q1', 's1', 31)]);
  try {
    register([{ name: 'pq-bud', root, group: 'pq-bud-group' }]);
    await baseline('pq-bud', ['example/pq-bud#31']);
    // right after a read the cache is fresh for 5 ticks: the ledger requests must not add a read
    const c0 = commentCalls('pq-bud', 31);
    await settle(() => commentCalls('pq-bud', 31) > c0, 'a new read');
    const c1 = commentCalls('pq-bud', 31);
    for (let i = 0; i < 5; i++) assert.equal((await getLedger('pq-bud-group')).status, 200);
    assert.equal(commentCalls('pq-bud', 31), c1, 'no read from GET /api/ledger');
    // a dashboard with the watcher off reads nothing and says so in the empty box
    const p = await freePort(), q = await freePort();
    const off = await startServer(envFor(home, p, q, { DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
    extraServers.push(off);
    try {
      const r = await (await fetch(`http://127.0.0.1:${p}/api/ledger?group=pq-bud-group`)).json();
      assert.deepEqual(r.questions.items, []);
      assert.equal(r.questions.note, 'The watcher reads the PO questions; it does not run in this dashboard.');
    } finally { await stop(off); }
  } finally { unregister(['pq-bud']); }
  const many = {}, many2 = {};
  for (let i = 101; i <= 125; i++) many['m' + i] = ticketPlan(['- **Tickets**: #' + i]);
  for (let i = 201; i <= 205; i++) many2['n' + i] = ticketPlan(['- **Tickets**: #' + i]);
  const r1 = pqRepo('pq-many', many), r2 = pqRepo('pq-many2', many2);
  const total = () => ghCalls('pq-many').split('\n').filter((l) => l.includes('/comments?')).length
    + ghCalls('pq-many2').split('\n').filter((l) => l.includes('/comments?')).length;
  try {
    register([{ name: 'pq-many', root: r1, group: 'pq-many-group' }, { name: 'pq-many2', root: r2, group: 'pq-many-group' }]);
    await settle(() => watchJson('pq-many')?.questions, 'the first read of pq-many');
    assert.ok(total() <= 20, 'one tick reads at most 20 tickets: ' + total());
    await settle(() => watchJson('pq-many2')?.questions?.tickets?.length === 5, 'the reads of pq-many2');
    // pq-many used the 20 reads of the first tick: pq-many2 read its tickets only in a later tick, so its PR list
    // (read once at the start of each tick) was read at least twice before its first comment read
    const lines2 = ghCalls('pq-many2').split('\n');
    const firstComment = lines2.findIndex((l) => l.includes('/comments?'));
    const prReads = lines2.slice(0, firstComment).filter((l) => l.includes('pulls?state=all&sort=created')).length;
    assert.ok(prReads >= 2, 'pq-many2 waits for a later tick: ' + prReads + ' PR list reads before its first comment read');
    const t1 = watchJson('pq-many').questions.tickets;
    assert.equal(t1.length, 20, 'at most 20 tickets per project');
    for (let i = 106; i <= 125; i++) assert.ok(commentCalls('pq-many', i) >= 1, 'read #' + i);
    for (let i = 101; i <= 105; i++) assert.equal(commentCalls('pq-many', i), 0, 'the oldest plans are not read: #' + i);
    for (let i = 201; i <= 205; i++) assert.ok(commentCalls('pq-many2', i) >= 1, 'read #' + i);
    assert.equal((await ledgerQ('pq-many-group')).full, true);
  } finally { unregister(['pq-many', 'pq-many2']); }
});

test('PO questions: a trusted login set in the checklist makes an outside PO\'s answer count', async () => {
  const root = pqRepo('pq-tr', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  setComments('pq-tr', 31, [q]);
  const failFile = path.join(ghData('pq-tr'), 'fail-comments-31');
  try {
    register([{ name: 'pq-tr', root, group: 'pq-tr-group' }]);
    await baseline('pq-tr', ['example/pq-tr#31']);
    setComments('pq-tr', 31, [q, poReply(31, '1B', 'ana-po', 'CONTRIBUTOR')]);
    const n0 = commentCalls('pq-tr', 31);
    await settle(() => commentCalls('pq-tr', 31) > n0, 'the read of the reply');
    await ticks(1);
    assert.equal((await ledgerQ('pq-tr-group')).items[0].state, 'open', 'a CONTRIBUTOR does not count');
    assert.deepEqual(await poEvents('pq-tr'), []);
    // the owner trusts the login: the cached rows count at once, and the watcher gives one event
    assert.deepEqual(await trustPost({ group: 'pq-tr-group', trustedLogins: ['@Ana-PO'] }), { status: 200, body: { ok: true, trustedLogins: ['ana-po'] } });
    assert.deepEqual(JSON.parse(readFileSync(questionsJson('pq-tr-group'), 'utf8')), { trustedLogins: ['ana-po'] });
    const led = await ledgerQ('pq-tr-group');
    assert.deepEqual(led.trusted, ['ana-po']);
    assert.equal(led.items[0].state, 'answered');
    assert.equal(led.items[0].answer.by, 'ana-po');
    const ev = await settle(async () => { const e = await poEvents('pq-tr'); return e.length && e; }, 'the event of the trusted answer');
    assert.equal(ev[0].by, 'ana-po');
    // real time: the comments are read again only after QUESTION_TTL
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.equal((await poEvents('pq-tr')).length, 1);
    // removed again: open, no event
    assert.equal((await trustPost({ group: 'pq-tr-group', trustedLogins: [] })).status, 200);
    assert.equal((await ledgerQ('pq-tr-group')).items[0].state, 'open');
    await settle(() => watchJson('pq-tr').questions.states['example/pq-tr#31']['s1-q1'] === 'open', 'the state open');
    assert.equal((await poEvents('pq-tr')).length, 1);
    // added during a failed read: the change applies to the last good rows
    writeFileSync(failFile, 'HTTP 502: Bad Gateway');
    await settle(async () => (await ledgerQ('pq-tr-group'))?.errors?.some((e) => e.ticket === 'example/pq-tr#31'), 'the read error');
    assert.equal((await trustPost({ group: 'pq-tr-group', trustedLogins: ['ana-po'] })).status, 200);
    await settle(async () => (await poEvents('pq-tr')).length === 2, 'the second event');
    assert.equal(watchJson('pq-tr').questions.states['example/pq-tr#31']['s1-q1'], 'answered:B');
    const n1 = commentCalls('pq-tr', 31);
    unlinkSync(failFile);
    await settle(() => commentCalls('pq-tr', 31) > n1, 'a good read again');
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.equal((await poEvents('pq-tr')).length, 2, 'no third event');
    // bad values leave the file as it is
    const before = readFileSync(questionsJson('pq-tr-group'), 'utf8');
    assert.deepEqual(await trustPost({ group: 'pq-tr-group', trustedLogins: ['ana_po'] }), { status: 400, body: { error: 'bad login: ana_po' } });
    assert.deepEqual(await trustPost({ group: 'pq-tr-group', trustedLogins: 'ana-po' }), { status: 400, body: { error: 'bad trustedLogins' } });
    assert.deepEqual(await trustPost({ group: 'nobody', trustedLogins: [] }), { status: 400, body: { error: 'bad group' } });
    assert.equal((await trustPost({ group: 'pq-tr-group', trustedLogins: [] }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal(readFileSync(questionsJson('pq-tr-group'), 'utf8'), before);
  } finally { unregister(['pq-tr']); }
});
