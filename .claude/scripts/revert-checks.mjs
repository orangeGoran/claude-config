#!/usr/bin/env node
// revert-checks.mjs — run the revert checks of the test-review skill in one call.
//
//   node .claude/scripts/revert-checks.mjs --checks <checks .json> --report <report .md> [--baseline]
//
// <checks .json> is a list: [{ "id": "R1", "file": "<repo path>", "find": "<text>", "replace": "<text>",
// "command": "node .claude/scripts/check-slot.mjs one <test file>" }, ...]. The checks run one at a
// time, in list order. For each check the script:
//   1. checks the check: id is letters, digits, - or _; file is a file in the repo; find occurs
//      exactly once; replace is not find; command is the "Test (one file)" or "Test (end to end)"
//      row (node .claude/scripts/check-slot.mjs one|e2e <args>, no shell characters). A bad check is
//      INVALID (<reason>) and runs nothing.
//   2. with --baseline (Codex): runs the command on the unchanged code. A failure is
//      INVALID (sandbox: network) or INVALID (sandbox: baseline failed), and the file is not changed.
//   3. records the hash (git hash-object) and appends the section "## Revert check in progress" to
//      the report (the crash recovery of the skill reads it), then writes find → replace.
//   4. runs the command (no shell) and writes its output to <report name>-revert/<id>.log.
//   5. writes the saved bytes back and compares the hash. A different hash stops the script with
//      exit 3 and keeps the section in the report. Else it removes the section.
//   6. classifies: INVALID (did not load: <marker>) or INVALID (0 tests ran), else KILLED (exit not 0)
//      or SURVIVED (exit 0).
// SIGINT, SIGTERM and SIGHUP stop the test, put the file back and remove the section, as step 5.
//
// Output: one line per check ("R1 KILLED · exit 1 · log <path>", then at most 5 failing lines,
// indented), then "revert-checks: <k> killed, <s> survived, <i> invalid". No output line is a
// check-slot done line, so `check-slot.mjs wait` waits for the end of the whole script.
// Exit: 0 when every check has a result; 2 on bad arguments or a bad checks file; 3 when a file did
// not come back byte for byte; 130/143/129 on a signal.
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, realpathSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';

