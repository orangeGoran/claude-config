// variants.mjs — experiment 2 of the A/B test: the Codex implementation snapshot, the independent reviews, one fix pass
// per variant (a fork of the implementer session), the targeted retests and the rechecks. Guide: docs/ab-test.md,
// "Experiment 2".

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { poolDirOf } from '../../.claude/scripts/check-slot.mjs';
import { transcriptDir } from '../dashboard/features/insights/backfill.mjs';
import { GIT_OPTS, NO_DIFF_CMDS, V3_REFUSAL, addRun, commitResult, defaultRun, freeLock, gitCmdFiles, nextRun, otherWorktrees, runSetup, stripAgentConfig, takeLock,
  v3TestsExist } from './sandbox.mjs';
import { BLIND_EXCLUDES, buildMetrics, diffStat, leakNeedles, leakScan, stageNeedles, writeMetrics } from './metrics.mjs';
import { quotaCheck } from './quota.mjs';
import { claudeArgs, envOf, exitCodeOf, makeHome, makeSetupHome, planPromptOf, setupEnv } from './side-b.mjs';
import { RUNNABLE_TEST, defaultJudgeRun, hiddenResult, makeResultCopy, prepareTargetCopy, removeBelow, runCodex, runHidden } from './judge.mjs';
import { targetOf } from './targets.mjs';
import { runSession } from './session.mjs';
import { checksLine, failedCheckLines, runAChecks, runRunChecks } from './checks.mjs';
import {
  LOGIN_HINT, SCHEMAS, authLinkOk, checkCoverage, checkShape, claudeStageArgs, codexArgs, codexLoadedAgents, codexRolloutUsage, codexToolUses,
  codexUsage, coverageOk, coverageText, loginChanged, makeCodexHome, structuredAnswer,
} from './engines.mjs';

/**
 * The variants of experiment 2: the engine that implements (the snapshot) and the engines that review. B has no review and
 * no fix (its result is the Claude snapshot).
 */
export const VARIANTS = Object.freeze({
  B: Object.freeze({ impl: 'claude', reviewers: Object.freeze([]) }),
  C1: Object.freeze({ impl: 'claude', reviewers: Object.freeze(['codex']) }),
  C2: Object.freeze({ impl: 'codex', reviewers: Object.freeze(['claude']) }),
  C3: Object.freeze({ impl: 'claude', reviewers: Object.freeze(['claude', 'codex']) }),
  C4: Object.freeze({ impl: 'codex', reviewers: Object.freeze(['claude', 'codex']) }),
});

/** The variants with a review and a fix pass. */
export const FIX_VARIANTS = Object.freeze(['C1', 'C2', 'C3', 'C4']);

/** The time caps (minutes) of the stages. No option changes them. */
export const CAPS = Object.freeze({ impl: 180, review: 30, fix: 60, recheck: 20 });

/** The fixed prompt of a review (both engines). The session's working folder holds the 3 named paths. */
export const REVIEW_PROMPT = `Review a change that implements a plan. Your working folder holds plan.md (the plan), change.patch (the change)
and code/ (the code after the change; read it, do not change it).
Find the code defects of the change and the gaps in its tests: bugs, edge cases, failure paths and missing tests. Do not
list style notes. Give each finding a severity (high: the feature does not work or data is lost; medium: a case does not
work; low: a small defect), a kind (bug, missing-test, edge-case or failure-path), the file (a repository path), the line
in the changed file (or null), a short title and a detail of one to three sentences.
Answer only with JSON in the given schema.
`;

/** The fixed prompt of a recheck (both engines). The session's working folder holds the named paths. */
export const RECHECK_PROMPT = `Recheck a fix. Your working folder holds findings.json (the findings of an earlier review of a change),
fixer-notes.md (the last message of the person who fixed them), fix.patch (the fix) and code/ (the code after the fix; read
it, do not change it).
For each finding of findings.json, give one item with its id and a status: fixed (the fix removes the defect), not-fixed
(the defect is still there) or rejected-ok (the code was not changed for it, and the reason in fixer-notes.md is right:
the finding is not valid). Add a note of one sentence. List every finding id exactly once.
Then list the new defects that fix.patch adds in newFindings, with the fields of a review finding (empty when none). Do not
list style notes.
Answer only with JSON in the given schema.
`;

/** The last line of the review and recheck prompts. */
const ANSWER_LINE = 'Answer only with JSON in the given schema.\n';

/**
 * Gives `prompt` (REVIEW_PROMPT or RECHECK_PROMPT) with the hard rules `rules` of a target: one paragraph before the last
 * line, `The project has these hard rules; a change that breaks one is a finding (kind bug):` and one `- <rule>` line per
 * rule. With no rule it gives `prompt` unchanged, so the results of claude-config stay comparable.
 */
export function withRules(prompt, rules = []) {
  if (!rules?.length) return prompt;
  if (!prompt.endsWith(ANSWER_LINE)) throw new Error('withRules: the prompt has no answer line');
  const para = ['The project has these hard rules; a change that breaks one is a finding (kind bug):', ...rules.map((r) => `- ${r}`)].join('\n');
  return `${prompt.slice(0, -ANSWER_LINE.length)}${para}\n${ANSWER_LINE}`;
}

/** The first part of the fix prompt; `<tree>` becomes the variant tree. */
const FIX_HEAD = (tree) => `The independent reviewers found the issues below in your change, and the test run of your changed test files gave the results below. Fix each valid finding in one pass, with a test where one is missing. When you think a finding is not valid, do not change the code for it and say why in one line. Your working folder is ${tree}; edit only files below it. Do not commit.`;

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
const round1 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
const isStop = (status) => String(status).startsWith('stopped: ');
const blindSpec = (excludes = BLIND_EXCLUDES) => ['--', '.', ...excludes.map((p) => `:!${p}`)];

/**
 * Gives the paths that a stage session must not read: `others` when the caller gives it, else the other worktrees of
 * `repo` (`deps.otherWorktrees` in tests) plus the `deny` paths of `target`.
 */
const othersOf = ({ others = null, repo, target = null, deps = {} }) => others ?? [...(deps.otherWorktrees ?? otherWorktrees)(repo), ...(target?.deny ?? [])];

/**
 * Runs the setup of `target` in the run tree `tree` (runSetup(), home `<runDir>/setup-home`, log `<runDir>/setup.log`).
 * Gives `{ setup, status, signal }`: `setup` for `metrics.json`; `status` null when the setup passed, `stopped: signal` when a
 * signal stopped it, else `failed: target setup <cmd> exit <code>`.
 */
async function treeSetup({ tree, runDir, target, env, run, setupFn = runSetup }) {
  const res = await setupFn({ tree, target, env: setupEnv({ env, target, home: makeSetupHome(runDir) }), log: path.join(runDir, 'setup.log'), run });
  const setup = { sec: res.sec, ok: res.ok, cmd: res.cmd, endedAt: res.endedAt };
  if (res.signal) return { setup, status: 'stopped: signal', signal: res.signal };
  if (!res.ok) return { setup, status: `failed: target setup ${res.cmd} exit ${res.code ?? '?'}`, signal: null };
  return { setup, status: null, signal: null };
}

/** Gives the anchored `.git/info/exclude` line of the repo path `p`: `/` first, and `\` before each `*`, `?`, `[`, `!`, `#` and `\`. */
export const excludeLine = (p) => `/${p.replace(/[\\*?[!#]/g, (c) => `\\${c}`)}`;

/**
 * Appends each file of `tree` that git does not track and does not ignore (`ls-files -z --others --exclude-standard`, split
 * on the NUL byte) to `<tree>/.git/info/exclude` as an anchored line (excludeLine()), so the files that a setup made never
 * count in a diff of the tree. Gives the count of the lines.
 */
export function excludeUntracked(tree, run = defaultRun) {
  const files = git(run, ['-C', tree, 'ls-files', '-z', '--others', '--exclude-standard']).split('\0').filter(Boolean);
  if (!files.length) return 0;
  const file = path.join(tree, '.git', 'info', 'exclude');
  mkdirSync(path.dirname(file), { recursive: true });
  const old = readText(file);
  writeFileSync(file, `${old}${old && !old.endsWith('\n') ? '\n' : ''}${files.map(excludeLine).join('\n')}\n`);
  return files.length;
}

