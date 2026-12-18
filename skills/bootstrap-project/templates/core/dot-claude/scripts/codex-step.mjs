#!/usr/bin/env node
// codex-step.mjs — the tree mark, the hook checks and the bookkeeping of a Codex implement or test step.
// auto-pipeline.sh calls it when a step of the session chain runs as one `codex exec` session.
//
//   node .claude/scripts/codex-step.mjs mark --worktree <dir> --out <file>
//   node .claude/scripts/codex-step.mjs check --worktree <dir> --mark <file> --report <r> --phase implement|test
//   node .claude/scripts/codex-step.mjs stays --plan <plan file> [--handoff <file>]
//   node .claude/scripts/codex-step.mjs finish --phase implement|test --report <r> --out <codex last message>
//       --handoff <file> --plan <plan file> --base <ref> --worktree <dir> [--lint <file>]
//   node .claude/scripts/codex-step.mjs sort --worktree <dir> --base <ref> --file <test file> [--file <test file> …]
//   node .claude/scripts/codex-step.mjs open --report <r>
//
// mark   — writes JSON to --out: HEAD, and each changed path of git status (also the ignored files under
//          .claude/, .vscode/ and .codex/) with its status code and the hash of its content. A
//          .claude/bootstrap.json that is not valid JSON → exit 2 and no mark (Codex does not run).
// check  — takes a new mark and compares it with --mark. Prints each changed path (new, gone, other hash),
//          one per line. HEAD moved, or a changed path under .claude/, .vscode/ or .codex/, or a path that
//          matches a rules.protectedPaths glob of .claude/bootstrap.json → sets FAILED: <phase>, adds
//          ## Diagnosis and the Timeline line, and exits 1.
// stays  — exit 0 and one reason line when a test step stays on Claude (a browser test in the plan, or an
//          open owner question in the handoff file). Else exit 1 and the line
//          `codex` (a crash of node also exits 1, with no line, so the launcher keeps the step on Claude).
// finish — reads the result block of the Codex skill (pipeline-implement or pipeline-test). A fallback case
//          → exit 1 and one reason line, nothing written. Else writes the report section, the Timeline
//          lines, the status, the handoff file and the cut line, and exits 0. The `- base failure:` and
//          `- flaky:` lines of ## Test runs are no fallback: they go to ## Tests (also under Open items)
//          and to the handoff file.
// sort   — sorts the test files that still fail after the fix loop of the Codex test step. Prints one
//          result line per file (the form of ## Test runs): a file of the change (committed, uncommitted
//          or untracked) → `- failed: <file> — in the change`; else the file runs alone with
//          "Test (one file)" (check-slot.mjs one): it passes → `- flaky: <file> — passed alone`; it
//          fails → it runs alone in a temporary worktree of --base (a new folder in the temp folder,
//          removed at the end; never the main checkout; a node_modules folder of the worktree root is
//          linked into it): it fails there with the same failing test names (names on both sides,
//          each branch name also on the base) → `- base failure: <file>:<line> — <test name>`; the
//          branch run gives no test names → `- failed: <file> — fails on the branch with no test
//          names to compare: <last line>`; the base run gives none → `- failed: <file> — fails on
//          the branch; the base run gives no test names: <last line>`; else `- failed: <file> —
//          fails on the branch, not on <base>: <test name>`. Exit 0 when no line says `- failed:`,
//          else 1.
// open   — reads the fallback line of the report and the Codex test result block after a fallback
//          (<report without .md>-codex-test.txt), and prints the open files for the Claude test
//          session. Exit 0: `open: <k> files (<f> failed, <s> sandbox)`, `codex scoped: <text>`,
//          `attempt: <n>`, one `failed <file>` or `sandbox <file>` line per open file, then the
//          `- base failure:` and `- flaky:` lines of the block. Exit 1: one line `full: <reason>`
//          (the Claude test session runs the full step).
//
// Exit 0 = done, 1 = refused, fallback or a failed file (sort), 2 = a bad call or an error.
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, lstatSync, readlinkSync, realpathSync, existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';
import { statusEntries, gitIn } from './ship.mjs';
import { checkReport, addTimeline, writeAtomic } from './run-report.mjs';
import { globToRegExp, globHit } from './lane-check.mjs';
import { flakyFiles } from './suite-mark.mjs';

const OPTIONS = {
  mark: { need: ['worktree', 'out'], may: [] },
  check: { need: ['worktree', 'mark', 'report', 'phase'], may: [] },
  stays: { need: ['plan'], may: ['handoff'] },
  finish: { need: ['phase', 'report', 'out', 'handoff', 'plan', 'base', 'worktree'], may: ['lint'] },
  sort: { need: ['worktree', 'base', 'file'], may: [], many: ['file'] },
  open: { need: ['report'], may: [] },
};
const USAGE = 'usage: codex-step.mjs <mark|check|stays|finish|sort|open> [options] (see the head of the file)';

