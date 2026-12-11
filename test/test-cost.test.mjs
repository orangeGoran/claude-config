// Tests for scripts/test-cost.mjs.
//   node --test test/test-cost.test.mjs
// Temp folders with tiny test files only. Every --busy run uses TEST_COST_BUSY_IDLE=1, so these tests add no CPU load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, chmodSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTime, parseCounts, parseFailures, rowOf, costRows, failLogText, failureLines, defaultFiles, busyCode } from '../scripts/test-cost.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/test-cost.mjs', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the script removes NODE_TEST_CONTEXT itself; this env keeps it, so a run under npm test proves the removal
const ENV = { ...process.env, TEST_COST_BUSY_IDLE: '1' };

const TIME = 'real 1.50\nuser 0.40\nsys 0.10\n';
const TAP = (pass, fail) => `TAP version 13\n# tests ${pass + fail}\n# pass ${pass}\n# fail ${fail}\n`;

/** A temp folder with the given test files; removed after the test. */
const folder = (t, files) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'test-cost-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
  return dir;
};
const PASS = "import { test } from 'node:test';\ntest('ok', () => {});\n";
const FAIL = "import { test } from 'node:test';\nimport assert from 'node:assert';\ntest('bad', () => assert.equal(1, 2));\n";
const CRASH = "import { test } from 'node:test';\ntest('ok', () => {});\ntest('crash', () => { process.kill(process.pid, 'SIGKILL'); });\n";
const SLOW = "import { test } from 'node:test';\ntest('slow', () => new Promise((r) => setTimeout(r, 30000)));\n";
const GROUP = "import { describe, it } from 'node:test';\nimport assert from 'node:assert';\ndescribe('group', () => {\n  it('inner ok', () => {});\n  it('inner bad', () => assert.equal(1, 2));\n});\n";
const TIMEOUT = "import { test } from 'node:test';\ntest('waits', { timeout: 50 }, () => new Promise((r) => setTimeout(r, 1000)));\n";

// a hand-written TAP report in the format of node --test --test-reporter=tap (Node 24)
const FAIL_TAP = `TAP version 13
# Subtest: top bad
not ok 1 - top bad
  ---
  duration_ms: 0.5
  type: 'test'
  location: '/tmp/x/a.test.mjs:4:1'
  failureType: 'testCodeFailure'
  error: |-
    boom
    not ok 9 - fake
  ...
# Subtest: group
    # Subtest: inner ok
    ok 1 - inner ok
      ---
      duration_ms: 0.1
      type: 'test'
      ...
    # Subtest: inner bad
    not ok 2 - inner bad
      ---
      duration_ms: 0.1
      type: 'test'
      location: '/tmp/x/a.test.mjs:8:3'
      failureType: 'testCodeFailure'
      error: 'inner'
      ...
    1..2
not ok 2 - group
  ---
  duration_ms: 0.3
  type: 'suite'
  location: '/tmp/x/a.test.mjs:6:1'
  failureType: 'subtestsFailed'
  error: '1 subtest failed'
  ...
# Subtest: later
not ok 3 - later # TODO
  ---
  location: '/tmp/x/a.test.mjs:12:1'
  failureType: 'testCodeFailure'
  ...
# Subtest: a \\# b
not ok 4 - a \\# b
  ---
  location: '/tmp/x/a.test.mjs:14:1'
  failureType: 'testCodeFailure'
  error: 'hash'
  ...
1..4
# pass 1
# fail 3
`;
// one failure block with the given failureType and location lines
const block = (name, type, loc = "  location: '/tmp/x/a.test.mjs:4:1'\n") =>
  `not ok 1 - ${name}\n  ---\n${loc}  failureType: '${type}'\n  error: 'x'\n  ...\n`;

const run = (args, opts = {}) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: ENV, timeout: 120000, ...opts });
// true while a process with that PID runs
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };
const pidsOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => l.split(' ')) : []);
const until = async (fn, what, ms = 10000) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) { if (fn()) return; await sleep(50); }
  throw new Error('timed out waiting for ' + what);
};

