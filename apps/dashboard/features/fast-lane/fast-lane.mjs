// The fast-lane readers of the dashboard: the plan's `- **Lane**:` header line, the run report's `- **Lane**:` line,
// the `--fast)` test of a project's auto-pipeline.sh, and the one rule "pass --fast or not" of a launch.
// Pure, except fastLaunchOf(), which reads the launcher file. Guide: docs/plans-dashboard.md, "Pipeline modes and run reports".
import { readFileSync, statSync } from 'node:fs';

const LANE_LINE = /^- \*\*Lane\*\*:\s*([^\n]*)$/;

/**
 * Reads the text of a lane line. Gives `{ value: 'fast' | 'full', why, text }`, or null for an empty text.
 * `fast` exactly is fast. `full` and `full (<reason>)` are full (`why` is the reason). Any other text is full too,
 * because the launcher runs a value that is not exactly `fast` as full; `why` then names the line.
 */
export function fastLaneValue(raw) {
  const text = String(raw ?? '').replace(/\r$/, '').trim();
  if (!text) return null;
  if (text === 'fast') return { value: 'fast', why: null, text };
  if (text === 'full') return { value: 'full', why: null, text };
  const m = text.match(/^full\s*\((.*)\)$/);
  if (m) return { value: 'full', why: m[1].trim() || null, text };
  return { value: 'full', why: 'lane line: ' + text.slice(0, 120), text };
}

/**
 * Reads the lane line of a plan: the first line that starts with `- **Lane**:` before the first `## ` line.
 * Gives the result of fastLaneValue(), or null when the plan has no lane line.
 */
export function planLane(content) {
  for (const line of String(content ?? '').split(/\r?\n/)) {
    if (line.startsWith('## ')) return null;
    const m = line.match(LANE_LINE);
    if (m) return fastLaneValue(m[1]);
  }
  return null;
}

/** Reads the first `- **Lane**:` line of a run report. Gives the result of fastLaneValue(), or null. */
export function reportLane(content) {
  const m = String(content ?? '').match(/^- \*\*Lane\*\*:[ \t]*([^\n]*)$/m);
  return m ? fastLaneValue(m[1]) : null;
}

/** Gives true when a launcher text has a `--fast)` case line. */
export function launcherFast(text) {
  return /^\s*--fast\)/m.test(String(text ?? ''));
}

const fastCache = new Map(); // launcher path -> { key: mtimeMs, fast }

/**
 * Gives true when the launcher file `script` has a `--fast)` case. The result is kept until the file's mtime changes.
 * A missing file gives false.
 */
export function fastLaunchOf(script) {
  if (!script) return false;
  let key;
  try { key = statSync(script).mtimeMs; } catch { return false; }
  const hit = fastCache.get(script);
  if (hit && hit.key === key) return hit.fast;
  let fast = false;
  try { fast = launcherFast(readFileSync(script, 'utf8')); } catch {}
  fastCache.set(script, { key, fast });
  return fast;
}

/**
 * Gives `'--fast'` when the launch of one plan must pass it, else null: the launcher knows `--fast` (`supports`),
 * the plan's lane line is `fast` (`planText`), and the owner did not pick full (`pick`, the `lane` of plan-meta.json).
 */
export function fastLaunchArg({ supports, planText, pick }) {
  return supports && planLane(planText)?.value === 'fast' && pick !== 'full' ? '--fast' : null;
}
