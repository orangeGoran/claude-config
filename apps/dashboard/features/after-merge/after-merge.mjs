// The after-merge steps of a merged PR: the parser of the PR body's `## After merge` section and the store
// of the open steps (one JSON file per project, `<stateDir>/after-merge.json`).
// Guide: docs/plans-dashboard.md, "After-merge card".
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';

/** The most entries that the store keeps for one project; the oldest go first. */
export const AFTER_MERGE_MAX = 50;
/** The most characters of one step; a longer step is cut. */
const STEP_MAX = 500;

// ticket lines and closing lines of the section (skill-5-ship Step 5): they are not steps
const NOT_STEP = /^(Refs #|To be closed|Done:|Open:)/i;

/**
 * Gives the steps of the `## After merge` section of the PR body `body`, as an array of texts.
 * A step is a `> - <text>` line of the `> [!IMPORTANT]` box, or a plain `- <text>` line (the old shape).
 * The section ends at the next `## ` heading, a `Checks:` line, `<details>` or an HTML comment.
 * `None`, the box lines and the ticket lines are not steps. CRLF line ends are read as LF.
 * Example: "## After merge\n> [!IMPORTANT]\n> Do these steps by hand after you merge:\n> - Restart." gives ["Restart."].
 */
export function afterMergeSteps(body) {
  const lines = String(body || '').replace(/\r\n?/g, '\n').split('\n');
  const at = lines.findIndex((l) => l.replace(/\s+$/, '') === '## After merge');
  if (at < 0) return [];
  const out = [];
  for (let i = at + 1; i < lines.length; i++) {
    const l = lines[i].trim();
    if (/^## /.test(l) || l.startsWith('Checks:') || l.startsWith('<details') || l.startsWith('<!--')) break;
    const m = /^(?:>\s*)?[-*] (.+)$/.exec(l);
    if (!m) continue;
    const text = m[1].trim();
    if (!text || /^None\.?$/i.test(text) || NOT_STEP.test(text)) continue;
    out.push(text.slice(0, STEP_MAX));
  }
  return out;
}

/** Gives the store file of the project `proj`. */
export const afterMergeFile = (proj) => path.join(proj.stateDir, 'after-merge.json');

/** Reads the entries of the project `proj`. A missing or broken file gives []. */
export function loadAfterMerge(proj) {
  try {
    const v = JSON.parse(readFileSync(afterMergeFile(proj), 'utf8'));
    return Array.isArray(v && v.entries) ? v.entries.filter((e) => e && Number.isInteger(e.number) && Array.isArray(e.steps)) : [];
  } catch { return []; }
}

/** Writes the entries of the project `proj` (a temp file, then a rename). */
export function saveAfterMerge(proj, entries) {
  const f = afterMergeFile(proj);
  mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.' + process.pid + '.tmp';
  writeFileSync(tmp, JSON.stringify({ entries }, null, 2) + '\n');
  renameSync(tmp, f);
}

/**
 * Gives the entries `entries` with one new entry for the merged PR `pr` ({ number, title, url, mergedAt }) and its
 * steps `steps`. Gives null (no change) when there is no step or the PR has an entry already.
 */
export function addEntry(entries, project, pr, steps) {
  if (!steps.length || entries.some((e) => e.number === pr.number)) return null;
  const entry = { project, number: pr.number, title: String(pr.title || ''), url: String(pr.url || ''),
    mergedAt: pr.mergedAt || null, steps: steps.map((text) => ({ text, done: false })) };
  return [...entries, entry].slice(-AFTER_MERGE_MAX);
}

/** Gives the entries `entries` without the entry of PR `number` (the card is closed, done or not). Gives null when the PR has no entry. */
export function dropEntry(entries, number) {
  return entries.some((x) => x.number === number) ? entries.filter((x) => x.number !== number) : null;
}

/**
 * Gives the entries `entries` after the step with index `step` of PR `number` got `done`. An entry whose steps
 * are all done is removed. Gives null when the PR or the step does not exist.
 */
export function tickEntry(entries, number, step, done) {
  const e = entries.find((x) => x.number === number);
  if (!e || !Number.isInteger(step) || step < 0 || step >= e.steps.length) return null;
  const steps = e.steps.map((s, i) => (i === step ? { ...s, done: !!done } : s));
  if (steps.every((s) => s.done)) return entries.filter((x) => x !== e);
  return entries.map((x) => (x === e ? { ...e, steps } : x));
}
