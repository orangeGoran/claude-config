// Unit tests of apps/dashboard/features/launch/group-share.js: the pure rules of the slot shares.
//
//   node --test apps/dashboard/features/launch/group-share.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { START_WEIGHTS, groupList, shareSlots, rowReady, shareTurn, shareBlock, shareText, nextHolds } from './group-share.js';

const groupsOf = (...pairs) => pairs.map(([group, weight]) => ({ group, weight }));
/** An object with no prototype from pairs, as gate.mjs makes it. */
const bare = (...pairs) => { const o = Object.create(null); for (const [k, v] of pairs) o[k] = v; return o; };
const slotList = (groups, max) => { const s = shareSlots(groups, max); return groups.map((g) => s[g.group]); };
/** A share picture: each row is `[group, weight, running, ready keys]`. */
const shareOf = (max, rows, skip = []) => {
  const groups = groupsOf(...rows);
  return { groups, slots: shareSlots(groups, max), running: bare(...rows.map((r) => [r[0], r[2]])), ready: bare(...rows.map((r) => [r[0], r[3] || []])), skip };
};
const proj = (group, over = {}) => ({ name: 'p-' + (group || 'none'), group, hasPipeline: true, ...over });

test('shareSlots: the weights divide the limit with the largest remainder, and a tie goes to the earlier group', () => {
  const w = groupsOf(['acme', 6], ['beta', 2], ['gamma', 2]);
  assert.deepEqual(slotList(w, 10), [6, 2, 2]);
  assert.deepEqual(slotList(w, 5), [3, 1, 1]);
  assert.deepEqual(slotList(w, 1), [1, 0, 0]);
  const same = groupsOf(['acme', 1], ['beta', 1], ['gamma', 1]);
  assert.deepEqual(slotList(same, 4), [2, 1, 1]);
  assert.deepEqual(slotList(same, 5), [2, 2, 1]);
  assert.deepEqual(slotList(groupsOf(['acme', 0], ['beta', 0]), 10), [0, 0]);
  assert.deepEqual(slotList([], 10), []);
});

test('shareSlots: the slots add up to the limit for each limit from 1 to 50', () => {
  for (const weights of [[6, 2, 2], [1, 1, 1], [100, 1, 33, 7], [0, 5]]) {
    const g = weights.map((weight, i) => ({ group: 'g' + i, weight }));
    for (let max = 1; max <= 50; max++) assert.equal(slotList(g, max).reduce((a, b) => a + b, 0), max, weights + ' at ' + max);
  }
});

test('the group names constructor and __proto__ work as every other name', () => {
  const s = shareOf(4, [['constructor', 1, 2, []], ['__proto__', 1, 0, ['p/x']]]);
  assert.equal(s.slots['constructor'], 2);
  assert.equal(s.slots['__proto__'], 2);
  assert.equal(shareTurn(s), '__proto__');
  assert.equal(shareBlock(s, 'constructor').group, '__proto__');
  const first = nextHolds(null, s, { open: true, now: 1000, holdMs: 100 });
  assert.deepEqual([...first.holds.keys()], ['__proto__']);
  assert.deepEqual(nextHolds(first.holds, s, { open: true, now: 1100, holdMs: 100 }).skip, ['__proto__']);
  assert.equal(shareTurn(shareOf(4, [['constructor', 1, 0, []], ['__proto__', 1, 0, []]])), null);
});

test('groupList: with no file the order and the start weights follow the registry', () => {
  assert.deepEqual(START_WEIGHTS, [6, 2, 2]);
  const ps = [proj('acme'), proj('acme', { name: 'acme-2' }), proj('beta'), proj('gamma'), proj('delta')];
  assert.deepEqual(groupList(null, ps), groupsOf(['acme', 6], ['beta', 2], ['gamma', 2], ['delta', 0]));
  // a new first group and a renamed group get the weight of their place
  assert.deepEqual(groupList(null, [proj('new'), proj('acme'), proj('beta2')]), groupsOf(['new', 6], ['acme', 2], ['beta2', 2]));
  // a group with only generic launchers is not in the list
  assert.deepEqual(groupList(null, [proj('tools', { hasPipeline: false }), proj('acme')]), groupsOf(['acme', 6]));
});

