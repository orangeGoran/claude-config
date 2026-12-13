import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

// ---- PO questions as sub-issues of the ticket (plan 4b); helpers here, as watcher-helpers.mjs is near 800 lines ----
/** Writes the sub-issue rows of issue n (the SUB_JQ shape) for the fake gh of repo `name`. */
const setSubs = (name, n, rows) => writeFileSync(path.join(ghData(name), 'subs-' + n + '.json'), JSON.stringify(rows));
/** The sub-issue `number` of the finish step for question `id` of plan `slug`, opened by a member, open, with no comment. */
const poSub = (name, number, id, slug, extra = {}) => {
  const c = poComment(id, slug, number);
  return { number, repo: 'example/' + name, body: c.body, user: 'pq-bot', association: 'MEMBER', createdAt: c.createdAt,
    updatedAt: c.createdAt, state: 'open', comments: 0, url: 'https://github.com/example/' + name + '/issues/' + number, ...extra };
};
const subCalls = (name, n) => ghCalls(name).split('\n').filter((l) => l.includes('/issues/' + n + '/sub_issues?')).length;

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
    assert.equal(Q.source, 'github');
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
      ticket: 'example/pq-web#31', n: 1, choice: 'B', shipped: 'A', by: 'ana-po', url: a.url, kind: 'check-after-push',
      text: 'Default sort of the new list.', question: q.url });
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
  // the question text has a link and a made-up key outside the link: the event and the notification show neither
  const q0 = poComment('a1-q1', 'a1', 32);
  const q = { ...q0, body: q0.body.replace('Default sort of the new list.', 'Default sort, see https://example.test/spec?token=x of the list sk-test-0000.') };
  setComments('pq-arch', 32, [q]);
  setComments('pq-arch', 33, [poComment('a2-q1', 'a2', 33)]);
  try {
    register([{ name: 'pq-arch', root, group: 'pq-arch-group' }]);
    await settle(() => (watchJson('pq-arch')?.questions?.tickets || []).includes('example/pq-arch#32'), 'the baseline of #32');
    setComments('pq-arch', 32, [q, poReply(32, '1B')]);
    await settle(async () => (await poEvents('pq-arch')).length === 1, 'the event of the archived plan');
    assert.equal((await poEvents('pq-arch'))[0].slug, 'a1');
    // the event text is cleaned too: no link and no key reach the conductor queue (redact())
    assert.equal((await poEvents('pq-arch'))[0].text, 'Default sort, see of the list [redacted].');
    await settle(() => poNotes('pq-arch', 32).length === 1, 'the notification of #32');
    const note = poNotes('pq-arch', 32)[0];
    assert.ok(note.includes('-subtitle Default sort, see of the list [redacted]. -message'), note);
    assert.ok(!note.includes('example.test/spec') && !note.includes('token=x'), 'no link in the notification: ' + note);
    assert.ok(!note.includes('sk-test-0000'), 'no key in the notification: ' + note);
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
    // a ticket read is one read of the budget: its sub-issue list call comes with its comment call
    const subTotal = ghCalls('pq-many').split('\n').filter((l) => l.includes('/sub_issues?')).length
      + ghCalls('pq-many2').split('\n').filter((l) => l.includes('/sub_issues?')).length;
    assert.equal(subTotal, total(), 'one sub-issue list call per ticket read (these tickets have no sub-issue)');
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

const ledgerItem = async (group, id) => ((await ledgerQ(group))?.items || []).find((q) => q.id === id);
const errorsOf = async (group) => (await ledgerQ(group))?.errors || [];

test('PO sub-issues: the first read is a baseline, an answer gives one event, an edit gives one more, a delete gives unclear', async () => {
  const root = pqRepo('pq-sub', { s1: ticketPlan(['- **Tickets**: #31']) });
  const s = poSub('pq-sub', 40, 's1-q1', 's1');
  // a sub-issue of a non-member with a marker and a comment: no question, and no comment call
  const outside = poSub('pq-sub', 41, 's1-q2', 's1', { user: 'bob-out', association: 'CONTRIBUTOR', comments: 1 });
  setComments('pq-sub', 41, [poReply(41, '2B')]);
  setSubs('pq-sub', 31, [s, outside]);
  try {
    register([{ name: 'pq-sub', root, group: 'pq-sub-group' }]);
    await baseline('pq-sub', ['example/pq-sub#31']);
    assert.deepEqual(await poEvents('pq-sub'), []);
    assert.ok(ghCalls('pq-sub').includes('api repos/example/pq-sub/issues/31/sub_issues?per_page=100 --paginate --jq'), ghCalls('pq-sub'));
    assert.equal(commentCalls('pq-sub', 40), 0, 'a sub-issue with no comment needs no comment call');
    assert.equal(commentCalls('pq-sub', 41), 0, 'a sub-issue of a non-member needs no comment call');
    const Q = await settle(async () => { const x = await ledgerQ('pq-sub-group'); return x?.items?.length === 1 && x; }, 'the ledger item');
    assert.equal(Q.source, 'github');
    const it = Q.items[0];
    assert.deepEqual([it.id, it.via, it.issue, it.url, it.state, it.closed, it.ticket],
      ['s1-q1', 'sub-issue', 'example/pq-sub#40', s.url, 'open', false, 'example/pq-sub#31']);
    // the PO answers on the sub-issue and closes it: the comments first, the changed list last
    const a = poReply(40, '1B, the finance team sorts by amount');
    setComments('pq-sub', 40, [a]);
    setSubs('pq-sub', 31, [{ ...s, comments: 1, updatedAt: cAt(), state: 'closed' }]);
    const ev = await settle(async () => { const e = await poEvents('pq-sub'); return e.length && e; }, 'the po-answer event');
    assert.deepEqual({ ...ev[0], at: undefined }, { at: undefined, project: 'pq-sub', type: 'po-answer', slug: 's1', id: 's1-q1',
      ticket: 'example/pq-sub#31', n: 1, choice: 'B', shipped: 'A', by: 'ana-po', url: a.url, kind: 'check-after-push',
      text: 'Default sort of the new list.', question: s.url });
    await settle(() => poNotes('pq-sub', 31).length === 1, 'the notification');
    assert.ok(poNotes('pq-sub', 31)[0].includes(a.url));
    const led = await ledgerItem('pq-sub-group', 's1-q1');
    assert.deepEqual([led.state, led.closed, led.answer.choice], ['answered', true, 'B']);
    // real time: the ticket is read again after QUESTION_TTL; the comments of #40 are read again, the state is the same
    const c0 = commentCalls('pq-sub', 40);
    await sleep(QUESTION_MS);
    await ticks(2);
    await quiet();
    assert.ok(commentCalls('pq-sub', 40) > c0, 'the comments of #40 are read fresh');
    assert.equal((await poEvents('pq-sub')).length, 1, 'one event');
    assert.equal(poNotes('pq-sub', 31).length, 1, 'one notification');
    // an edit of the reply (same updatedAt) gives one more event
    setComments('pq-sub', 40, [{ ...a, body: '1A' }]);
    const ev2 = await settle(async () => { const e = await poEvents('pq-sub'); return e.length === 2 && e; }, 'the event of the edit');
    assert.equal(ev2[1].choice, 'A');
    // the reply is deleted: closed with no answer, no event
    setComments('pq-sub', 40, []);
    setSubs('pq-sub', 31, [{ ...s, comments: 0, state: 'closed' }]);
    const gone = await settle(async () => { const q = await ledgerItem('pq-sub-group', 's1-q1'); return q?.state === 'unclear' && q; }, 'unclear');
    assert.equal(gone.note, 'closed with no answer; reply 1A or 1B on the sub-issue');
    await ticks(2);
    assert.equal((await poEvents('pq-sub')).length, 2);
  } finally { unregister(['pq-sub']); }
});

test('PO sub-issues: a sub-issue closed with no answer is unclear, with no event', async () => {
  const root = pqRepo('pq-sclosed', { s1: ticketPlan(['- **Tickets**: #31']) });
  setSubs('pq-sclosed', 31, [poSub('pq-sclosed', 40, 's1-q1', 's1', { state: 'closed' })]);
  try {
    register([{ name: 'pq-sclosed', root, group: 'pq-sclosed-group' }]);
    await baseline('pq-sclosed', ['example/pq-sclosed#31']);
    const q = await settle(() => ledgerItem('pq-sclosed-group', 's1-q1'), 'the ledger item');
    assert.deepEqual([q.state, q.closed, q.note], ['unclear', true, 'closed with no answer; reply 1A or 1B on the sub-issue']);
    assert.equal(watchJson('pq-sclosed').questions.states['example/pq-sclosed#31']['s1-q1'], 'unclear');
    assert.deepEqual(await poEvents('pq-sclosed'), []);
  } finally { unregister(['pq-sclosed']); }
});

test('PO sub-issues: a failed sub-issue list keeps the old state and shows the error', async () => {
  const root = pqRepo('pq-sfail', { s1: ticketPlan(['- **Tickets**: #31']) });
  const s = poSub('pq-sfail', 40, 's1-q1', 's1');
  setSubs('pq-sfail', 31, [s]);
  const failFile = path.join(ghData('pq-sfail'), 'fail-subs-31');
  try {
    register([{ name: 'pq-sfail', root, group: 'pq-sfail-group' }]);
    await baseline('pq-sfail', ['example/pq-sfail#31']);
    writeFileSync(failFile, 'HTTP 502: Bad Gateway');
    setComments('pq-sfail', 40, [poReply(40, '1B')]);
    setSubs('pq-sfail', 31, [{ ...s, comments: 1, updatedAt: cAt() }]);
    const errs = await settle(async () => { const e = await errorsOf('pq-sfail-group'); return e.length && e; }, 'the read error');
    assert.deepEqual(errs[0], { project: 'pq-sfail', ticket: 'example/pq-sfail#31', error: 'HTTP 502: Bad Gateway' });
    assert.equal((await ledgerItem('pq-sfail-group', 's1-q1')).state, 'open', 'the item of the last good read stays');
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.deepEqual(await poEvents('pq-sfail'), [], 'no event while the read fails');
    unlinkSync(failFile);
    await settle(async () => (await poEvents('pq-sfail')).length === 1, 'the event after the read works again');
    assert.deepEqual(await errorsOf('pq-sfail-group'), []);
  } finally { unregister(['pq-sfail']); }
});

test('PO sub-issues: a comment question and a sub-issue question with the same number on one ticket', async () => {
  const root = pqRepo('pq-both', { s1: ticketPlan(['- **Tickets**: #31']), s2: ticketPlan(['- **Tickets**: #31']) });
  setComments('pq-both', 31, [poComment('s1-q1', 's1', 31)]);
  const s = poSub('pq-both', 40, 's2-q1', 's2');
  setSubs('pq-both', 31, [s]);
  try {
    register([{ name: 'pq-both', root, group: 'pq-both-group' }]);
    await baseline('pq-both', ['example/pq-both#31']);
    await settle(async () => (await ledgerQ('pq-both-group'))?.items?.length === 2, 'two items');
    setComments('pq-both', 40, [poReply(40, '1B')]);
    setSubs('pq-both', 31, [{ ...s, comments: 1, updatedAt: cAt() }]);
    const ev = await settle(async () => { const e = await poEvents('pq-both'); return e.length && e; }, 'the event');
    assert.deepEqual(ev.map((e) => [e.id, e.choice]), [['s2-q1', 'B']]);
    const c = await ledgerItem('pq-both-group', 's1-q1');
    assert.deepEqual([c.state, c.via, c.note], ['open', 'comment', null], 'the sub-issue reply reads only its own sub-issue');
  } finally { unregister(['pq-both']); }
});

test('PO sub-issues: a failed sub-issue comment call keeps the items of both transports', async () => {
  const root = pqRepo('pq-scfail', { s1: ticketPlan(['- **Tickets**: #31']), s2: ticketPlan(['- **Tickets**: #31']) });
  setComments('pq-scfail', 31, [poComment('s1-q1', 's1', 31)]);
  const s = poSub('pq-scfail', 40, 's2-q2', 's2');
  setSubs('pq-scfail', 31, [s]);
  const failFile = path.join(ghData('pq-scfail'), 'fail-comments-40');
  try {
    register([{ name: 'pq-scfail', root, group: 'pq-scfail-group' }]);
    await baseline('pq-scfail', ['example/pq-scfail#31']);
    writeFileSync(failFile, 'HTTP 502: Bad Gateway');
    setComments('pq-scfail', 40, [poReply(40, '2B')]);
    setSubs('pq-scfail', 31, [{ ...s, comments: 1, updatedAt: cAt() }]);
    const errs = await settle(async () => { const e = await errorsOf('pq-scfail-group'); return e.length && e; }, 'the read error');
    assert.equal(errs[0].ticket, 'example/pq-scfail#31');
    const items = (await ledgerQ('pq-scfail-group')).items;
    assert.deepEqual(items.map((q) => [q.id, q.via, q.state]).sort(), [['s1-q1', 'comment', 'open'], ['s2-q2', 'sub-issue', 'open']]);
    await sleep(QUESTION_MS);
    await ticks(2);
    assert.deepEqual(await poEvents('pq-scfail'), []);
    unlinkSync(failFile);
    const ev = await settle(async () => { const e = await poEvents('pq-scfail'); return e.length && e; }, 'the event after a good read');
    assert.deepEqual(ev.map((e) => [e.id, e.choice]), [['s2-q2', 'B']]);
  } finally { unregister(['pq-scfail']); }
});

test('PO sub-issues: a bad sub-issue list line fails the whole read', async () => {
  const root = pqRepo('pq-sbad', { s1: ticketPlan(['- **Tickets**: #31']) });
  const s = poSub('pq-sbad', 40, 's1-q1', 's1', { comments: 1 });
  setComments('pq-sbad', 40, [poReply(40, '1B')]);
  setSubs('pq-sbad', 31, [s]);
  try {
    register([{ name: 'pq-sbad', root, group: 'pq-sbad-group' }]);
    await baseline('pq-sbad', ['example/pq-sbad#31']);
    await settle(async () => (await ledgerItem('pq-sbad-group', 's1-q1'))?.state === 'answered', 'the answered item');
    const states = JSON.stringify(watchJson('pq-sbad').questions.states);
    const drop = (k) => { const r = { ...s }; delete r[k]; return r; };
    for (const bad of [drop('number'), drop('comments'), { ...s, state: 'merged' }, drop('user'), drop('repo'), { ...s, repo: 'nope' }, drop('url')]) {
      setSubs('pq-sbad', 31, [s]);
      await settle(async () => (await errorsOf('pq-sbad-group')).length === 0, 'a good read before the bad row');
      setSubs('pq-sbad', 31, [bad]);
      const errs = await settle(async () => { const e = await errorsOf('pq-sbad-group'); return e.length && e; }, 'the bad list error');
      assert.equal(errs[0].error, 'gh gave a bad sub-issue list', JSON.stringify(bad));
      assert.equal((await ledgerItem('pq-sbad-group', 's1-q1')).state, 'answered', 'the old item stays');
      await ticks(1);
      assert.equal(JSON.stringify(watchJson('pq-sbad').questions.states), states);
    }
    assert.deepEqual(await poEvents('pq-sbad'), []);
  } finally { unregister(['pq-sbad']); }
});

test('PO sub-issues: the replies of a sub-issue in another repo are read from that repo', async () => {
  const root = pqRepo('pq-x', { s1: ticketPlan(['- **Tickets**: #31']) });
  setComments('pq-x', 40, [poReply(40, '1A')]);
  setSubs('pq-x', 31, [poSub('pq-x', 40, 's1-q1', 's1', { repo: 'example/pq-x2', comments: 1, url: 'https://github.com/example/pq-x2/issues/40' })]);
  try {
    register([{ name: 'pq-x', root, group: 'pq-x-group' }]);
    await baseline('pq-x', ['example/pq-x#31']);
    const calls = ghCalls('pq-x');
    assert.ok(calls.includes('api repos/example/pq-x2/issues/40/comments?per_page=100'), calls);
    assert.ok(!calls.includes('repos/example/pq-x/issues/40/comments'), calls);
    const q = await settle(() => ledgerItem('pq-x-group', 's1-q1'), 'the ledger item');
    assert.deepEqual([q.issue, q.state], ['example/pq-x2#40', 'answered']);
  } finally { unregister(['pq-x']); }
});

test('PO sub-issues: HTTP 404 from the start counts as no sub-issues; after a good read it is an error', async () => {
  const root = pqRepo('pq-n404', { s1: ticketPlan(['- **Tickets**: #31']) });
  const q = poComment('s1-q1', 's1', 31);
  setComments('pq-n404', 31, [q]);
  writeFileSync(path.join(ghData('pq-n404'), 'fail-subs-31'), 'HTTP 404: Not Found');
  const root2 = pqRepo('pq-a404', { s1: ticketPlan(['- **Tickets**: #31']) });
  const s = poSub('pq-a404', 40, 's1-q1', 's1');
  setSubs('pq-a404', 31, [s]);
  try {
    register([{ name: 'pq-n404', root, group: 'pq-n404-group' }, { name: 'pq-a404', root: root2, group: 'pq-a404-group' }]);
    await baseline('pq-n404', ['example/pq-n404#31']);
    assert.deepEqual(await errorsOf('pq-n404-group'), []);
    setComments('pq-n404', 31, [q, poReply(31, '1B')]);
    await settle(async () => (await poEvents('pq-n404')).length === 1, 'the event of the comment question');
    assert.deepEqual(await errorsOf('pq-n404-group'), []);
    assert.equal(watchJson('pq-n404').questions.subIds['example/pq-n404#31'], undefined);
    // a 404 after a good read with a sub-issue: an error, the item stays, no event
    await baseline('pq-a404', ['example/pq-a404#31']);
    writeFileSync(path.join(ghData('pq-a404'), 'fail-subs-31'), 'HTTP 404: Not Found');
    setComments('pq-a404', 40, [poReply(40, '1B')]);
    setSubs('pq-a404', 31, [{ ...s, comments: 1, updatedAt: cAt() }]);
    const errs = await settle(async () => { const e = await errorsOf('pq-a404-group'); return e.length && e; }, 'the 404 error');
    assert.match(errs[0].error, /HTTP 404/);
    assert.equal((await ledgerItem('pq-a404-group', 's1-q1')).via, 'sub-issue');
    await ticks(2);
    assert.deepEqual(await poEvents('pq-a404'), []);
  } finally { unregister(['pq-n404', 'pq-a404']); }
});

test('PO sub-issues: HTTP 404 after a restart keeps the saved answers and the sub-issue ids', async () => {
  const root = pqRepo('pq-r404', { s1: ticketPlan(['- **Tickets**: #31']) });
  // an older comment question with the same id and another answer: it must not stand in for the lost sub-issue
  setComments('pq-r404', 31, [poComment('s1-q1', 's1', 31), poReply(31, '1A')]);
  setComments('pq-r404', 40, [poReply(40, '1B')]);
  // a second sub-issue question with no answer: it is held as open
  // and a blocking question (id <slug>-blocking-q<n>) and a run question (id <slug>-run-q<n>, plan 4c-3) with no
  // answer: they are held as open too
  setSubs('pq-r404', 31, [poSub('pq-r404', 40, 's1-q1', 's1', { comments: 1 }), poSub('pq-r404', 41, 's1-q2', 's1'),
    poSub('pq-r404', 42, 's1-blocking-q1', 's1', { body: poComment('s1-blocking-q1', 's1', 42, { kind: 'blocking' }).body }),
    poSub('pq-r404', 43, 's1-run-q1', 's1', { body: poComment('s1-run-q1', 's1', 43, { kind: 'blocking' }).body })]);
  const failFile = path.join(ghData('pq-r404'), 'fail-subs-31');
  const K = 'example/pq-r404#31';
  try {
    register([{ name: 'pq-r404', root, group: 'pq-r404-group' }]);
    await baseline('pq-r404', [K]);
    assert.equal(watchJson('pq-r404').questions.states[K]['s1-q1'], 'answered:B');
    assert.equal(watchJson('pq-r404').questions.states[K]['s1-q2'], 'open');
    assert.deepEqual(watchJson('pq-r404').questions.subIds, { [K]: ['s1-q1', 's1-q2', 's1-blocking-q1', 's1-run-q1'] });
    writeFileSync(failFile, 'HTTP 404: Not Found');
    await restartMain();
    const errs = await settle(async () => { const e = await errorsOf('pq-r404-group'); return e.length && e; }, 'the 404 error after the restart');
    assert.equal(errs[0].error, 'the sub-issue list gave HTTP 404; the saved answers are kept');
    // the held question shows with its saved state B; the older comment question with the same id (answered A) does
    // not stand in for it
    const heldQ = (await ledgerQ('pq-r404-group')).items.filter((q) => q.id === 's1-q1');
    assert.equal(heldQ.length, 1);
    assert.deepEqual([heldQ[0].via, heldQ[0].state, heldQ[0].answer.choice, heldQ[0].plan, heldQ[0].n, heldQ[0].ticket, heldQ[0].project],
      ['sub-issue', 'answered', 'B', 's1', 1, K, 'pq-r404']);
    assert.equal(heldQ[0].note, 'the sub-issue list gave HTTP 404; this is the saved state');
    // the held question with no answer shows as open, with no answer
    const openQ = await ledgerItem('pq-r404-group', 's1-q2');
    assert.deepEqual([openQ.via, openQ.state, openQ.answer, openQ.n, openQ.note],
      ['sub-issue', 'open', null, 2, 'the sub-issue list gave HTTP 404; this is the saved state']);
    // the blocking question is held as well (its id has the -blocking-q<n> form)
    const blockQ = await ledgerItem('pq-r404-group', 's1-blocking-q1');
    assert.deepEqual([blockQ.via, blockQ.state, blockQ.note],
      ['sub-issue', 'open', 'the sub-issue list gave HTTP 404; this is the saved state']);
    // the run question is held as well (its id has the -run-q<n> form)
    const runQ = await ledgerItem('pq-r404-group', 's1-run-q1');
    assert.deepEqual([runQ?.via, runQ?.state, runQ?.note],
      ['sub-issue', 'open', 'the sub-issue list gave HTTP 404; this is the saved state']);
    await ticks(1);
    assert.equal(watchJson('pq-r404').questions.states[K]['s1-q1'], 'answered:B');
    assert.deepEqual(watchJson('pq-r404').questions.subIds, { [K]: ['s1-q1', 's1-q2', 's1-blocking-q1', 's1-run-q1'] });
    assert.deepEqual(await poEvents('pq-r404'), []);
    const n0 = subCalls('pq-r404', 31);
    unlinkSync(failFile);
    await settle(async () => subCalls('pq-r404', 31) > n0 && (await errorsOf('pq-r404-group')).length === 0, 'a good read again');
    await ticks(1);
    await quiet();
    assert.deepEqual(await poEvents('pq-r404'), [], 'the same state gives no event');
    const back = await ledgerItem('pq-r404-group', 's1-q1');
    // the item of the good read, not the held one: it has the sub-issue key and the question text, and no held note
    assert.deepEqual([back.via, back.state, back.answer.choice, back.issue], ['sub-issue', 'answered', 'B', 'example/pq-r404#40']);
    assert.notEqual(back.note, 'the sub-issue list gave HTTP 404; this is the saved state');
    assert.ok(back.text, 'the question text of the good read');
  } finally { unregister(['pq-r404']); }
});

test('PO sub-issues: HTTP 404 on every read never holds a ticket', async () => {
  const root = pqRepo('pq-e404', { s1: ticketPlan(['- **Tickets**: #31']) });
  setComments('pq-e404', 31, [poComment('s1-q1', 's1', 31)]);
  writeFileSync(path.join(ghData('pq-e404'), 'fail-subs-31'), 'HTTP 404: Not Found');
  try {
    register([{ name: 'pq-e404', root, group: 'pq-e404-group' }]);
    await baseline('pq-e404', ['example/pq-e404#31']);
    const n0 = commentCalls('pq-e404', 31);
    setComments('pq-e404', 31, []);
    await settle(() => commentCalls('pq-e404', 31) > n0, 'the read with no question');
    setComments('pq-e404', 31, [poComment('s1-q2', 's1', 31), poReply(31, '2B')]);
    const ev = await settle(async () => { const e = await poEvents('pq-e404'); return e.length && e; }, 'the event of s1-q2');
    assert.deepEqual(ev.map((e) => [e.id, e.choice]), [['s1-q2', 'B']]);
    assert.deepEqual(await errorsOf('pq-e404-group'), []);
    assert.equal(watchJson('pq-e404').questions.subIds['example/pq-e404#31'], undefined);
  } finally { unregister(['pq-e404']); }
});

test('PO sub-issues: a for-information line, and one id from a comment and a sub-issue', async () => {
  const root = pqRepo('pq-info', { s1: ticketPlan(['- **Tickets**: #31']) });
  const info = poComment('s1-q2', 's1', 31, { body: ['**What:** Needs example/acme-api PR #12 first.', 'For information: no answer needed.',
    '<!-- po-q id=s1-q2 plan=s1 kind=for-information -->'].join('\n') });
  setComments('pq-info', 31, [poComment('s1-q1', 's1', 31), info]);
  setSubs('pq-info', 31, [poSub('pq-info', 40, 's1-q1', 's1')]);
  try {
    register([{ name: 'pq-info', root, group: 'pq-info-group' }]);
    await baseline('pq-info', ['example/pq-info#31']);
    const Q = await settle(async () => { const x = await ledgerQ('pq-info-group'); return x?.items?.length === 2 && x; }, 'two items');
    const i = Q.items.find((q) => q.id === 's1-q2');
    assert.deepEqual([i.state, i.text, i.via], ['info', 'Needs example/acme-api PR #12 first.', 'comment']);
    const q1 = Q.items.filter((q) => q.id === 's1-q1');
    assert.equal(q1.length, 1, 'one item for one id');
    assert.equal(q1[0].via, 'sub-issue');
  } finally { unregister(['pq-info']); }
});
