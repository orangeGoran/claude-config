// rescan.mjs — the rescan of the experiment 2 stages: the leak scan of the Codex runs, the fix runs, the reviews, the
// rechecks and the judge v3 writer, triage and wording stages again from their kept logs, with today's rules, and the
// refresh of the leak flags that judge v3 copied into kept.json and quality3. Guide: docs/ab-test.md, "Commands" (rescan).

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { defaultRun, freeLock, otherWorktrees, takeLock } from './sandbox.mjs';
import { leakScan, scanLog, stageNeedles, writeMetrics } from './metrics.mjs';
import { codexToolUses } from './engines.mjs';
import { keptIdOf } from './judge3.mjs';

/** An error for a refused rescan (the command gives exit 2 for it); `missing` marks a stage that the command skips. */
const refuse = (msg, missing = false) => Object.assign(new Error(msg), { refused: true, missing });

const RUN = /^(x|c[1-4])-\d+$/;
const STAGE = /^(b|x|c[1-4])-\d+-(claude|codex)$/;
const byNumber = (a, b) => a.localeCompare(b, 'en', { numeric: true });
const listOf = (dir) => (existsSync(dir) ? readdirSync(dir) : []);

/**
 * Gives the experiment 2 stage names of the sandbox `dir`, relative to it, in order: the runs `runs/<x|c1|c2|c3|c4>-<k>`
 * (numeric order), then `reviews/<name>` and `rechecks/<name>` with a name `<b|x|c1-c4>-<k>-<claude|codex>`, then the
 * existing judge v3 stage folders in the order `judge/v3/claude`, `judge/v3/codex`, `judge/v3/claude-triage`,
 * `judge/v3/codex-triage`, `judge/v3/claude-wording`, `judge/v3/codex-wording`. A `.try-<k>` folder, the other
 * `judge/v3/` folders, a B run and an A run are not in the list. Example: `['runs/x-1', 'reviews/b-1-codex',
 * 'judge/v3/codex']`.
 */
export function listStages(dir) {
  const runs = listOf(path.join(dir, 'runs')).filter((r) => RUN.test(r)).sort(byNumber).map((r) => `runs/${r}`);
  const stages = ['reviews', 'rechecks'].flatMap((sub) => listOf(path.join(dir, sub)).filter((s) => STAGE.test(s)).sort(byNumber).map((s) => `${sub}/${s}`));
  const v3 = V3_FOLDERS.filter((f) => existsSync(path.join(dir, 'judge', 'v3', f))).map((f) => `judge/v3/${f}`);
  return [...runs, ...stages, ...v3];
}

/** The judge v3 stage folders that a rescan lists, in order. */
const V3_FOLDERS = ['claude', 'codex', 'claude-triage', 'codex-triage', 'claude-wording', 'codex-wording'];

const readText = (file, msg) => {
  try { return readFileSync(file, 'utf8'); } catch { throw refuse(msg, true); }
};

/**
 * Measures the leak scan of the stage `name` (a listStages() name) of the sandbox `dir` again from its log, with today's
 * rules and stageNeedles() (today's worktrees of `repo`). A Codex stage reads `codex.jsonl`, a Claude stage `log.jsonl`
 * (the engine comes from `metrics.engine`). The old `leak` goes to `leakBefore` (only when it is not there yet, so a second
 * rescan keeps the first old value); every other key stays. A judge v3 stage uses its recorded `tree` (the temp folder
 * of its session), else the stand-in of stageNeedles(), which can only clear a flag: when the new scan of a stage with no
 * `tree` has a hit and the old `leak` had none, nothing is written and the result has `kept: 'no tree recorded'`. `extra`
 * adds paths to the other worktrees of the needles (a target ticket: `target.deny`). Takes the sandbox lock and holds it
 * through the write. Gives `{ name, leak, leakBefore }` (plus `kept` for a kept old flag). Throws a refused error
 * (`refused` true) on a busy lock or a bad sandbox, and also with `missing` true for a stage with no `metrics.json`, no
 * engine or no log.
 */
