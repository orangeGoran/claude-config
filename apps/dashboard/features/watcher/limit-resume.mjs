// The pure checks of the watcher's auto-resume of a run that a Claude usage limit stopped.
// Guide: docs/plans-dashboard.md, "Launch queue". The watcher step is in ./watcher.mjs.

import { LIMIT_SLACK_MS } from '../../core/watch.mjs';

/** A stop is due this long (ms) after its reset time; a Claude reading proves "low" only this long after the stop. */
export const LIMIT_RESUME_SLACK_MS = LIMIT_SLACK_MS;
/** The number of resume tries per stop before the watcher gives up and tells the owner. */
export const LIMIT_RESUME_TRIES = 3;

// the two Claude windows that quotaHold() reads
const PROOF_WINDOWS = ['five_hour', 'seven_day'];
// a stop of one of these windows (or of an unknown window) can be due early on a "known low" proof
const PROOF_STOPS = new Set([...PROOF_WINDOWS, null]);

/**
 * Gives the key of a limit stop: `session:<sessionId>`, else `reset:<resetsAt>`, else `at:<stoppedAt>`, else null.
 * Example: `{ sessionId: 's1', resetsAt: 1797392400000 }` → `session:s1`; `{ resetsAt: 1797392400000 }` → `reset:1797392400000`.
 */
export function limitStopKey(stop) {
  if (!stop) return null;
  if (typeof stop.sessionId === 'string' && stop.sessionId) return 'session:' + stop.sessionId;
  if (typeof stop.resetsAt === 'number' && Number.isFinite(stop.resetsAt)) return 'reset:' + stop.resetsAt;
  if (typeof stop.stoppedAt === 'number' && Number.isFinite(stop.stoppedAt)) return 'at:' + stop.stoppedAt;
  return null;
}

/**
 * Tells if the Claude reading proves the usage low after a stop. True only when the `five_hour` and the `seven_day`
 * windows are both in `windows` (the `usageClaude().windows` array), and each one is past its reset time plus
 * LIMIT_RESUME_SLACK_MS (`reset: true`) with that reset time after `stoppedAt`, or has a reading `at` that is not older
 * than `maxAgeMs`, not more than 60 s in the future, taken more than LIMIT_RESUME_SLACK_MS after `stoppedAt`, with `pct`
 * below `limitPct`. A reset before the stop proves nothing: the reading is older than the stop. A window with
 * `reset: true` counts only by its reset time, never as a fresh low reading.
 * Example: both windows at 20 %, read 2 minutes after the stop and 1 minute ago, limit 90 → true.
 */
export function knownLow({ windows, stoppedAt, now, limitPct, maxAgeMs } = {}) {
  const list = Array.isArray(windows) ? windows : [];
  return PROOF_WINDOWS.every((name) => {
    const w = list.find((x) => x && x.name === name);
    if (!w) return false;
    // a reset window has the made-up pct 0 (routes/usage.mjs), so only its reset time proves anything
    if (w.reset === true) return typeof w.resetsAt === 'number' && typeof stoppedAt === 'number'
      && w.resetsAt > stoppedAt && now >= w.resetsAt + LIMIT_RESUME_SLACK_MS;
    const at = w.at;
    return typeof at === 'number' && now - at <= maxAgeMs && at <= now + 60000
      && typeof stoppedAt === 'number' && at > stoppedAt + LIMIT_RESUME_SLACK_MS
      && typeof w.pct === 'number' && w.pct < limitPct;
  });
}

/**
 * Tells if the watcher can resume a run that a Claude limit stopped (`stop`: run.limitStop). True only when the stop
 * has a key, `saved` (the `limitResumes` record of the plan) is missing, has another key, or has the same key with
 * `state: 'retry'` while `othersRunning` is 0, no quota hold is on (`hold` null), and the stop is past its reset time plus
 * LIMIT_RESUME_SLACK_MS, or its window is `five_hour`, `seven_day` or unknown and knownLow() proves the usage low.
 * Example: a 5-hour stop with its reset 61 s ago, no record, no hold → true; 59 s after the reset → false.
 */
export function limitResumeDue({ stop, saved, now, windows, limitPct, hold, maxAgeMs, othersRunning } = {}) {
  const key = limitStopKey(stop);
  if (!key) return false;
  if (saved && saved.key === key && !(saved.state === 'retry' && othersRunning === 0)) return false;
  if (hold) return false;
  if (typeof stop.resetsAt === 'number' && now >= stop.resetsAt + LIMIT_RESUME_SLACK_MS) return true;
  return PROOF_STOPS.has(stop.window ?? null) && knownLow({ windows, stoppedAt: stop.stoppedAt, now, limitPct, maxAgeMs });
}