test('parseTime reads real, user and sys, with a dot or a comma', () => {
  assert.deepEqual(parseTime('real 1.50\nuser 0.40\nsys 0.10'), { real: 1.5, user: 0.4, sys: 0.1 });
  assert.equal(parseTime('real 874,78\nuser 1,00\nsys 0,50').real, 874.78);
  assert.equal(parseTime('user 0.40\nsys 0.10'), null);
});

test('parseCounts reads the pass and fail lines of a TAP report', () => {
  assert.deepEqual(parseCounts('# pass 12\n# fail 1'), { pass: 12, fail: 1 });
  assert.equal(parseCounts('ok 1 - x\n'), null);
});

test('parseFailures lists the leaf failures with name, file:line and text, and skips ok, TODO, parents and error text', () => {
  const f = parseFailures(FAIL_TAP);
  assert.deepEqual(f.map((e) => [e.name, e.location, e.kind]), [
    ['top bad', '/tmp/x/a.test.mjs:4', null],
    ['group > inner bad', '/tmp/x/a.test.mjs:8', null],
    ['a # b', '/tmp/x/a.test.mjs:14', null],
  ]);
  assert.match(f[0].text, /^error: \|-$/m);
  assert.match(f[0].text, /^ {2}not ok 9 - fake$/m, 'the error text keeps its lines, without the block indent');
  assert.match(f[1].text, /^error: 'inner'$/m);
  for (const e of f) assert.doesNotMatch(e.text, /^(---|\.\.\.)$/m);
});

test('parseFailures finds the directive by backslash parity, and deeper --- and ... lines do not end a block', () => {
  const tap = `not ok 1 - a\\\\ # TODO later\n${block('b \\# TODO', 'testCodeFailure').replace('not ok 1', 'not ok 2')}`
    + "not ok 3 - deep\n  ---\n  failureType: 'testCodeFailure'\n  error: |-\n    ---\n    ...\n    not ok 4 - inside\n  ...\n";
  const f = parseFailures(tap);
  assert.deepEqual(f.map((e) => e.name), ['b # TODO', 'deep']);
  assert.match(f[1].text, /not ok 4 - inside/);
});

test('parseFailures maps failureType to kind, and gives [] for no input or no failure', () => {
  const kind = (type) => parseFailures(block('t', type))[0].kind;
  assert.equal(kind('testTimeoutFailure'), 'timeout');
  assert.equal(kind('hookFailed'), 'hook failed');
  assert.equal(kind('cancelledByParent'), 'cancelled');
  assert.equal(kind('testCodeFailure'), null);
  assert.equal(kind('someNewType'), 'someNewType');
  assert.deepEqual(parseFailures(block('t', 'subtestsFailed')), []);
  assert.deepEqual(parseFailures(undefined), []);
  assert.deepEqual(parseFailures(null), []);
  assert.deepEqual(parseFailures(TAP(3, 0) + 'ok 1 - fine\n'), []);
});

test('parseFailures maps paths with short: a location, a file:// location and a name that is a path', () => {
  const short = (p) => path.basename(p);
  assert.equal(parseFailures(block('t', 'testCodeFailure'), short)[0].location, 'a.test.mjs:4');
  const url = block('t', 'testCodeFailure', "  location: 'file:///tmp/x/a.test.mjs:4:1'\n");
  assert.equal(parseFailures(url, short)[0].location, 'a.test.mjs:4');
  const crash = block('/tmp/x/crash.test.mjs', 'testCodeFailure', "  location: '/tmp/x/crash.test.mjs:1:1'\n");
  assert.equal(parseFailures(crash, short)[0].name, 'crash.test.mjs');
  assert.equal(parseFailures(block('/tmp/x/crash.test.mjs', 'testCodeFailure', ''), short)[0].name, 'crash.test.mjs');
  assert.equal(parseFailures(block('t', 'testCodeFailure', ''), short)[0].location, null);
});

