// Server tests of the auto-resume after a Claude usage limit (docs/plans-dashboard.md, "Launch queue"): a run that a
// Claude 5-hour or weekly limit stopped resumes by itself when the limit opens, once per stop, through the launch gate.
// The run log and the usage reading are files that the test writes (no real claude, no usage API call).
//
//   node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-limit-resume.test.mjs
import { test } from 'node:test';
import { assert, mkdirSync, writeFileSync, existsSync, rmSync, utimesSync, path, PIPE_SCRIPT, makeRepo, register, unregister,
  argsOf, report, AHEAD, settle,ticks, tick, until, quiet, events, ofType, watchJson, notes, postTo, resetGate, holdOf, stateDir,
  tickServer, stop, home, port, setPrs, prRow, planText, chatState, writeSprint, ghDir, plan, setCap, setLoad, CALM, HIGH } from './watcher-helpers.mjs';

const central = () => path.join(home, '.claude', 'pipeline-dashboard');
const usageFile = () => path.join(central(), 'usage-claude.json');
const DAY = 24 * 3600 * 1000;
/** A Claude usage window read now (or at `at`), with its reset 3 days ahead. */
const win = (pct, over = {}) => ({ pct, resetsAt: Date.now() + 3 * DAY, at: Date.now(), ...over });
/** Writes usage-claude.json as the server keeps it: `{ windows }`. */
const writeUsage = (windows) => {
  mkdirSync(central(), { recursive: true });
  writeFileSync(usageFile(), JSON.stringify({ windows }));
};
/** Removes the readings and the guard state of the test HOME, and puts the limit and the gate back. */
const cleanQuota = async () => {
  for (const f of [usageFile(), path.join(central(), 'quota-guard.json'), path.join(central(), 'engines.json')]) rmSync(f, { force: true });
  assert.equal((await postTo(port, '/api/launch-gate', { quotaPct: 90 })).ok, true);
  await resetGate();
};

const FIVE = 'stopped by the Claude 5-hour limit';
/** The failed run report of `slug`, launched in the "to PR" mode. */
const failed = (root, slug = 'a') => report(root, slug, 'FAILED: implement', '\n- **Mode**: pr\n');
const running = (root, slug = 'a') => report(root, slug, 'RUNNING', '\n- **Mode**: pr\n');
/**
 * Writes the run log of `slug`: one Claude session `session` that a rejected `window` limit stopped (reset at
 * `resetsAt` ms), or, with `window: null`, an error result with the text `text` and no limit event.
 */
const writeLog = (root, slug, { session = 's1', window = 'five_hour', resetsAt = Date.now() - 2 * 60 * 1000, text = 'stopped' } = {}) => {
  const lines = [{ type: 'system', subtype: 'init', session_id: session }];
  if (window) lines.push({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: window, resetsAt: Math.floor(resetsAt / 1000) } });
  lines.push({ type: 'result', subtype: 'error_during_execution', is_error: true, result: text });
  writeFileSync(path.join(root, '.plans', 'auto-runs', slug + '.log'), lines.map((o) => JSON.stringify(o)).join('\n') + '\n');
};
const resumes = (root) => argsOf(root).filter((l) => l.startsWith('--resume'));
const resumeEvents = async (name) => ofType(await events(name), 'run-auto-resume');
const resumeNotes = (from, name) => notes().slice(from).filter((l) => l.includes(name) && l.includes('Resumed after the usage limit'));
const recOf = (name, slug = 'a') => watchJson(name)?.limitResumes?.[slug];
const plans = (...slugs) => Object.fromEntries(slugs.map((s) => [s, '# Plan: ' + s + '\n\n## Goal\n\nDo it.\n']));
// a launcher that logs its arguments and refuses every resume
const REFUSE_SCRIPT = PIPE_SCRIPT + 'if [ "$1" = "--resume" ]; then echo "worktree is gone"; exit 1; fi\n';
// a launcher whose resume sets the run report back to RUNNING before its arguments line, as a real resumed run does
const RESUME_RUNNING = PIPE_SCRIPT.replace('echo "$*"', () =>
  `if [ "$1" = "--resume" ]; then printf '# Auto-run: x\\n\\n## Status: RUNNING\\n' > ".plans/auto-runs/$2.md"; touch -t ${AHEAD} ".plans/auto-runs/$2.md"; fi\necho "$*"`);