const USAGE = 'usage: node .claude/scripts/revert-checks.mjs --checks <checks .json> --report <report .md> [--baseline]';
const SLOT = '.claude/scripts/check-slot.mjs';
/** The output markers of a test run that did not load or did not run (the INVALID markers of the skill). */
export const LOAD_MARKERS = ['SyntaxError', 'ReferenceError', 'Cannot find module', 'Test suite failed to run', 'Failed to load', 'No test files found'];
const NETWORK_RE = /\bEPERM\b|\bEACCES\b.*\b(listen|connect)\b|\b(listen|connect)\b.*\bEACCES\b|Operation not permitted/;
const ZERO_TESTS_RE = /^(?:ℹ|#) tests 0$|^Tests:\s+0 total$|^0 passing\b/m;
const FAIL_LINE_RE = /^\s*(✖|not ok\b|●)/;
const SHELL_CHARS = /[;&|<>`$(){}'"\\*?~!#\n\r]/;

/**
 * Splits a command into its arguments after "node .claude/scripts/check-slot.mjs". Returns the
 * argument list (first one or e2e), or null when the command is not a test-line row or holds shell characters.
 */
export function slotArgs(command) {
  const s = String(command ?? '').trim();
  if (!s || SHELL_CHARS.test(s)) return null;
  const w = s.split(/\s+/);
  if (w[0] !== 'node' || w[1] !== SLOT || !['one', 'e2e'].includes(w[2])) return null;
  if (w[2] === 'one' && w.length < 4) return null;
  return w.slice(2);
}

/** Counts how often `needle` occurs in `text` (no overlaps). Returns 0 for an empty needle. */
export function countOf(text, needle) {
  if (!needle) return 0;
  let n = 0;
  for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + needle.length)) n += 1;
  return n;
}

/**
 * Checks one check against the repo at `root`. Returns null when the check can run, else the reason
 * of its INVALID result ("find not unique", "command", ...).
 */
export function problemOf(check, root) {
  const c = check || {};
  if (!/^[A-Za-z0-9_-]+$/.test(String(c.id ?? ''))) return 'id';
  if (typeof c.find !== 'string' || typeof c.replace !== 'string' || !c.find) return 'find or replace missing';
  if (c.find === c.replace) return 'replace is find';
  if (!slotArgs(c.command)) return 'command';
  if (typeof c.file !== 'string' || !c.file || path.isAbsolute(c.file)) return 'file';
  const abs = path.resolve(root, c.file);
  if (!existsSync(abs) || !statSync(abs).isFile()) return 'file not found';
  const real = realpathSync(abs);
  if (path.relative(realpathSync(root), real).startsWith('..')) return 'file outside the repo';
  if (countOf(readFileSync(abs, 'utf8'), c.find) !== 1) return 'find not unique';
  return null;
}

/**
 * Gives the result of one test run from its exit code and output: KILLED, SURVIVED or
 * INVALID (<reason>). A load marker or 0 tests make the run INVALID.
 */
export function classify(code, output) {
  const out = String(output);
  const marker = LOAD_MARKERS.find((m) => out.includes(m));
  if (code !== 0 && marker) return `INVALID (did not load: ${marker})`;
  if (/\[check-slot\] cannot run:/.test(out)) return 'INVALID (test line: cannot run)';
  if (ZERO_TESTS_RE.test(out)) return 'INVALID (0 tests ran)';
  return code === 0 ? 'SURVIVED' : 'KILLED';
}

/** Gives the "Revert check in progress" section of the skill for one check (the crash recovery reads it). */
export function progressSection(check, hash) {
  const fence = (t) => { const f = '`'.repeat(Math.max(3, ...[...String(t).matchAll(/`+/g)].map((m) => m[0].length + 1))); return `${f}\n${t}\n${f}`; };
  return `\n## Revert check in progress\nid: ${check.id} · file: ${check.file} · hash: ${hash}\nfind:\n${fence(check.find)}\nreplace:\n${fence(check.replace)}\n`;
}

const hashOf = (root, file) => execFileSync('git', ['hash-object', '--', file], { cwd: root, encoding: 'utf8' }).trim();

/** Runs one test-line command in `root` with no shell. Resolves { code, output }; `onChild` gets the child process. */
function runSlot(root, args, onChild) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SLOT, ...args], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    onChild(child);
    let output = '';
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    child.on('error', (e) => { output += `\n${e.message}\n`; });
    child.on('close', (code, signal) => { onChild(null); resolve({ code: code ?? (signal ? 128 : 1), output }); });
  });
}

/** Gives at most `max` failing lines of a test output, indented, with no line that starts at column 0. */
export function failLines(output, max = 5) {
  return String(output).split('\n').filter((l) => FAIL_LINE_RE.test(l)).slice(0, max).map((l) => '    ' + l.trim());
}

/**
 * Runs the checks of `checks` in `root` and appends progress sections to `report`. Returns
 * { results: [{ id, file, command, result, exit, log }], code } where code is the exit code of the CLI.
 */