test('parseFailures keeps a test name that starts with a slash but is not the test file', () => {
  const short = (p) => path.basename(p);
  const tap = "# Subtest: /api/group\n    # Subtest: /api/state gives the plans\n"
    + "    not ok 1 - /api/state gives the plans\n      ---\n      location: '/tmp/x/a.test.mjs:6:3'\n      failureType: 'testCodeFailure'\n      ...\n"
    + block('/api/insights', 'testCodeFailure').replace('not ok 1', 'not ok 2');
  assert.deepEqual(parseFailures(tap, short).map((e) => e.name), ['/api/group > /api/state gives the plans', '/api/insights']);
  const wrapped = "# Subtest: /tmp/x/a.test.mjs\n    # Subtest: bad\n"
    + "    not ok 1 - bad\n      ---\n      location: '/tmp/x/a.test.mjs:4:3'\n      failureType: 'testCodeFailure'\n      ...\n";
  assert.equal(parseFailures(wrapped, short)[0].name, 'a.test.mjs > bad', 'a file wrapper parent is shortened');
  const helper = wrapped.replace("'/tmp/x/a.test.mjs:4:3'", "'/tmp/x/helper.mjs:4:3'");
  assert.equal(parseFailures(helper, short)[0].name, '/tmp/x/a.test.mjs > bad', 'without testFile only the location file is known');
  assert.equal(parseFailures(helper, short, '/tmp/x/a.test.mjs')[0].name, 'a.test.mjs > bad', 'testFile shortens the wrapper of a test from a helper');
});

test('parseFailures keeps a name on one line, and reads location and failureType only at the block indent', () => {
  assert.equal(parseFailures("not ok 1 - a\\nb \\\\ c \\# d\n")[0].name, 'a\\nb \\ c # d');
  const deep = "not ok 1 - t\n  ---\n  error: |-\n    line1\n    location: '/tmp/y/other.mjs:9:9'\n    failureType: 'hookFailed'\n  ...\n";
  const [e] = parseFailures(deep);
  assert.equal(e.location, null);
  assert.equal(e.kind, null);
});