/** Gives a token count as text: `2.1M`, `350k` or `900`; `?` for null. */
export const tokText = (n) => (typeof n !== 'number' || !Number.isFinite(n) ? '?'
  : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

/** Gives the strip commit of a run tree: the first commit of `origin/main..<result>`. */
const stripOf = (tree, result, run) => git(run, ['-C', tree, 'rev-list', '--reverse', `origin/main..${result}`]).split('\n').filter(Boolean)[0] ?? null;

/** Gives the numbers of the runs `runs/<side>-<n>` of `dir`, highest first. */
const runNumbers = (dir, side) => {
  let names = [];
  try { names = readdirSync(path.join(dir, 'runs')); } catch { return []; }
  const re = new RegExp(`^${side}-(\\d+)$`);
  return names.map((n) => n.match(re)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => b - a);
};

/**
 * Gives the snapshot of an engine in the sandbox `dir`: `claude` → the B run that defaultJudgeRun() picks (`b-<k>`, done,
 * with a plan); `codex` → the highest `x-<n>` with the status `done` and a result commit. Gives `{ name, dir, tree,
 * resultCommit, stripCommit }`, or null when there is none.
 */
export function snapshotOf(dir, engine, run = defaultRun) {
  let name = null;
  if (engine === 'claude') {
    const k = defaultJudgeRun(dir);
    if (k) name = `b-${k}`;
  } else if (engine === 'codex') {
    for (const n of runNumbers(dir, 'x')) {
      const m = readJson(path.join(dir, 'runs', `x-${n}`, 'metrics.json'));
      if (m?.status === 'done' && m.resultCommit) { name = `x-${n}`; break; }
    }
  } else throw new Error(`snapshotOf: unknown engine ${engine}`);
  if (!name) return null;
  const runDir = path.join(dir, 'runs', name);
  const m = readJson(path.join(runDir, 'metrics.json'));
  if (!m?.resultCommit) return null;
  const tree = path.join(runDir, 'tree');
  return { name, dir: runDir, tree, resultCommit: m.resultCommit, stripCommit: stripOf(tree, m.resultCommit, run) };
}

/** Gives true when the stage `metrics.json` has the status `done` and was made from the snapshot `snap` (name and commit). */
export function stageReusable(metricsFile, snap) {
  const m = readJson(metricsFile);
  return Boolean(m && m.status === 'done' && snap && m.snapshot === snap.name && m.snapshotCommit === snap.resultCommit);
}

/**
 * Renames the stage folder `p` to `<p>.try-<k>` (the lowest free `k`), so its `metrics.json` stays as a lost try. Only a
 * folder whose real path is below the sandbox `dir`; another path throws. Gives the new path, or null when `p` is missing.
 */
export function moveToTry(dir, p) {
  if (!existsSync(p)) return null;
  const root = realpathSync(dir), r = realpathSync(p);
  if (!r.startsWith(root + path.sep)) throw refuse(`not below the sandbox: ${r}`);
  let k = 1;
  while (existsSync(`${r}.try-${k}`)) k++;
  renameSync(r, `${r}.try-${k}`);
  return `${r}.try-${k}`;
}

/**
 * Gives the Codex usage of a session: the rollout delta, else the `turn.completed` fallback (with a note), else null.
 * The `turn.completed` usage of a resumed thread (`exec resume`) is the total of the whole thread, so it holds the tokens of
 * the snapshot session too: with `resumed` true, the fallback subtracts `baseTotal` (the Codex total of the snapshot) and
 * notes it. A resumed session with no `baseTotal`, or with a `turn.completed` total below it, is not measured.
 * Example: a fix with `turn.completed` 4967659 and `baseTotal` 2015359 → `total` 2952300.
 */
export function codexMeasure({ codexHome, startMs, jsonlText, notes, resumed = false, baseTotal = null }) {
  const ru = codexRolloutUsage({ codexHome, startMs });
  const cu = codexUsage(jsonlText);
  let total = ru.total;
  if (total === null && cu.total !== null) {
    if (!resumed) { total = cu.total; notes.push('codex tokens from turn.completed (no rollout token_count)'); }
    else if (typeof baseTotal === 'number' && Number.isFinite(baseTotal) && cu.total >= baseTotal) {
      total = cu.total - baseTotal;
      notes.push(`codex tokens from turn.completed ${cu.total} minus the snapshot total ${baseTotal} (no rollout token_count)`);
    } else notes.push(`codex turn.completed ${cu.total} holds the snapshot session, and the snapshot total ${baseTotal ?? 'is unknown'}`);
  }
  if (total === null) notes.push('codex tokens not measured');
  return { usage: { total, unmeasured: total === null ? 1 : 0, threadId: cu.threadId }, activeMin: round1(ru.activeMin), rollout: ru.total !== null, turn: cu.total !== null };
}

/** The last agent message of a Codex event stream (the fixer's notes). */
const codexLastMessage = (text) => {
  let last = '';
  for (const raw of String(text ?? '').split('\n')) {
    if (!raw.trim().startsWith('{')) continue;
    try {
      const o = JSON.parse(raw);
      if (o.type === 'item.completed' && o.item?.type === 'agent_message' && typeof o.item.text === 'string') last = o.item.text;
    } catch { /* a half-written line */ }
  }
  return last;
};

/** The `result` text of the last result line of a Claude stream-json log (the fixer's notes). */
const claudeLastMessage = (text) => {
  let last = '';
  for (const raw of String(text ?? '').split('\n')) {
    if (!raw.trim().startsWith('{')) continue;
    try { const o = JSON.parse(raw); if (o.type === 'result' && typeof o.result === 'string') last = o.result; } catch { /* a half-written line */ }
  }
  return last;
};

const resultLines = (logText) => String(logText ?? '').split('\n').filter((l) => l.trim().startsWith('{'))
  .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((o) => o?.type === 'result');

/**
 * Builds the `metrics.json` of a stage (the `v: 1` shape of buildMetrics()) and adds the stage keys. A Claude stage takes
 * its usage, `activeMin` and leak scan from its log; a Codex stage gets `codex`, `activeMin` and the leak scan of its
 * `command_execution` items. `extra` is merged last.
 */
function stageMetrics({ ticket, side, n = null, stage, engine, startedAt, endedAt, status, logText = '', jsonlText = '', projectsDir = null,
  needles, codexInfo = null, model = null, diff = null, resultCommit = null, notes = [], plan = null, setup = null, extra = {} }) {
  const m = buildMetrics({
    ticket: ticket.number, pr: ticket.pr, side, n, base: ticket.base, startedAt, endedAt, status,
    logText: engine === 'claude' ? logText : '', projectsDir, needles: engine === 'claude' ? needles : null, diff, resultCommit, notes, plan,
    target: ticket.target ?? null, setup,
  });
  if (engine === 'codex') {
    m.codex = codexInfo?.usage ?? { total: null, unmeasured: 1, threadId: null };
    m.activeMin = codexInfo?.activeMin ?? null;
    m.leak = leakScan(codexToolUses(jsonlText), needles);
    m.models = model ? [model] : [];
  }
  return Object.assign(m, { stage, engine }, extra);
}

/**
 * Runs the Codex implementation `runs/x-<n>` of the sandbox `dir`: the quota check, a new run tree with the agent config
 * stripped, a fresh Codex home (only the `auth.json` link), the env allowlist of B plus `CODEX_HOME`, and the plan prompt of B
 * (`planPromptOf()` with `runs/<b-k>/plan.md`, kept in `runs/x-<n>/plan.md`). The session runs `codex exec -s
 * workspace-write` (codexArgs() `impl`) with the cap of 180 min; then the result commit (with the git files of before),
 * the diff, the login link check (`failed: codex login changed in x-<n>`) and `metrics.json` (`stage: 'impl'`, `engine:
 * 'codex'`, the Codex tokens of the rollouts, the leak scan; notes `empty diff` and `codex loaded AGENTS.md`). The caller
 * holds the sandbox lock. With a `target` that has a setup, the setup runs in the run tree after `plan.md` and before the
 * strip commit (which then adds all files), the clock starts after it, and `metrics.json` gets `setup`; a failed setup gives
 * `failed: target setup <cmd> exit <code>` and a signal `stopped: signal`, both with no session. The session env is the
 * target env (envOf() with `target`). `others` (default: the other worktrees plus `target.deny`) goes to the leak needles.
 * Gives `{ status, exitCode, signal, name, runDir }`.
 */
export async function runCodexImpl({ dir, repo, env = process.env, quota = quotaCheck, codex = 'codex', model = null, effort = null,
  realHome = os.homedir(), run = defaultRun, quotaEveryMs = 300000, target = null, others: given = null, deps = {} }) {
  const first = await quota({ port: env.DASH_PORT });
  if (!first.go) return { status: 'stopped: quota', exitCode: 3, signal: null, name: null, runDir: null, reason: first.reason };
  const ticket = readJson(path.join(dir, 'ticket.json'));
  if (!ticket) throw refuse(`no sandbox in ${dir}: run prepare first`);
  const snapB = snapshotOf(dir, 'claude', run);
  if (!snapB) throw refuse('no B run with the status done and a plan');
  const planText = readFileSync(path.join(snapB.dir, 'plan.md'), 'utf8');
  const bm = readJson(path.join(snapB.dir, 'metrics.json'));
  const others = othersOf({ others: given, repo, target, deps });
  const n = nextRun(dir, 'x');
  const name = `x-${n}`;
  const notes = [];
  let status = null, runDir = null, tree = null, stripId = null, gitFiles = null, codexHome = null, childEnv = null, signal = null, setup = null;
  let startedAt = Date.now();
  try {
    const made = addRun({ dir, ticket: ticket.number, side: 'x', n, run });
    runDir = made.runDir; tree = made.tree;
    writeFileSync(path.join(runDir, 'plan.md'), planText);
    if (target?.setup.length) {
      // the runB() order: the setup before the strip commit and before the clock (B's tree had its packages too)
      const s = await treeSetup({ tree, runDir, target, env, run, setupFn: deps.runSetup });
      ({ setup, status, signal } = s);
      startedAt = Date.now();
    }
    if (!status) {
      // after a setup: the files that it made and that no .gitignore covers go into the strip commit, not into the diff
      stripId = stripAgentConfig(tree, run, { addAll: Boolean(setup) });
      gitFiles = gitCmdFiles(tree);
      const home = path.join(runDir, 'home');
      mkdirSync(home, { recursive: true });
      codexHome = makeCodexHome(runDir, realHome);
      childEnv = { ...envOf({ env, home, mark: `${ticket.number}-${name}`, target }), CODEX_HOME: codexHome };
    }
  } catch (e) { status = `failed: setup ${e.message}`; }
  if (!runDir) return { status, exitCode: 1, signal, name, runDir };
  if (!status) {
    startedAt = Date.now();
    const r = await runSession({
      cmd: codex, args: codexArgs({ mode: 'impl', model, effort, tree: real(tree), poolDir: poolDirOf(env) }), cwd: tree, env: childEnv,
      stdin: planPromptOf({ text: planText }), stdout: path.join(runDir, 'codex.jsonl'), quota, quotaEveryMs, maxMinutes: CAPS.impl, port: env.DASH_PORT,
    });
    notes.push(...r.notes);
    signal = r.signal;
    status = r.status;
    if (r.stderr?.trim()) writeFileSync(path.join(runDir, 'stderr.txt'), r.stderr);
    if (!authLinkOk(codexHome, realHome)) status = `failed: codex login changed in ${name}`;
  }
  const endedAt = Date.now();
  let resultCommit = null, diff = null;
  if (tree && existsSync(tree) && stripId) {
    try { resultCommit = commitResult(tree, run, { gitFiles }); } catch (e) { notes.push(`result commit: ${e.message}`); }
    if (resultCommit) { try { diff = diffStat(tree, stripId, resultCommit, run); } catch (e) { notes.push(`diff: ${e.message}`); } }
  }
  if (status === 'done' && !resultCommit) status = 'failed: result commit';
  if (status === 'done' && diff && diff.files === 0) notes.push('empty diff');
  const jsonlText = readText(path.join(runDir, 'codex.jsonl'));
  const codexInfo = codexHome ? codexMeasure({ codexHome, startMs: startedAt, jsonlText, notes }) : null;
  if (codexHome && codexLoadedAgents(codexHome)) notes.push('codex loaded AGENTS.md');
  const needles = leakNeedles({ repo, pr: ticket.pr, sandbox: dir, own: name, others, tree });
  const m = stageMetrics({
    ticket, side: 'x', n, stage: 'impl', engine: 'codex', startedAt, endedAt, status, jsonlText, needles, codexInfo, model, diff,
    resultCommit, notes, plan: bm?.plan ?? null, setup, extra: { effort },
  });
  (deps.writeMetrics ?? writeMetrics)(path.join(runDir, 'metrics.json'), m);
  return { status, exitCode: exitCodeOf(status, signal), signal, name, runDir, metrics: m };
}

/**
 * Runs the changed runnable test files of run `runName` (the paths of `git diff --name-only <from> <to>` in its tree that
 * match RUNNABLE_TEST and still exist) through the test line, on a copy of the run at `to` (`runs/<runName>/retest-copy`,
 * made new each time, with the agent config back), never in the run tree. The outputs go to `runs/<runName>/retest/`.
 * Gives the hiddenResult() of the items (`files: 0` with no such file).
 * With a `target`: the files are the changed files that match `target.testPattern`; the copy gets the sandbox base
 * `.claude/bootstrap.json` and the target setup (prepareTargetCopy(), home `runs/<runName>/setup-home`, log
 * `runs/<runName>/retest-setup.log`), and each file runs by its judge rule (`rules: target.judge`; a file with no rule is a
 * support file). A failed setup throws `retest setup failed: <cmd>`; a setup that a signal stopped throws an error with
 * `signal`. After a setup that passed, the mark `runs/<runName>/retest-copy.ok` holds `to`, so the script checks use the
 * copy again (checkCopy() of checks.mjs). `prepare` replaces prepareTargetCopy() (tests).
 */
export async function retestRun({ dir, runName, from, to, repo, env = process.env, run = defaultRun, hidden = runHidden, target = null, prepare = prepareTargetCopy }) {
  const runDir = path.join(dir, 'runs', runName);
  const tree = path.join(runDir, 'tree');
  const pattern = target ? new RegExp(target.testPattern) : RUNNABLE_TEST;
  const files = git(run, ['-C', tree, 'diff', ...NO_DIFF_CMDS, '--name-only', '--diff-filter=ACMR', from, to]).split('\n').filter(Boolean).filter((p) => pattern.test(p));
  const copy = path.join(runDir, 'retest-copy');
  const outDir = path.join(runDir, 'retest');
  rmSync(`${copy}.ok`, { force: true });
  removeBelow(dir, copy);
  removeBelow(dir, outDir);
  if (!files.length) return hiddenResult([]);
  makeResultCopy({ dir, runName, resultCommit: to, into: copy, run });
  if (!target) return hiddenResult(hidden({ repo, copy, files, outDir, env, run }));
  const res = await prepare({ copy, target, env, home: makeSetupHome(runDir), log: path.join(runDir, 'retest-setup.log'), run });
  if (res?.signal) throw Object.assign(new Error(`retest setup stopped: ${res.signal}`), { signal: res.signal });
  if (res && !res.ok) throw new Error(`retest setup failed: ${res.cmd}`);
  // the mark: the script checks (checkCopy()) use this copy again, with its setup
  writeFileSync(`${copy}.ok`, `${to}\n`);
  return hiddenResult(hidden({ repo, copy, files, outDir, env, run, rules: target.judge, target }));
}

/**
 * The retest of a snapshot (strip commit to result commit), kept in `runs/<snap>/retest.json` and made once per result commit.
 * A result with an unjudged file (a timeout, a runner that did not start) is not kept, so the next call runs it again.
 * `target` and `prepare` go to retestRun().
 */
export async function snapshotRetest({ dir, snap, repo, env = process.env, run = defaultRun, hidden = runHidden, target = null, prepare = prepareTargetCopy }) {
  const file = path.join(snap.dir, 'retest.json');
  const kept = readJson(file);
  if (kept && kept.resultCommit === snap.resultCommit && kept.retest && !(kept.retest.unjudged > 0)) return kept.retest;
  const retest = await retestRun({ dir, runName: snap.name, from: snap.stripCommit, to: snap.resultCommit, repo, env, run, hidden, target, prepare });
  if (retest.unjudged > 0) rmSync(file, { force: true });
  else writeFileSync(file, JSON.stringify({ resultCommit: snap.resultCommit, retest }, null, 2) + '\n');
  return retest;
}

/** Makes a read-only code copy of run `runName` at `commit` in `into`, with the agent config still stripped and no `.git`. */
function codeCopy({ dir, runName, commit, into, run }) {
  makeResultCopy({ dir, runName, resultCommit: commit, into, run, restoreConfig: false });
  rmSync(path.join(into, '.git'), { recursive: true, force: true });
}

/**
 * Runs one read-only stage session (a review or a recheck) in the stage folder `stageDir` with `engine`. Claude: an
 * isolated `claude -p` (fresh home, B's env allowlist and deny list) with claudeStageArgs() `readonly` and the schema; the
 * answer is structuredAnswer() of `log.jsonl`. Codex: runCodex() with a fresh Codex home, the review args of codexArgs()
 * and `codex.jsonl`, then the login link check. Gives `{ status, signal, answer, logText, jsonlText, codexInfo, projectsDir, notes }`.
 */
async function readonlySession({ stageDir, stageRel, engine, prompt, schemaName, cap, dir, repo, ticket, env, quota, quotaEveryMs, claude, codex,
  model, codexModel, effort, realHome, others, target = null, runCodexFn }) {
  const notes = [];
  const startedAt = Date.now();
  const mark = `${ticket.number}-${stageRel.replace(/\//g, '-')}`;
  if (engine === 'claude') {
    const home = makeHome(stageDir, realHome);
    const args = claudeStageArgs({
      base: claudeArgs({ model, repo: real(repo), sandbox: real(dir), others: others.map(real) }), mode: 'readonly',
      schemaText: readFileSync(SCHEMAS[schemaName], 'utf8'),
    });
    const r = await runSession({ cmd: claude, args, cwd: stageDir, env: envOf({ env, home, mark, target }), stdin: prompt, stdout: path.join(stageDir, 'log.jsonl'),
      quota, quotaEveryMs, maxMinutes: cap, port: env.DASH_PORT });
    notes.push(...r.notes);
    if (r.stderr?.trim()) writeFileSync(path.join(stageDir, 'stderr.txt'), r.stderr);
    const logText = readText(path.join(stageDir, 'log.jsonl'));
    let status = r.status;
    if (status === 'done' && !resultLines(logText).length) status = 'failed: no result';
    return { status, signal: r.signal, answer: structuredAnswer(logText), logText, jsonlText: '', codexInfo: null, projectsDir: path.join(home, '.claude', 'projects'), notes, startedAt };
  }
  const home = path.join(stageDir, 'home');
  mkdirSync(home, { recursive: true });
  const codexHome = makeCodexHome(stageDir, realHome);
  const out = path.join(stageDir, 'answer.json');
  const r = await runCodexFn({
    cwd: stageDir, prompt, schema: SCHEMAS[schemaName], out, env, quota, quotaEveryMs, maxMinutes: cap, codex,
    args: codexArgs({ mode: 'review', model: codexModel, effort }), codexEnv: { ...envOf({ env, home, mark, target }), CODEX_HOME: codexHome },
    jsonLog: path.join(stageDir, 'codex.jsonl'),
  });
  notes.push(...(r.notes ?? []));
  let status = r.status;
  if (!authLinkOk(codexHome, realHome)) status = `failed: codex login changed in ${stageRel}`;
  const jsonlText = readText(path.join(stageDir, 'codex.jsonl'));
  const codexInfo = codexMeasure({ codexHome, startMs: startedAt, jsonlText, notes });
  return { status, signal: r.signal ?? null, answer: readJson(out), logText: '', jsonlText, codexInfo, projectsDir: null, notes, startedAt };
}

/**
 * Runs the review `reviews/<snap>-<engine>/` of the snapshot `snap`, or reuses it when stageReusable() accepts it (a
 * folder that is not reusable is renamed to `.try-<k>` first). The stage folder is the session's working folder and holds
 * `plan.md`, `change.patch` (strip commit to result, BLIND_EXCLUDES left out) and `code/` (the result with the agent
 * config still stripped). The answer must pass checkShape() `findings`, else `failed: bad answer`. The leak scan uses
 * stageNeedles() (the stage folder as `tree` and `ownDir`; a Codex stage also starts in `code/`). Writes `metrics.json` (`stage: 'review'`, `engine`, `snapshot`, `snapshotCommit`,
 * `findings`, `leak`, the usage). Gives `{ status, exitCode, signal, name, reused, metrics }`.
 */
export async function runReview({ dir, snap, engine, repo, env = process.env, quota = quotaCheck, claude = 'claude', codex = 'codex', model = null,
  codexModel = null, effort = null, realHome = os.homedir(), run = defaultRun, quotaEveryMs = 300000, target = null, others: given = null, deps = {} }) {
  const name = `reviews/${snap.name}-${engine}`;
  const stageDir = path.join(dir, name);
  const mf = path.join(stageDir, 'metrics.json');
  if (stageReusable(mf, snap)) {
    const metrics = readJson(mf);
    return { status: 'done', exitCode: 0, signal: null, name, reused: true, metrics };
  }
  const ticket = readJson(path.join(dir, 'ticket.json'));
  const others = othersOf({ others: given, repo, target, deps });
  moveToTry(dir, stageDir);
  mkdirSync(stageDir, { recursive: true });
  const notes = [];
  let status = null, s = null;
  const startedAt = Date.now();
  try {
    const planFile = existsSync(path.join(snap.dir, 'plan.md')) ? path.join(snap.dir, 'plan.md') : path.join(snapshotOf(dir, 'claude', run).dir, 'plan.md');
    writeFileSync(path.join(stageDir, 'plan.md'), readFileSync(planFile, 'utf8'));
    writeFileSync(path.join(stageDir, 'change.patch'), git(run, ['-C', snap.tree, 'diff', ...NO_DIFF_CMDS, snap.stripCommit, snap.resultCommit, ...blindSpec()]));
    codeCopy({ dir, runName: snap.name, commit: snap.resultCommit, into: path.join(stageDir, 'code'), run });
  } catch (e) { status = `failed: setup ${e.message}`; }
  if (!status) {
    s = await readonlySession({ stageDir, stageRel: name, engine, prompt: withRules(REVIEW_PROMPT, target?.rules), schemaName: 'findings', cap: CAPS.review, dir, repo, ticket, env, quota,
      quotaEveryMs, claude, codex, model, codexModel, effort, realHome, others, target, runCodexFn: deps.runCodex ?? runCodex });
    notes.push(...s.notes);
    status = s.status;
    if (status === 'done') {
      const errors = s.answer ? checkShape(s.answer, 'findings') : ['no answer'];
      if (errors.length) { status = 'failed: bad answer'; notes.push(`answer: ${errors.slice(0, 5).join('; ')}`); }
    }
  }
  const needles = stageNeedles({ repo, pr: ticket.pr, sandbox: dir, name, others });
  const m = stageMetrics({
    ticket, side: 'review', stage: 'review', engine, startedAt: s?.startedAt ?? startedAt, endedAt: Date.now(), status, logText: s?.logText ?? '',
    jsonlText: s?.jsonlText ?? '', projectsDir: s?.projectsDir ?? null, needles, codexInfo: s?.codexInfo ?? null, model: engine === 'codex' ? codexModel : null, notes,
    extra: { snapshot: snap.name, snapshotCommit: snap.resultCommit, findings: status === 'done' ? s.answer : null },
  });
  writeMetrics(mf, m);
  return { status, exitCode: exitCodeOf(status, s?.signal ?? null), signal: s?.signal ?? null, name, reused: false, metrics: m };
}

const SEVERITY = { high: 3, medium: 2, low: 1 };
const titleWords = (t) => [...new Set(String(t ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4))];

/** Gives true when two findings name the same file and their lines are at most 5 apart, or half the title words match. */
function sameFinding(a, b) {
  if (!a.file || a.file !== b.file) return false;
  if (Number.isInteger(a.line) && Number.isInteger(b.line) && Math.abs(a.line - b.line) <= 5) return true;
  const wa = titleWords(a.title), wb = titleWords(b.title);
  const [short, long] = wa.length <= wb.length ? [wa, new Set(wb)] : [wb, new Set(wa)];
  if (!short.length) return false;
  return short.filter((w) => long.has(w)).length >= short.length / 2;
}

/**
 * Merges the findings of the reviewers of one variant with a fixed rule (no model step). `lists`: `[{ by, findings }]`.
 * Two findings of different reviewers are the same when they name the same file and their lines are at most 5 apart, or
 * at least half of the words (4 letters or more) of the shorter title are in the other title. Each finding of a later
 * list merges into the first earlier item that matches, is of another reviewer and has no partner yet (not transitive);
 * a merged item keeps the higher severity, both texts (`texts`) and `by` of both. Gives `[{ id: 'F<n>', severity, kind,
 * file, line, title, detail, by, texts }]`.
 */
export function mergeFindings(lists) {
  const items = [];
  for (const { by, findings } of lists || []) {
    for (const f of findings || []) {
      const hit = items.find((it) => !it.partnered && !it.by.includes(by) && sameFinding(it, f));
      if (hit) {
        hit.partnered = true;
        hit.by.push(by);
        hit.texts.push({ by, title: f.title, detail: f.detail });
        if ((SEVERITY[f.severity] ?? 0) > (SEVERITY[hit.severity] ?? 0)) hit.severity = f.severity;
        if (!Number.isInteger(hit.line) && Number.isInteger(f.line)) hit.line = f.line;
        continue;
      }
      items.push({ severity: f.severity, kind: f.kind, file: f.file, line: Number.isInteger(f.line) ? f.line : null, title: f.title, detail: f.detail,
        by: [by], texts: [{ by, title: f.title, detail: f.detail }], partnered: false });
    }
  }
  return items.map(({ partnered, ...it }, i) => ({ id: `F${i + 1}`, ...it }));
}

/**
 * Gives the fix prompt: the fixed text with the variant tree, then the merged findings (id, severity, kind, file, line,
 * every reviewer text, the reviewer engines) and the result of the test run of the changed test files (the counts, the
 * failing test names with their first error line, and the files that did not run). With `checks` (the script checks of the
 * snapshot, a list), a part `Script checks of your change:` follows with the failed checks (failedCheckLines(), the
 * commands from `targetChecks`), or `all passed` when none failed. No hidden test and no judge output.
 */
export function fixPrompt({ tree, merged, retest, checks = null, targetChecks = [] }) {
  const lines = [FIX_HEAD(tree), '', 'Findings:'];
  if (!merged?.length) lines.push('none');
  for (const f of merged || []) {
    lines.push(`${f.id} [${f.severity}, ${f.kind}] ${f.file}${Number.isInteger(f.line) ? `:${f.line}` : ''} (found by ${f.by.join(' and ')})`);
    for (const t of f.texts ?? [{ title: f.title, detail: f.detail }]) lines.push(`  ${t.title}: ${t.detail}`);
  }
  lines.push('', 'Test run of your changed test files:');
  if (!retest || !retest.files) lines.push('no changed test file');
  else {
    lines.push(`${retest.files} files, ${retest.pass} passed, ${retest.fail} failed`);
    for (const f of retest.failures ?? []) lines.push(`- failed: ${f.file}: ${f.name}: ${f.line ?? ''}`.trimEnd());
    for (const u of retest.unjudgedFiles ?? []) lines.push(`- did not run: ${u.file}: ${u.line ?? ''}`.trimEnd());
  }
  if (Array.isArray(checks)) {
    const failed = failedCheckLines(checks, targetChecks);
    lines.push('', 'Script checks of your change:', ...(failed.length ? failed : ['all passed']));
  }
  return `${lines.join('\n')}\n`;
}

/** Replaces every form of the snapshot tree path in `text` with the variant tree path (longest form first). */
const repath = (text, froms, to) => [...new Set(froms)].filter(Boolean).sort((a, b) => b.length - a.length).reduce((t, f) => t.split(f).join(to), text);

/**
 * Copies the Claude transcript of the snapshot session into the variant home, so `--resume <id> --fork-session` works in
 * the variant tree: the session id comes from the `system` `init` line of `<snapDir>/log.jsonl`; the source is
 * `transcriptDir(<snapDir>/home/.claude/projects, realpath(snapTree))/<id>.jsonl`; each snapshot tree path (and its real
 * path) becomes the variant tree real path; the copy goes to `transcriptDir(<varHome>/.claude/projects,
 * realpath(varTree))/<id>.jsonl`. The source does not change. Throws `no snapshot transcript` when it is missing. Gives the id.
 */
export function forkClaudeSession({ snapDir, snapTree, varHome, varTree }) {
  let id = null;
  for (const raw of readText(path.join(snapDir, 'log.jsonl')).split('\n')) {
    if (!raw.trim().startsWith('{')) continue;
    try { const o = JSON.parse(raw); if (o.type === 'system' && o.subtype === 'init' && typeof o.session_id === 'string') { id = o.session_id; break; } } catch { /* skip */ }
  }
  if (!id) throw new Error('no snapshot session id');
  const projects = path.join(snapDir, 'home', '.claude', 'projects');
  const src = [real(snapTree), snapTree].map((t) => path.join(transcriptDir(projects, t), `${id}.jsonl`)).find((f) => existsSync(f));
  if (!src) throw new Error('no snapshot transcript');
  const to = real(varTree);
  const dest = path.join(transcriptDir(path.join(varHome, '.claude', 'projects'), to), `${id}.jsonl`);
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, repath(readFileSync(src, 'utf8'), [snapTree, real(snapTree)], to));
  return id;
}

