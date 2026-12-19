// rescan.mjs — the rescan of the experiment 2 stages: the leak scan of the Codex runs, the fix runs, the reviews and the
// rechecks again from their kept logs, with today's rules. Guide: docs/ab-test.md, "Commands" (rescan).

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { defaultRun, freeLock, otherWorktrees, takeLock } from './sandbox.mjs';
import { leakScan, scanLog, stageNeedles, writeMetrics } from './metrics.mjs';
import { codexToolUses } from './engines.mjs';

/** An error for a refused rescan (the command gives exit 2 for it); `missing` marks a stage that the command skips. */
const refuse = (msg, missing = false) => Object.assign(new Error(msg), { refused: true, missing });

const RUN = /^(x|c[1-4])-\d+$/;
const STAGE = /^(b|x|c[1-4])-\d+-(claude|codex)$/;
const byNumber = (a, b) => a.localeCompare(b, 'en', { numeric: true });
const listOf = (dir) => (existsSync(dir) ? readdirSync(dir) : []);

/**
 * Gives the experiment 2 stage names of the sandbox `dir`, relative to it, in order: the runs `runs/<x|c1|c2|c3|c4>-<k>`
 * (numeric order), then `reviews/<name>` and `rechecks/<name>` with a name `<b|x|c1-c4>-<k>-<claude|codex>`. A `.try-<k>`
 * folder, a B run and an A run are not in the list. Example: `['runs/x-1', 'runs/c1-1', 'reviews/b-1-codex']`.
 */
export function listStages(dir) {
  const runs = listOf(path.join(dir, 'runs')).filter((r) => RUN.test(r)).sort(byNumber).map((r) => `runs/${r}`);
  const stages = ['reviews', 'rechecks'].flatMap((sub) => listOf(path.join(dir, sub)).filter((s) => STAGE.test(s)).sort(byNumber).map((s) => `${sub}/${s}`));
  return [...runs, ...stages];
}

const readText = (file, msg) => {
  try { return readFileSync(file, 'utf8'); } catch { throw refuse(msg, true); }
};

/**
 * Measures the leak scan of the stage `name` (a listStages() name) of the sandbox `dir` again from its log, with today's
 * rules and stageNeedles() (today's worktrees of `repo`). A Codex stage reads `codex.jsonl`, a Claude stage `log.jsonl`
 * (the engine comes from `metrics.engine`). The old `leak` goes to `leakBefore` (only when it is not there yet, so a second
 * rescan keeps the first old value); every other key stays. Takes the sandbox lock and holds it through the write.
 * Gives `{ name, leak, leakBefore }`. Throws a refused error (`refused` true) on a busy lock or a bad sandbox, and also
 * with `missing` true for a stage with no `metrics.json`, no engine or no log. `extra` adds paths to the other worktrees
 * of the needles (a target ticket: `target.deny`).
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
    const needles = stageNeedles({ repo, pr: ticket.pr, sandbox: dir, name, others: [...otherWorktrees(repo, run), ...extra] });
    const leak = m.engine === 'codex'
      ? leakScan(codexToolUses(readText(path.join(stageDir, 'codex.jsonl'), `${name} has no codex.jsonl`)), needles)
      : leakScan(scanLog(readText(path.join(stageDir, 'log.jsonl'), `${name} has no log.jsonl`)).toolUses, needles);
    const leakBefore = m.leakBefore !== undefined ? m.leakBefore : (m.leak ?? null);
    writeMetrics(file, { ...m, leak, leakBefore });
    return { name, leak, leakBefore };
  } finally {
    freeLock(dir);
  }
}
