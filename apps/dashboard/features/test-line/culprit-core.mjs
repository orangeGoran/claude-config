// The pure helpers of the culprit search and the follow-up ticket of a red branch suite (features/test-line/culprit.mjs):
// the bisect step, the PR number of a commit subject, the path scrub, the ticket title, body and marker, and the
// suite-red and suite-green events. Guide: docs/plans-dashboard.md, "Test line" → "Branch suites".
import os from 'node:os';
import { redact } from '../../core/watch.mjs';

/** The longest ticket title. */
const TITLE_MAX = 200;
/** The most failed files in one suite-red event. */
const EVENT_FILES_MAX = 5;

/**
 * Gives the next index of the bisect between `lo` (a passing index) and `hi` (a failing index): the middle index, or
 * null when `hi - lo <= 1` (then `hi` is the first failing index). Index 0 is the green tip, index n the red tip.
 * Example: `bisectNext(0, 8)` → 4; `bisectNext(5, 6)` → null.
 */
export function bisectNext(lo, hi) {
  return hi - lo <= 1 ? null : Math.floor((lo + hi) / 2);
}

/**
 * Gives the PR number of a commit subject: `Merge pull request #<n> from …` (a merge commit) or a subject that ends
 * with `(#<n>)` (a squash merge), else null. Example: `Invoice filter (#41)` → 41.
 */
