// checks.mjs — the script checks of a target (lint, build, type check and similar) as measurements of each result of
// experiment 2. Guide: docs/ab-test.md, "Script checks".

import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GIT_OPTS, NO_DIFF_CMDS, defaultRun } from './sandbox.mjs';
import { envOf, makeSetupHome } from './side-b.mjs';
import { makeMergeCopy, makeResultCopy, prepareTargetCopy, removeBelow } from './judge.mjs';
import { writeMetrics } from './metrics.mjs';

/** The time cap of one check command and of its `needs` command (minutes). */
export const CHECK_MINUTES = 20;

/** The longest `firstLine` of a check result. */
const MAX_LINE = 300;

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const readText = (file) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };

/** Runs git with the fixed options; throws on a failure; gives stdout. */
const git = (run, args, opts = {}) => {
  const r = run('git', [...GIT_OPTS, ...args], opts);
  if (!r || r.error || r.status !== 0) throw new Error(`git ${args.slice(0, 4).join(' ')} failed: ${String(r?.stderr ?? r?.error?.message ?? '').trim()}`);
  return String(r.stdout ?? '');
};

/**
 * The summary lines that give an error count: ESLint `✖ 12 problems (10 errors, 2 warnings)`, oxlint `Found 2 warnings
 * and 3 errors.`, tsc `Found 3 errors in 2 files.` and a line that starts with `<n> errors`.
 */
