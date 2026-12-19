// judge3.mjs — the judge v3 of experiment 2 of the A/B test: acceptance tests written from the plan before any
// implementation is read (one suite per provider), a base run (new and regression), a merge run with a triage of each
// failure by the other provider (A defect or bad test, with quotes that a script checks), and the same kept tests on the
// results of A, B and C1 to C4. Guide: docs/ab-test.md, "The judge v3".

import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { GIT_OPTS, TEST_PATH, defaultRun, freeLock, otherWorktrees, takeLock } from './sandbox.mjs';
import { BLIND_EXCLUDES, buildMetrics, leakScan, stageNeedles, writeMetrics } from './metrics.mjs';
import { quotaCheck } from './quota.mjs';
import { claudeArgs, envOf, exitCodeOf, makeHome, makeSetupHome } from './side-b.mjs';
import { targetOf } from './targets.mjs';
import { classify, defaultJudgeRun, judgeRule, makeMergeCopy, makeResultCopy, parseTap, prepareTargetCopy, removeBelow, runCodex, runHidden, writeBelow } from './judge.mjs';
import { runSession } from './session.mjs';
import {
  LOGIN_HINT, SCHEMAS, authLinkOk, checkCoverage, checkShape, claudeStageArgs, codexArgs, codexToolUses, coverageOk, coverageText, loginChanged, makeCodexHome,
  structuredAnswer,
} from './engines.mjs';
import { codexMeasure, moveToTry, tokText } from './variants.mjs';
import { JUDGE2_VARIANTS, extractTree, makeRequirements, resultRuns } from './judge2.mjs';

/** The time cap (minutes) of one writer session. No option changes it. */
export const WRITER_MINUTES = 30;

/** The time cap (minutes) of one triage session. No option changes it. */
export const TRIAGE_MINUTES = 20;

/** The time cap (minutes) of one wording check session. No option changes it. */
export const WORDING_MINUTES = 20;

/** The sentence of the triage and the wording check that keeps an exact name exact. */
const EXACT_NAMES = 'A code name, file name, command, option or label that the plan names exactly must stay exact: a change of it is not wording.';

/** The 2 suites (one per provider), in order. */
const ENGINES = ['claude', 'codex'];

/** The suffixes of a claude-config writer file: the judge v3 name stays `ab-v3-<engine>-<n>.test.mjs`. */
export const V3_SUFFIXES = Object.freeze(['.test.mjs']);

/**
 * The prompt of a writer. It names no variant, no run and no provider. With no `framework` (a claude-config ticket) the
 * tests use `node:test` and lie in a `test/` folder; with a `framework` (a target ticket: `target.acceptance`) the tests
 * use that framework, and each file path must match `testPattern` and one judge rule `match` of `matches`. `suffixes` are
 * the allowed file suffixes.
 */
export function writerPrompt({ suffixes = V3_SUFFIXES, framework = null, testPattern = null, matches = [] } = {}) {
  const tool = framework
    ? `- Use only the test framework of the repo: ${framework}. Import only packages that package.json of base/ names.`
    : '- Use node:test and node:assert/strict only.';
  const where = framework
    ? 'folder (a folder that exists in base/, as a relative path such as src/orders)'
    : 'folder (a folder that exists in base/ and is a test/ folder or lies below one,\nas a relative path such as apps/x/test)';
  const pathRule = framework
    ? `\nEach file path <folder>/ab-v3-<engine>-<n><suffix> must match the regular expression ${testPattern} and one of these test
rules: ${matches.join(', ')}. Choose the folder and the suffix so that the repo runs the file (for example an e2e test file
goes below test/).`
    : '';
  return `Write acceptance tests for a change that is not built yet. Your working folder holds plan.md (the plan of the change),
requirements.json (the requirements of the plan, each with an id) and base/ (the code before the change; read it, do not
change it).
Rules:
- Test only the behaviour that the plan text states.
- Import, call or compare only names (paths, exports, CLI commands, options, output texts) that the plan text states or
  that exist in base/. When the plan states a behaviour but no name to reach it, put the requirement under untestable with
  the reason; do not guess a name.
- Do not test a wording that the plan does not quote.
- A test of prose (Markdown, skill and template text, messages) checks the rule, not the wording: compare case-insensitively with runs of spaces and line breaks made one space, and check the key terms, their order or the presence of the rule. Never copy a whole sentence of the plan into an assertion. Code names, file names, commands, options and labels that the plan names exactly may be checked exactly.
- Each test name is unique in its file.
${tool}
Answer with test files. For each file give ${where}, suffix (one of ${suffixes.join(', ')}), text (the whole file) and covers
(the requirement ids that the file tests). The harness names each file <folder>/ab-v3-<engine>-<n><suffix> (for example
ab-v3-<engine>-<n>${suffixes[0]}), so a relative import starts from that folder.${pathRule} Every requirement id occurs in a
covers list or under untestable.
Answer only with JSON in the given schema.
`;
}

/** The judge rule format that an acceptance test file of a target needs (writerFileError() checks it). */
const ACCEPTANCE_FORMAT = 'jest-json';

/** Gives the judge rules of `target` that can run an acceptance test file (the format ACCEPTANCE_FORMAT). */
const acceptanceRules = (target) => (target.judge ?? []).filter((r) => r.format === ACCEPTANCE_FORMAT);

/**
 * Gives the writer prompt options of `target` (null: claude-config): the suffixes, framework, testPattern and the matches
 * of acceptanceRules().
 */
const promptOptions = (target) => (target
  ? { suffixes: target.acceptance.suffixes, framework: target.acceptance.framework, testPattern: target.testPattern, matches: acceptanceRules(target).map((r) => r.match) }
  : {});

/** The fixed prompt of a triage. It names no variant, no run and no provider. */
export function triagePrompt() {
  return `Check failing acceptance tests of a change. Your working folder holds plan.md (the plan), failures.json (the failing
tests, each with an index, the test file, the test name, the error line and comment lines; the name <load> means that the
file failed before its first test), tests/ (the test files) and code/ (the code after the change; read it, do not change it).
For each item of failures.json, give one item with its index and a verdict:
- a-defect: the code does not do what the plan text says. Quote the plan line exactly (planQuote). Give file (a code
  path below code/, without the code/ part, never a test file of tests/) and quote one line of that file exactly
  (codeQuote); when the plan names a file that code/ does not have, give that path as file and an empty codeQuote.
- bad-test: the test asks for something that the plan text does not say, or uses a name that the plan does not give.
  Quote the wrong line of the test file exactly (testQuote). Quote the plan line that the test contradicts (planQuote), or
  give an empty planQuote and name the assumed name in backticks in why.
- wording-only: the code states the rule of the plan in other words, and the test fails only because it checks the exact
  wording. ${EXACT_NAMES} Quote the plan line (planQuote), the test line that checks the wording (testQuote), and give
  file and one line of that file that states the rule (codeQuote).
Give a short why. No style notes. List every index exactly once.
Answer only with JSON in the given schema.
`;
}

/** The fixed prompt of a wording check. It names no variant, no run and no provider. */
export function wordingPrompt() {
  return `Check failing acceptance tests of changes. Your working folder holds plan.md (the plan), failures.json (the failing
tests, each with an index, the result label, the test file, the test name, the error line and comment lines), tests/ (the
test files) and one folder per result label (r1/, r2/, ...): r<k>/ holds the files of result r<k> after its change; read
them, do not change them.
For each item of failures.json, give one item with its index and a verdict:
- wording-only: the files of the item's result state the rule of the plan in other words, and the test fails only because
  it checks the exact wording. ${EXACT_NAMES} Quote the plan line (planQuote), the test line that checks the wording
  (testQuote), give file (a path below the result's folder, without the r<k>/ part, never a test file of tests/) and quote
  one line of that file that states the rule (resultQuote).
- real: the result does not state the rule of the plan, or the test fails for another reason. Give empty quotes and file.
Give a short why. No style notes. List every index exactly once.
Answer only with JSON in the given schema.
`;
}

/** An error for a refused call (the command gives exit 2 for it). */
const refuse = (msg) => Object.assign(new Error(msg), { refused: true });

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const readText = (file) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
// realpathSync.native: the OS rule (a `..` after a symlink goes up from its target); the JS realpathSync joins it as text
const real = (p) => { try { return realpathSync.native(p); } catch { return p; } };
const writeJson = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const sha = (text) => createHash('sha256').update(text).digest('hex');
const isStop = (status) => String(status).startsWith('stopped: ');
const below = (root, p) => real(p).startsWith(real(root) + path.sep);
const resultLines = (logText) => String(logText ?? '').split('\n').filter((l) => l.trim().startsWith('{'))
  .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((o) => o?.type === 'result');

/** Gives the stdout of `git show <commit>:<file>` of `repo`, or null when the file is not in the commit. */
const showFile = (run, repo, commit, file) => {
  const r = run('git', [...GIT_OPTS, '-C', repo, 'show', `${commit}:${file}`]);
  return r && !r.error && r.status === 0 ? String(r.stdout ?? '') : null;
};

/** Gives the files below `root` as relative paths with `/`, sorted. */
const listFiles = (root) => {
  const out = [];
  const walk = (d, rel) => {
    let entries = [];
    try { entries = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else if (e.isFile()) out.push(r);
    }
  };
  walk(root, '');
  return out.sort();
};

/**
 * Gives true when `needle` occurs in a file text of `root` (`grep -rqF`) or, with `paths`, is a file path of `root` (the
 * whole relative path: `src/new.mjs` does not match `other/src/new.mjs`).
 */
const inTree = (run, root, needle, { paths = false } = {}) => {
  if (!needle) return false;
  if (paths && listFiles(root).includes(needle)) return true;
  const r = run('grep', ['-rqF', '--', needle, root]);
  return r?.status === 0;
};

/** The suite folder of `engine` below the sandbox `dir`. */
const stageOf = (dir, rel) => path.join(dir, ...rel.split('/'));

/**
 * Gives the reason why the writer folder `folder` is not allowed, or null: it must be a normalized relative path with no
 * `.` start and no `..` segment, a folder of `baseDir` whose real path is below the real path of `baseDir`, and a `test/`
 * folder or below one (TEST_PATH; only with `testPath` true, the claude-config rule).
 */
export function folderError(folder, baseDir, { testPath = true } = {}) {
  const f = String(folder ?? '');
  const bad = `folder ${f}`;
  if (!f || path.posix.isAbsolute(f) || path.posix.normalize(f) !== f || f.startsWith('.')) return bad;
  if (f.split('/').some((s) => s === '' || s === '.' || s === '..')) return bad;
  if (testPath && !TEST_PATH.test(`${f}/`)) return bad;
  const p = path.join(baseDir, f);
  let isDir = false;
  try { isDir = statSync(p).isDirectory(); } catch { isDir = false; }
  if (!isDir || !below(baseDir, p)) return bad;
  return null;
}

/**
 * Gives the reason why the writer file `file` (`{ folder, suffix }`, the `n`-th file of `engine`) is not allowed, or null.
 * claude-config (`target` null): `suffix` must be `.test.mjs` and the folder must pass folderError(). A target: `suffix`
 * must be one of `target.acceptance.suffixes`, the folder must pass folderError() with no `test/` rule, and the path
 * `<folder>/ab-v3-<engine>-<n><suffix>` must match `target.testPattern` and have a judge rule with the format `jest-json`.
 * Gives `suffix <s>` or `folder <f>`.
 */
