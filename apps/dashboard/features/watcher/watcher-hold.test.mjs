import { test } from 'node:test';
import { assert, spawn, execFileSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, readdirSync, unlinkSync, chmodSync, renameSync, net, os, path, fileURLToPath, createHash, jumpSlug, planStamp, templatesHash, SCRIPT, sleep, WAIT_MS, TICK, freePort, FAKE_GH, FAKE_CLAUDE, MODES, PIPE_SCRIPT, GIT_ENV, git, tmp, extraServers, envFor, startServer, stop, mainEnv, until, tick, ticks, settle, CHILD_MS, quiet, regFile, registry, register, unregister, ghData, ago, prRow, setPrs, planText, makeRepo, gitRemote, argsOf, report, stateDir, watchJson, seen, events, ofType, plan, notes, postTo, post, CALM, setLoad, setCap, gateInfo, runningNow, queueDir, itemPath, readItemFile, resetGate, QUESTION_MS, restartMain, askRepo, chatState, chatFileOf, lanesFake, laneE, ledgerPath, getLedger, openLedger, codeLog, ticketPlan, BASE_SCRIPT, subWorld, jumpPost, jumpFiles, cardOf, cardIn, jumpEntries, jumpPushable, jumpTrust, SKILL_DIR, OLD_UPGRADE, upgradeRunFile, staleNotes, RELATED_SCRIPT, localLog, relatedLog, setIssues, issue, ghCalls, triNotes, postRaw, regEntry, cseq, cAt, setComments, poComment, poReply, pqRepo, poEvents, poNotes, commentCalls, baseline, ledgerQ, trustPost, questionsJson, writePkg, prWorld, prBranch, mergeOnOrigin, commitOnMain, pkgAt, lockAt, headOf, prow, prUpdateEvents, waitPrUpdates, prNotes, CV, VALIDATE, updateDir, RUNNING_SCRIPT, HIGH, launchOf, inLineWith, queuePlans, launchIn, DASH, goPlan, goRepo, launchGo, goList, goDir, park, dashRun, holdAt, holdOf, ISO_TIME, metaOf, FAKE_UPGRADE, FAKE_HASH, SECRET_ERROR, filesUnder, outdatedRepo, liveHelper, fleetWorld, groupOf, PUSH_IGNORE, pushRepo, pushGo, two2, sprintTime, tomorrow18, writeSprint, sprintPlanText, tickServer, tickRaw, metWorld, bin, ghDir, home, port, qaPort, server, notifyLog } from './watcher-helpers.mjs';

test('hold: a held plan with met Waits for lines does not start; Release starts it', async () => {
  const api = makeRepo('api-hold1', { pipeline: false });
  setPrs('api-hold1', [prRow(1, 'MERGED')]);
  const web = makeRepo('hold-web1', { plans: { 'held-plan': planText(['api-hold1 PR #1 merged']) } });
  try {
    register([{ name: 'api-hold1', root: api }, { name: 'hold-web1', root: web }]);
    // no tick ran yet: the hold comes before the watcher sees the met line
    const h = await holdOf('hold-web1', 'held-plan', true);
    assert.equal(h.status, 200);
    assert.equal(h.body.ok, true);
    assert.match(h.body.hold, ISO_TIME);
    await settle(async () => ofType(await events('hold-web1'), 'wait-met').length, 'wait-met');
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(web), [], 'the held plan does not start');
    assert.equal((await plan('hold-web1', 'held-plan')).hold, h.body.hold);
    assert.deepEqual(await holdOf('hold-web1', 'held-plan', false), { status: 200, body: { ok: true, hold: null } });
    assert.equal((await plan('hold-web1', 'held-plan')).hold, null);
    await settle(() => argsOf(web).length === 1, 'the start after the release');
    assert.deepEqual(argsOf(web), ['--to-pr held-plan.md']);
  } finally { unregister(['api-hold1', 'hold-web1']); }
});

test('hold: a held plan keeps its hold when its Waits for line changes', async () => {
  const web = makeRepo('hold-web2', { plans: { 'held-plan': planText(['hold-api2 PR #1 merged']) } });
  try {
    register([{ name: 'hold-web2', root: web }]);
    const h = await holdOf('hold-web2', 'held-plan', true);
    assert.equal(h.status, 200);
    writeFileSync(path.join(web, '.plans', 'held-plan.md'), planText(['hold-api2 PR #2 merged']));
    const row = await plan('hold-web2', 'held-plan');
    assert.equal(row.hold, h.body.hold, 'the hold stays with the slug');
    assert.equal(row.waits.every((w) => w.met), false);
  } finally { unregister(['hold-web2']); }
});

