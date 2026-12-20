// Pure helpers of a watcher start that failed (docs/plans-dashboard.md, "Waits for and the event watcher" and "The conductor").
// The watcher (features/watcher/watcher.mjs) and dash launch (features/conductor/routes.mjs) give the data in.

import { createHash } from 'node:crypto';
import { sameConditions } from './watch.mjs';

/**
 * Gives the hash of a plan text: the first 16 hex characters of its sha256.
 * Example: `planHash('# Plan: a')` → 16 characters such as `3f2a…`; another text gives another hash.
 */
export function planHash(text) {
  return createHash('sha256').update(String(text ?? '')).digest('hex').slice(0, 16);
}

/**
 * Gives the `watch.json` `launched` record of a new watcher start. `conds` is the result of `parseWaitsFor()` of the
 * plan text, or null for a go plan. The record keeps the condition texts (`waits`) and the hash of the plan text (`hash`).
 * Example: `{ at: '2026-12-20T10:00:00.000Z', mode: 'pr', text, conds: [{ text: 'api PR #1 merged' }] }` →
 * `{ at, mode: 'pr', state: 'pending', hash: planHash(text), waits: ['api PR #1 merged'] }`.
 */
export function startRecord({ at, mode, text, conds }) {
  return { at, mode, state: 'pending', hash: planHash(text), waits: Array.isArray(conds) ? conds.map((c) => c.text) : null };
}

/**
 * Tells if a failed watcher start `rec` can start again. Gives `{ lines, content }`; both are false when `rec` is not failed.
 * - `lines` is true when the plan has `Waits for:` lines now (`conds`, a non-empty array) and they are not the lines of
 *   that start: `rec.waits` is null (a go plan that has lines now), or the old lines (`rec.waits` when it is an array,
 *   else `savedWaits` when it is an array; with neither, false) are not the same.
 * - `content` is true when the plan text changed after that start: `rec.hash` is a string and is not `planHash(text)`,
 *   or `rec.hash` is missing and `commitAt` (ms of the newest commit of the plan, whole seconds) is after `rec.at`.
 *   A commit in the same second as the failure counts as no change.
 * Example: a failed record with `waits: ['x merged']` and `conds` `[{ text: 'y merged' }]` → `{ lines: true, content: … }`.
 */
export function failedStartRetry({ rec, text, commitAt, savedWaits, conds } = {}) {
  if (!rec || typeof rec !== 'object' || rec.state !== 'failed') return { lines: false, content: false };
  let lines = false;
  if (Array.isArray(conds) && conds.length) {
    if (rec.waits === null) lines = true;
    else {
      const old = Array.isArray(rec.waits) ? rec.waits : Array.isArray(savedWaits) ? savedWaits : null;
      lines = !!old && !sameConditions(old, conds);
    }
  }
  let content = false;
  if (typeof rec.hash === 'string') content = rec.hash !== planHash(text);
  else if (rec.hash == null && typeof commitAt === 'number' && Number.isFinite(commitAt)) {
    const at = Date.parse(rec.at);
    // whole seconds: the second of the failure counts as no change
    content = Number.isFinite(at) && commitAt > Math.floor(at / 1000) * 1000;
  }
  return { lines, content };
}

/**
 * Removes the in-memory launch record `key` from the map `launches` only when its state is `failed`. A newer record
 * (`starting`: a launcher that the owner started and that still makes its worktree) stays, so it still holds the plan.
 * Gives true when it removed the record.
 * Example: `{ state: 'failed' }` → removed, true; `{ state: 'starting' }` → kept, false.
 */
export function dropFailedLaunch(launches, key) {
  if (launches?.get(key)?.state !== 'failed') return false;
  return launches.delete(key);
}