/** Gives every `.jsonl` file below `dir` (recursive). */
const jsonlBelow = (dir) => {
  const out = [];
  let names = [];
  try { names = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const d of names) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) out.push(...jsonlBelow(p));
    else if (d.isFile() && d.name.endsWith('.jsonl')) out.push(p);
  }
  return out;
};

/**
 * Copies the Codex home of the snapshot (`<snapDir>/codex-home`, without `auth.json`) into `<varDir>/codex-home`, links
 * `auth.json` again (makeCodexHome()), and replaces the snapshot tree path (and its real path) with the variant tree real
 * path in every `.jsonl` below its `sessions/`. Gives the thread id of `thread.started` in `<snapDir>/codex.jsonl`; throws
 * `no snapshot thread id` when it is missing.
 */
export function forkCodexHome({ snapDir, snapTree, varDir, varTree, realHome = os.homedir() }) {
  const threadId = codexUsage(readText(path.join(snapDir, 'codex.jsonl'))).threadId;
  if (!threadId) throw new Error('no snapshot thread id');
  const src = path.join(snapDir, 'codex-home');
  const dest = path.join(varDir, 'codex-home');
  cpSync(src, dest, { recursive: true, verbatimSymlinks: true, filter: (p) => path.relative(src, p) !== 'auth.json' });
  rmSync(path.join(dest, 'auth.json'), { force: true });
  makeCodexHome(varDir, realHome);
  const to = real(varTree);
  for (const f of jsonlBelow(path.join(dest, 'sessions'))) writeFileSync(f, repath(readFileSync(f, 'utf8'), [snapTree, real(snapTree)], to));
  rehomeCodexState({ home: dest, from: [src, real(src)], to: real(dest) });
  return threadId;
}