test('hold: a held plan in line keeps its place, also first in the start order; the next one starts; Release starts it', async () => {
  const root = makeRepo('hold-q', { plans: queuePlans('first', 'second') });
  try {
    register([{ name: 'hold-q', root }]);
    setLoad(HIGH);
    assert.deepEqual(await launchIn('hold-q', ['first', 'second']), { ok: true });
    await inLineWith('hold-q', 'second', (l) => l.position === 2);
    // the owner put the held plan first: a held plan does not hold the plans after it
    assert.equal((await post('/api/start-order', { order: ['hold-q/first', 'hold-q/second'] })).ok, true);
    assert.equal((await holdOf('hold-q', 'first', true)).status, 200);
    setLoad(CALM);
    await settle(() => argsOf(root).length === 1, 'the start of the second plan');
    assert.deepEqual(argsOf(root), ['--to-pr second.md']);
    const l = await launchOf('hold-q', 'first');
    assert.equal(l.state, 'queued');
    assert.equal(l.position, 1);
    assert.equal(existsSync(itemPath('hold-q', 'first')), true, 'the held item keeps its file');
    await ticks(2);
    await quiet();
    assert.deepEqual(argsOf(root), ['--to-pr second.md'], 'the held plan still waits');
    assert.equal((await holdOf('hold-q', 'first', false)).status, 200);
    await settle(() => argsOf(root).length === 2, 'the start after the release');
    assert.equal(argsOf(root)[1], '--to-pr first.md');
  } finally { unregister(['hold-q']); await post('/api/start-order', { order: [] }); await resetGate(); }
});

test('hold: a Hold frees the plans after the held plan in the start order at once, with no watcher tick in between', async () => {
  const root = makeRepo('hold-o', { plans: queuePlans('aye', 'bee') });
  try {
    register([{ name: 'hold-o', root }]);
    setLoad(HIGH);
    assert.deepEqual(await launchIn('hold-o', ['aye', 'bee']), { ok: true });
    await inLineWith('hold-o', 'bee', (l) => l.position === 2);
    assert.equal((await post('/api/start-order', { order: ['hold-o/aye', 'hold-o/bee'] })).ok, true);
    // a tick with the gate closed: aye and bee are both ready to start, so aye holds bee
    await tick();
    assert.equal((await plan('hold-o', 'bee')).startAfter, 'hold-o/aye');
    assert.equal((await holdOf('hold-o', 'aye', true)).status, 200);
    assert.equal((await plan('hold-o', 'bee')).startAfter, null, 'the held plan no longer holds bee');
    // the queue check of a Release (here of a plan that is not held) starts bee, before any watcher tick
    setLoad(CALM);
    assert.equal((await holdOf('hold-o', 'bee', false)).status, 200);
    await until(() => argsOf(root).length === 1, 'the start of bee');
    assert.deepEqual(argsOf(root), ['--to-pr bee.md']);
  } finally { unregister(['hold-o']); await post('/api/start-order', { order: [] }); await resetGate(); }
});

test('hold: a line with only held items still drops a held item that became proposed', async () => {
  const root = makeRepo('hold-p', { plans: queuePlans('solo') });
  try {
    register([{ name: 'hold-p', root }]);
    setLoad(HIGH);
    assert.deepEqual(await launchIn('hold-p', ['solo']), { ok: true });
    await inLineWith('hold-p', 'solo', (l) => l.position === 1);
    assert.equal((await holdOf('hold-p', 'solo', true)).status, 200);
    // the status edit keeps the hold (/api/meta), so the line holds only one held item, which must leave the line
    assert.equal((await post('/api/meta', { project: 'hold-p', slug: 'solo', status: 'proposed', tags: [] })).ok, true);
    setLoad(CALM);
    await tick();
    await until(async () => !(await gateInfo()).items.some((i) => i.project === 'hold-p'), 'the drop of the proposed item');
    assert.equal(existsSync(itemPath('hold-p', 'solo')), false);
    assert.deepEqual(argsOf(root), [], 'nothing starts');
  } finally { unregister(['hold-p']); await resetGate(); }
});

