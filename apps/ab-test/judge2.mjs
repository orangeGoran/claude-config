// judge2.mjs — the judge v2 of experiment 2 of the A/B test: one requirement list per ticket (Codex, from the plan text
// only), one blind Codex judge per result against that list, one Claude confirm step for the judge defects, and the hidden
// tests split into new and existing tests. Guide: docs/ab-test.md, "Experiment 2".

import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GIT_OPTS, NO_DIFF_CMDS, STRIP, defaultRun, freeLock, otherWorktrees, takeLock, writeSubmodule } from './sandbox.mjs';
import { BLIND_EXCLUDES, claudeUsage, leakNeedles, leakScan, writeMetrics } from './metrics.mjs';
import { quotaCheck } from './quota.mjs';
import { claudeArgs, envOf, exitCodeOf, makeHome } from './side-b.mjs';
import { applyControl, defaultJudgeRun, hiddenResult, makeMergeCopy, makeResultCopy, parseTap, removeBelow, runCodex, runHidden, runnableHidden, writeHidden } from './judge.mjs';
import { runSession } from './session.mjs';
import {
  LOGIN_HINT, SCHEMAS, authLinkOk, checkCoverage, checkShape, claudeStageArgs, codexArgs, codexToolUses, coverageOk, coverageText, loginChanged, makeCodexHome, structuredAnswer,
} from './engines.mjs';
import { codexMeasure, snapshotOf } from './variants.mjs';

/** The time caps (minutes) of the judge v2 sessions. No option changes them. */
export const JUDGE2_CAPS = Object.freeze({ requirements: 30, judge: 30, confirm: 20 });

/** The results that judge2 judges, in order: A (the merged PR), B (the Claude snapshot) and the 4 fix variants. */
export const JUDGE2_VARIANTS = Object.freeze(['A', 'B', 'C1', 'C2', 'C3', 'C4']);

/** The fixed prompt of the requirement list. The working folder holds only plan.md. */
export const REQUIREMENTS_PROMPT = `Your working folder holds plan.md, the plan of a change.
Make the list of the requirements of this plan: each thing the change must do (kind behaviour), each test it must add
(kind test) and each document it must change (kind doc). One short sentence per requirement. Give the ids R1, R2, R3 and
so on, in the order of the plan. List only what the plan asks for; do not add requirements of your own.
Answer only with JSON in the given schema.
`;

/** The fixed prompt of the blind judge. It names no variant and no run. */
export const JUDGE_PROMPT = `Judge one change against its plan. Your working folder holds plan.md (the plan), requirements.json (the
requirements of the plan, each with an id), change.patch (the change) and code/ (the code after the change; read it, do
not change it).
For each requirement of requirements.json, give one item with its id, a status (met, partial or missing) and a note of one
sentence. List every requirement id exactly once.
Then list the findings. A defect is code that is wrong: a bug, a case that does not work, a test that the plan asks for
and that is missing or wrong. A difference is another wording or another implementation that still meets the plan.
Give each finding a severity (high: the feature does not work or data is lost; medium: a case does not work; low: a small
defect), the kind (defect or difference), a short title, the file (a repository path) and the requirement id it belongs
to (an empty text when none). Do not list style notes.
Answer only with JSON in the given schema.
`;

/** The fixed prompt of the confirm step. The working folder is the judge folder plus defects.json. */
export const CONFIRM_PROMPT = `Check the defects that a reviewer found in a change. Your working folder holds plan.md (the plan),
requirements.json, change.patch (the change), code/ (the code after the change; read it, do not change it) and
defects.json (the defects, each with an index).
For each defect of defects.json, give one item with its index and a verdict: confirmed (the defect is really in code/) or
rejected (it is not a defect, or it is not there). For a confirmed defect, give the file (a repository path below code/,
without the code/ part) and a quote: one line copied exactly from that file that shows the defect. Add a reason of one
sentence. List every defect index exactly once.
Answer only with JSON in the given schema.
`;

/** An error for a refused call (the command gives exit 2 for it). */
const refuse = (msg) => Object.assign(new Error(msg), { refused: true });

/** Runs git with the fixed options; throws on a failure; gives stdout. */
const git = (run, args, opts = {}) => {
  const r = run('git', [...GIT_OPTS, ...args], opts);
  if (!r || r.error || r.status !== 0) throw new Error(`git ${args.slice(0, 4).join(' ')} failed: ${String(r?.stderr ?? r?.error?.message ?? '').trim()}`);
  return String(r.stdout ?? '');
};

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const readText = (file) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
const real = (p) => { try { return realpathSync(p); } catch { return p; } };
const writeJson = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const isStop = (status) => String(status).startsWith('stopped: ');
const resultLines = (logText) => String(logText ?? '').split('\n').filter((l) => l.trim().startsWith('{'))
  .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((o) => o?.type === 'result');

