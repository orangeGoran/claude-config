import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  BENCH_FILES, BENCH_V, lineMark, main, makeWorkerBench, measure, readScore, runOnce, scoreStale, writeScore,
} from '../bench.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TINY = path.join(HERE, 'fixtures', 'tiny.bench.mjs');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'bench-test-'));
after(() => rmSync(tmp, { recursive: true, force: true }));
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const HOUR = 60 * 60 * 1000;

/** Gives a fake run that answers the values in order (each after `ms` ms, or null at once when its signal aborts). */
function fakeRun(values, { ms = 0 } = {}) {
  const calls = [];
  const run = ({ signal }) => {
    const i = calls.length;
    const call = { signal };
    calls.push(call);
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve(values[i % values.length]), ms);
      signal?.addEventListener('abort', () => { clearTimeout(t); call.aborted = true; resolve(null); }, { once: true });
    });
  };
  return { run, calls };
}

/** Waits until `fn()` is true, at most `ms`. Gives the last value. */
async function until(fn, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await nap(25);
  }
  return fn();
}

/** Gives true when the pid is gone (process.kill(pid, 0) throws ESRCH). */
function gone(pid) {
  try { process.kill(pid, 0); return false; } catch (e) { return e.code === 'ESRCH'; }
}

test('the workload files exist and end in .bench.mjs, so npm test never runs them', () => {
  assert.equal(BENCH_FILES.length, 4);
  for (const f of BENCH_FILES) {
    assert.ok(existsSync(f), f);
    assert.match(f, /\.bench\.mjs$/);
  }
});

test('measure() gives the rounded average of 3 clean runs, the version and the time of the fake clock', async () => {
  const { run, calls } = fakeRun([40200, 39600, 40200]);
  const r = await measure({ run, now: () => 1234 });
  assert.deepEqual(r, { ok: true, score: { v: BENCH_V, ms: 40000, runs: [40200, 39600, 40200], at: 1234 } });
  assert.equal(calls.length, 3);
});

test('measure(): a false quiet() read in the middle of run 2 stops that run at once and drops it; a 4th run is made', async () => {
  const { run, calls } = fakeRun([100, 100, 100, 100], { ms: 50 });
  // false only for one read while run 2 runs (the read before run 2 comes before its call, so it is true)
  let fired = false;
  const quiet = () => {
    if (!fired && calls.length === 2) { fired = true; return false; }
    return true;
  };
  const r = await measure({ run, quiet, quietMs: 10 });
  assert.equal(fired, true);
  assert.equal(r.ok, true);
  assert.equal(r.score.runs.length, 3);
  assert.equal(calls.length, 4, 'run 2 was dropped, so a 4th run was made');
  assert.equal(calls[1].aborted, true, 'run 2 saw its signal abort');
  assert.equal(calls[1].signal.aborted, true);
});

test('measure(): a mark() that changes during run 2 (a ticket started and ended between two reads) drops run 2', async () => {
  const { run, calls } = fakeRun([100]);
  const marks = ['7', '7', '7', '8', '8', '8', '8', '8'];
  let m = 0;
  const r = await measure({ run, mark: () => marks[m++] });
  assert.equal(r.ok, true);
  assert.equal(r.score.runs.length, 3);
  assert.equal(calls.length, 4);
});

test('measure(): a mark() that changes in the middle of run 2 (quiet() always true) stops that run at once and drops it', async () => {
  const { run, calls } = fakeRun([100, 100, 100, 100], { ms: 50 });
  // the mark is '7' until run 2 runs, then '8' (a ticket made during run 2)
  const mark = () => (calls.length >= 2 ? '8' : '7');
  const r = await measure({ run, mark, quietMs: 10 });
  assert.equal(r.ok, true);
  assert.equal(r.score.runs.length, 3);
  assert.equal(calls.length, 4, 'run 2 was dropped, so a 4th run was made');
  assert.equal(calls[1].aborted, true, 'run 2 saw its signal abort');
  assert.notEqual(calls[0].aborted, true, 'run 1 was not stopped');
});

test('makeWorkerBench(): the quiet rule and the mark that the measure gets read the pool (a live ticket → not quiet; line.seq → the mark)', async () => {
  const pool = mkdtempSync(path.join(tmp, 'pool-'));
  const seen = [];
  const measure = async ({ quiet, mark }) => {
    seen.push({ quiet: quiet(), mark: mark() });
    writeFileSync(path.join(pool, 'line.seq'), '41\n');
    writeFileSync(path.join(pool, 'ticket-000000000041.lock'), JSON.stringify({ pid: process.pid, need: 1, state: 'run', cores: 1 }) + '\n');
    seen.push({ quiet: quiet(), mark: mark() });
    return { ok: false, why: 'stopped' };
  };
  const wb = makeWorkerBench({ name: 'mini', speedFile: path.join(pool, 'speed.json'), pool, measure, log: () => {} });
  await wb.run(new AbortController().signal);
  assert.deepEqual(seen, [{ quiet: true, mark: '' }, { quiet: false, mark: '41' }]);
});