test('limit resume: a stop resumes once after its reset; a new session stop resumes again', async () => {
  const root = makeRepo('lr-once', { plans: plans('a') });
  try {
    failed(root);
    writeLog(root, 'a', { resetsAt: Date.now() + 3600 * 1000 });
    register([{ name: 'lr-once', root }]);
    await settle(() => watchJson('lr-once')?.outcomes, 'the first tick');
    await ticks(2);
    await quiet();
    assert.deepEqual(resumes(root), [], 'no resume before the reset');
    assert.equal((await resumeEvents('lr-once')).length, 0);
    const n0 = notes().length;
    writeLog(root, 'a', { resetsAt: Date.now() - 2 * 60 * 1000 });
    await settle(() => resumes(root).length === 1, 'the resume after the reset');
    assert.deepEqual(resumes(root), ['--resume a --to-pr']);
    const ev = await settle(async () => (await resumeEvents('lr-once'))[0], 'the run-auto-resume event');
    assert.equal(ev.limit, FIVE);
    assert.equal(ev.slug, 'a');
    assert.equal(typeof ev.resetsAt, 'number', 'the event carries the reset time of the stop');
    assert.ok(ev.resetsAt <= Date.now(), 'the reset time is the one of the rewritten log, in the past');
    await until(() => resumeNotes(n0, 'lr-once').length === 1, 'the notification');
    assert.ok(resumeNotes(n0, 'lr-once')[0].includes(FIVE), 'the notification names the limit');
    const rec = recOf('lr-once');
    assert.deepEqual([rec.key, rec.tries, rec.state], ['session:s1', 0, 'pending']);
    // still failed on the next ticks: once per stop
    await ticks(3);
    await quiet();
    assert.equal(resumes(root).length, 1, 'no second resume of the same stop');
    // the run runs, then fails again with the same last session: still the same stop
    running(root);
    await settle(() => recOf('lr-once')?.state === 'started', 'the started record');
    failed(root);
    await ticks(3);
    await quiet();
    assert.equal(resumes(root).length, 1, 'the same session is the same stop');
    assert.equal(recOf('lr-once').key, 'session:s1', 'the record stays');
    // a new stop in a new session, in the same window
    writeLog(root, 'a', { session: 's2', resetsAt: Date.now() - 2 * 60 * 1000 });
    await settle(() => resumes(root).length === 2, 'the resume of the second stop');
    assert.equal(recOf('lr-once').key, 'session:s2');
    assert.equal((await resumeEvents('lr-once')).length, 2);
    await until(() => resumeNotes(n0, 'lr-once').length === 2, 'one notification per resumed stop');
  } finally { unregister(['lr-once']); await cleanQuota(); }
});

test('limit resume: an ordinary failed run never resumes', async () => {
  const root = makeRepo('lr-plain', { plans: plans('a') });
  try {
    failed(root);
    writeFileSync(path.join(root, '.plans', 'auto-runs', 'a.log'), [
      { type: 'system', subtype: 'init', session_id: 's1' },
      { type: 'result', subtype: 'error_during_execution', is_error: true, result: 'tests failed' },
    ].map((o) => JSON.stringify(o)).join('\n') + '\n');
    register([{ name: 'lr-plain', root }]);
    await settle(() => watchJson('lr-plain')?.outcomes, 'the first tick');
    await ticks(3);
    await quiet();
    assert.deepEqual(resumes(root), []);
    assert.equal((await resumeEvents('lr-plain')).length, 0);
  } finally { unregister(['lr-plain']); await cleanQuota(); }
});

test('limit resume: a Claude quota hold holds the resume; a low reading lets it start', async () => {
  const root = makeRepo('lr-quota', { plans: plans('a') });
  try {
    writeUsage({ seven_day: win(95) });
    failed(root);
    writeLog(root, 'a');
    register([{ name: 'lr-quota', root }]);
    await settle(() => watchJson('lr-quota')?.outcomes, 'the first tick');
    await ticks(2);
    await quiet();
    assert.deepEqual(resumes(root), [], 'no resume while the weekly window is high');
    writeUsage({ seven_day: win(20) });
    await settle(() => resumes(root).length === 1, 'the resume after a low reading');
  } finally { unregister(['lr-quota']); await cleanQuota(); }
});