/** The TAP escapes of a test name (`\#`, `\\`) back to plain text. */
const tapUnescape = (name) => String(name).replace(/\\(#|\\)/g, '$1');

/** The paths that a blind judge folder leaves out: the excludes, the STRIP paths and every CLAUDE.md. */
const blindSpec = (excludes) => ['--', '.', ...[...excludes, ...STRIP.map((p) => p.replace(/\/$/, ''))].map((p) => `:!${p}`), ':(exclude,glob)**/CLAUDE.md'];

/**
 * Makes a fresh Codex home `<v2>/codex-home` for one judge session (an older one is removed first, so no session sees the
 * rollouts of another). Gives `{ codexHome, home }` (`home`: the HOME folder `<v2>/home`).
 */
function freshCodexHome(dir, v2, realHome) {
  removeBelow(dir, path.join(v2, 'codex-home'));
  const home = path.join(v2, 'home');
  mkdirSync(home, { recursive: true });
  return { codexHome: makeCodexHome(v2, realHome), home };
}

/** The evidence files of a requirements try in `judge/v2/`. */
const TRY_FILES = ['requirements.answer.json', 'requirements.codex.jsonl', 'codex-home'];

/**
 * The files that only a requirements try writes. `codex-home/` is not one of them: the judge sessions of judgeDiff() also
 * leave it in `judge/v2/`.
 */
const TRY_MARKS = ['requirements.answer.json', 'requirements.codex.jsonl'];

/** The name of the Codex log of the done requirements try in `judge/v2/`. */
const DONE_LOG = 'requirements.codex.done.jsonl';

/** The name of the answer of the done requirements try in `judge/v2/`. */
const DONE_ANSWER = 'requirements.answer.done.json';

/** The try status of evidence that an earlier call left in `judge/v2/` (its usage is not measured). */
export const LEFT_OVER = 'stopped: left by an earlier call';

/**
 * Keeps the evidence of a requirements try that is not done: moves `requirements.answer.json`, `requirements.codex.jsonl`
 * and `codex-home/` of `v2` (when present) into the new folder `requirements.try-<k>/` (k: the first free number from 1),
 * and appends `{ status, codex, at, folder }` to `requirements-tries.json`.
 */
function keepTry({ dir, v2, status, usage }) {
  let k = 1;
  while (existsSync(path.join(v2, `requirements.try-${k}`))) k++;
  const folder = `requirements.try-${k}`;
  mkdirSync(path.join(v2, folder));
  for (const name of TRY_FILES) {
    if (existsSync(path.join(v2, name))) renameSync(path.join(v2, name), path.join(v2, folder, name));
  }
  const triesFile = path.join(v2, 'requirements-tries.json');
  const tries = readJson(triesFile);
  writeJson(triesFile, [...(Array.isArray(tries) ? tries : []), { status, codex: usage ?? null, at: new Date().toISOString(), folder: path.relative(dir, path.join(v2, folder)) }]);
}

/**
 * Makes the requirement list of the sandbox `dir` once: when `judge/v2/requirements.json` exists, it is reused (delete the
 * file to make it again). Else Codex reads only `plan.md` (the plan of the Claude snapshot `runs/b-<k>/plan.md`) in a new
 * temp folder, with a fresh Codex home `judge/v2/codex-home` and the cap of 30 min. The answer must pass checkShape()
 * `requirements`, hold one item or more and no repeated id, else `failed: bad answer (...)`. Writes `{ items, plan, codex,
 * leak }`: `leak` is the leak scan of the Codex tool uses (leakNeedles() with `others`, the sandbox and the temp folder as
 * `tree`). A try that is not done keeps its evidence: its answer, Codex log and Codex home move into
 * `judge/v2/requirements.try-<k>/`, and `{ status, codex, at, folder }` is appended to `judge/v2/requirements-tries.json`.
 * Evidence that an earlier call left (its process ended during the session: `requirements.answer.json` or
 * `requirements.codex.jsonl` is in `judge/v2/`) moves there first, with the status LEFT_OVER and `codex` null. A done try
 * renames its answer to `requirements.answer.done.json` and its log to `requirements.codex.done.jsonl`, so a later call does not take it as left over. Gives `{ status, exitCode, signal, items, reused, notes, usage }` (`usage`: the Codex usage of the session; of the kept
 * list when reused).
 */
export async function makeRequirements({ dir, repo, env = process.env, quota = quotaCheck, codex = 'codex', codexModel = null, effort = null,
  realHome = os.homedir(), quotaEveryMs = 300000, run = defaultRun, runCodexFn = runCodex, others = [] }) {
  const v2 = path.join(dir, 'judge', 'v2');
  const file = path.join(v2, 'requirements.json');
  const kept = readJson(file);
  if (kept?.items?.length) return { status: 'done', exitCode: 0, signal: null, items: kept.items, reused: true, notes: [], usage: kept.codex ?? null };
  const snap = snapshotOf(dir, 'claude', run);
  const planFile = snap ? path.join(snap.dir, 'plan.md') : null;
  if (!planFile || !existsSync(planFile)) throw refuse('no B run with the status done and a plan: run run-b first');
  mkdirSync(v2, { recursive: true });
  const folder = mkdtempSync(path.join(os.tmpdir(), 'ab-req-'));
  const notes = [];
  try {
    writeFileSync(path.join(folder, 'plan.md'), readFileSync(planFile, 'utf8'));
    // evidence that an earlier call left (its process ended during the session) is kept as a try before a new try starts
    if (TRY_MARKS.some((name) => existsSync(path.join(v2, name)))) keepTry({ dir, v2, status: LEFT_OVER, usage: null });
    const { codexHome, home } = freshCodexHome(dir, v2, realHome);
    const out = path.join(v2, 'requirements.answer.json');
    rmSync(out, { force: true });
    const startMs = Date.now();
    const r = await runCodexFn({
      cwd: folder, prompt: REQUIREMENTS_PROMPT, schema: SCHEMAS.requirements, out, env, quota, quotaEveryMs, maxMinutes: JUDGE2_CAPS.requirements, codex,
      args: codexArgs({ mode: 'review', model: codexModel, effort }), codexEnv: { ...envOf({ env, home, mark: 'judge2' }), CODEX_HOME: codexHome },
      jsonLog: path.join(v2, 'requirements.codex.jsonl'),
    });
    notes.push(...(r.notes ?? []));
    let status = r.status;
    if (!authLinkOk(codexHome, realHome)) status = 'failed: codex login changed in judge/v2';
    const jsonlText = readText(path.join(v2, 'requirements.codex.jsonl'));
    const usage = codexMeasure({ codexHome, startMs, jsonlText, notes }).usage;
    const ticket = readJson(path.join(dir, 'ticket.json'));
    const leak = leakScan(codexToolUses(jsonlText), leakNeedles({ repo, pr: ticket?.pr ?? null, sandbox: dir, others, tree: folder }));
    const answer = readJson(out);
    if (status === 'done') {
      const errors = answer ? checkShape(answer, 'requirements') : ['no answer'];
      const ids = (answer?.items ?? []).map((i) => i?.id);
      const repeated = ids.filter((id, i) => ids.indexOf(id) !== i);
      if (errors.length) status = `failed: bad answer (${errors.slice(0, 3).join('; ')})`;
      else if (!ids.length) status = 'failed: bad answer (empty requirement list)';
      else if (repeated.length) status = `failed: bad answer (${[...new Set(repeated)].map((id) => `repeated ${id}`).join(', ')})`;
    }
    if (status !== 'done') {
      keepTry({ dir, v2, status, usage });
      return { status, exitCode: exitCodeOf(status, r.signal ?? null), signal: r.signal ?? null, items: null, reused: false, notes, usage };
    }
    writeJson(file, { items: answer.items, plan: snap.name, codex: usage, leak });
    // a done try leaves no try mark: its answer and its log get the done names
    renameSync(out, path.join(v2, DONE_ANSWER));
    if (existsSync(path.join(v2, 'requirements.codex.jsonl'))) renameSync(path.join(v2, 'requirements.codex.jsonl'), path.join(v2, DONE_LOG));
    return { status, exitCode: 0, signal: null, items: answer.items, reused: false, notes, usage };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/**
 * Splits the hidden test names of a hiddenResult() (`hidden.names`: `{ file, name, ok }`) into new and existing tests: a
 * name is `new` when `git show <base>:<file>` of `repo` fails (the file is not in the base) or its text does not hold the
 * name, else `existing`. The excluded failures are not in `names`, so they are left out. Gives `{ new: { pass, fail },
 * existing: { pass, fail } }`.
 */
export function splitHidden({ hidden, base, repo, run = defaultRun }) {
  const out = { new: { pass: 0, fail: 0 }, existing: { pass: 0, fail: 0 } };
  const texts = new Map();
  const baseText = (file) => {
    if (!texts.has(file)) {
      let text = null;
      try { text = git(run, ['-C', repo, 'show', `${base}:${file}`]); } catch { text = null; }
      texts.set(file, text);
    }
    return texts.get(file);
  };
  for (const n of hidden?.names ?? []) {
    const text = baseText(n.file);
    const kind = text !== null && text.includes(tapUnescape(n.name)) ? 'existing' : 'new';
    out[kind][n.ok ? 'pass' : 'fail']++;
  }
  return out;
}

/**
 * Makes one blind judge folder: a new temp folder outside the sandbox with `plan.md` (`planText`), `requirements.json`
 * (`{ items }`), `change.patch` (`git diff <from> <commit>` of `resultRepo`) and `code/` (`git archive <commit>`, so no
 * `.git` and no commit message). The patch and `code/` leave out `excludes` (default BLIND_EXCLUDES), the STRIP paths and
 * every `CLAUDE.md` (isStripped()). No file or folder name holds a variant or run name. Gives the folder path.
 */
export function judgeFolder({ requirements, planText, resultRepo, from, commit, run = defaultRun, excludes = BLIND_EXCLUDES }) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'ab-judge-'));
  try {
    writeFileSync(path.join(folder, 'plan.md'), planText);
    writeJson(path.join(folder, 'requirements.json'), { items: requirements });
    writeFileSync(path.join(folder, 'change.patch'), git(run, ['-C', resultRepo, 'diff', ...NO_DIFF_CMDS, from, commit, ...blindSpec(excludes)]));
    extractTree({ repo: resultRepo, commit, into: path.join(folder, 'code'), run, excludes });
    return folder;
  } catch (e) {
    rmSync(folder, { recursive: true, force: true });
    throw e;
  }
}

/**
 * Writes the tree of `commit` of `repo` into the new folder `into` (`git archive`, so no `.git` and no commit message), with
 * `excludes` (default BLIND_EXCLUDES), the STRIP paths and every `CLAUDE.md` left out by the exclude pathspecs of
 * blindSpec(), so they are never unpacked. Each submodule of `submodules` (`ticket.json`: `{ path, commit }`) is written
 * into `into` as plain files (writeSubmodule()), with the same paths left out by pathspecs (the excludes below the
 * submodule path, relative to it, and the STRIP paths and `CLAUDE.md` of the submodule itself), and no `.gitmodules` is
 * left. Before a submodule is written, each symlink on its path in `into` is removed (the link only), so its files never
 * go out of `into`. No path is deleted through a symlink. At the end, unlinkOutside() removes each symlink that leads out
 * of `into` (the link only, never its target), so a judge that reads the folder never reads another result, the sandbox
 * or the home folder through a link of the commit. Example: a result commit with `docs/link.md -> /home/ana/notes.md` or
 * `docs/r2.md -> ../../r2/docs/a.md` gives no `docs/link.md` and no `docs/r2.md`; `docs/b.md -> a.md` stays. The judge v2
 * `code/`, the judge v3 `base/` and `code/` and the `r<k>/` folders of the wording check use it. Gives `into`.
 */
export function extractTree({ repo, commit, into, run = defaultRun, excludes = BLIND_EXCLUDES, submodules = [] }) {
  mkdirSync(into, { recursive: true });
  const tar = `${into}.tar`;
  git(run, ['-C', repo, 'archive', '--format=tar', '-o', tar, commit, ...blindSpec(excludes).slice(1)]);
  const x = run('tar', ['-xf', tar, '-C', into]);
  rmSync(tar, { force: true });
  if (!x || x.error || x.status !== 0) throw new Error(`tar -xf failed: ${String(x?.stderr ?? x?.error?.message ?? '').trim()}`);
  for (const s of submodules || []) {
    unlinkOnPath(into, s.path);
    // the files of a submodule are left out like the parent's: by their repo path (an exclude below the submodule, made
    // relative to it), and by their path in the submodule (its own agent config); an exclude of the submodule path itself
    // only leaves out the gitlink of the parent tree
    const subExcludes = excludes.filter((e) => e.startsWith(`${s.path}/`)).map((e) => e.slice(s.path.length + 1));
    writeSubmodule({ repo, sub: s.path, commit: s.commit, into, tar: `${into}-sub.tar`, run, spec: blindSpec(subExcludes).slice(1) });
  }
  // rmSync with no recursive option removes a symlink itself, never its target
  if ((submodules || []).length) rmSync(path.join(into, '.gitmodules'), { force: true });
  unlinkOutside(into);
  return into;
}

/**
 * Removes each symlink on the relative path `rel` below `root` (each folder of the path and the path itself; the link
 * only, never its target), so a later write to `<root>/<rel>` stays below `root`. Example: a result commit that has
 * `vendor -> /home/ana` gives no `vendor` link before the submodule `vendor/lib` is written.
 */
function unlinkOnPath(root, rel) {
  let p = root;
  for (const part of rel.split('/').filter(Boolean)) {
    p = path.join(p, part);
    let st = null;
    try { st = lstatSync(p); } catch { return; }
    if (st.isSymbolicLink()) { unlinkSync(p); return; }
  }
}

/**
 * Removes each symlink below `root` whose target leads out of `root`: by its text (the target resolved from the link's
 * folder) or by its real path when the target exists. It removes the link itself (unlinkSync), never a target, and it
 * never goes into a linked folder. A dangling link whose text stays below `root` stays.
 */
function unlinkOutside(root) {
  const realRoot = realpathSync.native(root);
  const below = (p) => p === realRoot || p.startsWith(realRoot + path.sep);
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isSymbolicLink()) {
        let real = null;
        // realpathSync.native: the OS rule (a `..` after a link goes up from the link's target), as a shell `cat` follows it
        try { real = realpathSync.native(p); } catch { /* dangling: only its text counts */ }
        if (!below(path.resolve(dir, readlinkSync(p))) || (real !== null && !below(real))) unlinkSync(p);
      } else if (e.isDirectory()) walk(p);
    }
  };
  walk(realRoot);
}