test('lineMark() gives the trimmed text of line.seq, or an empty text with no file', () => {
  const dir = mkdtempSync(path.join(tmp, 'pool-'));
  assert.equal(lineMark(dir), '');
  writeFileSync(path.join(dir, 'line.seq'), '12\n');
  assert.equal(lineMark(dir), '12');
});

test('measure(): a line that is never quiet → busy with no run; a quiet() that throws → busy; runs that fail → failed after 6 tries', async () => {
  const a = fakeRun([100]);
  assert.deepEqual(await measure({ run: a.run, quiet: () => false }), { ok: false, why: 'busy' });
  assert.equal(a.calls.length, 0);
  const b = fakeRun([100]);
  assert.deepEqual(await measure({ run: b.run, quiet: () => { throw new Error('read'); } }), { ok: false, why: 'busy' });
  assert.equal(b.calls.length, 0);
  const c = fakeRun([null]);
  assert.deepEqual(await measure({ run: c.run }), { ok: false, why: 'failed' });
  assert.equal(c.calls.length, 6);
});

test('measure(): an abort gives stopped at once and the run sees its signal abort; an aborted signal makes no run', async () => {
  const ac = new AbortController();
  const { run, calls } = fakeRun([100], { ms: 60000 });
  setTimeout(() => ac.abort(), 20);
  const t0 = Date.now();
  assert.deepEqual(await measure({ run, signal: ac.signal }), { ok: false, why: 'stopped' });
  assert.ok(Date.now() - t0 < 100, 'within 100 ms');
  assert.equal(calls[0].signal.aborted, true);
  const d = fakeRun([100]);
  const done = new AbortController();
  done.abort();
  assert.deepEqual(await measure({ run: d.run, signal: done.signal }), { ok: false, why: 'stopped' });
  assert.equal(d.calls.length, 0);
});

test('readScore() takes only a good file; writeScore() then readScore() gives the same object and leaves no temp file', () => {
  const dir = mkdtempSync(path.join(tmp, 'score-'));
  const f = path.join(dir, 'speed.json');
  const now = 10 * HOUR;
  const good = { v: 1, ms: 40000, runs: [40200, 39600, 40200], at: now - HOUR };
  const put = (x) => writeFileSync(f, typeof x === 'string' ? x : JSON.stringify(x));
  put(good);
  assert.deepEqual(readScore(f, now), good);
  assert.equal(readScore(path.join(dir, 'none.json'), now), null);
  for (const bad of ['{bad', { ...good, ms: 0 }, { ...good, ms: '40000' }, { ...good, v: 0 }, { ...good, at: now + 10 * 60 * 1000 }, { v: 1, ms: 40000, at: 5 }]) {
    put(bad);
    assert.equal(readScore(f, now), null, JSON.stringify(bad));
  }
  const g = path.join(dir, 'sub', 'test-speed.json');
  writeScore(g, good);
  assert.deepEqual(readScore(g, now), good);
  assert.deepEqual(readdirSync(path.dirname(g)).filter((x) => x.startsWith('.tmp-')), []);
});

test('scoreStale(): null, another version and a 24 h old score are stale; a score of 23 h 59 min is not', () => {
  const now = 100 * HOUR;
  assert.equal(scoreStale(null, now), true);
  assert.equal(scoreStale({ v: BENCH_V + 1, ms: 1, runs: [], at: now }, now), true);
  assert.equal(scoreStale({ v: BENCH_V, ms: 1, runs: [], at: now - 24 * HOUR + 60000 }, now), false);
  assert.equal(scoreStale({ v: BENCH_V, ms: 1, runs: [], at: now - 24 * HOUR }, now), true);
});

test('the real runOnce(): a passing file gives a time; a failing file gives null; the env has no CHECK_SLOT_*, NODE_OPTIONS or caller NODE_TEST_CONTEXT key', async () => {
  const envFile = path.join(tmp, 'env.json');
  const ms = await runOnce({ files: [TINY], env: { ...process.env, CHECK_SLOT_DIR: '/tmp/x', NODE_OPTIONS: '--no-warnings', NODE_TEST_CONTEXT: 'bench-test-made-up', BENCH_KEEP: 'yes', BENCH_TEST_ENV_FILE: envFile } });
  assert.equal(typeof ms, 'number');
  assert.ok(ms > 0);
  const { tmp: runDir, ctx, ...seenEnv } = JSON.parse(readFileSync(envFile, 'utf8'));
  assert.deepEqual(seenEnv, { dir: 'none', opts: 'none', keep: 'yes' });
  assert.notEqual(ctx, 'bench-test-made-up', 'the NODE_TEST_CONTEXT of the caller does not reach the workload (the inner runner may set its own)');
  assert.match(path.basename(runDir), /^bench-run-/, 'the run gets its own temp folder');
  assert.equal(existsSync(runDir), false, 'the run folder is removed when the run ends');
  const bad = path.join(tmp, 'fail.bench.mjs');
  writeFileSync(bad, "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('fails', () => assert.fail('made-up failure'));\n");
  assert.equal(await runOnce({ files: [bad] }), null);
});

