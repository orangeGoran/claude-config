// Unit tests of apps/dashboard/features/test-line/branch-suite-core.mjs, the pure helpers of the branch suites.
//
//   node --test apps/dashboard/features/test-line/branch-suite-core.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suiteTreeName, dueBranch, failedFiles, suiteCounts, installKey, noteChange, isMarkLine, mergeBackVerdict, suiteHoldText, freeWorkers, startKind } from './branch-suite-core.mjs';
import { installKey as coreInstallKey } from '../../core/install-step.mjs';

const MIN = 60000;

test('freeWorkers: not off, polling or seenAt < 60 s, held 0, a Mac (darwin or empty os); a non-array gives []', () => {
  const now = 10 * 3600000;
  const w = (o) => ({ name: 'mini-test', budget: 6, os: 'darwin', polling: true, held: 0, seenAt: now, off: false, ...o });
  assert.deepEqual(freeWorkers([w()], now), ['mini-test'], 'polling, held 0, darwin');
  assert.deepEqual(freeWorkers([w({ held: 6 })], now), [], 'held 6');
  assert.deepEqual(freeWorkers([w({ held: 1 })], now), [], 'held 1');
  assert.deepEqual(freeWorkers([w({ polling: false, seenAt: now - 30000 })], now), ['mini-test'], 'seen 30 s ago');
  assert.deepEqual(freeWorkers([w({ polling: false, seenAt: now - 61000 })], now), [], 'seen 61 s ago');
  const { seenAt: _, ...noSeenAt } = w({ polling: false });
  assert.deepEqual(freeWorkers([{ ...noSeenAt, seen: now }], now), [], 'only the old seen field, no poll');
  assert.deepEqual(freeWorkers([w({ off: true })], now), [], 'off, polling, held 0');
  assert.deepEqual(freeWorkers([w({ os: 'linux' })], now), [], 'linux');
  assert.deepEqual(freeWorkers([w({ os: '' })], now), ['mini-test'], 'empty os');
  assert.deepEqual(freeWorkers([w(), w({ name: 'pc-test', os: 'linux' })], now), ['mini-test'], 'only the Mac of two');
  for (const x of [null, undefined, {}, 'mini-test']) assert.deepEqual(freeWorkers(x, now), [], String(x));
});

test('startKind: local first, spill only with test workers, a free worker and no spill job, else null', () => {
  const k = (o) => startKind({ testWorkers: false, free: 0, localBusy: false, lineBusy: false, spillBusy: false, tick: true, ...o });
  assert.equal(k({}), 'local', 'no local job, an empty line');
  const spill = { tick: true, lineBusy: true, testWorkers: true, free: 1, spillBusy: false };
  assert.equal(k(spill), 'spill', 'a busy line, test workers, a free worker');
  assert.equal(k({ ...spill, testWorkers: false }), null, 'no test workers');
  assert.equal(k({ ...spill, free: 0 }), null, 'no free worker');
  assert.equal(k({ ...spill, spillBusy: true }), null, 'a spill job runs');
  assert.equal(k({ tick: false, lineBusy: true }), 'local', 'Run now with a busy line and no local job');
  assert.equal(k({ ...spill, lineBusy: false, localBusy: true }), 'spill', 'a local job runs');
  assert.equal(k({ tick: false, localBusy: true }), null, 'Run now while a local job runs, no test workers');
});

test('mergeBackVerdict: green, flaky and skipped of the tip pass; red of the tip is red; all else runs', () => {
  const C = 'c'.repeat(40), A = 'a'.repeat(40);
  for (const result of ['green', 'flaky', 'skipped']) assert.deepEqual(mergeBackVerdict({ tip: C, result }, C), { pass: true }, result);
  const failed = [{ file: 'test/a.test.mjs', line: 3 }];
  assert.deepEqual(mergeBackVerdict({ tip: C, result: 'red', failed, reason: 'r1' }, C), { red: true, failed, reason: 'r1' });
  assert.deepEqual(mergeBackVerdict({ tip: C, result: 'red' }, C), { red: true, failed: [], reason: null });
  assert.deepEqual(mergeBackVerdict({ tip: A, result: 'red', failed }, C), { run: true }, 'red of another tip');
  assert.deepEqual(mergeBackVerdict({ tip: A, result: 'green' }, C), { run: true }, 'green of another tip');
  assert.deepEqual(mergeBackVerdict({ tip: C, result: 'stopped' }, C), { run: true }, 'stopped of the tip');
  assert.deepEqual(mergeBackVerdict({ tip: C, result: 'odd' }, C), { run: true }, 'an unknown result');
  assert.deepEqual(mergeBackVerdict(undefined, C), { run: true }, 'no entry');
  assert.deepEqual(mergeBackVerdict('red', C), { run: true }, 'not an object');
  assert.deepEqual(mergeBackVerdict({ tip: null, result: 'green' }, null), { run: true }, 'no tip');
});