/**
 * Points the thread rows of the Codex state databases of the copied Codex home `home` (`state_<n>.sqlite`, table `threads`,
 * column `rollout_path`) at the rollouts of `home`: each path that starts with a form of the source home (`from`) gets the
 * start `to`. Without it, `codex exec resume` reads and appends the rollout of the snapshot home, not the copy (the fix
 * then changes the snapshot's rollout, and the rollout of the copy gets no new token count). A database with no `threads`
 * table or no `rollout_path` column stays as it is. Throws when a row still names a source path after the update, or when
 * a database exists and Node has no `node:sqlite`. Gives the count of the changed rows.
 */
export function rehomeCodexState({ home, from, to }) {
  let names = [];
  try { names = readdirSync(home); } catch { return 0; }
  const dbs = names.filter((n) => /^state_\d+\.sqlite$/.test(n));
  if (!dbs.length) return 0;
  const sqlite = process.getBuiltinModule?.('node:sqlite');
  if (!sqlite?.DatabaseSync) throw new Error('no node:sqlite to update the Codex state');
  const froms = [...new Set(from)].filter(Boolean).sort((a, b) => b.length - a.length);
  let changed = 0;
  for (const name of dbs) {
    const db = new sqlite.DatabaseSync(path.join(home, name));
    try {
      const cols = db.prepare("SELECT name FROM pragma_table_info('threads')").all().map((r) => r.name);
      if (!cols.includes('rollout_path')) continue;
      for (const f of froms) {
        const prefix = `${f}${path.sep}`;
        const r = db.prepare('UPDATE threads SET rollout_path = ? || substr(rollout_path, ?) WHERE substr(rollout_path, 1, ?) = ?')
          .run(`${to}${path.sep}`, prefix.length + 1, prefix.length, prefix);
        changed += Number(r.changes);
      }
      const left = froms.reduce((n, f) => n + Number(db.prepare('SELECT count(*) AS n FROM threads WHERE substr(rollout_path, 1, ?) = ?')
        .get(f.length + 1, `${f}${path.sep}`).n), 0);
      if (left) throw new Error(`${name}: ${left} threads still name the snapshot Codex home`);
    } finally { db.close(); }
  }
  return changed;
}

