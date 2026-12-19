// judge.mjs — the judge of the A/B test: the hidden tests of the merged PR on a copy of B's result, and one blind Codex
// review of the A and B diffs in a random order. Guide: docs/ab-test.md, "The judge".

import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GIT_OPTS, NO_DIFF_CMDS, defaultRun, isStripped, takeLock, freeLock, runSetup, writeSubmodule } from './sandbox.mjs';
import { BLIND_EXCLUDES, diffStat, writeMetrics } from './metrics.mjs';
import { quotaCheck } from './quota.mjs';
import { envOf, exitCodeOf, setupEnv } from './side-b.mjs';
import { runSession } from './session.mjs';
import { targetOf } from './targets.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** The JSON schema of the Codex answer. */
export const REVIEW_SCHEMA = path.join(HERE, 'review-schema.json');

/** The error texts that make a failed hidden test a shape failure (a load or name error), not a behaviour failure. */
export const SHAPE_PATTERNS = ['does not provide an export named', 'Cannot find module', 'ERR_MODULE_NOT_FOUND', 'is not a function', 'is not a constructor', 'Cannot read properties of undefined',
  'has no exported member', 'Failed to resolve import', 'is not exported by'];

/**
 * A TypeScript compile error (ts-jest): a shape failure too. It matches a line that starts with `error TS<n>` and the
 * ts-jest form `src/a.spec.ts:1:10 - error TS2305: ...`.
 */
const TS_ERROR = /(^|\s)error TS\d+/m;

/** The time cap (minutes) of one hidden test file: a B result that hangs must not hold the judge and the sandbox lock. */
export const HIDDEN_FILE_MINUTES = 30;

/** The fixed prompt of the blind review. */
export const REVIEW_PROMPT = `The folder holds ticket.md (a ticket) and two answers to it: diff-1.patch and diff-2.patch.
Review both diffs as two answers to the ticket. For each diff, list its defects: wrong or missing behaviour, bugs, broken
cases, missing tests of new behaviour. Give each defect a severity (high: the feature does not work or data is lost;
medium: a case does not work; low: a small defect) and the file. Do not list style notes. Then say which diff is the
better answer (diff1, diff2 or same) and why, in one or two sentences.
`;

/** An error for a refused judge call (the command gives exit 2 for it). */
const refuse = (msg) => Object.assign(new Error(msg), { refused: true });

/** Runs git with the fixed options; throws on a failure; gives stdout. */
const git = (run, args, opts = {}) => {
  const r = run('git', [...GIT_OPTS, ...args], opts);
  if (!r || r.error || r.status !== 0) throw new Error(`git ${args.slice(0, 4).join(' ')} failed: ${String(r?.stderr ?? r?.error?.message ?? '').trim()}`);
  return String(r.stdout ?? '');
};

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };

/**
 * Makes the judge copy of B run `n` of the sandbox `dir`: checks that `runs/b-<n>/metrics.json` has the status `done`
 * and a `resultCommit` (else throws), removes an old `judge/b-<n>` (only below `<dir>/judge/`), clones `runs/b-<n>/tree`
 * into it, checks out the result commit and takes back the stripped agent config from `origin/main` (the sandbox commit).
 * Gives `{ copy, resultCommit }`.
 */
export function makeJudgeCopy({ dir, n, run = defaultRun }) {
  const m = readJson(path.join(dir, 'runs', `b-${n}`, 'metrics.json'));
  if (!m) throw refuse(`b-${n} has no metrics.json`);
  if (m.status !== 'done') throw refuse(`b-${n} is not done (status ${m.status})`);
  if (!m.resultCommit) throw refuse(`b-${n} has no result commit`);
  const judgeRoot = path.join(dir, 'judge');
  mkdirSync(judgeRoot, { recursive: true });
  const copy = path.join(judgeRoot, `b-${n}`);
  if (existsSync(copy)) {
    const realRoot = realpathSync(judgeRoot), real = realpathSync(copy);
    if (!real.startsWith(realRoot + path.sep)) throw refuse(`not below the judge folder: ${real}`);
    rmSync(real, { recursive: true, force: true });
  }
  makeResultCopy({ dir, runName: `b-${n}`, resultCommit: m.resultCommit, into: copy, run });
  return { copy, resultCommit: m.resultCommit };
}

/**
 * Clones the run tree `<dir>/runs/<runName>/tree` into the new folder `into` and checks out `resultCommit` (detached).
 * With `restoreConfig` (default), it takes back the stripped agent config from `origin/main` (the sandbox commit), so the
 * app and its tests find `.claude/scripts/` and the bootstrap file; without it the copy keeps the stripped tree (a review
 * copy: no `CLAUDE.md`, no `.claude/settings.json`). Gives `into`.
 */
export function makeResultCopy({ dir, runName, resultCommit, into, run = defaultRun, restoreConfig = true }) {
  git(run, ['clone', '-q', path.join(dir, 'runs', runName, 'tree'), into]);
  git(run, ['-C', into, 'checkout', '-q', '--detach', resultCommit]);
  if (restoreConfig) {
    const stripped = git(run, ['-C', into, 'ls-tree', '-r', '--name-only', 'origin/main']).split('\n').filter(Boolean).filter(isStripped);
    for (let i = 0; i < stripped.length; i += 200) git(run, ['-C', into, 'checkout', 'origin/main', '--', ...stripped.slice(i, i + 200)]);
  }
  return into;
}