test('hold: a line with only held items still drops a held item whose plan runs live', async () => {
  // with the pid: the live check reads the processes of the whole computer
  const slug = 'holdlive-' + process.pid;
  const root = makeRepo('hold-lv', { plans: queuePlans(slug) });
  // a process with the run's mark in its command line: the plan runs live, with no worktree and no report yet
  let helper = null;
  try {
    register([{ name: 'hold-lv', root }]);
    setLoad(HIGH);
    assert.deepEqual(await launchIn('hold-lv', [slug]), { ok: true });
    await inLineWith('hold-lv', slug, (l) => l.position === 1);
    assert.equal((await holdOf('hold-lv', slug, true)).status, 200);
    helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)', 'skill-auto-pipeline ' + slug + '.md'], { stdio: 'ignore' });
    setLoad(CALM);
    await settle(async () => !(await gateInfo()).items.some((i) => i.project === 'hold-lv'), 'the drop of the live item');
    assert.equal(existsSync(itemPath('hold-lv', slug)), false);
    assert.deepEqual(argsOf(root), [], 'nothing starts');
  } finally { helper?.kill(); unregister(['hold-lv']); await resetGate(); }
});

test('hold: ▶ Launch refuses a batch with a held plan and writes no item; after Release it goes in line', async () => {
  const root = makeRepo('hold-l', { plans: queuePlans('other', 'held') });
  try {
    register([{ name: 'hold-l', root }]);
    setLoad(HIGH);
    assert.equal((await holdOf('hold-l', 'held', true)).status, 200);
    const r = await fetch(`http://127.0.0.1:${port}/api/launch`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: 'hold-l', items: [{ slug: 'other', mode: 'pr' }, { slug: 'held', mode: 'pr' }] }) });
    assert.equal(r.status, 409);
    assert.deepEqual(await r.json(), { ok: false, output: 'The plan held is held: click ▶ Release first.' });
    assert.deepEqual((await gateInfo()).items.filter((i) => i.project === 'hold-l'), [], 'nothing in line');
    assert.equal((await holdOf('hold-l', 'held', false)).status, 200);
    assert.deepEqual(await launchIn('hold-l', ['other', 'held']), { ok: true });
    assert.deepEqual((await gateInfo()).items.filter((i) => i.project === 'hold-l').map((i) => i.slug), ['other', 'held']);
  } finally { unregister(['hold-l']); await resetGate(); }
});

test('hold: a held go plan shows held by you and does not start; Release starts it', async () => {
  const r = goRepo('go-hold', 'go-holdg', { gp: goPlan() });
  try {
    await seen('go-hold');
    r.push('gp'); r.validate('gp');
    assert.equal((await holdOf('go-hold', 'gp', true)).status, 200);
    // dash launch does not refuse a held plan: the hold wins at start time
    assert.equal((await launchGo('go-hold', 'gp')).status, 200);
    await ticks(3);
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'the held go plan does not start');
    assert.equal((await plan('go-hold', 'gp')).go.held, 'held by you');
    assert.deepEqual((await goList('go-holdg')).map((g) => [g.slug, g.held]), [['gp', 'held by you']]);
    assert.equal((await holdOf('go-hold', 'gp', false)).status, 200);
    assert.deepEqual(await settle(() => argsOf(r.root).length && argsOf(r.root), 'the start after the release'), ['--to-pr gp.md']);
  } finally { unregister(['go-hold']); }
});

test('hold: a released go plan first in the start order still starts before a plan in line after it', async () => {
  const r = goRepo('go-rel', 'go-relg', { gp: goPlan(), lp: '# Plan: lp\n' });
  try {
    await seen('go-rel');
    r.push('gp'); r.validate('gp');
    setLoad(HIGH);
    assert.equal((await holdOf('go-rel', 'gp', true)).status, 200);
    assert.equal((await launchGo('go-rel', 'gp')).status, 200);
    assert.deepEqual(await launchIn('go-rel', ['lp']), { ok: true });
    await inLineWith('go-rel', 'lp', (l) => l.position === 1);
    assert.equal((await post('/api/start-order', { order: ['go-rel/gp', 'go-rel/lp'] })).ok, true);
    // a tick with the gate closed: the held go plan is not ready, so it does not hold lp
    await tick();
    assert.equal((await plan('go-rel', 'lp')).startAfter, null);
    setLoad(CALM);
    // the line check of the release must not start lp first: the go plan is ready again before it
    assert.equal((await holdOf('go-rel', 'gp', false)).status, 200);
    assert.equal((await plan('go-rel', 'lp')).startAfter, 'go-rel/gp');
    await quiet();
    assert.deepEqual(argsOf(r.root), [], 'lp waits for the go plan');
    await settle(() => argsOf(r.root).length >= 1, 'the start of the go plan');
    assert.equal(argsOf(r.root)[0], '--to-pr gp.md');
  } finally { unregister(['go-rel']); await post('/api/start-order', { order: [] }); await resetGate(); }
});