/**
 * Makes the fix tree of `variant` (for example `C1`): `runs/c1-<n>` with addRun() (a clone of `origin.git`, so it has
 * `origin/main`), then `git fetch -q <snap tree> ab/<ticket>/<snap>` and `git checkout -q -B ab/<ticket>/c1-<n> FETCH_HEAD`.
 * Throws when `HEAD` is not the snapshot result commit. Gives `{ runDir, tree, n, name }`.
 */
export function makeFixTree({ dir, ticket, variant, snap, run = defaultRun }) {
  const side = variant.toLowerCase();
  const n = nextRun(dir, side);
  const { runDir, tree } = addRun({ dir, ticket, side, n, run });
  git(run, ['-C', tree, 'fetch', '-q', snap.tree, `ab/${ticket}/${snap.name}`]);
  git(run, ['-C', tree, 'checkout', '-q', '-B', `ab/${ticket}/${side}-${n}`, 'FETCH_HEAD']);
  const head = git(run, ['-C', tree, 'rev-parse', 'HEAD']).trim();
  if (head !== snap.resultCommit) throw new Error(`fix tree HEAD ${head.slice(0, 8)} is not the snapshot result ${String(snap.resultCommit).slice(0, 8)}`);
  return { runDir, tree, n, name: `${side}-${n}` };
}

/** Gives the state of a snapshot tree that a fix must not change: `git status --porcelain` and `HEAD`. */
export function snapshotState(snap, run = defaultRun) {
  return {
    porcelain: git(run, ['-C', snap.tree, 'status', '--porcelain', '--untracked-files=all']),
    head: git(run, ['-C', snap.tree, 'rev-parse', 'HEAD']).trim(),
  };
}

/** Gives true when the snapshot tree still has the recorded state and `HEAD` is still its result commit. */
const snapshotClean = (snap, before, run) => {
  try {
    const now = snapshotState(snap, run);
    return now.porcelain === before.porcelain && now.head === before.head && now.head === snap.resultCommit;
  } catch { return false; }
};

/** Gives the deny rules of a Claude fix of `own` (for example `c1-1`): Edit and Write of the other runs and the stage folders. */
function fixDeny(dir, own) {
  const root = real(dir);
  const ownSide = own.split('-')[0];
  const folders = ['a-*', 'b-*', 'x-*', ...FIX_VARIANTS.map((v) => v.toLowerCase()).filter((s) => s !== ownSide).map((s) => `${s}-*`)]
    .map((p) => path.join(root, 'runs', p));
  for (const k of runNumbers(dir, ownSide)) if (`${ownSide}-${k}` !== own) folders.push(path.join(root, 'runs', `${ownSide}-${k}`));
  folders.push(path.join(root, 'reviews'), path.join(root, 'rechecks'));
  return folders.flatMap((f) => [`Edit(/${f}/**)`, `Write(/${f}/**)`]);
}

/** Gives the newest fix run of `variant` that is reusable for the snapshot and the review folders, or null. */
function reusableFix(dir, variant, snap, reviewNames) {
  const side = variant.toLowerCase();
  const n = runNumbers(dir, side)[0];
  if (!n) return null;
  const mf = path.join(dir, 'runs', `${side}-${n}`, 'metrics.json');
  if (!stageReusable(mf, snap)) return null;
  const m = readJson(mf);
  if (!m.resultCommit) return null;
  const same = JSON.stringify([...(m.reviews ?? [])].sort()) === JSON.stringify([...reviewNames].sort());
  return same ? { name: `${side}-${n}`, metrics: m } : null;
}

/**
 * Runs the retest of the done fix run `fix` (`{ name, metrics }`) after the fix sessions end: the changed test files from
 * the snapshot strip commit to the fix result commit. Writes `retest` into the run's `metrics.json`; an error becomes a note,
 * except an error with `signal` (a setup that a signal stopped): it is thrown again after the metrics are written.
 */
async function fixRetest({ dir, fix, snap, repo, env, run, target = null, deps }) {
  const m = fix.metrics;
  let stop = null;
  try {
    m.retest = await retestRun({ dir, runName: fix.name, from: snap.stripCommit, to: m.resultCommit, repo, env, run, hidden: deps.runHidden ?? runHidden,
      target, prepare: deps.prepareTargetCopy ?? prepareTargetCopy });
  } catch (e) {
    if (e.signal) stop = e;
    else m.notes = [...(m.notes ?? []), `retest: ${e.message}`];
  }
  writeMetrics(path.join(dir, 'runs', fix.name, 'metrics.json'), m);
  if (stop) throw stop;
}

/**
 * Runs the one fix pass of `variant` (C1 to C4) on the snapshot `snap`, or reuses the newest fix run when stageReusable()
 * accepts it and its review folders are the same. A new fix: the merged findings of `reviews` (`[{ name, engine, metrics }]`),
 * the snapshot retest (`snapRetest`), makeFixTree(), the git files of the fix tree, then a fork of the implementer:
 * Claude `--resume <id> --fork-session` (forkClaudeSession(), the deny rules of the other runs); Codex `exec resume
 * <thread>` (forkCodexHome(), `workspace-write`, then the login link check). A session that is not done, a Claude log with
 * no result line, or a Codex session with no new token count and no `turn.completed` gives `failed: resume` (never a fresh
 * session). The prompt holds the failed script checks of the snapshot (`snapChecks`) when the target has checks. Then the snapshot check (`before`: snapshotState(); a change gives `failed: changed the snapshot tree`), the
 * result commit, the retest of the changed test files (strip commit to fix commit) and `metrics.json`. With `retestNow:
 * false` the retest is left out (`retest` stays null): the caller runs fixRetest() after all parallel fix sessions end,
 * because the test run blocks the event loop of the other sessions. Gives `{ status, exitCode, signal, name, reused, metrics }`.
 */
