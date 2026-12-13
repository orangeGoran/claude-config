// Unit tests of apps/dashboard/features/test-line/branch-suite-core.mjs, the pure helpers of the branch suites.
//
//   node --test apps/dashboard/features/test-line/branch-suite-core.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suiteTreeName, dueBranch, failedFiles, suiteCounts, installKey, noteChange, isMarkLine } from './branch-suite-core.mjs';

const MIN = 60000;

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
