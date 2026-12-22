import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import {
  bytesText, countsOf, fileLog, LOG_MAX, newProgress, outputAt, PHASES, readAll, readFrom, readProgress, READ_MAX, SILENT_WARN_MS,
  STATUS_MS, statusOf, statusText, statusTextOf, stepText, summaryText, treeOf,
} from '../job-status.mjs';

const B = (s) => Buffer.from(s, 'utf8');
const tmpDir = () => mkdtempSync(path.join(os.tmpdir(), 'tw-status-'));

test('the defaults: status every 30 s, the warning after 120 s, the log file up to 5 MB, reads of 1 MB', () => {
  assert.equal(STATUS_MS, 30000);
  assert.equal(SILENT_WARN_MS, 120000);
  assert.equal(LOG_MAX, 5 * 1024 * 1024);
  assert.equal(READ_MAX, 1024 * 1024);
});

test('readProgress(): spec lines split inside a line; the failing tests list does not count; the totals win', () => {
  const p = newProgress();
  readProgress(p, B('✔ a (1ms)\n✔ b (1ms)\n✔ c (1'));
  readProgress(p, B('ms)\n✖ d (2ms)\n﹣ e (0ms) # SKIP\n'));
  assert.deepEqual(countsOf(p), { pass: 3, fail: 1, skip: 1 });
  readProgress(p, B('✖ failing tests:\n\ntest at x.test.mjs:1:1\n✖ d (2ms)\n'));
  assert.deepEqual(countsOf(p), { pass: 3, fail: 1, skip: 1 }, 'the repeat list adds no fail');
  readProgress(p, B('ℹ pass 3\nℹ fail 1\nℹ skipped 1\n'));
  assert.deepEqual(p.parts[0].totals, { pass: 3, fail: 1, skipped: 1 });
  assert.deepEqual(countsOf(p), { pass: 3, fail: 1, skip: 1 });
});

test('readProgress(): a ✔ cut between two reads counts once', () => {
  const p = newProgress();
  const check = B('✔');
  assert.equal(check.length, 3);
  readProgress(p, check.subarray(0, 1));
  readProgress(p, Buffer.concat([check.subarray(1), B(' a (1ms)\n')]));
  assert.deepEqual(countsOf(p), { pass: 1, fail: 0, skip: 0 });
});

test('readProgress(): two parts each with totals and a repeat list: the counts of the parts are added', () => {
  const p = newProgress();
  const block = (i, c) => `[check-slot] shard ${i}/2 exit ${c}\n✔ a\n✔ b\n✖ c\nℹ pass 2\nℹ fail 1\n✖ failing tests:\n✖ c\n`;
  readProgress(p, B(block(1, 1) + block(2, 1)));
  assert.equal(p.parts.length, 2, 'the first part start keeps the empty part');
  assert.deepEqual(countsOf(p), { pass: 4, fail: 2, skip: 0 });
  assert.equal(p.parts[1].fail, 1, 'the ✖ line of part 2 counts: the part start ended the summary of part 1');
});

test('readProgress(): a part with a pass total and a part with no totals keeps its counted value', () => {
  const p = newProgress();
  readProgress(p, B('[check-slot] shard 1/2 exit 0\n✔ a\n✔ b\nℹ pass 2\n[check-slot] shard 2/2 exit 0\nok 1 - x\nok 2 - y\nok 3 - z\n'));
  assert.deepEqual(countsOf(p), { pass: 5, fail: 0, skip: 0 });
});

test('readProgress(): the repeat list of the wrapper does not count', () => {
  const p = newProgress();
  readProgress(p, B('[check-slot] shard 1/1 exit 1\nok 1 - a\nnot ok 2 - b\n[check-slot] failing in part 1/1 (exit 1):\nnot ok 2 - b\n'));
  assert.deepEqual(countsOf(p), { pass: 1, fail: 1, skip: 0 });
});