test('suiteHoldText: the seven hold texts; 5 files named, then and <k> more; the reason with no file', () => {
  const b = 'sprint/lang-demo', not = 'the full suite has not run on the tip of sprint/lang-demo';
  assert.equal(suiteHoldText(b, { red: true, failed: [{ file: 'test/a.test.mjs', line: 3 }, { file: 'test/b.test.mjs', line: null }] }),
    'the full suite is red on sprint/lang-demo (2 failed files: test/a.test.mjs, test/b.test.mjs)');
  const seven = Array.from({ length: 7 }, (_, i) => ({ file: 'test/f' + (i + 1) + '.test.mjs' }));
  assert.equal(suiteHoldText(b, { red: true, failed: seven }),
    'the full suite is red on sprint/lang-demo (7 failed files: test/f1.test.mjs, test/f2.test.mjs, test/f3.test.mjs, test/f4.test.mjs, test/f5.test.mjs and 2 more)');
  assert.equal(suiteHoldText(b, { red: true, failed: [], reason: 'no failed test file found in the output' }),
    'the full suite is red on sprint/lang-demo (no failed test file found in the output)');
  assert.equal(suiteHoldText(b, { wait: 'runs' }), not + ': it runs now');
  assert.equal(suiteHoldText(b, { wait: 'queued' }), not + ': it starts after the running suite');
  assert.equal(suiteHoldText(b, { wait: 'busy' }), not + ': another suite run of this repo waits, try again');
  assert.equal(suiteHoldText(b, { wait: 'lock' }), not + ': another dashboard runs the branch suites, try again');
  assert.equal(suiteHoldText(b, { wait: 'leftover' }), not + ': a suite of an earlier dashboard still runs, try again');
  assert.equal(suiteHoldText(b, { wait: 'none' }), not);
  assert.doesNotMatch(suiteHoldText(b, { wait: 'none' }), /it runs now/);
});

test('suiteTreeName: the branch with - for /, and 8 hex of its sha1; two similar names give two folders', () => {
  assert.match(suiteTreeName('main'), /^suite-main-[0-9a-f]{8}$/);
  assert.match(suiteTreeName('sprint/lang-demo'), /^suite-sprint-lang-demo-[0-9a-f]{8}$/);
  assert.notEqual(suiteTreeName('sprint/a-b'), suiteTreeName('sprint-a/b'));
  assert.equal(suiteTreeName('main'), suiteTreeName('main'));
});

test('dueBranch: the tip, the 1-hour wait and the stopped rule', () => {
  const now = 10 * 3600000, H = 3600000;
  const last = (o) => ({ tip: 'a1', result: 'green', ...o });
  assert.equal(dueBranch(null, 'a1', now, H), 'due', 'no last run');
  assert.equal(dueBranch(last({ startedAt: now - 2 * H }), 'a1', now, H), null, 'same tip, green, after 2 h');
  assert.equal(dueBranch(last({ startedAt: now - 30 * MIN }), 'e4', now, H), null, 'tip changed after 30 min');
  assert.equal(dueBranch(last({ startedAt: now - 61 * MIN }), 'e4', now, H), 'due', 'tip changed after 61 min');
  assert.equal(dueBranch(last({ startedAt: now - 2 * MIN, result: 'red' }), 'e4', now, H), null, 'red after 2 min');
  assert.equal(dueBranch(last({ startedAt: now - 61 * MIN, result: 'stopped' }), 'a1', now, H), 'due', 'stopped after 61 min');
  assert.equal(dueBranch(last({ startedAt: now - 30 * MIN, result: 'stopped' }), 'a1', now, H), null, 'stopped after 30 min');
  assert.equal(dueBranch(last({ startedAt: now - 2 * H }), null, now, H), null, 'no tip');
  assert.equal(dueBranch(last({ startedAt: new Date(now - 61 * MIN).toISOString() }), 'e4', now, H), 'due', 'an ISO start time');
  assert.equal(dueBranch(last({ startedAt: now - 5 * MIN }), 'e4', now, 0), 'due', 'a wait of 0');
});