test('a go plan first in the start order whose origin cannot be fetched does not hold the plan in line after it', async () => {
  const r = goRepo('go-net', 'go-netg', { gp: goPlan() });
  const other = makeRepo('go-net2', { plans: queuePlans('lp') });
  const origin = path.join(tmp, 'go-net-origin.git');
  try {
    register([{ name: 'go-net2', root: other }]);
    await seen('go-net');
    r.push('gp'); r.validate('gp');
    setLoad(HIGH);
    assert.equal((await launchGo('go-net', 'gp')).status, 200);
    assert.deepEqual(await launchIn('go-net2', ['lp']), { ok: true });
    await inLineWith('go-net2', 'lp', (l) => l.position === 1);
    assert.equal((await post('/api/start-order', { order: ['go-net/gp', 'go-net2/lp'] })).ok, true);
    await tick();
    assert.equal((await plan('go-net2', 'lp')).startAfter, 'go-net/gp', 'the go plan can start, so it goes first');
    renameSync(origin, origin + '.away');
    try {
      setLoad(CALM);
      await settle(() => argsOf(other).length, 'the start of the plan in line');
      await ticks(2);
      await quiet();
      assert.deepEqual(argsOf(other), ['--to-pr lp.md']);
      assert.deepEqual(argsOf(r.root), [], 'the go plan does not start with no fetch');
    } finally { renameSync(origin + '.away', origin); }
    await settle(() => argsOf(r.root).length, 'the start of the go plan after the fetch works');
    assert.deepEqual(argsOf(r.root), ['--to-pr gp.md']);
  } finally { unregister(['go-net', 'go-net2']); await post('/api/start-order', { order: [] }); await resetGate(); }
});

test('a go plan whose fetch failed goes first again after a time, also when the gate is closed since then', async () => {
  const r = goRepo('go-old', 'go-oldg', { gp: goPlan() });
  const other = makeRepo('go-old2', { plans: queuePlans('lp') });
  const origin = path.join(tmp, 'go-old-origin.git');
  try {
    register([{ name: 'go-old2', root: other }]);
    await seen('go-old');
    r.push('gp'); r.validate('gp');
    setLoad(HIGH);
    assert.equal((await launchGo('go-old', 'gp')).status, 200);
    renameSync(origin, origin + '.away');
    try {
      setLoad(CALM);
      await ticks(3);
      await quiet();
      assert.deepEqual(argsOf(r.root), [], 'the go plan does not start with no fetch');
      setLoad(HIGH);
    } finally { renameSync(origin + '.away', origin); }
    assert.deepEqual(await launchIn('go-old2', ['lp']), { ok: true });
    assert.equal((await post('/api/start-order', { order: ['go-old/gp', 'go-old2/lp'] })).ok, true);
    // the closed gate stops each start fetch, so only the age of the failed fetch can put the go plan first again
    await settle(async () => (await plan('go-old2', 'lp')).startAfter === 'go-old/gp', 'the go plan first again');
    assert.deepEqual(argsOf(other), []);
  } finally { unregister(['go-old', 'go-old2']); await post('/api/start-order', { order: [] }); await resetGate(); }
});

