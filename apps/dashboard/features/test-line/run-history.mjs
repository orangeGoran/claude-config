// The history of the test runs for the 🧪 Test line drawer: how long a test part took and how many tests it had, so a
// running part can show "120 of ~535 tests" and "~3 min left". Guide: docs/plans-dashboard.md, "Test line".
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** The file name of the history in `ctx.CENTRAL`. */
export const TIMES_FILE = 'test-times.json';
/** The place name of this computer; a worker name is never empty, so it cannot be the same. */
export const HERE_PLACE = '';
/** The most runs that one part keeps for each computer. */
export const KEEP_RUNS = 5;
/** The most parts that the history keeps; the part that did not run for the longest time goes first. */
export const KEEP_PARTS = 500;

/** Gives the key of a part: the same project, suite, part number and arguments (a text, no secret stays readable). */
const keyOf = (p) => createHash('sha256').update(JSON.stringify([p.project, p.suite, p.part, p.parts, p.args])).digest('hex').slice(0, 24);
/** Tells if the part `p` can have a history: a known project, suite and arguments. */
const known = (p) => typeof p.project === 'string' && typeof p.suite === 'string' && typeof p.args === 'string';
const goodRun = (r) => !!r && typeof r === 'object' && typeof r.place === 'string' && Number.isFinite(r.ms) && r.ms >= 0 &&
  (r.tests === null || Number.isInteger(r.tests));

/** Gives the median of the numbers `list` (not empty). Example: [1, 9, 3] → 3; [2, 4] → 3. */
export function median(list) {
  const s = [...list].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Reads the history file as a Map key → runs, oldest part first; a missing or bad file gives an empty Map. */
function readTimes(file) {
  try {
    const parts = JSON.parse(readFileSync(file, 'utf8')).parts;
    return new Map(Object.entries(parts).filter(([, runs]) => Array.isArray(runs)).map(([k, runs]) => [k, runs.filter(goodRun)]));
  } catch { return new Map(); }
}

/**
 * Makes the history that is kept in `file`. A part is `{ project, suite, part, parts, args, place }`: `args` is the text
 * of its test arguments ('' for a whole suite, null when not known), `place` is HERE_PLACE or the worker name.
 * - `note(part, { ms, tests })` keeps one ended run (`tests` null when not known) and writes the file. A part with no
 *   project or no known arguments is not kept. A write error keeps the run in memory only.
 * - `expect(part)` → `{ ms, tests }`, or null with no run of that part: `ms` is the median time of its runs on the same
 *   computer, else on all computers; `tests` is the test count of its newest run that has one, else null.
 * Example: runs of 60 s, 70 s and 200 s with 40, 40 and 42 tests → `{ ms: 70000, tests: 42 }`.
 */
export function runHistory(file) {
  let times = null;
  const load = () => (times ??= readTimes(file));
  return {
    note(part, { ms, tests }) {
      const run = { place: part.place, ms: Math.round(ms), tests: tests ?? null };
      if (!known(part) || !goodRun(run)) return;
      const all = load(), key = keyOf(part);
      const runs = [...(all.get(key) || []), run];
      const same = runs.filter((r) => r.place === run.place);
      const old = same.length > KEEP_RUNS ? same[0] : null;
      all.delete(key);   // the newest part goes last
      all.set(key, runs.filter((r) => r !== old));
      while (all.size > KEEP_PARTS) all.delete(all.keys().next().value);
      try {
        mkdirSync(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        writeFileSync(tmp, JSON.stringify({ v: 1, parts: Object.fromEntries(all) }) + '\n');
        renameSync(tmp, file);
      } catch { /* the next run writes it again */ }
    },
    expect(part) {
      const runs = known(part) ? load().get(keyOf(part)) : null;
      if (!runs?.length) return null;
      const same = runs.filter((r) => r.place === part.place);
      return { ms: median((same.length ? same : runs).map((r) => r.ms)), tests: runs.findLast((r) => r.tests !== null)?.tests ?? null };
    },
  };
}

/** Gives the test count of the counts `c` of countsOf(): the final total, else the sum; null with no counts. */
export const testsOf = (c) => (c ? c.total ?? c.pass + c.fail + c.skip : null);

/**
 * Tells if an ended part ran all its tests, so its time is good for the history: exit 0, or a final total in its output
 * (a red run with a total ran to its end). A stopped or crashed run has neither.
 */
export const ranAll = (code, c) => code === 0 || c?.total !== undefined;

/**
 * Gives the estimate of a running part from its `expect` (runHistory) and the time `ms` that its tests run:
 * `{ total, usualMs, leftMs }`, or null with no history. `leftMs` is below 0 when it takes longer than usual.
 */
export const estimateOf = (expect, ms) => (expect ? { total: expect.tests, usualMs: expect.ms, leftMs: Math.round(expect.ms - ms) } : null);
