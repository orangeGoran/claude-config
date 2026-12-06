// Tests for scripts/test-cost.mjs.
//   node --test test/test-cost.test.mjs
// Temp folders with tiny test files only. Every --busy run uses TEST_COST_BUSY_IDLE=1, so these tests add no CPU load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTime, parseCounts, rowOf, costRows, defaultFiles, busyCode } from '../scripts/test-cost.mjs';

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

test('rowOf gives ok only for a clean result, and names the first failed condition', () => {
  const clean = { error: null, signal: null, status: 0, stdout: TAP(3, 0), stderr: TIME };
  assert.deepEqual(rowOf('a.test.mjs', clean), { file: 'a.test.mjs', wallS: 1.5, cpuS: 0.5, cores: 0.3, pass: 3, fail: 0, ok: true, why: null });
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
  const line = (name) => r.stdout.split('\n').find((l) => l.startsWith(name + ' '));
  assert.match(line('pass.test.mjs'), /\s1\s+0\s*$/, 'pass 1, fail 0, no why');
  assert.match(line('fail.test.mjs'), /\s0\s+1\s+1 failed$/);
  const crash = line('crash.test.mjs');
  assert.ok(crash, r.stdout);
  assert.match(crash, /\S\s*$/);
  assert.doesNotMatch(crash, /\s0\s*$/, 'the crash row names a why');
  assert.match(r.stdout, /^total\s/m);
  assert.match(r.stdout, /^busy: 0$/m);
  assert.match(r.stdout, /^cores available: \d+$/m);
  // the crashed file: the runner reports the killed file as one failure (and no pass), so the row says why
  const j = run(['--json', path.join(dir, 'crash.test.mjs')]);
  assert.equal(j.status, 1, j.stdout + j.stderr);
  const [row] = JSON.parse(j.stdout).rows;
  assert.deepEqual([row.ok, row.pass, row.fail, row.why], [false, 0, 1, '1 failed']);
});

test('--json gives busy, coresAvailable and the rows with all keys', (t) => {
  const dir = folder(t, { 'pass.test.mjs': PASS });
  const r = run(['--json', path.join(dir, 'pass.test.mjs')]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.busy, 0);
  assert.equal(typeof j.coresAvailable, 'number');
  assert.equal(j.rows.length, 1);
  assert.deepEqual(Object.keys(j.rows[0]).sort(), ['cores', 'cpuS', 'fail', 'file', 'ok', 'pass', 'wallS', 'why']);
  assert.equal(j.rows[0].ok, true);
  assert.equal(j.rows[0].pass, 1);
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

test('SIGTERM stops the running test and the load processes, and ends with exit 143', async (t) => {
  const dir = folder(t, { 'slow.test.mjs': SLOW });
  const pidFile = path.join(dir, 'pids.txt');
  const child = spawn(process.execPath, [SCRIPT, '--busy', '1', path.join(dir, 'slow.test.mjs')],
    { env: { ...ENV, TEST_COST_PID_FILE: pidFile }, stdio: 'ignore' });
  t.after(() => { if (child.exitCode == null && child.signalCode == null) child.kill('SIGKILL'); });
  const exited = new Promise((r) => child.once('exit', (code, signal) => r({ code, signal })));
  await until(() => pidsOf(pidFile).some(([k]) => k === 'test'), 'the test PID');
  const sent = Date.now();
  child.kill('SIGTERM');
  const res = await exited;
  assert.ok(Date.now() - sent < 5000, 'ended within 5 s');
  assert.deepEqual(res, { code: 143, signal: null });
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

test('bad arguments print the usage and exit 2', () => {
  for (const args of [['no-such-file.test.mjs'], ['--busy', '0'], ['--busy', 'x'], ['--busy']]) {
    const r = run(args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /usage: node scripts\/test-cost\.mjs/);
  }
});