export function rescanStage({ dir, name, repo, extra = [], run = defaultRun }) {
  try { takeLock(dir, 'rescan'); } catch (e) { throw refuse(e.message); }
  try {
    let ticket;
    try { ticket = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8')); } catch { throw refuse(`no sandbox in ${dir}: run prepare first`); }
    const stageDir = path.join(dir, name);
    const file = path.join(stageDir, 'metrics.json');
    let m;
    try { m = JSON.parse(readFileSync(file, 'utf8')); } catch { throw refuse(`${name} has no metrics.json`, true); }
    if (m?.engine !== 'claude' && m?.engine !== 'codex') throw refuse(`${name} has no engine`, true);
    const tree = typeof m.tree === 'string' && m.tree ? m.tree : null;
    const needles = stageNeedles({ repo, pr: ticket.pr, sandbox: dir, name, others: [...otherWorktrees(repo, run), ...extra], tree });
    const leak = m.engine === 'codex'
      ? leakScan(codexToolUses(readText(path.join(stageDir, 'codex.jsonl'), `${name} has no codex.jsonl`)), needles)
      : leakScan(scanLog(readText(path.join(stageDir, 'log.jsonl'), `${name} has no log.jsonl`)).toolUses, needles);
    if (name.startsWith('judge/v3/') && !tree && leak.suspect && !m.leak?.suspect) {
      return { name, leak: m.leak ?? null, leakBefore: m.leakBefore ?? null, kept: 'no tree recorded' };
    }
    const leakBefore = m.leakBefore !== undefined ? m.leakBefore : (m.leak ?? null);
    writeMetrics(file, { ...m, leak, leakBefore });
    return { name, leak, leakBefore };
  } finally {
    freeLock(dir);
  }
}

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const SUITES = ['claude', 'codex'];
/** The dropped reasons that only a triage verdict gives (keptSet()). */
const TRIAGE_REASONS = ['bad-test', 'unsure'];

/**
 * Refreshes the leak flags that judge v3 copied into `judge/v3/kept.json` (`suites.<suite>.leak`) and into the current
 * `quality3` of each result, from the stage `metrics.json` files that it can prove. Takes the sandbox lock and frees it in
 * every case. Gives null when `kept.json` is missing or cannot be read.
 *
 * The writers must be the ones that made the kept set: both writer `metrics.json` are readable and `done`, and keptIdOf()
 * with their `suiteHash` values equals `kept.keptId`; when a suite of `kept.json` has a `writer` record with a `tree`, that
 * writer's `metrics.json` has the same `tree` (an old `kept.json` has no `writer` record). Else nothing is written and the
 * result is `{ refreshed: false, reason }` (`writer missing`, `writer not done` or `kept set made by other writers`).
 *
 * Per suite: a triage or wording stage counts only when its `metrics.json` is `done` and has `merge` = `kept.merge` and
 * `suiteHash` = the writer's. With a record in `kept.json` (`triage` or `wording`: `{ failuresHash, tree }`), the
 * `failuresHash` and, when the record has one, the `tree` (the temp folder of the session) must also be the same, else
 * the suite stays as it was; a record `null` means that no stage of that kind
 * counts. An old `kept.json` with no `triage` key uses the triage on disk: when the suite needs a triage (an `aDefect`
 * kept entry, or a dropped `bad-test`, `unsure` or `wording only` entry with `source: 'triage'`) and the triage fails the
 * check, the suite stays as it was; when it does not need one, the triage can only keep a flag that is already true, and a true
 * flag with a triage `metrics.json` that fails the check stays as it was (no triage folder: no triage ran). An
 * old `kept.json` has no wording stage. The new flag = writer leak or counted triage leak or counted wording leak or the
 * `leak.suspect` of `judge/v2/requirements.json`.
 *
 * `kept.json` is written only when a flag changed; each `runs/<name>/metrics.json` with `quality3.keptId` =
 * `kept.keptId` gets the new flag of each refreshed suite (never of a suite left as it was). Every other key stays.
 * Example: a false hit of the Codex writer, rescanned to no leak → `codex` false in `kept.json` and in the `quality3` of
 * `runs/a-1` and `runs/b-1`. Gives `{ refreshed: true, suites, before, kept: [{ suite, reason }], results: [<run names
 * written>] }`. Throws a refused error on a busy lock.
 */
export function refreshV3Leak({ dir }) {
  try { takeLock(dir, 'rescan'); } catch (e) { throw refuse(e.message); }
  try {
    const v3 = path.join(dir, 'judge', 'v3');
    const keptFile = path.join(v3, 'kept.json');
    const kept = readJson(keptFile);
    if (!kept || typeof kept !== 'object') return null;
    const writers = Object.fromEntries(SUITES.map((s) => [s, readJson(path.join(v3, s, 'metrics.json'))]));
    if (SUITES.some((s) => !writers[s])) return { refreshed: false, reason: 'writer missing' };
    if (SUITES.some((s) => writers[s].status !== 'done')) return { refreshed: false, reason: 'writer not done' };
    const suitesIn = kept.suites ?? {};
    // a `writer` record with a `tree` names the writer session: a later writer with byte-equal tests has another tree
    const otherWriter = (s) => suitesIn[s]?.writer?.tree != null && writers[s].tree !== suitesIn[s].writer.tree;
    if (keptIdOf(suitesIn, { claude: writers.claude.suiteHash, codex: writers.codex.suiteHash }) !== kept.keptId || SUITES.some(otherWriter)) {
      return { refreshed: false, reason: 'kept set made by other writers' };
    }
    const reqLeak = readJson(path.join(dir, 'judge', 'v2', 'requirements.json'))?.leak?.suspect === true;
    const leakOf = (m) => m?.leak?.suspect === true;
    // a record with a `tree` names one session: a later stage with the same failures (a new prompt, new results) does not count
    const counts = (m, s, rec) => Boolean(m && m.status === 'done' && m.merge === kept.merge && m.suiteHash === writers[s].suiteHash
      && (!rec || (m.failuresHash === rec.failuresHash && (rec.tree == null || m.tree === rec.tree))));
    const before = {}, after = {}, left = [], fresh = {};
    for (const s of SUITES) {
      const ks = suitesIn[s];
      before[s] = ks ? Boolean(ks.leak) : null;
      after[s] = before[s];
      if (!ks) { left.push({ suite: s, reason: 'no kept suite' }); continue; }
      const needed = (ks.kept ?? []).some((k) => k.aDefect)
        || (ks.dropped ?? []).some((d) => TRIAGE_REASONS.includes(d.reason) || (d.reason === 'wording only' && d.source === 'triage'));
      const tm = readJson(path.join(v3, `${s}-triage`, 'metrics.json'));
      let triageLeak = false;
      if ('triage' in ks) {
        if (ks.triage) {
          if (!counts(tm, s, ks.triage)) { left.push({ suite: s, reason: 'triage not proven' }); continue; }
          triageLeak = leakOf(tm);
        }
      } else if (needed) {
        if (!counts(tm, s, null)) { left.push({ suite: s, reason: 'triage not proven' }); continue; }
        triageLeak = leakOf(tm);
      } else {
        // not needed is no proof (nameGuesses() can move every aDefect entry): it can only keep a true flag,
        // and a true flag stays when a triage on disk cannot be proven (it can be the source of the flag)
        if (ks.leak && tm && !counts(tm, s, null)) { left.push({ suite: s, reason: 'triage not proven' }); continue; }
        triageLeak = Boolean(ks.leak) && counts(tm, s, null) && leakOf(tm);
      }
      let wordingLeak = false;
      if (ks.wording) {
        const wm = readJson(path.join(v3, `${s}-wording`, 'metrics.json'));
        if (!counts(wm, s, ks.wording)) { left.push({ suite: s, reason: 'wording not proven' }); continue; }
        wordingLeak = leakOf(wm);
      }
      after[s] = leakOf(writers[s]) || triageLeak || wordingLeak || reqLeak;
      fresh[s] = after[s];
    }
    if (Object.keys(fresh).some((s) => fresh[s] !== before[s])) {
      const next = { ...kept, suites: { ...suitesIn } };
      for (const s of Object.keys(fresh)) next.suites[s] = { ...suitesIn[s], leak: fresh[s] };
      writeMetrics(keptFile, next);
    }
    const results = [];
    for (const name of listOf(path.join(dir, 'runs')).sort(byNumber)) {
      const file = path.join(dir, 'runs', name, 'metrics.json');
      const m = readJson(file);
      if (!m?.quality3 || m.quality3.keptId !== kept.keptId) continue;
      const q = m.quality3;
      const change = Object.keys(fresh).filter((s) => q.suites?.[s] && q.suites[s].leak !== fresh[s]);
      if (!change.length) continue;
      const suites = { ...q.suites };
      for (const s of change) suites[s] = { ...q.suites[s], leak: fresh[s] };
      writeMetrics(file, { ...m, quality3: { ...q, suites } });
      results.push(name);
    }
    return { refreshed: true, suites: after, before, kept: left, results };
  } finally {
    freeLock(dir);
  }
}
