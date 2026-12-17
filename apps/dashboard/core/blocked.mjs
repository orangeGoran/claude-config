// Pure helpers that find and name a blocked pipeline run: a run that waits for a permission, for a fix of its
// BLOCKED cause, or for a Resume after its session ended or its launcher process died.
// No side effects: the plan row (routes/project-runs.mjs) gives the facts in, the tests check the result.
// Guide: docs/plans-dashboard.md, "Pipeline modes and run reports" and "Alerts".
import path from 'node:path';
import { lastSession } from './watch.mjs';

/** A report that changed less than this time ago is never lost: the launcher writes it a moment after it starts a session. */
export const LOST_GRACE_MS = 60 * 1000;
/** A lost run whose report is older than this time is old: it gives an event, but no notification and no page alert. */
export const LOST_OLD_MS = 24 * 60 * 60 * 1000;

/** The next step for the owner, per kind of blocked run. */
export const BLOCKED_NEXT = {
  permission: 'Add an allow rule for the command or fix its cause, then Resume.',
  blocked: 'Read ## Diagnosis of the run report, fix the cause, then Resume.',
  ended: 'Resume the run.',
  lost: 'Resume the run.',
};

const SESSION_RE = /^- (20\d\d-\d\d-\d\d \d\d:\d\d:\d\d) — pipeline session started \(pid (\d+)\)/gm;
const EXITED_RE = /headless session exited \(exit code (-?\d+)\)/g;
const PROGRAM_RE = /^[A-Za-z][A-Za-z0-9._-]{0,39}$/;
const PERMISSION_RE = /\b(permissions?|denied|deny|allow(ed)?)\b/i;
// the statuses that sync_report_outcome() of auto-pipeline.sh maps to needs-you: the run's work is done, it waits for the owner
const OWNER_STATUS_RE = /^(PR OPEN|COMMITTED|NEEDS DECISION)/;

/**
 * Gives the PID of the last `- <YYYY-MM-DD HH:MM:SS> — pipeline session started (pid <n>)` line of a run report, as a
 * number, or null when the report has no such line (a report from before these lines is never lost).
 * Example: two lines with `(pid 11)` and `(pid 22)` → 22.
 */
export function sessionPid(content) {
  const m = [...String(content || '').matchAll(SESSION_RE)].at(-1);
  return m ? Number(m[2]) : null;
}

/**
 * Gives the last permission denial of the last Claude session of a run log tail, or null.
 * It reads only the last session (lastSession() of core/watch.mjs; the launcher's `/compact` session does not count), and
 * takes the last entry of `permission_denials` of the last `result` line that has a non-empty list. The text never holds
 * the raw tool input: a `Bash` denial gives `Bash: <program>` (the base name of the first word of the command, when it is a
 * plain name), else `Bash`; another tool gives only its tool name.
 * Example: a denied `git submodule update --init` → `Bash: git`; a denied Write of `/x/y` → `Write`.
 */
export function lastDenial(logTail) {
  const result = lastSession(logTail).objs
    .findLast((o) => o.type === 'result' && Array.isArray(o.permission_denials) && o.permission_denials.length > 0);
  if (!result) return null;
  const d = result.permission_denials.at(-1);
  const tool = d && typeof d.tool_name === 'string' ? d.tool_name : null;
  if (!tool) return null;
  if (tool !== 'Bash') return tool;
  const cmd = d.tool_input && typeof d.tool_input.command === 'string' ? d.tool_input.command : '';
  const first = cmd.trim().split(/\s+/)[0] || '';
  const name = first ? path.basename(first) : '';
  return PROGRAM_RE.test(name) ? 'Bash: ' + name : 'Bash';
}

/**
 * Names the block of a pipeline run, or gives null when the run is not blocked. The first rule that matches wins:
 * 1. `limitStop` is set (a Claude usage limit stopped the run; the watcher resumes it) → null.
 * 2. `outcome` is `running`, the status does not start with CLEANED, unknown, PR OPEN, COMMITTED or NEEDS DECISION (the
 *    work is done and waits for the owner), and `gone` is true (the launcher process `pid` is dead) → kind `lost`.
 * 3. `outcome` is not `failed` → null.
 * 4. A `BLOCKED` status that names a permission (whole words) → kind `permission`, with `; last denied: <denial>` when
 *    `denial` is set; another `BLOCKED` status → kind `blocked`; an `ENDED` status → kind `ended`, with the exit code of
 *    the last `headless session exited (exit code <n>)` line of `content`; else null.
 * Each result is `{ kind, reason, next }` (`next` from BLOCKED_NEXT); a `lost` result also has `pid`.
 * Example: status `BLOCKED: shallow clone of the submodule`, outcome `failed` → `{ kind: 'blocked', reason: 'shallow clone
 * of the submodule', next: 'Read ## Diagnosis …' }`.
 */
export function blockedOf({ status, outcome, content, gone, pid, denial, limitStop } = {}) {
  const s = String(status || '');
  const done = (b) => ({ ...b, next: BLOCKED_NEXT[b.kind] });
  if (limitStop) return null;
  if (outcome === 'running' && !/^(CLEANED|unknown)/.test(s) && !OWNER_STATUS_RE.test(s) && gone === true)
    return done({ kind: 'lost', pid, reason: 'the run process (pid ' + pid + ') is gone; the report said ' + s });
  if (outcome !== 'failed') return null;
  if (/^BLOCKED/.test(s)) {
    const text = s.replace(/^BLOCKED\s*[:—–-]?\s*/, '');
    if (PERMISSION_RE.test(text)) return done({ kind: 'permission', reason: text + (denial ? '; last denied: ' + denial : '') });
    return done({ kind: 'blocked', reason: text });
  }
  if (/^ENDED/.test(s)) {
    const code = [...String(content || '').matchAll(EXITED_RE)].at(-1)?.[1];
    return done({ kind: 'ended', reason: 'the session exited before finishing' + (code != null ? ' (exit code ' + code + ')' : '') });
  }
  return null;
}