/**
 * The folders that Codex must never change: Claude Code protects them, and Codex runs no Claude hooks.
 * The rules.protectedPaths globs of .claude/bootstrap.json come on top (protectedPatterns).
 */
export const PROTECTED = ['.claude', '.vscode', '.codex'];

/** Parses the command and its options. Throws an Error on an unknown command, option or value. */
export function parseArgs(argv) {
  const [cmd, ...args] = argv;
  const spec = OPTIONS[cmd];
  if (!spec) throw new Error('unknown command');
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const name = args[i].startsWith('--') ? args[i].slice(2) : '';
    const many = (spec.many || []).includes(name);
    if (![...spec.need, ...spec.may].includes(name) || (opts[name] !== undefined && !many)) throw new Error(`unknown or repeated option: ${args[i]}`);
    const value = args[++i];
    if (value === undefined || value === '' || value.startsWith('--')) throw new Error(`bad value for --${name}`);
    opts[name] = many ? [...(opts[name] || []), value] : value;
  }
  for (const name of spec.need) if (opts[name] === undefined) throw new Error(`--${name} is missing`);
  if (opts.phase !== undefined && !['implement', 'test'].includes(opts.phase)) throw new Error('--phase must be implement or test');
  if (opts.base?.startsWith('-')) throw new Error('--base is a ref');
  return { cmd, opts };
}