test('limit resume: after a restart, a pending record with no run counts as one try', async () => {
  const root = makeRepo('lr-restart', { plans: plans('a') });
  try {
    running(root);
    register([{ name: 'lr-restart', root }]);
    await settle(() => watchJson('lr-restart')?.outcomes, 'the first tick');
    const w = watchJson('lr-restart');
    w.limitResumes = { a: { key: 'session:s1', tries: 0, state: 'pending', at: Date.now() - 11 * 60 * 1000 } };
    writeFileSync(path.join(stateDir('lr-restart'), 'watch.json'), JSON.stringify(w));
    failed(root);
    writeLog(root, 'a');
    await tick();
    await until(() => resumes(root).length === 1, 'the resume at the next tick');
    const rec = recOf('lr-restart');
    assert.deepEqual([rec.key, rec.tries, rec.state], ['session:s1', 1, 'pending']);
  } finally { unregister(['lr-restart']); await cleanQuota(); }
});

test('limit resume: after a restart, a pending record of an older stop counts no try for a new stop', async () => {
  const root = makeRepo('lr-newkey', { plans: plans('a') });
  try {
    running(root);
    register([{ name: 'lr-newkey', root }]);
    await settle(() => watchJson('lr-newkey')?.outcomes, 'the first tick');
    const w = watchJson('lr-newkey');
    // the resume of the stop in session s0 started a run, and that run stopped in session s1: a new stop
    w.limitResumes = { a: { key: 'session:s0', tries: 1, state: 'pending', at: Date.now() - 11 * 60 * 1000 } };
    writeFileSync(path.join(stateDir('lr-newkey'), 'watch.json'), JSON.stringify(w));
    failed(root);
    writeLog(root, 'a');
    await tick();
    await until(() => resumes(root).length === 1, 'the resume at the next tick');
    const rec = recOf('lr-newkey');
    assert.deepEqual([rec.key, rec.tries, rec.state], ['session:s1', 0, 'pending']);
  } finally { unregister(['lr-newkey']); await cleanQuota(); }
});

test('limit resume: a refused resume waits while another run of the project runs', async () => {
  const root = makeRepo('lr-other', { plans: plans('a', 'b'), script: REFUSE_SCRIPT });
  try {
    failed(root);
    writeLog(root, 'a');
    running(root, 'b');
    register([{ name: 'lr-other', root }]);
    await settle(() => resumes(root).length === 1, 'the first try');
    await settle(() => recOf('lr-other')?.state === 'retry', 'the retry record');
    await ticks(4);
    await quiet();
    assert.equal(resumes(root).length, 1, 'no try while b runs');
    assert.equal(recOf('lr-other').tries, 1);
    report(root, 'b', 'FAILED: test', '\n- **Mode**: pr\n');
    await settle(() => resumes(root).length === 2, 'the next try after b ended');
  } finally { unregister(['lr-other']); await cleanQuota(); }
});

test('limit resume: the owner resumes first; the watcher sends no auto-resume', async () => {
  const root = makeRepo('lr-owner', { plans: plans('a'), script: RESUME_RUNNING });
  try {
    failed(root);
    writeLog(root, 'a');
    register([{ name: 'lr-owner', root }]);
    assert.deepEqual(await postTo(port, '/api/resume', { project: 'lr-owner', slug: 'a' }), { ok: true });
    await until(() => resumes(root).length === 1, 'the owner resume');
    await settle(async () => (await (await fetch(`http://127.0.0.1:${port}/api/state`)).json())
      .find((x) => x.name === 'lr-owner').plans.find((x) => x.slug === 'a').run?.outcome === 'running', 'the running run');
    await ticks(3);
    await quiet();
    assert.equal(resumes(root).length, 1, 'one launcher call only');
    assert.equal((await resumeEvents('lr-owner')).length, 0);
  } finally { unregister(['lr-owner']); await cleanQuota(); }
});