/**
 * Writes each hidden test file (`hidden`: repo paths) of the merge commit `merge` of `repo` into the judge copy `copy`, with
 * writeBelow(): a symlink of the result commit never takes a write out of the copy.
 */
export function writeHidden({ copy, repo, merge, hidden, run = defaultRun }) {
  for (const p of hidden || []) writeBelow(copy, p, git(run, ['-C', repo, 'show', `${merge}:${p}`]));
}

/** Tells if `p` exists as a name, also as a dangling symlink (lstat, not existsSync). */
const nameExists = (p) => { try { lstatSync(p); return true; } catch { return false; } };

/**
 * Writes `text` to the repo path `p` below the folder `root` and never through a symlink that leads out of `root`. It makes
 * the parent folders one at a time; each folder that exists must have its real path below the real path of `root`, else it
 * throws `not below the copy: <p>` and writes nothing. The error is a plain error, not a refusal: judge2 and judge3 fail
 * only the result with that path and go on with the other results. A symlink at the file path itself is removed first (the
 * link, not its target), so the file is written in its place. Example: a copy with `test -> /home/ana` refuses
 * `test/a.test.mjs`; a copy with `test -> tests` (inside the copy) writes `tests/a.test.mjs`. Gives the real path of the
 * written file.
 */
export function writeBelow(root, p, text) {
  const notBelow = () => new Error(`not below the copy: ${p}`);
  // realpathSync.native: the OS rule, as the write follows it (the JS realpathSync joins `link/..` as text)
  const realRoot = realpathSync.native(root);
  const parts = String(p).split('/');
  if (!p || path.isAbsolute(p) || parts.some((s) => s === '' || s === '.' || s === '..')) throw notBelow();
  let dir = realRoot;
  for (const part of parts.slice(0, -1)) {
    const next = path.join(dir, part);
    if (!nameExists(next)) mkdirSync(next);
    let real;
    try { real = realpathSync.native(next); } catch { throw notBelow(); }
    if (!real.startsWith(realRoot + path.sep)) throw notBelow();
    dir = real;
  }
  const file = path.join(dir, parts.at(-1));
  if (nameExists(file) && lstatSync(file).isSymbolicLink()) rmSync(file);
  writeFileSync(file, text);
  return file;
}

/** The hidden paths that run as test files; the other paths of a test folder (helpers, fixtures) are only written. */
export const RUNNABLE_TEST = /\.(test|selftest)\.mjs$/;

/** Gives the hidden paths that run as test files. Example: `test/a.test.mjs` runs, `test/helpers.mjs` does not. */
export const runnableHidden = (hidden) => (hidden || []).filter((p) => RUNNABLE_TEST.test(p));

/** Gives the TAP file name of a hidden test path: each `/` becomes `__`. */
export const tapName = (file) => `${file.split('/').join('__')}.tap`;

/**
 * Runs each hidden test file in turn through the test line of the main checkout: `node <repo>/.claude/scripts/check-slot.mjs
 * one --test-reporter=tap <file>` with the cwd `copy` and `CHECK_SLOT_NO_REMOTE=1`. Keeps each output in `<outDir>/<tapName>`.
 * A file that runs longer than `fileMinutes` gets SIGTERM (check-slot.mjs stops its test group) and the code 2 (unjudged).
 * The tests run B's code, so they get the env of side B (envOf(): a short allowlist, no tokens) with the fresh home
 * `<outDir>-home`, not the env of the harness. Gives `[{ file, code, text }]`.
 * With `rules` (the judge rules of a target), `files` is the whole hidden list: each file runs by its first judge rule
 * (judgeRule()) with the output file `<outDir>/<index>.json`, and the env has the target values (envOf() with `target`);
 * a file with no rule is a support file (`{ file, index, support: true }`, not run). Then it gives
 * `[{ file, index, code, text, result, line }]`.
 */
export function runHidden({ repo, copy, files, outDir, env = process.env, run = defaultRun, fileMinutes = HIDDEN_FILE_MINUTES, rules = null, target = null }) {
  mkdirSync(outDir, { recursive: true });
  const home = `${outDir}-home`;
  mkdirSync(home, { recursive: true });
  const testEnv = envOf({ env, home, mark: 'judge', target });
  const out = [];
  if (rules) {
    (files || []).forEach((file, index) => {
      // a null entry keeps the index of the files after it (the control run runs only some files)
      if (file == null) { out.push(null); return; }
      const rule = judgeRule(rules, file);
      if (!rule) out.push({ file, index, support: true });
      else out.push({ file, index, ...runRuleFile({ repo, copy, file, index, rule, outDir, env: testEnv, run, fileMinutes }) });
    });
    return out;
  }
  for (const file of files || []) {
    const r = run('node', [path.join(repo, '.claude', 'scripts', 'check-slot.mjs'), 'one', '--test-reporter=tap', file],
      { cwd: copy, env: testEnv, timeout: fileMinutes * 60000, killSignal: 'SIGTERM' });
    const timedOut = r?.error?.code === 'ETIMEDOUT';
    const text = `${r?.stdout ?? ''}${r?.stderr ? `\n${r.stderr}` : ''}${timedOut ? `\n[ab] stopped after ${fileMinutes} min` : ''}`;
    const code = timedOut ? 2 : r?.error ? null : (r?.status ?? null);
    writeFileSync(path.join(outDir, tapName(file)), text);
    out.push({ file, code, text });
  }
  return out;
}