export async function runFix({ dir, variant, snap, reviews, snapRetest = null, snapChecks = null, before = null, retestNow = true, repo, env = process.env, quota = quotaCheck,
  claude = 'claude', codex = 'codex', model = null, codexModel = null, effort = null, realHome = os.homedir(), run = defaultRun, quotaEveryMs = 300000,
  target = null, others: given = null, deps = {} }) {
  const reviewNames = reviews.map((r) => r.name);
  const kept = reusableFix(dir, variant, snap, reviewNames);
  if (kept) return { status: 'done', exitCode: 0, signal: null, name: kept.name, reused: true, metrics: kept.metrics };
  const engine = VARIANTS[variant].impl;
  const ticket = readJson(path.join(dir, 'ticket.json'));
  const others = othersOf({ others: given, repo, target, deps });
  const merged = mergeFindings(reviews.map((r) => ({ by: r.engine, findings: r.metrics?.findings?.findings ?? [] })));
  const state = before ?? snapshotState(snap, run);
  const notes = [];
  let status = null, made = null, gitFiles = null, signal = null, logText = '', jsonlText = '', codexInfo = null, home = null, codexHome = null, setup = null;
  let startedAt = Date.now();
  try {
    made = makeFixTree({ dir, ticket: ticket.number, variant, snap, run });
    if (target?.setup.length) {
      // the packages of the snapshot tree: the fork starts where its implementer stopped
      ({ setup, status, signal } = await treeSetup({ tree: made.tree, runDir: made.runDir, target, env, run, setupFn: deps.runSetup }));
      startedAt = Date.now();
      // the files that the setup made stay out of the fix diff; a file of the session with the same name in another folder still counts
      if (!status) notes.push(`setup files excluded: ${excludeUntracked(made.tree, run)}`);
    }
    if (!status) gitFiles = gitCmdFiles(made.tree);
  } catch (e) { status = `failed: setup ${e.message}`; }
  if (!made) return { status, exitCode: 1, signal, name: null, reused: false, metrics: null };
  const { runDir, tree, name } = made;
  const prompt = fixPrompt({ tree: real(tree), merged, retest: snapRetest, checks: snapChecks, targetChecks: target?.checks ?? [] });
  writeFileSync(path.join(runDir, 'prompt.txt'), prompt);
  const mark = `${ticket.number}-${name}`;
  if (!status) {
    try {
      if (engine === 'claude') {
        home = makeHome(runDir, realHome);
        const id = forkClaudeSession({ snapDir: snap.dir, snapTree: snap.tree, varHome: home, varTree: tree });
        const args = claudeStageArgs({ base: claudeArgs({ model, repo: real(repo), sandbox: real(dir), others: others.map(real) }), mode: 'fix', resume: id, denyMore: fixDeny(dir, name) });
        startedAt = Date.now();
        const r = await runSession({ cmd: claude, args, cwd: tree, env: envOf({ env, home, mark, target }), stdin: prompt, stdout: path.join(runDir, 'log.jsonl'),
          quota, quotaEveryMs, maxMinutes: CAPS.fix, port: env.DASH_PORT });
        notes.push(...r.notes);
        signal = r.signal;
        if (r.stderr?.trim()) writeFileSync(path.join(runDir, 'stderr.txt'), r.stderr);
        logText = readText(path.join(runDir, 'log.jsonl'));
        const results = resultLines(logText);
        if (isStop(r.status)) status = r.status;
        else if (r.status !== 'done' || !results.length || results.some((x) => x.is_error === true)) { status = 'failed: resume'; notes.push(`resume: ${r.status}${results.length ? '' : ', no result line'}`); }
        else status = 'done';
        writeFileSync(path.join(runDir, 'answer.md'), claudeLastMessage(logText));
      } else {
        home = path.join(runDir, 'home');
        mkdirSync(home, { recursive: true });
        const thread = forkCodexHome({ snapDir: snap.dir, snapTree: snap.tree, varDir: runDir, varTree: tree, realHome });
        codexHome = path.join(runDir, 'codex-home');
        startedAt = Date.now();
        const r = await runSession({
          cmd: codex, args: codexArgs({ mode: 'fix', model: codexModel, effort, resume: thread, poolDir: poolDirOf(env) }), cwd: tree,
          env: { ...envOf({ env, home, mark, target }), CODEX_HOME: codexHome }, stdin: prompt, stdout: path.join(runDir, 'codex.jsonl'),
          quota, quotaEveryMs, maxMinutes: CAPS.fix, port: env.DASH_PORT,
        });
        notes.push(...r.notes);
        signal = r.signal;
        if (r.stderr?.trim()) writeFileSync(path.join(runDir, 'stderr.txt'), r.stderr);
        jsonlText = readText(path.join(runDir, 'codex.jsonl'));
        // turn.completed of a resumed thread counts the snapshot session too: its total is subtracted
        const snapTotal = readJson(path.join(snap.dir, 'metrics.json'))?.codex?.total ?? codexUsage(readText(path.join(snap.dir, 'codex.jsonl'))).total;
        codexInfo = codexMeasure({ codexHome, startMs: startedAt, jsonlText, notes, resumed: true, baseTotal: snapTotal });
        if (isStop(r.status)) status = r.status;
        else if (r.status !== 'done' || (!codexInfo.rollout && !codexInfo.turn)) { status = 'failed: resume'; notes.push(`resume: ${r.status}`); }
        else status = 'done';
        if (!authLinkOk(codexHome, realHome)) status = `failed: codex login changed in ${name}`;
        writeFileSync(path.join(runDir, 'answer.md'), codexLastMessage(jsonlText));
      }
    } catch (e) { status = `failed: resume (${e.message})`; }
  }
  const endedAt = Date.now();
  // a stop (signal, quota) stays a stop: its exit code ends the chain
  if (!isStop(status) && !loginChanged(status) && !snapshotClean(snap, state, run)) status = 'failed: changed the snapshot tree';
  let resultCommit = null, diff = null, fixDiff = null, retest = null, stop = null;
  // a setup that failed or stopped started no session: there is no result to commit
  const setupBad = Boolean(setup && !setup.ok);
  if (!setupBad) { try { resultCommit = commitResult(tree, run, { gitFiles }); } catch (e) { notes.push(`result commit: ${e.message}`); } }
  // a done fix with no result commit has nothing to recheck: it fails, so the next call makes a new fix run
  if (status === 'done' && !resultCommit) status = 'failed: result commit';
  if (resultCommit) {
    try { diff = diffStat(tree, snap.stripCommit, resultCommit, run); fixDiff = diffStat(tree, snap.resultCommit, resultCommit, run); } catch (e) { notes.push(`diff: ${e.message}`); }
    if (status === 'done' && retestNow) {
      try {
        retest = await retestRun({ dir, runName: name, from: snap.stripCommit, to: resultCommit, repo, env, run, hidden: deps.runHidden ?? runHidden,
          target, prepare: deps.prepareTargetCopy ?? prepareTargetCopy });
      } catch (e) {
        // a setup that a signal stopped ends the caller's chain; any other retest error is a note
        if (e.signal) stop = e;
        else notes.push(`retest: ${e.message}`);
      }
    }
  }
  const needles = leakNeedles({ repo, pr: ticket.pr, sandbox: dir, own: name, others, tree });
  const m = stageMetrics({
    ticket, side: variant.toLowerCase(), n: made.n, stage: 'fix', engine, startedAt, endedAt, status, logText, jsonlText,
    projectsDir: home ? path.join(home, '.claude', 'projects') : null, needles, codexInfo, model: engine === 'codex' ? codexModel : null, diff, resultCommit, notes,
    setup, extra: { variant, snapshot: snap.name, snapshotCommit: snap.resultCommit, reviews: reviewNames, merged, retest, fixDiff, recheck: null },
  });
  writeMetrics(path.join(runDir, 'metrics.json'), m);
  if (stop) throw stop;
  return { status, exitCode: exitCodeOf(status, signal), signal, name, reused: false, metrics: m };
}

/**
 * Runs the recheck `rechecks/<fixRun>-<engine>/` of the done fix run `fixRun` (for example `c1-1`), or reuses it when
 * stageReusable() accepts it for the same fix commit (else a folder is renamed to `.try-<k>` first). The stage folder holds
 * `findings.json` (the merged findings), `fixer-notes.md` (the fixer's last message), `fix.patch` (snapshot result to fix
 * commit) and `code/` (the fix result with the agent config still stripped). The answer must pass checkShape() `recheck`
 * and cover every merged id once (checkCoverage()), else `failed: bad answer (<ids>)`. Writes `metrics.json` (`stage:
 * 'recheck'`, `fixRun`, `fixCommit`, `findings`). Gives `{ status, exitCode, signal, name, reused, metrics }`.
 */