test('groupList: a saved list decides the order and the weights', () => {
  const ps = [proj('acme'), proj('beta'), proj('new')];
  assert.deepEqual(groupList(groupsOf(['beta', 5], ['gone', 9], ['acme', 1]), ps), groupsOf(['beta', 5], ['acme', 1], ['new', 0]));
  assert.deepEqual(groupList([], ps), groupsOf(['acme', 0], ['beta', 0], ['new', 0]));
  for (const bad of [-1, 101, 1.5, '4', null, undefined])
    assert.deepEqual(groupList([{ group: 'acme', weight: bad }], [proj('acme')]), groupsOf(['acme', 0]), String(bad));
  // a bad entry is left out, and the first entry of a group counts
  assert.deepEqual(groupList([null, { weight: 3 }, { group: 'beta', weight: 4 }, { group: 'beta', weight: 9 }], [proj('beta')]), groupsOf(['beta', 4]));
});

test('groupList: "no group" is last, and only there when a project has no group', () => {
  const ps = [proj(undefined), proj('acme'), proj('beta')];
  assert.deepEqual(groupList(null, ps), groupsOf(['acme', 6], ['beta', 2], ['', 0]));
  assert.deepEqual(groupList(groupsOf(['', 3], ['beta', 1]), ps), groupsOf(['beta', 1], ['acme', 0], ['', 3]));
  assert.deepEqual(groupList(groupsOf(['', 3], ['beta', 1]), [proj('beta')]), groupsOf(['beta', 1]));
});

test('rowReady: one true case for each way a plan starts by itself', () => {
  const none = { paused: new Set(), due: new Set(), originHeld: new Set() }, key = 'demo/a';
  const met = [{ met: true }, { met: true }];
  assert.equal(rowReady({ key, launch: { state: 'queued', held: null } }, none), true, 'in line');
  assert.equal(rowReady({ key, go: { held: null } }, none), true, 'go plan');
  assert.equal(rowReady({ key, waits: met, status: 'ready' }, none), true, 'met waits');
  assert.equal(rowReady({ key, worktree: true, run: {} }, { ...none, paused: new Set([key]) }), true, 'Pause all');
  assert.equal(rowReady({ key, worktree: true, archived: true }, { ...none, paused: new Set([key]) }), true, 'Pause all, plan in done/');
  assert.equal(rowReady({ key, worktree: true, run: {} }, { ...none, due: new Set([key]) }), true, 'due auto-resume');
});

test('rowReady: false for each hold', () => {
  const none = { paused: new Set(), due: new Set(), originHeld: new Set() }, key = 'demo/a', met = [{ met: true }];
  const queued = { key, launch: { state: 'queued' } }, waits = { key, waits: met };
  assert.equal(rowReady({ key }, none), false, 'nothing starts it');
  for (const over of [{ live: true }, { hold: true }, { chatting: true }, { chatWaits: 1 }, { archived: true }, { master: true }])
    assert.equal(rowReady({ ...queued, ...over }, none), false, JSON.stringify(over));
  assert.equal(rowReady({ key, launch: { state: 'queued', held: 'the plan waits for the PO' } }, none), false, 'held in line');
  for (const over of [{ launch: { state: 'starting' } }, { launch: { state: 'failed' } }, { run: {} }, { worktree: true },
    { status: 'parked' }, { status: 'proposed' }, { autoStarted: true }, { sprintPaused: true }, { sprintUnconfirmed: true },
    { sprintBaseHold: 'x' }, { sprintMergeWait: 'x' }, { pushWait: 'x' }, { waits: [] }, { waits: [{ met: true }, { met: false }] }])
    assert.equal(rowReady({ ...waits, ...over }, none), false, JSON.stringify(over));
  assert.equal(rowReady({ key, go: { held: 'waits for the PO' } }, none), false, 'held go plan');
  assert.equal(rowReady({ key, go: {}, sprintMergeWait: 'x' }, none), false, 'go plan before the merge');
  // the origin copy holds an automatic start only: a plan in line has its own check
  const origin = { ...none, originHeld: new Set([key]) };
  assert.equal(rowReady(waits, origin), false, 'met waits, held by the origin copy');
  assert.equal(rowReady({ key, go: { held: null } }, origin), false, 'go plan, held by the origin copy');
  assert.equal(rowReady(queued, origin), true, 'in line');
  // a run to resume needs its worktree, and a hold holds it too
  for (const set of ['paused', 'due']) {
    const sets = { ...none, [set]: new Set([key]) };
    assert.equal(rowReady({ key, run: {} }, sets), false, set + ' with no worktree');
    for (const over of [{ live: true }, { hold: true }, { chatting: true }, { launch: { state: 'starting' } }])
      assert.equal(rowReady({ key, run: {}, worktree: true, ...over }, sets), false, set + JSON.stringify(over));
  }
  assert.equal(rowReady({ key, worktree: true, archived: true }, { ...none, due: new Set([key]) }), false, 'due, plan in done/');
});