export function prOfSubject(subject) {
  const s = String(subject ?? '').trim();
  const m = s.match(/^Merge pull request #(\d+) from /) || s.match(/\(#(\d+)\)$/);
  return m ? Number(m[1]) : null;
}

/** Escapes `s` for use in a RegExp. */
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Gives `text` with each home folder `home` (default `os.homedir()`) and each `/Users/<name>/` or `/home/<name>/`
 * prefix as `~/`, so a ticket in a public repo names no local user. A prefix starts an absolute path: a relative
 * path with such a folder in it stays as it is. Example: `/Users/ana/x` → `~/x`; `src/home/menu/x.test.mjs` stays.
 */
export function noPaths(text, home = os.homedir()) {
  let t = String(text ?? '');
  const h = String(home || '').replace(/\/+$/, '');
  // a prefix is not part of a folder name before it: `src/home/` has `src` there, `x//Users/` has a slash
  if (h && h !== '/') t = t.replace(new RegExp('(^|[^\\w.~-])' + reEsc(h) + '(?=/|$)', 'g'), '$1~');
  return t.replace(/(^|[^\w.~-])\/(?:Users|home)\/[^/\s]+\//g, '$1~/');
}

/** Gives `value` with no secret (redact()) and no local path (noPaths()). */
const clean = (value) => noPaths(redact(value));

/**
 * Gives the title of the follow-up ticket of a red branch: `Suite red: <project> <branch> at <tip 7>: <first file>`
 * (no failed file → `the suite failed`), each value cleaned, cut to 200 characters.
 * Example: `Suite red: acme-web main at e4f5a6b: test/panel-narrow.test.mjs`.
 */
export function ticketTitle(project, branch, tip, failed) {
  const first = Array.isArray(failed) && failed[0] ? failed[0].file : null;
  return ('Suite red: ' + clean(project) + ' ' + clean(branch) + ' at ' + clean(String(tip ?? '').slice(0, 7)) + ': '
    + (first ? clean(first) : 'the suite failed')).slice(0, TITLE_MAX);
}

/**
 * Gives the marker line of the follow-up ticket of `branch` of `project` at `tip`. The dashboard finds a ticket that it
 * created by this exact line. Each value is cleaned (redact() and noPaths()), so the create and the search make the
 * same line and the public issue names no secret and no local path.
 * Example: `<!-- from-pipeline suite-red project=acme-web branch=main tip=e4f5a6b… -->`.
 */
export function markerOf(project, branch, tip) {
  return '<!-- from-pipeline suite-red project=' + clean(project) + ' branch=' + clean(branch) + ' tip=' + clean(tip) + ' -->';
}

/** Gives the likely-PR part of one failed file: its culprit item, else the search reason. */
const likelyText = (c, culpritReason) => {
  if (c && c.sha) {
    const what = clean(String(c.sha).slice(0, 7)) + (c.title ? ': ' + clean(c.title) : '');
    return Number.isInteger(c.pr) ? 'likely PR #' + c.pr + ' (' + what + ')' : 'likely PR: unknown (commit ' + what + ')';
  }
  const why = (c && c.reason) || culpritReason;
  return 'likely PR: unknown' + (why ? ' (' + clean(why) + ')' : '');
};

/**
 * Gives the body of the follow-up ticket: the branch and tip, one line per failed file with its line and its likely PR
 * (or the reason why none is known), the flaky files, the counts, the reason, the report-only sentence and the marker
 * line. Each value is cleaned on its own (redact() and noPaths()); the whole body never goes through redact(), whose
 * 500-character cut would drop the marker. No raw test output.
 * Example line: ``- `test/panel-narrow.test.mjs:35` — likely PR #41 (c3d4e5f: Invoice filter (#41))``.
 */
export function ticketBody({ project, branch, tip, failed, flaky, counts, culprit, culpritReason, reason }) {
  const files = Array.isArray(failed) ? failed : [];
  const list = Array.isArray(culprit) ? culprit : [];
  const lines = ['The branch suite of ' + clean(project) + ' failed on `' + clean(branch) + '` at `' + clean(tip) + '`.', ''];
  if (files.length) {
    lines.push('Failed test files:');
    for (const f of files) {
      const c = list.find((x) => x && x.file === f.file);
      lines.push('- `' + clean(f.file) + (f.line ? ':' + f.line : '') + '` — ' + likelyText(c, culpritReason));
    }
    lines.push('');
  }
  if (Array.isArray(flaky) && flaky.length) lines.push('Flaky files (passed alone): ' + flaky.map((f) => '`' + clean(f) + '`').join(', '), '');
  if (counts && typeof counts === 'object') {
    lines.push('Counts: ' + ['tests', 'pass', 'fail', 'skipped'].map((k) => (Number(counts[k]) || 0) + ' ' + k).join(', '), '');
  }
  if (reason) lines.push('Reason: ' + clean(reason), '');
  if (!files.length && culpritReason && culpritReason !== reason) lines.push('Culprit search: ' + clean(culpritReason), '');
  lines.push('The dashboard reports this only: it plans, fixes and launches nothing. The owner decides.', '');
  lines.push(markerOf(project, branch, tip));
  return lines.join('\n');
}

/**
 * Gives the event of a notification change `change` of the branch entry `entry` of `branch`: `suite-red`
 * `{ type, branch, tip, failed (first 5), culprit (without url), ticket, reason }` or `suite-green`
 * `{ type, branch, tip, ticket }`; `ticket` is the ref of a `made` ticket, else null. Any other change gives null.
 */
export function suiteEvent(change, branch, entry) {
  const e = entry && typeof entry === 'object' ? entry : {};
  const ref = e.ticket && e.ticket.state === 'made' ? e.ticket.ref ?? null : null;
  if (change === 'red') {
    const failed = (Array.isArray(e.failed) ? e.failed : []).slice(0, EVENT_FILES_MAX).map((f) => ({ file: f.file, line: f.line ?? null }));
    return { type: 'suite-red', branch, tip: e.tip ?? null, failed,
      // only the culprit items of the files in the event: a suite with many failed files keeps the event line short
      culprit: (Array.isArray(e.culprit) ? e.culprit : []).filter((c) => c && failed.some((f) => f.file === c.file)).map(({ url: _, ...c }) => c),
      ticket: ref, reason: e.reason || e.culpritReason || null };
  }
  if (change === 'green') return { type: 'suite-green', branch, tip: e.tip ?? null, ticket: ref };
  return null;
}