test('limit resume: the owner hold, a parked plan and PO questions hold the resume', async () => {
  const root = makeRepo('lr-hold', { plans: plans('a') });
  const parked = makeRepo('lr-park', { plans: plans('a') });
  const po = makeRepo('lr-po', { plans: { a: '# Plan: a\n\n## Questions for the PO\n\n- **Q1:** Default sort | A (recommended): by date | B: by amount\n\n## Goal\n\nDo it.\n' } });
  try {
    for (const r of [root, parked, po]) { failed(r); writeLog(r, 'a'); }
    register([{ name: 'lr-hold', root }, { name: 'lr-park', root: parked }, { name: 'lr-po', root: po }]);
    assert.equal((await holdOf('lr-hold', 'a', true)).status, 200);
    assert.deepEqual(await postTo(port, '/api/meta', { project: 'lr-park', slug: 'a', status: 'parked' }), { ok: true });
    await settle(() => watchJson('lr-hold')?.outcomes && watchJson('lr-park')?.outcomes && watchJson('lr-po')?.outcomes, 'the first ticks');
    await ticks(2);
    await quiet();
    assert.deepEqual(resumes(root), [], 'the held plan does not resume');
    assert.equal(recOf('lr-hold'), undefined, 'no key saved');
    assert.deepEqual(resumes(parked), [], 'the parked plan does not resume');
    assert.equal(recOf('lr-park'), undefined);
    assert.deepEqual(resumes(po), [], 'the plan with PO questions does not resume');
    assert.equal(recOf('lr-po'), undefined);
    assert.equal((await holdOf('lr-hold', 'a', false)).status, 200);
    await settle(() => resumes(root).length === 1, 'the resume after the release');
    assert.deepEqual(await postTo(port, '/api/meta', { project: 'lr-park', slug: 'a', status: 'ready' }), { ok: true });
    await settle(() => resumes(parked).length === 1, 'the resume after the plan is ready again');
  } finally { unregister(['lr-hold', 'lr-park', 'lr-po']); await cleanQuota(); }
});

test('limit resume: a working chat of the plan holds the resume; the stopped chat lets it start', async () => {
  const root = makeRepo('lr-chat', { plans: plans('a') });
  // the plan chat runs in the main checkout (the run has no worktree in this test)
  mkdirSync(path.join(stateDir('lr-chat'), 'ask'), { recursive: true });
  writeFileSync(path.join(stateDir('lr-chat'), 'ask', 'a.json'), JSON.stringify({ root: true }));
  try {
    running(root);
    register([{ name: 'lr-chat', root }]);
    await settle(() => watchJson('lr-chat')?.outcomes, 'the first tick');
    // the fake claude holds each turn until a stop: the chat stays busy
    assert.deepEqual(await postTo(port, '/api/chat/send', { project: 'lr-chat', slug: 'a', text: 'look at the log' }), { ok: true });
    await until(async () => (await chatState('lr-chat', 'a')).busy, 'the busy chat');
    failed(root);
    writeLog(root, 'a');
    await ticks(2);
    await quiet();
    assert.deepEqual(resumes(root), [], 'the plan with a working chat does not resume');
    assert.equal(recOf('lr-chat'), undefined, 'no key saved');
    // the held resume of kind busy: one event over the ticks, the record and the row line
    const busyEv = ofType(await events('lr-chat'), 'run-auto-resume-held').filter((e) => e.slug === 'a');
    assert.deepEqual(busyEv.map((e) => [e.kind, e.reason]), [['busy', 'the plan\'s start or chat works now']]);
    assert.equal(watchJson('lr-chat')?.resumeHolds?.a?.kind, 'busy');
    assert.equal((await plan('lr-chat', 'a')).resumeHeld, 'the plan\'s start or chat works now');
    assert.deepEqual(await postTo(port, '/api/chat/stop', { project: 'lr-chat', slug: 'a' }), { ok: true });
    await until(async () => !(await chatState('lr-chat', 'a')).busy, 'the stopped chat');
    await settle(() => resumes(root).length === 1, 'the resume after the chat stopped');
  } finally {
    await postTo(port, '/api/chat/stop', { project: 'lr-chat', slug: 'a' });
    unregister(['lr-chat']);
    await cleanQuota();
  }
});

