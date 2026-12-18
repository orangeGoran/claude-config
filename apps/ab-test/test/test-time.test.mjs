// Tests of test-time.mjs: the test time split of side A. Made-up transcripts, outputs and rollouts only.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkSlotCalls, codexTestCalls, scopeLines, unitFileCount, testTime } from '../test-time.mjs';
import { folder, git } from './ab-helpers.mjs';

const T0 = Date.parse('2026-12-16T10:00:00.000Z');
const at = (sec) => new Date(T0 + sec * 1000).toISOString();
const OUT = (id) => `/tmp/claude-501/-proj/s-1/tasks/${id}.output`;

/** An assistant line with one tool_use at `sec`. */
const use = (sec, id, name, input) => ({ type: 'assistant', timestamp: at(sec), message: { id: `m-${id}`, content: [{ type: 'tool_use', id, name, input }] } });
/** A user line with the tool_result of `id` at `sec` (the content as a string, or as text blocks with `blocks`). */
const result = (sec, id, text, blocks = false) => ({ type: 'user', timestamp: at(sec),
  message: { content: [{ type: 'tool_result', tool_use_id: id, content: blocks ? [{ type: 'text', text }] : text }] } });
/** The tool result of a background Bash call. */
const bg = (id) => `Command running in background with ID: ${id}. Output is being written to: ${OUT(id)}. You will be notified when it ends.`;
const START = '[check-slot] one: 1 ticket, 4 workers, budget 8 cores';
const IN_LINE = '[check-slot] in line: 2 tickets ahead, 8/8 cores in use; waiting…';
const tail40 = (last) => [...Array.from({ length: 39 }, (_, i) => `ok ${i + 1} - test ${i + 1}`), last].join('\n');
const call = (sec, id, suite = 'one') => use(sec, id, 'Bash', { command: `node .claude/scripts/check-slot.mjs ${suite} apps/x/test/a.test.mjs` });
const wait = (sec, id, waitId) => use(sec, waitId, 'Bash', { command: `node .claude/scripts/check-slot.mjs wait ${OUT(id)}` });
const files = (map) => (file) => map[file] ?? null;

test('an output file with in line, started after 106s and done gives queue 106 and run 294', () => {
  const lines = [call(0, 'b1'), result(1, 'b1', bg('b1')), wait(5, 'b1', 'w1'), result(500, 'w1', tail40('[check-slot] done: exit 0'))];
  const text = [IN_LINE, '[check-slot] started after 106s', START, 'ok 1 - x', '[check-slot] done: exit 0'].join('\n');
  const [c] = checkSlotCalls({ lines, tasksText: files({ [OUT('b1')]: { text, mtimeMs: T0 + 400000 } }) });
  assert.deepEqual({ suite: c.suite, queueSec: c.queueSec, runSec: c.runSec, unsplitSec: c.unsplitSec, split: c.split },
    { suite: 'one', queueSec: 106, runSec: 294, unsplitSec: 0, split: true });
});

test('an output file with the start line and no in line line gives queue 0', () => {
  const lines = [call(0, 'b1'), result(1, 'b1', bg('b1'))];
  const [c] = checkSlotCalls({ lines, tasksText: files({ [OUT('b1')]: { text: `${START}\n[check-slot] done: exit 0`, mtimeMs: T0 + 60000 } }) });
  assert.equal(c.split, true);
  assert.equal(c.queueSec, 0);
  assert.equal(c.runSec, 60);
});

test('no output file and a 40-line wait tail with no start line: the whole time is unsplit', () => {
  const lines = [call(0, 'b1'), result(1, 'b1', bg('b1')), wait(10, 'b1', 'w1'), result(300, 'w1', tail40('[check-slot] done: exit 0'), true)];
  const [c] = checkSlotCalls({ lines });
  assert.equal(c.split, false);
  assert.equal(c.unsplitSec, 300);
  assert.equal(c.runSec, 0);
  assert.equal(c.queueSec, 0);
});

test('no output file and a wait result with in line and no started after is unsplit', () => {
  const lines = [call(0, 'b1'), result(1, 'b1', bg('b1')), wait(10, 'b1', 'w1'), result(120, 'w1', `${IN_LINE}\n${START}\n[check-slot] done: exit 0`)];
  const [c] = checkSlotCalls({ lines });
  assert.equal(c.split, false);
  assert.equal(c.unsplitSec, 120);
});

