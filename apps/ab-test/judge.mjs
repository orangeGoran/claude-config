// judge.mjs — the judge of the A/B test: the hidden tests of the merged PR on a copy of B's result, and one blind Codex
// review of the A and B diffs in a random order. Guide: docs/ab-test.md, "The judge".

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GIT_OPTS, defaultRun, isStripped, takeLock, freeLock } from './sandbox.mjs';
import { BLIND_EXCLUDES, diffStat, writeMetrics } from './metrics.mjs';
import { quotaCheck } from './quota.mjs';
import { KILL_WAIT_MS, envOf, exitCodeOf } from './side-b.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** The JSON schema of the Codex answer. */
export const REVIEW_SCHEMA = path.join(HERE, 'review-schema.json');

/** The error texts that make a failed hidden test a shape failure (a load or name error), not a behaviour failure. */
export const SHAPE_PATTERNS = ['does not provide an export named', 'Cannot find module', 'ERR_MODULE_NOT_FOUND', 'is not a function', 'is not a constructor', 'Cannot read properties of undefined'];

/** The time cap (minutes) of one hidden test file: a B result that hangs must not hold the judge and the sandbox lock. */
export const HIDDEN_FILE_MINUTES = 30;

/** The fixed prompt of the blind review. */
export const REVIEW_PROMPT = `The folder holds ticket.md (a ticket) and two answers to it: diff-1.patch and diff-2.patch.
Review both diffs as two answers to the ticket. For each diff, list its defects: wrong or missing behaviour, bugs, broken
cases, missing tests of new behaviour. Give each defect a severity (high: the feature does not work or data is lost;
medium: a case does not work; low: a small defect) and the file. Do not list style notes. Then say which diff is the
better answer (diff1, diff2 or same) and why, in one or two sentences.
`;

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const MISSING_READING = /^no (quota reading|fresh Claude reading)/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const groupGone = (pid) => { try { process.kill(-pid, 0); return false; } catch (e) { return e.code === 'ESRCH'; } };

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
  git(run, ['clone', '-q', path.join(dir, 'runs', `b-${n}`, 'tree'), copy]);
  git(run, ['-C', copy, 'checkout', '-q', '--detach', m.resultCommit]);
  const stripped = git(run, ['-C', copy, 'ls-tree', '-r', '--name-only', 'origin/main']).split('\n').filter(Boolean).filter(isStripped);
  for (let i = 0; i < stripped.length; i += 200) git(run, ['-C', copy, 'checkout', 'origin/main', '--', ...stripped.slice(i, i + 200)]);
  return { copy, resultCommit: m.resultCommit };
}