export async function runRecheck({ dir, fixRun, engine, snap, repo, env = process.env, quota = quotaCheck, claude = 'claude', codex = 'codex', model = null,
  codexModel = null, effort = null, realHome = os.homedir(), run = defaultRun, quotaEveryMs = 300000, target = null, others: given = null, deps = {} }) {
  const name = `rechecks/${fixRun}-${engine}`;
  const stageDir = path.join(dir, name);
  const mf = path.join(stageDir, 'metrics.json');
  const fm = readJson(path.join(dir, 'runs', fixRun, 'metrics.json'));
  if (!fm || fm.status !== 'done' || !fm.resultCommit) throw new Error(`${fixRun} is not done`);
  if (stageReusable(mf, snap) && readJson(mf)?.fixCommit === fm.resultCommit) return { status: 'done', exitCode: 0, signal: null, name, reused: true, metrics: readJson(mf) };
  const ticket = readJson(path.join(dir, 'ticket.json'));
  const others = othersOf({ others: given, repo, target, deps });
  moveToTry(dir, stageDir);
  mkdirSync(stageDir, { recursive: true });
  const merged = fm.merged ?? [];
  const notes = [];
  let status = null, s = null;
  const startedAt = Date.now();
  try {
    writeFileSync(path.join(stageDir, 'findings.json'), JSON.stringify(merged.map(({ texts, ...f }) => ({ ...f, texts })), null, 2) + '\n');
    writeFileSync(path.join(stageDir, 'fixer-notes.md'), readText(path.join(dir, 'runs', fixRun, 'answer.md')));
    writeFileSync(path.join(stageDir, 'fix.patch'), git(run, ['-C', path.join(dir, 'runs', fixRun, 'tree'), 'diff', ...NO_DIFF_CMDS, snap.resultCommit, fm.resultCommit, ...blindSpec()]));
    codeCopy({ dir, runName: fixRun, commit: fm.resultCommit, into: path.join(stageDir, 'code'), run });
  } catch (e) { status = `failed: setup ${e.message}`; }
  if (!status) {
    s = await readonlySession({ stageDir, stageRel: name, engine, prompt: withRules(RECHECK_PROMPT, target?.rules), schemaName: 'recheck', cap: CAPS.recheck, dir, repo, ticket, env, quota,
      quotaEveryMs, claude, codex, model, codexModel, effort, realHome, others, target, runCodexFn: deps.runCodex ?? runCodex });
    notes.push(...s.notes);
    status = s.status;
    if (status === 'done') {
      const errors = s.answer ? checkShape(s.answer, 'recheck') : ['no answer'];
      if (errors.length) { status = 'failed: bad answer'; notes.push(`answer: ${errors.slice(0, 5).join('; ')}`); }
      else {
        const c = checkCoverage(s.answer, 'recheck', merged.map((f) => f.id));
        if (!coverageOk(c)) status = `failed: bad answer (${coverageText(c)})`;
      }
    }
  }
  const needles = stageNeedles({ repo, pr: ticket.pr, sandbox: dir, name, others });
  const m = stageMetrics({
    ticket, side: 'recheck', stage: 'recheck', engine, startedAt: s?.startedAt ?? startedAt, endedAt: Date.now(), status, logText: s?.logText ?? '',
    jsonlText: s?.jsonlText ?? '', projectsDir: s?.projectsDir ?? null, needles, codexInfo: s?.codexInfo ?? null, model: engine === 'codex' ? codexModel : null, notes,
    extra: { snapshot: snap.name, snapshotCommit: snap.resultCommit, fixRun, fixCommit: fm.resultCommit, findings: status === 'done' ? s.answer : null },
  });
  writeMetrics(mf, m);
  return { status, exitCode: exitCodeOf(status, s?.signal ?? null), signal: s?.signal ?? null, name, reused: false, metrics: m };
}

/**
 * Gives the recheck result of a fix from its done rechecks (`[{ engine, metrics }]`): per merged id `{ statuses, valid,
 * fixed }`. `valid`: some recheck says `fixed` or `not-fixed`; `fixed`: every recheck says `fixed`.
 */
export function recheckResult(merged, rechecks) {
  const out = {};
  for (const f of merged || []) {
    const statuses = {};
    for (const r of rechecks) statuses[r.engine] = (r.metrics?.findings?.items ?? []).find((it) => it.id === f.id)?.status ?? null;
    const vals = Object.values(statuses);
    out[f.id] = { statuses, valid: vals.some((v) => v === 'fixed' || v === 'not-fixed'), fixed: vals.length > 0 && vals.every((v) => v === 'fixed') };
  }
  return out;
}

const usageText = (m) => {
  const parts = [];
  if (m?.claude?.total != null) parts.push(`claude ${tokText(m.claude.total)} tokens${typeof m.claude.cost === 'number' ? ` $${m.claude.cost.toFixed(2)}` : ''}`);
  if (m?.codex) parts.push(`codex ${tokText(m.codex.total)} tokens`);
  return parts.join(', ');
};
const retestText = (r) => (!r ? 'retest none' : !r.files ? 'retest no test file' : `retest ${r.pass} passed ${r.fail} failed${r.unjudged ? ` ${r.unjudged} unjudged` : ''}`);
/**
 * Runs the stage function `fn` and gives its result. A throw becomes the result `failed: setup <message>` with the name
 * `name`, so Promise.all() waits for the sessions of the other stages before the lock is freed.
 */
const settled = (fn, name) => Promise.resolve().then(fn).catch((e) => ({ status: `failed: setup ${e.message}`, exitCode: 1, signal: null, name, reused: false, metrics: null }));

const stageLine = (res, what) => {
  const m = res.metrics;
  const extra = [res.reused ? 'reused' : null, usageText(m) || null, m?.leak?.suspect ? 'leak suspected' : null].filter(Boolean);
  return `${res.name}: ${what} ${res.status}${extra.length ? `, ${extra.join(', ')}` : ''}`;
};

/**
 * Runs experiment 2 for the sandbox `dir`: the quota check, the sandbox lock (`variants`), then the stages in order: the
 * Codex implementation (when a selected variant needs it and no done `x-<n>` exists), the snapshot retests, the reviews that
 * the selected variants need (in parallel), the fixes (in parallel), the final snapshot check and the rechecks (in
 * parallel). A done stage with the same inputs is reused. A stage that stops on quota or a signal ends the chain with its
 * exit code (3, 130, 143 or 129); a changed Codex login link ends the chain with exit 1 and the line LOGIN_HINT; a failed
 * stage (also a snapshot retest that throws, and a fix retest that throws: the next call runs it again) stops only the
 * variants that need it (exit 1 at the end). A suspected leak
 * in a stage that a variant uses marks the variant `leak suspected`. `only`: a list of `C1` to `C4` (default all). Each
 * stage prints one line through `log`. The lock is freed in all cases. Gives `{ exitCode, lines }`. When the judge v3
 * tests exist (v3TestsExist()), it refuses under the lock (`refused` true) and starts nothing.
 * A target ticket (`ticket.json` `target`) reads its target from the targets file of the harness root `root` (targetOf();
 * an error refuses): each stage gets the target env, the deny list `others` (the other worktrees plus `target.deny`), the
 * setup in `x-<n>` and in each fix tree, and the retests by the target test pattern and judge rules. A retest setup that a
 * signal stopped ends the chain with the line `chain stopped: <run> retest stopped: signal` and the signal's exit code.
 * A target with `checks` runs the script checks of A (runAChecks()) and of each snapshot (runRunChecks()) after the snapshot
 * retests and before the reviews, and of each fix after the fix retests; the failed checks of a snapshot go into its fix
 * prompts. A check setup that a signal stopped ends the chain with `chain stopped: <run> checks stopped: signal`; any
 * other check error is a line (or a fix note) and stops nothing.
 * `deps` can replace `run`, `runCodex`, `runHidden`, `runSetup`, `prepareTargetCopy`, `otherWorktrees` and `quotaEveryMs` (tests).
 */