export function writerFileError({ file, engine, n, baseDir, target = null }) {
  const suffixes = target ? target.acceptance?.suffixes ?? [] : V3_SUFFIXES;
  if (!suffixes.includes(file?.suffix)) return `suffix ${file?.suffix ?? ''}`;
  const bad = folderError(file.folder, baseDir, { testPath: !target });
  if (bad || !target) return bad;
  const p = `${file.folder}/ab-v3-${engine}-${n}${file.suffix}`;
  if (!new RegExp(target.testPattern).test(p) || judgeRule(target.judge, p)?.format !== ACCEPTANCE_FORMAT) return `folder ${file.folder}`;
  return null;
}

/** Gives the sha256 of a suite: its file paths and texts in path order. */
export function suiteHashOf(testsDir) {
  const h = createHash('sha256');
  for (const f of listFiles(testsDir)) h.update(`${f}\n${readFileSync(path.join(testsDir, f), 'utf8')}\n`);
  return h.digest('hex');
}

/** Gives the repo paths of the suite files of `engine`: the files below `judge/v3/<engine>/tests/`. */
export function suiteFiles(dir, engine) {
  return listFiles(path.join(dir, 'judge', 'v3', engine, 'tests'));
}

/**
 * Runs one read-only session of judge v3 (a writer, a triage or a wording check) with its working folder `cwd` (a temp folder outside the
 * sandbox) and its stage folder `stageDir` (home, log, Codex home and answer). Claude: an isolated `claude -p` with the
 * deny list of B plus the whole sandbox (`extra`), claudeStageArgs() `readonly` and the schema. Codex: runCodex() with a
 * fresh Codex home in the stage folder, then the login link check. Gives `{ status, signal, answer, logText, jsonlText,
 * codexInfo, projectsDir, notes, startedAt }`.
 */
