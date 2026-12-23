import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { estimateOf, HERE_PLACE, KEEP_PARTS, KEEP_RUNS, ranAll, runHistory } from './run-history.mjs';

const part = (o) => ({ project: 'acme-web', suite: 'full', part: 1, parts: 1, args: '', place: HERE_PLACE, ...o });
/** Calls `fn(file)` with a history file in a temp folder. */
function withFile(fn) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'run-history-'));
  try { fn(path.join(tmp, 'central', 'test-times.json')); } finally { rmSync(tmp, { recursive: true, force: true }); }
}

test('expect(): the median time and the newest test count; a new reader gets it from the file', () => withFile((file) => {
  const h = runHistory(file);
  assert.equal(h.expect(part()), null);
  for (const [ms, tests] of [[60000, 40], [200000, 42], [70000, null]]) h.note(part(), { ms, tests });
  assert.deepEqual(h.expect(part()), { ms: 70000, tests: 42 });
  assert.deepEqual(runHistory(file).expect(part()), { ms: 70000, tests: 42 });
  for (const o of [{ project: 'demo-api' }, { suite: 'one' }, { part: 2, parts: 2 }, { args: 'src/a' }]) assert.equal(h.expect(part(o)), null);
}));

test('expect(): the runs of the same computer come first, else those of all computers', () => withFile((file) => {
  const h = runHistory(file);
  h.note(part({ place: 'mini' }), { ms: 90000, tests: 40 });
  assert.equal(h.expect(part()).ms, 90000);
  h.note(part(), { ms: 50000, tests: 40 });
  assert.equal(h.expect(part()).ms, 50000);
  assert.equal(h.expect(part({ place: 'mini' })).ms, 90000);
}));

test('note(): no project or no known arguments is not kept; old runs and old parts go', () => withFile((file) => {
  const h = runHistory(file);
  h.note(part({ project: null }), { ms: 1, tests: 1 });
  h.note(part({ args: null }), { ms: 1, tests: 1 });
  assert.throws(() => readFileSync(file), 'nothing is written');
  for (let i = 0; i < KEEP_RUNS + 3; i++) h.note(part(), { ms: i < 3 ? 1 : 1000, tests: 1 });
  assert.equal(Object.values(JSON.parse(readFileSync(file, 'utf8')).parts)[0].length, KEEP_RUNS);
  assert.equal(h.expect(part()).ms, 1000);
  for (let i = 0; i < KEEP_PARTS; i++) h.note(part({ args: 'p' + i }), { ms: 5, tests: 1 });
  assert.equal(h.expect(part()), null, 'the oldest part is gone');
  assert.equal(h.expect(part({ args: 'p0' })).ms, 5);
}));

test('a bad history file counts as empty', () => withFile((file) => {
  runHistory(file).note(part(), { ms: 5, tests: 1 });
  for (const text of ['{', '{}', '{"parts":{"x":3}}']) {
    writeFileSync(file, text);
    assert.equal(runHistory(file).expect(part()), null);
  }
}));

test('ranAll(): exit 0 or a final total; estimateOf(): the time left, below 0 when late', () => {
  assert.deepEqual([ranAll(0, null), ranAll(1, { total: 5 }), ranAll(143, { pass: 2, fail: 0, skip: 0 }), ranAll(null, null)], [true, true, false, false]);
  assert.deepEqual(estimateOf({ ms: 60000, tests: 40 }, 75000), { total: 40, usualMs: 60000, leftMs: -15000 });
  assert.equal(estimateOf(null, 5), null);
});