test('failLogText gives one block per failure, a block for a failed file with no names, or no failing tests', () => {
  const text = failLogText([
    { file: 'a.test.mjs', why: '1 failed', failures: [{ name: 'g > bad', location: 'a.test.mjs:3', kind: null, text: "error: 'x'" }] },
    { file: 'b.test.mjs', why: 'exit 1', failures: [{ name: 'slow', location: null, kind: 'timeout', text: 'error: t' }] },
    { file: 'x.test.mjs', why: 'no test counts', failures: [] },
    { file: 'ok.test.mjs', why: null, failures: [] },
  ]);
  assert.match(text, /^## a\.test\.mjs > g > bad \(a\.test\.mjs:3\)\n\nerror: 'x'\n$/m);
  assert.match(text, /^## b\.test\.mjs > slow \(no location\) \[timeout\]$/m);
  assert.match(text, /^## x\.test\.mjs: no test counts \(no test names in the TAP output\)$/m);
  assert.doesNotMatch(text, /ok\.test\.mjs|no failing tests/);
  assert.equal(failLogText([{ file: 'ok.test.mjs', why: null, failures: [] }]), 'no failing tests\n');
  assert.equal(failLogText([]), 'no failing tests\n');
});

test('rowOf gives ok only for a clean result, and names the first failed condition', () => {
  const clean = { error: null, signal: null, status: 0, stdout: TAP(3, 0), stderr: TIME };
  assert.deepEqual(rowOf('a.test.mjs', clean), { file: 'a.test.mjs', wallS: 1.5, cpuS: 0.5, cores: 0.3, pass: 3, fail: 0, failures: [], ok: true, why: null });
  const one = rowOf('a', { ...clean, status: 1, stdout: block('bad', 'testCodeFailure') + TAP(0, 1) }, (p) => path.basename(p));
  assert.deepEqual(one.failures, [{ name: 'bad', location: 'a.test.mjs:4', kind: null }]);
  assert.equal(rowOf('a', { ...clean, status: 1, stdout: TAP(1, 2) }).why, '2 failed');
  assert.equal(rowOf('a', { ...clean, status: 1 }).why, 'exit 1');
  const killed = rowOf('a', { ...clean, status: null, signal: 'SIGKILL' });
  assert.equal(killed.why, 'signal SIGKILL');
  assert.equal(killed.ok, false);
  assert.equal(rowOf('a', { ...clean, error: { code: 'output limit' } }).why, 'spawn error: output limit');
  assert.equal(rowOf('a', { ...clean, stderr: 'user 0.4\nsys 0.1\n' }).why, 'no time output');
  assert.equal(rowOf('a', { ...clean, stdout: 'TAP version 13\nok 1 - x\n' }).why, 'no test counts');
  assert.equal(rowOf('a', { ...clean, stderr: 'real 0.00\nuser 0.00\nsys 0.00\n' }).cores, 0);
});

test('failureLines gives one line per failure, a placeholder for failed tests with no names, and none for a clean row', () => {
  assert.deepEqual(failureLines({ fail: 1, failures: [
    { name: 'g > bad', location: 'a.test.mjs:3', kind: null },
    { name: 'slow', location: null, kind: 'timeout' },
  ] }), ['  not ok  g > bad  (a.test.mjs:3)', '  not ok  slow  [timeout]']);
  assert.deepEqual(failureLines({ fail: 2, failures: [] }), ['  not ok  (no test names in the TAP output)']);
  assert.deepEqual(failureLines({ fail: 0, failures: [] }), []);
});

test('costRows sorts by CPU seconds, largest first', () => {
  const a = rowOf('a', { status: 0, signal: null, stdout: TAP(1, 0), stderr: 'real 10\nuser 15\nsys 5\n' });
  const b = rowOf('b', { status: 0, signal: null, stdout: TAP(1, 0), stderr: 'real 5\nuser 0.5\nsys 0.5\n' });
  assert.equal(a.cores, 2);
  assert.equal(b.cores, 0.2);
  assert.deepEqual(costRows([b, a]).map((r) => r.file), ['a', 'b']);
});

test('defaultFiles lists the npm test files, sorted and relative, and skips other files', (t) => {
  const dir = folder(t, {
    'apps/x/test/b.test.mjs': '', 'apps/x/test/helper.mjs': '', 'apps/a/test/z.test.mjs': '',
    'test/c.test.mjs': '', 'docs/a.test.mjs': '',
  });
  assert.deepEqual(defaultFiles(dir), ['apps/a/test/z.test.mjs', 'apps/x/test/b.test.mjs', 'test/c.test.mjs']);
});

test('busyCode holds the parent check, and only the busy form holds a loop', () => {
  const busy = busyCode(false, 123), idle = busyCode(true, 123);
  assert.match(busy, /const P = 123;/);
  assert.match(busy, /for \(;;\)/);
  assert.match(busy, /process\.ppid !== P\) process\.exit\(0\)/);
  assert.match(idle, /const P = 123;/);
  assert.match(idle, /setInterval/);
  assert.match(idle, /process\.ppid !== P\) process\.exit\(0\)/);
  assert.doesNotMatch(idle, /for \(;;\)/);
});

test('the script measures each file: a table with pass, fail and crash rows, a total and the busy count', (t) => {
  const dir = folder(t, { 'pass.test.mjs': PASS, 'fail.test.mjs': FAIL, 'crash.test.mjs': CRASH });
  const r = run([path.join(dir, 'pass.test.mjs'), path.join(dir, 'fail.test.mjs'), path.join(dir, 'crash.test.mjs')]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const lines = r.stdout.split('\n');
  const line = (name) => lines.find((l) => l.startsWith(name + ' '));
  const after = (name) => lines[lines.findIndex((l) => l.startsWith(name + ' ')) + 1];
  assert.match(line('pass.test.mjs'), /\s1\s+0\s*$/, 'pass 1, fail 0, no why');
  assert.doesNotMatch(after('pass.test.mjs'), /not ok/);
  assert.match(line('fail.test.mjs'), /\s0\s+1\s+1 failed$/);
  assert.match(after('fail.test.mjs'), /^ {2}not ok {2}bad {2}\(fail\.test\.mjs:3\)$/);
  const crash = line('crash.test.mjs');
  assert.ok(crash, r.stdout);
  assert.match(crash, /\S\s*$/);
  assert.doesNotMatch(crash, /\s0\s*$/, 'the crash row names a why');
  assert.match(after('crash.test.mjs'), /^ {2}not ok {2}[^/]*crash\.test\.mjs/, 'the crash line holds no absolute path');
  assert.equal(lines.filter((l) => l.startsWith('  not ok')).length, 2);
  assert.match(r.stdout, /^total\s/m);
  assert.match(r.stdout, /^busy: 0$/m);
  assert.match(r.stdout, /^cores available: \d+$/m);
  // the crashed file: the runner reports the killed file as one failure (and no pass), so the row says why
  const j = run(['--json', path.join(dir, 'crash.test.mjs')]);
  assert.equal(j.status, 1, j.stdout + j.stderr);
  const [row] = JSON.parse(j.stdout).rows;
  assert.deepEqual([row.ok, row.pass, row.fail, row.why], [false, 0, 1, '1 failed']);
});

test('a file under a ..cache folder is shown relative to the repo root from another cwd', (t) => {
  const root = path.dirname(path.dirname(SCRIPT));
  const dir = mkdtempSync(path.join(root, '..cache-'));
  const cwd = folder(t, {});
  try {
    const file = path.join(dir, 'pass.test.mjs');
    writeFileSync(file, PASS);
    const r = run(['--json', file], { cwd });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(JSON.parse(r.stdout).rows[0].file, path.relative(root, file));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--json gives busy, coresAvailable and the rows with all keys', (t) => {
  const dir = folder(t, { 'pass.test.mjs': PASS });
  const r = run(['--json', path.join(dir, 'pass.test.mjs')]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.busy, 0);
  assert.equal(typeof j.coresAvailable, 'number');
  assert.equal(j.rows.length, 1);
  assert.deepEqual(Object.keys(j.rows[0]).sort(), ['cores', 'cpuS', 'fail', 'failures', 'file', 'ok', 'pass', 'wallS', 'why']);
  assert.equal(j.rows[0].ok, true);
  assert.equal(j.rows[0].pass, 1);
  assert.deepEqual(j.rows[0].failures, []);
});

test('--json gives the failures of a failed file with name, file:line and kind', (t) => {
  const dir = folder(t, { 'fail.test.mjs': FAIL });
  const r = run(['--json', path.join(dir, 'fail.test.mjs')]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).rows[0].failures, [{ name: 'bad', location: 'fail.test.mjs:3', kind: null }]);
});

test('the table names a failing test inside a describe by its path, and a timeout by its kind', (t) => {
  const dir = folder(t, { 'group.test.mjs': GROUP, 'timeout.test.mjs': TIMEOUT });
  const r = run([path.join(dir, 'group.test.mjs'), path.join(dir, 'timeout.test.mjs')]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const lines = r.stdout.split('\n');
  const after = (name) => lines[lines.findIndex((l) => l.startsWith(name + ' ')) + 1];
  assert.match(after('group.test.mjs'), /^ {2}not ok {2}group > inner bad {2}\(group\.test\.mjs:5\)$/);
  assert.equal(lines.filter((l) => /not ok {2}group {2}/.test(l)).length, 0, 'no line for the parent');
  assert.match(lines.find((l) => l.startsWith('timeout.test.mjs ')), /\s0\s+exit 1$/, 'fail 0, why exit 1');
  assert.match(after('timeout.test.mjs'), /^ {2}not ok {2}waits {2}\(timeout\.test\.mjs:2\) {2}\[timeout\]$/);
});

test('--fail-log writes the failure text of each failing test, or no failing tests', (t) => {
  const dir = folder(t, { 'fail.test.mjs': FAIL, 'pass.test.mjs': PASS });
  const log = path.join(dir, 'fail.log');
  const r = run(['--fail-log', log, path.join(dir, 'fail.test.mjs')]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const text = readFileSync(log, 'utf8');
  assert.match(text, /^## fail\.test\.mjs > bad \(fail\.test\.mjs:3\)$/m);
  assert.match(text, /^error: /m);
  assert.match(text, /1 == 2/);
  const okLog = path.join(dir, 'ok.log');
  const p = run(['--fail-log', okLog, path.join(dir, 'pass.test.mjs')]);
  assert.equal(p.status, 0, p.stdout + p.stderr);
  assert.equal(readFileSync(okLog, 'utf8'), 'no failing tests\n');
});

test('a --fail-log that cannot be written exits 2 with a message', { skip: process.getuid?.() === 0 && 'root can write a read-only folder' }, (t) => {
  const dir = folder(t, { 'pass.test.mjs': PASS, 'fail.test.mjs': FAIL });
  const ro = path.join(dir, 'ro');
  mkdirSync(ro);
  chmodSync(ro, 0o555);
  try {
    const r = run(['--fail-log', path.join(ro, 'log'), path.join(dir, 'pass.test.mjs')]);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /cannot write --fail-log/);
    // exit 2 also wins over the exit 1 of a failed test file
    const f = run(['--fail-log', path.join(ro, 'log2'), path.join(dir, 'fail.test.mjs')]);
    assert.equal(f.status, 2, f.stdout + f.stderr);
    assert.match(f.stderr, /cannot write --fail-log/);
  } finally {
    chmodSync(ro, 0o755);
  }
});

test('--fail-log refuses a path that exists, also a test file of the same run or a link to a missing file, and leaves it as it was', (t) => {
  const dir = folder(t, { 'pass.test.mjs': PASS, 'old.log': 'keep me\n' });
  const file = path.join(dir, 'pass.test.mjs'), old = path.join(dir, 'old.log');
  const pids = path.join(dir, 'pids.txt');
  const link = path.join(dir, 'dangling.log');
  symlinkSync(path.join(dir, 'missing-target'), link);
  for (const target of [old, file, link]) {
    const r = run(['--fail-log', target, file], { env: { ...ENV, TEST_COST_PID_FILE: pids } });
    assert.equal(r.status, 2, target);
    assert.match(r.stderr, /usage: node scripts\/test-cost\.mjs/);
  }
  assert.equal(readFileSync(old, 'utf8'), 'keep me\n');
  assert.equal(readFileSync(file, 'utf8'), PASS);
  assert.equal(existsSync(pids), false, 'no test ran');
});

test('--busy 2 starts two load processes and stops them before it ends', (t) => {
  const dir = folder(t, { 'pass.test.mjs': PASS });
  const pidFile = path.join(dir, 'pids.txt');
  const r = run(['--busy', '2', '--json', path.join(dir, 'pass.test.mjs')], { env: { ...ENV, TEST_COST_PID_FILE: pidFile } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.busy, 2);
  assert.equal(typeof j.coresAvailable, 'number');
  const pids = pidsOf(pidFile);
  assert.equal(pids.filter(([k]) => k === 'busy').length, 2);
  assert.equal(pids.filter(([k]) => k === 'test').length, 1);
  for (const [, pid] of pids) assert.equal(alive(+pid), false, 'process ' + pid + ' still runs');
});

test('SIGTERM stops the running test and the load processes, ends with exit 143, and writes no --fail-log', async (t) => {
  const dir = folder(t, { 'slow.test.mjs': SLOW });
  const pidFile = path.join(dir, 'pids.txt');
  const log = path.join(dir, 'stopped.log');
  const child = spawn(process.execPath, [SCRIPT, '--busy', '1', '--fail-log', log, path.join(dir, 'slow.test.mjs')],
    { env: { ...ENV, TEST_COST_PID_FILE: pidFile }, stdio: 'ignore' });
  t.after(() => { if (child.exitCode == null && child.signalCode == null) child.kill('SIGKILL'); });
  const exited = new Promise((r) => child.once('exit', (code, signal) => r({ code, signal })));
  await until(() => pidsOf(pidFile).some(([k]) => k === 'test'), 'the test PID');
  const sent = Date.now();
  child.kill('SIGTERM');
  const res = await exited;
  assert.ok(Date.now() - sent < 5000, 'ended within 5 s');
  assert.deepEqual(res, { code: 143, signal: null });
  assert.equal(existsSync(log), false, 'a stopped run writes no log');
  for (const [, pid] of pidsOf(pidFile)) await until(() => !alive(+pid), 'the end of ' + pid, 5000);
});

test('a load process ends by itself when its parent is gone', async () => {
  const code = `const { spawn } = require('child_process');
const c = spawn(process.execPath, ['-e', ${JSON.stringify(busyCode(true, 0))}.replace('const P = 0;', 'const P = ' + process.pid + ';')], { detached: true, stdio: 'ignore' });
console.log(c.pid); c.unref(); process.exit(0);`;
  const r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8' });
  const pid = +r.stdout.trim();
  assert.ok(pid > 0, r.stdout + r.stderr);
  await until(() => !alive(pid), 'the load process to end', 5000);
});

test('a load process whose parent was gone before it started ends at once', async () => {
  const gone = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' });
  const pid = +gone.stdout.trim();
  const c = spawn(process.execPath, ['-e', busyCode(true, pid)], { stdio: 'ignore' });
  const started = Date.now();
  const code = await new Promise((r) => c.once('exit', r));
  assert.equal(code, 0);
  assert.ok(Date.now() - started < 5000);
});

test('a relative file name resolves against the current folder', (t) => {
  const dir = folder(t, { 'pass.test.mjs': PASS });
  const r = run(['--json', 'pass.test.mjs'], { cwd: dir });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(JSON.parse(r.stdout).rows[0].file, 'pass.test.mjs');
});

test('a test file below a folder named ..cache keeps its folder in the name', (t) => {
  const dir = folder(t, { '..cache/pass.test.mjs': PASS });
  const r = run(['--json', path.join('..cache', 'pass.test.mjs')], { cwd: dir });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(JSON.parse(r.stdout).rows[0].file, path.join('..cache', 'pass.test.mjs'));
  const outside = run(['--json', path.join(dir, '..cache', 'pass.test.mjs')]);
  assert.equal(outside.status, 0, outside.stdout + outside.stderr);
  assert.equal(JSON.parse(outside.stdout).rows[0].file, 'pass.test.mjs');
});

test('bad arguments print the usage and exit 2', (t) => {
  const dir = folder(t, { 'a-file.txt': 'x\n' });
  const pids = path.join(dir, 'pids.txt');
  for (const args of [['no-such-file.test.mjs'], ['--busy', '0'], ['--busy', 'x'], ['--busy'],
    ['--fail-log'], ['--fail-log', '--json'], ['--fail-log', '/no/such/folder/x.log'], ['--fail-log', path.join(dir, 'a-file.txt', 'x.log')]]) {
    const r = run(args, { env: { ...ENV, TEST_COST_PID_FILE: pids } });
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /usage: node scripts\/test-cost\.mjs/);
  }
  assert.equal(existsSync(pids), false, 'no test ran');
  assert.equal(readFileSync(path.join(dir, 'a-file.txt'), 'utf8'), 'x\n');
});