test('shareTurn and shareBlock: a ready group below its share goes before an earlier group at its share', () => {
  const s = shareOf(10, [['acme', 6, 9, ['a/1']], ['beta', 2, 0, ['b/1']], ['gamma', 2, 1, ['g/1']]]);
  assert.equal(shareTurn(s), 'beta');
  assert.deepEqual(shareBlock(s, 'acme'), { group: 'beta', used: 0, slots: 2, lent: false });
  assert.equal(shareBlock(s, 'beta'), null);
  // two groups below their share go in the order
  assert.equal(shareBlock(s, 'gamma').group, 'beta');
  // an earlier group with 0 slots waits for a group below its share
  const zero = shareOf(2, [['gamma', 0, 0, ['g/1']], ['beta', 1, 0, ['b/1']]]);
  assert.equal(shareTurn(zero), 'beta');
  assert.equal(shareBlock(zero, 'gamma').lent, false);
});

test('shareTurn and shareBlock: a free slot is lent to the first ready group when none is below its share', () => {
  const s = shareOf(4, [['acme', 1, 2, ['a/1']], ['beta', 1, 2, ['b/1']], ['', 0, 0, ['n/1']]]);
  assert.equal(shareTurn(s), 'acme');
  assert.equal(shareBlock(s, 'acme'), null);
  assert.deepEqual(shareBlock(s, 'beta'), { group: 'acme', used: 2, slots: 2, lent: true });
  const zero = shareOf(4, [['acme', 0, 0, ['a/1']], ['beta', 0, 0, ['b/1']]]);
  assert.equal(shareTurn(zero), 'acme');
  assert.deepEqual(shareBlock(zero, 'beta'), { group: 'acme', used: 0, slots: 0, lent: true });
});

test('shareBlock: a group alone is never blocked, a group that is not ready blocks nobody, an unknown group is free', () => {
  const s = shareOf(10, [['acme', 6, 10, ['a/1']], ['beta', 2, 0, []], ['', 2, 0, []]]);
  assert.equal(shareBlock(s, 'acme'), null);
  assert.equal(shareBlock(s, 'other'), null);
  assert.equal(shareTurn(shareOf(10, [['acme', 6, 0, []]])), null);
  // the group with no name can have the turn
  const noName = shareOf(2, [['acme', 1, 1, ['a/1']], ['', 1, 0, ['n/1']]]);
  assert.equal(shareTurn(noName), '');
  assert.equal(shareBlock(noName, 'acme').group, '');
  // a group that asks counts as ready, also when its rows do not show it
  assert.equal(shareBlock(s, 'beta'), null);
});

test('shareText: the three texts', () => {
  assert.equal(shareText({ group: 'beta', used: 0, slots: 2, lent: false }), 'waits for beta: 0 of its 2 slots are in use (slot shares)');
  assert.equal(shareText({ group: 'acme', used: 6, slots: 6, lent: true }), 'waits for acme: it is before this group in the group order (slot shares)');
  assert.equal(shareText({ group: '', used: 0, slots: 1, lent: false }), 'waits for projects with no group: 0 of its 1 slots are in use (slot shares)');
});