/** Writes each hidden test file (`hidden`: repo paths) of the merge commit `merge` of `repo` into the judge copy `copy`. */
export function writeHidden({ copy, repo, merge, hidden, run = defaultRun }) {
  for (const p of hidden || []) {
    const text = git(run, ['-C', repo, 'show', `${merge}:${p}`]);
    mkdirSync(path.dirname(path.join(copy, p)), { recursive: true });
    writeFileSync(path.join(copy, p), text);
  }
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
 */
export function runHidden({ repo, copy, files, outDir, env = process.env, run = defaultRun, fileMinutes = HIDDEN_FILE_MINUTES }) {
  mkdirSync(outDir, { recursive: true });
  const home = `${outDir}-home`;
  mkdirSync(home, { recursive: true });
  const testEnv = envOf({ env, home, mark: 'judge' });
  const out = [];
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
 */
export function parseTap(text, code) {
  const lines = String(text ?? '').split('\n');
  const judged = code !== 2 && lines.some((l) => /^1\.\.\d+\s*$/.test(l));
  const count = (k) => { const m = String(text ?? '').match(new RegExp(`^# ${k} (\\d+)\\s*$`, 'm')); return m ? Number(m[1]) : 0; };
  const failures = [];
  let pending = [], seenTest = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const c = l.match(/^\s*# (.*)$/);
    if (c && !/^Subtest: /.test(c[1])) { pending.push(c[1]); continue; }
    const t = l.match(/^(\s*)(not ok|ok) \d+ - (.*)$/);
    if (!t) continue;
    const before = !seenTest;
    seenTest = true;
    if (t[2] === 'ok') { pending = []; continue; }
    const indent = t[1].length;
    // the YAML block: the lines below with a deeper indent, from `---` to `...`
    const yaml = [];
    if ((lines[i + 1] ?? '').trim() === '---') {
      for (let j = i + 2; j < lines.length; j++) {
        if (lines[j].trim() === '...' && lines[j].search(/\S/) === indent + 2) { i = j; break; }
        yaml.push(lines[j]);
      }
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
  return { judged, pass: count('pass'), fail: count('fail'), failures };
}

/**
 * Gives `shape` or `behaviour` for one failure of parseTap(): `shape` when its error line or its comment lines hold one of
 * SHAPE_PATTERNS, or when the file failed before its first test (a load error); else `behaviour`.
 */
export function classify(failure) {
  if (failure?.beforeFirstTest) return 'shape';
  const text = [failure?.line ?? '', ...(failure?.comments ?? [])].join('\n');
  return SHAPE_PATTERNS.some((p) => text.includes(p)) ? 'shape' : 'behaviour';
}

/** Sums the runHidden() items to the `quality.hidden` shape: `{ files, pass, fail, shape, behaviour, unjudged, failures }`. */
export function hiddenResult(items) {
  const out = { files: (items || []).length, pass: 0, fail: 0, shape: 0, behaviour: 0, unjudged: 0, failures: [] };
  for (const it of items || []) {
    const t = parseTap(it.text, it.code);
    if (!t.judged) { out.unjudged++; continue; }
    out.pass += t.pass;
    out.fail += t.fail;
    for (const f of t.failures) {
      const cls = classify(f);
      out[cls]++;
      out.failures.push({ file: it.file, name: f.name, cls, line: f.line });
    }
  }
  return out;
}

/**
 * Gives the two blind diff texts with `BLIND_EXCLUDES` left out: A is `<base>..<merge>` of `repo`, B is the strip commit
 * (the first commit of `origin/main..<result>` in `tree`) to `result`. Gives `{ a, b, strip }`.
 */
export function blindDiffs({ repo, base, merge, tree, result, run = defaultRun }) {
  const spec = ['--', '.', ...BLIND_EXCLUDES.map((p) => `:!${p}`)];
  const strip = git(run, ['-C', tree, 'rev-list', '--reverse', `origin/main..${result}`]).split('\n').filter(Boolean)[0];
  if (!strip) throw new Error(`no strip commit below ${result}`);
  return {
    a: git(run, ['-C', repo, 'diff', base, merge, ...spec]),
    b: git(run, ['-C', tree, 'diff', strip, result, ...spec]),
    strip,
  };
}

/**
 * Runs one `codex exec` review: `codex exec -s read-only --skip-git-repo-check -C <cwd> --output-schema <schema> -o <out> -`
 * in its own process group, with the prompt on stdin. Checks the quota first and every `quotaEveryMs`, and stops the group
 * at a quota hold, at `maxMinutes` or on SIGINT, SIGTERM or SIGHUP. Gives `{ status, signal, notes }`: `done` (exit 0 and a
 * JSON answer in `out`), `failed: <why>`, `stopped: quota`, `stopped: time` or `stopped: signal`.
 */
export async function runCodex({ cwd, prompt, schema = REVIEW_SCHEMA, out, env = process.env, quota = quotaCheck, quotaEveryMs = 300000, maxMinutes = 30, codex = 'codex' }) {
  const notes = [];
  const first = await quota({ port: env.DASH_PORT });
  if (!first.go) return { status: 'stopped: quota', signal: null, notes: [`quota: ${first.reason}`] };
  const child = spawn(codex, ['exec', '-s', 'read-only', '--skip-git-repo-check', '-C', cwd, '--output-schema', schema, '-o', out, '-'],
    { cwd, env, detached: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let stopReason = null, killTimer = null, ended = false, signal = null, stderr = '';
  child.stderr?.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
  const stop = (why) => {
    if (ended || stopReason || !child.pid) return;
    stopReason = why;
    try { process.kill(-child.pid, 'SIGTERM'); } catch { /* the group ended */ }
    killTimer = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* the group ended */ } }, KILL_WAIT_MS);
  };
  const onSignal = (sig) => { signal = sig; stop('signal'); };
  for (const s of SIGNALS) process.on(s, onSignal);
  const capTimer = setTimeout(() => stop('time'), maxMinutes * 60000);
  let checking = false;
  const quotaTimer = setInterval(async () => {
    if (checking || stopReason) return;
    checking = true;
    try {
      const q = await quota({ port: env.DASH_PORT });
      if (ended || stopReason) return;
      if (!q.go && MISSING_READING.test(q.reason)) { if (!notes.includes(`quota: ${q.reason}`)) notes.push(`quota: ${q.reason}`); }
      else if (!q.go) { notes.push(`quota stop: ${q.reason}`); stop('quota'); }
    } catch (e) { notes.push(`quota: ${e.message}`); } finally { checking = false; }
  }, quotaEveryMs);
  child.stdin.on('error', () => { /* codex did not read its prompt: its exit tells */ });
  child.stdin.end(prompt);
  const exit = await new Promise((resolve) => {
    child.once('error', (e) => resolve({ error: e.code || e.message }));
    child.once('exit', (code, sig) => resolve({ code, sig }));
  });
  ended = true;
  clearTimeout(capTimer); clearInterval(quotaTimer);
  for (const s of SIGNALS) process.off(s, onSignal);
  if (stopReason && child.pid) for (let i = 0; i < 110 && !groupGone(child.pid); i++) await sleep(100);
  clearTimeout(killTimer);
  if (stopReason) return { status: `stopped: ${stopReason}`, signal, notes };
  if (exit.error) return { status: `failed: spawn ${exit.error}`, signal, notes };
  if (exit.code !== 0) return { status: `failed: exit ${exit.code ?? exit.sig}${stderr.trim() ? ` (${stderr.trim().split('\n').pop()})` : ''}`, signal, notes };
  if (!readJson(out)) return { status: 'failed: no JSON answer', signal, notes };
  return { status: 'done', signal, notes };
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
 */
export async function judge({ dir, n = null, repo, env = process.env, quota = quotaCheck, codex = 'codex', random = Math.random, deps = {} }) {
  const run = deps.run ?? defaultRun;
  const first = await quota({ port: env.DASH_PORT });
  if (!first.go) return { status: 'stopped: quota', exitCode: 3, n, reason: first.reason };
  const ticket = readJson(path.join(dir, 'ticket.json'));
  if (!ticket) throw refuse(`no sandbox in ${dir}: run prepare first`);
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
    else {
      const { copy } = makeJudgeCopy({ dir, n: k, run });
      writeHidden({ copy, repo, merge: ticket.merge, hidden: ticket.hidden, run });
      const items = (deps.runHidden ?? runHidden)({ repo, copy, files: runnableHidden(ticket.hidden), outDir: path.join(judgeRoot, `b-${k}-tap`), env, run });
      hidden = hiddenResult(items);
      writeFileSync(hiddenFile, JSON.stringify({ resultCommit: bm.resultCommit, hidden }, null, 2) + '\n');
    }

    const tree = path.join(dir, 'runs', `b-${k}`, 'tree');
    const diffs = blindDiffs({ repo, base: ticket.base, merge: ticket.merge, tree, result: bm.resultCommit, run });
    const order = random() < 0.5 ? ['a', 'b'] : ['b', 'a'];
    reviewDir = mkdtempSync(path.join(os.tmpdir(), 'ab-review-'));
    writeFileSync(path.join(reviewDir, 'diff-1.patch'), diffs[order[0]]);
    writeFileSync(path.join(reviewDir, 'diff-2.patch'), diffs[order[1]]);
    writeFileSync(path.join(reviewDir, 'ticket.md'), `# Ticket #${ticket.number}: ${ticket.title ?? ''}\n\n${ticket.body ?? ''}\n`);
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
    bNow.quality = { hidden, review: { findings: findings.b, better }, diff: diffStat(tree, diffs.strip, bm.resultCommit, run, BLIND_EXCLUDES) };
    writeMetrics(bFile, bNow);
    const aNow = readJson(aFile);
    const old = aNow.quality?.review && typeof aNow.quality.review === 'object' ? aNow.quality.review : {};
    aNow.quality = { hidden: null, review: { ...old, [`b-${k}`]: { findings: findings.a, better } }, diff: diffStat(repo, ticket.base, ticket.merge, run, BLIND_EXCLUDES) };
    writeMetrics(aFile, aNow);
    return { status: 'done', exitCode: 0, n: k, hidden, better };
  } finally {
    if (reviewDir) rmSync(reviewDir, { recursive: true, force: true });
    freeLock(dir);
  }
}