test('limit resume: a paused sprint of the plan holds the resume; the active sprint lets it start', async () => {
  const sprintDir = path.join(central(), 'groups', 'lrg');
  const root = makeRepo('lr-sprint', { plans: { a: '# Plan: a\n\n- **Sprint**: lrsp\n\n## Goal\n\nDo it.\n' } });
  try {
    writeSprint('lrg', 'lrsp', { status: 'paused' });
    failed(root);
    writeLog(root, 'a');
    register([{ name: 'lr-sprint', root, group: 'lrg' }]);
    await settle(() => watchJson('lr-sprint')?.outcomes, 'the first tick');
    await ticks(2);
    await quiet();
    assert.deepEqual(resumes(root), [], 'the plan of a paused sprint does not resume');
    assert.equal(recOf('lr-sprint'), undefined, 'no key saved');
    writeSprint('lrg', 'lrsp', { status: 'active' });
    await settle(() => resumes(root).length === 1, 'the resume after the sprint is active again');
  } finally { unregister(['lr-sprint']); rmSync(sprintDir, { recursive: true, force: true }); await cleanQuota(); }
});

test('limit resume: a plan of a long sprint with Base main holds the resume (sprint base hold)', async () => {
  const sprintDir = path.join(central(), 'groups', 'lrlg');
  const root = makeRepo('lr-long', { plans: { a: '# Plan: a\n\n- **Sprint**: lrls\n- **Base**: main\n\n## Goal\n\nDo it.\n' } });
  try {
    writeSprint('lrlg', 'lrls', { kind: 'long', tickets: ['#77 Other'] });
    failed(root);
    writeLog(root, 'a');
    register([{ name: 'lr-long', root, group: 'lrlg' }]);
    await settle(() => watchJson('lr-long')?.outcomes, 'the first tick');
    await ticks(2);
    await quiet();
    assert.deepEqual(resumes(root), [], 'the plan whose Base line is not the sprint branch does not resume');
    assert.equal(recOf('lr-long'), undefined, 'no key saved');
    // the plan leaves the long sprint: the hold goes
    writeFileSync(path.join(root, '.plans', 'a.md'), plans('a').a);
    await settle(() => resumes(root).length === 1, 'the resume after the plan left the long sprint');
  } finally { unregister(['lr-long']); rmSync(sprintDir, { recursive: true, force: true }); await cleanQuota(); }
});

test('limit resume: a watch.json that cannot be written starts nothing; the resume comes after the write works again', async () => {
  const root = makeRepo('lr-save', { plans: plans('a') });
  // a folder in place of the temporary file: each saveWatch() of the project fails
  const block = path.join(stateDir('lr-save'), 'watch.json.tmp');
  // a failed PR read skips the PR save of step 1, so the tick reaches the resume step
  const listFail = path.join(ghDir, 'lr-save', 'fail-list');
  try {
    running(root);
    register([{ name: 'lr-save', root }]);
    await settle(() => watchJson('lr-save')?.outcomes, 'the first tick');
    mkdirSync(path.dirname(listFail), { recursive: true });
    writeFileSync(listFail, 'HTTP 502');
    mkdirSync(block, { recursive: true });
    failed(root);
    writeLog(root, 'a');
    await ticks(2);
    await quiet();
    assert.deepEqual(resumes(root), [], 'no launcher starts while the pending record cannot be saved');
    assert.equal(recOf('lr-save'), undefined, 'the file on disk has no record');
    rmSync(block, { recursive: true, force: true });
    rmSync(listFail, { force: true });
    await settle(() => resumes(root).length === 1, 'the resume after the write works again');
    assert.equal(recOf('lr-save').tries, 0, 'the refused saves counted no try');
  } finally {
    rmSync(block, { recursive: true, force: true });
    rmSync(listFail, { force: true });
    unregister(['lr-save']);
    await cleanQuota();
  }
});

test('limit resume: two stopped runs of one project resume one per tick', async () => {
  const root = makeRepo('lr-two', { plans: plans('a', 'b') });
  try {
    failed(root);
    writeLog(root, 'a');
    failed(root, 'b');
    writeLog(root, 'b', { session: 's9' });
    register([{ name: 'lr-two', root }]);
    await tick();
    await until(() => resumes(root).length === 1, 'the first resume');
    await quiet();
    assert.equal(resumes(root).length, 1, 'one start per tick');
    await tick();
    await until(() => resumes(root).length === 2, 'the second resume');
    await ticks(3);
    await quiet();
    assert.deepEqual(resumes(root).sort(), ['--resume a --to-pr', '--resume b --to-pr']);
  } finally { unregister(['lr-two']); await cleanQuota(); }
});