/**
 * Runs the blind judge of one result in its judge folder `folder`: one runCodex() with SCHEMAS.judge2, JUDGE_PROMPT, a fresh
 * Codex home `judge/v2/codex-home` and the cap of 30 min. The answer must pass checkShape() `judge2` and checkCoverage()
 * over the requirement ids `ids`, else `failed: bad answer (<ids>)`. `jsonLog` keeps the Codex events. Gives `{ status,
 * signal, answer, usage, notes }`.
 */
export async function judgeDiff({ dir, folder, ids, env = process.env, quota = quotaCheck, codex = 'codex', codexModel = null, effort = null,
  realHome = os.homedir(), quotaEveryMs = 300000, jsonLog = null, runCodexFn = runCodex }) {
  const v2 = path.join(dir, 'judge', 'v2');
  mkdirSync(v2, { recursive: true });
  const { codexHome, home } = freshCodexHome(dir, v2, realHome);
  const out = path.join(folder, 'answer.json');
  const notes = [];
  const startMs = Date.now();
  const r = await runCodexFn({
    cwd: folder, prompt: JUDGE_PROMPT, schema: SCHEMAS.judge2, out, env, quota, quotaEveryMs, maxMinutes: JUDGE2_CAPS.judge, codex,
    args: codexArgs({ mode: 'review', model: codexModel, effort }), codexEnv: { ...envOf({ env, home, mark: 'judge2' }), CODEX_HOME: codexHome }, jsonLog,
  });
  notes.push(...(r.notes ?? []));
  let status = r.status;
  if (!authLinkOk(codexHome, realHome)) status = 'failed: codex login changed in judge/v2';
  const usage = codexMeasure({ codexHome, startMs, jsonlText: jsonLog ? readText(jsonLog) : '', notes }).usage;
  const answer = readJson(out);
  rmSync(out, { force: true });
  if (status === 'done') {
    const errors = answer ? checkShape(answer, 'judge2') : ['no answer'];
    if (errors.length) status = `failed: bad answer (${errors.slice(0, 3).join('; ')})`;
    else {
      const c = checkCoverage(answer, 'judge', ids);
      if (!coverageOk(c)) status = `failed: bad answer (${coverageText(c)})`;
    }
  }
  return { status, signal: r.signal ?? null, answer: status === 'done' ? answer : null, usage, notes };
}