test('readProgress(): tap lines, # SKIP, \\r\\n, and a pass total with no fail or skipped total', () => {
  const p = newProgress();
  readProgress(p, B('ok 1 - a\r\nnot ok 2 - b\nok 3 - c # SKIP\n# pass 1\n'));
  assert.deepEqual(p.parts[0].totals, { pass: 1 });
  assert.deepEqual(countsOf(p), { pass: 1, fail: 1, skip: 1 });
});

test('countsOf(): no totals → the counted values', () => {
  const p = newProgress();
  readProgress(p, B('✔ a\n✖ b\n✖ c\n'));
  assert.deepEqual(countsOf(p), { pass: 1, fail: 2, skip: 0 });
});

test('readProgress(): the Tests line of Jest and Vitest gives the counts, also with colours; the file lines do not count', () => {
  const read = (text) => countsOf(readProgress(newProgress(), Buffer.from(text)));
  assert.deepEqual(read('PASS src/a.spec.ts\n\nTest Suites: 1 skipped, 10 passed, 10 of 11 total\nTests:       7 skipped, 225 passed, 232 total\n'),
    { pass: 225, fail: 0, skip: 7, total: 232 });
  assert.deepEqual(read(' Test Files  1 failed | 10 passed (11)\n      Tests  1 failed | 115 passed (116)\n'), { pass: 115, fail: 1, skip: 0, total: 116 });
  assert.deepEqual(read('\u001b[1mTests:       \u001b[22m\u001b[1m\u001b[31m2 failed\u001b[39m\u001b[22m, \u001b[1m\u001b[32m3 passed\u001b[39m\u001b[22m, 5 total\n'),
    { pass: 3, fail: 2, skip: 0, total: 5 });
  assert.deepEqual(read('Tests: 1 passed, 1 total\n[check-slot] shard 1/2 exit 0\nTests: 2 passed, 2 total\n'), { pass: 3, fail: 0, skip: 0, total: 3 });
});

test('readProgress(): Vitest counts while it runs, per test (verbose) or per file (default); the final line wins and gives the total', () => {
  const p = newProgress();
  readProgress(p, B(' ✓ src/a.test.ts > list > shows a row 5ms\n \u001b[31m×\u001b[39m src/a.test.ts > list > fails 7ms\n   → expected 1 to be 2\n ↓ |web| src/b.spec.tsx > later\n ✓ done\n'));
  assert.deepEqual(countsOf(p), { pass: 1, fail: 1, skip: 1 });
  readProgress(p, B(' FAIL  src/a.test.ts > list > fails\n Test Files  1 failed | 1 passed (2)\n      Tests  1 failed | 1 passed | 1 skipped (3)\n'));
  assert.deepEqual(countsOf(p), { pass: 1, fail: 1, skip: 1, total: 3 });
  const q = newProgress();
  readProgress(q, B(' ✓ src/a.test.ts (12 tests) 34ms\n ❯ src/b.test.ts (5 tests | 1 failed | 2 skipped) 9ms\n   × fails 5ms\n ✓ src/c.test.ts (1 test) 2ms\n'));
  assert.deepEqual(countsOf(q), { pass: 15, fail: 1, skip: 2 });
});

test('countsOf(): total comes from the tests line of node:test, and only when every part has one', () => {
  const p = newProgress();
  readProgress(p, B('[check-slot] shard 1/2 exit 0\n✔ a\nℹ tests 1\nℹ pass 1\n[check-slot] shard 2/2 exit 0\n✔ b\n'));
  assert.deepEqual(countsOf(p), { pass: 2, fail: 0, skip: 0 });
  readProgress(p, B('ℹ tests 1\nℹ pass 1\n'));
  assert.deepEqual(countsOf(p), { pass: 2, fail: 0, skip: 0, total: 2 });
});

test('countsOf(): no test line and no total yet → null', () => {
  assert.equal(countsOf(newProgress()), null);
  assert.equal(countsOf(readProgress(newProgress(), Buffer.from('PASS src/a.spec.ts\n'))), null);
});