const HOLD = 1000;
/** Runs one check after another; each step is `[now, share, open]`. Gives the last result. */
const checks = (...steps) => steps.reduce((r, [now, share, open = true]) => nextHolds(r.holds, share, { open, now, holdMs: HOLD }), { holds: null, skip: [] });

test('nextHolds: a turn with no start for the hold time skips the group, and the next group gets the turn', () => {
  const s = shareOf(4, [['acme', 1, 2, ['a/1']], ['beta', 1, 0, ['b/1']]]);
  assert.deepEqual(checks([0, s], [HOLD - 1, s]).skip, []);
  const r = checks([0, s], [HOLD, s]);
  assert.deepEqual(r.skip, ['beta']);
  assert.deepEqual([...r.holds.keys()].sort(), ['acme', 'beta']);
  const skipped = { ...s, skip: r.skip };
  assert.equal(shareTurn(skipped), 'acme');
  assert.equal(shareBlock(skipped, 'acme'), null);
  // the skipped group itself is not blocked when it asks
  assert.equal(shareBlock(skipped, 'beta'), null);
});

test('nextHolds: a start or a changed ready list ends the skip; a run that ends does not', () => {
  const s = shareOf(4, [['acme', 1, 2, ['a/1']], ['beta', 1, 1, ['b/1']]]);
  const started = shareOf(4, [['acme', 1, 2, ['a/1']], ['beta', 1, 2, ['b/1']]]);
  const changed = shareOf(4, [['acme', 1, 2, ['a/1']], ['beta', 1, 1, ['b/1', 'b/2']]]);
  const ended = shareOf(4,[['acme', 1, 2, ['a/1']], ['beta', 1, 0, ['b/1']]]);
  assert.deepEqual(checks([0, s], [HOLD, s], [HOLD + 1, s]).skip, ['beta']);
  assert.deepEqual(checks([0, s], [HOLD, s], [HOLD + 1, started]).skip, []);
  assert.deepEqual(checks([0, s], [HOLD, s], [HOLD + 1, changed]).skip, []);
  assert.deepEqual(checks([0, s], [HOLD, s], [HOLD + 1, ended]).skip, ['beta']);
  // the lower number of runs is kept: the next start of beta ends the skip
  assert.deepEqual(checks([0, s], [HOLD, s], [HOLD + 1, ended], [HOLD + 2, s]).skip, []);
});

test('nextHolds: a closed gate starts the time again, but does not end a skip', () => {
  const s = shareOf(4, [['acme', 1, 2, ['a/1']], ['beta', 1, 0, ['b/1']]]);
  assert.deepEqual(checks([0, s], [500, s, false], [HOLD, s], [HOLD + 999, s]).skip, []);
  assert.deepEqual(checks([0, s], [500, s, false], [HOLD, s], [2 * HOLD, s]).skip, ['beta']);
  assert.deepEqual(checks([0, s], [HOLD, s], [HOLD + 1, s, false]).skip, ['beta']);
  assert.equal(checks([0, s, false]).holds.size, 0);
});

test('nextHolds: a turn that went to another group starts the time of the first group again', () => {
  const beta = shareOf(4, [['acme', 1, 2, ['a/1']], ['beta', 1, 0, ['b/1']]]);
  const acme = shareOf(4, [['acme', 1, 1, ['a/1']], ['beta', 1, 0, ['b/1']]]);
  const r = checks([0, beta], [100, acme], [100 + 2 * HOLD, acme]);
  assert.deepEqual(r.skip, ['acme']);
  const quick = checks([0, beta], [100, acme], [900, acme], [HOLD + 50, beta]);
  assert.deepEqual(quick.skip, [], 'beta had its first turn a hold time ago, but not all the time');
  assert.equal(quick.holds.get('beta').since, HOLD + 50);
  // acme had the turn for longer than the hold time, then beta again
  const long = nextHolds(checks([0, beta], [100, acme], [900, acme], [1099, acme]).holds, beta, { open: true, now: 1200, holdMs: HOLD });
  assert.ok(!long.skip.includes('beta'));
});