test('hold: slotWhy names a fresh closed gate and drops an old one', async () => {
  const h = path.join(tmp, 'home-slot');
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  const hold = path.join(tmp, 'gate-hold-slot.json');
  writeFileSync(hold, JSON.stringify({ hold: 'test hold' }));
  const api = makeRepo('api-slot', { pipeline: false });
  setPrs('api-slot', [prRow(1, 'MERGED')]);
  const web = makeRepo('hold-slot', { plans: { 'met-plan': planText(['api-slot PR #1 merged']) } });
  register([{ name: 'api-slot', root: api }, { name: 'hold-slot', root: web }], h);
  const [p, q] = [await freePort(), await freePort()];
  const s = await startServer(envFor(h, p, q, { DASH_GATE_FRESH_MS: '1500', DASH_GATE_HOLD_FILE: hold }));
  extraServers.push(s);
  try {
    const row = await settle(async () => { const x = await plan('hold-slot', 'met-plan', p); return x.slotWhy && x; }, 'slotWhy', WAIT_MS, p);
    // the full gate text: the reason and the run slots, with no CPU load or memory part
    assert.match(row.slotWhy, /^test hold \(run slots \d+\/\d+\)$/);
    // a held plan has no gate check: the last one gets old
    assert.equal((await holdAt(p, 'hold-slot', 'met-plan', true)).status, 200);
    await sleep(1600);
    assert.equal((await plan('hold-slot', 'met-plan', p)).slotWhy, null, 'an old gate check is no reason');
    writeFileSync(hold, JSON.stringify(CALM));
    assert.equal((await holdAt(p, 'hold-slot', 'met-plan', false)).status, 200);
    await settle(() => argsOf(web).length === 1, 'the start after the gate opens', WAIT_MS, p);
    assert.deepEqual(argsOf(web), ['--to-pr met-plan.md']);
  } finally { await stop(s); }
});

test('hold: the answers of /api/hold, and a status edit keeps the hold', async () => {
  const root = makeRepo('hold-ans', { plans: queuePlans('held-plan') });
  const gen = makeRepo('hold-gen', { pipeline: false, plans: queuePlans('held-plan') });
  try {
    register([{ name: 'hold-ans', root }, { name: 'hold-gen', root: gen }]);
    assert.deepEqual(await holdOf('nope-hold', 'held-plan', true), { status: 400, body: { error: 'bad request' } });
    assert.deepEqual(await holdOf('hold-gen', 'held-plan', true), { status: 400, body: { error: 'not a pipeline project' } });
    assert.deepEqual(await holdOf('hold-ans', '../../x', true), { status: 400, body: { error: 'bad request' } });
    assert.deepEqual(await holdOf('hold-ans', 'held-plan', 'yes'), { status: 400, body: { error: 'bad request' } });
    assert.deepEqual(await holdOf('hold-ans', 'no-such-plan', true), { status: 404, body: { error: 'no plan' } });
    assert.deepEqual(await holdOf('hold-ans', 'held-plan', false), { status: 200, body: { ok: true, hold: null } });
    assert.equal(metaOf('hold-ans')?.['held-plan'], undefined, 'a release with no entry writes nothing');
    assert.equal((await holdOf('hold-ans', 'held-plan', true, { Origin: 'https://evil.example' })).status, 403);
    assert.equal(metaOf('hold-ans')?.['held-plan'], undefined, 'a refused request writes nothing');
    let h = await holdOf('hold-ans', 'held-plan', true);
    assert.equal(h.status, 200);
    assert.deepEqual(await holdOf('hold-ans', 'held-plan', true), { status: 200, body: { ok: true, hold: h.body.hold } }, 'a second hold keeps its time');
    assert.deepEqual(await holdOf('hold-ans', 'held-plan', false), { status: 200, body: { ok: true, hold: null } });
    assert.equal(metaOf('hold-ans')?.['held-plan'], undefined, 'the release of an entry with only a hold removes the entry');
    h = await holdOf('hold-ans', 'held-plan', true);
    assert.equal(h.status, 200);
    assert.deepEqual(await post('/api/meta', { project: 'hold-ans', slug: 'held-plan', status: 'ready', tags: ['x'] }), { ok: true });
    const row = await plan('hold-ans', 'held-plan');
    assert.equal(row.hold, h.body.hold, 'a status edit keeps the hold');
    assert.equal(row.status, 'ready');
    assert.deepEqual(await holdOf('hold-ans', 'held-plan', false), { status: 200, body: { ok: true, hold: null } });
    assert.deepEqual(metaOf('hold-ans')['held-plan'], { status: 'ready', tags: ['x'] }, 'the release keeps the status and the tags');
  } finally { unregister(['hold-ans', 'hold-gen']); }
});

