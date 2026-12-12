// Unit tests of apps/dashboard/core/launch-gate.mjs, the pure helpers of the launch queue.
//
//   node --test apps/dashboard/test/launch-gate.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseMemoryFree, gateCheck, queueOrder, itemAction, dropReason, gateText } from '../../core/launch-gate.mjs';

test('launch-gate.mjs has no imports: pure helpers', () => {
  const src = readFileSync(new URL('../../core/launch-gate.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
});

test('parseMemoryFree: reads the free percentage line', () => {
  const out = 'The system has 1000000000 (244140 pages with a page size of 4096).\n\nSystem-wide memory free percentage: 65%\n';
  assert.equal(parseMemoryFree(out), 65);
  assert.equal(parseMemoryFree('Pages free: 1234.\n'), null);
  assert.equal(parseMemoryFree(''), null);
  assert.equal(parseMemoryFree(undefined), null);
});

const NOW = Date.parse('2026-11-30T12:00:00Z');
const calm = { running: 2, maxRuns: 6, load: 3, cores: 14, memFree: 70, minFreePct: 20, lastStartAt: NOW - 60000, gapMs: 30000, now: NOW };

test('gateCheck: open when every check passes', () => {
  assert.deepEqual(gateCheck(calm), { open: true, reason: null });
});

test('gateCheck: each hold alone gives its exact reason', () => {
  assert.deepEqual(gateCheck({ ...calm, running: 6 }), { open: false, reason: 'runs 6/6' });
  assert.deepEqual(gateCheck({ ...calm, load: 15.2 }), { open: false, reason: 'CPU load 15.2/14' });
  assert.deepEqual(gateCheck({ ...calm, load: 14 }), { open: false, reason: 'CPU load 14.0/14' });
  assert.deepEqual(gateCheck({ ...calm, memFree: 18 }), { open: false, reason: 'memory 18% free' });
  assert.deepEqual(gateCheck({ ...calm, memFree: 20 }), { open: false, reason: 'memory 20% free' });
  assert.deepEqual(gateCheck({ ...calm, lastStartAt: NOW - 18000 }), { open: false, reason: 'next start in 12 s' });
});

test('gateCheck: the first failed check wins (runs before load)', () => {
  assert.equal(gateCheck({ ...calm, running: 7, load: 30, memFree: 5, lastStartAt: NOW }).reason, 'runs 7/6');
  assert.equal(gateCheck({ ...calm, load: 30, memFree: 5 }).reason, 'CPU load 30.0/14');
});

test('gateCheck: the load is compared with the test core budget; with no budget, with the cores', () => {
  assert.deepEqual(gateCheck({ ...calm, load: 11, cores: 14, budget: 10 }), { open: false, reason: 'CPU load 11.0/10' });
  assert.deepEqual(gateCheck({ ...calm, load: 10, cores: 14, budget: 10 }), { open: false, reason: 'CPU load 10.0/10' });
  assert.deepEqual(gateCheck({ ...calm, load: 9.9, cores: 14, budget: 10 }), { open: true, reason: null });
  assert.deepEqual(gateCheck({ ...calm, load: 15.2, budget: undefined }), { open: false, reason: 'CPU load 15.2/14' });
});

test('gateCheck: a null memFree skips the memory check; a lastStartAt in the future counts as 0', () => {
  assert.equal(gateCheck({ ...calm, memFree: null }).open, true);
  assert.equal(gateCheck({ ...calm, lastStartAt: NOW + 3600000 }).open, true);
});

test('gateCheck: an unknown load (Infinity) holds', () => {
  assert.deepEqual(gateCheck({ ...calm, load: Infinity, cores: 1, memFree: null }), { open: false, reason: 'CPU load Infinity/1' });
});

const item = (o) => ({ id: '0123456789abcdef', project: 'demo', slug: 'one', mode: 'pr', at: '2026-11-30T12:00:00.000Z', ...o });

test('queueOrder: sorts by at, then project, then slug', () => {
  const a = item({ slug: 'b', at: '2026-11-30T12:00:00.002Z' });
  const b = item({ slug: 'z', at: '2026-11-30T12:00:00.001Z' });
  const c = item({ project: 'alpha', slug: 'y', at: '2026-11-30T12:00:00.001Z' });
  const d = item({ project: 'alpha', slug: 'x', at: '2026-11-30T12:00:00.001Z' });
  assert.deepEqual(queueOrder([a, b, c, d]).map((i) => i.project + '/' + i.slug), ['alpha/x', 'alpha/y', 'demo/z', 'demo/b']);
});

test('queueOrder: drops items with a bad shape', () => {
  const good = item();
  const out = queueOrder([
    good,
    item({ id: 'xyz' }), item({ id: undefined }),
    item({ project: '../x' }), item({ project: 5 }),
    item({ slug: 'a/b' }), item({ slug: '' }),
    item({ at: 'not a date' }), item({ at: undefined }),
    null, 'text',
  ]);
  assert.deepEqual(out, [good]);
  assert.deepEqual(queueOrder(undefined), []);
});

const plan = (o) => ({ slug: 'one', archived: false, status: null, live: false, worktree: false, running: false, run: null, ...o });
const PEND = 10 * 60 * 1000;

test('itemAction: plans that can never start are dropped', () => {
  assert.equal(itemAction(item(), null, null, NOW, PEND, false), 'drop');
  assert.equal(itemAction(item(), plan({ archived: true }), null, NOW, PEND, false), 'drop');
  assert.equal(itemAction(item(), plan({ status: 'proposed' }), null, NOW, PEND, false), 'drop');
  assert.equal(itemAction(item(), plan({ live: true }), null, NOW, PEND, false), 'drop');
  assert.equal(itemAction(item(), plan({ worktree: true }), null, NOW, PEND, false), 'drop');
  assert.equal(itemAction(item(), plan({ running: true }), null, NOW, PEND, false), 'drop');
});

test('dropReason: names each drop case', () => {
  assert.equal(dropReason(null), 'no plan');
  assert.equal(dropReason(plan({ archived: true })), 'the plan is done');
  assert.equal(dropReason(plan({ status: 'proposed' })), 'the plan is proposed');
  assert.equal(dropReason(plan({ live: true })), 'a run is live');
  assert.equal(dropReason(plan({ worktree: true })), 'the plan has a worktree');
  assert.equal(dropReason(plan({ running: true })), 'the plan is running');
});

test('itemAction: a parked plan and a cleaned plan start', () => {
  assert.equal(itemAction(item(), plan({ status: 'parked' }), null, NOW, PEND, false), 'start');
  assert.equal(itemAction(item(), plan({ run: { outcome: 'done', status: 'CLEANED — worktree removed' } }), null, NOW, PEND, false), 'start');
  assert.equal(itemAction(item(), plan(), null, NOW, PEND, false), 'start');
  assert.equal(itemAction(item(), plan(), { busy: false, bg: 0, waits: 0 }, NOW, PEND, false), 'start');
});

test('itemAction: a fresh mark and a busy chat wait', () => {
  assert.equal(itemAction(item({ startedAt: NOW - 60000 }), plan(), null, NOW, PEND, false), 'wait');
  assert.equal(itemAction(item(), plan(), { busy: true, bg: 0, waits: 0 }, NOW, PEND, false), 'wait');
  assert.equal(itemAction(item(), plan(), { busy: false, bg: 2, waits: 0 }, NOW, PEND, false), 'wait');
  assert.equal(itemAction(item(), plan(), { busy: false, bg: 0, waits: 1 }, NOW, PEND, false), 'wait');
});

test('itemAction: an old mark retries, or waits while its launcher lives, or drops with a worktree', () => {
  const old = item({ startedAt: NOW - 11 * 60 * 1000 });
  assert.equal(itemAction(old, plan(), null, NOW, PEND, false), 'retry');
  assert.equal(itemAction(old, plan(), null, NOW, PEND, true), 'wait');
  assert.equal(itemAction(old, plan({ worktree: true }), null, NOW, PEND, false), 'drop');
});

test('itemAction: a marked item whose plan has a report from after the mark did start; an older report does not count', () => {
  const mark = NOW - 11 * 60 * 1000;
  const finished = { run: { outcome: 'needs-you', status: 'PR OPEN' } };
  // the run ended and its worktree is gone: without this check it would retry after pendingMs
  assert.equal(itemAction(item({ startedAt: mark }), plan({ ...finished, reportAt: mark + 5000 }), null, NOW, PEND, false), 'drop');
  assert.equal(itemAction(item({ startedAt: NOW - 60000 }), plan({ ...finished, reportAt: NOW - 1000 }), null, NOW, PEND, false), 'drop');
  assert.equal(itemAction(item({ startedAt: mark }), plan({ ...finished, reportAt: mark - 1 }), null, NOW, PEND, false), 'retry');
  // an unmarked item with an old report starts, as ▶ Launch does
  assert.equal(itemAction(item(), plan({ ...finished, reportAt: NOW - 1000 }), null, NOW, PEND, false), 'start');
  assert.equal(dropReason(plan({ ...finished, reportAt: mark + 5000 })), 'the plan has a run report from this start');
});

const HOLD = '2026-12-07T12:00:00Z';

test('itemAction: a held unmarked item waits; a held marked item past pendingMs retries; a held plan with a worktree drops', () => {
  assert.equal(itemAction(item(), plan({ hold: HOLD }), null, NOW, PEND, false), 'wait');
  assert.equal(itemAction(item(), plan({ hold: HOLD, status: 'parked' }), null, NOW, PEND, false), 'wait');
  assert.equal(itemAction(item({ startedAt: NOW - 11 * 60 * 1000 }), plan({ hold: HOLD }), null, NOW, PEND, false), 'retry');
  assert.equal(itemAction(item(), plan({ hold: HOLD, worktree: true }), null, NOW, PEND, false), 'drop');
  assert.equal(itemAction(item(), plan({ hold: null }), null, NOW, PEND, false), 'start');
});

test('gateText: null for no gate and an open gate', () => {
  assert.equal(gateText(null), null);
  assert.equal(gateText(undefined), null);
  assert.equal(gateText({ open: true, reason: null, running: 1, maxRuns: 3, load: 1, cores: 8, memFree: 50 }), null);
});

test('gateText: all slots in use gives the full text', () => {
  assert.equal(gateText({ open: false, reason: 'runs 3/3', running: 3, maxRuns: 3, load: 4.12, cores: 14, memFree: 42 }),
    'all run slots are in use (run slots 3/3, CPU load 4.1/14, memory 42% free)');
});

test('gateText: a null memFree leaves the memory part out; another reason is the lead', () => {
  assert.equal(gateText({ open: false, reason: 'CPU load 20.0/8', running: 0, maxRuns: 3, load: 20, cores: 8, memFree: null }),
    'CPU load 20.0/8 (run slots 0/3, CPU load 20.0/8)');
  assert.equal(gateText({ open: false, reason: 'next start in 12 s', running: 1, maxRuns: 3, load: 2, cores: 8, memFree: 60 }),
    'next start in 12 s (run slots 1/3, CPU load 2.0/8, memory 60% free)');
});

test('gateText: the load shows against the budget when the gate has one', () => {
  assert.equal(gateText({ open: false, reason: 'CPU load 11.0/10', running: 1, maxRuns: 6, load: 11, cores: 14, budget: 10, memFree: 40 }),
    'CPU load 11.0/10 (run slots 1/6, CPU load 11.0/10, memory 40% free)');
});