/**
 * Confirms the `defect` findings of a judge answer (a `difference` never counts). With no defect it runs nothing. Else one
 * isolated `claude -p` (fresh home in a new `judge/v2/confirm-*` folder, the env allowlist and deny list of B, claudeStageArgs()
 * `readonly` with the confirm schema, the cap of 20 min) runs in the judge folder `folder` with `defects.json` (`[{ index,
 * severity, title, file, requirement }]`, index from 1). The answer must pass checkShape() `confirm` and checkCoverage() over
 * the indexes. A defect counts only with `verdict: confirmed`, a `file` and a non-empty `quote` that occurs in `git show
 * <commit>:<file>` of `resultRepo` (the session cannot change it). Gives `{ status, signal, defects, answer, usage,
 * sessionDir, notes }` (`defects`: the findings with `index` and `confirmed`).
 */
export async function confirmDefects({ dir, folder, answer, resultRepo, commit, repo, env = process.env, quota = quotaCheck, claude = 'claude', model = null,
  realHome = os.homedir(), quotaEveryMs = 300000, others = [], run = defaultRun }) {
  const defects = (answer?.findings ?? []).filter((f) => f.kind === 'defect').map((f, i) => ({ index: i + 1, ...f, confirmed: false }));
  if (!defects.length) return { status: 'done', signal: null, defects, answer: null, usage: null, sessionDir: null, notes: [] };
  const v2 = path.join(dir, 'judge', 'v2');
  mkdirSync(v2, { recursive: true });
  writeJson(path.join(folder, 'defects.json'), defects.map(({ index, severity, title, file, requirement }) => ({ index, severity, title, file, requirement })));
  const sessionDir = mkdtempSync(path.join(v2, 'confirm-'));
  const home = makeHome(sessionDir, realHome);
  const args = claudeStageArgs({
    base: claudeArgs({ model, repo: real(repo), sandbox: real(dir), others: others.map(real) }), mode: 'readonly',
    schemaText: readFileSync(SCHEMAS.confirm, 'utf8'),
  });
  const log = path.join(sessionDir, 'log.jsonl');
  const r = await runSession({ cmd: claude, args, cwd: folder, env: envOf({ env, home, mark: 'judge2' }), stdin: CONFIRM_PROMPT, stdout: log,
    quota, quotaEveryMs, maxMinutes: JUDGE2_CAPS.confirm, port: env.DASH_PORT });
  const notes = [...r.notes];
  if (r.stderr?.trim()) writeFileSync(path.join(sessionDir, 'stderr.txt'), r.stderr);
  const logText = readText(log);
  const usage = claudeUsage(logText, path.join(home, '.claude', 'projects'));
  let status = r.status;
  if (status === 'done' && !resultLines(logText).length) status = 'failed: no result';
  const got = structuredAnswer(logText);
  if (status === 'done') {
    const errors = got ? checkShape(got, 'confirm') : ['no answer'];
    if (errors.length) status = `failed: bad answer (${errors.slice(0, 3).join('; ')})`;
    else {
      const c = checkCoverage(got, 'confirm', defects.map((d) => d.index));
      if (!coverageOk(c)) status = `failed: bad answer (${coverageText(c)})`;
    }
  }
  if (status === 'done') {
    const files = new Map();
    const fileText = (file) => {
      if (!files.has(file)) { let t = null; try { t = git(run, ['-C', resultRepo, 'show', `${commit}:${file}`]); } catch { t = null; } files.set(file, t); }
      return files.get(file);
    };
    for (const item of got.items) {
      const d = defects.find((x) => x.index === item.index);
      const file = String(item.file ?? '').trim().replace(/^code\//, '');
      const quote = String(item.quote ?? '').trim();
      const text = item.verdict === 'confirmed' && file && quote ? fileText(file) : null;
      d.confirmed = text !== null && text.includes(quote);
      d.evidence = { file, quote, why: item.why, verdict: item.verdict };
    }
  }
  return { status, signal: r.signal ?? null, defects, answer: got, usage, sessionDir: path.relative(dir, sessionDir), notes };
}

/** Gives the newest fix run `c<N>-<n>` of `variant` with the status `done` and a result commit, or null. */
function newestDoneFix(dir, variant) {
  const side = variant.toLowerCase();
  let names = [];
  try { names = readdirSync(path.join(dir, 'runs')); } catch { return null; }
  const ns = names.map((n) => n.match(new RegExp(`^${side}-(\\d+)$`))).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => b - a);
  for (const n of ns) {
    const m = readJson(path.join(dir, 'runs', `${side}-${n}`, 'metrics.json'));
    if (m?.status === 'done' && m.resultCommit) return `${side}-${n}`;
  }
  return null;
}

