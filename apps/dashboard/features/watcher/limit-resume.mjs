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

/** The kinds of hold of a due auto-resume that did not start (`run-auto-resume-held` events, `watch.json` `resumeHolds`). */
export const HELD_KINDS = ['gate', 'hold', 'busy', 'live', 'refused'];

/**
 * Gives the next `resumeHolds` record of a plan whose due auto-resume did not start, and tells if it gives an event.
 * `saved` is the saved record or undefined; `key` is the limitStopKey() of the stop; `kind` is one of HELD_KINDS.
 * One event per stop and kind: a kind that the same stop had already gives no event. Another key, no record or a bad
 * shape starts a new list. `at` stays while the kind stays.
 * Example: saved `{ key: 'session:s1', kinds: ['gate'], kind: 'gate', reason: 'run slots 1/1', at: 5 }` and the kind
 * `gate` with the reason `run slots 2/1` → `{ rec: { key, kinds: ['gate'], kind: 'gate', reason: 'run slots 2/1', at: 5 }, event: false }`.
 */
export function resumeHeldNext(saved, { key, kind, reason, now }) {
  if (saved && typeof saved === 'object' && saved.key === key && Array.isArray(saved.kinds)) {
    const seen = saved.kinds.includes(kind);
    return { rec: { key, kinds: seen ? saved.kinds : [...saved.kinds, kind], kind, reason, at: saved.kind === kind ? saved.at : now }, event: !seen };
  }
  return { rec: { key, kinds: [kind], kind, reason, at: now }, event: true };
}

/**
 * Gives the `resumeHolds` map after a watcher tick. A record goes when `stopKeyOf(slug)` (the limitStopKey() of the
 * plan's failed run, or null) is not its key, when `live(slug)` is true, or when `resumed` is its slug. A record whose
 * slug is not in `touched` (this tick did not hold it again) keeps `key`, `kinds` and `at`, with `kind` and `reason` null.
 * Example: `{ b: { key: 'session:s1', kinds: ['gate'], kind: 'gate', reason: 'x', at: 5 } }`, b not touched →
 * `{ b: { key: 'session:s1', kinds: ['gate'], kind: null, reason: null, at: 5 } }`.
 */
export function pruneHolds(holds, { stopKeyOf, live, touched, resumed }) {
  const out = {};
  for (const [slug, rec] of Object.entries(holds && typeof holds === 'object' ? holds : {})) {
    if (!rec || typeof rec !== 'object' || slug === resumed || live(slug) || stopKeyOf(slug) !== rec.key) continue;
    out[slug] = touched.has(slug) ? rec : { ...rec, kind: null, reason: null };
  }
  return out;
}

/**
 * Gives what became of the auto-resumes after a usage limit (the watcher's step 3b): `{ records, events, drop }`.
 * `saved` is the saved `limitResumes` map, `bySlug` the plans by slug, `launches` the launch records of this server
 * (a Map of `<project>/<slug>`), `projName` the project name, `pendingMs` the time a pending try waits for its run, and
 * `redact` the secret filter. A record stays while the plan has a run report: a live run or a run that is not failed
 * makes it `started`; a pending try whose launcher failed (or that shows no run after `pendingMs`) counts one try, and
 * the third try makes it `failed` with one `run-auto-resume-failed` event; else it becomes `retry` and its launch key
 * goes into `drop` (the caller deletes it from the launch records).
 * Example: a pending record `{ key: 'session:s1', tries: 0, state: 'pending' }` and a failed launch record →
 * `records.a = { …, tries: 1, state: 'retry' }`, `drop: ['acme-web/a']`.
 */
export function limitResumeRecords({ saved, bySlug, launches, projName, now, pendingMs, redact }) {
  const records = {}, events = [], drop = [];
  for (const [slug, rec] of Object.entries(saved ?? {})) {
    const p = bySlug.get(slug);
    if (!p || !p.run || !rec || typeof rec !== 'object') continue;
    const lk = projName + '/' + slug;
    if (p.live || p.run.outcome !== 'failed') { records[slug] = { ...rec, state: 'started' }; continue; }
    records[slug] = rec;
    if (rec.state !== 'pending') continue;
    // a launcher that refused the resume (no worktree, one run at a time), or a resume that shows no run
    const lr = launches.get(lk);
    // a refused launcher started no Claude session, so a changed key (an `at:` key after the log was written again)
    // is still this stop: the try counts under the new key. Else the failed launch record holds the plan for good
    const key = limitStopKey(p.run.limitStop);
    if (key !== rec.key && !(key && lr?.state === 'failed')) continue;
    if (!(lr?.state === 'failed' || (!lr && now - rec.at > pendingMs))) continue;
    const tries = (rec.tries || 0) + 1;
    if (tries >= LIMIT_RESUME_TRIES) {
      // the failed launch record stays: startBusy() holds the plan until the owner acts
      records[slug] = { ...rec, key, tries, state: 'failed' };
      events.push({ type: 'run-auto-resume-failed', slug, output: lr?.output ? redact(lr.output) : 'no run started' });
    } else {
      records[slug] = { ...rec, key, tries, state: 'retry' };
      drop.push(lk);
    }
  }
  return { records, events, drop };
}