/** Writes a test file that writes its own pid to BENCH_TEST_PID_FILE and then waits 30 s (with `trap`, it ignores SIGTERM). */
function sleeper(name, { trap = false } = {}) {
  const f = path.join(tmp, name);
  writeFileSync(f, "import { test } from 'node:test';\nimport { writeFileSync } from 'node:fs';\n" +
    (trap ? "process.on('SIGTERM', () => {});\n" : '') +
    "test('sleeps', async () => { writeFileSync(process.env.BENCH_TEST_PID_FILE, String(process.pid) + '\\n' + process.env.BENCH_TMP_DIR); " +
    'await new Promise((r) => setTimeout(r, 30000)); });\n');
  return f;
}

/** Reads the pid of the pid file (its first line), waiting for it up to 5 s. */
async function pidOf(file) {
  await until(() => existsSync(file) && readFileSync(file, 'utf8').trim() !== '', 5000);
  return Number(readFileSync(file, 'utf8').split('\n')[0]);
}

/** Reads the run folder (BENCH_TMP_DIR) of the pid file: its second line. */
const runDirOf = (file) => readFileSync(file, 'utf8').split('\n')[1];

test('the real runOnce() past its time limit gives null and stops the whole group by its PID', async () => {
  const pidFile = path.join(tmp, 'limit.pid');
  const t0 = Date.now();
  const r = runOnce({ files: [sleeper('limit.bench.mjs')], limitMs: 2000, env: { ...process.env, BENCH_TEST_PID_FILE: pidFile } });
  const pid = await pidOf(pidFile);
  assert.equal(await r, null);
  assert.ok(Date.now() - t0 < 6000, 'within 6 s');
  assert.ok(await until(() => gone(pid), 3000), 'the test file process is gone');
});

test('the real runOnce() with an abort gives null only after the whole group is gone, and removes its run folder', async () => {
  const pidFile = path.join(tmp, 'abort.pid');
  const ac = new AbortController();
  const r = runOnce({ files: [sleeper('abort.bench.mjs')], signal: ac.signal, env: { ...process.env, BENCH_TEST_PID_FILE: pidFile } });
  const pid = await pidOf(pidFile);
  const runDir = runDirOf(pidFile);
  assert.equal(existsSync(runDir), true);
  ac.abort();
  assert.equal(await r, null);
  assert.ok(await until(() => gone(pid), 500), 'the test file process is gone when the promise ends');
  assert.equal(existsSync(runDir), false, 'the run folder of a stopped run is removed');
});

test('the real runOnce() with an abort stops a test file that ignores SIGTERM (the SIGKILL of the group after 2 s)', async () => {
  const pidFile = path.join(tmp, 'trap.pid');
  const ac = new AbortController();
  const r = runOnce({ files: [sleeper('trap.bench.mjs', { trap: true })], signal: ac.signal, env: { ...process.env, BENCH_TEST_PID_FILE: pidFile } });
  const pid = await pidOf(pidFile);
  const t0 = Date.now();
  ac.abort();
  assert.equal(await r, null);
  assert.ok(Date.now() - t0 >= 1900, 'the promise waits for the SIGKILL of the group');
  assert.ok(await until(() => gone(pid), 500), 'the test file process is gone when the promise ends');
});

test('the hand-run command prints one line per run and the average, or the score JSON; a bad option gives exit 2', async () => {
  const lines = [];
  const { run } = fakeRun([30000, 32000]);
  assert.equal(await main(['--runs', '2'], { run, log: (l) => lines.push(l) }), 0);
  assert.deepEqual(lines, ['run 1: 30.0 s', 'run 2: 32.0 s', `bench v${BENCH_V}: average 31.0 s`]);
  const json = [];
  assert.equal(await main(['--runs', '1', '--json'], { run: fakeRun([40000]).run, log: (l) => json.push(l) }), 0);
  assert.equal(JSON.parse(json[0]).ms, 40000);
  assert.equal(await main(['--runs', '1'], { run: fakeRun([null]).run, log: () => {} }), 1);
  assert.equal(await main(['--runs', '11'], { log: () => {} }), 2);
});