/**
 * Gives the result runs of the sandbox `dir` that judge v2 and judge v3 judge: `B` is `runs/b-<k>` with `k` =
 * defaultJudgeRun(), and `C1` to `C4` are the newest fix run `c<N>-<n>` with the status `done` and a result commit. Each
 * value is `{ runName, runDir, resultCommit }`, or null when the variant has no such run.
 */
export function resultRuns(dir) {
  const of = (runName) => {
    if (!runName) return null;
    const runDir = path.join(dir, 'runs', runName);
    const resultCommit = readJson(path.join(runDir, 'metrics.json'))?.resultCommit;
    return resultCommit ? { runName, runDir, resultCommit } : null;
  };
  const k = defaultJudgeRun(dir);
  const out = { B: of(k ? `b-${k}` : null) };
  for (const v of ['C1', 'C2', 'C3', 'C4']) out[v] = of(newestDoneFix(dir, v));
  return out;
}

/**
 * Gives the result of `variant` in the sandbox `dir`: `{ name, runDir, tree, metricsFile, from, commit, resultRepo }`, or
 * null when it has none. A: `runs/a-1/metrics.json` must exist; its diff is base to merge of the main checkout `repo` (no
 * run tree). B and C1 to C4: the run of resultRuns(); B from its strip commit, a fix run from its first commit after `origin/main`.
 */