test('hold: a Hold between the gate check and the start of the watcher holds the plan (notNow)', async () => {
  const w = metWorld('hd-w');
  const { s, p } = await tickServer('hd-w', w.entries, { DASH_TEST_GATE_DELAY_MS: '3000' });
  const delays = () => s.out().split('launch gate: test delay').length - 1;
  try {
    // the ticks run until the watcher's auto-start waits in the delay after an open gate check
    const t = (async () => { for (let i = 0; i < 50 && !delays(); i++) await tick(p); })();
    await until(() => delays() === 1, 'the gate delay of the auto-start');
    assert.equal((await holdAt(p, 'hd-w-web', 'met', true)).status, 200);
    await t;
    await ticks(2, p);
    await quiet();
    assert.deepEqual(argsOf(w.web), [], 'the hold made during the awaits holds the plan');
  } finally { await stop(s); }
});

// ⏸ Pause all of the same server waits for the start lock; a second dashboard on the same HOME writes the shared file at once
test('⏸ Pause all of another dashboard between the gate check and the start of the watcher stops the start; Resume all starts the plan', async () => {
  const w = metWorld('pa-w');
  const { s, p, h } = await tickServer('pa-w', w.entries, { DASH_TEST_GATE_DELAY_MS: '3000' });
  const delays = () => s.out().split('launch gate: test delay').length - 1;
  try {
    const t = (async () => { for (let i = 0; i < 50 && !delays(); i++) await tick(p); })();
    await until(() => delays() === 1, 'the gate delay of the auto-start');
    writeFileSync(path.join(h, '.claude', 'pipeline-dashboard', 'pause-all.json'), JSON.stringify({ paused: true, at: Date.now(), runs: [] }));
    await t;
    await ticks(2, p);
    await quiet();
    assert.deepEqual(argsOf(w.web), [], 'the pause made during the awaits stops the start');
    assert.equal((await postTo(p, '/api/pause-all', { paused: false })).ok, true);
    await settle(() => argsOf(w.web).length, 'the start after Resume all', WAIT_MS, p);
    assert.deepEqual(argsOf(w.web), ['--to-pr met.md']);
  } finally { await stop(s); }
});

test('a usage hold that comes between the gate check and the start of the watcher stops the start; a low reading starts the plan', async () => {
  const w = metWorld('uh-w');
  const { s, p, h } = await tickServer('uh-w', w.entries, { DASH_TEST_GATE_DELAY_MS: '3000' });
  const delays = () => s.out().split('launch gate: test delay').length - 1;
  const usage = (pct) => writeFileSync(path.join(h, '.claude', 'pipeline-dashboard', 'usage-claude.json'),
    JSON.stringify({ windows: { seven_day: { pct, resetsAt: Date.now() + 3 * 24 * 3600 * 1000, at: Date.now() } } }));
  try {
    const t = (async () => { for (let i = 0; i < 50 && !delays(); i++) await tick(p); })();
    await until(() => delays() === 1, 'the gate delay of the auto-start');
    usage(94);
    await t;
    await ticks(2, p);
    await quiet();
    assert.deepEqual(argsOf(w.web), [], 'the usage hold made during the awaits stops the start');
    usage(12);
    await settle(() => argsOf(w.web).length, 'the start after the low reading', WAIT_MS, p);
    assert.deepEqual(argsOf(w.web), ['--to-pr met.md']);
  } finally { await stop(s); }
});

test('hold: a Hold between the gate check and the start of the launch line holds the item; it keeps its place', async () => {
  const root = makeRepo('hd-q', { plans: queuePlans('one') });
  const { s, p, h } = await tickServer('hd-q', [{ name: 'hd-q', root }], { DASH_TEST_GATE_DELAY_MS: '3000' });
  const delays = () => s.out().split('launch gate: test delay').length - 1;
  try {
    // ▶ Launch checks the line at once: its check waits in the delay after an open gate check
    assert.deepEqual(await launchIn('hd-q', ['one'], 'pr', p), { ok: true });
    await until(() => delays() === 1, 'the gate delay of the line check');
    assert.equal((await holdAt(p, 'hd-q', 'one', true)).status, 200);
    // a tick waits for the check that runs
    await tick(p);
    await quiet();
    assert.deepEqual(argsOf(root), [], 'the hold made during the awaits holds the item');
    assert.equal(existsSync(itemPath('hd-q', 'one', h)), true, 'the held item keeps its place');
  } finally { await stop(s); }
});
