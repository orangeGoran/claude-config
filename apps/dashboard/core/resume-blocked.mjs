// The conductor resumes a run that stopped as blocked, failed, ended or lost (dash resume of a run with no PO questions).
// Pure helpers and the small file of the tries. The route is conductorResume() in ask-po.mjs.
// Guide: docs/plans-dashboard.md, "The conductor".
import path from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { sameConditions } from './watch.mjs';

/** After this many conductor resumes with the same block reason, the owner decides. */
export const SAME_TRIES_MAX = 2;
/** After this many conductor resumes of one plan, with any reasons, the owner decides. */
export const ALL_TRIES_MAX = 5;
/** The most characters of the note of one resume. */
export const NOTE_MAX = 1000;
const DIAGNOSIS_MAX = 3000;

/**
 * Names the stop of the run `run` of a plan row (listPlans()) as `{ kind, reason }`, or gives null when the run did not
 * stop, waits for the owner or was stopped by a Claude usage limit (the watcher resumes that one). The kinds are the
 * ones of core/blocked.mjs, plus `failed` for a `FAILED` status.
 * Example: status `FAILED: unit tests` → `{ kind: 'failed', reason: 'unit tests' }`.
 */
export function stopOf(run) {
  if (!run || run.limitStop) return null;
  if (run.blocked) return { kind: run.blocked.kind, reason: run.blocked.reason };
  const s = String(run.status || '');
  return run.outcome === 'failed' && /^FAILED/.test(s) ? { kind: 'failed', reason: s.replace(/^FAILED\s*[:—–-]?\s*/, '') || 'no reason' } : null;
}

/** Gives the key that two stops with the same cause share: a lost or ended session by its kind, else the reason without digits and case. */
const causeOf = ({ kind, reason }) => (kind === 'lost' || kind === 'ended' ? kind
  : kind + ':' + String(reason).toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim());

/**
 * Tells why only the owner can resume the stop `stop` after the conductor's `tries` (`[{ at, cause }]`), or gives null.
 * Example: two tries with the same cause → `the conductor resumed it 2 times and it stopped for the same reason: tell the owner`.
 */
export function ownerOnly(stop, tries) {
  if (stop.kind === 'permission') return 'the run waits for a permission: tell the owner';
  if (/do not resume/i.test(stop.reason)) return 'its status says do not resume: tell the owner';
  const same = tries.filter((t) => t.cause === causeOf(stop)).length;
  if (same >= SAME_TRIES_MAX) return 'the conductor resumed it ' + same + ' times and it stopped for the same reason: tell the owner';
  if (tries.length >= ALL_TRIES_MAX) return 'the conductor resumed it ' + tries.length + ' times: tell the owner';
  return null;
}

/** Gives the text of the last `## Diagnosis` section of the run report `report` (cut to 3,000 characters), or ''. */
export function diagnosisOf(report) {
  const at = String(report).split(/^## Diagnosis[^\n]*$/m);
  return at.length < 2 ? '' : at.at(-1).split(/^## /m)[0].trim().slice(0, DIAGNOSIS_MAX);
}

/** Gives the report line of the conductor's note `note`: the resumed session reads the report first. */
export function noteLine(note, now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const at = now.getFullYear() + '-' + p(now.getMonth() + 1) + '-' + p(now.getDate()) + ' ' + p(now.getHours()) + ':' + p(now.getMinutes()) + ':' + p(now.getSeconds());
  return '- ' + at + ' — conductor decision for this resume (follow it): ' + note + '\n';
}

const triesFile = (proj) => path.join(proj.stateDir, 'conductor-resumes.json');
const loadAll = (proj) => { try { return JSON.parse(readFileSync(triesFile(proj), 'utf8')) || {}; } catch { return {}; } };
const saveAll = (proj, all) => { mkdirSync(proj.stateDir, { recursive: true }); writeFileSync(triesFile(proj), JSON.stringify(all, null, 2)); };

/** Gives the conductor's resumes of the plan `slug` since the owner's last own resume: `[{ at, cause }]`. */
export function triesOf(proj, slug) {
  const t = loadAll(proj)[slug];
  return Array.isArray(t) ? t : [];
}
/** Adds one conductor resume of the plan `slug`, which stopped with `stop`. */
export function addTry(proj, slug, stop) {
  saveAll(proj, { ...loadAll(proj), [slug]: [...triesOf(proj, slug), { at: new Date().toISOString(), cause: causeOf(stop) }] });
}
/** Forgets the conductor's resumes of the plan `slug`: the owner resumed it, so the conductor can try again. */
export function clearTries(proj, slug) {
  const all = loadAll(proj);
  if (!(slug in all)) return;
  delete all[slug];
  saveAll(proj, all);
}

/** The stop of a plan that starts again from the beginning: its tries count as one cause. */
export const RESTART = { kind: 'restart', reason: 'started again' };

/**
 * Tells why the plan of the row `row` (listPlans()), which started before, must not start again from the beginning
 * (dash launch), or gives null. Its worktree is gone already. It can start again only when its run stopped (stopOf()),
 * was cleaned up with no merge, or left no report; when a fresh PR list `prs` (allByBranch) has no PR of its branch;
 * when each PR that its first start was stacked on (`waits[].stackedOn`) is merged; and when the conductor has tries left.
 * Example: a `BLOCKED` run, no worktree, no PR → null; a merged PR → `the plan has PR #12 (MERGED)`.
 */
export function restartHold({ row, slug, prs, waits, tries }) {
  const run = row?.run ?? null;
  if (row?.live || (row?.launch && row.launch.state !== 'failed')) return 'the plan has a run already';
  if (run?.limitStop) return 'a usage limit stopped the run and its worktree is gone: tell the owner';
  if (run && !stopOf(run) && !(/^CLEANED/.test(run.status || '') && !/shipped in/.test(run.status))) return 'the plan has a run already';
  const stop = run && stopOf(run);
  if (stop && /do not resume/i.test(stop.reason)) return ownerOnly(stop, []);
  if (!prs) return 'the PR list cannot be read now: try again later';
  const pr = prs['auto/' + slug];
  if (pr) return 'the plan has PR #' + pr.number + ' (' + pr.state + ')';
  for (const w of Array.isArray(waits) ? waits : [])
    if (w?.stackedOn && !Object.values(prs).some((p) => p.number === w.stackedOn && p.state === 'MERGED')) return 'PR #' + w.stackedOn + ' is not merged yet';
  return ownerOnly(RESTART, tries);
}

/**
 * Tells if the watcher must check the Waits for lines `conds` of a plan that started before again, so dash launch can
 * start it a second time. True only when the plan can start again (its run stopped or left no report, no worktree, no
 * PR, nothing starts it now) and the saved check `saved` (watch.json `waits`) has other lines or a line that is not met.
 * `rec` is its watch.json `launched` record: a pending or failed start has its own rules.
 * Example: a `BLOCKED` run with no worktree, saved `api PR #1 merged`, and the line is now `api PR #2 merged` → true.
 */
export function restartWaits({ row, rec, conds, saved }) {
  if (rec && rec.state !== 'started') return false;
  if (row.live || row.worktree || row.pr || (row.launch && row.launch.state !== 'failed')) return false;
  if (row.run && !stopOf(row.run) && !/^CLEANED/.test(row.run.status || '')) return false;
  return !sameConditions(saved, conds) || !saved.every((w) => w && w.met === true);
}