function resultOf({ dir, variant, repo, ticket, run, runs = resultRuns(dir) }) {
  if (variant === 'A') {
    const metricsFile = path.join(dir, 'runs', 'a-1', 'metrics.json');
    if (!existsSync(metricsFile)) return null;
    return { name: 'a-1', metricsFile, from: ticket.base, commit: ticket.merge, resultRepo: repo };
  }
  const r = runs[variant];
  if (!r) return null;
  const tree = path.join(r.runDir, 'tree');
  // B: its strip commit; a fix run: its first commit; both are the first commit after origin/main (snapshotOf() rule)
  const from = git(run, ['-C', tree, 'rev-list', '--reverse', `origin/main..${r.resultCommit}`]).split('\n').filter(Boolean)[0];
  if (!from) return null;
  return { name: r.runName, metricsFile: path.join(r.runDir, 'metrics.json'), from, commit: r.resultCommit, resultRepo: tree };
}

/** Parses each TAP item into `result`; a file that fails before its first test becomes unjudged (never passed). */
function parseItems(items) {
  for (const it of items) {
    it.result = parseTap(it.text, it.code);
    if (it.result.judged && it.result.failures.some((f) => f.beforeFirstTest)) {
      it.result = { judged: false, pass: 0, fail: 0, failures: [], passes: [] };
      it.line = 'failed before its first test';
    }
  }
  return items;
}

/** Gives the id of a requirement list `items`: the first 16 hex characters of the SHA-256 of its JSON text. */
export function requirementsIdOf(items) {
  return createHash('sha256').update(JSON.stringify(items)).digest('hex').slice(0, 16);
}

/**
 * Gives the id of a control run `items` (the parsed hidden items of the merge copy): the first 16 hex characters of the
 * SHA-256 of the JSON of the items sorted by `file`, each as `{ file, judged, pass, fail, passes, failures }` of its
 * `result` (`passes`: the sorted names of the passed tests; `failures`: the failed tests sorted, each with its name, the
 * `load` mark of a failure before the first test, and the `line` and `comments` text that classify() reads). applyControl()
 * matches by the failure names, and A's hidden score (hiddenResult(), splitHidden()) uses the passed names and the
 * classify() text, so a change of any of them changes the id. The order of the items does not change the id.
 */
export function controlIdOf(items) {
  const passesOf = (r) => (Array.isArray(r?.passes) ? r.passes.map(String) : []).sort();
  const failuresOf = (r) => (Array.isArray(r?.failures) ? r.failures : [])
    .map((f) => JSON.stringify([f.beforeFirstTest ? 'load' : 'test', String(f.name), f.line ?? '', f.comments ?? []])).sort();
  const rows = [...items].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
    .map((it) => ({ file: it.file, judged: it.result?.judged ?? false, pass: it.result?.pass ?? 0, fail: it.result?.fail ?? 0,
      passes: passesOf(it.result), failures: failuresOf(it.result) }));
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 16);
}

/**
 * Tells if the judgment of `variant` in the folder `v2` (`judge/v2`) can be kept for the result `res`: `<V>.json` has
 * status `done`, the result commit `res.commit` and the control id `controlId`, and the `quality2` of `res.metricsFile`
 * has the requirement list id `listId` and no unjudged hidden file. A record with no `controlId` is not kept. The record's
 * `judgeBy` (the models and the effort of the judge and the confirm step) must be equal to `judgeBy` (both missing is equal),
 * so a call with another judge model judges again.
 */