const git = (args, cwd) => execFileSync('git', args, { cwd, env: { ...process.env, GIT_LITERAL_PATHSPECS: '1' }, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const out = (cwd, args) => git(args, cwd).toString('utf8').trim();

/** Returns the status entries of the protected folders, also the ignored files there (`!!`). */
export function protectedEntries(root) {
  return git(['status', '--porcelain=v1', '-z', '--no-renames', '--ignored', '--untracked-files=all', '--', ...PROTECTED], root)
    .toString().split('\0').filter(Boolean).map((entry) => ({ xy: entry.slice(0, 2), path: entry.slice(3) }));
}

/**
 * Returns the rules.protectedPaths globs of <root>/.claude/bootstrap.json as RegExps of repo paths
 * (globToRegExp of lane-check.mjs; an absolute glob is dropped). No file, a root that is not an object,
 * or no list → []. Throws when the file cannot be read for another reason, or is not valid JSON.
 */
export function protectedPatterns(root) {
  const file = path.join(root, '.claude', 'bootstrap.json');
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  return patternsOf(text, file);
}

/** Returns the rules.protectedPaths globs of a bootstrap.json text as RegExps (see protectedPatterns). Throws on bad JSON. */
function patternsOf(text, name) {
  let answers;
  try { answers = JSON.parse(text); } catch (e) { throw new Error(`${name}: bad JSON (${e.message})`); }
  if (!answers || typeof answers !== 'object') return [];
  const globs = answers.rules?.protectedPaths;
  return (Array.isArray(globs) ? globs.filter((x) => typeof x === 'string' && x !== '') : []).map(globToRegExp).filter(Boolean);
}

/** Returns the rules.protectedPaths globs of the committed .claude/bootstrap.json (HEAD), or [] when HEAD has no valid file. */
function headPatterns(root) {
  try { return patternsOf(out(root, ['show', 'HEAD:.claude/bootstrap.json']), 'HEAD:.claude/bootstrap.json'); } catch { return []; }
}

/**
 * Tells if a path is in a protected folder (or is that folder), or matches one of the patterns (protectedPatterns).
 * A pattern that matches a parent folder of the path also protects the path (gitignore rule of the Claude path
 * rules: `src/generated` protects `src/generated/api.js`).
 */
export function isProtected(p, patterns = []) {
  if (PROTECTED.some((d) => p === d || p.startsWith(`${d}/`))) return true;
  return globHit(p, patterns);
}

/**
 * Returns the content hash of each path: `git hash-object` and the exec bit for a file, the link text hash for
 * a symlink, `dir` for a folder (`commit:<sha>` for a nested repo), `gone` for a path that does not exist.
 */
export function workHashes(root, paths) {
  const hashes = new Map(), files = [];
  for (const p of paths) {
    let st;
    try { st = lstatSync(path.join(root, p)); } catch { hashes.set(p, 'gone'); continue; }
    if (st.isSymbolicLink()) hashes.set(p, `link:${gitIn(['hash-object', '--stdin'], readlinkSync(path.join(root, p)), root).toString().trim()}`);
    else if (st.isDirectory()) {
      let h = 'dir';
      if (existsSync(path.join(root, p, '.git'))) {
        try { h = `commit:${out(path.join(root, p), ['rev-parse', 'HEAD'])}`; } catch { /* a nested repo with no commit */ }
      }
      hashes.set(p, h);
    } else files.push({ p, x: st.mode & 0o111 ? 'x' : '-' });
  }
  // one git call per 200 files: one call per file is slow in a big change
  for (let i = 0; i < files.length; i += 200) {
    const part = files.slice(i, i + 200);
    const got = out(root, ['hash-object', '--', ...part.map((f) => f.p)]).split('\n');
    part.forEach((f, j) => hashes.set(f.p, `${got[j]}:${f.x}`));
  }
  return hashes;
}

/** Takes a tree mark of the worktree: `{ head, paths: { <path>: '<xy> <hash>' } }`. */
export function takeMark(root) {
  const entries = [...statusEntries(root), ...protectedEntries(root)];
  const hashes = workHashes(root, [...new Set(entries.map((e) => e.path))]);
  const paths = {};
  for (const e of entries) paths[e.path] = `${e.xy} ${hashes.get(e.path)}`;
  return { head: out(root, ['rev-parse', 'HEAD']), paths };
}

/** Returns the paths that are new, gone or changed between two marks, sorted. */
export function changedPaths(before, after) {
  const all = new Set([...Object.keys(before.paths || {}), ...Object.keys(after.paths || {})]);
  return [...all].filter((p) => (before.paths || {})[p] !== (after.paths || {})[p]).sort();
}

/**
 * Returns the text of each `## <name>` section of a markdown text: lines up to the next `## ` heading.
 * A `## Question <n>` heading (the owner's question format) does not end a section: it is a line of it.
 */
function sections(text) {
  const map = new Map();
  let name = null;
  for (const line of String(text).replace(/\r\n?/g, '\n').split('\n')) {
    const m = /^## (?!Question \d)(.+?)\s*$/.exec(line);
    if (m) { name = m[1]; if (!map.has(name)) map.set(name, []); continue; }
    if (name !== null) map.get(name).push(line);
  }
  return map;
}

/** Returns the first text of a block of lines, with a leading `- ` removed, or ''. */
const firstText = (lines) => (lines.find((l) => l.trim()) || '').trim().replace(/^- /, '');

/** Tells if a handoff file has an open owner question: an `## Open (owner) questions` section with text that does not start with "none". */
export function handoffQuestion(handoffText) {
  for (const [name, lines] of sections(handoffText)) {
    if (!/^Open (owner )?questions$/i.test(name)) continue;
    const t = firstText(lines);
    if (t && !/^none\b/i.test(t)) return true;
  }
  return false;
}

/**
 * Returns the reason why a test step stays on Claude, or null.
 * Reasons: the plan's `## Browser test` section does not start with "None" (the browser test is a Claude skill),
 * or the handoff file has an open owner question. An AI output check runs on Codex: Codex has full access.
 */
export function staysReason(planText, handoffText = '') {
  const s = sections(planText);
  if (s.has('Browser test') && !/^None\b/.test(firstText(s.get('Browser test')))) return 'browser test in the plan';
  if (handoffQuestion(handoffText)) return 'open owner question in the handoff file';
  return null;
}

const STEP_LINE = /^- Step \d+: (done|skipped) — \S/;

/**
 * Parses the result block of a Codex step (the last message of pipeline-implement or pipeline-test).
 * Returns `{ ok: true, summary, steps, questions, runs, lint }` for a complete `## Result: done` block,
 * else `{ ok: false, reason }`: the reason of `## Result: failed — <reason>`, `incomplete result: <part>`,
 * `sandbox: <files>` or `tests failed: <files>` (test only).
 */
export function parseResult(text, phase) {
  const body = String(text ?? '').replace(/\r\n?/g, '\n').split('\n').filter((l) => !/^```/.test(l.trim())).join('\n');
  if (!body.trim()) return { ok: false, reason: 'no result block' };
  const lines = body.split('\n');
  const result = lines.find((l) => /^## Result\b/.test(l));
  const failed = result && /^## Result: failed — (.+)$/.exec(result.replace(/\s+$/, ''));
  if (failed) return { ok: false, reason: failed[1].trim() };
  if (!result || result.replace(/\s+$/, '') !== '## Result: done') return { ok: false, reason: 'incomplete result: ## Result: done' };
  const s = sections(body);
  const filled = (name) => (s.get(name) || []).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim());
  const summary = filled('Summary');
  if (!summary.length) return { ok: false, reason: 'incomplete result: ## Summary' };
  const res = { ok: true, summary, steps: [], questions: [], runs: [], lint: [] };
  if (phase === 'implement') {
    res.steps = filled('Steps').filter((l) => STEP_LINE.test(l));
    if (!res.steps.length) return { ok: false, reason: 'incomplete result: ## Steps' };
    // the questions stay word for word, with their blank lines
    res.questions = sectionLines(body, 'Open questions').map((l) => l.replace(/\s+$/, ''));
    if (!res.questions.length) return { ok: false, reason: 'incomplete result: ## Open questions' };
  } else {
    res.runs = filled('Test runs');
    if (!res.runs.length) return { ok: false, reason: 'incomplete result: ## Test runs' };
  }
  res.lint = filled('Lint');
  if (!res.lint.length) return { ok: false, reason: 'incomplete result: ## Lint' };
  if (phase === 'test') {
    const fileOf = (l) => l.replace(/^- (sandbox|failed): /, '').split(' — ')[0].trim();
    const sandbox = res.runs.filter((l) => /^- sandbox: /.test(l)).map(fileOf);
    if (sandbox.length) return { ok: false, reason: `sandbox: ${sandbox.join(', ')}` };
    const fails = res.runs.filter((l) => /^- failed: /.test(l)).map(fileOf);
    if (fails.length) return { ok: false, reason: `tests failed: ${fails.join(', ')}` };
    // a done test step names at least one scoped run; other text is no evidence that a test ran
    if (!res.runs.some((l) => /^- scoped: \S/.test(l))) return { ok: false, reason: 'incomplete result: - scoped: line' };
  }
  return res;
}

/** Tells if the open questions of a result say "none" (the same rule as handoffQuestion, so "None — reason" is no question). */
const noQuestion = (questions) => !questions.length || /^none\b/i.test(firstText(questions));

/** Returns the report text with the status line `## Status: <status>`. */
export function setStatus(text, status) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => /^## Status:/.test(l));
  if (at >= 0) lines[at] = `## Status: ${status}`;
  return lines.join('\n');
}

/**
 * Returns the report text with the section `## <name>` set to the lines: an existing section is replaced,
 * else the section goes before `## Timeline` (at the end when the report has no Timeline).
 */
export function setSection(text, name, body) {
  const lines = text.split('\n');
  const block = [`## ${name}`, '', ...body, ''];
  const at = lines.findIndex((l) => l.replace(/\s+$/, '') === `## ${name}`);
  if (at >= 0) {
    let end = lines.findIndex((l, i) => i > at && /^## /.test(l));
    if (end < 0) end = lines.length;
    lines.splice(at, end - at, ...block);
    return lines.join('\n');
  }
  const tl = lines.findIndex((l) => l.replace(/\s+$/, '') === '## Timeline');
  if (tl < 0) return `${text.replace(/\n*$/, '\n\n')}${block.join('\n')}`;
  lines.splice(tl, 0, ...block);
  return lines.join('\n');
}

/** Returns the report text with the lines added to `## Diagnosis` (the section is made at the end when it is missing). */
export function addDiagnosis(text, add) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.replace(/\s+$/, '') === '## Diagnosis');
  if (at < 0) return `${text.replace(/\n*$/, '\n\n')}## Diagnosis\n\n${add.join('\n')}\n`;
  let end = lines.findIndex((l, i) => i > at && /^## /.test(l));
  if (end < 0) end = lines.length;
  let last = at;
  for (let i = at + 1; i < end; i++) if (lines[i].trim()) last = i;
  lines.splice(last + 1, 0, ...(last === at ? [''] : []), ...add);
  return lines.join('\n');
}

/** Returns the lines of the `## <name>` section of a text, without the blank lines at its start and end. */
function sectionLines(text, name) {
  const lines = sections(text).get(name) || [];
  let a = 0, b = lines.length;
  while (a < b && !lines[a].trim()) a++;
  while (b > a && !lines[b - 1].trim()) b--;
  return lines.slice(a, b);
}

/** The result lines of a test step that are no failure of the change: a failure that is on the base too, and a test that passed alone. */
const NOT_THE_CHANGE = /^- (base failure|flaky): \S/;

/** Returns the Open items lines of the `- base failure:` and `- flaky:` lines of ## Test runs (not from this change). */
export function openItems(runs) {
  return runs.filter((l) => NOT_THE_CHANGE.test(l)).map((l) => `${l} (not from this change)`);
}

/** Builds the handoff file text after a Codex step. */
export function handoffText({ slug, plan, branch, worktree, base, mergeBase, diffStat, phase, res, oldHandoff, lintText }) {
  const next = phase === 'implement' ? 'Test' : 'Verify';
  const oldQ = sectionLines(oldHandoff, 'Open owner questions');
  const keptQ = oldQ.length && !/^none\b/i.test(firstText(oldQ)) ? oldQ : [];
  const newQ = phase === 'implement' && !noQuestion(res.questions) ? res.questions : [];
  const questions = [...keptQ, ...(keptQ.length && newQ.length ? [''] : []), ...newQ];
  const decisions = sectionLines(oldHandoff, 'Decisions');
  const tests = phase === 'test' ? res.runs : ['None yet: the Test phase writes them.'];
  const out = [
    `# Handoff — ${slug}`, '',
    `- **Plan**: ${plan}`,
    `- **Branch**: ${branch}`,
    `- **Worktree**: ${worktree}`,
    `- **Base commit**: ${mergeBase} (\`git merge-base HEAD ${base}\`)`,
    `- **Phase done**: ${phase === 'implement' ? 'Implement' : 'Implement, Test'} (the ${phase} step ran on Codex). Next: ${next}.`, '',
    `## git diff --stat ${base}`, '', '```', ...(diffStat ? diffStat.split('\n') : ['(no change)']), '```', '',
    '## Test commands and results', '', ...tests, ...res.lint.map((l) => `- lint: ${l.replace(/^- /, '')}`), '',
    '## Review findings', '', 'None yet.', '',
    '## Decisions', '', ...(decisions.length ? decisions : ['None.']), '',
    '## Open owner questions', '', ...(questions.length ? questions : ['None.']), '',
    '## Browser-retest scope', '', 'None yet.', '',
  ];
  if (lintText !== null && lintText !== undefined) out.push('## Lint after Codex', '', ...String(lintText).replace(/\n+$/, '').split('\n'), '');
  return out.join('\n');
}

/** Reads a file, or returns '' when it does not exist. */
const readOr = (file, fallback = '') => { try { return readFileSync(file, 'utf8'); } catch { return fallback; } };

/** Refuses a path that is a symlink (a write never goes through a link to another file). */
function noLink(file, what) {
  let st;
  try { st = lstatSync(file); } catch { return; }
  if (st.isSymbolicLink()) throw new Error(`${what} is a symlink`);
}

/** Runs the check command. Returns its exit code. */
function checkCommand(opts, now) {
  const root = path.resolve(opts.worktree);
  const file = checkReport(root, opts.report);
  const before = JSON.parse(readFileSync(opts.mark, 'utf8'));
  if (!before || typeof before.head !== 'string' || typeof before.paths !== 'object') throw new Error('the mark file is not a mark');
  let patterns, patternError;
  try { patterns = protectedPatterns(root); } catch (e) { patternError = e; }
  const after = takeMark(root);
  const changed = changedPaths(before, after);
  if (patternError) {
    // a bootstrap.json that Codex broke is a protected change (exit 1, with its path); else the check cannot run.
    // The globs of the committed file still name the other protected paths that Codex changed.
    if (!changed.includes(path.posix.join('.claude', 'bootstrap.json'))) throw patternError;
    patterns = headPatterns(root);
  }
  const bad = changed.filter((p) => isProtected(p, patterns));
  const reasons = [];
  if (after.head !== before.head) reasons.push(`codex made a commit (HEAD ${before.head.slice(0, 7)} → ${after.head.slice(0, 7)})`);
  if (bad.length) reasons.push(`codex changed ${bad.join(', ')}`);
  if (!reasons.length) { changed.forEach((p) => console.log(p)); return 0; }
  let text = setStatus(readFileSync(file, 'utf8'), `FAILED: ${opts.phase}`);
  text = addDiagnosis(text, [...reasons.map((r) => `- ${r}.`),
    '- Codex runs no Claude hooks; check the change by hand, then Resume.']);
  text = addTimeline(text, [`codex hook checks: failed (${reasons.join('; ')})`], now);
  writeAtomic(file, text);
  console.log(`refused: ${reasons.join('; ')}`);
  return 1;
}

/** Runs the finish command. Returns its exit code. */
function finishCommand(opts, now) {
  const root = path.resolve(opts.worktree);
  const file = checkReport(root, opts.report);
  const res = parseResult(readOr(opts.out), opts.phase);
  if (!res.ok) { console.log(res.reason); return 1; }
  const slug = path.basename(file, '.md');
  noLink(opts.handoff, '--handoff');
  const oldHandoff = readOr(opts.handoff);
  const lintText = opts.lint ? readOr(opts.lint, null) : null;
  const facts = {
    slug, plan: path.relative(root, path.resolve(root, opts.plan)) || opts.plan, worktree: root, base: opts.base, phase: opts.phase, res, oldHandoff, lintText,
    branch: out(root, ['branch', '--show-current']),
    mergeBase: out(root, ['merge-base', 'HEAD', opts.base]).slice(0, 7),
    diffStat: out(root, ['diff', '--stat', opts.base]),
  };
  const name = opts.phase === 'implement' ? 'Implementation' : 'Tests';
  const body = [`Engine: Codex (pipeline-${opts.phase}).`, '', ...res.summary, ''];
  // a `## Question <n>` heading would end the report section: it becomes `#### Question <n>` there
  if (opts.phase === 'implement') body.push('### Steps', '', ...res.steps, '', '### Open questions', '', ...res.questions.map((l) => l.replace(/^## (?=Question \d)/, '#### ')), '');
  else {
    body.push('### Test runs', '', ...res.runs, '');
    const open = openItems(res.runs);
    if (open.length) body.push('**Open items:**', ...open, '');
  }
  body.push('### Lint', '', ...res.lint);
  const lines = opts.phase === 'implement'
    ? res.steps.map((l) => l.replace(/^- /, ''))
    : res.runs.filter((l) => /^- scoped: /.test(l)).map((l) => `codex ${l.replace(/^- /, '')}`);
  const cut = opts.phase === 'implement' ? 'handoff: written; Test starts in a new session' : 'handoff: written; Verify starts in a new session';
  let text = setSection(readFileSync(file, 'utf8'), name, body);
  text = addTimeline(text, [...lines, `${opts.phase} engine: codex`, cut], now);
  text = setStatus(text, opts.phase === 'implement' ? 'IMPLEMENTED' : 'TESTED');
  // the handoff file first, then one report write: a failed write leaves the report as it was,
  // so the fallback to Claude never meets a report that already says the phase is done
  writeAtomic(opts.handoff, handoffText(facts));
  writeAtomic(file, text);
  console.log(`${opts.phase} engine: codex`);
  return 0;
}

/**
 * Removes the marker and the run time of a test name line: `✖ name (2.5ms)`, `✕ name (5 ms)` (Jest)
 * and `× name 3ms` (Vitest) → `name`.
 */
const testName = (l) => l.replace(/^(✖|✕|×) /, '').replace(/^not ok \d+ - /, '').replace(/ \(\d+(\.\d+)? ?m?s\)$/, '')
  .replace(/^(.*\S) \d+(\.\d+)?m?s$/, (all, name) => (/^× /.test(l) ? name : all)).trim();

/**
 * The failure summary lines of other test runners, each with the name of the failing test:
 * Vitest `FAIL <file> > <suite> > <name>`, Jest `● <suite> › <name>` (not `● Console`, not
 * `● Test suite failed to run` and not a warning header that ends in `:`, such as `● Validation Warning:`:
 * these are no test), pytest `FAILED <file>::<name> - <message>`.
 */
const SUMMARY_LINES = [
  /^FAIL\s+\S+\s+>\s+(.+)$/,
  /^● (?!Console$|Test suite failed to run$)(.*[^:])$/,
  /^FAILED \S+?::(.+?)(?: - .*)?$/,
];

/**
 * Returns the failing tests of a test output: `[{ name, at }]`, where at is `<file>:<line>` or ''.
 * With a node:test summary ("✖ failing tests:"), its `test at <file>:<line>:<col>` + `✖ <name>` pairs;
 * else the summary lines of Vitest, Jest and pytest (SUMMARY_LINES), with no place; else each `✖ <name>`,
 * `not ok <n> - <name>`, `✕ <name>` (Jest) or `× <name>` (Vitest) line, with no place.
 * No duplicates, in their order.
 */
export function failingTests(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim());
  const found = new Map();
  const add = (name, place = '') => { if (name && !found.has(name)) found.set(name, place); };
  const at = lines.lastIndexOf('✖ failing tests:');
  if (at >= 0) {
    let place = '';
    for (const l of lines.slice(at + 1)) {
      const m = /^test at (\S+):(\d+):\d+$/.exec(l);
      if (m) { place = `${m[1].replace(/^file:\/\//, '')}:${m[2]}`; continue; }
      if (/^✖ \S/.test(l)) { add(testName(l), place); place = ''; }
    }
  } else {
    for (const l of lines) for (const re of SUMMARY_LINES) { const m = re.exec(l); if (m) { add(m[1].trim()); break; } }
    if (!found.size) for (const l of lines) if (/^(✖ \S|not ok \d+ - \S|✕ \S|× \S)/.test(l)) add(testName(l));
  }
  return [...found].map(([name, place]) => ({ name, at: place }));
}

/** The "Test (one file)" row script: check-slot.mjs next to this script. */
const CHECK_SLOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-slot.mjs');

/**
 * Runs one test file alone with the "Test (one file)" row in a folder (the worktree, or the base worktree:
 * check-slot.mjs reads the command from the .claude/bootstrap.json of that folder). Returns `{ code, out }`.
 */
function runAlone(cwd, file) {
  const r = spawnSync(process.execPath, [CHECK_SLOT, 'one', file], { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return { code: r.status ?? 1, out: `${r.stdout || ''}${r.stderr || ''}` };
}

/** Returns the last line of a text that is not empty and not the `[check-slot] done:` line. */
const lastLine = (text) => String(text).split('\n').map((l) => l.trim()).filter((l) => l && !/^\[check-slot\] done:/.test(l)).at(-1) || 'no output';

/**
 * Sorts the test files that still fail after the fix loop (see sort at the head of the file).
 * Returns the result lines, one per file, in the order of the files. runOne(cwd, file) → { code, out }
 * runs one file alone (a test hook; the default is the "Test (one file)" row).
 */
export function sortFailures({ root, base, files, runOne = runAlone }) {
  const lines = [];
  let tree = null, tmp = null, treeError = null;
  const baseTree = () => {
    if (tree || treeError) return tree;
    try {
      tmp = mkdtempSync(path.join(os.tmpdir(), 'codex-base-'));
      const dir = path.join(tmp, 'tree');
      git(['worktree', 'add', '--detach', '--quiet', dir, base], root);
      tree = dir;
      if (existsSync(path.join(root, 'node_modules')) && !existsSync(path.join(dir, 'node_modules'))) symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'));
    } catch (e) { treeError = String(e.stderr || e.message || e).trim().split('\n')[0]; }
    return tree;
  };
  try {
    for (const name of [...new Set(files)]) {
      // only a file of the change is "in the change" without a run: a scoped test of it runs alone first
      const fl = flakyFiles(root, base, null, [name], { scoped: false });
      if (fl.reason) { lines.push(`- failed: ${name} — ${/^touched/.test(fl.reason) ? 'in the change' : fl.reason}`); continue; }
      const file = fl.rerun[0];
      const branch = runOne(root, file);
      if (branch.code === 0) { lines.push(`- flaky: ${file} — passed alone`); continue; }
      const branchTests = failingTests(branch.out);
      if (!baseTree()) { lines.push(`- failed: ${file} — fails alone; no base check (${treeError})`); continue; }
      const onBase = runOne(tree, file);
      const first = branchTests[0];
      if (onBase.code === 0) { lines.push(`- failed: ${file} — fails on the branch, not on ${base}${first ? `: ${first.name}` : ''}`); continue; }
      // a base failure needs the same failing tests on both sides: a missing name is no evidence
      if (!first) { lines.push(`- failed: ${file} — fails on the branch with no test names to compare: ${lastLine(branch.out)}`); continue; }
      const baseNames = new Set(failingTests(onBase.out).map((t) => t.name));
      if (!baseNames.size) { lines.push(`- failed: ${file} — fails on the branch; the base run gives no test names: ${lastLine(onBase.out)}`); continue; }
      const extra = branchTests.find((t) => !baseNames.has(t.name));
      if (extra) { lines.push(`- failed: ${file} — fails on the branch, not on ${base}: ${extra.name}`); continue; }
      lines.push(`- base failure: ${first.at || file} — ${first.name}`);
    }
  } finally {
    if (tree) { try { git(['worktree', 'remove', '--force', tree], root); } catch { /* the folder goes below */ } }
    if (tmp) rmSync(tmp, { recursive: true, force: true });
    if (tmp) { try { git(['worktree', 'prune'], root); } catch { /* git prunes it later */ } }
  }
  return lines;
}

/** The fallback reasons of finish for open test work: only then did a Codex scoped run finish. */
const OPEN_REASON = /^(tests failing$|tests failed: |sandbox: )/;

/**
 * Reads the open test work after a Codex test step fell back to Claude.
 * text is the Codex test result block, reportText the run report.
 * Returns `{ scoped, attempt, failed, sandbox, notChange }` when the Claude test session may run only
 * the open files, else `{ full: <reason> }` (the session runs the full test step). The checks, in order:
 * the last `test engine: codex → claude (<reason>)` line (a reason of open test work, after the last
 * `codex test: started` line), no lint errors of the Codex test step, no `after codex: partial <n>`
 * line for the current count of Codex test steps, a `## Result: done` or `## Result: failed — tests
 * failing` block with ## Summary and ## Lint filled, a `- scoped:` line, and at least one `- failed:`
 * or `- sandbox:` line.
 */
export function openWork(text, reportText) {
  const report = String(reportText ?? '').replace(/\r\n?/g, '\n').split('\n');
  const startedAt = report.map((l, i) => (/— codex test: started\s*$/.test(l) ? i : -1)).filter((i) => i >= 0);
  const attempt = startedAt.length;
  let fallbackAt = -1, reason = null;
  report.forEach((l, i) => {
    const m = /(?:^|\s)test engine: codex → claude \((.+)\)\s*$/.exec(l);
    if (m) { fallbackAt = i; reason = m[1]; }
  });
  if (fallbackAt < 0) return { full: 'no fallback line' };
  if (attempt && fallbackAt < startedAt.at(-1)) return { full: 'stale fallback line' };
  if (!OPEN_REASON.test(reason)) return { full: `fallback: ${reason}` };
  // only the lint errors of the last Codex test step count: an earlier step's errors were fixed before it
  const lastStart = attempt ? startedAt.at(-1) : -1;
  if (report.some((l, i) => i > lastStart && /codex hook checks: lint errors\b.*-codex-test-lint\.txt/.test(l))) return { full: 'lint errors after codex' };
  if (report.some((l) => { const m = /after codex: partial (\d+)\s*$/.exec(l); return m && Number(m[1]) === attempt; })) return { full: 'partial step ran before' };
  // the code fences go, as in parseResult
  const body = String(text ?? '').replace(/\r\n?/g, '\n').split('\n').filter((l) => !/^```/.test(l.trim())).join('\n');
  if (!body.trim()) return { full: 'no result block' };
  const result = (body.split('\n').find((l) => /^## Result\b/.test(l)) || '').replace(/\s+$/, '');
  if (result !== '## Result: done' && result !== '## Result: failed — tests failing') {
    return { full: `result: ${result.replace(/^## Result\b:?\s*/, '') || 'none'}` };
  }
  const s = sections(body);
  const filled = (name) => (s.get(name) || []).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim());
  for (const name of ['Summary', 'Lint']) if (!filled(name).length) return { full: `incomplete result: ## ${name}` };
  const runs = filled('Test runs');
  const scopedLine = runs.find((l) => /^- scoped: \S/.test(l));
  if (!scopedLine) return { full: 'no - scoped: line' };
  const fileOf = (l) => l.replace(/^- (sandbox|failed): /, '').split(' — ')[0].trim();
  const failed = [...new Set(runs.filter((l) => /^- failed: /.test(l)).map(fileOf))];
  // a file with both lines is listed once, as failed
  const sandbox = [...new Set(runs.filter((l) => /^- sandbox: /.test(l)).map(fileOf))].filter((f) => !failed.includes(f));
  if (!failed.length && !sandbox.length) return { full: 'nothing open' };
  return { scoped: scopedLine.replace(/^- /, ''), attempt, failed, sandbox, notChange: runs.filter((l) => NOT_THE_CHANGE.test(l)) };
}

/** Runs the open command. Returns its exit code. */
function openCommand(opts) {
  if (!/\.md$/.test(opts.report)) { console.error(`codex-step open: --report must end in .md\n${USAGE}`); return 2; }
  let reportText;
  try { reportText = readFileSync(opts.report, 'utf8'); } catch { console.error(`codex-step open: the report cannot be read: ${opts.report}`); return 2; }
  const w = openWork(readOr(opts.report.replace(/\.md$/, '-codex-test.txt')), reportText);
  if (w.full) { console.log(`full: ${w.full}`); return 1; }
  console.log(`open: ${w.failed.length + w.sandbox.length} files (${w.failed.length} failed, ${w.sandbox.length} sandbox)`);
  // the same text as the `codex scoped:` Timeline line of finish
  console.log(`codex ${w.scoped}`);
  console.log(`attempt: ${w.attempt}`);
  w.failed.forEach((f) => console.log(`failed ${f}`));
  w.sandbox.forEach((f) => console.log(`sandbox ${f}`));
  w.notChange.forEach((l) => console.log(l));
  return 0;
}

/** Runs one command and returns its exit code. */
export function main(argv, now = new Date()) {
  let cmd, opts;
  try { ({ cmd, opts } = parseArgs(argv)); } catch (e) { console.error(`codex-step: ${e.message}\n${USAGE}`); return 2; }
  try {
    if (cmd === 'mark') {
      const root = path.resolve(opts.worktree);
      // a bad bootstrap.json stops the step before Codex runs (the launcher falls back to Claude), not after it
      protectedPatterns(root);
      const mark = takeMark(root);
      noLink(opts.out, '--out');
      writeAtomic(opts.out, `${JSON.stringify(mark)}\n`);
      return 0;
    }
    if (cmd === 'check') return checkCommand(opts, now);
    if (cmd === 'stays') {
      let plan;
      try { plan = readFileSync(opts.plan, 'utf8'); } catch { console.error(`codex-step stays: the plan cannot be read: ${opts.plan}`); return 2; }
      const reason = staysReason(plan, opts.handoff ? readOr(opts.handoff) : '');
      if (!reason) { console.log('codex'); return 1; }
      console.log(reason);
      return 0;
    }
    if (cmd === 'sort') {
      if (opts.base.startsWith('-')) throw new Error('--base is a ref');
      const lines = sortFailures({ root: path.resolve(opts.worktree), base: opts.base, files: opts.file });
      lines.forEach((l) => console.log(l));
      return lines.some((l) => /^- failed: /.test(l)) ? 1 : 0;
    }
    if (cmd === 'open') return openCommand(opts);
    return finishCommand(opts, now);
  } catch (e) {
    console.error(`codex-step ${cmd}: ${String(e.stderr || e.message || e).trim().split('\n')[0]}`);
    return 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