test('limit resume: an auto-resume ends the auto-starts of the project in that tick', async () => {
  const api = makeRepo('api-lr-next', { pipeline: false });
  setPrs('api-lr-next', [prRow(1, 'MERGED')]);
  const root = makeRepo('lr-next', { plans: { ...plans('a'), met: planText(['api-lr-next PR #1 merged']) } });
  try {
    failed(root);
    writeLog(root, 'a');
    register([{ name: 'api-lr-next', root: api }, { name: 'lr-next', root }]);
    await tick();
    await until(() => resumes(root).length === 1, 'the resume');
    await quiet();
    assert.deepEqual(argsOf(root), ['--resume a --to-pr'], 'no auto-start in the tick of the resume');
    await settle(() => argsOf(root).includes('--to-pr met.md'), 'the auto-start at a later tick');
  } finally { unregister(['api-lr-next', 'lr-next']); await cleanQuota(); }
});

test('limit resume: a stop with no reset time resumes on a fresh low reading taken after the stop', async () => {
  const root = makeRepo('lr-proof', { plans: plans('a') });
  try {
    failed(root);
    writeLog(root, 'a', { window: null, text: 'Claude AI usage limit reached' });
    const stoppedAt = Date.now() - 3 * 60 * 1000;
    utimesSync(path.join(root, '.plans', 'auto-runs', 'a.log'), new Date(stoppedAt), new Date(stoppedAt));
    writeUsage({ five_hour: win(10, { at: stoppedAt - 60 * 1000 }), seven_day: win(10, { at: stoppedAt - 60 * 1000 }) });
    register([{ name: 'lr-proof', root }]);
    await settle(() => watchJson('lr-proof')?.outcomes, 'the first tick');
    await ticks(2);
    await quiet();
    assert.deepEqual(resumes(root), [], 'a reading older than the stop proves nothing');
    writeUsage({ five_hour: win(10), seven_day: win(10) });
    await settle(() => resumes(root).length === 1, 'the resume on a fresh low reading');
    assert.equal(recOf('lr-proof').key, 'session:s1');
  } finally { unregister(['lr-proof']); await cleanQuota(); }
});

test('limit resume: a launcher that refuses gets 3 tries, then one failed event and one notification', async () => {
  const root = makeRepo('lr-fail', { plans: plans('a'), script: REFUSE_SCRIPT });
  try {
    failed(root);
    writeLog(root, 'a');
    const n0 = notes().length;
    register([{ name: 'lr-fail', root }]);
    const ev = await settle(async () => ofType(await events('lr-fail'), 'run-auto-resume-failed')[0], 'the failed event');
    assert.equal(ev.slug, 'a');
    assert.ok(ev.output.includes('worktree is gone'), 'the event carries the launcher output');
    assert.equal(resumes(root).length, 3);
    assert.equal(recOf('lr-fail').state, 'failed');
    const failNotes = () => notes().slice(n0).filter((l) => l.includes('lr-fail') && l.includes('did not resume'));
    await until(() => failNotes().length === 1, 'the notification');
    assert.ok(failNotes()[0].includes('worktree is gone'), 'the notification carries the launcher output');
    await ticks(3);
    await quiet();
    assert.equal(resumes(root).length, 3, 'no fourth try');
    assert.equal(ofType(await events('lr-fail'), 'run-auto-resume-failed').length, 1);
    // the cleanup removes the run report: the record goes with it
    rmSync(path.join(root, '.plans', 'auto-runs', 'a.md'), { force: true });
    await settle(() => recOf('lr-fail') === undefined, 'the record goes with the run report');
  } finally { unregister(['lr-fail']); await cleanQuota(); }
});

