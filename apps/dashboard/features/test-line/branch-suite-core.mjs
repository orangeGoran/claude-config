// The pure helpers of the branch suites (features/test-line/branch-suite.mjs): the suite worktree name, the due rule,
// the failed test files and the counts of a suite output, the install key and the notification change.
// Guide: docs/plans-dashboard.md, "Test line" → "Branch suites".
import { createHash } from 'node:crypto';
import { normalizeFailed } from '../../../../skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs';

/** Gives the sha1 hex of `text`. */
const sha1 = (text) => createHash('sha1').update(String(text)).digest('hex');

/**
 * Gives the folder name of the suite worktree of `branch`: `suite-` + the branch with each `/` as `-` + `-` + the
 * first 8 hex characters of the sha1 of the branch. The hash keeps two branch names from giving one folder.
 * Example: `sprint/lang-demo` → `suite-sprint-lang-demo-<8 hex>`.
 */
export function suiteTreeName(branch) {
  const b = String(branch);
  return 'suite-' + b.replaceAll('/', '-') + '-' + sha1(b).slice(0, 8);
}

/** Gives the start time of a saved run in ms (a number, or an ISO text), or NaN. */
const startMs = (last) => (typeof last.startedAt === 'number' ? last.startedAt : Date.parse(last.startedAt));

/**
 * Tells if a branch is due for a suite run: `due` or null. No tip → null; no last run → `due`; less than `waitMs`
 * since the last start → null; another tip → `due`; the same tip with a `stopped` result → `due`; else null.
 * Example: `{ tip: 'a1', startedAt: <61 min ago>, result: 'green' }`, tip `e4`, wait 1 h → `due`.
 */
export function dueBranch(last, tip, now, waitMs) {
  if (!tip) return null;
  if (!last || typeof last !== 'object' || last.startedAt == null) return 'due';
  const t = startMs(last);
  if (Number.isFinite(t) && now - t < waitMs) return null;
  if (tip !== last.tip) return 'due';
  if (last.result === 'stopped') return 'due';
  return null;
}

/**
 * Gives the merge-back verdict of the saved branch entry `entry` for the tip `tip`: `{ pass: true }` when the entry is
 * of the tip and its result is `green`, `flaky` or `skipped`; `{ red: true, failed, reason }` when the entry is of the
 * tip and red; else `{ run: true }` (no entry, another tip, `stopped`, or an unknown result).
 * Example: `{ tip: 'c…', result: 'red', failed: [{ file: 'test/a.test.mjs', line: 3 }] }`, tip `c…` → `{ red: true, … }`.
 */
export function mergeBackVerdict(entry, tip) {
  if (!entry || typeof entry !== 'object' || !tip || entry.tip !== tip) return { run: true };
  if (entry.result === 'green' || entry.result === 'flaky' || entry.result === 'skipped') return { pass: true };
  if (entry.result === 'red') return { red: true, failed: Array.isArray(entry.failed) ? entry.failed : [], reason: entry.reason ?? null };
  return { run: true };
}

/** The time (ms) after its last poll that a worker with no open poll still counts as free (the "seen" rule of #311). */
const SEEN_MS = 60000;

/**
 * Gives the names of the free test workers of the worker book list `list` (`book.workers()`: `[{ name, budget, os,
 * polling, held, seenAt, off }]`) at the time `now`: a worker that is not off, polls now or was seen less than 60 s
 * ago (`seenAt`), holds no job (`held === 0`) and runs macOS (`os` `darwin` or empty). A list that is not an array gives `[]`.
 * Example: `[{ name: 'mini-test', budget: 6, os: 'darwin', polling: false, seenAt: now - 30000, held: 0, off: false }]`
 * → `['mini-test']`; with `off: true` → `[]`.
 */
export function freeWorkers(list, now) {
  if (!Array.isArray(list)) return [];
  return list.filter((w) => w && typeof w === 'object'
    && w.off !== true
    && (w.polling === true || (Number.isFinite(w.seenAt) && now - w.seenAt < SEEN_MS))
    && w.held === 0
    && (w.os === 'darwin' || !w.os))
    .map((w) => w.name);
}

/**
 * Gives the kind of a branch suite start: `'local'` when no local job runs and (it is ▶ Run now or a merge-back, not a
 * `tick`, or no full or end-to-end suite is in the test line); else `'spill'` when the project has test workers
 * (`testWorkers === true`), a worker is free (`free > 0`) and no spill job runs; else null (no start now).
 * Example: a tick, the line busy, `testWorkers: true`, `free: 1`, no spill job → `'spill'`.
 */
export function startKind({ testWorkers, free, localBusy, lineBusy, spillBusy, tick }) {
  if (!localBusy && (!tick || !lineBusy)) return 'local';
  if (testWorkers === true && free > 0 && !spillBusy) return 'spill';
  return null;
}