export async function runChecks({ root, checks, report, baseline = false, log = console.log }) {
  const results = [];
  const logDir = report.replace(/\.md$/, '') + '-revert';
  let active = null; // the applied check: { abs, file, original, hash, section }
  let child = null; // the running test command
  const track = (c) => { child = c; };

  const readReport = () => (existsSync(report) ? readFileSync(report, 'utf8') : '');
  const putBack = () => {
    const a = active;
    if (!a) return true;
    writeFileSync(a.abs, a.original);
    const same = hashOf(root, a.file) === a.hash;
    if (same) writeFileSync(report, readReport().replace(a.section, ''));
    active = null;
    return same;
  };
  const onSignal = (sig, code) => () => {
    if (child) child.kill('SIGTERM');
    const ok = putBack();
    log(ok ? `revert-checks: stopped by ${sig}; the file is back` : `revert-checks: stopped by ${sig}; the file did NOT come back: see "## Revert check in progress" in ${report}`);
    process.exit(ok ? code : 3);
  };
  const handlers = [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]].map(([s, c]) => [s, onSignal(s, c)]);
  for (const [s, h] of handlers) process.on(s, h);

  try {
    for (const check of checks) {
      const base = { id: String(check?.id ?? '?'), file: String(check?.file ?? ''), command: String(check?.command ?? ''), exit: null, log: null };
      const bad = problemOf(check, root);
      if (bad) { results.push({ ...base, result: `INVALID (${bad})` }); log(`${base.id} INVALID (${bad})`); continue; }
      const args = slotArgs(check.command);
      mkdirSync(logDir, { recursive: true });
      const logFile = path.join(logDir, `${check.id}.log`);
      if (baseline) {
        const b = await runSlot(root, args, track);
        if (b.code !== 0) {
          writeFileSync(path.join(logDir, `${check.id}-baseline.log`), b.output);
          const result = NETWORK_RE.test(b.output) ? 'INVALID (sandbox: network)' : 'INVALID (sandbox: baseline failed)';
          results.push({ ...base, result, exit: b.code, log: path.join(logDir, `${check.id}-baseline.log`) });
          log(`${check.id} ${result} · exit ${b.code}`);
          continue;
        }
      }
      const abs = path.resolve(root, check.file);
      const original = readFileSync(abs);
      const hash = hashOf(root, check.file);
      const section = progressSection(check, hash);
      writeFileSync(report, readReport() + section);
      active = { abs, file: check.file, original, hash, section };
      writeFileSync(abs, original.toString('utf8').replace(check.find, () => check.replace));
      const r = await runSlot(root, args, track);
      writeFileSync(logFile, r.output);
      if (!putBack()) {
        log(`${check.id} STOP: ${check.file} did not come back byte for byte; the section stays in ${report}`);
        return { results, code: 3 };
      }
      const result = classify(r.code, r.output);
      results.push({ ...base, result, exit: r.code, log: logFile });
      log(`${check.id} ${result} · exit ${r.code} · log ${path.relative(root, logFile)}`);
      if (result === 'KILLED') for (const l of failLines(r.output)) log(l);
    }
  } finally {
    if (active) putBack();
    for (const [s, h] of handlers) process.off(s, h);
  }
  const n = (re) => results.filter((x) => re.test(x.result)).length;
  log(`revert-checks: ${n(/^KILLED/)} killed, ${n(/^SURVIVED/)} survived, ${n(/^INVALID/)} invalid`);
  return { results, code: 0 };
}

/** Reads the arguments, runs the checks and returns the exit code. */
export async function main(argv = process.argv.slice(2)) {
  const opt = { baseline: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--baseline') opt.baseline = true;
    else if (['--checks', '--report'].includes(argv[i]) && argv[i + 1]) opt[argv[i].slice(2)] = argv[++i];
    else { console.error(USAGE); return 2; }
  }
  if (!opt.checks || !opt.report) { console.error(USAGE); return 2; }
  let root, checks;
  try {
    root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
    checks = JSON.parse(readFileSync(path.resolve(opt.checks), 'utf8'));
  } catch (e) { console.error(`revert-checks: ${e.message}`); return 2; }
  if (!Array.isArray(checks) || !checks.length) { console.error('revert-checks: the checks file must hold a list with at least one check'); return 2; }
  const ids = checks.map((c) => c?.id);
  if (new Set(ids).size !== ids.length) { console.error('revert-checks: two checks have the same id'); return 2; }
  const { code } = await runChecks({ root, checks, report: path.resolve(opt.report), baseline: opt.baseline });
  return code;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
