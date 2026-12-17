// quota.mjs — the usage check of the A/B test harness: reads GET /api/usage of the local dashboard
// and tells if a run may start (or go on). Guide: docs/ab-test.md.

import { quotaHold } from '../dashboard/core/launch-gate.mjs';
import { codexNearWindow, CODEX_NEAR_PCT } from '../dashboard/engines.mjs';

/** The margin (percent points) below the dashboard's quota limit at which the harness stops a run. */
export const QUOTA_MARGIN = 10;

/** A Claude usage reading older than this (ms) is not fresh. */
export const QUOTA_MAX_AGE_MS = 2 * 60 * 60 * 1000;

const DEFAULT_PORT = 4899;
const TIMEOUT_MS = 10 * 1000;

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
 * Example: Claude `seven_day` 41 % read now, `quotaPct` 90 → `{ go: true, limit: 80 }`.
 */
export async function quotaCheck({ port, now = Date.now(), fetchImpl = fetch } = {}) {
  const p = port === undefined || port === null || port === '' ? DEFAULT_PORT : port;
  let body;
  try {
    const res = await fetchImpl(`http://127.0.0.1:${p}/api/usage`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status !== 200) return { go: false, reason: `no quota reading: status ${res.status}` };
    const text = await res.text();
    try { body = JSON.parse(text); } catch { return { go: false, reason: 'no quota reading: the answer is not JSON' }; }
  } catch (e) {
    return { go: false, reason: `no quota reading: ${e?.cause?.code || e?.code || e?.name || e?.message || String(e)}` };
  }
  const windows = Array.isArray(body?.claude?.windows) ? body.claude.windows : [];
  if (!windows.some((w) => freshWindow(w, now))) return { go: false, reason: 'no fresh Claude reading' };
  const limit = (Number.isInteger(body.quotaPct) ? body.quotaPct : CODEX_NEAR_PCT) - QUOTA_MARGIN;
  const hold = quotaHold({ windows, limitPct: limit, now, maxAgeMs: QUOTA_MAX_AGE_MS });
  if (hold) return { go: false, reason: hold.reason };
  const cx = codexNearWindow(body.codex && typeof body.codex === 'object' ? body.codex : null, now, limit);
  if (cx) return { go: false, reason: `Codex ${cx.name} ${cx.pct}%` };
  return { go: true, limit };
}
