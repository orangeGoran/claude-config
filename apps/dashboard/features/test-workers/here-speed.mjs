// The speed score of this computer (the dashboard's own Mac): the workload of apps/test-worker/bench.mjs, measured
// while the test line is quiet, at most once a day, and saved in <CENTRAL>/test-speed.json.
// Guide: docs/plans-dashboard.md, "Test workers".
import { measure as benchMeasure, readScore, scoreStale, writeScore } from '../../../test-worker/bench.mjs';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Makes the speed check of this computer. Gives `{ state(), check(), start(), stop() }`:
 * - `state()` → `{ speed, measuring }` (`speed` the score of `file`, or null).
 * - `check()` does nothing while a measure runs, while the score is fresh (`scoreStale()` false), during the
 *   one-hour wait after a failed try, or while `quiet()` is false (a throw counts as false). Else it measures with
 *   `measure({ quiet, mark, signal })` and saves the score. Log lines: `test workers: this computer speed <s> s`,
 *   `… speed not measured (busy|failed)` or `… speed not saved` (both start the one-hour wait); an error of
 *   `measure` logs one fixed line. Gives a promise that resolves when the measure ends.
 * - `start()` runs `check()` after `firstMs`, then every `checkMs` (timers with `unref()`).
 * - `stop()` clears the timers and aborts a running measure (its workload group stops by its PID).
 * Example: no file and a quiet line → `check()` measures 3 runs of about 35 s and writes
 * `{"v":1,"ms":35000,"runs":[…],"at":…}`.
 */
export function makeHereSpeed({
  file, quiet, mark = () => '', measure = benchMeasure, now = Date.now, log = console.log, checkMs = 10 * 60 * 1000, firstMs = 60 * 1000,
}) {
  let measuring = false;
  let nextTry = 0;
  let ctl = null;
  let first = null;
  let every = null;
  const isQuiet = () => { try { return quiet() === true; } catch { return false; } };

  const check = async () => {
    if (measuring) return;
    if (!scoreStale(readScore(file, now()), now())) return;
    if (now() < nextTry) return;
    if (!isQuiet()) return;
    measuring = true;
    ctl = new AbortController();
    try {
      const r = await measure({ quiet, mark, signal: ctl.signal });
      if (r?.ok) {
        try {
          writeScore(file, r.score);
          log(`test workers: this computer speed ${Math.round(r.score.ms / 1000)} s`);
        } catch {
          log('test workers: this computer speed not saved');
          nextTry = now() + HOUR_MS;
        }
      } else if (r?.why !== 'stopped') {
        log(`test workers: this computer speed not measured (${r?.why === 'busy' ? 'busy' : 'failed'})`);
        nextTry = now() + HOUR_MS;
      }
    } catch {
      log('test workers: this computer speed check failed');
    } finally {
      measuring = false;
      ctl = null;
    }
  };

  return {
    state: () => ({ speed: readScore(file, now()), measuring }),
    check,
    start() {
      if (first || every) return;
      first = setTimeout(() => {
        first = null;
        check();
        every = setInterval(() => { check(); }, checkMs);
        every.unref?.();
      }, firstMs);
      first.unref?.();
    },
    stop() {
      clearTimeout(first);
      clearInterval(every);
      first = null;
      every = null;
      ctl?.abort();
    },
  };
}
