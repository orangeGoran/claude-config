// The pure helpers of the branch suites (features/test-line/branch-suite.mjs): the suite worktree name, the due rule,
// the failed test files and the counts of a suite output, the install key and the notification change.
// Guide: docs/plans-dashboard.md, "Test line" → "Branch suites".
import { createHash } from 'node:crypto';
import { normalizeFailed } from '../../../../skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs';

/** The check-slot.mjs of a project, from its root. */
export const CHECK_SLOT = '.claude/scripts/check-slot.mjs';
/** The time of one one-file run (the flaky check, a culprit step), the wait in the test line included. */
export const ONE_MS = 3600000;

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

/** Gives the install key of the blob ids `blobs` (the manifest and the lock files): the sha1 of the joined ids. */
export function installKey(blobs) {
  return sha1(blobs.join('\n'));
}

/**
 * Gives the notification change of a result: `red` when `result` is `red` and `noted` is not `red`; `green` when
 * `result` is `green` or `flaky` and `noted` is `red`; else null (`stopped` and `skipped` always give null).
 */
export function noteChange(noted, result) {
  if (result === 'red') return noted === 'red' ? null : 'red';
  if (result === 'green' || result === 'flaky') return noted === 'red' ? 'green' : null;
  return null;
}
