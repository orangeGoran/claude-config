// quota.mjs — the usage check of the A/B test harness: reads GET /api/usage of the local dashboard
// and tells if a run may start (or go on). Guide: docs/ab-test.md.

import { quotaHold } from '../dashboard/core/launch-gate.mjs';
import { codexNearWindow, CODEX_NEAR_PCT } from '../dashboard/engines.mjs';

/** The margin (percent points) below the dashboard's quota limit at which the harness stops a run. */
export const QUOTA_MARGIN = 10;

/** A Claude usage reading older than this (ms) is not fresh. */
export const QUOTA_MAX_AGE_MS = 2 * 60 * 60 * 1000;

/** The tries of quotaCheck() for a missing reading (a fetch error, a timeout, a non-200 status, a body that is not JSON). */
export const QUOTA_TRIES = 4;

/** The waits (ms) between the tries; a later try uses the last value. */
export const QUOTA_WAITS_MS = Object.freeze([5000, 10000, 20000]);

const DEFAULT_PORT = 4899;
const TIMEOUT_MS = 10 * 1000;
const MISSING = /^no quota reading: /;

/** Tells if one Claude window is a fresh reading: a number pct and at, at not older than 2 h and not more than 1 min ahead. A reset window is fresh. */
const freshWindow = (w, now) => {
  if (!w || (w.name !== 'seven_day' && w.name !== 'five_hour')) return false;
  if (typeof w.at !== 'number' || now - w.at > QUOTA_MAX_AGE_MS || w.at > now + 60000) return false;
  return w.reset === true || typeof w.pct === 'number';
};

/**
 * Reads the usage of the dashboard on `port` (empty or missing: 4899) and tells if a run may go.
 * Gives `{ go: true, limit }`, or `{ go: false, reason }` when there is no reading, no fresh Claude reading,
 * or a Claude or Codex window at or above the limit (the dashboard's `quotaPct`, else CODEX_NEAR_PCT, minus QUOTA_MARGIN).
 * A missing reading (`no quota reading: …`: a fetch error, a timeout, a non-200 status, a body that is not JSON) is read
 * again: `tries` tries in total (default QUOTA_TRIES), with the waits of QUOTA_WAITS_MS between them; the last reason is
 * the answer. Other answers are not read again. The freshness uses `now` when it is a number, else `clock()` read after
 * the answer. Pass `tries: 1` for a check during a run.
 * Example: Claude `seven_day` 41 % read now, `quotaPct` 90 → `{ go: true, limit: 80 }`.
 * Example: a dashboard that restarts for 8 s → try 1 fails, wait 5 s, try 2 fails, wait 10 s, try 3 gives `go: true`.
 * The worst case is about 75 s (35 s of waits and 4 fetch timeouts of 10 s).
 */
export async function quotaCheck({ port, now, fetchImpl = fetch, tries = QUOTA_TRIES,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)), clock = Date.now } = {}) {
  const p = port === undefined || port === null || port === '' ? DEFAULT_PORT : port;
  const read = async () => {
    try {
      const res = await fetchImpl(`http://127.0.0.1:${p}/api/usage`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status !== 200) return { reason: `no quota reading: status ${res.status}` };
      const text = await res.text();
      try { return { body: JSON.parse(text) }; } catch { return { reason: 'no quota reading: the answer is not JSON' }; }
    } catch (e) {
      return { reason: `no quota reading: ${e?.cause?.code || e?.code || e?.name || e?.message || String(e)}` };
    }
  };
  let got = await read();
  for (let i = 0; got.reason && MISSING.test(got.reason) && i < tries - 1; i++) {
    await sleep(QUOTA_WAITS_MS[Math.min(i, QUOTA_WAITS_MS.length - 1)]);
    got = await read();
  }
  if (got.reason) return { go: false, reason: got.reason };
  const body = got.body;
  const t = typeof now === 'number' ? now : clock();
  const windows = Array.isArray(body?.claude?.windows) ? body.claude.windows : [];
  if (!windows.some((w) => freshWindow(w, t))) return { go: false, reason: 'no fresh Claude reading' };
  const limit = (Number.isInteger(body.quotaPct) ? body.quotaPct : CODEX_NEAR_PCT) - QUOTA_MARGIN;
  const hold = quotaHold({ windows, limitPct: limit, now: t, maxAgeMs: QUOTA_MAX_AGE_MS });
  if (hold) return { go: false, reason: hold.reason };
  const cx = codexNearWindow(body.codex && typeof body.codex === 'object' ? body.codex : null, t, limit);
  if (cx) return { go: false, reason: `Codex ${cx.name} ${cx.pct}%` };
  return { go: true, limit };
}