export function keptJudgment({ v2, variant, res, listId, controlId, judgeBy = null }) {
  const rec = readJson(path.join(v2, `${variant}.json`));
  if (!rec || rec.status !== 'done' || rec.resultCommit !== res.commit || !rec.controlId || rec.controlId !== controlId) return false;
  if (JSON.stringify(rec.judgeBy ?? null) !== JSON.stringify(judgeBy ?? null)) return false;
  const q = readJson(res.metricsFile)?.quality2;
  return q?.requirements?.listId === listId && q?.hidden?.unjudged === 0;
}

/** Builds the `quality2` value of one result. `listId` is the requirementsIdOf() of the list it was judged against. */
function quality2Of({ answer, defects, hidden, split, listId }) {
  const count = (s) => answer.requirements.filter((r) => r.status === s).length;
  const met = count('met'), partial = count('partial'), missing = count('missing'), total = answer.requirements.length;
  const confirmed = { high: 0, medium: 0, low: 0, test: hidden.behaviour };
  for (const d of defects) if (d.confirmed) confirmed[d.severity]++;
  let k = 0;
  const findings = answer.findings.map((f) => (f.kind === 'defect' ? { ...f, confirmed: defects[k++]?.confirmed ?? false } : { ...f, confirmed: false }));
  return {
    requirements: { met, partial, missing, total, coverage: total ? (met + 0.5 * partial) / total : null, listId },
    findings,
    confirmed,
    hidden: { new: split.new, existing: split.existing, excluded: hidden.excluded.length, unjudged: hidden.unjudged },
  };
}

const rate = (x) => `${x.pass}/${x.pass + x.fail}`;

/**
 * Runs judge v2 on the sandbox `dir` for `variants` (default JUDGE2_VARIANTS): the quota check (no go → `stopped: quota`,
 * exit 3), the sandbox lock `judge2`, makeRequirements(), the control run of every runnable hidden file on the merge copy
 * (makeMergeCopy() with writeHidden(), outputs in `judge/v2/merge-tap/`; A's hidden result and the control of every
 * variant). Per result: B and C1 to C4 get a makeResultCopy() copy `judge/v2/<V>-copy` with writeHidden() of every hidden
 * path, runHidden() of the runnable ones (outputs in `judge/v2/<V>-tap/`), each item parsed and paired with its control
 * item (applyControl()), then splitHidden(); A has no run tree and uses the control run. Then the blind judge folder
 * (judgeFolder()), judgeDiff(), confirmDefects(), the removal of the temp folder, `quality2` in the result's `metrics.json`
 * and `judge/v2/<V>.json` (the answers, the hidden result and the usage). A variant with no done result gets the line
 * `<V>: no result`; the judging of a variant first removes its old `quality2`; a failed variant gives exit 1 and the others
 * still run; a stop and a changed Codex login link (with the line LOGIN_HINT) end the call. Each `judge/v2/<V>.json` holds
 * the `controlId` (controlIdOf()) of the control run and the `judgeBy` (`codexModel`, `effort`, `model`) of the call.
 * With `keep` true, a variant that keptJudgment() accepts, while the control run has no unjudged file, is not judged
 * again: the line is `<V>: kept (judged before)` and its `quality2` stays.
 * `deps` can replace `run`, `runHidden`, `runCodex`, `otherWorktrees` and `quotaEveryMs`. A refused call throws an error
 * with `refused` true. Gives `{ exitCode, lines }`.
 */