test('limit resume: a refused try counts also when the stop key changed (the log written again, an at: key)', async () => {
  const root = makeRepo('lr-atkey', { plans: plans('a'), script: REFUSE_SCRIPT });
  const log = path.join(root, '.plans', 'auto-runs', 'a.log');
  // a stop with no init line and no limit event: its key is at:<log modify time>
  const age = (ms) => utimesSync(log, new Date(Date.now() - ms), new Date(Date.now() - ms));
  try {
    failed(root);
    writeFileSync(log, JSON.stringify({ type: 'result', subtype: 'error_during_execution', is_error: true, result: 'Claude AI usage limit reached' }) + '\n');
    age(4 * 60 * 1000);
    writeUsage({ five_hour: win(10), seven_day: win(10) });
    register([{ name: 'lr-atkey', root }]);
    await settle(() => resumes(root).length === 1, 'the first resume');
    const first = recOf('lr-atkey').key;
    assert.match(first, /^at:/);
    // the log is written again before the next tick: the stop key changes, the launcher refused
    age(3 * 60 * 1000);
    const ev = await settle(async () => ofType(await events('lr-atkey'), 'run-auto-resume-failed')[0], 'the failed event');
    assert.equal(ev.slug, 'a');
    assert.equal(resumes(root).length, 3, '3 tries in total');
    const rec = recOf('lr-atkey');
    assert.equal(rec.state, 'failed');
    assert.notEqual(rec.key, first, 'the record has the new key');
  } finally { unregister(['lr-atkey']); await cleanQuota(); }
});

// ---- the held resume (#394 D4, D5) ----

const heldEvents = async (name, slug) => ofType(await events(name), 'run-auto-resume-held').filter((e) => !slug || e.slug === slug);
const holdRec = (name, slug) => watchJson(name)?.resumeHolds?.[slug];

test('limit resume held: a full cap gives one gate event and the row line; the free slot resumes it and the record goes', async () => {
  const root = makeRepo('lr-held', { plans: plans('a', 'b'), script: RESUME_RUNNING });
  try {
    failed(root, 'a'); writeLog(root, 'a');
    failed(root, 'b'); writeLog(root, 'b', { session: 's9' });
    await setCap(1);
    register([{ name: 'lr-held', root }]);
    await tick();
    await until(() => resumes(root).length === 1, 'the first resume');
    const first = resumes(root)[0].split(' ')[1], other = first === 'a' ? 'b' : 'a';
    const ev = await settle(async () => { const e = await heldEvents('lr-held', other); return e.length && e; }, 'the held event');
    await ticks(3);
    await quiet();
    assert.equal((await heldEvents('lr-held', other)).length, 1, 'one held event per stop and kind');
    assert.equal(ev[0].kind, 'gate');
    assert.match(ev[0].reason, /^all run slots are in use \(run slots 1\/1\)$/);
    assert.deepEqual([holdRec('lr-held', other).kind, holdRec('lr-held', other).kinds], ['gate', ['gate']]);
    assert.match((await plan('lr-held', other)).resumeHeld, /^all run slots are in use/);
    assert.equal(resumes(root).length, 1, 'the held plan does not resume');
    // the first run ends with no limit: the slot is free, the held plan resumes and its record goes
    writeLog(root, first, { window: null, text: 'tests failed' });
    failed(root, first);
    await settle(() => resumes(root).length === 2, 'the resume of the held plan');
    assert.equal(resumes(root)[1], `--resume ${other} --to-pr`);
    await settle(() => !holdRec('lr-held', other), 'the held record goes after the resume');
  } finally { unregister(['lr-held']); await cleanQuota(); }
});

test('limit resume held: the owner hold gives one hold event with its reason; the release resumes', async () => {
  const root = makeRepo('lr-heldown', { plans: plans('b') });
  try {
    failed(root, 'b'); writeLog(root, 'b');
    register([{ name: 'lr-heldown', root }]);
    assert.equal((await holdOf('lr-heldown', 'b', true)).status, 200);
    const ev = await settle(async () => { const e = await heldEvents('lr-heldown', 'b'); return e.length && e; }, 'the held event');
    await ticks(3);
    await quiet();
    assert.equal((await heldEvents('lr-heldown', 'b')).length, 1, 'one event over the ticks');
    assert.deepEqual([ev[0].kind, ev[0].reason], ['hold', 'held by you']);
    assert.equal((await plan('lr-heldown', 'b')).resumeHeld, 'held by you');
    assert.deepEqual(resumes(root), []);
    assert.equal((await holdOf('lr-heldown', 'b', false)).status, 200);
    await settle(() => resumes(root).length === 1, 'the resume after the release');
  } finally { unregister(['lr-heldown']); await cleanQuota(); }
});

