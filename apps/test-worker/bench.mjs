// bench.mjs — the speed score of a test worker or of this computer: the average wall time of a fixed test workload.
//
// Usage: node apps/test-worker/bench.mjs [--runs <1-10>] [--json]
//
// The workload is the four `node:test` files in bench/ (`*.bench.mjs`, so npm test never runs them), run as one
// `node --test --test-concurrency=2` command. A measure makes 3 clean runs: a run counts only when the machine's own
// test line is quiet before it and at each read once a second, and `<pool>/line.seq` is the same before and after it.
// The worker (makeWorkerBench()) and the dashboard (features/test-workers/here-speed.mjs) use the same code and save
// `{ v, ms, runs, at }`. The hand-run command does no quiet check and writes no file.
// Guide: docs/plans-dashboard.md, "Test workers".
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  lineTickets, liveOldSlots, DEFAULT_STALE_MS,
} from '../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs';

/** The version of the workload. A score of another version is stale. v2: the SHA-256 part hashes 20× less, so a CPU with no SHA hardware is not slow by that part alone. */
export const BENCH_V = 2;
const HERE = path.dirname(fileURLToPath(import.meta.url));
/** The absolute paths of the workload files. */
export const BENCH_FILES = ['cpu', 'json', 'files', 'spawn'].map((n) => path.join(HERE, 'bench', `${n}.bench.mjs`));
/** The test concurrency of one workload run. */
export const BENCH_CONCURRENCY = 2;
/** The time limit (ms) of one workload run. */
export const RUN_LIMIT_MS = 3 * 60 * 1000;
/** The time (ms) between two reads of `quiet()` during a run. */
export const QUIET_MS = 1000;
/** The wait (ms) from the SIGTERM to the SIGKILL of a stopped workload group. */
const KILL_GRACE_MS = 2000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

/** Gives a copy of `env` with no `NODE_TEST_CONTEXT`, `NODE_OPTIONS` or `CHECK_SLOT_*` key. */
function cleanEnv(env) {
  return Object.fromEntries(Object.entries(env || {}).filter(([k]) => k !== 'NODE_TEST_CONTEXT' && k !== 'NODE_OPTIONS' && !k.startsWith('CHECK_SLOT_')));
}

/**
 * Runs the workload once: `node --test --test-concurrency=<concurrency> --test-timeout=60000 <files>` in its own
 * process group (detached, output ignored), with `env` minus `NODE_TEST_CONTEXT`, `NODE_OPTIONS` and `CHECK_SLOT_*`,
 * plus `BENCH_TMP_DIR`: a new temp folder for the workload files, removed when the run ends.
 * Gives a promise of the wall time in whole ms, or null when the run fails (exit not 0), passes `limitMs`, or
 * `signal` aborts. The last two stop the group by the PID of the child: SIGTERM, then SIGKILL of the group after 2 s;
 * the promise gives null only when the group is gone, so the next run never overlaps it.
 * Example: `await runOnce()` → 31840.
 */