const SUMMARIES = [/\bproblems? \((\d+) errors?\b/i, /\bFound \d+ warnings? and (\d+) errors?\b/i, /\bFound (\d+) errors?\b/i, /^(\d+) errors?\b/i];

/** Removes the ANSI colour codes of a text. */
const plain = (text) => String(text ?? '').replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');

/**
 * Gives the error count and the first error line of the output `text` of a check with the exit code `code`. The count is
 * the number of the last known summary line (SUMMARIES), else the
 * count of the lines with `error` (as a word, any case) when the exit code is not 0, else 0. The first line is the first
 * line with `error`, else the first non-empty line; at most MAX_LINE characters. Gives `{ errors, firstLine }`.
 * Example: `src/a.ts(3,1): error TS2304: x\nFound 1 error.` with exit 2 → `{ errors: 1, firstLine: 'src/a.ts(3,1): error TS2304: x' }`.
 */
export function checkSummary(text, code) {
  const lines = plain(text).split('\n').map((l) => l.trim()).filter(Boolean);
  const countOf = (l) => SUMMARIES.map((re) => l.match(re)).find(Boolean);
  const errLines = lines.filter((l) => /\berrors?\b/i.test(l));
  let errors = null;
  for (const l of lines) { const m = countOf(l); if (m) errors = Number(m[1]); }
  if (errors === null) errors = code === 0 ? 0 : errLines.length;
  const first = (errLines.find((l) => !countOf(l)) ?? errLines[0] ?? lines[0] ?? '').slice(0, MAX_LINE);
  return { errors, firstLine: first };
}

/** Gives `text` with each form of the folder `root` and a `/` after it removed (`<root>/src/a.ts` → `src/a.ts`). */
const unrooted = (text, root) => {
  let real = root;
  try { real = realpathSync(root); } catch { /* a missing folder */ }
  return [...new Set([real, root])].sort((a, b) => b.length - a.length).reduce((t, r) => t.split(`${r}/`).join('').split(r).join('.'), text);
};

/** Gives the log file name of check `index` with `label`: `<index>-<label with each other sign as ->.log`. */
const logName = (index, label) => `${index}-${label.replace(/[^A-Za-z0-9_.-]+/g, '-')}.log`;

/** The reason text of a spawnSync result that did not give an exit code, or null when it did. */
const notStarted = (r, minutes) => {
  if (!r) return 'no result';
  if (r.error?.code === 'ETIMEDOUT') return `stopped after ${minutes} min`;
  if (r.error) return `cannot start: ${r.error.code || r.error.message}`;
  if (r.signal) return `stopped by ${r.signal}`;
  if (r.status === null || r.status === undefined) return 'no exit code';
  return null;
};

/**
 * Runs the script checks `checks` (the filled `checks` of a target) one by one in the copy `copy`, with the env `env`. A check
 * with `paths` runs only when a file of `changed` (repo paths) matches one of them, else it gives `skipped`. A check with
 * `needs` runs that command first; a failure gives `notRun` with the reason. A command that cannot start, a timeout
 * (CHECK_MINUTES) or a stop by a signal gives `notRun` too: such a check is never a pass. The output of each command goes to
 * `<outDir>/<index>-<label>.log`. Gives `[{ label, exit, errors, firstLine }]`, plus `notRun: <reason>` or `skipped: <reason>`
 * (then `exit`, `errors` and `firstLine` are null). The path of `copy` is removed from the output before the summary.
 * Example: `[{ label: 'lint', exit: 1, errors: 3, firstLine: 'src/a.ts:3:1 error no-unused-vars' }, { label: 'build', exit: 0, errors: 0, firstLine: '…' }]`.
 */
export function runChecks({ copy, checks, changed = [], env, outDir, run = defaultRun, minutes = CHECK_MINUTES }) {
  mkdirSync(outDir, { recursive: true });
  const opts = { cwd: copy, env, timeout: minutes * 60000, killSignal: 'SIGTERM' };
  return (checks ?? []).map((c, index) => {
    const none = { label: c.label, exit: null, errors: null, firstLine: null };
    if (c.paths?.length && !changed.some((f) => c.paths.some((p) => new RegExp(p).test(f)))) return { ...none, skipped: 'no changed file matches' };
    const log = path.join(outDir, logName(index, c.label));
    if (c.needs?.length) {
      const n = run(c.needs[0], c.needs.slice(1), opts);
      const why = notStarted(n, minutes) ?? (n.status !== 0 ? `exit ${n.status}` : null);
      if (why) {
        writeFileSync(log, `$ ${c.needs.join(' ')}\n${n?.stdout ?? ''}${n?.stderr ?? ''}`);
        return { ...none, notRun: `needs ${c.needs.join(' ')}: ${why}` };
      }
    }
    const r = run(c.command[0], c.command.slice(1), opts);
    const text = `${r?.stdout ?? ''}${r?.stderr ? `\n${r.stderr}` : ''}`;
    writeFileSync(log, `$ ${c.command.join(' ')}\n${text}`);
    const why = notStarted(r, minutes);
    if (why) return { ...none, notRun: why };
    // the copy path goes out of the kept line: a repo path, never a home path, reaches metrics.json and the report
    return { label: c.label, exit: r.status, ...checkSummary(unrooted(text, copy), r.status) };
  });
}

/** True when the check result `c` ran and failed (an exit code that is not 0). */
export const checkFailed = (c) => Number.isInteger(c?.exit) && c.exit !== 0;

/** True when the check result `c` has no result (`notRun`): the next call runs it again. */
const noResult = (c) => Boolean(c?.notRun);

/**
 * Gives the check copy of run `runName` at `to`: the retest copy `runs/<runName>/retest-copy` when its mark
 * `runs/<runName>/retest-copy.ok` holds `to` (retestRun() writes it after the setup passed), else a new copy at `to` with
 * the base `.claude/bootstrap.json` and the target setup (prepareTargetCopy(), home `runs/<runName>/setup-home`, log
 * `runs/<runName>/retest-setup.log`), then the mark. Gives `{ copy }`, or `{ copy: null, reason }` when the setup failed. A
 * setup that a signal stopped throws an error with `signal`.
 */
export async function checkCopy({ dir, runName, to, target, env, run = defaultRun, prepare = prepareTargetCopy }) {
  const runDir = path.join(dir, 'runs', runName);
  const copy = path.join(runDir, 'retest-copy');
  const mark = `${copy}.ok`;
  if (existsSync(copy) && readText(mark).trim() === to) return { copy };
  rmSync(mark, { force: true });
  removeBelow(dir, copy);
  makeResultCopy({ dir, runName, resultCommit: to, into: copy, run });
  const res = await prepare({ copy, target, env, home: makeSetupHome(runDir), log: path.join(runDir, 'retest-setup.log'), run });
  if (res?.signal) throw Object.assign(new Error(`checks setup stopped: ${res.signal}`), { signal: res.signal });
  if (res && !res.ok) return { copy: null, reason: `setup failed: ${res.cmd}` };
  writeFileSync(mark, `${to}\n`);
  return { copy };
}

/** Gives the env of the checks of the run folder `runDir`: envOf() of the target with the home `<runDir>/checks-home` (the env of the retest). */
const checksEnv = ({ env, runDir, target }) => {
  const home = path.join(runDir, 'checks-home');
  mkdirSync(home, { recursive: true });
  return envOf({ env, home, mark: 'checks', target });
};

/**
 * Runs the script checks of `target` for the result `to` of run `runName` (a snapshot `b-<k>` or `x-<n>`, or a fix run) and
 * keeps them in its `metrics.json` (the object `m`, written to `runs/<runName>/metrics.json`): `checks` (runChecks()) and
 * `checksCommit` (`to`). Kept checks of the same commit with no `notRun` item are used again. The changed files are
 * `git diff --name-only <from> <to>` of the run tree. The copy is checkCopy(); a failed setup makes each check `notRun`.
 * Gives `{ checks, reused }`, or null when the target has no checks.
 */
export async function runRunChecks({ dir, runName, m, from, to, target, env, run = defaultRun, prepare = prepareTargetCopy }) {
  if (!target?.checks?.length) return null;
  if (m.checksCommit === to && Array.isArray(m.checks) && !m.checks.some(noResult)) return { checks: m.checks, reused: true };
  const runDir = path.join(dir, 'runs', runName);
  const tree = path.join(runDir, 'tree');
  const changed = git(run, ['-C', tree, 'diff', ...NO_DIFF_CMDS, '--name-only', from, to]).split('\n').filter(Boolean);
  const { copy, reason } = await checkCopy({ dir, runName, to, target, env, run, prepare });
  m.checks = copy
    ? runChecks({ copy, checks: target.checks, changed, env: checksEnv({ env, runDir, target }), outDir: path.join(runDir, 'checks'), run })
    : target.checks.map((c) => ({ label: c.label, exit: null, errors: null, firstLine: null, notRun: reason }));
  m.checksCommit = to;
  writeMetrics(path.join(runDir, 'metrics.json'), m);
  return { checks: m.checks, reused: false };
}

/**
 * Runs the script checks of `target` for side A (the merge commit of `ticket`) on the control copy of the merge
 * (makeMergeCopy(), `judge/merge`, with the target setup) and keeps them in `runs/a-1/metrics.json` (`checks`,
 * `checksCommit` = the merge commit). The changed files are `git diff --name-only <base> <merge>` of `repo`. Kept checks of
 * the same commit with no `notRun` item are used again. Gives `{ checks, reused }`, or null when the target has no checks or
 * there is no `runs/a-1/metrics.json`. A setup that a signal stopped throws an error with `signal`.
 */
export async function runAChecks({ dir, repo, ticket, target, env, run = defaultRun, setup = undefined }) {
  if (!target?.checks?.length) return null;
  const file = path.join(dir, 'runs', 'a-1', 'metrics.json');
  const m = readJson(file);
  if (!m) return null;
  if (m.checksCommit === ticket.merge && Array.isArray(m.checks) && !m.checks.some(noResult)) return { checks: m.checks, reused: true };
  const changed = git(run, ['-C', repo, 'diff', ...NO_DIFF_CMDS, '--name-only', ticket.base, ticket.merge]).split('\n').filter(Boolean);
  const control = await makeMergeCopy({ dir, repo, merge: ticket.merge, submodules: ticket.submodules ?? [], target, env, run, ...(setup ? { setup } : {}) });
  if (control.setup?.signal) throw Object.assign(new Error(`checks setup stopped: ${control.setup.signal}`), { signal: control.setup.signal });
  const runDir = path.join(dir, 'runs', 'a-1');
  m.checks = control.ok
    ? runChecks({ copy: control.copy, checks: target.checks, changed, env: checksEnv({ env, runDir, target }), outDir: path.join(runDir, 'checks'), run })
    : target.checks.map((c) => ({ label: c.label, exit: null, errors: null, firstLine: null, notRun: `setup failed: ${control.setup?.cmd ?? '?'}` }));
  m.checksCommit = ticket.merge;
  writeMetrics(file, m);
  return { checks: m.checks, reused: false };
}

/**
 * Gives the lines of the failed checks of `checks` for the fix prompt: `- failed: <label> (<command>), exit <n>, <k> errors:
 * <first line>`; `targetChecks` gives the commands. Gives [] when none failed.
 */
export function failedCheckLines(checks, targetChecks = []) {
  return (checks ?? []).filter(checkFailed).map((c) => {
    const cmd = targetChecks.find((t) => t.label === c.label)?.command;
    return `- failed: ${c.label}${cmd ? ` (${cmd.join(' ')})` : ''}, exit ${c.exit}, ${c.errors} errors: ${c.firstLine ?? ''}`.trimEnd();
  });
}

/** Gives the one-line text of the checks of a run: `checks 2 passed, 1 failed, 1 not run, 1 skipped`. */
export function checksLine(checks) {
  const n = (fn) => (checks ?? []).filter(fn).length;
  const parts = [`${n((c) => c.exit === 0)} passed`, `${n(checkFailed)} failed`];
  if (n((c) => c.notRun)) parts.push(`${n((c) => c.notRun)} not run`);
  if (n((c) => c.skipped)) parts.push(`${n((c) => c.skipped)} skipped`);
  return `checks ${parts.join(', ')}`;
}

/**
 * Gives the report text of one check result: `<label> pass`, `<label> fail (exit <n>, <k> errors)`, `<label> not run
 * (<reason>)` or `<label> skipped (<reason>)`.
 */
export function checkText(c) {
  if (c.notRun) return `${c.label} not run (${c.notRun})`;
  if (c.skipped) return `${c.label} skipped (${c.skipped})`;
  if (c.exit === 0) return `${c.label} pass`;
  return `${c.label} fail (exit ${c.exit}, ${c.errors} errors)`;
}
