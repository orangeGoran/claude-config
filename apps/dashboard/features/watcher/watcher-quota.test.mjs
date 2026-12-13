// Server tests of the quota guard (docs/plans-dashboard.md, "Launch queue" and "Engine per pipeline step"):
// a Claude usage window at the limit holds new runs, a Codex window at the limit moves the Codex steps to Claude,
// each crossing sends one event per group and one notification, and a run names the limit that stopped or changed it.
// The usage readings are files that the test writes under the throwaway HOME (no login, so no usage API call).
//
//   node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-quota.test.mjs
import { test } from 'node:test';
import { utimesSync } from 'node:fs';
import { assert, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, path, PIPE_SCRIPT, RUNNING_SCRIPT, makeRepo,
  register, unregister, argsOf, settle, ticks, quiet, until, events, ofType, plan, notes, postTo, resetGate, launchOf, inLineWith,
  queuePlans, launchIn, metWorld, groupOf, watchJson, home, port } from './watcher-helpers.mjs';

const central = () => path.join(home, '.claude', 'pipeline-dashboard');
const usageFile = () => path.join(central(), 'usage-claude.json');
const guardFile = () => path.join(central(), 'quota-guard.json');
const DAY = 24 * 3600 * 1000;
/** A Claude usage window read now (or at `at`), with its reset 3 days ahead: a past reset reads as a reset window. */
const win = (pct, over = {}) => ({ pct, resetsAt: Date.now() + 3 * DAY, at: Date.now(), ...over });
/** Writes usage-claude.json as the server keeps it: `{ windows, apiAt }` (apiAt only when given). */
const writeUsage = (windows, apiAt) => {
  mkdirSync(central(), { recursive: true });
  writeFileSync(usageFile(), JSON.stringify(apiAt == null ? { windows } : { windows, apiAt }));
};
const readGuard = () => (existsSync(guardFile()) ? JSON.parse(readFileSync(guardFile(), 'utf8')) : null);
const writeGuard = (o) => { mkdirSync(central(), { recursive: true }); writeFileSync(guardFile(), JSON.stringify(o)); };
/** Writes a made-up Codex session file (file time now) with one token_count line of the shape usageCodex() reads. */
const writeCodex = (pct, minutes = 10080) => {
  const dir = path.join(home, '.codex', 'sessions', '2026', '12', '12');
  mkdirSync(dir, { recursive: true });
  const rateLimits = { primary: { used_percent: pct, window_minutes: minutes, resets_at: Math.floor((Date.now() + 3 * DAY) / 1000) } };
  writeFileSync(path.join(dir, 'rollout-test.jsonl'), JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', rate_limits: rateLimits } }) + '\n');
};
const setEngines = async (engines) => assert.equal((await postTo(port, '/api/engines', { engines })).ok, true);
const usage = async () => (await fetch(`http://127.0.0.1:${port}/api/usage`)).json();
const quotaEvents = async (name, type, engine = 'claude') => ofType(await events(name), type).filter((e) => e.engine === engine);
/** The notifier lines after `from` of the quota group `group`. */
const quotaNotes = (from, group = 'plans-quota') => notes().slice(from).filter((l) => groupOf(l) === group);
const pick = (e) => ({ engine: e.engine, window: e.window, pct: e.pct, limit: e.limit });
const WEEKLY94 = /^weekly quota 94% - no new runs; switch subscription or wait until /;
/** Removes the readings, the guard state and the engines of the test HOME, and puts the limit and the gate back. */
const cleanQuota = async () => {
  for (const f of [usageFile(), guardFile(), path.join(central(), 'engines.json')]) rmSync(f, { force: true });
  rmSync(path.join(home, '.codex'), { recursive: true, force: true });
  assert.equal((await postTo(port, '/api/launch-gate', { quotaPct: 90 })).ok, true);
  await resetGate();
};

test('quota guard: a weekly window at the limit holds the line with its reason; a low reading after a switch starts the plan', async () => {
  const root = makeRepo('q-quota1', { plans: queuePlans('one') });
  try {
    writeUsage({ seven_day: win(94) });
    register([{ name: 'q-quota1', root }]);
    assert.deepEqual(await launchIn('q-quota1', ['one']), { ok: true });
    await inLineWith('q-quota1', 'one', (l) => WEEKLY94.test(l.reason || ''));
    const row = await settle(async () => { const x = await plan('q-quota1', 'one'); return x.slotWhy && x; }, 'slotWhy');
    assert.match(row.slotWhy, WEEKLY94);
    await quiet();
    assert.deepEqual(argsOf(root), [], 'no start while the weekly window is high');
    // the owner switched the subscription: the new reading is low
    writeUsage({ seven_day: win(12) });
    await settle(() => argsOf(root).length === 1, 'the start after the switch');
    assert.deepEqual(argsOf(root), ['--to-pr one.md']);
  } finally { unregister(['q-quota1']); await cleanQuota(); }
});

test('quota guard: one event and one notification per crossing', async () => {
  const names = ['qa-one-a', 'qa-one-b', 'qa-two-a'];
  const roots = names.map((n) => makeRepo(n));
  try {
    register([{ name: names[0], root: roots[0], group: 'qa-one' }, { name: names[1], root: roots[1], group: 'qa-one' },
      { name: names[2], root: roots[2], group: 'qa-two' }]);
    const n0 = notes().length;
    writeUsage({ seven_day: win(94) });
    await settle(async () => (await quotaEvents('qa-one-a', 'quota-hold')).length && (await quotaEvents('qa-two-a', 'quota-hold')).length,
      'a quota-hold event per group');
    await ticks(2);
    await until(() => quotaNotes(n0).length === 1, 'the notification');
    await quiet();
    for (const n of ['qa-one-a', 'qa-two-a']) {
      const h = await quotaEvents(n, 'quota-hold');
      assert.equal(h.length, 1, 'one event in ' + n);
      assert.deepEqual(pick(h[0]), { engine: 'claude', window: 'seven_day', pct: 94, limit: 90 });
    }
    assert.equal(ofType(await events('qa-one-b'), 'quota-hold').length, 0, 'one voice per group');
    const lines = quotaNotes(n0);
    assert.equal(lines.length, 1);
    assert.ok(lines[0].includes('-message Claude weekly quota at 94%: switch subscription'), lines[0]);
    writeUsage({ seven_day: win(12) });
    await settle(async () => (await quotaEvents('qa-one-a', 'quota-open')).length && (await quotaEvents('qa-two-a', 'quota-open')).length,
      'a quota-open event per group');
    await ticks(2);
    await quiet();
    for (const n of ['qa-one-a', 'qa-two-a']) assert.equal((await quotaEvents(n, 'quota-open')).length, 1);
    assert.equal(quotaNotes(n0).length, 1, 'no notification for a reopen');
    assert.deepEqual(readGuard(), { claude: null, codex: null });
  } finally { unregister(names); await cleanQuota(); }
});

test('quota guard: an old reading during a hold sends no reopen event, but the gate opens after 2 hours', async () => {
  const root = makeRepo('q-old', { plans: queuePlans('one') });
  try {
    register([{ name: 'q-old', root, group: 'qa-old' }]);
    writeUsage({ seven_day: win(94) });
    await settle(async () => (await quotaEvents('q-old', 'quota-hold')).length, 'quota-hold');
    assert.deepEqual(await launchIn('q-old', ['one']), { ok: true });
    await inLineWith('q-old', 'one', (l) => WEEKLY94.test(l.reason || ''));
    writeUsage({ seven_day: win(94, { at: Date.now() - 30 * 60 * 1000 }) });
    await ticks(2);
    await quiet();
    assert.equal((await quotaEvents('q-old', 'quota-open')).length, 0);
    assert.equal(readGuard().claude, 'seven_day');
    assert.equal((await launchOf('q-old', 'one')).state, 'queued', 'a 30-minute-old reading still holds');
    writeUsage({ seven_day: win(94, { at: Date.now() - 3 * 3600 * 1000 }) });
    await settle(() => argsOf(root).length === 1, 'the start after 2 hours');
    await ticks(2);
    assert.equal((await quotaEvents('q-old', 'quota-open')).length, 0, 'an old reading proves nothing: no reopen event');
  } finally { unregister(['q-old']); await cleanQuota(); }
});

test('quota guard: a Waits for plan is held while the weekly window is high', async () => {
  const w = metWorld('qw');
  try {
    writeUsage({ seven_day: win(95) });
    register(w.entries);
    const row = await settle(async () => { const x = await plan('qw-web', 'met'); return x.slotWhy && x; }, 'slotWhy');
    assert.match(row.slotWhy, /^weekly quota 95% - no new runs/);
    await quiet();
    assert.deepEqual(argsOf(w.web), []);
    writeUsage({ seven_day: win(20) });
    await settle(() => argsOf(w.web).length === 1, 'the start after a low reading');
  } finally { unregister(w.entries.map((e) => e.name)); await cleanQuota(); }
});

test('quota guard: the 5-hour window holds with its own text, and opens after its reset', async () => {
  const root = makeRepo('q-five', { plans: queuePlans('one') });
  try {
    register([{ name: 'q-five', root, group: 'qa-five' }]);
    const resetsAt = Date.now() + 8000;
    writeUsage({ five_hour: win(97, { resetsAt }) });
    assert.deepEqual(await launchIn('q-five', ['one']), { ok: true });
    await inLineWith('q-five', 'one', (l) => /^5-hour quota 97% - no new runs; wait until /.test(l.reason || ''));
    await settle(async () => (await quotaEvents('q-five', 'quota-hold')).length, 'quota-hold');
    // a real-time rule: the window resets at resetsAt
    await new Promise((r) => setTimeout(r, Math.max(0, resetsAt - Date.now()) + 300));
    await settle(() => argsOf(root).length === 1, 'the start after the reset');
    await settle(async () => (await quotaEvents('q-five', 'quota-open')).length === 1, 'one quota-open');
  } finally { unregister(['q-five']); await cleanQuota(); }
});

test('quota guard: a held window that an OK API read removed counts as low, and its next crossing is a new event', async () => {
  const root = makeRepo('q-gone');
  try {
    register([{ name: 'q-gone', root, group: 'qa-gone' }]);
    writeGuard({ claude: 'five_hour', codex: null });
    const apiAt = Date.now();
    writeUsage({ seven_day: win(20) }, apiAt);
    await settle(async () => (await quotaEvents('q-gone', 'quota-open')).length === 1, 'quota-open');
    const n0 = notes().length;
    writeUsage({ five_hour: win(96), seven_day: win(20) }, apiAt);
    await settle(async () => (await quotaEvents('q-gone', 'quota-hold')).length === 1, 'a new quota-hold');
    await until(() => quotaNotes(n0).length === 1, 'a new notification');
    // no fresh API read (a failure or no login) and every window old: a missing window is not known low
    writeUsage({ seven_day: win(20, { at: Date.now() - 11 * 60 * 1000 }) });
    await ticks(2);
    await quiet();
    assert.equal((await quotaEvents('q-gone', 'quota-open')).length, 1, 'no second reopen');
    assert.equal(readGuard().claude, 'five_hour');
  } finally { unregister(['q-gone']); await cleanQuota(); }
});

test('quota guard: a fresh chat reading after an API failure is no proof of a removed window', async () => {
  const root = makeRepo('q-chat');
  try {
    register([{ name: 'q-chat', root, group: 'qa-chat' }]);
    writeGuard({ claude: 'five_hour', codex: null });
    writeUsage({ seven_day: win(20) }, Date.now() - 30 * 60 * 1000);
    await ticks(2);
    await quiet();
    assert.equal((await quotaEvents('q-chat', 'quota-open')).length, 0);
    assert.equal(readGuard().claude, 'five_hour');
  } finally { unregister(['q-chat']); await cleanQuota(); }
});

test('quota guard: readings of different ages follow the gate', async () => {
  const root = makeRepo('q-mixed', { plans: queuePlans('one') });
  const mixed = () => writeUsage({ seven_day: win(94, { at: Date.now() - 30 * 60 * 1000 }), five_hour: win(96) });
  try {
    register([{ name: 'q-mixed', root, group: 'qa-mixed' }]);
    writeGuard({ claude: 'seven_day', codex: null });
    mixed();
    assert.deepEqual(await launchIn('q-mixed', ['one']), { ok: true });
    await inLineWith('q-mixed', 'one', (l) => /^weekly quota 94%/.test(l.reason || ''));
    await ticks(2);
    await quiet();
    assert.deepEqual(ofType(await events('q-mixed'), 'quota-hold').concat(ofType(await events('q-mixed'), 'quota-open')), []);
    assert.equal(readGuard().claude, 'seven_day');
    // a first crossing on an old reading sends nothing either
    writeGuard({ claude: null, codex: null });
    mixed();
    await ticks(2);
    await quiet();
    assert.equal(ofType(await events('q-mixed'), 'quota-hold').length, 0);
    assert.equal(readGuard().claude, null);
  } finally { unregister(['q-mixed']); await cleanQuota(); }
});

test('quota guard: the owner raises the limit during a hold', async () => {
  const root = makeRepo('q-raise', { plans: queuePlans('one') });
  try {
    register([{ name: 'q-raise', root, group: 'qa-raise' }]);
    writeUsage({ seven_day: win(94) });
    await settle(async () => (await quotaEvents('q-raise', 'quota-hold')).length, 'quota-hold');
    assert.deepEqual(await launchIn('q-raise', ['one']), { ok: true });
    await inLineWith('q-raise', 'one', (l) => WEEKLY94.test(l.reason || ''));
    const raised = await postTo(port, '/api/launch-gate', { quotaPct: 95 });
    assert.deepEqual([raised.ok, raised.quotaPct], [true, 95]);
    await settle(async () => (await quotaEvents('q-raise', 'quota-open')).length === 1, 'quota-open');
    await settle(() => argsOf(root).length === 1, 'the start');
  } finally { unregister(['q-raise']); await cleanQuota(); }
});

test('quota guard: Settings — quotaPct is checked, saved and read back', async () => {
  const raw = (body) => fetch(`http://127.0.0.1:${port}/api/launch-gate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const plain = async () => (await fetch(`http://127.0.0.1:${port}/api/launch-gate`)).json();
  try {
    const before = (await plain()).maxRuns;
    assert.equal((await raw({ quotaPct: 85 })).status, 200);
    assert.deepEqual([(await plain()).quotaPct, (await plain()).maxRuns], [85, before]);
    for (const quotaPct of [49, 101, 90.5, null]) {
      const r = await raw({ quotaPct });
      assert.equal(r.status, 400, 'quotaPct ' + quotaPct);
      assert.deepEqual(await r.json(), { error: 'quotaPct must be 50 to 100' });
    }
    const both = await raw({ maxRuns: 3, quotaPct: 49 });
    assert.equal(both.status, 400);
    assert.equal((await plain()).maxRuns, before, 'a bad quotaPct saves no maxRuns');
    const none = await raw({});
    assert.equal(none.status, 400);
    assert.deepEqual(await none.json(), { error: 'maxRuns must be 1 to 50' });
  } finally { await cleanQuota(); }
});

test('quota guard: a Codex limit sends Codex steps to Claude, once per crossing', async () => {
  const ENGINE_SCRIPT = PIPE_SCRIPT + 'echo "$AUTO_PIPELINE_ENGINE_IMPLEMENT" >> "$(dirname "$0")/engine.log"\n';
  const a = makeRepo('qc-one', { plans: queuePlans('one'), script: ENGINE_SCRIPT });
  const b = makeRepo('qc-two');
  try {
    register([{ name: 'qc-one', root: a, group: 'qc-g1' }, { name: 'qc-two', root: b, group: 'qc-g2' }]);
    await setEngines({ implement: 'codex' });
    const n0 = notes().length;
    writeCodex(93);
    await settle(async () => (await quotaEvents('qc-one', 'quota-hold', 'codex')).length && (await quotaEvents('qc-two', 'quota-hold', 'codex')).length,
      'a Codex quota-hold per group');
    await ticks(2);
    await until(() => quotaNotes(n0, 'plans-quota-codex').length === 1, 'the Codex notification');
    await quiet();
    for (const n of ['qc-one', 'qc-two']) {
      const h = await quotaEvents(n, 'quota-hold', 'codex');
      assert.equal(h.length, 1);
      assert.deepEqual(pick(h[0]), { engine: 'codex', window: 'seven_day', pct: 93, limit: 90 });
    }
    const lines = quotaNotes(n0, 'plans-quota-codex');
    assert.equal(lines.length, 1);
    assert.ok(lines[0].includes('-message Codex weekly quota at 93%: Codex steps run on Claude'), lines[0]);
    assert.equal(quotaNotes(n0).length, 0, 'no Claude quota notification');
    assert.deepEqual(readGuard(), { claude: null, codex: 'seven_day' });
    const u = await usage();
    assert.equal(u.codexHold.window, 'seven_day');
    assert.equal(u.hold, null);
    // the gate stays open: the plan starts, with its Codex step on Claude
    assert.deepEqual(await launchIn('qc-one', ['one']), { ok: true });
    await settle(() => argsOf(a).length === 1, 'the start');
    const engineLog = path.join(a, '.claude', 'scripts', 'engine.log');
    await until(() => existsSync(engineLog), 'the engine log');
    assert.equal(readFileSync(engineLog, 'utf8').trim(), 'claude');
    writeCodex(20);
    await settle(async () => (await quotaEvents('qc-one', 'quota-open', 'codex')).length === 1, 'the Codex quota-open');
    await quiet();
    assert.equal(quotaNotes(n0, 'plans-quota-codex').length, 1, 'no notification for a reopen');
    // the Claude part keeps its state (an old weekly reading): the Codex part still runs
    writeGuard({ claude: 'seven_day', codex: null });
    writeUsage({ seven_day: win(94, { at: Date.now() - 30 * 60 * 1000 }) });
    writeCodex(93);
    await settle(async () => (await quotaEvents('qc-one', 'quota-hold', 'codex')).length === 2, 'a second Codex quota-hold');
    assert.equal(readGuard().claude, 'seven_day');
  } finally { unregister(['qc-one', 'qc-two']); await cleanQuota(); }
});

test('quota guard: the owner raises the limit during a Codex hold with an old Codex reading', async () => {
  const root = makeRepo('qc-raise');
  try {
    register([{ name: 'qc-raise', root, group: 'qc-raise' }]);
    await setEngines({ implement: 'codex' });
    // the held steps run on Claude, so the Codex reading gets old: a raised limit still reopens the Codex steps
    writeGuard({ claude: null, codex: 'seven_day' });
    writeCodex(93);
    const old = new Date(Date.now() - 60 * 60 * 1000);
    const dir = path.join(home, '.codex', 'sessions', '2026', '12', '12');
    utimesSync(path.join(dir, 'rollout-test.jsonl'), old, old);
    const raised = await postTo(port, '/api/launch-gate', { quotaPct: 95 });
    assert.deepEqual([raised.ok, raised.quotaPct], [true, 95]);
    await settle(async () => (await quotaEvents('qc-raise', 'quota-open', 'codex')).length === 1, 'the Codex quota-open');
    assert.equal(readGuard().codex, null);
  } finally { unregister(['qc-raise']); await cleanQuota(); }
});

test('quota guard: no Codex hold while every step runs on Claude', async () => {
  const root = makeRepo('qc-none');
  try {
    register([{ name: 'qc-none', root, group: 'qc-none' }]);
    const n0 = notes().length;
    writeCodex(93);
    await ticks(2);
    await quiet();
    assert.equal(ofType(await events('qc-none'), 'quota-hold').length, 0);
    assert.equal(quotaNotes(n0, 'plans-quota-codex').length, 0);
    assert.equal((await usage()).codexHold, null);
    writeGuard({ claude: null, codex: 'seven_day' });
    await settle(() => readGuard().codex === null, 'the guard clears codex');
    assert.equal(ofType(await events('qc-none'), 'quota-open').length, 0, 'cleared with no event');
  } finally { unregister(['qc-none']); await cleanQuota(); }
});

test('quota guard: Claude and Codex holds at the same time', async () => {
  const root = makeRepo('qb-both', { plans: queuePlans('one') });
  try {
    register([{ name: 'qb-both', root, group: 'qb-both' }]);
    await setEngines({ implement: 'codex' });
    const n0 = notes().length;
    writeUsage({ seven_day: win(94) });
    writeCodex(93);
    await settle(async () => (await quotaEvents('qb-both', 'quota-hold')).length && (await quotaEvents('qb-both', 'quota-hold', 'codex')).length,
      'a quota-hold per engine');
    await until(() => quotaNotes(n0).length === 1 && quotaNotes(n0, 'plans-quota-codex').length === 1, 'two notifications');
    assert.deepEqual(await launchIn('qb-both', ['one']), { ok: true });
    await inLineWith('qb-both', 'one', (l) => WEEKLY94.test(l.reason || ''));
    const u = await usage();
    assert.equal(u.hold.window, 'seven_day');
    assert.equal(u.codexHold.window, 'seven_day');
    await ticks(2);
    await quiet();
    assert.equal((await quotaEvents('qb-both', 'quota-hold')).length, 1);
    assert.equal((await quotaEvents('qb-both', 'quota-hold', 'codex')).length, 1);
  } finally { unregister(['qb-both']); await cleanQuota(); }
});

test('quota guard: a run names the limit that stopped or changed it', async () => {
  const root = makeRepo('q-limit', { plans: { a: '# Plan: a\n' }, script: RUNNING_SCRIPT });
  const runs = path.join(root, '.plans', 'auto-runs');
  const write = (status, lines = '') => writeFileSync(path.join(runs, 'a.md'),
    '# Auto-run: a\n\n## Status: ' + status + '\n\n## Timeline\n\n- 2026-12-12 21:30 — pipeline session started\n' + lines);
  const LIMIT = 'Codex limit: implement moved to Claude; stopped by the Claude weekly limit';
  try {
    write('RUNNING');
    register([{ name: 'q-limit', root }]);
    await settle(() => watchJson('q-limit')?.outcomes, 'the first tick');
    writeFileSync(path.join(runs, 'a.log'), [
      { type: 'system', subtype: 'init', session_id: 's1' },
      { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'seven_day' } },
      { type: 'result', subtype: 'error_during_execution', is_error: true, result: 'stopped' },
    ].map((o) => JSON.stringify(o)).join('\n') + '\n');
    write('FAILED: implement', '- 2026-12-12 21:40 — implement engine: codex → claude (quota or rate limit)\n');
    const ev = await settle(async () => ofType(await events('q-limit'), 'run-outcome').find((e) => e.slug === 'a' && e.outcome === 'failed'),
      'the failed run-outcome');
    assert.equal(ev.limit, LIMIT);
    assert.equal((await plan('q-limit', 'a')).run.limit, LIMIT);
  } finally { unregister(['q-limit']); await cleanQuota(); }
});

test('quota guard: /api/usage gives the hold', async () => {
  try {
    assert.equal((await usage()).hold, null, 'no reading, no hold');
    writeUsage({ seven_day: win(93) });
    const u = await usage();
    assert.equal(u.hold.window, 'seven_day');
    assert.equal(u.hold.pct, 93);
  } finally { await cleanQuota(); }
});