export function runOnce({ files = BENCH_FILES, concurrency = BENCH_CONCURRENCY, limitMs = RUN_LIMIT_MS, env = process.env, signal } = {}) {
  return new Promise((resolve) => {
    if (signal?.aborted) { resolve(null); return; }
    let dir = null;
    const dropDir = () => { if (dir) { try { rmSync(dir, { recursive: true, force: true }); } catch { /* left for the OS */ } } };
    const t0 = performance.now();
    let child;
    try {
      dir = mkdtempSync(path.join(os.tmpdir(), 'bench-run-'));
      child = spawn(process.execPath, ['--test', `--test-concurrency=${concurrency}`, '--test-timeout=60000', ...files], {
        detached: true, stdio: 'ignore', env: { ...cleanEnv(env), BENCH_TMP_DIR: dir },
      });
    } catch {
      dropDir();
      resolve(null);
      return;
    }
    let ended = false;
    let stopping = false;
    let limit = null;
    const finish = (value) => {
      if (ended) return;
      ended = true;
      clearTimeout(limit);
      signal?.removeEventListener('abort', onAbort);
      dropDir();
      resolve(value);
    };
    /** Tells if a process of the group `pid` still runs. */
    const groupAlive = (pid) => { try { process.kill(-pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
    // the SIGKILL goes to the group also when the leader has ended: a test file that ignores SIGTERM may still run
    const stopGroup = () => {
      if (stopping || ended) return;
      stopping = true;
      clearTimeout(limit);
      const pid = child.pid;
      if (!pid) { finish(null); return; }
      try { process.kill(-pid, 'SIGTERM'); } catch { finish(null); return; /* gone */ }
      const t1 = Date.now();
      const watch = setInterval(() => {
        const alive = groupAlive(pid);
        if (alive && Date.now() - t1 < KILL_GRACE_MS) return;
        clearInterval(watch);
        if (alive) { try { process.kill(-pid, 'SIGKILL'); } catch { /* gone */ } }
        finish(null);
      }, 100);
    };
    const onAbort = () => stopGroup();
    signal?.addEventListener('abort', onAbort, { once: true });
    limit = setTimeout(stopGroup, limitMs);
    child.on('error', () => { if (!stopping) finish(null); });
    child.on('exit', (code) => { if (!stopping) finish(code === 0 ? Math.max(1, Math.round(performance.now() - t0)) : null); });
  });
}

/** Gives the trimmed text of `<dir>/line.seq` (the last ticket number of the test line), or '' when it cannot be read. */
export function lineMark(dir) {
  try { return readFileSync(path.join(dir, 'line.seq'), 'utf8').trim(); } catch { return ''; }
}

/**
 * Measures the speed: up to `tries` tries until `runs` clean runs. A try reads `quiet()` first (false: the try counts,
 * no run), takes `mark()`, then calls `run({ signal })` and reads `quiet()` and `mark()` every `quietMs` until the run
 * ends. The first false read or changed mark stops the run at once and drops it; a `mark()` after the run that differs
 * from the one before also drops it. A `quiet()` or `mark()` that throws counts as false or as a change.
 * Gives `{ ok: true, score: { v, ms, runs, at } }` (`ms` the rounded average) or `{ ok: false, why }`: `stopped`
 * (`signal` aborted, also before the first try), `failed` (fewer clean runs, and a run gave null with no stop of its
 * own) or `busy` (fewer clean runs for another reason).
 * Example: runs of 40200, 39600 and 40200 ms → `{ ok: true, score: { v: 1, ms: 40000, runs: [40200, 39600, 40200], at } }`.
 */
export async function measure({
  runs = 3, tries = 6, quiet = () => true, mark = () => '', run = runOnce, now = Date.now, signal, quietMs = QUIET_MS,
} = {}) {
  const stopped = { ok: false, why: 'stopped' };
  const isQuiet = () => { try { return quiet() === true; } catch { return false; } };
  const markNow = () => { try { return { text: String(mark()) }; } catch { return null; } };
  const got = [];
  let failed = false;
  for (let t = 0; t < tries && got.length < runs; t++) {
    if (signal?.aborted) return stopped;
    if (!isQuiet()) continue;
    const before = markNow();
    const own = new AbortController();
    let dirty = false;
    let onAbort = null;
    const aborted = new Promise((resolve) => {
      onAbort = () => { own.abort(); resolve('stopped'); };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
    // each read: a busy line or a changed mark (a ticket made since the run started) stops the run at once
    const sameMark = () => { const m = markNow(); return !!before && !!m && m.text === before.text; };
    const timer = setInterval(() => {
      if (!dirty && (!isQuiet() || !sameMark())) { dirty = true; own.abort(); }
    }, quietMs);
    let ms;
    try {
      ms = await Promise.race([Promise.resolve().then(() => run({ signal: own.signal })), aborted]);
    } catch {
      ms = null;
    } finally {
      clearInterval(timer);
      signal?.removeEventListener('abort', onAbort);
    }
    if (signal?.aborted) return stopped;
    if (dirty) continue;
    const after = markNow();
    if (!before || !after || before.text !== after.text) continue;
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) { failed = true; continue; }
    got.push(Math.max(1, Math.round(ms)));
  }
  if (got.length < runs) return { ok: false, why: failed ? 'failed' : 'busy' };
  const ms = Math.round(got.reduce((a, b) => a + b, 0) / got.length);
  return { ok: true, score: { v: BENCH_V, ms, runs: got, at: now() } };
}

// a local name: a destructuring default `measure = measure` would read the parameter itself (a ReferenceError)
const benchMeasure = measure;

/**
 * Reads a score file. Gives `{ v, ms, runs, at }` when the file has a whole `v` (1–1000), a whole `ms`
 * (1–3600000), a whole `at` (0 to `now` + 60000) and an array `runs` of whole numbers; else null (also for a missing
 * or bad file).
 */
export function readScore(file, now = Date.now()) {
  let j;
  try { j = JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
  if (!whole(j.v, 1, 1000) || !whole(j.ms, 1, 3600000) || !whole(j.at, 0, now + 60000)) return null;
  if (!Array.isArray(j.runs) || !j.runs.every((n) => Number.isInteger(n))) return null;
  return { v: j.v, ms: j.ms, runs: j.runs, at: j.at };
}

/** Writes the score to `file` through a temp file and a rename (as writeBudget() of worker.mjs). Throws on a write error. */
export function writeScore(file, score) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.tmp-${process.pid}-${path.basename(file)}`);
  let moved = false;
  try {
    writeFileSync(tmp, JSON.stringify({ v: score.v, ms: score.ms, runs: score.runs, at: score.at }) + '\n');
    renameSync(tmp, file);
    moved = true;
  } finally {
    if (!moved) rmSync(tmp, { force: true });
  }
}

/** Gives true when the score must be measured again: null, a `v` that is not BENCH_V, or `maxAgeMs` old or older. */
export function scoreStale(score, now, maxAgeMs = DAY_MS) {
  return !score || score.v !== BENCH_V || now - score.at >= maxAgeMs;
}

/**
 * Makes the worker side of the speed score, so worker.mjs only calls it. Gives `{ due(running), run(signal), query() }`:
 * - `due(running)` → true when `running` is 0, the one-hour wait after a failed try is over, and the score of
 *   `speedFile` is stale (`scoreStale()` with `dayMs`).
 * - `run(signal)` measures with the quiet rule of the pool (no live ticket and no live old slot file; a read error
 *   counts as not quiet) and the mark `lineMark(pool)`, then saves the score. Log lines: `test worker <name>: measures
 *   its speed`, `… speed <s> s (<n> runs)`, `… speed not measured (busy|failed)` or `… speed not saved` (both start
 *   the one-hour wait); a stop logs nothing.
 * - `query()` → `&speed=<ms>&speedAt=<at>&speedV=<v>` of the saved score, or '' with no good score file.
 */
export function makeWorkerBench({ name, speedFile, pool, measure = benchMeasure, now = Date.now, dayMs = DAY_MS, log = (l) => console.error(l) }) {
  let benchAfter = 0;
  const quiet = () => lineTickets(pool, DEFAULT_STALE_MS).length === 0 && liveOldSlots(pool, DEFAULT_STALE_MS) === 0;
  return {
    due(running) {
      return running === 0 && now() >= benchAfter && scoreStale(readScore(speedFile, now()), now(), dayMs);
    },
    async run(signal) {
      log(`test worker ${name}: measures its speed`);
      let r;
      try { r = await measure({ quiet, mark: () => lineMark(pool), signal }); } catch { r = { ok: false, why: 'failed' }; }
      if (r?.ok) {
        try {
          writeScore(speedFile, r.score);
          log(`test worker ${name}: speed ${Math.round(r.score.ms / 1000)} s (${r.score.runs.length} runs)`);
        } catch {
          log(`test worker ${name}: speed not saved`);
          benchAfter = now() + HOUR_MS;
        }
        return;
      }
      if (r?.why === 'stopped') return;
      log(`test worker ${name}: speed not measured (${r?.why === 'busy' ? 'busy' : 'failed'})`);
      benchAfter = now() + HOUR_MS;
    },
    query() {
      const s = readScore(speedFile, now());
      return s ? `&speed=${s.ms}&speedAt=${s.at}&speedV=${s.v}` : '';
    },
  };
}

/** Runs the hand-run command. Gives the exit code: 0 with a clean score, 1 without one, 2 on a bad option. */
export async function main(argv, { log = (l) => console.log(l), run = runOnce, signal } = {}) {
  let runs = 3;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') { json = true; continue; }
    if (argv[i] === '--runs' && /^\d+$/.test(argv[i + 1] || '') && Number(argv[i + 1]) >= 1 && Number(argv[i + 1]) <= 10) {
      runs = Number(argv[++i]);
      continue;
    }
    log('bench: usage: node apps/test-worker/bench.mjs [--runs <1-10>] [--json]');
    return 2;
  }
  let n = 0;
  const each = async (o) => {
    const ms = await run(o);
    n += 1;
    if (!json) log(`run ${n}: ${ms === null ? 'failed' : (ms / 1000).toFixed(1) + ' s'}`);
    return ms;
  };
  const r = await measure({ runs, tries: runs * 2, run: each, signal });
  if (!r.ok) { log(`bench v${BENCH_V}: no clean score (${r.why})`); return 1; }
  log(json ? JSON.stringify(r.score) : `bench v${BENCH_V}: average ${(r.score.ms / 1000).toFixed(1)} s`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  // Ctrl+C stops the running workload group by its PID, not only this process
  const stop = new AbortController();
  process.once('SIGINT', () => stop.abort());
  process.once('SIGTERM', () => stop.abort());
  process.exitCode = await main(process.argv.slice(2), { signal: stop.signal });
}