test('readProgress(): a very long text with no line end is dropped', () => {
  const p = newProgress();
  readProgress(p, B('y'.repeat(70 * 1024)));
  assert.equal(p.rest, '');
  readProgress(p, B('\n✔ a\n'));
  assert.deepEqual(countsOf(p), { pass: 1, fail: 0, skip: 0 });
  const q = newProgress();
  readProgress(q, B('y'.repeat(70 * 1024)));
  readProgress(q, B('y'.repeat(70 * 1024)));
  readProgress(q, B('✔ not a line\n✔ a\n'));
  assert.deepEqual(countsOf(q), { pass: 1, fail: 0, skip: 0 }, 'the end of the dropped text does not count');
});

test('outputAt(): the change time of the file, not later than now and not earlier than the last output', () => {
  assert.equal(outputAt(1000, 5000, 9000), 5000);
  assert.equal(outputAt(1000, 12000, 9000), 9000, 'a change time in the future gives now');
  assert.equal(outputAt(6000, 5000, 9000), 6000, 'a change time before the phase start gives the phase start');
  assert.equal(outputAt(1000, null, 9000), 9000, 'no change time gives now');
});

test('readFrom(): an offset, chunks of max bytes up to the size, and a missing file', () => {
  const dir = tmpDir();
  try {
    const file = path.join(dir, 'out');
    const max = 100;
    const data = Buffer.from(Array.from({ length: 250 }, (_, i) => i % 256));
    writeFileSync(file, data);
    const a = readFrom(file, 0, max);
    assert.equal(a.bytes.length, 100);
    assert.equal(a.next, 100);
    assert.equal(a.size, 250);
    const b = readFrom(file, a.next, max);
    const c = readFrom(file, b.next, max);
    assert.equal(c.bytes.length, 50);
    assert.equal(c.next, 250);
    assert.deepEqual(Buffer.concat([a.bytes, b.bytes, c.bytes]), data);
    assert.deepEqual(readFrom(file, 240, max).bytes, data.subarray(240));
    const gone = readFrom(path.join(dir, 'none'), 7, max);
    assert.equal(gone.bytes.length, 0);
    assert.equal(gone.next, 7);
    assert.equal(gone.size, 7);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('readAll(): the whole file in chunks; an offset past the end; a read with no bytes ends the loop', () => {
  const dir = tmpDir();
  try {
    const file = path.join(dir, 'out');
    const data = Buffer.from(Array.from({ length: 250 }, (_, i) => (i * 7) % 256));
    writeFileSync(file, data);
    const got = [];
    assert.equal(readAll(file, 0, (b) => got.push(b), { max: 100 }), 250);
    assert.equal(got.length, 3);
    assert.deepEqual(Buffer.concat(got), data);
    let calls = 0;
    assert.equal(readAll(file, 400, () => calls++, { max: 100 }), 400, 'a cut file keeps the offset');
    assert.equal(calls, 0);
    let reads = 0;
    const stuck = () => { reads++; return { bytes: Buffer.alloc(0), next: 10, size: 500 }; };
    assert.equal(readAll(file, 10, () => calls++, { max: 100, read: stuck }), 10);
    assert.equal(reads, 1, 'no loop without progress');
    assert.equal(calls, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('treeOf(): sums only the tree of the root; the test file comes from the one-file process only', () => {
  const ps = [
    '  100     1   0.5   2048 sh -c node --test apps/*/test/*.test.mjs',
    '  101   100  10.0   4096 node --test /tmp/job/apps/a/test/x.test.mjs /tmp/job/apps/b/test/y.test.mjs',
    '  102   101  90.4  10240 node /tmp/job/apps/a/test/x.test.mjs',
    '  200     1  99.0  99999 node /tmp/job/apps/c/test/z.test.mjs',
  ].join('\n');
  assert.deepEqual(treeOf(ps, 100, '/tmp/job'), { procs: 3, cpu: 101, rssKb: 16384, files: ['apps/a/test/x.test.mjs'] });
  assert.equal(treeOf(ps, 555, '/tmp/job'), null);
  const outside = treeOf('5 1 1.0 10 node /else/a.test.ts', 5, '/tmp/job');
  assert.deepEqual(outside.files, ['/else/a.test.ts'], 'a file outside the folder keeps its path');
});

test('statusText(): each part in order; the warning; 2 names and (+N); no tree; no tests part', () => {
  const tree = { procs: 11, cpu: 388, rssKb: 1887437, files: ['apps/a/test/x.test.mjs'] };
  const counts = { pass: 41, fail: 0, skip: 0 };
  assert.equal(statusText({ phase: 'test', elapsedMs: 30000, tree, counts, silentMs: 4000, silentWarnMs: 120000 }),
    'status test 30 s · cpu 388% · mem 1.8 GB · 11 procs · tests 41 passed, 0 failed · now apps/a/test/x.test.mjs · last output 4 s ago');
  const warn = statusText({ phase: 'test', elapsedMs: 180000, tree, counts: { pass: 2, fail: 1, skip: 3 }, silentMs: 135000, silentWarnMs: 120000 });
  assert.match(warn, /· tests 2 passed, 1 failed, 3 skipped ·/);
  assert.match(warn, /· WARNING: no output for 135 s$/);
  assert.doesNotMatch(warn, /last output/);
  const three = statusText({ phase: 'test', elapsedMs: 1000, tree: { ...tree, files: ['a.test.js', 'b.test.js', 'c.test.js'] }, counts, silentMs: 0, silentWarnMs: 120000 });
  assert.match(three, /· now a\.test\.js, b\.test\.js \(\+1\) ·/);
  assert.equal(statusText({ phase: 'fetch', elapsedMs: 2000, tree: null, counts: null, silentMs: 1000, silentWarnMs: 120000 }),
    'status fetch 2 s · cpu - · mem - · last output 1 s ago');
});

test('statusOf(): the numbers, seq, at most 5 files and the count of all; a file outside the folder by its name only', () => {
  const files = ['a/1.test.mjs', '/abs/private/2.test.mjs', '../private/3.test.mjs', 'a/4.test.mjs', 'a/5.test.mjs', 'a/6.test.mjs', 'a/7.test.mjs'];
  const tree = { procs: 14, cpu: 412, rssKb: 1887436, files };
  const s = statusOf({ seq: 13, phase: 'test', elapsedMs: 125000, tree, counts: { pass: 233, fail: 1, skip: 0 }, silentMs: 1234.56, silentWarnMs: 120000 });
  assert.deepEqual(s, {
    seq: 13, phase: 'test', elapsedMs: 125000, cpu: 412, rssKb: 1887436, procs: 14, pass: 233, fail: 1, skip: 0,
    files: ['a/1.test.mjs', '2.test.mjs', '3.test.mjs', 'a/4.test.mjs', 'a/5.test.mjs'], fileCount: 7, silentMs: 1235, warn: false,
  });
  assert.equal(statusOf({ seq: 1, phase: 'test', elapsedMs: 10.4, tree, counts: null, silentMs: 0, silentWarnMs: 1 }).elapsedMs, 10);
});

test('statusOf(): no tree gives null cpu, rssKb and procs, no files; no counts gives null pass, fail and skip', () => {
  const s = statusOf({ seq: 0, phase: 'fetch', elapsedMs: 2000, tree: null, counts: null, silentMs: 1000, silentWarnMs: Infinity });
  assert.equal(s.cpu, null);
  assert.equal(s.rssKb, null);
  assert.equal(s.procs, null);
  assert.equal(s.pass, null);
  assert.equal(s.fail, null);
  assert.equal(s.skip, null);
  assert.deepEqual(s.files, []);
  assert.equal(s.fileCount, 0);
  assert.equal(s.warn, false);
});

test('statusOf(): warn is true at silentMs === silentWarnMs and false 1 ms before', () => {
  const base = { seq: 1, phase: 'test', elapsedMs: 1, tree: null, counts: null, silentWarnMs: 120000 };
  assert.equal(statusOf({ ...base, silentMs: 120000 }).warn, true);
  assert.equal(statusOf({ ...base, silentMs: 119999 }).warn, false);
});

test('statusOf() and statusText() agree on the cpu, the memory, the counts and the warning of one input', () => {
  for (const silentMs of [4000, 135000]) {
    const input = { seq: 2, phase: 'test', elapsedMs: 180000, tree: { procs: 11, cpu: 388, rssKb: 1887437, files: ['apps/a/test/x.test.mjs'] }, counts: { pass: 2, fail: 1, skip: 3 }, silentMs, silentWarnMs: 120000 };
    const s = statusOf(input);
    const text = statusText(input);
    assert.ok(text.includes(`cpu ${s.cpu}%`));
    assert.ok(text.includes(`mem ${bytesText(s.rssKb)}`));
    assert.ok(text.includes(`${s.procs} procs`));
    assert.ok(text.includes(`tests ${s.pass} passed, ${s.fail} failed, ${s.skip} skipped`));
    assert.equal(text.includes('WARNING: no output'), s.warn);
    assert.ok(text.includes(`now ${s.files[0]}`));
  }
});

test('statusTextOf(statusOf(x)) equals statusText(x): 2 files, no tree, no counts, the warning; 7 files end with (+5)', () => {
  const tree = { procs: 11, cpu: 388, rssKb: 1887437, files: ['apps/a/test/x.test.mjs', 'apps/b/test/y.test.mjs'] };
  const counts = { pass: 233, fail: 1, skip: 0 };
  const inputs = [
    { seq: 1, phase: 'test', elapsedMs: 125000, tree, counts, silentMs: 4000, silentWarnMs: 120000 },
    { seq: 2, phase: 'fetch', elapsedMs: 2000, tree: null, counts: null, silentMs: 1000, silentWarnMs: Infinity },
    { seq: 3, phase: 'install', elapsedMs: 40000, tree: { ...tree, files: [] }, counts: null, silentMs: 2000, silentWarnMs: 120000 },
    { seq: 4, phase: 'test', elapsedMs: 180000, tree, counts: { pass: 2, fail: 1, skip: 3 }, silentMs: 135000, silentWarnMs: 120000 },
  ];
  for (const x of inputs) assert.equal(statusTextOf(statusOf(x)), statusText(x));
  assert.equal(statusTextOf(statusOf(inputs[3])), 'status test 180 s · cpu 388% · mem 1.8 GB · 11 procs · tests 2 passed, 1 failed, 3 skipped · now apps/a/test/x.test.mjs, apps/b/test/y.test.mjs · WARNING: no output for 135 s');
  const seven = { ...inputs[0], tree: { ...tree, files: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n) => `apps/${n}.test.mjs`) } };
  const text = statusTextOf(statusOf(seven));
  assert.equal(text, statusText(seven));
  assert.match(text, / · now apps\/a\.test\.mjs, apps\/b\.test\.mjs \(\+5\) · last output 4 s ago$/);
});

test('PHASES holds every mark() and onStep() name and every OUTPUT_PHASES name of worker.mjs', () => {
  assert.deepEqual([...PHASES], ['wait', 'fetch', 'checkout', 'patch', 'submodules', 'install', 'test', 'done']);
  const src = readFileSync(new URL('../worker.mjs', import.meta.url), 'utf8');
  const names = [...src.matchAll(/\b(?:mark|onStep)\('([a-z]+)'\)/g)].map((m) => m[1]);
  assert.ok(names.length >= 8, `found ${names.length} names`);
  const out = /const OUTPUT_PHASES = new Set\(\[([^\]]*)\]\)/.exec(src);
  assert.ok(out, 'OUTPUT_PHASES is in worker.mjs');
  names.push(...[...out[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]));
  for (const n of names) assert.ok(PHASES.includes(n), `${n} is a phase`);
});

test('bytesText(): MB below 1 GB, else GB with one decimal', () => {
  assert.equal(bytesText(317440), '310 MB');
  assert.equal(bytesText(1887437), '1.8 GB');
});

test('stepText() and summaryText(): the text of the example; no steps part; no tests part', () => {
  assert.equal(stepText('fetch', 2100), 'step fetch 2.1 s');
  assert.equal(stepText('test', 309000), 'step test 309.0 s');
  const steps = [{ name: 'fetch', ms: 2100 }, { name: 'checkout', ms: 400 }, { name: 'test', ms: 309000 }];
  assert.equal(summaryText({ outcome: 'done exit 1', elapsedMs: 312000, steps, counts: { pass: 410, fail: 1, skip: 3 }, peak: { cpu: 780, rssKb: 3250586 } }),
    'summary done exit 1 in 312 s · steps fetch 2.1 s, checkout 0.4 s, test 309.0 s · tests 410 passed, 1 failed, 3 skipped · peak cpu 780%, mem 3.1 GB');
  assert.match(summaryText({ outcome: 'done exit 0', elapsedMs: 1000, steps: [], counts: { pass: 225, fail: 0, skip: 7, total: 232 }, peak: null }),
    / · tests 225 passed, 0 failed, 7 skipped, 232 total$/);
  assert.equal(summaryText({ outcome: 'refused (origin not allowed)', elapsedMs: 400, steps: [], counts: null, peak: { cpu: 0, rssKb: 0 } }),
    'summary refused (origin not allowed) in 0 s');
});

test('fileLog(): write and file; a rotation to .1; a second rotation replaces .1; folder and rename errors never throw', () => {
  const dir = tmpDir();
  try {
    const file = path.join(dir, 'logs', 'worker.log');
    const shown = [];
    const out = fileLog(file, { maxBytes: 200, write: (l) => shown.push(l) });
    const line = (c) => c.repeat(79);
    out(line('a'));
    out(line('b'));
    assert.deepEqual(shown, [line('a'), line('b')]);
    assert.equal(readFileSync(file, 'utf8'), `${line('a')}\n${line('b')}\n`);
    out(line('c'));
    assert.equal(readFileSync(file, 'utf8'), `${line('c')}\n`, 'the new file has only the new line');
    assert.equal(readFileSync(`${file}.1`, 'utf8'), `${line('a')}\n${line('b')}\n`);
    out(line('d'));
    out(line('e'));
    assert.equal(readFileSync(`${file}.1`, 'utf8'), `${line('c')}\n${line('d')}\n`, 'a second rotation replaces .1');
    assert.equal(readFileSync(file, 'utf8'), `${line('e')}\n`);

    const blocker = path.join(dir, 'a-file');
    writeFileSync(blocker, 'x');
    const lost = [];
    assert.doesNotThrow(() => fileLog(path.join(blocker, 'sub', 'worker.log'), { write: (l) => lost.push(l) })('hello'));
    assert.deepEqual(lost, ['hello']);

    const file2 = path.join(dir, 'two', 'worker.log');
    mkdirSync(`${file2}.1`, { recursive: true });
    mkdirSync(path.join(`${file2}.1`, 'inside'));
    const out2 = fileLog(file2, { maxBytes: 200, write: () => {} });
    out2(line('a'));
    out2(line('b'));
    out2(line('c'));
    assert.equal(readFileSync(file2, 'utf8'), `${line('a')}\n${line('b')}\n${line('c')}\n`, 'a failed rename still appends');
    assert.ok(existsSync(path.join(`${file2}.1`, 'inside')));

    const file3 = path.join(dir, 'three', 'worker.log');
    const out3 = fileLog(file3, { maxBytes: 200, write: () => {} });
    out3(line('a'));
    out3(line('b'));
    out3('z'.repeat(300));
    assert.equal(readFileSync(`${file3}.1`, 'utf8'), `${line('a')}\n${line('b')}\n`);
    out3(line('c'));
    assert.equal(readFileSync(`${file3}.1`, 'utf8'), `${'z'.repeat(300)}\n`);
    writeFileSync(file3, '');
    out3('z'.repeat(300));
    assert.equal(readFileSync(`${file3}.1`, 'utf8'), `${'z'.repeat(300)}\n`, 'an empty file is not renamed over .1');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