const unquote = (v) => {
  const t = v.trim();
  if (t.length >= 2 && ((t[0] === "'" && t.at(-1) === "'") || (t[0] === '"' && t.at(-1) === '"'))) return t.slice(1, -1).replace(/''/g, "'");
  return t;
};

/**
 * Reads the TAP output `text` of one hidden test file (exit code `code`). Gives `{ judged, pass, fail, failures }`:
 * `judged` is false with no top-level plan line (`1..<n>`) or with exit code 2 (a test line error); `pass` and `fail` come
 * from the `# pass` and `# fail` lines; one failure `{ name, line, comments, beforeFirstTest }` per `not ok` line whose YAML
 * block has no `failureType: 'subtestsFailed'`. `line` is the quoted one-line `error:` value or the first text line after
 * `error: |-`; `comments` are the `# ` lines (no `# Subtest:`) after the previous test and before the `not ok` line.
 * `passes` holds the names of the `ok` lines at any indent, with the same YAML rule: an `ok` line of a suite (`type: 'suite'`)
 * and a skipped or todo test (`# SKIP`, `# TODO`) are left out.
 */
export function parseTap(text, code) {
  const lines = String(text ?? '').split('\n');
  const judged = code !== 2 && lines.some((l) => /^1\.\.\d+\s*$/.test(l));
  const count = (k) => { const m = String(text ?? '').match(new RegExp(`^# ${k} (\\d+)\\s*$`, 'm')); return m ? Number(m[1]) : 0; };
  const failures = [], passes = [];
  let pending = [], seenTest = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const c = l.match(/^\s*# (.*)$/);
    if (c && !/^Subtest: /.test(c[1])) { pending.push(c[1]); continue; }
    const t = l.match(/^(\s*)(not ok|ok) \d+ - (.*)$/);
    if (!t) continue;
    const before = !seenTest;
    seenTest = true;
    const indent = t[1].length;
    // the YAML block: the lines below with a deeper indent, from `---` to `...`
    const yaml = [];
    if ((lines[i + 1] ?? '').trim() === '---') {
      for (let j = i + 2; j < lines.length; j++) {
        if (lines[j].trim() === '...' && lines[j].search(/\S/) === indent + 2) { i = j; break; }
        yaml.push(lines[j]);
      }
    }
    if (t[2] === 'ok') {
      pending = [];
      const suite = yaml.some((y) => /^\s*type: ['"]?suite['"]?\s*$/.test(y));
      if (!suite && !/\s#\s*(SKIP|TODO)\b/i.test(t[3])) passes.push(t[3].trim());
      continue;
    }
    const comments = pending;
    pending = [];
    if (yaml.some((y) => /^\s*failureType: ['"]?subtestsFailed['"]?\s*$/.test(y))) continue;
    let line = '';
    const e = yaml.findIndex((y) => /^\s*error: /.test(y));
    if (e >= 0) {
      const v = yaml[e].replace(/^\s*error: /, '');
      if (/^[|>][-+]?\s*$/.test(v)) line = (yaml.slice(e + 1).find((y) => y.trim() !== '') ?? '').trim();
      else line = unquote(v);
    }
    failures.push({ name: t[3].trim(), line, comments, beforeFirstTest: before && line === 'test failed' });
  }
  return { judged, pass: count('pass'), fail: count('fail'), failures, passes };
}

/**
 * Gives `shape` or `behaviour` for one failure of parseTap(): `shape` when its error line or its comment lines hold one of
 * SHAPE_PATTERNS, or when the file failed before its first test (a load error); else `behaviour`.
 */
export function classify(failure) {
  if (failure?.beforeFirstTest) return 'shape';
  const text = [failure?.line ?? '', ...(failure?.comments ?? [])].join('\n');
  return SHAPE_PATTERNS.some((p) => text.includes(p)) || TS_ERROR.test(text) ? 'shape' : 'behaviour';
}

/** Gives the first judge rule (`{ match, suite, args, format }`) whose `match` (a regular expression text) fits `file`, or null. */
export function judgeRule(rules, file) {
  return (rules || []).find((r) => new RegExp(r.match).test(file)) ?? null;
}

const stripAnsi = (s) => String(s ?? '').replace(/\u001b\[[0-9;]*m/g, '');
const textLines = (s) => stripAnsi(s).split('\n').map((l) => l.trim()).filter(Boolean);
const NOT_JUDGED = Object.freeze({ judged: false, pass: 0, fail: 0, failures: [], passes: [], skipped: [] });
const notJudged = () => ({ ...NOT_JUDGED, failures: [], passes: [], skipped: [] });

/** The Jest and Vitest statuses of a test that did not run (never a pass). */
const SKIP_STATUS = ['pending', 'skipped', 'todo', 'disabled'];

/** A stack line of a failure message: `at ` after its indent. */
const STACK_LINE = /^\s*at\s/;

/**
 * Gives the comment lines of a Jest failure message: the next up to 20 non-empty lines after its first line, before its
 * first stack line (ANSI colours removed).
 */
const messageComments = (msg) => {
  const out = [];
  const lines = stripAnsi(msg).split('\n');
  let first = true;
  for (const l of lines) {
    if (!l.trim()) continue;
    if (first) { first = false; continue; }
    if (STACK_LINE.test(l)) break;
    out.push(l.trim());
    if (out.length >= 20) break;
  }
  return out;
};

/**
 * Reads the Jest JSON output `text` (Vitest `--reporter=json` and Jest `--json` write the same shape) for the test file
 * `file` (a repo path). Gives the parseTap() shape `{ judged, pass, fail, failures: [{ name, line, comments }], passes,
 * skipped }` from the `testResults` item whose `name` (an absolute path) ends with `/<file>`: one failure per
 * `assertionResults` item with `status: 'failed'` (`fullName` as `name`, the first line of `failureMessages[0]` as `line`,
 * its next up to 20 non-empty lines before the first stack line as `comments`); `passes` holds the `fullName` of each
 * `passed` item and `skipped` each `pending`, `skipped`, `todo` or `disabled` item. A failed item with no assertion results
 * (the file did not load) gives one failure `load` with the first line of its `message`. A file whose items are all skipped
 * is judged with 0 tests. No matching item (the config did not collect the file), an item with no result, or text that is
 * not JSON gives `judged: false`.
 * Example: `{ testResults: [{ name: '/x/src/a.spec.ts', assertionResults: [{ status: 'passed', fullName: 'a' }] }] }` and
 * `src/a.spec.ts` give `{ judged: true, pass: 1, fail: 0, failures: [], passes: ['a'], skipped: [] }`.
 */
export function parseJestJson(text, file) {
  let data;
  try { data = JSON.parse(String(text ?? '')); } catch { return notJudged(); }
  const items = Array.isArray(data?.testResults) ? data.testResults : [];
  const item = items.find((it) => typeof it?.name === 'string' && (it.name === file || it.name.endsWith(`/${file}`)));
  if (!item) return notJudged();
  const results = Array.isArray(item.assertionResults) ? item.assertionResults : [];
  if (!results.length) {
    if (item.status !== 'failed') return notJudged();
    const lines = textLines(item.message ?? item.failureMessage);
    return { judged: true, pass: 0, fail: 1, failures: [{ name: 'load', line: lines[0] ?? '', comments: lines.slice(1, 21), beforeFirstTest: true }], passes: [], skipped: [] };
  }
  const failures = [], passes = [], skipped = [];
  const nameOf = (a) => String(a.fullName ?? a.title ?? '');
  for (const a of results) {
    if (a?.status === 'passed') passes.push(nameOf(a));
    else if (a?.status === 'failed') {
      const msg = a.failureMessages?.[0];
      failures.push({ name: nameOf(a), line: textLines(msg)[0] ?? '', comments: messageComments(msg) });
    } else if (SKIP_STATUS.includes(a?.status)) skipped.push(nameOf(a));
  }
  if (!passes.length && !failures.length && !skipped.length) return notJudged();
  return { judged: true, pass: passes.length, fail: failures.length, failures, passes, skipped };
}

/** Gives the first output line of a check-slot run that is not its start line (the reason of an unjudged file). */
const errorLine = (text) => textLines(text).find((l) => !/^\[check-slot\] (one|e2e|full):/.test(l)) ?? '';

/**
 * Runs one hidden file (`file`, at `index` of `hidden`) by its judge rule in `copy`: removes `<outDir>/<index>.json`, runs
 * `node <repo>/.claude/scripts/check-slot.mjs <suite> <args, {out} → that path> <file>`, keeps the output in
 * `<outDir>/<index>.log` and parses it by `rule.format`. Gives `{ code, text, result, line }` (`line`: the reason when not judged).
 */
function runRuleFile({ repo, copy, file, index, rule, outDir, env, run, fileMinutes }) {
  const out = path.join(outDir, `${index}.json`);
  rmSync(out, { force: true });
  const args = (rule.args ?? []).map((a) => String(a).split('{out}').join(out));
  const r = run('node', [path.join(repo, '.claude', 'scripts', 'check-slot.mjs'), rule.suite, ...args, file],
    { cwd: copy, env, timeout: fileMinutes * 60000, killSignal: 'SIGTERM' });
  const timedOut = r?.error?.code === 'ETIMEDOUT';
  const text = `${r?.stdout ?? ''}${r?.stderr ? `\n${r.stderr}` : ''}${timedOut ? `\n[ab] stopped after ${fileMinutes} min` : ''}`;
  const code = timedOut ? 2 : r?.error ? null : (r?.status ?? null);
  writeFileSync(path.join(outDir, `${index}.log`), text);
  let result;
  if (timedOut) result = notJudged();
  else if (rule.format === 'tap') result = parseTap(text, code);
  else result = existsSync(out) ? parseJestJson(readFileSync(out, 'utf8'), file) : notJudged();
  return { code, text, result, line: result.judged ? null : (timedOut ? `stopped after ${fileMinutes} min` : errorLine(text)) };
}

/**
 * Takes the control run `control` (the same file on the merge commit) into the B item `item`: each B failure whose `name`
 * also fails in the control run leaves B's counts and goes to `item.excluded` (`[{ file, name }]`). A control run that is
 * not judged, or in which the file did not load (a `load` failure: its tests did not run, so no B failure can be matched),
 * makes the B item not judged, with the line `baseline unknown`. Gives the item.
 */
export function applyControl(item, control) {
  if (!control?.judged || control.failures.some((f) => f.beforeFirstTest)) {
    item.result = notJudged();
    item.line = 'baseline unknown';
    return item;
  }
  const onA = new Set(control.failures.map((f) => f.name));
  const kept = item.result.failures.filter((f) => !onA.has(f.name));
  const gone = item.result.failures.filter((f) => onA.has(f.name));
  item.result = { ...item.result, fail: Math.max(0, item.result.fail - gone.length), failures: kept };
  item.excluded = gone.map((f) => ({ file: item.file, name: f.name }));
  return item;
}

/**
 * Sums the runHidden() items to the `quality.hidden` shape: `{ files, pass, fail, shape, behaviour, unjudged, failures,
 * unjudgedFiles, excluded, support, names }` (`names`: `{ file, name, ok }` per passed or kept failed test of a judged file,
 * from TAP or Jest JSON). A support item (no judge rule) counts only in `support`; an item with `result`
 * (a judge rule run) uses it, else its TAP text is parsed. An unjudged file goes to `unjudgedFiles` as `{ file, code, line }`.
 */
export function hiddenResult(items) {
  const out = { files: 0, pass: 0, fail: 0, shape: 0, behaviour: 0, unjudged: 0, failures: [], unjudgedFiles: [], excluded: [], support: 0, names: [] };
  for (const it of items || []) {
    if (it.support) { out.support++; continue; }
    out.files++;
    const t = it.result ?? parseTap(it.text, it.code);
    if (!t.judged) {
      out.unjudged++;
      out.unjudgedFiles.push({ file: it.file, code: it.code ?? null, line: it.line ?? errorLine(it.text) });
      continue;
    }
    out.excluded.push(...(it.excluded ?? []));
    out.pass += t.pass;
    out.fail += t.fail;
    for (const name of t.passes ?? []) out.names.push({ file: it.file, name, ok: true });
    for (const f of t.failures) {
      const cls = classify(f);
      out[cls]++;
      out.failures.push({ file: it.file, name: f.name, cls, line: f.line });
      out.names.push({ file: it.file, name: f.name, ok: false });
    }
  }
  return out;
}

/**
 * Gives the two blind diff texts with `BLIND_EXCLUDES` left out: A is `<base>..<merge>` of `repo`, B is the strip commit
 * (the first commit of `origin/main..<result>` in `tree`) to `result`. `excludes` (default `BLIND_EXCLUDES`) also takes the
 * submodule paths of a ticket. Gives `{ a, b, strip }`.
 */
export function blindDiffs({ repo, base, merge, tree, result, run = defaultRun, excludes = BLIND_EXCLUDES }) {
  const spec = ['--', '.', ...excludes.map((p) => `:!${p}`)];
  const strip = git(run, ['-C', tree, 'rev-list', '--reverse', `origin/main..${result}`]).split('\n').filter(Boolean)[0];
  if (!strip) throw new Error(`no strip commit below ${result}`);
  return {
    a: git(run, ['-C', repo, 'diff', ...NO_DIFF_CMDS, base, merge, ...spec]),
    // B's tree: a diff driver in its config or its .gitattributes must not run a command of B
    b: git(run, ['-C', tree, 'diff', ...NO_DIFF_CMDS, strip, result, ...spec]),
    strip,
  };
}

/**
 * Runs one `codex exec` review: `codex exec -s read-only --skip-git-repo-check -C <cwd> --output-schema <schema> -o <out> -`
 * in its own process group, with the prompt on stdin. Checks the quota first and every `quotaEveryMs`, and stops the group
 * at a quota hold, at `maxMinutes` or on SIGINT, SIGTERM or SIGHUP (the loop of runSession()). Gives `{ status, signal, notes }`:
 * `done` (exit 0 and a JSON answer in `out`), `failed: <why>`, `stopped: quota`, `stopped: time` or `stopped: signal`.
 * `args` are extra CLI arguments before the final `-` (default none); `codexEnv` replaces `env` for the session (default
 * `env`; the quota check reads `env`); `jsonLog` is the file of the standard output (the `--json` events; default none).
 */
export async function runCodex({ cwd, prompt, schema = REVIEW_SCHEMA, out, env = process.env, quota = quotaCheck, quotaEveryMs = 300000, maxMinutes = 30, codex = 'codex',
  args = [], codexEnv = null, jsonLog = null }) {
  const r = await runSession({
    cmd: codex, args: ['exec', '-s', 'read-only', '--skip-git-repo-check', '-C', cwd, '--output-schema', schema, '-o', out, ...args, '-'],
    cwd, env: codexEnv ?? env, stdin: prompt, stdout: jsonLog ?? 'ignore', quota, quotaEveryMs, maxMinutes, port: env.DASH_PORT,
  });
  const { signal, notes } = r;
  if (r.status === 'done' && !readJson(out)) return { status: 'failed: no JSON answer', signal, notes };
  if (r.status.startsWith('failed: exit') && r.stderr.trim()) return { status: `${r.status} (${r.stderr.trim().split('\n').pop()})`, signal, notes };
  return { status: r.status, signal, notes };
}

/** Removes the folder `p` when it is below `parent` (by real path); refuses a path outside it. */
export const removeBelow = (parent, p) => {
  if (!existsSync(p)) return;
  const realRoot = realpathSync(parent), real = realpathSync(p);
  if (!real.startsWith(realRoot + path.sep)) throw refuse(`not below the judge folder: ${real}`);
  rmSync(real, { recursive: true, force: true });
};

/**
 * Prepares a clone of a run tree (`copy`) of a target ticket for a test run: takes `.claude/bootstrap.json` back from
 * `origin/main` (the sandbox base version, so the base test command runs, never a variant's), then, when `target.setup` is
 * not empty, runs the target setup in the copy with the isolated `home` and the log file `log`. Gives the runSetup() result
 * (`{ ok, sec, cmd, code, signal, endedAt }`), or null when the target has no setup. A failed checkout throws.
 * Example: `prepareTargetCopy({ copy: '<dir>/runs/x-1/retest-copy', target, env, home: '<dir>/runs/x-1/setup-home', log })`.
 */
export async function prepareTargetCopy({ copy, target, env = process.env, home, log, run = defaultRun, setup = runSetup }) {
  git(run, ['-C', copy, 'checkout', 'origin/main', '--', '.claude/bootstrap.json']);
  if (!target?.setup?.length) return null;
  mkdirSync(home, { recursive: true });
  return setup({ tree: copy, target, env: setupEnv({ env, target, home }), log, run });
}

/**
 * Makes the control copy `<dir>/judge/<name>` (default `merge`; judge v3 uses `v3/base` and `v3/merge`) of the commit
 * `merge` of `repo`, once per ticket (it skips the work when
 * the mark `.ab-merge` holds `merge`): the tree of `merge`, each submodule of `submodules` (`ticket.json`) as plain files and
 * no `.gitmodules`, then `git init`, `add -A -f` and one commit, so check-slot finds a work tree; then the target setup with
 * the home `judge/<name>-home` and the log `judge/<name>-setup.log`. The mark is written only after a setup that passed.
 * Gives `{ copy, ok, setup }` (`setup`: the runSetup() result, or null when the target has no setup).
 * With `bootstrapFrom` (a commit of `repo`, judge v3 passes the sandbox base), the copy gets `.claude/bootstrap.json` of that
 * commit (when the commit has the file) before `git init`, so the base test command runs and the setup runs once; the mark
 * then holds `<merge> <bootstrapFrom>`.
 */
export async function makeMergeCopy({ dir, repo, merge, submodules = [], target = null, env = process.env, run = defaultRun, setup = runSetup,
  name = 'merge', bootstrapFrom = null }) {
  const judgeRoot = path.join(dir, 'judge');
  mkdirSync(judgeRoot, { recursive: true });
  const copy = path.join(judgeRoot, name);
  const at = (suffix) => path.join(judgeRoot, `${name}${suffix}`);
  mkdirSync(path.dirname(copy), { recursive: true });
  const mark = path.join(copy, '.ab-merge');
  const markText = bootstrapFrom ? `${merge} ${bootstrapFrom}` : merge;
  if (existsSync(mark) && readFileSync(mark, 'utf8').trim() === markText) return { copy, ok: true, setup: null };
  removeBelow(judgeRoot, copy);
  mkdirSync(copy);
  const tar = at('.tar');
  git(run, ['-C', repo, 'archive', '--format=tar', '-o', tar, merge]);
  const x = run('tar', ['-xf', tar, '-C', copy]);
  if (!x || x.error || x.status !== 0) throw new Error(`tar -xf ${tar} failed: ${String(x?.stderr ?? x?.error?.message ?? '').trim()}`);
  rmSync(tar, { force: true });
  for (const s of submodules || []) writeSubmodule({ repo, sub: s.path, commit: s.commit, into: copy, tar: at('-sub.tar'), run });
  if ((submodules || []).length) rmSync(path.join(copy, '.gitmodules'), { force: true });
  if (bootstrapFrom) {
    // the test command of the sandbox base, not the merge's: one rule for every copy that judge v3 compares
    const b = run('git', [...GIT_OPTS, '-C', repo, 'show', `${bootstrapFrom}:.claude/bootstrap.json`]);
    if (b && !b.error && b.status === 0) {
      mkdirSync(path.join(copy, '.claude'), { recursive: true });
      writeFileSync(path.join(copy, '.claude', 'bootstrap.json'), String(b.stdout ?? ''));
    }
  }
  git(run, ['-C', copy, 'init', '-q', '-b', 'main']);
  git(run, ['-C', copy, 'add', '-A', '-f']);
  git(run, ['-C', copy, 'commit', '-q', '--allow-empty', '-m', `ab: merge ${merge}`]);
  let res = null;
  if (target?.setup?.length) {
    const home = at('-home');
    mkdirSync(home, { recursive: true });
    res = await setup({ tree: copy, target, env: setupEnv({ env, target, home }), log: at('-setup.log'), run });
    if (!res.ok) return { copy, ok: false, setup: res };
  }
  writeFileSync(mark, `${markText}\n`);
  return { copy, ok: true, setup: res };
}

/** Gives the number of the newest B run of `dir` with the status `done` and a non-null `plan`, or null. */
export function defaultJudgeRun(dir) {
  let names = [];
  try { names = readdirSync(path.join(dir, 'runs')); } catch { return null; }
  const ns = names.map((r) => r.match(/^b-(\d+)$/)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => b - a);
  for (const n of ns) {
    const m = readJson(path.join(dir, 'runs', `b-${n}`, 'metrics.json'));
    if (m?.status === 'done' && m.plan) return n;
  }
  return null;
}

/**
 * Judges B run `n` (default: defaultJudgeRun()) of the sandbox `dir` against side A: checks the quota (no go → `stopped:
 * quota`, nothing written), refuses a sandbox with no A metrics, holds the sandbox lock, runs the hidden tests on a judge copy
 * (or reuses `judge/b-<n>-hidden.json` of the same result commit), runs the blind review in a new temp folder outside the
 * sandbox, writes `judge/review-b-<n>.json` and the `quality` of both metrics files. `deps` can replace `run`, `runHidden`
 * and `quotaEveryMs`, `maxMinutes` (tests). A refused call throws an error with `refused` true. Gives `{ status, exitCode,
 * n, hidden, better, reason? }`.
 * For a target ticket (`ticket.json` `target`, read from `<root>/targets.json`), the judge copy gets `.claude/bootstrap.json`
 * of the sandbox base back, runs the target setup (home `judge/setup-home`, log `judge/b-<n>-setup.log`; a failure gives
 * exit 1 with `judge setup failed`), runs the hidden files by the judge rules (outputs in `judge/b-<n>-out/`), runs each file
 * with a B failure once more on the control copy of the merge commit (makeMergeCopy(), outputs in `judge/merge-out/`; when
 * the setup of that copy fails, `judge/b-<n>-hidden.json` is not kept, so the next judge runs the hidden tests again), gives
 * the review the plan text (`runs/b-<n>/plan.md`) as the task, and leaves the submodule paths out of both diffs.
 */
export async function judge({ dir, n = null, repo, root = null, env = process.env, quota = quotaCheck, codex = 'codex', random = Math.random, deps = {} }) {
  const run = deps.run ?? defaultRun;
  const first = await quota({ port: env.DASH_PORT });
  if (!first.go) return { status: 'stopped: quota', exitCode: 3, n, reason: first.reason };
  const ticket = readJson(path.join(dir, 'ticket.json'));
  if (!ticket) throw refuse(`no sandbox in ${dir}: run prepare first`);
  let target = null;
  if (ticket.target) { try { target = targetOf(root, ticket.target); } catch (e) { throw refuse(e.message); } }
  const excludes = [...BLIND_EXCLUDES, ...(ticket.submodules ?? []).map((s) => s.path)];
  const aFile = path.join(dir, 'runs', 'a-1', 'metrics.json');
  if (!existsSync(aFile)) throw refuse('no runs/a-1/metrics.json: run side-a first');
  const k = n ?? defaultJudgeRun(dir);
  if (!k) throw refuse('no B run with the status done and a plan: pass --n');
  const bFile = path.join(dir, 'runs', `b-${k}`, 'metrics.json');
  const bm = readJson(bFile);
  if (!bm) throw refuse(`b-${k} has no metrics.json`);
  if (bm.status !== 'done' || !bm.resultCommit) throw refuse(`b-${k} is not done (status ${bm.status})`);
  try { takeLock(dir, 'judge'); } catch (e) { throw refuse(e.message); }
  let reviewDir = null;
  try {
    const judgeRoot = path.join(dir, 'judge');
    mkdirSync(judgeRoot, { recursive: true });
    const hiddenFile = path.join(judgeRoot, `b-${k}-hidden.json`);
    const kept = readJson(hiddenFile);
    let hidden;
    if (kept && kept.resultCommit === bm.resultCommit && kept.hidden) hidden = kept.hidden;
    else if (!target) {
      const { copy } = makeJudgeCopy({ dir, n: k, run });
      writeHidden({ copy, repo, merge: ticket.merge, hidden: ticket.hidden, run });
      const items = (deps.runHidden ?? runHidden)({ repo, copy, files: runnableHidden(ticket.hidden), outDir: path.join(judgeRoot, `b-${k}-tap`), env, run });
      hidden = hiddenResult(items);
      writeFileSync(hiddenFile, JSON.stringify({ resultCommit: bm.resultCommit, hidden }, null, 2) + '\n');
    } else {
      const { copy } = makeJudgeCopy({ dir, n: k, run });
      // the test command comes from .claude/bootstrap.json: take the sandbox base version, not B's
      const res = await prepareTargetCopy({ copy, target, env, home: path.join(judgeRoot, 'setup-home'), log: path.join(judgeRoot, `b-${k}-setup.log`), run });
      if (res?.signal) return { status: 'stopped: signal', exitCode: exitCodeOf('stopped: signal', res.signal), n: k };
      if (res && !res.ok) return { status: 'failed: judge setup failed', exitCode: 1, n: k, reason: `judge setup failed: ${res.cmd} exit ${res.code ?? '?'}` };
      writeHidden({ copy, repo, merge: ticket.merge, hidden: ticket.hidden, run });
      const items = (deps.runHidden ?? runHidden)({ repo, copy, files: ticket.hidden, outDir: path.join(judgeRoot, `b-${k}-out`), env, run, rules: target.judge, target });
      const failing = items.filter((it) => !it.support && it.result?.judged && it.result.failures.length);
      // a control copy whose setup failed is a harness failure, not a B result: its result is not kept, so the next judge tries again
      let keep = true;
      if (failing.length) {
        const control = await makeMergeCopy({ dir, repo, merge: ticket.merge, submodules: ticket.submodules ?? [], target, env, run });
        if (control.setup?.signal) return { status: 'stopped: signal', exitCode: exitCodeOf('stopped: signal', control.setup.signal), n: k };
        const items2 = control.ok
          ? runHidden({ repo, copy: control.copy, files: ticket.hidden.map((f, i) => (failing.some((it) => it.index === i) ? f : null)), outDir: path.join(judgeRoot, 'merge-out'), env, run, rules: target.judge, target })
          : [];
        keep = control.ok;
        for (const it of failing) applyControl(it, items2[it.index]?.result ?? null);
      }
      hidden = hiddenResult(items);
      if (keep) writeFileSync(hiddenFile, JSON.stringify({ resultCommit: bm.resultCommit, hidden }, null, 2) + '\n');
      else rmSync(hiddenFile, { force: true });
    }

    const tree = path.join(dir, 'runs', `b-${k}`, 'tree');
    const diffs = blindDiffs({ repo, base: ticket.base, merge: ticket.merge, tree, result: bm.resultCommit, run, excludes });
    const order = random() < 0.5 ? ['a', 'b'] : ['b', 'a'];
    reviewDir = mkdtempSync(path.join(os.tmpdir(), 'ab-review-'));
    writeFileSync(path.join(reviewDir, 'diff-1.patch'), diffs[order[0]]);
    writeFileSync(path.join(reviewDir, 'diff-2.patch'), diffs[order[1]]);
    // a target ticket has no linked issue: the task is the plan text that both sides got
    const planText = target ? (() => { try { return readFileSync(path.join(dir, 'runs', `b-${k}`, 'plan.md'), 'utf8'); } catch { return null; } })() : null;
    writeFileSync(path.join(reviewDir, 'ticket.md'), planText ?? `# Ticket #${ticket.number}: ${ticket.title ?? ''}\n\n${ticket.body ?? ''}\n`);
    const answerFile = path.join(judgeRoot, `review-b-${k}.answer.json`);
    rmSync(answerFile, { force: true });
    const r = await runCodex({ cwd: reviewDir, prompt: REVIEW_PROMPT, out: answerFile, env, quota, codex,
      quotaEveryMs: deps.quotaEveryMs ?? 300000, maxMinutes: deps.maxMinutes ?? 30 });
    if (r.status !== 'done') return { status: r.status, exitCode: exitCodeOf(r.status, r.signal), n: k, hidden, reason: r.notes.join('; ') || undefined };

    const answer = readJson(answerFile);
    const side = (d) => (d === 'diff1' ? order[0] : order[1]);
    const findings = { [order[0]]: answer.diff1 ?? [], [order[1]]: answer.diff2 ?? [] };
    const better = answer.better === 'same' ? 'same' : side(answer.better);
    writeFileSync(path.join(judgeRoot, `review-b-${k}.json`), JSON.stringify({ order, answer, findings, better }, null, 2) + '\n');

    const bNow = readJson(bFile);
    bNow.quality = { hidden, review: { findings: findings.b, better }, diff: diffStat(tree, diffs.strip, bm.resultCommit, run, excludes) };
    writeMetrics(bFile, bNow);
    const aNow = readJson(aFile);
    const old = aNow.quality?.review && typeof aNow.quality.review === 'object' ? aNow.quality.review : {};
    aNow.quality = { hidden: null, review: { ...old, [`b-${k}`]: { findings: findings.a, better } }, diff: diffStat(repo, ticket.base, ticket.merge, run, excludes) };
    writeMetrics(aFile, aNow);
    return { status: 'done', exitCode: 0, n: k, hidden, better };
  } finally {
    if (reviewDir) rmSync(reviewDir, { recursive: true, force: true });
    freeLock(dir);
  }
}