test('two calls with two output files are matched to their own wait results', () => {
  const lines = [
    call(0, 'b1'), result(1, 'b1', bg('b1')), call(2, 'b2'), result(3, 'b2', bg('b2')),
    wait(4, 'b2', 'w2'), result(50, 'w2', `[check-slot] started after 10s\n${START}\n[check-slot] done: exit 0`),
    wait(51, 'b1', 'w1'), result(200, 'w1', `${START}\n[check-slot] done: exit 1`),
  ];
  const [a, b] = checkSlotCalls({ lines });
  assert.deepEqual([a.queueSec, a.runSec], [0, 200]);
  assert.deepEqual([b.queueSec, b.runSec], [10, 38]);
});

test('a wait result 2 hours after the change time of the output file ends at the change time', () => {
  const lines = [call(0, 'b1'), result(1, 'b1', bg('b1')), wait(10, 'b1', 'w1'), result(7300, 'w1', tail40('[check-slot] done: exit 0'))];
  const [c] = checkSlotCalls({ lines, tasksText: files({ [OUT('b1')]: { text: `${START}\n[check-slot] done: exit 0`, mtimeMs: T0 + 100000 } }) });
  assert.equal(c.endMs, T0 + 100000);
  assert.equal(c.runSec, 100);
});

test('a foreground call ends at its own tool result', () => {
  const lines = [call(0, 'f1', 'full'), result(90, 'f1', `[check-slot] started after 5s\n${START.replace('one', 'full')}\n[check-slot] done: exit 0`)];
  const [c] = checkSlotCalls({ lines });
  assert.equal(c.suite, 'full');
  assert.deepEqual([c.queueSec, c.runSec, c.split], [5, 85, true]);
});

test('a part sent to a worker counts in remote, a call with 3 parts in multiPart', () => {
  const lines = [call(0, 'b1'), result(1, 'b1', bg('b1')), call(2, 'b2'), result(3, 'b2', bg('b2'))];
  const t = files({
    [OUT('b1')]: { text: '[check-slot] one: 2 parts, need 4 each, budget 8\n[check-slot] part 1/2 sent to worker pc-1\n[check-slot] part 2/2 started, 4 workers\n[check-slot] done: exit 0', mtimeMs: T0 + 10000 },
    [OUT('b2')]: { text: '[check-slot] part 1/3 started, 4 workers\n[check-slot] part 2/3 started, 4 workers\n[check-slot] done: exit 0', mtimeMs: T0 + 10000 },
  });
  const [a, b] = checkSlotCalls({ lines, tasksText: t });
  assert.equal(a.remote, true);
  assert.equal(b.remote, false);
  assert.equal(b.multiPart, true);
  const sum = testTime({ calls: [a, b] });
  assert.equal(sum.remote, 1);
  assert.equal(sum.multiPart, 2);
});

test('a call through the no line path is unsplit', () => {
  const lines = [call(0, 'f1'), result(30, 'f1', '[check-slot] no line (no state folder), running at once\nok 1 - x\n[check-slot] done: exit 0')];
  const [c] = checkSlotCalls({ lines });
  assert.equal(c.split, false);
  assert.equal(c.unsplitSec, 30);
});

test('a check-slot wait call and other commands are not test calls', () => {
  const lines = [use(0, 'x1', 'Bash', { command: 'node .claude/scripts/check-slot.mjs wait /tmp/a.output' }), use(1, 'x2', 'Bash', { command: 'git status' })];
  assert.deepEqual(checkSlotCalls({ lines }), []);
});

test('a check-slot call in a subagent transcript is counted', () => {
  const sub = [{ ...call(0, 'b1'), isSidechain: true }, { ...result(20, 'b1', `${START}\n[check-slot] done: exit 0`), isSidechain: true }];
  const calls = checkSlotCalls({ lines: sub });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].runSec, 20);
});

/** One rollout line of a finished command, the real shape with made-up values. */
const cmdItem = (endSec, command, output, duration) => JSON.stringify({ timestamp: at(endSec), type: 'event_msg',
  payload: { type: 'item_completed', item: { type: 'CommandExecution', command, cwd: '/work/x', aggregated_output: output, exit_code: 0, ...(duration === undefined ? {} : { duration }) } } });