test('limit resume held: a gate closed from the start holds every due plan in one tick, each with one event', async () => {
  const root = makeRepo('lr-held3', { plans: plans('a', 'b', 'c') });
  try {
    for (const [s, sess] of [['a', 's1'], ['b', 's2'], ['c', 's3']]) { failed(root, s); writeLog(root, s, { session: sess }); }
    setLoad(HIGH);
    register([{ name: 'lr-held3', root }]);
    await tick();
    await until(() => ['a', 'b', 'c'].every((s) => holdRec('lr-held3', s)?.kind === 'gate'), 'three gate records after one tick');
    await ticks(2);
    await quiet();
    for (const s of ['a', 'b', 'c']) {
      const ev = await heldEvents('lr-held3', s);
      assert.equal(ev.length, 1, s);
      assert.equal(ev[0].kind, 'gate', s);
    }
    assert.deepEqual(resumes(root), [], 'no resume while the gate is closed');
  } finally { setLoad(CALM); unregister(['lr-held3']); await cleanQuota(); }
});

test('limit resume held: a quota hold after a gate hold clears the row line and sends no new event', async () => {
  const root = makeRepo('lr-heldq', { plans: plans('b') });
  try {
    failed(root, 'b'); writeLog(root, 'b');
    setLoad(HIGH);
    register([{ name: 'lr-heldq', root }]);
    await settle(() => holdRec('lr-heldq', 'b')?.kind === 'gate', 'the gate record');
    assert.ok((await plan('lr-heldq', 'b')).resumeHeld);
    writeUsage({ seven_day: win(95) });
    setLoad(CALM);
    await settle(() => holdRec('lr-heldq', 'b')?.kind === null, 'the record with no kind');
    await ticks(2);
    await quiet();
    assert.equal((await plan('lr-heldq', 'b')).resumeHeld, null, 'the quota hold is not a held resume line');
    assert.deepEqual(holdRec('lr-heldq', 'b').kinds, ['gate'], 'the record keeps the kinds it sent');
    assert.equal((await heldEvents('lr-heldq', 'b')).length, 1, 'no new event');
    assert.deepEqual(resumes(root), []);
  } finally { setLoad(CALM); unregister(['lr-heldq']); await cleanQuota(); }
});

test('limit resume: a start in another server between the gate check and the resume holds it for that tick', async () => {
  const root = makeRepo('lr-gate', { plans: plans('a') });
  failed(root);
  writeLog(root, 'a');
  const { s, p, h } = await tickServer('lr-gate', [{ name: 'lr-gate', root }], { DASH_TEST_GATE_DELAY_MS: '3000' });
  const delays = () => s.out().split('launch gate: test delay').length - 1;
  const lastFile = path.join(h, '.claude', 'pipeline-dashboard', 'launch-last.json');
  try {
    const t = (async () => { for (let i = 0; i < 50 && !delays(); i++) await tick(p); })();
    await until(() => delays() === 1, 'the gate delay of the auto-resume');
    mkdirSync(path.dirname(lastFile), { recursive: true });
    writeFileSync(lastFile, JSON.stringify({ at: Date.now() }));
    await t;
    await quiet();
    assert.deepEqual(resumes(root), [], 'no resume in that tick');
    assert.equal(watchJson('lr-gate', h)?.limitResumes?.a, undefined, 'no record');
    const held = ofType(await events('lr-gate', p), 'run-auto-resume-held').filter((e) => e.slug === 'a');
    assert.deepEqual(held.map((e) => [e.kind, e.reason]), [['refused', 'a start in another server came first']]);
    assert.deepEqual([watchJson('lr-gate', h)?.resumeHolds?.a?.kind, watchJson('lr-gate', h)?.resumeHolds?.a?.reason],
      ['refused', 'a start in another server came first']);
    await settle(() => resumes(root).length === 1, 'the resume at a later tick', 60000, p);
    assert.equal(existsSync(lastFile), true);
  } finally { await stop(s); }
});
