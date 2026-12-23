import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { makeHereSpeed } from './here-speed.mjs';
import { BENCH_V, readScore, writeScore } from '../../../test-worker/bench.mjs';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'here-speed-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const HOUR = 60 * 60 * 1000;
let n = 0;
/** A made-up good score measured at `at`. */
const scoreAt = (at, v = BENCH_V) => ({ v, ms: 35000, runs: [35000, 35000, 35000], at });

/**
 * Makes a speed check with a fake clock (`tick(ms)` moves it), a temp file and a fake measure that gives `result`
 * (a function of the call number, or a value). Gives `{ h, file, lines, calls, tick }`.
 */
function fake({ result = () => ({ ok: true }), quiet = () => true, file, ...over } = {}) {
  let t = 1_800_000_000_000;
  const f = file || path.join(tmp, `speed-${++n}`, 'test-speed.json');
  const lines = [];
  const calls = [];
  const measure = async (args) => {
    calls.push(args);
    const r = typeof result === 'function' ? await result(calls.length, args) : result;
    return r?.ok && !r.score ? { ok: true, score: scoreAt(t) } : r;
  };
  const h = makeHereSpeed({ file: f, quiet, measure, now: () => t, log: (l) => lines.push(l), ...over });
  return { h, file: f, lines, calls, tick: (ms) => { t += ms; }, now: () => t };
}

test('no file and a quiet line: check() measures once and writes the score; state() gives it', async () => {
  const quiet = () => true;
  const mark = () => '7';
  const s = fake({ quiet, mark });
  assert.deepEqual(s.h.state(), { speed: null, measuring: false });
  await s.h.check();
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].quiet, quiet, 'the measure reads the quiet rule of the caller');
  assert.equal(s.calls[0].mark, mark, 'the measure reads the mark of the caller');
  assert.ok(s.calls[0].signal instanceof AbortSignal);
  assert.deepEqual(readScore(s.file, s.now()), scoreAt(s.now()));
  assert.deepEqual(s.h.state(), { speed: scoreAt(s.now()), measuring: false });
  assert.deepEqual(s.lines, ['test workers: this computer speed 35 s']);
  assert.deepEqual(readdirSync(path.dirname(s.file)), ['test-speed.json'], 'no temp file stays');
});

test('a fresh file → no measure; a file of another v → one measure', async () => {
  const fresh = fake();
  writeScore(fresh.file, scoreAt(fresh.now() - HOUR));
  await fresh.h.check();
  assert.equal(fresh.calls.length, 0);
  const old = fake();
  writeScore(old.file, scoreAt(old.now() - HOUR, BENCH_V + 1));
  await old.h.check();
  assert.equal(old.calls.length, 1);
  assert.equal(readScore(old.file, old.now()).v, BENCH_V);
});

test('quiet() false → no measure and no log line; quiet() that throws → no measure, no throw', async () => {
  const busy = fake({ quiet: () => false });
  await busy.h.check();
  assert.equal(busy.calls.length, 0);
  assert.deepEqual(busy.lines, []);
  const bad = fake({ quiet: () => { throw new Error('pool read'); } });
  await bad.h.check();
  assert.equal(bad.calls.length, 0);
  assert.deepEqual(bad.lines, []);
});

test('a second check() while a measure runs → no second measure; measuring is true meanwhile', async () => {
  let release;
  const s = fake({ result: () => new Promise((r) => { release = () => r({ ok: true }); }) });
  const first = s.h.check();
  assert.equal(s.h.state().measuring, true);
  await s.h.check();
  assert.equal(s.calls.length, 1);
  release();
  await first;
  assert.equal(s.h.state().measuring, false);
});

test('busy, failed and a score that cannot be saved: the log line, the old file stays, and no new measure for one hour', async () => {
  const blocker = path.join(tmp, 'blocker');
  writeFileSync(blocker, 'a file, not a folder\n');
  const cases = [
    [{ ok: false, why: 'busy' }, 'test workers: this computer speed not measured (busy)', undefined],
    [{ ok: false, why: 'failed' }, 'test workers: this computer speed not measured (failed)', undefined],
    [{ ok: true }, 'test workers: this computer speed not saved', path.join(blocker, 'test-speed.json')],
  ];
  for (const [result, line, file] of cases) {
    const s = fake({ result, file });
    const oldAt = s.now() - 25 * HOUR;
    if (!file) writeScore(s.file, scoreAt(oldAt));
    await s.h.check();
    assert.equal(s.calls.length, 1, line);
    assert.deepEqual(s.lines, [line]);
    if (!file) assert.deepEqual(readScore(s.file, s.now()), scoreAt(oldAt), 'the old file stays');
    s.tick(30 * 60 * 1000);
    await s.h.check();
    assert.equal(s.calls.length, 1, `${line}: 30 min later no measure`);
    s.tick(31 * 60 * 1000);
    await s.h.check();
    assert.equal(s.calls.length, 2, `${line}: 61 min later one measure`);
  }
});

test('a measure that throws → one fixed log line, and measuring is false again', async () => {
  const s = fake({ result: () => { throw new Error('sk-test-0000 in a message'); } });
  await s.h.check();
  assert.deepEqual(s.lines, ['test workers: this computer speed check failed']);
  assert.equal(s.h.state().measuring, false);
  assert.equal(existsSync(s.file), false);
});

test('start() and stop(): the first timer measures; stop() during a measure aborts it, and no more calls follow', async () => {
  const s = fake({
    firstMs: 10, checkMs: 20,
    result: (i, { signal }) => new Promise((r) => signal.addEventListener('abort', () => r({ ok: false, why: 'stopped' }))),
  });
  s.h.start();
  for (let i = 0; i < 100 && !s.calls.length; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(s.calls.length, 1, 'the first timer measured');
  assert.equal(s.h.state().measuring, true);
  s.h.stop();
  assert.equal(s.calls[0].signal.aborted, true);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(s.calls.length, 1, 'no more calls after stop()');
  assert.equal(s.h.state().measuring, false);
  assert.deepEqual(s.lines, [], 'a stop logs nothing');
});

// stop() comes before the first run's spawn, so no workload starts: the test proves only that the default measure is wired
test('the default measure: check() runs the real measure(), and stop() ends it within 3 s with no score file', async () => {
  const file = path.join(tmp, 'real', 'test-speed.json');
  const lines = [];
  const h = makeHereSpeed({ file, quiet: () => true, log: (l) => lines.push(l) });
  const run = h.check();
  assert.equal(h.state().measuring, true, 'the default measure runs (an undefined measure would end at once)');
  const t0 = Date.now();
  h.stop();
  await run;
  assert.ok(Date.now() - t0 < 3000);
  assert.equal(h.state().measuring, false);
  assert.equal(existsSync(file), false);
  assert.deepEqual(lines, []);
});