test('failedFiles: node spec lines, a helper file, Vitest, TAP, the allFiles rule and a green output', () => {
  const root = '/r';
  const tests = ['test/a.test.mjs', 'test/b.test.mjs', 'src/a.test.ts'];
  const all = [...tests, 'test/helper.mjs'];
  const spec = [
    '✖ one (2ms)', '  test at test/a.test.mjs:12:1', '✖ two', 'test at test/a.test.mjs:30:5',
    'test at test/b.test.mjs:7:3', 'test at test/helper.mjs:4:1',
  ].join('\n');
  assert.deepEqual(failedFiles(spec, root, tests, all), [{ file: 'test/a.test.mjs', line: 12 }, { file: 'test/b.test.mjs', line: 7 }]);
  assert.deepEqual(failedFiles(' FAIL  src/a.test.ts > adds\n', root, tests, all), [{ file: 'src/a.test.ts', line: null }]);
  assert.deepEqual(failedFiles("not ok 1 - x\n  ---\n  location: '/r/test/b.test.mjs:7:3'\n", root, tests, all),
    [{ file: 'test/b.test.mjs', line: 7 }]);
  // test/helper.mjs is a repo file: it is dropped, never matched by its end to pkg/test/helper.mjs
  assert.deepEqual(failedFiles('test at test/helper.mjs:3:1\n', root, ['pkg/test/helper.mjs'], ['pkg/test/helper.mjs', 'test/helper.mjs']), []);
  assert.deepEqual(failedFiles('ℹ tests 3\nℹ pass 3\nℹ fail 0\n', root, tests, all), []);
});

test('suiteCounts: one block, two blocks summed, TAP lines, and none', () => {
  const block = (t, p, f, s) => `ℹ tests ${t}\nℹ suites 0\nℹ pass ${p}\nℹ fail ${f}\nℹ cancelled 0\nℹ skipped ${s}\n`;
  assert.deepEqual(suiteCounts(block(10, 9, 1, 0)), { tests: 10, pass: 9, fail: 1, skipped: 0 });
  assert.deepEqual(suiteCounts(block(10, 9, 1, 0) + 'x\n' + block(5, 4, 0, 1)), { tests: 15, pass: 13, fail: 1, skipped: 1 });
  assert.deepEqual(suiteCounts('# tests 4\n# pass 3\n# fail 1\n# skipped 0\n'), { tests: 4, pass: 3, fail: 1, skipped: 0 });
  assert.equal(suiteCounts('no counts here\n'), null);
});

test('isMarkLine: the failure and count lines of every runner, not other output', () => {
  for (const l of ['  test at test/a.test.mjs:12:1', "  location: '/r/test/b.test.mjs:7:3'", ' FAIL  src/a.test.ts', '× src/b.test.ts', 'ℹ tests 3', '# fail 1']) {
    assert.equal(isMarkLine(l), true, l);
  }
  for (const l of ['ok 1 - a', 'ℹ suites 0', 'console output', '']) assert.equal(isMarkLine(l), false, l);
});

test('installKey: the same blobs give the same key, another blob another key', () => {
  assert.equal(installKey(['a', 'b']), installKey(['a', 'b']));
  assert.notEqual(installKey(['a', 'b']), installKey(['a', 'c']));
  assert.match(installKey(['a']), /^[0-9a-f]{40}$/);
  assert.equal(installKey, coreInstallKey, 'branch-suite-core re-exports installKey() of core/install-step.mjs');
});

test('noteChange: one change to red, one back to green, nothing for stopped and skipped', () => {
  assert.equal(noteChange('green', 'red'), 'red');
  assert.equal(noteChange('red', 'red'), null);
  assert.equal(noteChange('red', 'flaky'), 'green');
  assert.equal(noteChange('red', 'green'), 'green');
  assert.equal(noteChange('green', 'green'), null);
  assert.equal(noteChange(undefined, 'red'), 'red');
  for (const n of ['red', 'green', undefined]) for (const r of ['stopped', 'skipped']) assert.equal(noteChange(n, r), null);
});