test('a Codex command item with duration 1236 s and started after 30s gives queue 30 and run 1206', () => {
  const text = [
    JSON.stringify({ timestamp: at(0), type: 'session_meta', payload: { cwd: '/work/x' } }),
    cmdItem(2000, 'node .claude/scripts/check-slot.mjs one apps/x/test/a.test.mjs', `[check-slot] started after 30s\n${START}\n[check-slot] done: exit 0`, { secs: 1236, nanos: 0 }),
    cmdItem(2100, 'git status', 'clean', { secs: 1, nanos: 0 }),
  ].join('\n');
  const [c, ...rest] = codexTestCalls(text);
  assert.equal(rest.length, 0);
  assert.deepEqual([c.queueSec, c.runSec, c.split], [30, 1206, true]);
  assert.equal(c.startMs, T0 + (2000 - 1236) * 1000);
});

test('a Codex command item with no duration or a number duration is unsplit', () => {
  const cmd = 'node .claude/scripts/check-slot.mjs full';
  const text = [cmdItem(100, cmd, START, undefined), cmdItem(200, cmd, START, 12)].join('\n');
  const calls = codexTestCalls(text);
  assert.equal(calls.length, 2);
  for (const c of calls) { assert.equal(c.split, false); assert.equal(c.runSec, 0); }
  assert.equal(testTime({ codexCalls: calls }).fullRuns, 2);
});

test('scopeLines reads the suite-mark scope line', () => {
  assert.deepEqual(scopeLines(['x', 'scoped: 116 test files (12 changed files)', 'scoped: 3 test files (2 changed files since abc)']),
    [{ k: 116, n: 12 }, { k: 3, n: 2 }]);
});

test('unitFileCount counts only the files that match the test globs; no package.json gives null', (t) => {
  const repo = path.join(folder(t), 'repo');
  mkdirSync(path.join(repo, 'test'), { recursive: true });
  mkdirSync(path.join(repo, 'apps', 'x', 'test'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(repo, 'README.md'), '# x\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'no package');
  const first = git(repo, 'rev-parse', 'HEAD');
  const none = unitFileCount({ repo, merge: first });
  assert.equal(none.count, null);
  assert.match(none.note, /package\.json/);

  writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ scripts: { test: 'node --test --test-timeout=600000 test/*.test.mjs apps/*/test/*.test.mjs' } }));
  for (const f of ['test/a.test.mjs', 'test/x-helpers.mjs', 'apps/x/test/b.test.mjs', 'apps/x/test/deep/c.test.mjs', 'src/d.test.mjs']) {
    mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    writeFileSync(path.join(repo, f), '\n');
  }
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'tests');
  assert.deepEqual(unitFileCount({ repo, merge: git(repo, 'rev-parse', 'HEAD') }), { count: 2, note: null });
});

test('unitFileCount with a target pattern counts the matching files and skips package.json', (t) => {
  const repo = path.join(folder(t), 'repo');
  mkdirSync(path.join(repo, 'src'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ scripts: { test: 'jest' } }));
  writeFileSync(path.join(repo, 'src', 'a.spec.ts'), '\n');
  writeFileSync(path.join(repo, 'src', 'b.ts'), '\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'jest repo');
  const merge = git(repo, 'rev-parse', 'HEAD');
  assert.deepEqual(unitFileCount({ repo, merge, pattern: /\.spec\.ts$/ }), { count: 1, note: null });
  assert.equal(unitFileCount({ repo, merge }).count, null);
});

test('testTime sums the calls to the tests shape', () => {
  const calls = [
    { suite: 'one', queueSec: 10, runSec: 20, unsplitSec: 0, remote: false, multiPart: false, split: true },
    { suite: 'full', queueSec: 0, runSec: 0, unsplitSec: 40, remote: false, multiPart: false, split: false },
  ];
  assert.deepEqual(testTime({ calls, scope: [{ k: 1, n: 1 }], unitFiles: 5 }),
    { calls: 2, queueSec: 10, runSec: 20, unsplitSec: 40, unsplit: 1, noEnd: 0, remote: 0, multiPart: 0, fullRuns: 1, scope: [{ k: 1, n: 1 }], unitFiles: 5 });
});

test('a call with no output file and no done line has an unknown time: noEnd, not a 0 that reads as known', () => {
  const lines = [call(0, 'b1'), result(1, 'b1', bg('b1')), wait(10, 'b1', 'w1'), result(300, 'w1', 'wait: still running…')];
  const [c] = checkSlotCalls({ lines });
  assert.deepEqual([c.split, c.noEnd, c.endMs, c.unsplitSec], [false, true, null, 0]);
  const sum = testTime({ calls: [c] });
  assert.deepEqual([sum.unsplit, sum.noEnd, sum.unsplitSec], [1, 1, 0]);
});