export async function judge2({ dir, repo, root = null, env = process.env, variants = JUDGE2_VARIANTS, quota = quotaCheck, claude = 'claude', codex = 'codex',
  model = null, codexModel = null, effort = null, realHome = os.homedir(), log = () => {}, keep = false, deps = {} }) {
  void root;
  const run = deps.run ?? defaultRun;
  const quotaEveryMs = deps.quotaEveryMs ?? 300000;
  const runCodexFn = deps.runCodex ?? runCodex;
  const hiddenFn = deps.runHidden ?? runHidden;
  const lines = [];
  const say = (l) => { lines.push(l); log(l); };
  const first = await quota({ port: env.DASH_PORT });
  if (!first.go) { say(`stopped: quota (${first.reason ?? 'no go'})`); return { exitCode: 3, lines }; }
  const ticket = readJson(path.join(dir, 'ticket.json'));
  if (!ticket) throw refuse(`no sandbox in ${dir}: run prepare first`);
  if (ticket.target) throw refuse('judge2 does not judge target tickets: judge3 makes their requirement list');
  const unknown = variants.filter((v) => !JUDGE2_VARIANTS.includes(v));
  if (unknown.length) throw refuse(`unknown variant: ${unknown.join(', ')} (use ${JUDGE2_VARIANTS.join(', ')})`);
  try { takeLock(dir, 'judge2'); } catch (e) { throw refuse(e.message); }
  let exitCode = 0;
  try {
    const v2 = path.join(dir, 'judge', 'v2');
    mkdirSync(v2, { recursive: true });
    const req = await makeRequirements({ dir, repo, env, quota, codex, codexModel, effort, realHome, quotaEveryMs, run, runCodexFn });
    if (req.status !== 'done') {
      say(`requirements: ${req.status}`);
      if (loginChanged(req.status)) say(LOGIN_HINT);
      return { exitCode: req.exitCode || 1, lines };
    }
    say(`requirements: ${req.items.length} items${req.reused ? ', reused' : ''}`);
    const ids = req.items.map((i) => i.id);
    const planText = readFileSync(path.join(snapshotOf(dir, 'claude', run).dir, 'plan.md'), 'utf8');
    const excludes = [...BLIND_EXCLUDES, ...(ticket.submodules ?? []).map((s) => s.path)];
    const others = (deps.otherWorktrees ?? otherWorktrees)(repo);
    const runnable = runnableHidden(ticket.hidden);
    const runs = resultRuns(dir);

    const control = await makeMergeCopy({ dir, repo, merge: ticket.merge, submodules: ticket.submodules ?? [], env, run });
    writeHidden({ copy: control.copy, repo, merge: ticket.merge, hidden: ticket.hidden, run });
    const controlItems = parseItems(hiddenFn({ repo, copy: control.copy, files: runnable, outDir: path.join(v2, 'merge-tap'), env, run }));
    const controlOf = new Map(controlItems.map((it) => [it.file, it.result]));
    const controlId = controlIdOf(controlItems);
    const listId = requirementsIdOf(req.items);
    // the judge models and effort of this call: a kept judgment must come from the same ones
    const judgeBy = { codexModel: codexModel ?? null, effort: effort ?? null, model: model ?? null };

    for (const variant of variants) {
      let folder = null;
      try {
        // a git error of one variant (a missing fix tree) fails that variant only
        const res = resultOf({ dir, variant, repo, ticket, run, runs });
        if (!res) { say(`${variant}: no result`); continue; }
        if (keep && hiddenResult(controlItems).unjudged === 0 && keptJudgment({ v2, variant, res, listId, controlId, judgeBy })) {
          say(`${variant}: kept (judged before)`);
          continue;
        }
        // a new judgment replaces the old score: a judgment that fails leaves no quality2 of an earlier run
        const old = readJson(res.metricsFile);
        if (old && old.quality2 !== undefined) { delete old.quality2; writeMetrics(res.metricsFile, old); }
        let hidden;
        if (variant === 'A') hidden = hiddenResult(controlItems);
        else {
          const copy = path.join(v2, `${variant}-copy`);
          removeBelow(dir, copy);
          try {
            makeResultCopy({ dir, runName: res.name, resultCommit: res.commit, into: copy, run });
            writeHidden({ copy, repo, merge: ticket.merge, hidden: ticket.hidden, run });
            const items = parseItems(hiddenFn({ repo, copy, files: runnable, outDir: path.join(v2, `${variant}-tap`), env, run }));
            for (const it of items) applyControl(it, controlOf.get(it.file) ?? null);
            hidden = hiddenResult(items);
          } finally { removeBelow(dir, copy); }
        }
        const split = splitHidden({ hidden, base: ticket.base, repo, run });
        folder = judgeFolder({ requirements: req.items, planText, resultRepo: res.resultRepo, from: res.from, commit: res.commit, run, excludes });
        const j = await judgeDiff({ dir, folder, ids, env, quota, codex, codexModel, effort, realHome, quotaEveryMs,
          jsonLog: path.join(v2, `${variant}.codex.jsonl`), runCodexFn });
        if (j.status !== 'done') {
          say(`${variant}: judge ${j.status}`);
          writeJson(path.join(v2, `${variant}.json`), { variant, run: res.name, resultCommit: res.commit, controlId, judgeBy, status: j.status, hidden, split, usage: { codex: j.usage }, notes: j.notes });
          exitCode = Math.max(exitCode, exitCodeOf(j.status, j.signal));
          if (isStop(j.status)) break;
          if (loginChanged(j.status)) { say(LOGIN_HINT); break; }
          continue;
        }
        const c = await confirmDefects({ dir, folder, answer: j.answer, resultRepo: res.resultRepo, commit: res.commit, repo, env, quota, claude, model,
          realHome, quotaEveryMs, others, run });
        const record = { variant, run: res.name, resultCommit: res.commit, controlId, judgeBy, status: c.status, answer: j.answer, confirm: { answer: c.answer, defects: c.defects, sessionDir: c.sessionDir },
          hidden, split, usage: { codex: j.usage, claude: c.usage }, notes: [...j.notes, ...c.notes] };
        writeJson(path.join(v2, `${variant}.json`), record);
        if (c.status !== 'done') {
          say(`${variant}: confirm ${c.status}`);
          exitCode = Math.max(exitCode, exitCodeOf(c.status, c.signal));
          if (isStop(c.status)) break;
          continue;
        }
        const q = quality2Of({ answer: j.answer, defects: c.defects, hidden, split, listId });
        const m = readJson(res.metricsFile);
        m.quality2 = q;
        writeMetrics(res.metricsFile, m);
        const r = q.requirements, cf = q.confirmed;
        say(`${variant}: requirements ${r.met} met, ${r.partial} partial, ${r.missing} missing of ${r.total}, confirmed high ${cf.high} medium ${cf.medium} low ${cf.low} test ${cf.test}, `
          + `hidden new ${rate(split.new)} existing ${rate(split.existing)}${hidden.unjudged ? `, unjudged ${hidden.unjudged}` : ''}`);
      } catch (e) {
        if (e.refused) throw e;
        say(`${variant}: failed: ${e.message}`);
        exitCode = Math.max(exitCode, 1);
      } finally {
        if (folder) rmSync(folder, { recursive: true, force: true });
      }
    }
    return { exitCode, lines };
  } finally {
    freeLock(dir);
  }
}