/** The most failed files that a suite hold text names. */
const HOLD_FILES = 5;
/** The end of the hold text per `wait` value of mergeBackRun(). */
const WAIT_TEXT = {
  runs: ': it runs now',
  queued: ': it starts after the running suite',
  busy: ': another suite run of this repo waits, try again',
  lock: ': another dashboard runs the branch suites, try again',
  leftover: ': a suite of an earlier dashboard still runs, try again',
  none: '',
};

/**
 * Gives the merge-back hold text of `branch` for the verdict `v`: `{ red, failed, reason }` or `{ wait }` with `wait`
 * one of `runs`, `queued`, `busy`, `lock`, `leftover` or `none` (a forced walk with no result of the tip).
 * Example: `sprint/lang-demo`, `{ red: true, failed: [{ file: 'test/a.test.mjs' }] }` →
 * `the full suite is red on sprint/lang-demo (1 failed files: test/a.test.mjs)`.
 */
export function suiteHoldText(branch, v) {
  if (v && v.red) {
    const files = (Array.isArray(v.failed) ? v.failed : []).map((f) => (f && typeof f === 'object' ? f.file : f)).filter(Boolean);
    if (!files.length) return 'the full suite is red on ' + branch + ' (' + (v.reason || 'no failed test file found') + ')';
    const more = files.length > HOLD_FILES ? ' and ' + (files.length - HOLD_FILES) + ' more' : '';
    return 'the full suite is red on ' + branch + ' (' + files.length + ' failed files: ' + files.slice(0, HOLD_FILES).join(', ') + more + ')';
  }
  const end = v && Object.hasOwn(WAIT_TEXT, v.wait) ? WAIT_TEXT[v.wait] : '';
  return 'the full suite has not run on the tip of ' + branch + end;
}

/** The failure lines of the test runners: [regex, index of the file group, index of the line group or 0]. */
const FAIL_LINES = [
  [/^\s*test at (.+):(\d+):\d+\s*$/, 1, 2],          // node test, spec reporter
  [/^\s*location: '(.+):(\d+):\d+'\s*$/, 1, 2],      // node test, TAP
  [/^\s*(?:FAIL|×|✗)\s+(\S+)/, 1, 0],                // Vitest, Jest
];

/**
 * Gives the failed test files of a suite output `text`: `[{ file, line }]`, each file once, in output order. Each name
 * goes through normalizeFailed(root, name, testFiles, allFiles) of the template suite-mark.mjs; a name that is not a
 * test file is dropped. `line` is the line number of the first failure of the file, or null.
 * Example: `test at test/a.test.mjs:12:1` → `[{ file: 'test/a.test.mjs', line: 12 }]`.
 */
export function failedFiles(text, root, testFiles, allFiles) {
  const out = [], seen = new Set();
  for (const raw of String(text || '').split('\n')) {
    for (const [re, fi, li] of FAIL_LINES) {
      const m = raw.match(re);
      if (!m) continue;
      const file = normalizeFailed(root, m[fi], testFiles, allFiles);
      if (file && !seen.has(file)) { seen.add(file); out.push({ file, line: li ? Number(m[li]) : null }); }
      break;
    }
  }
  return out;
}

/** A count line of node test: `ℹ <key> <n>` (spec) or `# <key> <n>` (TAP). */
const COUNT_LINE = /^\s*(?:ℹ|#) (tests|pass|fail|skipped) (\d+)\s*$/;

/**
 * Tells if one output line is a line that failedFiles() or suiteCounts() reads (a failure line or a count line).
 * The runner keeps only these lines of a suite output, so a large output costs no memory.
 */
export function isMarkLine(line) {
  return COUNT_LINE.test(line) || FAIL_LINES.some(([re]) => re.test(line));
}

/**
 * Gives the counts of a suite output: `{ tests, pass, fail, skipped }`, the sum of every `ℹ <key> <n>` line (node test,
 * spec) and every `# <key> <n>` line (TAP); a sharded run prints one block per part. No such line → null.
 */
export function suiteCounts(text) {
  const c = { tests: 0, pass: 0, fail: 0, skipped: 0 };
  let found = false;
  for (const m of String(text || '').matchAll(new RegExp(COUNT_LINE.source, 'gm'))) {
    c[m[1]] += Number(m[2]);
    found = true;
  }
  return found ? c : null;
}

/** The install key of the blob ids of the manifest and the lock files: installKey() of core/install-step.mjs. */
export { installKey } from '../../core/install-step.mjs';

/**
 * Gives the notification change of a result: `red` when `result` is `red` and `noted` is not `red`; `green` when
 * `result` is `green` or `flaky` and `noted` is `red`; else null (`stopped` and `skipped` always give null).
 */
export function noteChange(noted, result) {
  if (result === 'red') return noted === 'red' ? null : 'red';
  if (result === 'green' || result === 'flaky') return noted === 'red' ? 'green' : null;
  return null;
}