export async function runVariants({ dir, repo, env = process.env, only = null, claude = 'claude', codex = 'codex', codexModel = null, codexEffort = null,
  model = null, quota = quotaCheck, realHome = os.homedir(), log = () => {}, root = null, deps = {} }) {
  const run = deps.run ?? defaultRun;
  const lines = [];
  const say = (s) => { lines.push(s); log(s); };
  const first = await quota({ port: env.DASH_PORT });
  if (!first.go) { say(`stopped: quota (${first.reason})`); return { exitCode: 3, lines }; }
  const ticket = readJson(path.join(dir, 'ticket.json'));
  if (!ticket) throw refuse(`no sandbox in ${dir}: run prepare first`);
  // a target ticket: its setup, env, test pattern, judge rules and deny paths come from the targets file of the harness root
  let target = null;
  if (ticket.target) { try { target = targetOf(root, ticket.target); } catch (e) { throw refuse(e.message); } }
  const others = [...(deps.otherWorktrees ?? otherWorktrees)(repo), ...(target?.deny ?? [])];
  const prepare = deps.prepareTargetCopy ?? prepareTargetCopy;
  const selected = only ?? [...FIX_VARIANTS];
  for (const v of selected) if (!FIX_VARIANTS.includes(v)) throw refuse(`unknown variant ${v}: use C1 to C4`);
  try { takeLock(dir, 'variants'); } catch (e) { throw refuse(e.message); }
  try {
    // the judge v3 tests are hidden from every implementer: no run after a judge3 call (freeLock() runs in finally)
    if (v3TestsExist(dir)) throw refuse(V3_REFUSAL);
    const claudeSnap = snapshotOf(dir, 'claude', run);
    if (!claudeSnap) throw refuse('no B run with the status done and a plan');
    const bm = readJson(path.join(claudeSnap.dir, 'metrics.json'));
    const claudeModel = model ?? bm?.models?.[0] ?? null;
    const common = { dir, repo, env, quota, claude, codex, model: claudeModel, codexModel, effort: codexEffort, realHome, run, quotaEveryMs: deps.quotaEveryMs ?? 300000,
      target, others, deps };
    // a stop (quota, signal) and a changed Codex login link end the chain
    const stopOf = (results) => results.find((r) => isStop(r.status)) ?? results.find((r) => loginChanged(r.status));
    const stopWith = (r) => {
      say(`chain stopped: ${r.name ?? 'stage'} ${r.status}`);
      if (loginChanged(r.status)) say(LOGIN_HINT);
      return { exitCode: exitCodeOf(r.status, r.signal), lines };
    };
    const retestStop = (name, signal, what = 'retest') => {
      say(`chain stopped: ${name} ${what} stopped: signal`);
      return { exitCode: exitCodeOf('stopped: signal', signal), lines };
    };
    let failed = false;
    const snaps = { claude: claudeSnap, codex: null };
    if (selected.some((v) => VARIANTS[v].impl === 'codex')) {
      snaps.codex = snapshotOf(dir, 'codex', run);
      if (snaps.codex) say(`${snaps.codex.name}: impl done, reused`);
      else {
        const res = await runCodexImpl({ ...common, model: codexModel, effort: codexEffort });
        say(`${res.name ?? 'x'}: impl ${res.status}${res.metrics ? `, ${usageText(res.metrics)}, ${res.metrics.diff?.files ?? 0} files` : ''}${res.metrics?.leak?.suspect ? ', leak suspected' : ''}`);
        if (stopOf([res])) return stopWith(res);
        snaps.codex = snapshotOf(dir, 'codex', run);
        if (!snaps.codex) failed = true;
      }
    }
    const blocked = {};
    for (const v of selected) if (!snaps[VARIANTS[v].impl]) blocked[v] = `no ${VARIANTS[v].impl} snapshot`;
    // the snapshot retests: the failures go into the fix prompts
    const retests = {};
    for (const eng of ['claude', 'codex']) {
      const snap = snaps[eng];
      if (!snap || !selected.some((v) => !blocked[v] && VARIANTS[v].impl === eng)) continue;
      try {
        retests[eng] = await snapshotRetest({ dir, snap, repo, env, run, hidden: deps.runHidden ?? runHidden, target, prepare });
        say(`${snap.name}: ${retestText(retests[eng])}`);
      } catch (e) {
        // a retest setup that a signal stopped ends the chain with the signal's exit code
        if (e.signal) return retestStop(snap.name, e.signal);
        // no retest result: the fix prompt cannot name the failing tests, so the variants of this snapshot wait for the next call
        say(`${snap.name}: retest failed (${e.message})`);
        for (const v of selected) if (!blocked[v] && VARIANTS[v].impl === eng) blocked[v] = `${snap.name} retest failed`;
      }
    }
    // the script checks of A and of the snapshots (measurements, before any session runs: a check blocks the event loop);
    // the failed checks of a snapshot go into the fix prompts of its variants
    const snapChecks = {};
    if (target?.checks?.length) {
      try {
        const a = await runAChecks({ dir, repo, ticket, target, env, run, setup: deps.runSetup });
        say(a ? `a-1: ${checksLine(a.checks)}${a.reused ? ', reused' : ''}` : 'a-1: checks not run (no runs/a-1/metrics.json)');
      } catch (e) {
        if (e.signal) return retestStop('a-1', e.signal, 'checks');
        say(`a-1: checks failed (${e.message})`);
      }
      for (const eng of ['claude', 'codex']) {
        const snap = snaps[eng];
        if (!snap) continue;
        try {
          const m = readJson(path.join(snap.dir, 'metrics.json'));
          const c = await runRunChecks({ dir, runName: snap.name, m, from: snap.stripCommit, to: snap.resultCommit, target, env, run, prepare });
          snapChecks[eng] = c.checks;
          say(`${snap.name}: ${checksLine(c.checks)}${c.reused ? ', reused' : ''}`);
        } catch (e) {
          if (e.signal) return retestStop(snap.name, e.signal, 'checks');
          say(`${snap.name}: checks failed (${e.message})`);
        }
      }
    }
    // the reviews: each pair of snapshot and reviewer runs once
    const reviewKeys = [];
    for (const v of selected) {
      if (blocked[v]) continue;
      for (const eng of VARIANTS[v].reviewers) {
        const key = `${VARIANTS[v].impl}:${eng}`;
        if (!reviewKeys.includes(key)) reviewKeys.push(key);
      }
    }
    const reviewRes = {};
    const rs = await Promise.all(reviewKeys.map((key) => {
      const [impl, eng] = key.split(':');
      return settled(() => runReview({ ...common, snap: snaps[impl], engine: eng }), `reviews/${snaps[impl].name}-${eng}`).then((r) => ({ ...r, key, engine: eng }));
    }));
    for (const r of rs) {
      reviewRes[r.key] = r;
      say(stageLine(r, 'review') + (r.status === 'done' ? `, ${r.metrics?.findings?.findings?.length ?? 0} findings` : ''));
    }
    if (stopOf(rs)) return stopWith(stopOf(rs));
    for (const v of selected) {
      if (blocked[v]) continue;
      const bad = VARIANTS[v].reviewers.map((eng) => reviewRes[`${VARIANTS[v].impl}:${eng}`]).find((r) => r.status !== 'done');
      if (bad) blocked[v] = `${bad.name} ${bad.status}`;
    }
    // the fixes: the snapshot state is kept once per snapshot, before the first fork starts
    const before = {};
    for (const eng of ['claude', 'codex']) if (snaps[eng]) before[eng] = snapshotState(snaps[eng], run);
    const fixVariants = selected.filter((v) => !blocked[v]);
    const fixes = await Promise.all(fixVariants.map((v) => {
      const impl = VARIANTS[v].impl;
      const reviews = VARIANTS[v].reviewers.map((eng) => reviewRes[`${impl}:${eng}`]);
      return settled(() => runFix({ ...common, variant: v, snap: snaps[impl], reviews, snapRetest: retests[impl] ?? null, snapChecks: snapChecks[impl] ?? null,
        before: before[impl], retestNow: false }), v.toLowerCase())
        .then((r) => ({ ...r, variant: v }));
    }));
    // a fork that changed the snapshot tree cannot be told from its sibling: every fix of that snapshot fails
    for (const eng of ['claude', 'codex']) {
      if (!snaps[eng] || snapshotClean(snaps[eng], before[eng], run)) continue;
      for (const f of fixes) {
        if (VARIANTS[f.variant].impl !== eng || f.reused || !f.metrics || isStop(f.status) || loginChanged(f.status) || f.status === 'failed: changed the snapshot tree') continue;
        f.status = 'failed: changed the snapshot tree';
        f.metrics.status = f.status;
        writeMetrics(path.join(dir, 'runs', f.name, 'metrics.json'), f.metrics);
      }
    }
    // the fix retests run one by one after every fix session ended: a test run blocks the event loop of the sessions
    // a reused fix whose retest failed before runs it again
    for (const f of fixes) {
      if (!(f.status === 'done' && f.metrics?.resultCommit && (!f.reused || !f.metrics.retest))) continue;
      try { await fixRetest({ dir, fix: f, snap: snaps[VARIANTS[f.variant].impl], repo, env, run, target, deps }); } catch (e) {
        if (e.signal) return retestStop(f.name, e.signal);
        throw e;
      }
    }
    // the script checks of each fix with a retest result, one by one (a reused fix runs them when they are missing)
    for (const f of fixes) {
      if (!(target?.checks?.length && f.status === 'done' && f.metrics?.resultCommit && f.metrics.retest)) continue;
      try {
        await runRunChecks({ dir, runName: f.name, m: f.metrics, from: snaps[VARIANTS[f.variant].impl].stripCommit, to: f.metrics.resultCommit, target, env, run, prepare });
      } catch (e) {
        if (e.signal) return retestStop(f.name, e.signal, 'checks');
        f.metrics.notes = [...(f.metrics.notes ?? []), `checks: ${e.message}`];
        writeMetrics(path.join(dir, 'runs', f.name, 'metrics.json'), f.metrics);
      }
    }
    const checksPart = (m) => (Array.isArray(m?.checks) ? `, ${checksLine(m.checks)}` : '');
    for (const f of fixes) say(`${stageLine(f, 'fix')}${f.status === 'done' ? `, ${f.metrics.merged?.length ?? 0} findings, ${retestText(f.metrics.retest)}${checksPart(f.metrics)}` : ''}`);
    if (stopOf(fixes)) return stopWith(stopOf(fixes));
    for (const f of fixes) if (f.status !== 'done') blocked[f.variant] = `${f.name ?? f.variant.toLowerCase()} ${f.status}`;
    // a fix with no retest result waits for the next call (the fix stays done and is reused, its retest runs again)
    for (const f of fixes) if (f.status === 'done' && !f.metrics?.retest) blocked[f.variant] = `${f.name} retest failed`;
    // the rechecks: each reviewer of the variant once more, on the fix diff only
    const doneFixes = fixes.filter((f) => f.status === 'done' && f.metrics?.retest);
    const jobs = doneFixes.flatMap((f) => VARIANTS[f.variant].reviewers.map((eng) => ({ f, eng })));
    const checks = await Promise.all(jobs.map(({ f, eng }) => settled(() => runRecheck({ ...common, fixRun: f.name, engine: eng, snap: snaps[VARIANTS[f.variant].impl] }),
      `rechecks/${f.name}-${eng}`).then((r) => ({ ...r, engine: eng, fix: f.name }))));
    for (const c of checks) say(stageLine(c, 'recheck'));
    if (stopOf(checks)) return stopWith(stopOf(checks));
    for (const f of doneFixes) {
      const mine = checks.filter((c) => c.fix === f.name);
      const bad = mine.find((c) => c.status !== 'done');
      if (bad) { blocked[f.variant] = `${bad.name} ${bad.status}`; continue; }
      f.metrics.recheck = recheckResult(f.metrics.merged, mine);
      writeMetrics(path.join(dir, 'runs', f.name, 'metrics.json'), f.metrics);
      f.checks = mine;
    }
    // one summary line per variant
    for (const v of selected) {
      const impl = VARIANTS[v].impl;
      const f = fixes.find((x) => x.variant === v);
      const used = [readJson(path.join(dir, 'runs', snaps[impl]?.name ?? '-', 'metrics.json')),
        ...VARIANTS[v].reviewers.map((eng) => reviewRes[`${impl}:${eng}`]?.metrics), f?.metrics, ...(f?.checks ?? []).map((c) => c.metrics)];
      const leak = used.some((m) => m?.leak?.suspect) ? ', leak suspected' : '';
      if (blocked[v]) { failed = true; say(`${v}: not done (${blocked[v]})${leak}`); continue; }
      const rc = Object.values(f.metrics.recheck ?? {});
      say(`${v} (${f.name}): ${rc.filter((x) => x.fixed).length} of ${rc.length} findings fixed (recheck), ${retestText(f.metrics.retest)}${checksPart(f.metrics)}, ${usageText(f.metrics)}${leak}`);
    }
    return { exitCode: failed ? 1 : 0, lines };
  } finally {
    freeLock(dir);
  }
}