async function v3Session({ stageDir, stageRel, cwd, engine, prompt, schemaName, cap, dir, repo, ticket, env, quota, quotaEveryMs, claude, codex,
  model, codexModel, codexEffort, realHome, others, runCodexFn }) {
  const notes = [];
  const startedAt = Date.now();
  const mark = `${ticket.number}-${stageRel.replace(/\//g, '-')}`;
  if (engine === 'claude') {
    const home = makeHome(stageDir, realHome);
    const args = claudeStageArgs({
      base: claudeArgs({ model, repo: real(repo), sandbox: real(dir), others: others.map(real), extra: [real(dir)] }), mode: 'readonly',
      schemaText: readFileSync(SCHEMAS[schemaName], 'utf8'),
    });
    const r = await runSession({ cmd: claude, args, cwd, env: envOf({ env, home, mark }), stdin: prompt, stdout: path.join(stageDir, 'log.jsonl'),
      quota, quotaEveryMs, maxMinutes: cap, port: env.DASH_PORT });
    notes.push(...r.notes);
    if (r.stderr?.trim()) writeFileSync(path.join(stageDir, 'stderr.txt'), r.stderr);
    const logText = readText(path.join(stageDir, 'log.jsonl'));
    let status = r.status;
    if (status === 'done' && !resultLines(logText).length) status = 'failed: no result';
    const answer = structuredAnswer(logText);
    if (answer) writeJson(path.join(stageDir, 'answer.json'), answer);
    return { status, signal: r.signal, answer, logText, jsonlText: '', codexInfo: null, projectsDir: path.join(home, '.claude', 'projects'), notes, startedAt };
  }
  const home = path.join(stageDir, 'home');
  mkdirSync(home, { recursive: true });
  const codexHome = makeCodexHome(stageDir, realHome);
  const out = path.join(stageDir, 'answer.json');
  const r = await runCodexFn({
    cwd, prompt, schema: SCHEMAS[schemaName], out, env, quota, quotaEveryMs, maxMinutes: cap, codex,
    args: codexArgs({ mode: 'review', model: codexModel, effort: codexEffort }), codexEnv: { ...envOf({ env, home, mark }), CODEX_HOME: codexHome },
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
 * Builds the `metrics.json` of a judge v3 stage (the `v: 1` shape of buildMetrics()) with the usage and the leak scan of
 * its session (`needles`: stageNeedles() of the stage with the temp folder as `tree`), plus `extra`.
 */
function v3Metrics({ ticket, engine, s, status, needles, model, extra }) {
  const m = buildMetrics({
    ticket: ticket.number, pr: ticket.pr, side: 'judge3', n: null, base: ticket.base, startedAt: s.startedAt, endedAt: Date.now(), status,
    logText: engine === 'claude' ? s.logText : '', projectsDir: s.projectsDir, needles: engine === 'claude' ? needles : null, notes: s.notes, target: ticket.target ?? null,
  });
  if (engine === 'codex') {
    m.codex = s.codexInfo?.usage ?? { total: null, unmeasured: 1, threadId: null };
    m.activeMin = s.codexInfo?.activeMin ?? null;
    m.leak = leakScan(codexToolUses(s.jsonlText), needles);
    m.models = model ? [model] : [];
  }
  return Object.assign(m, { engine }, extra);
}

/** Gives the stage folder `rel` ready for a new session: a folder that is not done is renamed to `.try-<k>` first. */
function freshStage(dir, rel) {
  const stageDir = stageOf(dir, rel);
  if (existsSync(stageDir)) moveToTry(dir, stageDir);
  mkdirSync(stageDir, { recursive: true });
  return stageDir;
}

/**
 * Writes the suite of `engine` (`judge/v3/<engine>/`) once per prompt: a done `metrics.json` with the same `promptHash` (the
 * sha256 of the writerPrompt() text for `target`) is reused; any other folder (not done, no or another `promptHash`) is
 * renamed to `.try-<k>` (freshStage(); its files stay). A new temp folder outside the sandbox gets `plan.md`
 * (`planText`), `requirements.json` (`{ items }`) and `base/` (extractTree() of the base commit, with the ticket's
 * submodules). One read-only session (v3Session(), cap WRITER_MINUTES, the prompt of writerPrompt() for `target`) answers
 * in the `acceptance` schema; the answer must pass checkShape(), checkCoverage() over the requirement ids and the suffix
 * and folder rule (writerFileError()), else `failed: bad answer (<reason>)`. The files go to
 * `tests/<folder>/ab-v3-<engine>-<n><suffix>` (n from 1 in the answer order). `others` (with the `target.deny` paths)
 * goes to the deny rules and the leak needles. `metrics.json` holds `stage: 'writer'`, `engine`, `suiteHash`,
 * `promptHash`, `tree` (the temp folder path), the leak scan (stageNeedles()) and the usage. The temp folder is removed in
 * every case. Gives `{ status, exitCode, signal, reused, metrics, files, answer }`.
 */
export async function writeSuite({ dir, repo, ticket, engine, requirements, planText, model = null, codexModel = null, codexEffort = null, others = [],
  target = null, env = process.env, quota = quotaCheck, codex = 'codex', claude = 'claude', realHome = os.homedir(), quotaEveryMs = 300000, run = defaultRun, deps = {} }) {
  const stageRel = `judge/v3/${engine}`;
  const prompt = writerPrompt(promptOptions(target));
  const promptHash = sha(prompt);
  const old = readJson(path.join(stageOf(dir, stageRel), 'metrics.json'));
  if (old?.status === 'done' && old.promptHash === promptHash) {
    return { status: 'done', exitCode: 0, signal: null, reused: true, metrics: old, files: suiteFiles(dir, engine), answer: readJson(path.join(stageOf(dir, stageRel), 'answer.json')) };
  }
  const stageDir = freshStage(dir, stageRel);
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'ab-v3-'));
  try {
    writeFileSync(path.join(tmp, 'plan.md'), planText);
    writeJson(path.join(tmp, 'requirements.json'), { items: requirements });
    const baseDir = path.join(tmp, 'base');
    extractTree({ repo, commit: ticket.base, into: baseDir, run, excludes: [...BLIND_EXCLUDES, ...(ticket.submodules ?? []).map((s) => s.path)], submodules: ticket.submodules ?? [] });
    const s = await v3Session({ stageDir, stageRel, cwd: tmp, engine, prompt, schemaName: 'acceptance', cap: WRITER_MINUTES, dir, repo, ticket, env, quota,
      quotaEveryMs, claude, codex, model, codexModel, codexEffort, realHome, others, runCodexFn: deps.runCodex ?? runCodex });
    let status = s.status;
    const answer = s.answer;
    if (status === 'done') {
      const errors = answer ? checkShape(answer, 'acceptance') : ['no answer'];
      if (errors.length) status = `failed: bad answer (${errors.slice(0, 3).join('; ')})`;
      else {
        const c = checkCoverage(answer, 'acceptance', requirements.map((r) => r.id));
        const folderBad = answer.files.map((f, i) => writerFileError({ file: f, engine, n: i + 1, baseDir, target })).find(Boolean);
        if (!coverageOk(c)) status = `failed: bad answer (${coverageText(c)})`;
        else if (folderBad) status = `failed: bad answer (${folderBad})`;
      }
    }
    const testsDir = path.join(stageDir, 'tests');
    if (status === 'done') {
      mkdirSync(testsDir, { recursive: true });
      answer.files.forEach((f, i) => {
        const file = path.join(testsDir, f.folder, `ab-v3-${engine}-${i + 1}${f.suffix}`);
        mkdirSync(path.dirname(file), { recursive: true });
        if (!below(testsDir, path.dirname(file))) throw new Error(`not below the suite folder: ${f.folder}`);
        writeFileSync(file, f.text);
      });
    }
    const needles = stageNeedles({ repo, pr: ticket.pr, sandbox: dir, name: stageRel, others, tree: tmp });
    const extra = { stage: 'writer', suiteHash: status === 'done' ? suiteHashOf(testsDir) : null, untestable: status === 'done' ? answer.untestable : [],
      promptHash, tree: tmp };
    const m = v3Metrics({ ticket, engine, s, status, needles, model: engine === 'codex' ? codexModel : model, extra });
    writeMetrics(path.join(stageDir, 'metrics.json'), m);
    return { status, exitCode: exitCodeOf(status, s.signal ?? null), signal: s.signal ?? null, reused: false, metrics: m, files: status === 'done' ? suiteFiles(dir, engine) : [], answer };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** The SKIP and TODO directive of a TAP test line (after the name). */
const DIRECTIVE = /^\s*(?:not ok|ok) \d+ - (.*?)\s+#\s*(SKIP|TODO)\b/i;

/**
 * Parses one runHidden() item of a target (its `result`, the Jest JSON of parseJestJson()) into the suiteItem() shape: a
 * failure with `beforeFirstTest` becomes the unit `<load>` and `loaded: false`; a support file or an unjudged result is
 * `judged: false` with its error line.
 */
function targetSuiteItem(it) {
  const r = it.result;
  if (it.support || !r?.judged) {
    return { file: it.file, judged: false, loaded: false, passes: [], skipped: [], failures: [], line: it.support ? 'unjudged (no judge rule)' : `unjudged (${it.line || 'no test result'})` };
  }
  const failures = (r.failures ?? []).map((f) => (f.beforeFirstTest ? { ...f, name: '<load>' } : f));
  const loaded = !failures.some((f) => f.beforeFirstTest);
  return { file: it.file, judged: true, loaded, passes: r.passes ?? [], skipped: r.skipped ?? [], failures, line: loaded ? '' : 'failed before its first test' };
}

/** Parses one runHidden() item: `{ file, judged, loaded, passes, skipped, failures, line }`. */
function suiteItem(it) {
  const r = parseTap(it.text, it.code);
  const lines = String(it.text ?? '').split('\n');
  const skipped = lines.map((l) => l.match(DIRECTIVE)).filter(Boolean).map((m) => m[1].trim());
  const failures = r.failures.filter((f) => !/\s#\s*(SKIP|TODO)\b/i.test(f.name));
  const hasTest = lines.some((l) => /^\s*(?:not ok|ok) \d+ - /.test(l));
  // a file that exits 0 with `1..0` loaded and has no test: it is not a load failure
  const loaded = r.judged && (hasTest || it.code === 0) && !failures.some((f) => f.beforeFirstTest);
  const line = !r.judged ? (it.code === 2 ? 'unjudged (time cap or test line error)' : 'unjudged (no TAP plan line)') : loaded ? '' : 'failed before its first test';
  return { file: it.file, judged: r.judged, loaded, passes: r.passes.filter((n) => !skipped.includes(n)), skipped, failures, line };
}

/**
 * Runs the suite of `engine` (`files`: repo paths, read from `srcDir`) in the copy `copy`. Each check uses lstat, so a
 * symlink of the copy (also a dangling one) is never followed. A manifest path `<copy>/.ab-v3-installed-<engine>.json` that
 * is a symlink or not a plain file gives `failed: name collision <manifest name>` (nothing read, removed or run). Then the
 * leftover rule: when the manifest is a plain file, every listed file must still be a plain file with its recorded sha256
 * (else `failed: leftover changed <path>`, nothing removed, nothing run); then they and the manifest are removed. Then no
 * suite path may exist in the copy (else `failed: name collision <path>`, nothing written). Then the manifest and the files
 * are written with writeBelow() (the real path of each parent folder below the copy), run with runHidden() (outputs in `outDir`) and parsed
 * (suiteItem()); the manifest's files and the manifest are removed in every case. Gives `{ status, items }`.
 * With `target`, the files run by the judge rules of the target (`rules: target.judge`) and each item is read from its Jest
 * JSON result (targetSuiteItem()).
 */
export function runSuites({ copy, engine, files, srcDir, outDir, repo, env = process.env, run = defaultRun, runHiddenFn = runHidden, target = null }) {
  const manifest = path.join(copy, `.ab-v3-installed-${engine}.json`);
  const inCopy = (p) => {
    const abs = path.resolve(copy, p);
    if (!abs.startsWith(path.resolve(copy) + path.sep)) throw new Error(`not below the copy: ${p}`);
    return abs;
  };
  // a remove goes through the real parent folder: a parent that became a symlink out of the copy is never followed
  const removeOwn = (f) => { const p = inCopy(f); if (below(copy, path.dirname(p))) rmSync(p, { force: true }); };
  // lstat, not existsSync: a symlink (also a dangling one) is seen and never followed by a read or a write
  const stat = (p) => { try { return lstatSync(p); } catch { return null; } };
  const manifestName = path.basename(manifest);
  const ms = stat(manifest);
  // the manifest of a result commit: a symlink or another kind of file is a name collision, as a suite path
  if (ms && !ms.isFile()) return { status: `failed: name collision ${manifestName}`, items: null };
  if (ms) {
    const left = readJson(manifest) ?? [];
    for (const it of left) {
      const p = inCopy(it.path);
      if (!below(copy, path.dirname(p))) return { status: `failed: leftover changed ${it.path}`, items: null };
      const ps = stat(p);
      if (ps && (!ps.isFile() || sha(readFileSync(p)) !== it.sha256)) return { status: `failed: leftover changed ${it.path}`, items: null };
    }
    for (const it of left) removeOwn(it.path);
    rmSync(manifest, { force: true });
  }
  const hit = files.find((f) => stat(inCopy(f)));
  if (hit) return { status: `failed: name collision ${hit}`, items: null };
  const texts = files.map((f) => readFileSync(path.join(srcDir, f), 'utf8'));
  writeBelow(copy, manifestName, JSON.stringify(files.map((f, i) => ({ path: f, sha256: sha(texts[i]) })), null, 2) + '\n');
  try {
    // writeBelow() makes each parent folder only below the real copy: a symlink out of the copy is never followed
    files.forEach((f, i) => writeBelow(copy, f, texts[i]));
    if (target) {
      const items = files.length ? runHiddenFn({ repo, copy, files, outDir, env, run, rules: target.judge, target }) : [];
      return { status: 'done', items: items.map(targetSuiteItem) };
    }
    const items = files.length ? runHiddenFn({ repo, copy, files, outDir, env, run }) : [];
    return { status: 'done', items: items.map(suiteItem) };
  } finally {
    for (const f of files) removeOwn(f);
    rmSync(manifest, { force: true });
  }
}

/** Splits the names of one loaded suite item: `{ pass, fail, dup, skip }` (fail: the failures; dup: the names that occur twice). */
function namesOf(item) {
  const all = [...item.passes, ...item.failures.map((f) => f.name), ...item.skipped];
  const dup = [...new Set(all.filter((n, i) => all.indexOf(n) !== i))];
  return {
    pass: [...new Set(item.passes)].filter((n) => !dup.includes(n)),
    fail: item.failures.filter((f) => !dup.includes(f.name)),
    dup,
    skip: [...new Set(item.skipped)].filter((n) => !dup.includes(n)),
  };
}

/**
 * Gives the triage items of a merge run (`items` of runSuites()): per judged file that did not load, one item with the
 * name `<load>` (with the comment lines of the load error); per failing test of a loaded file, one item. Unjudged files,
 * repeated names and SKIP or TODO tests are not triaged. Each item: `{ file, name, line, comments }`.
 */
export function triageItems(items) {
  const out = [];
  for (const it of items ?? []) {
    if (!it.judged) continue;
    if (!it.loaded) {
      const f = it.failures.find((x) => x.beforeFirstTest) ?? it.failures[0];
      out.push({ file: it.file, name: '<load>', line: f?.line ?? it.line, comments: f?.comments ?? [] });
      continue;
    }
    for (const f of namesOf(it).fail) out.push({ file: it.file, name: f.name, line: f.line, comments: f.comments });
  }
  return out;
}

/** The shortest part of a line that counts as a quote; a shorter quote must be a whole line. */
export const QUOTE_MIN = 20;

/**
 * Gives true when `quote` (trimmed) is a quote of `text`: it has a letter or a digit, and it is either whole lines of
 * `text` (each line of the quote is a whole trimmed line, in order) or a part of `text` with at least QUOTE_MIN characters. Example:
 * `}` or `a = 2` is no quote of `export const a = 2;`; the whole line is.
 */
export function quoteIn(quote, text) {
  const q = String(quote ?? '').trim();
  const body = String(text ?? '');
  if (!q || !/[\p{L}\p{N}]/u.test(q)) return false;
  if (q.length >= QUOTE_MIN && body.includes(q)) return true;
  const lines = body.split('\n').map((l) => l.trim());
  const want = q.split('\n').map((l) => l.trim());
  return lines.some((_, i) => want.every((w, j) => lines[i + j] === w));
}

/**
 * Checks the evidence of one triage answer item. `a-defect` counts only when `planQuote` is a quote (quoteIn()) of
 * `planText` and `codeQuote` is a quote of `git show <merge>:<file>` of `repo` (`file`: a code path, never a suite file),
 * or `codeQuote` is empty, the plan names `file` and the merge commit does not have it. `bad-test` counts only when
 * `testQuote` is a quote of `testText` and either `planQuote` is a quote of `planText`, or `planQuote` is empty and a
 * backticked name of `why` is in `testQuote` and is neither in `planText` nor in a file of `baseDir`. `wording-only` counts
 * only when `planQuote` is a quote of `planText`, `testQuote` a quote of `testText`, `codeQuote` a quote of `git show
 * <merge>:<file>` (`file`: a code path, never a suite file), and no backticked name of `planQuote` that is in `testText`
 * is missing from `codeQuote` (changedName()). Else `unsure`. A leading `code/` of `file` is dropped only when the merge
 * has no file at the path as given (evidenceFile()). Gives `{ result, reason }`.
 */
export function checkEvidence({ item, planText, testText, merge, repo, baseDir, suitePaths = [], run = defaultRun }) {
  const t = (v) => String(v ?? '').trim();
  const planQuote = t(item.planQuote), testQuote = t(item.testQuote), codeQuote = t(item.codeQuote), why = t(item.why);
  const unsure = (reason) => ({ result: 'unsure', reason });
  // the repo path of `item.file` and its text at the merge, or null for no path or a suite file
  const codeFile = () => {
    const f = t(item.file) ? evidenceFile(run, repo, merge, t(item.file), planText) : null;
    return f && !isSuiteFile(f.file, suitePaths) ? f : null;
  };
  if (item.verdict === 'a-defect') {
    if (!quoteIn(planQuote, planText)) return unsure('plan quote not in plan.md');
    const f = codeFile();
    if (!f) return unsure('no code file');
    const { file, text } = f;
    if (codeQuote) return text !== null && quoteIn(codeQuote, text) ? { result: 'a-defect', reason: '' } : unsure(`code quote not in ${file}`);
    return text === null && planText.includes(file) ? { result: 'a-defect', reason: '' } : unsure(`${file} is in the merge or not in the plan`);
  }
  if (item.verdict === 'bad-test') {
    if (!quoteIn(testQuote, testText)) return unsure('test quote not in the test file');
    if (planQuote) return quoteIn(planQuote, planText) ? { result: 'bad-test', reason: '' } : unsure('plan quote not in plan.md');
    const names = [...why.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim()).filter(Boolean);
    const guessed = names.find((n) => testQuote.includes(n) && !planText.includes(n) && !inTree(run, baseDir, n));
    return guessed ? { result: 'bad-test', reason: `name not in plan: ${guessed}` } : unsure('no assumed name that is outside the plan and the base');
  }
  if (item.verdict === 'wording-only') {
    if (!quoteIn(planQuote, planText)) return unsure('plan quote not in plan.md');
    if (!quoteIn(testQuote, testText)) return unsure('test quote not in the test file');
    const f = codeFile();
    if (!f) return unsure('no code file');
    const { file, text } = f;
    if (text === null || !quoteIn(codeQuote, text)) return unsure(`code quote not in ${file}`);
    const changed = changedName(planQuote, testText, codeQuote);
    return changed ? unsure(`exact name changed: ${changed}`) : { result: 'wording-only', reason: '' };
  }
  return unsure(`unknown verdict ${item.verdict}`);
}

/**
 * Gives the repo path of the triage answer path `raw` and its text at `commit` (`{ file, text }`): the path as given when
 * the commit has it, else the path without a leading `code/` (the triage folder name) when the commit has that. When
 * neither exists, `text` is null and `file` is the path as given, or the path without `code/` when only that one is in
 * `planText`. So a repo with its own `code/` folder keeps its paths. Example: `code/src/a.mjs` gives `src/a.mjs` when the
 * merge has no `code/src/a.mjs`.
 */
function evidenceFile(run, repo, commit, raw, planText) {
  const text = showFile(run, repo, commit, raw);
  const bare = raw.startsWith('code/') ? raw.slice('code/'.length) : '';
  if (text !== null || !bare) return { file: raw, text };
  const bareText = showFile(run, repo, commit, bare);
  if (bareText !== null) return { file: bare, text: bareText };
  return { file: !planText.includes(raw) && planText.includes(bare) ? bare : raw, text: null };
}

/** Gives true when `file` is a suite file: one of `suitePaths`, or a name of the form `ab-v3-<engine>-<n>.test.mjs`. */
const isSuiteFile = (file, suitePaths) => suitePaths.includes(file) || /(^|\/)ab-v3-(claude|codex)-\d+\.test\.mjs$/.test(file);

/**
 * The exact-name rule of a `wording-only` verdict: gives the first backticked name of `planQuote` that is in `testText`
 * (the whole failing test file, not only the quoted line: a test can keep the name in a constant on another line) and not
 * in `otherQuote` (the code or result line) as a whole name (hasWholeName()), or null. So `npm run check-extra` and
 * `npm run check:fix` do not keep `npm run check`. Example: plan ``Run `npm run check` first.``,
 * a test file that checks `npm run check` and a result ``Run `npm run verify` first.`` give `npm run check`.
 */
function changedName(planQuote, testText, otherQuote) {
  const names = [...String(planQuote).matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter(Boolean);
  return names.find((n) => String(testText).includes(n) && !hasWholeName(String(otherQuote), n)) ?? null;
}

/**
 * Gives true when `text` holds `name` as a whole name: no letter, digit, `_` or `-` right before or after it, and no `.`,
 * `:` or `/` right before or after it that has a letter, digit, `_` or `-` on its other side. So `npm run check:fix`,
 * `check.mjs` and `a/check` do not hold `check`, but ``Run `check`.`` and `check: done` do.
 */
function hasWholeName(text, name) {
  const part = /[\w-]/, joint = /[.:/]/;
  for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
    const end = at + name.length;
    const before = at > 0 ? text[at - 1] : '', after = text[end] ?? '';
    const joinedBefore = joint.test(before) && part.test(at > 1 ? text[at - 2] : '');
    const joinedAfter = joint.test(after) && part.test(text[end + 1] ?? '');
    if (!part.test(before) && !part.test(after) && !joinedBefore && !joinedAfter) return true;
  }
  return false;
}

/**
 * Checks the evidence of one wording check answer item of one result. `wording-only` counts only when `file` is a
 * normalized relative path (not absolute, no empty, `.` or `..` segment; a dot folder such as `.github/` is fine) whose real path is below the real
 * path of `resultRoot` (the `r<k>/` folder of the item's result) and is not a suite file; `testQuote` is a quote
 * (quoteIn()) of `testText`; `planQuote` a quote of `planText`; `resultQuote` a quote of that result file; and no
 * backticked name of `planQuote` that is in `testText` is missing from `resultQuote` (changedName()). A path that fails
 * is `unsure` and no file is read. `real` stays `real`. Else `unsure`. Gives `{ result, reason, resultQuote }`.
 */
export function checkWording({ item, planText, testText, resultRoot, suitePaths = [] }) {
  const t = (v) => String(v ?? '').trim();
  const planQuote = t(item.planQuote), testQuote = t(item.testQuote), resultQuote = t(item.resultQuote), file = t(item.file);
  const unsure = (reason) => ({ result: 'unsure', reason, resultQuote });
  if (item.verdict === 'real') return { result: 'real', reason: '', resultQuote };
  if (item.verdict !== 'wording-only') return unsure(`unknown verdict ${item.verdict}`);
  // a dot folder such as `.claude/scripts/` or `.github/` is a normal result path; `./x` and `../x` fail the checks below
  if (!file || path.posix.isAbsolute(file) || path.posix.normalize(file) !== file
    || file.split('/').some((s) => s === '' || s === '.' || s === '..')) return unsure(`file ${file}`);
  if (isSuiteFile(file, suitePaths)) return unsure('no result file');
  const p = path.join(resultRoot, file);
  let isFile = false;
  try { isFile = statSync(p).isFile(); } catch { isFile = false; }
  if (!isFile || !below(resultRoot, p)) return unsure(`file ${file}`);
  if (!quoteIn(testQuote, testText)) return unsure('test quote not in the test file');
  if (!quoteIn(planQuote, planText)) return unsure('plan quote not in plan.md');
  if (!quoteIn(resultQuote, readText(p))) return unsure(`result quote not in ${file}`);
  const changed = changedName(planQuote, testText, resultQuote);
  return changed ? unsure(`exact name changed: ${changed}`) : { result: 'wording-only', reason: '', resultQuote };
}

/**
 * Triages the failures of the suite `suite` on the merge commit `merge` with the other provider, once per failure set:
 * no failure starts no session; a done `judge/v3/<suite>-triage/metrics.json` with the same `merge`, `suiteHash`,
 * `failuresHash` and `promptHash` (the sha256 of triagePrompt()) is reused. A new temp folder outside the sandbox gets
 * `plan.md`, `failures.json` (`index` from 1, file, name, line, the first 20 comment lines), `tests/` (the suite) and
 * `code/` (extractTree() of the merge commit, with the ticket's submodules). The answer (`triage` schema, cap
 * TRIAGE_MINUTES) must pass checkShape() and checkCoverage() over the indexes; each item gets checkEvidence().
 * `metrics.json` also holds `promptHash` and `tree` (the temp folder path). Gives `{ status, exitCode, signal, reused,
 * engine, verdicts, metrics }` (`verdicts`: `[{ file, name, result, reason, why, codeQuote }]`).
 */
export async function triageFailures({ dir, repo, ticket, suite, failures, planText, suiteHash, baseDir, model = null, codexModel = null, codexEffort = null,
  others = [], env = process.env, quota = quotaCheck, codex = 'codex', claude = 'claude', realHome = os.homedir(), quotaEveryMs = 300000, run = defaultRun, deps = {} }) {
  const engine = suite === 'claude' ? 'codex' : 'claude';
  if (!failures.length) return { status: 'done', exitCode: 0, signal: null, reused: false, engine, verdicts: [], metrics: null };
  const stageRel = `judge/v3/${suite}-triage`;
  const list = failures.map((f, i) => ({ index: i + 1, file: f.file, name: f.name, line: f.line, comments: (f.comments ?? []).slice(0, 20) }));
  const listText = JSON.stringify(list, null, 2) + '\n';
  const failuresHash = sha(listText);
  const testsDir = path.join(dir, 'judge', 'v3', suite, 'tests');
  const suitePaths = listFiles(testsDir);
  const verdictsOf = (answer) => answer.items.map((a) => {
    const f = list.find((x) => x.index === a.index);
    const ev = checkEvidence({ item: a, planText, testText: readText(path.join(testsDir, f.file)), merge: ticket.merge, repo, baseDir, suitePaths, run });
    return { file: f.file, name: f.name, result: ev.result, reason: ev.reason, why: String(a.why ?? ''), codeQuote: String(a.codeQuote ?? '').trim() };
  });
  const prompt = triagePrompt();
  const promptHash = sha(prompt);
  const old = readJson(path.join(stageOf(dir, stageRel), 'metrics.json'));
  const oldAnswer = readJson(path.join(stageOf(dir, stageRel), 'answer.json'));
  if (old?.status === 'done' && old.merge === ticket.merge && old.suiteHash === suiteHash && old.failuresHash === failuresHash && old.promptHash === promptHash
    && oldAnswer) {
    return { status: 'done', exitCode: 0, signal: null, reused: true, engine, verdicts: verdictsOf(oldAnswer), metrics: old };
  }
  const stageDir = freshStage(dir, stageRel);
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'ab-v3-'));
  try {
    writeFileSync(path.join(tmp, 'plan.md'), planText);
    writeFileSync(path.join(tmp, 'failures.json'), listText);
    cpSync(testsDir, path.join(tmp, 'tests'), { recursive: true });
    extractTree({ repo, commit: ticket.merge, into: path.join(tmp, 'code'), run, excludes: [...BLIND_EXCLUDES, ...(ticket.submodules ?? []).map((s) => s.path)],
      submodules: ticket.submodules ?? [] });
    const s = await v3Session({ stageDir, stageRel, cwd: tmp, engine, prompt, schemaName: 'triage', cap: TRIAGE_MINUTES, dir, repo, ticket, env, quota,
      quotaEveryMs, claude, codex, model, codexModel, codexEffort, realHome, others, runCodexFn: deps.runCodex ?? runCodex });
    let status = s.status;
    if (status === 'done') {
      const errors = s.answer ? checkShape(s.answer, 'triage') : ['no answer'];
      if (errors.length) status = `failed: bad answer (${errors.slice(0, 3).join('; ')})`;
      else {
        const c = checkCoverage(s.answer, 'triage', list.map((x) => x.index));
        if (!coverageOk(c)) status = `failed: bad answer (${coverageText(c)})`;
      }
    }
    const verdicts = status === 'done' ? verdictsOf(s.answer) : [];
    const needles = stageNeedles({ repo, pr: ticket.pr, sandbox: dir, name: stageRel, others, tree: tmp });
    const m = v3Metrics({ ticket, engine, s, status, needles, model: engine === 'codex' ? codexModel : model,
      extra: { stage: 'triage', suite, merge: ticket.merge, suiteHash, failuresHash, promptHash, verdicts, tree: tmp } });
    writeMetrics(path.join(stageDir, 'metrics.json'), m);
    return { status, exitCode: exitCodeOf(status, s.signal ?? null), signal: s.signal ?? null, reused: false, engine, verdicts, metrics: m };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Checks the result failures of the suite `suite` that can be wording with the other provider, once per failure set.
 * `failures`: `[{ result, file, name, line, comments }]` (`result`: the label `r<k>`); `results`: `[{ label, variant,
 * runDir, resultCommit }]`. No failure starts no session. The stage is `judge/v3/<suite>-wording`. A temp folder outside
 * the sandbox gets `plan.md`, `failures.json` (`index` from 1, result, file, name, line, the first 20 comment lines),
 * `tests/` (the suite) and one folder `r<k>/` per result (extractTree() of its result commit from `<runDir>/tree`, with the
 * blind excludes; the run tree holds the ticket's submodules as plain files, so they stay). A done stage with an `answer.json` and the same `merge`, `suiteHash`, `failuresHash`, `promptHash` (the
 * sha256 of wordingPrompt()) and `results` (label, variant, resultCommit) is reused: the results are extracted again and
 * each old item gets checkWording() again. Else the answer (`wording` schema, cap WORDING_MINUTES) must pass checkShape()
 * and checkCoverage() over the indexes; each item gets checkWording() with the `r<k>/` folder of its result.
 * `metrics.json` holds `stage: 'wording'`, `results` (the `r<k>` → variant map) and `tree`. The temp folder is removed in
 * every case. Gives `{ status, exitCode, signal, reused, engine, verdicts, metrics }` (`verdicts`: `[{ file, name, label,
 * result, reason, why, resultQuote }]`).
 */
export async function checkWordingFailures({ dir, repo, ticket, suite, failures, results = [], planText, suiteHash, model = null, codexModel = null,
  codexEffort = null, others = [], env = process.env, quota = quotaCheck, codex = 'codex', claude = 'claude', realHome = os.homedir(),
  quotaEveryMs = 300000, run = defaultRun, deps = {} }) {
  const engine = suite === 'claude' ? 'codex' : 'claude';
  if (!failures.length) return { status: 'done', exitCode: 0, signal: null, reused: false, engine, verdicts: [], metrics: null };
  const stageRel = `judge/v3/${suite}-wording`;
  const list = failures.map((f, i) => ({ index: i + 1, result: f.result, file: f.file, name: f.name, line: f.line, comments: (f.comments ?? []).slice(0, 20) }));
  const listText = JSON.stringify(list, null, 2) + '\n';
  const failuresHash = sha(listText);
  const resultsRec = results.map((r) => ({ label: r.label, variant: r.variant, resultCommit: r.resultCommit }));
  const testsDir = path.join(dir, 'judge', 'v3', suite, 'tests');
  const suitePaths = listFiles(testsDir);
  const prompt = wordingPrompt();
  const promptHash = sha(prompt);
  const extractResults = (tmp) => {
    const used = new Set(list.map((x) => x.result));
    for (const r of results.filter((x) => used.has(x.label))) {
      // the run tree holds the ticket's submodules as plain files (prepare writes them), so they stay in the extract
      extractTree({ repo: path.join(r.runDir, 'tree'), commit: r.resultCommit, into: path.join(tmp, r.label), run, excludes: BLIND_EXCLUDES });
    }
  };
  const verdictsOf = (answer, tmp) => answer.items.map((a) => {
    const f = list.find((x) => x.index === a.index);
    const ev = checkWording({ item: a, planText, testText: readText(path.join(testsDir, f.file)), resultRoot: path.join(tmp, f.result), suitePaths });
    return { file: f.file, name: f.name, label: f.result, result: ev.result, reason: ev.reason, why: String(a.why ?? ''), resultQuote: ev.resultQuote };
  });
  const old = readJson(path.join(stageOf(dir, stageRel), 'metrics.json'));
  const oldAnswer = readJson(path.join(stageOf(dir, stageRel), 'answer.json'));
  const reuse = old?.status === 'done' && old.merge === ticket.merge && old.suiteHash === suiteHash && old.failuresHash === failuresHash
    && old.promptHash === promptHash && JSON.stringify(old.results ?? null) === JSON.stringify(resultsRec) && Array.isArray(oldAnswer?.items);
  const stageDir = reuse ? null : freshStage(dir, stageRel);
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'ab-v3-'));
  try {
    if (reuse) {
      extractResults(tmp);
      return { status: 'done', exitCode: 0, signal: null, reused: true, engine, verdicts: verdictsOf(oldAnswer, tmp), metrics: old };
    }
    writeFileSync(path.join(tmp, 'plan.md'), planText);
    writeFileSync(path.join(tmp, 'failures.json'), listText);
    cpSync(testsDir, path.join(tmp, 'tests'), { recursive: true });
    extractResults(tmp);
    const s = await v3Session({ stageDir, stageRel, cwd: tmp, engine, prompt, schemaName: 'wording', cap: WORDING_MINUTES, dir, repo, ticket, env, quota,
      quotaEveryMs, claude, codex, model, codexModel, codexEffort, realHome, others, runCodexFn: deps.runCodex ?? runCodex });
    let status = s.status;
    if (status === 'done') {
      const errors = s.answer ? checkShape(s.answer, 'wording') : ['no answer'];
      if (errors.length) status = `failed: bad answer (${errors.slice(0, 3).join('; ')})`;
      else {
        const c = checkCoverage(s.answer, 'wording', list.map((x) => x.index));
        if (!coverageOk(c)) status = `failed: bad answer (${coverageText(c)})`;
      }
    }
    const verdicts = status === 'done' ? verdictsOf(s.answer, tmp) : [];
    const needles = stageNeedles({ repo, pr: ticket.pr, sandbox: dir, name: stageRel, others, tree: tmp });
    const m = v3Metrics({ ticket, engine, s, status, needles, model: engine === 'codex' ? codexModel : model,
      extra: { stage: 'wording', suite, merge: ticket.merge, suiteHash, failuresHash, promptHash, results: resultsRec, verdicts, tree: tmp } });
    writeMetrics(path.join(stageDir, 'metrics.json'), m);
    return { status, exitCode: exitCodeOf(status, s.signal ?? null), signal: s.signal ?? null, reused: false, engine, verdicts, metrics: m };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Builds the kept set of one suite from its base run, its merge run (`items` of runSuites()) and the triage `verdicts`.
 * Kept: each test that passed on the merge commit, plus each `a-defect` test or `<load>` unit; `kind` is `regression` when
 * it passed on the base run, `unknown` when its base file was unjudged, else `new`. Dropped (with `reason`): `bad-test`,
 * `unsure`, `wording only` (a counted `wording-only` verdict: `source: 'triage'`, `why` = the triage why plus `code: <first
 * 120 characters of codeQuote>`), `duplicate name`, `skipped on merge`, `unjudged on merge` (the whole file, name `<file>`).
 * Gives `{ kept, dropped }`.
 */
export function keptSet({ base, merge, verdicts = [] }) {
  const baseOf = new Map((base ?? []).map((it) => [it.file, it]));
  const verdictOf = (file, name) => verdicts.find((v) => v.file === file && v.name === name) ?? null;
  const kindOf = (file, name) => {
    const b = baseOf.get(file);
    if (!b || !b.judged) return 'unknown';
    if (name === '<load>') return b.loaded && !b.failures.length ? 'regression' : 'new';
    return b.loaded && b.passes.includes(name) && !b.skipped.includes(name) ? 'regression' : 'new';
  };
  const kept = [], dropped = [];
  const failed = (file, name) => {
    const v = verdictOf(file, name);
    if (v?.result === 'a-defect') kept.push({ file, name, kind: kindOf(file, name), aDefect: true });
    else if (v?.result === 'wording-only') {
      dropped.push({ file, name, reason: 'wording only', source: 'triage', why: `${v.why}${v.why ? '; ' : ''}code: ${String(v.codeQuote ?? '').slice(0, 120)}` });
    } else dropped.push({ file, name, reason: v?.result === 'bad-test' ? 'bad-test' : 'unsure', why: v ? (v.reason || v.why) : 'no triage verdict' });
  };
  for (const it of merge ?? []) {
    if (!it.judged) { dropped.push({ file: it.file, name: '<file>', reason: 'unjudged on merge', why: it.line }); continue; }
    if (!it.loaded) { failed(it.file, '<load>'); continue; }
    const n = namesOf(it);
    for (const name of n.dup) dropped.push({ file: it.file, name, reason: 'duplicate name', why: '' });
    for (const name of n.skip) dropped.push({ file: it.file, name, reason: 'skipped on merge', why: '' });
    for (const name of n.pass) kept.push({ file: it.file, name, kind: kindOf(it.file, name), aDefect: false });
    for (const f of n.fail) failed(it.file, f.name);
  }
  return { kept, dropped };
}

/**
 * Gives the missing names of one shape failure: the export, function, constructor or module names of its error text. The
 * Node forms, plus the TypeScript forms of ts-jest (`has no exported member '<x>'`, `has no exported member named '<x>'`,
 * `(0 , _<m>.<x>) is not a function`) and Vite (`"<x>" is not exported by`, `Failed to resolve import "<m>"`).
 */
function missingNames(failure) {
  const text = [failure?.line ?? '', ...(failure?.comments ?? [])].join('\n');
  const out = [];
  for (const m of text.matchAll(/does not provide an export named '([^']+)'/g)) out.push({ kind: 'name', x: m[1] });
  for (const m of text.matchAll(/has no exported member (?:named )?'([^']+)'/g)) out.push({ kind: 'name', x: m[1] });
  for (const m of text.matchAll(/"([^"]+)" is not exported by/g)) out.push({ kind: 'name', x: m[1] });
  for (const m of text.matchAll(/\(0\s*,\s*([\w$.]+)\) is not a (?:function|constructor)/g)) out.push({ kind: 'name', x: m[1].split('.').pop() });
  for (const m of text.matchAll(/([\w$.]+) is not a (?:function|constructor)/g)) out.push({ kind: 'name', x: m[1].split('.').pop() });
  for (const m of text.matchAll(/Cannot find (?:module|package) '([^']+)'/g)) out.push({ kind: 'module', x: m[1] });
  for (const m of text.matchAll(/Failed to resolve import "([^"]+)"/g)) out.push({ kind: 'module', x: m[1] });
  return out;
}

/** The file endings that a module path with no extension can have (TypeScript and JavaScript, also an index file). */
const MODULE_ENDINGS = ['.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.tsx'];
/** The JavaScript and TypeScript file extensions: a module path with one of them is a full file path, with no ending to add. */
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.json']);

/**
 * The name-guess check: for each kept test (or `<load>` unit) that fails on a result with a `shape` class (classify()), the
 * missing name is read from its error line and comment lines; a module path inside a result copy (`copies`: `{ <V>: copy
 * path }`) becomes its repo path, a relative module is resolved against the test file's folder. When that name is neither in
 * `planText` nor in `baseDir` (a file text or a file path), the test leaves the kept set for every result; for a whole-file
 * load failure every kept test of the file leaves. `kept`: `{ <suite>: { kept } }`; `runs`: `{ <V>: { <suite>: items } }`.
 * Gives `[{ suite, file, name, why }]`.
 */
export function nameGuesses({ kept, runs, planText, baseDir, copies = {}, run = defaultRun }) {
  const out = [];
  const seen = new Set();
  const known = new Map();
  const isKnown = (x) => {
    if (!known.has(x)) known.set(x, planText.includes(x) || inTree(run, baseDir, x, { paths: true }));
    return known.get(x);
  };
  let baseFiles = null;
  // a module path with no extension is known when the base has it with one of the TypeScript or JavaScript endings
  const isKnownModule = (x) => {
    if (isKnown(x)) return true;
    // a dotted name such as `orders.service` or `order.dto` has no JavaScript or TypeScript extension, so it also gets the endings
    if (CODE_EXTENSIONS.has(path.posix.extname(x))) return false;
    baseFiles ??= new Set(listFiles(baseDir));
    return MODULE_ENDINGS.some((e) => baseFiles.has(`${x}${e}`));
  };
  const add = (suite, file, name, why) => {
    const key = `${suite}\0${file}\0${name}`;
    if (!seen.has(key)) { seen.add(key); out.push({ suite, file, name, why }); }
  };
  for (const [v, bySuite] of Object.entries(runs)) {
    const roots = [...new Set([].concat(copies[v] ?? []).flatMap((p) => [p, real(p)]))];
    for (const [suite, items] of Object.entries(bySuite ?? {})) {
      const keptHere = kept[suite]?.kept ?? [];
      for (const it of items ?? []) {
        if (!it.judged) continue;
        const ofFile = keptHere.filter((k) => k.file === it.file);
        if (!ofFile.length) continue;
        for (const f of it.failures) {
          if (classify(f) !== 'shape') continue;
          const whole = !it.loaded || f.beforeFirstTest;
          const targets = whole ? ofFile : ofFile.filter((k) => k.name === f.name);
          if (!targets.length) continue;
          for (const { kind, x } of missingNames(f)) {
            let name = x;
            if (kind === 'module') {
              // a file URL first, so a URL inside a result copy also becomes its repo path
              if (name.startsWith('file://')) name = name.replace(/^file:\/\//, '');
              const root = roots.find((r) => name.startsWith(`${r}/`));
              if (root) name = name.slice(root.length + 1);
              else if (name.startsWith('.')) name = path.posix.normalize(path.posix.join(path.posix.dirname(it.file), name));
            }
            if (kind === 'module' ? isKnownModule(name) : isKnown(name)) continue;
            for (const k of targets) add(suite, it.file, k.name, `${kind === 'module' ? 'module' : 'name'} not in plan: ${name}`);
          }
        }
      }
    }
  }
  return out;
}

/** Gives true when the result passes the kept unit `k` in its parsed suite item `it` (a loaded, judged item). */
function passesUnit(k, it) {
  if (k.name === '<load>') return it.loaded && !it.failures.length;
  if (!it.loaded || it.skipped.includes(k.name) || it.failures.some((f) => f.name === k.name)) return false;
  return it.passes.includes(k.name);
}

/**
 * Gives the failures of one result (`items`: `{ <suite>: items }` of runSuites()) that can be wording, per suite: a named
 * failure (not `beforeFirstTest`) in a loaded, judged file, of a kept test that is not an `aDefect` unit, whose classify()
 * class is not `shape`, and that is the only failure of its name in its file (a second failure of the same name, for
 * example a shape error, could be a real fail that one wording verdict must not hide). Each path of `roots` (the result
 * copy and its real path, also in its URL-encoded form, for example `/tmp/my%20work/B-copy` of a file URL) in the line and
 * the comment lines becomes `<result>`. Gives `{ <suite>: [{ file, name, line, comments }] }`.
 */
export function wordingCandidates({ kept, items, roots = [] }) {
  const forms = (p) => [p, pathToFileURL(p).pathname, encodeURI(p)];
  const paths = [...new Set(roots.filter(Boolean).flatMap(forms))].sort((a, b) => b.length - a.length);
  const hide = (text) => paths.reduce((t, p) => t.split(p).join('<result>'), String(text ?? ''));
  const out = {};
  for (const suite of ENGINES) {
    out[suite] = [];
    const keptHere = (kept[suite]?.kept ?? []).filter((k) => !k.aDefect && k.name !== '<load>');
    for (const it of items?.[suite] ?? []) {
      if (!it.judged || !it.loaded) continue;
      const named = it.failures.filter((f) => !f.beforeFirstTest);
      for (const f of named) {
        if (it.skipped.includes(f.name)) continue;
        if (named.filter((g) => g.name === f.name).length > 1) continue;
        if (!keptHere.some((k) => k.file === it.file && k.name === f.name) || classify(f) === 'shape') continue;
        out[suite].push({ file: it.file, name: f.name, line: hide(f.line), comments: (f.comments ?? []).map(hide) });
      }
    }
  }
  return out;
}

/**
 * The wording drops of one suite: a kept test that is not an `aDefect` unit leaves when at least one result of `runs`
 * (`{ <V>: { <suite>: items } }`) fails it (passesUnit() on a judged file) and every failing result has a counted
 * `wording-only` verdict for it (`verdicts` of checkWordingFailures(); `labelOf`: `{ <V>: 'r<k>' }`). Gives `[{ file, name,
 * why }]` (`why`: per counted verdict, the judge why plus `result r<k>: <first 120 characters of resultQuote>`).
 */
function wordingDrops({ suite, keptList, runs, labelOf, verdicts }) {
  const out = [];
  for (const k of keptList) {
    if (k.aDefect) continue;
    const counted = [];
    let failing = 0, ok = true;
    for (const [v, bySuite] of Object.entries(runs)) {
      const it = (bySuite?.[suite] ?? []).find((x) => x.file === k.file);
      if (!it || !it.judged || passesUnit(k, it)) continue;
      failing++;
      const label = labelOf[v];
      const hit = label ? verdicts.find((x) => x.label === label && x.file === k.file && x.name === k.name && x.result === 'wording-only') : null;
      if (!hit) { ok = false; break; }
      counted.push(hit);
    }
    if (!failing || !ok) continue;
    const why = counted.map((x) => `${x.why}${x.why ? '; ' : ''}result ${x.label}: ${String(x.resultQuote ?? '').slice(0, 120)}`).join(' | ');
    out.push({ file: k.file, name: k.name, why });
  }
  return out;
}

/**
 * Scores one result on the kept set `kept` (`{ <suite>: { kept, dropped, leak } }`) with its suite runs `runs` (`{ <suite>:
 * items }`): per suite the pass and fail of the kept names (a missing name in a loaded file, a SKIP or TODO name and every
 * name of a file that did not load are fails; a file that is unjudged or missing counts its names in `unjudged`), the
 * `new`, `regression` and `unknown` sums, `aDefects` (the failed a-defect units), `dropped` (the passes and fails on the
 * dropped tests, never in `rate`), `rate` (pass ÷ (pass + fail) of both suites, null when 0) and `failures`. Gives the
 * `quality3` value with `keptId`.
 */
export function scoreResult({ kept, runs, keptId }) {
  const q = { keptId, suites: {}, new: { pass: 0, fail: 0 }, regression: { pass: 0, fail: 0 }, unknown: { pass: 0, fail: 0 }, unjudged: 0, aDefects: 0,
    dropped: { pass: 0, fail: 0 }, rate: null, failures: [] };
  let pass = 0, fail = 0;
  for (const suite of ENGINES) {
    const ks = kept[suite] ?? { kept: [], dropped: [], leak: false };
    const byFile = new Map((runs?.[suite] ?? []).map((it) => [it.file, it]));
    const s = { pass: 0, fail: 0, unjudged: 0, kept: ks.kept.length, dropped: ks.dropped.length, leak: Boolean(ks.leak) };
    for (const k of ks.kept) {
      const it = byFile.get(k.file);
      if (!it || !it.judged) { s.unjudged++; continue; }
      const ok = passesUnit(k, it);
      s[ok ? 'pass' : 'fail']++;
      q[k.kind][ok ? 'pass' : 'fail']++;
      if (!ok) {
        if (k.aDefect) q.aDefects++;
        const f = it.failures.find((x) => x.name === k.name) ?? it.failures.find((x) => x.beforeFirstTest);
        const line = !it.loaded ? (f?.line || it.line) : it.skipped.includes(k.name) ? 'skipped' : f ? f.line : k.name === '<load>' ? 'a test failed' : 'missing';
        q.failures.push({ suite, file: k.file, name: k.name, line });
      }
    }
    for (const d of ks.dropped) {
      const it = byFile.get(d.file);
      if (!it || !it.judged) continue;
      if (d.name === '<file>') { q.dropped.pass += it.loaded ? it.passes.length : 0; q.dropped.fail += it.loaded ? it.failures.length : 1; continue; }
      q.dropped[passesUnit(d, it) ? 'pass' : 'fail']++;
    }
    q.suites[suite] = s;
    q.unjudged += s.unjudged;
    pass += s.pass;
    fail += s.fail;
  }
  q.rate = pass + fail ? pass / (pass + fail) : null;
  return q;
}

/** Gives the `keptId` of a kept set: the first 16 hex characters of the sha256 of its sorted lists and both suite hashes. */
export function keptIdOf(kept, suiteHashes) {
  const key = (x) => `${x.file}\0${x.name}`;
  const sorted = (l) => [...l].sort((a, b) => key(a).localeCompare(key(b)));
  const body = ENGINES.map((e) => ({ e, kept: sorted(kept[e]?.kept ?? []), dropped: sorted(kept[e]?.dropped ?? []), suiteHash: suiteHashes[e] ?? null }));
  return sha(JSON.stringify(body)).slice(0, 16);
}

/**
 * Writes `judge/v3/cost.json`: the usage of every writer, triage and wording stage folder of `judge/v3/` (`stage`:
 * `writer`, `triage` or `wording`; a triage or wording folder runs on the other engine than its suite; also the `.try-<k>`
 * folders, `try: true`, and a stage that did not end done): `{ claude: { total, cost, unmeasured }, codex: { total,
 * unmeasured }, activeMin, stages: [{ stage, engine, claude, codex, activeMin, try }] }`. A total that is not a number
 * stays `total: null`, never 0. A stage whose own engine has no usage, no total or an `unmeasured` Codex session adds 1
 * to `unmeasured` of that engine; the totals hold only the measured usage. Gives the value.
 * With `requirements` (a target ticket: judge3 makes its requirement list), the Codex stage `requirements` is added again
 * on every call: the `codex` usage of `judge/v2/requirements.json` once, plus each item of `judge/v2/requirements-tries.json`
 * (`try: true`), so a later call neither drops nor counts it twice.
 */
export function writeCost(dir, { requirements = false } = {}) {
  const v3 = path.join(dir, 'judge', 'v3');
  const cost = { claude: { total: 0, cost: 0, unmeasured: 0 }, codex: { total: 0, unmeasured: 0 }, activeMin: 0, stages: [] };
  let names = [];
  try { names = readdirSync(v3).sort(); } catch { names = []; }
  const num = (v) => (Number.isFinite(v) ? v : null);
  for (const name of names) {
    const m = name.match(/^(claude|codex)(-triage|-wording)?(\.try-\d+)?$/);
    if (!m) continue;
    const metrics = readJson(path.join(v3, name, 'metrics.json'));
    if (!metrics) continue;
    // the writer folder names its engine; a triage or wording folder names the suite, so its engine is the other one
    const engine = ENGINES.includes(metrics.engine) ? metrics.engine : m[2] ? ENGINES.find((e) => e !== m[1]) : m[1];
    const own = metrics[engine];
    if (!own || num(own.total) === null || own.unmeasured > 0) cost[engine].unmeasured++;
    const claude = metrics.claude ? { total: num(metrics.claude.total), cost: num(metrics.claude.cost) } : null;
    const codex = metrics.codex ? { total: num(metrics.codex.total) } : null;
    cost.stages.push({ stage: m[2] ? m[2].slice(1) : 'writer', folder: name, engine: metrics.engine ?? null, claude, codex, activeMin: metrics.activeMin ?? null,
      try: Boolean(m[3]) || metrics.status !== 'done' });
    cost.claude.total += claude?.total ?? 0;
    cost.claude.cost += claude?.cost ?? 0;
    cost.codex.total += codex?.total ?? 0;
    cost.activeMin += metrics.activeMin ?? 0;
  }
  if (requirements) {
    const v2 = path.join(dir, 'judge', 'v2');
    const tries = readJson(path.join(v2, 'requirements-tries.json'));
    const done = readJson(path.join(v2, 'requirements.json'));
    const reqStages = [
      ...(Array.isArray(tries) ? tries : []).map((t) => ({ folder: t.folder ?? null, usage: t.codex ?? null, try: true })),
      ...(done?.items?.length ? [{ folder: 'judge/v2', usage: done.codex ?? null, try: false }] : []),
    ];
    for (const s of reqStages) {
      const total = num(s.usage?.total);
      if (total === null || s.usage?.unmeasured > 0) cost.codex.unmeasured++;
      cost.stages.push({ stage: 'requirements', folder: s.folder, engine: 'codex', claude: null, codex: s.usage ? { total } : null, activeMin: null, try: s.try });
      cost.codex.total += total ?? 0;
    }
  }
  cost.activeMin = Math.round(cost.activeMin * 10) / 10;
  cost.claude.cost = Math.round(cost.claude.cost * 100) / 100;
  writeJson(path.join(v3, 'cost.json'), cost);
  return cost;
}

const testCount = (text) => (String(text).match(/^\s*(?:test|it)\s*\(/gm) || []).length;
const tallyOf = (items) => {
  let pass = 0, fail = 0;
  for (const it of items ?? []) {
    if (!it.judged) continue;
    if (!it.loaded) { fail++; continue; }
    pass += it.passes.length;
    fail += it.failures.length;
  }
  return { pass, fail };
};

/**
 * Runs judge v3 on the sandbox `dir` for `variants` (default A, B and C1 to C4; `A` is always added): the quota check (exit
 * 3), the refusals (no sandbox, a target with no `acceptance` or no `jest-json` judge rule, an unknown variant, no
 * `judge/v2/requirements.json` of a claude-config ticket), the sandbox lock `judge3`, the refusals under the lock that free
 * it again (a missing result, no `plan.md` of the B run of defaultJudgeRun()), the 2 writers in parallel (writeSuite()),
 * the base extract `judge/v3/base-extract`, the base and merge copies (`judge/v3/base`, `judge/v3/merge`), runSuites() of
 * both suites on both, the 2 triages in parallel (triageFailures()), keptSet(), a result copy `judge/v3/<V>-copy` per
 * result (A: the merge run) with runSuites(), nameGuesses(), the wording check of each suite (checkWordingFailures() in
 * parallel, on the result failures that can be wording, the results labelled `r<k>`) and its drops (a kept test leaves
 * only when every result that fails it has a counted `wording-only` verdict), `kept.json` (with `keptId`, the leak of each
 * suite, the `triage` and `wording` records `{ failuresHash, tree }` or null, and the `writer` record `{ tree }`), `quality3` into each result's
 * `metrics.json`, and `cost.json`. The leak of a suite also counts a suspected leak of the requirement list. A failed
 * writer, triage or wording check gives exit 1 and writes no `kept.json` and no `quality3`; a stop ends the call with its
 * exit code.
 * A target ticket (`ticket.json` `target`) reads its target from the targets file of the harness root `root`. With no
 * `judge/v2/requirements.json`, makeRequirements() makes the list first (a failed list ends the call with exit 1, a stop
 * with its code); a suspected leak of the list marks both suites. The base and merge copies get the target setup and the
 * base `.claude/bootstrap.json` (a failed setup ends the call with exit 1 before any suite run); each result copy gets
 * prepareTargetCopy() (home `judge/v3/<V>-setup/setup-home`; a failed setup makes the kept names of that result
 * unjudged); the suites run by the judge rules of the target; every session denies and scans `target.deny`.
 * `deps` can replace `run`, `runHidden`, `runCodex`, `runSetup`, `otherWorktrees` and `quotaEveryMs`. A refused call throws
 * an error with `refused` true. Gives `{ exitCode, lines }`.
 */
export async function judge3({ dir, repo, env = process.env, variants = null, model = null, codexModel = null, codexEffort = null, quota = quotaCheck,
  codex = 'codex', claude = 'claude', realHome = os.homedir(), log = () => {}, root = null, deps = {} }) {
  const run = deps.run ?? defaultRun;
  const quotaEveryMs = deps.quotaEveryMs ?? 300000;
  const runHiddenFn = deps.runHidden ?? runHidden;
  const lines = [];
  const say = (l) => { lines.push(l); log(l); };
  const first = await quota({ port: env.DASH_PORT });
  if (!first.go) { say(`stopped: quota (${first.reason ?? 'no go'})`); return { exitCode: 3, lines }; }
  const ticket = readJson(path.join(dir, 'ticket.json'));
  if (!ticket) throw refuse(`no sandbox in ${dir}: run prepare first`);
  let target = null;
  if (ticket.target) {
    try { target = targetOf(root, ticket.target); } catch (e) { throw refuse(e.message); }
    if (!target.acceptance) throw refuse(`targets.json: ${ticket.target}.acceptance is missing: judge3 needs it`);
    if (!acceptanceRules(target).length) throw refuse(`targets.json: ${ticket.target}.judge has no rule with the format ${ACCEPTANCE_FORMAT}: judge3 needs one`);
  }
  const asked = variants ?? JUDGE2_VARIANTS;
  const unknown = asked.filter((v) => !JUDGE2_VARIANTS.includes(v));
  if (unknown.length) throw refuse(`unknown variant: ${unknown.join(', ')} (use ${JUDGE2_VARIANTS.join(', ')})`);
  const list = JUDGE2_VARIANTS.filter((v) => v === 'A' || asked.includes(v));
  const reqFile = path.join(dir, 'judge', 'v2', 'requirements.json');
  let req = readJson(reqFile);
  if (!target && !req?.items?.length) throw refuse('no judge/v2/requirements.json: run judge2 first');
  try { takeLock(dir, 'judge3'); } catch (e) { throw refuse(e.message); }
  let others;
  // the results and the plan are picked under the lock (no implementer can finish in between), and a refusal comes
  // before judge/v3/ exists, so a call with no result or no plan does not block the implementers
  const aMetrics = path.join(dir, 'runs', 'a-1', 'metrics.json');
  let runs, planText;
  try {
    runs = resultRuns(dir);
    const missing = list.filter((v) => (v === 'A' ? !existsSync(aMetrics) : !runs[v]));
    if (missing.length) throw refuse(missing.map((v) => `${v}: no result`).join(', '));
    const k = defaultJudgeRun(dir);
    planText = k ? readText(path.join(dir, 'runs', `b-${k}`, 'plan.md')) : '';
    if (!planText) throw refuse('no B run with the status done and a plan.md: run run-b --plan first');
    // the deny paths of a target reach every session (deny rules and leak needles)
    others = [...(deps.otherWorktrees ?? otherWorktrees)(repo), ...(target?.deny ?? [])];
  } catch (e) {
    freeLock(dir);
    throw e;
  }
  if (target && !req?.items?.length) {
    // the requirement list of a target ticket: judge v2 does not run on a target; a try that is not done keeps its
    // evidence in judge/v2/ and ends the call before judge/v3/ exists
    let r;
    try {
      r = await makeRequirements({ dir, repo, env, quota, codex, codexModel, effort: codexEffort, realHome, quotaEveryMs, run,
        runCodexFn: deps.runCodex ?? runCodex, others });
    } catch (e) {
      freeLock(dir);
      throw e;
    }
    say(`requirements: ${r.status === 'done' ? `${r.items.length} items, ${tokText(r.usage?.total)} codex tokens` : r.status}`);
    if (r.status !== 'done') {
      freeLock(dir);
      return { exitCode: isStop(r.status) ? r.exitCode : Math.max(1, r.exitCode || 1), lines };
    }
    req = readJson(reqFile);
  }
  const reqLeak = Boolean(target && req?.leak?.suspect);
  if (reqLeak) say('requirements: leak suspected');
  const v3 = path.join(dir, 'judge', 'v3');
  let stagesRan = false;
  try {
    mkdirSync(v3, { recursive: true });
    const common = { dir, repo, ticket, planText, model, codexModel, codexEffort, others, target, env, quota, codex, claude, realHome, quotaEveryMs, run, deps };
    stagesRan = true;
    // a throw of one stage becomes its failed result, so Promise.all() waits for the other session before the lock is freed
    const settled = (fn, fallback) => Promise.resolve().then(fn).catch((e) => ({ status: `failed: setup ${e.message}`, exitCode: 1, signal: null, reused: false,
      metrics: null, ...fallback }));
    const writers = await Promise.all(ENGINES.map((engine) => settled(() => writeSuite({ ...common, engine, requirements: req.items }), { files: [], answer: null })));
    let exitCode = 0;
    ENGINES.forEach((engine, i) => {
      const w = writers[i];
      if (w.status !== 'done') {
        say(`writer ${engine}: ${w.status}`);
        if (loginChanged(w.status)) say(LOGIN_HINT);
        exitCode = Math.max(exitCode, w.exitCode || 1);
        return;
      }
      const files = w.answer?.files ?? [];
      const untestable = (w.answer?.untestable ?? w.metrics.untestable ?? []).map((u) => u.id);
      const tokens = engine === 'claude' ? w.metrics.claude?.total : w.metrics.codex?.total;
      say(`writer ${engine}: ${w.files.length} files, ${files.reduce((n, f) => n + testCount(f.text), 0)} tests, ${untestable.length} untestable`
        + `${untestable.length ? ` (${untestable.join(', ')})` : ''}, ${tokText(tokens)} tokens${w.reused ? ', reused' : ''}${w.metrics.leak?.suspect ? ', leak suspected' : ''}`);
    });
    if (exitCode) return { exitCode, lines };

    const excludes = [...BLIND_EXCLUDES, ...(ticket.submodules ?? []).map((s) => s.path)];
    const baseDir = path.join(v3, 'base-extract');
    removeBelow(dir, baseDir);
    extractTree({ repo, commit: ticket.base, into: baseDir, run, excludes, submodules: ticket.submodules ?? [] });
    const suiteHashes = Object.fromEntries(ENGINES.map((e) => [e, suiteHashOf(path.join(v3, e, 'tests'))]));
    const runOn = (copy, tag) => {
      const out = {};
      for (const engine of ENGINES) {
        const r = runSuites({ copy, engine, files: suiteFiles(dir, engine), srcDir: path.join(v3, engine, 'tests'), outDir: path.join(v3, `${tag}-tap`, engine),
          repo, env, run, runHiddenFn, target });
        if (r.status !== 'done') return { status: r.status, items: null };
        out[engine] = r.items;
      }
      return { status: 'done', items: out };
    };
    const stopOf = (res) => Object.assign(new Error('setup stopped: signal'), { status: 'stopped: signal', signal: res.signal });
    const setupFn = deps.runSetup ? { setup: deps.runSetup } : {};
    const copyOf = async (merge, name) => {
      const c = await makeMergeCopy({ dir, repo, merge, submodules: ticket.submodules ?? [], target, env, run, name, ...setupFn,
        bootstrapFrom: target ? ticket.base : null });
      if (c.setup?.signal) throw stopOf(c.setup);
      if (!c.ok) say(`judge3 setup failed: ${name} ${c.setup?.cmd ?? '?'} exit ${c.setup?.code ?? '?'}`);
      return c;
    };
    // both copies before any suite run: a failed setup of either ends judge3 before a run or a triage
    const baseCopy = await copyOf(ticket.base, 'v3/base');
    if (!baseCopy.ok) return { exitCode: 1, lines };
    const mergeCopy = await copyOf(ticket.merge, 'v3/merge');
    if (!mergeCopy.ok) return { exitCode: 1, lines };
    const baseRun = runOn(baseCopy.copy, 'base');
    if (baseRun.status !== 'done') { say(`base: ${baseRun.status}`); return { exitCode: 1, lines }; }
    say(`base: ${ENGINES.map((e) => { const t = tallyOf(baseRun.items[e]); return `${e} ${t.pass} pass ${t.fail} fail`; }).join(', ')}`);
    const mergeRun = runOn(mergeCopy.copy, 'merge');
    if (mergeRun.status !== 'done') { say(`merge: ${mergeRun.status}`); return { exitCode: 1, lines }; }

    const triages = await Promise.all(ENGINES.map((suite) => settled(() => triageFailures({ ...common, suite, failures: triageItems(mergeRun.items[suite]),
      suiteHash: suiteHashes[suite], baseDir }), { engine: suite === 'claude' ? 'codex' : 'claude', verdicts: [] })));
    ENGINES.forEach((suite, i) => {
      const t = triages[i];
      if (t.status !== 'done') {
        say(`triage ${suite}: ${t.status}`);
        if (loginChanged(t.status)) say(LOGIN_HINT);
        exitCode = Math.max(exitCode, t.exitCode || 1);
      }
    });
    if (exitCode) return { exitCode, lines };

    const kept = {};
    ENGINES.forEach((suite, i) => {
      // the same sum as refreshV3Leak() of rescan.mjs: writer, triage (wording below) and the requirements leak
      const leak = Boolean(writers[i].metrics?.leak?.suspect || triages[i].metrics?.leak?.suspect || req?.leak?.suspect === true);
      kept[suite] = { leak, ...keptSet({ base: baseRun.items[suite], merge: mergeRun.items[suite], verdicts: triages[i].verdicts }) };
      const ks = kept[suite];
      const passed = ks.kept.filter((x) => !x.aDefect).length, aDef = ks.kept.filter((x) => x.aDefect).length;
      const bad = ks.dropped.filter((x) => x.reason === 'bad-test').length, other = ks.dropped.length - bad;
      say(`merge: ${suite} ${passed}/${passed + aDef + ks.dropped.filter((x) => ['bad-test', 'unsure'].includes(x.reason)).length} (${aDef} A defect, ${bad} bad test dropped`
        + `${other ? `, ${other} other dropped` : ''}${triages[i].reused ? ', triage reused' : ''})${leak ? ', leak suspected' : ''}`);
    });

    const resultRunsOf = { A: mergeRun.items };
    // both paths of each copy, taken while the copy exists (an error text can hold either)
    const copies = { A: [mergeCopy.copy, real(mergeCopy.copy)] };
    const metricsFile = { A: aMetrics };
    // the result failures that can be wording, taken while the copy exists (A: the merge run, where every kept
    // non-aDefect test passed, so it has none)
    const collected = {};
    for (const v of list) {
      if (v === 'A') continue;
      const res = runs[v];
      const copy = path.join(v3, `${v}-copy`);
      copies[v] = [copy];
      metricsFile[v] = path.join(res.runDir, 'metrics.json');
      try {
        removeBelow(dir, copy);
        makeResultCopy({ dir, runName: res.runName, resultCommit: res.resultCommit, into: copy, run });
        copies[v].push(real(copy));
        if (target) {
          const setupDir = path.join(v3, `${v}-setup`);
          const home = makeSetupHome(setupDir);
          let s;
          // a throw of the setup (for example the bootstrap checkout) is a failed setup too, so no older score stays current
          try { s = await prepareTargetCopy({ copy, target, env, home, log: path.join(setupDir, 'setup.log'), run, ...setupFn }); } catch (e) {
            if (e.refused || isStop(e.status)) throw e;
            s = { ok: false, cmd: e.message, code: null, signal: null };
          }
          if (s?.signal) throw stopOf(s);
          if (s && !s.ok) {
            // a result whose copy cannot be set up runs no suite: every kept name of it counts as unjudged
            say(`${v}: setup failed: ${s.cmd} exit ${s.code ?? '?'}`);
            resultRunsOf[v] = Object.fromEntries(ENGINES.map((e) => [e, []]));
            continue;
          }
        }
        const r = runOn(copy, v);
        if (r.status !== 'done') { say(`${v}: ${r.status}`); exitCode = Math.max(exitCode, 1); continue; }
        resultRunsOf[v] = r.items;
        collected[v] = wordingCandidates({ kept, items: r.items, roots: copies[v] });
      } catch (e) {
        if (e.refused || isStop(e.status)) throw e;
        say(`${v}: failed: ${e.message}`);
        exitCode = Math.max(exitCode, 1);
      } finally {
        removeBelow(dir, copy);
      }
    }

    const guesses = nameGuesses({ kept, runs: resultRunsOf, planText, baseDir, copies, run });
    for (const g of guesses) {
      const ks = kept[g.suite];
      const at = ks.kept.findIndex((x) => x.file === g.file && x.name === g.name);
      if (at < 0) continue;
      ks.kept.splice(at, 1);
      ks.dropped.push({ file: g.file, name: g.name, reason: 'name not in plan', why: g.why });
    }
    if (guesses.length) say(`name guesses: ${guesses.length} kept tests dropped (name not in plan)`);

    // the wording check: per suite, the collected failures of the tests that are still kept, labels r1, r2, … in the
    // list order for the results with such a failure (no variant name reaches the judge). A result that did not run can
    // fail a test for a real reason that nobody saw, so then no wording check runs and no test leaves by wording.
    const missingRuns = list.filter((v) => v !== 'A' && !resultRunsOf[v]);
    if (missingRuns.length) say(`wording: not checked (${missingRuns.join(', ')} did not run)`);
    const wordingIn = ENGINES.map((suite) => {
      const stillKept = (f) => kept[suite].kept.some((k) => k.file === f.file && k.name === f.name && !k.aDefect);
      const failures = [], results = [], labelOf = {};
      for (const v of missingRuns.length ? [] : list) {
        const mine = (collected[v]?.[suite] ?? []).filter(stillKept);
        if (!mine.length) continue;
        const label = `r${results.length + 1}`;
        labelOf[v] = label;
        results.push({ label, variant: v, runDir: runs[v].runDir, resultCommit: runs[v].resultCommit });
        for (const f of mine) failures.push({ result: label, ...f });
      }
      return { failures, results, labelOf };
    });
    const wordings = await Promise.all(ENGINES.map((suite, i) => settled(() => checkWordingFailures({ ...common, suite, failures: wordingIn[i].failures,
      results: wordingIn[i].results, suiteHash: suiteHashes[suite] }), { engine: suite === 'claude' ? 'codex' : 'claude', verdicts: [] })));
    let wordingExit = 0;
    ENGINES.forEach((suite, i) => {
      const w = wordings[i];
      if (w.status !== 'done') {
        say(`wording ${suite}: ${w.status}`);
        if (loginChanged(w.status)) say(LOGIN_HINT);
        wordingExit = Math.max(wordingExit, w.exitCode || 1);
        return;
      }
      if (!wordingIn[i].failures.length) return;
      const k = w.verdicts.filter((x) => x.result === 'wording-only').length;
      say(`wording ${suite}: ${w.verdicts.length} checked, ${k} wording only${w.reused ? ', reused' : ''}${w.metrics?.leak?.suspect ? ', leak suspected' : ''}`);
    });
    if (wordingExit) return { exitCode: Math.max(exitCode, wordingExit), lines };
    let wordingDropped = 0;
    ENGINES.forEach((suite, i) => {
      const ks = kept[suite];
      for (const d of wordingDrops({ suite, keptList: ks.kept, runs: resultRunsOf, labelOf: wordingIn[i].labelOf, verdicts: wordings[i].verdicts })) {
        const at = ks.kept.findIndex((x) => x.file === d.file && x.name === d.name);
        if (at < 0) continue;
        ks.kept.splice(at, 1);
        ks.dropped.push({ file: d.file, name: d.name, reason: 'wording only', source: 'wording', why: d.why });
        wordingDropped++;
      }
      ks.leak = Boolean(ks.leak || wordings[i].metrics?.leak?.suspect);
      // `tree` (the temp folder of the session) names the one stage that the kept set used: a later session with the same
      // failures (a new prompt or new results) has another tree
      const record = (m) => (m ? { failuresHash: m.failuresHash ?? null, tree: m.tree ?? null } : null);
      ks.triage = record(triages[i].metrics);
      ks.wording = record(wordings[i].metrics);
      // the writer session of the suite: a later writer with the same suiteHash (byte-equal tests) has another tree
      ks.writer = { tree: writers[i].metrics?.tree ?? null };
    });
    if (wordingDropped) say(`wording drops: ${wordingDropped} kept tests dropped (wording only)`);
    const keptId = keptIdOf(kept, suiteHashes);
    writeJson(path.join(v3, 'kept.json'), { keptId, merge: ticket.merge, suites: kept });

    for (const v of list) {
      if (!resultRunsOf[v]) {
        // a result with no run in this call (its copy failed, or a suite run did not end) keeps no older score: an older
        // `quality3` with the same keptId would show as current
        const old = readJson(metricsFile[v]);
        if (old?.quality3) {
          delete old.quality3;
          writeMetrics(metricsFile[v], old);
          say(`${v}: older quality3 removed (no run in this call)`);
        }
        continue;
      }
      const q = scoreResult({ kept, runs: resultRunsOf[v], keptId });
      const m = readJson(metricsFile[v]);
      if (!m) { say(`${v}: failed: no metrics.json`); exitCode = Math.max(exitCode, 1); continue; }
      m.quality3 = q;
      writeMetrics(metricsFile[v], m);
      const part = (e) => `${e} ${q.suites[e].pass}/${q.suites[e].pass + q.suites[e].fail}${q.suites[e].leak ? ' (leak suspected)' : ''}`;
      say(`${v}: ${ENGINES.map(part).join(' ')}${q.unjudged ? `, unjudged ${q.unjudged}` : ''}${q.dropped.pass + q.dropped.fail ? `, dropped tests ${q.dropped.pass} pass ${q.dropped.fail} fail` : ''}`);
    }
    return { exitCode, lines };
  } catch (e) {
    if (e.refused || !isStop(e.status)) throw e;
    return { exitCode: exitCodeOf(e.status, e.signal ?? null), lines };
  } finally {
    try {
      if (stagesRan) {
        const c = writeCost(dir, { requirements: Boolean(target) });
        const un = (u) => (u > 0 ? ` (${u} unmeasured)` : '');
        say(`judge v3 cost: claude ${tokText(c.claude.total)} $${c.claude.cost.toFixed(2)}${un(c.claude.unmeasured)}, codex ${tokText(c.codex.total)}${un(c.codex.unmeasured)}`);
      }
    } finally {
      freeLock(dir);
    }
  }
}
