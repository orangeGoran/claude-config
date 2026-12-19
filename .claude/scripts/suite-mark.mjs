#!/usr/bin/env node
// suite-mark.mjs — record the files of a green full test run, and check them before the next one.
//
//   node .claude/scripts/suite-mark.mjs start <suite> --report <report .md> --base <ref> [--version-file <path>]
//   node .claude/scripts/suite-mark.mjs record <suite> --report <report .md>
//   node .claude/scripts/suite-mark.mjs check <suite> --report <report .md>
//   node .claude/scripts/suite-mark.mjs covers e2e --report <report .md>
//   node .claude/scripts/suite-mark.mjs covers full --report <report .md> --base <ref> [--version-file <path>]
//   node .claude/scripts/suite-mark.mjs scope full --base <ref> [--version-file <path>] [--report <report .md> [--only tests]]
//   node .claude/scripts/suite-mark.mjs flaky full --base <ref> [--version-file <path>] --file <path> [--file <path> …]
//
// <suite> matches ^[a-z0-9]+$ (the pipeline skills use "full" and "e2e").
// start  — run right before the full command. Deletes the mark of the suite and writes the
//          pending mark <report dir>/<slug>-suite-<suite>.pending.json with the entries of now.
// record — run right after the full command passed. When no counted file changed during the
//          run, writes the mark <report dir>/<slug>-suite-<suite>.json (exit 0); else exit 2.
//          It deletes the pending mark in every outcome.
// check  — exit 0: no counted file changed since the mark; exit 1: a counted file changed;
//          exit 2: no mark, a bad mark or an error. A run never reuses a suite on exit 2.
// covers — suite e2e or full. Reads the regular expressions of <repo root>/.claude/bootstrap.json
//          when it runs (e2e: pipeline.e2ePaths; full: pipeline.unitPaths), and matches the
//          changed files against them. e2e: the files that changed since the e2e mark (no mark is
//          exit 2). full: the files that changed since the full mark, or, when there is no mark
//          file, the change against the merge base with --base (a version-only raise of the
//          version file does not count); full also matches the paths under .plans/ and
//          changelog.d/ that differ from the merge base, so a bad base is always exit 2.
//          Exit 0: no changed file matches ("not covered: …"); exit 1: one or more match, or a
//          submodule whose content is not known ("covered: …"); exit 2: no list (missing or
//          empty), a bad answers file or pattern, no mark (e2e), a bad mark, a bad base (full),
//          usage or an error. A run never skips the suite on exit 1 or 2. It only reads: it
//          never writes or deletes a mark.
// scope  — suite full only. Picks the scoped unit tests of the change (the paths that differ from
//          the merge base with --base): a changed test file itself, else the test files that reach
//          the path through the import graph (directly or through other files: imports at every
//          step; path texts only at the first step from a JS or TS path, or when a unit test file
//          or a test support file holds the text; a text that names a folder links nothing), else
//          the test files whose text holds the name key of the path. Exit 0: line 1
//          "scoped: <k> test files (<n> changed files)", line 2 "no test: <list>" or "no test:
//          none", then each test file on its own line; exit 1: "unknown submodule: …" or "odd test
//          file name: …" (run the full suite); exit 2: usage, a bad answers file or pattern, a bad
//          base or an error. With --report and a full mark, the change is the counted paths that differ
//          from the mark (the version file of the mark counts), and line 1 adds " since the green
//          run at <HH:MM>"; with --report and no mark file, the merge base as above; a bad mark is
//          exit 2. --only tests (needs --report): exit 1 "no green run: <mark file>" when there is
//          no mark file, or "not only test files: <list>" when a path that differs from the mark is
//          not a unit test file by its name, or is one whose name (no last extension) another unit
//          test file holds (a helper), or a path under .plans/ or changelog.d/ that differs from
//          the merge base matches pipeline.unitPaths; else the scope output above.
// flaky  — suite full only. Exit 0: every --file is a unit test file that the change does not touch
//          (not in the change and not a scoped test of it): "rerun alone: <k> test files", then each
//          file; exit 1: "not a test file: …", "unknown submodule: …" or "touched by the change: …";
//          exit 2: usage, a bad answers file or pattern, a bad base or an error.
//          codex-step.mjs sort calls it with only the change as touched.
//          flaky takes no --report; scope and flaky only read: they never write or delete a mark.
//          For scope and flaky, a unit test file is a test file by its name that is not end to end
//          and, when pipeline.unitTestFiles of <repo root>/.claude/bootstrap.json is set, matches
//          one of its patterns.
//
// The files: the changes against the merge base (git diff, committed or not) plus the untracked
// files that git does not ignore. Edits under .plans/ and changelog.d/ and the version field of
// the version file do not count. A submodule that pipeline.generatedSubmodules of
// <repo root>/.claude/bootstrap.json names (the repo writes its files, for example an OpenAPI
// export) counts by its commit only: its uncommitted files do not count. An entry is <git mode>:<content hash>, so the mark survives the
// commit of the same content. Writes only the two mark files next to the report.
//
// importGraph() and testsOf() take an optional last argument (opts) that changes one part of the
// graph (the folder rule, the text links, the name key, the walk through test files, or the walk
// through the given paths). { folders: true, textLinks: 'all' } gives the old rule. The commands
// never pass it; scripts that measure the scope do.
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { readFileSync, writeFileSync, renameSync, rmSync, lstatSync, readlinkSync, realpathSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';

const SUITE_RE = /^[a-z0-9]+$/;
// a SHA-1 or a SHA-256 repository
const SHA_RE = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
// entries that always count as changed: the content of the submodule is not known
const ALWAYS_CHANGED = new Set(['160000:uninitialized', '160000:dirty', '160000:unregistered']);
const MAX_LISTED = 20;
const VERSION_MASK = '<version>';
// a unit or end-to-end test file by its name: a __tests__/ folder, or a .test. / .spec. part
export const TEST_FILE_RE = /(^|\/)__tests__\/|[._-](test|spec)\.[^/]+$/;
// the extension of a code file (a snapshot, a fixture or a doc is not a test file)
export const TEST_EXT_RE = /\.([cm]?[jt]sx?|py|go|rb|rs|java|kt|cs|php|swift|dart|exs?)$/;
// an end-to-end file: a path segment or a name part "e2e"
export const E2E_PART_RE = /(^|[/._-])e2e([/._-]|$)/;
// a name key shorter than this finds no test (too many false matches)
const MIN_KEY = 3;
const USAGE = [
  'usage:',
  '  node .claude/scripts/suite-mark.mjs start <suite> --report <report .md> --base <ref> [--version-file <path>]',
  '  node .claude/scripts/suite-mark.mjs record <suite> --report <report .md>',
  '  node .claude/scripts/suite-mark.mjs check <suite> --report <report .md>',
  '  node .claude/scripts/suite-mark.mjs covers e2e --report <report .md>',
  '  node .claude/scripts/suite-mark.mjs covers full --report <report .md> --base <ref> [--version-file <path>]',
  '  node .claude/scripts/suite-mark.mjs scope full --base <ref> [--version-file <path>] [--report <report .md> [--only tests]]',
  '    --report: with a green full run (the full mark), the change is the files changed since that run.',
  '    --only tests: exit 1 unless every file changed since the green full run is a unit test file.',
  '  node .claude/scripts/suite-mark.mjs flaky full --base <ref> [--version-file <path>] --file <path> [--file <path> …]',
  '<suite> matches ^[a-z0-9]+$ (for example full, e2e).',
].join('\n');

/** Runs git with the arguments in the folder cwd, with no shell. Returns the output as a Buffer. */
export function git(args, cwd) {
  return execFileSync('git', args, { cwd, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

const lines0 = (buf) => buf.toString('utf8').split('\0').filter((s) => s !== '');
const oneLine = (buf) => buf.toString('utf8').replace(/\r?\n$/, '');

/** Returns the git blob hash of the bytes (the value of `git hash-object`). */
export function blobHash(buf) {
  return createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

/** Returns true for a path whose edits never count (.plans/**, changelog.d/**). */
export function ignored(p) {
  return p.startsWith('.plans/') || p.startsWith('changelog.d/');
}

/** Returns the mark file of the suite: <report dir>/<report name without .md>-suite-<suite>.json. */
export function markPath(report, suite) {
  return path.join(path.dirname(report), `${path.basename(report, '.md')}-suite-${suite}.json`);
}

/** Returns the pending mark file of the suite (the mark path with .pending.json). */
export function pendingPath(report, suite) {
  return markPath(report, suite).replace(/\.json$/, '.pending.json');
}

/**
 * Returns the paths that differ from the base commit (tracked, committed or not; a rename is a
 * delete plus an add), the untracked files that git does not ignore, and every submodule of the
 * index (git diff does not list an unchanged submodule that is not initialized, and such a
 * submodule must always count as changed). Names are kept as they are.
 */
export function changedPaths(cwd, base) {
  const tracked = lines0(git(['diff', '--name-only', '--no-renames', '-z', base, '--'], cwd));
  const untracked = lines0(git(['ls-files', '--others', '--exclude-standard', '-z'], cwd));
  const submodules = lines0(git(['ls-files', '-s', '-z'], cwd)).filter((l) => l.startsWith('160000 ')).map((l) => l.slice(l.indexOf('\t') + 1));
  return [...new Set([...tracked, ...untracked, ...submodules])];
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Masks the top-level version of a package.json-like text. Returns null when it cannot do it safely. */
function versionlessJson(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { return null; }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || typeof obj.version !== 'string') return null;
  const re = new RegExp(`("version"\\s*:\\s*)"${escapeRe(obj.version)}"`);
  if (!re.test(text)) return null;
  const out = text.replace(re, (_m, key) => `${key}"${VERSION_MASK}"`);
  let back;
  try { back = JSON.parse(out); } catch { return null; }
  // a nested "version" key with the same value must not be the one replaced
  return isDeepStrictEqual(back, { ...obj, version: VERSION_MASK }) ? out : null;
}

/** Masks the version line of the first [package], [project] or [tool.poetry] table. Returns null when it has none. */
function versionlessToml(text) {
  const parts = text.split(/(?<=\n)/);
  const head = parts.findIndex((l) => /^\s*\[(package|project|tool\.poetry)\]\s*(#.*)?\r?\n?$/.test(l));
  if (head < 0) return null;
  for (let i = head + 1; i < parts.length; i++) {
    if (/^\s*\[/.test(parts[i])) break;
    const m = parts[i].match(/^(\s*version\s*=\s*)"[^"]*"(\s*(#.*)?\r?\n?)$/);
    if (m) {
      parts[i] = `${m[1]}"${VERSION_MASK}"${m[2]}`;
      return parts.join('');
    }
  }
  return null;
}

/**
 * Returns the bytes of the version file with only its version value replaced by "<version>"
 * (.json: the top-level "version"; .toml: the version of [package], [project] or [tool.poetry]).
 * Any other file, or a file it cannot read safely, comes back as it is.
 */
export function versionlessText(p, buf) {
  const text = buf.toString('utf8');
  const ext = path.extname(p).toLowerCase();
  const out = ext === '.json' ? versionlessJson(text) : ext === '.toml' ? versionlessToml(text) : null;
  return out === null ? buf : Buffer.from(out, 'utf8');
}

/** Returns true when the base commit or the index records the path as a submodule (mode 160000). */
function isSubmodule(cwd, base, rel) {
  const inIndex = lines0(git(['ls-files', '-s', '-z', '--', rel], cwd)).some((l) => l.startsWith('160000 '));
  if (inIndex) return true;
  return Boolean(base) && lines0(git(['ls-tree', '-z', base, '--', rel], cwd)).some((l) => l.startsWith('160000 '));
}

/**
 * Returns the entry of a path in the work tree: null (missing), 120000:<hash> (a symlink),
 * 160000:<commit> or 160000:uninitialized|dirty|unregistered (a folder; a submodule that
 * pipeline.generatedSubmodules names is never dirty), or
 * 100644|100755:<hash> (a file; the version file without its version value).
 */
export function entryOf(cwd, p, versionFile, base) {
  const abs = path.join(cwd, p);
  let st;
  try {
    st = lstatSync(abs);
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
    throw e;
  }
  if (st.isSymbolicLink()) return '120000:' + blobHash(readlinkSync(abs, { encoding: 'buffer' }));
  if (st.isDirectory()) {
    const rel = p.replace(/\/+$/, '');
    if (!isSubmodule(cwd, base, rel)) return '160000:unregistered';
    let top;
    try { top = oneLine(git(['-C', abs, 'rev-parse', '--show-toplevel'], cwd)); } catch { return '160000:uninitialized'; }
    if (realpathSync(top) !== realpathSync(abs)) return '160000:uninitialized';
    const head = '160000:' + oneLine(git(['-C', abs, 'rev-parse', 'HEAD'], cwd));
    // a generated submodule counts by its commit: the repo itself writes its uncommitted files
    if (git(['-C', abs, 'status', '--porcelain=v1', '-z', '--untracked-files=all'], cwd).length > 0) return generatedSubmodulesOf(cwd).includes(rel) ? head : '160000:dirty';
    return head;
  }
  const mode = st.mode & 0o100 ? '100755' : '100644';
  const buf = readFileSync(abs);
  return `${mode}:${blobHash(p === versionFile ? versionlessText(p, buf) : buf)}`;
}

/** Returns the entry of a path in the base commit, in the same form as entryOf (null when the base has no such path). */
export function baseEntry(cwd, base, p, versionFile) {
  const rel = p.replace(/\/+$/, '');
  const rec = lines0(git(['ls-tree', '-z', base, '--', rel], cwd)).find((l) => l.slice(l.indexOf('\t') + 1) === rel);
  if (!rec) return null;
  const [mode, type, object] = rec.slice(0, rec.indexOf('\t')).split(' ');
  if (mode === '160000') return `160000:${object}`;
  if (type !== 'blob') return `${mode}:${type}`;
  const blob = git(['cat-file', 'blob', object], cwd);
  if (mode === '120000') return '120000:' + blobHash(blob);
  return `${mode}:${blobHash(rel === versionFile ? versionlessText(rel, blob) : blob)}`;
}

/**
 * Returns {p, now, want} for each counted path whose entry now differs from the mark (or from the
 * base, for a path the mark does not hold), sorted by path.
 */
export function changedEntries(cwd, mark) {
  const paths = new Set([...changedPaths(cwd, mark.base), ...Object.keys(mark.files)].filter((p) => !ignored(p)));
  const changed = [];
  for (const p of [...paths].sort()) {
    const now = entryOf(cwd, p, mark.versionFile, mark.base);
    const want = Object.hasOwn(mark.files, p) ? mark.files[p] : baseEntry(cwd, mark.base, p, mark.versionFile);
    if (ALWAYS_CHANGED.has(now) || ALWAYS_CHANGED.has(want) || now !== want) changed.push({ p, now, want });
  }
  return changed;
}

/** Returns the counted paths whose entry now differs from the mark (or from the base, for a path the mark does not hold), sorted. */
export function compare(cwd, mark) {
  return changedEntries(cwd, mark).map((x) => x.p);
}

/** Returns the reason why the mark is bad, or null when it is good. A pending mark needs no recordedAt. */
export function badMark(m, suite, pending) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return 'not an object';
  if (m.v !== 1) return `v is ${JSON.stringify(m.v)}, not 1`;
  if (m.suite !== suite) return `suite is ${JSON.stringify(m.suite)}, not ${suite}`;
  if (typeof m.base !== 'string' || !SHA_RE.test(m.base)) return 'base is not a commit';
  if (!(m.versionFile === null || typeof m.versionFile === 'string')) return 'versionFile is not a string or null';
  if (!m.files || typeof m.files !== 'object' || Array.isArray(m.files)) return 'files is not an object';
  if (!Object.values(m.files).every((e) => e === null || typeof e === 'string')) return 'files holds a value that is not a string or null';
  if (!pending && (typeof m.recordedAt !== 'string' || Number.isNaN(Date.parse(m.recordedAt)))) return 'recordedAt is not a date';
  return null;
}

/** Reads and checks a mark file. Returns {mark} or {reason}. */
function readMark(file, suite, pending) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (e) { return { reason: e.code === 'ENOENT' ? 'missing' : e.message }; }
  let m;
  try { m = JSON.parse(text); } catch { return { reason: 'bad JSON' }; }
  const reason = badMark(m, suite, pending);
  return reason ? { reason } : { mark: m };
}

/** Writes JSON through a temp file in the same folder and a rename, so no reader sees half a file. */
function writeAtomic(file, data) {
  const tmp = `${file}.tmp-${process.pid}`;
  try {
    writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
    renameSync(tmp, file);
  } finally {
    rmSync(tmp, { force: true });
  }
}

const show = (p) => (/[\n\r]/.test(p) ? JSON.stringify(p) : p);
const hhmm = (iso) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Returns the list text of changed paths: at most 20 names, then "… and <n> more". */
export function listPaths(paths) {
  const head = paths.slice(0, MAX_LISTED).map(show).join(', ');
  return paths.length > MAX_LISTED ? `${head}, … and ${paths.length - MAX_LISTED} more` : head;
}

/**
 * Reads pipeline.<key> of <root>/.claude/bootstrap.json and returns the list of RegExp.
 * Returns [] when the file, the pipeline key or the field is missing. Throws when the file is
 * not valid JSON, the field is not a list of texts, or a text is not a valid regular expression.
 */
function pathsOf(root, key) {
  const { file, list } = answersList(root, key);
  return list.map((x) => {
    try { return new RegExp(x); } catch { throw new Error(`${file}: pipeline.${key}: ${JSON.stringify(x)} is not a valid regular expression`); }
  });
}

/**
 * Reads pipeline.<key> of <root>/.claude/bootstrap.json and returns {file, list} (list: the texts,
 * [] when the file, the pipeline key or the field is missing). Throws when the file is not valid
 * JSON or the field is not a list of texts.
 */
function answersList(root, key) {
  const file = path.join(root, '.claude', 'bootstrap.json');
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return { file, list: [] };
    throw e;
  }
  let answers;
  try { answers = JSON.parse(text); } catch (e) { throw new Error(`${file}: bad JSON (${e.message})`); }
  const list = answers && typeof answers === 'object' ? answers.pipeline?.[key] : undefined;
  if (list === undefined || list === null) return { file, list: [] };
  if (!Array.isArray(list) || !list.every((x) => typeof x === 'string')) throw new Error(`${file}: pipeline.${key} is not a list of texts`);
  return { file, list };
}

/**
 * Reads pipeline.generatedSubmodules of <root>/.claude/bootstrap.json and returns the submodule
 * paths (no trailing slash) whose files the repo writes itself, for example an OpenAPI export.
 * Returns [] when the file, the pipeline key or the field is missing. Throws when the file is not
 * valid JSON or the field is not a list of texts.
 */
export function generatedSubmodulesOf(root) {
  return answersList(root, 'generatedSubmodules').list.map((x) => x.replace(/\/+$/, ''));
}

/**
 * Reads pipeline.e2ePaths of <root>/.claude/bootstrap.json and returns the list of RegExp.
 * Returns [] when the file, the pipeline key or the field is missing. Throws when the file is
 * not valid JSON, the field is not a list of texts, or a text is not a valid regular expression.
 */
export function e2ePathsOf(root) {
  return pathsOf(root, 'e2ePaths');
}

/**
 * Reads pipeline.unitPaths of <root>/.claude/bootstrap.json and returns the list of RegExp (the
 * paths that the unit suite covers). Returns [] when the file, the pipeline key or the field is
 * missing. Throws when the file is not valid JSON, the field is not a list of texts, or a text is
 * not a valid regular expression.
 */
export function unitPathsOf(root) {
  return pathsOf(root, 'unitPaths');
}

/**
 * Reads pipeline.unitTestFiles of <root>/.claude/bootstrap.json and returns the list of RegExp (the
 * test files that the unit runner finds; [] = every unit test file by its name). Returns [] when
 * the file, the pipeline key or the field is missing. Throws when the file is not valid JSON, the
 * field is not a list of texts, or a text is not a valid regular expression.
 */
export function unitTestFilesOf(root) {
  return pathsOf(root, 'unitTestFiles');
}

/** Returns the paths of changed that match one of the patterns, in their order. */
export function coveredPaths(changed, patterns) {
  return changed.filter((p) => patterns.some((re) => re.test(p)));
}

/** Returns the version file path in the repo-relative form (no "./", forward slashes), or null. */
function normalVersionFile(v) {
  return v ? path.posix.normalize(v.replace(/\\/g, '/')).replace(/^\.\//, '') : null;
}

/** Returns true for a path that has the name of a test file (unit or end to end) and a code extension. */
function testShaped(p) {
  return TEST_FILE_RE.test(p) && TEST_EXT_RE.test(p);
}

/** Returns true when the list of unit test file patterns is empty or one of its patterns matches the path p. */
function inUnitList(p, unitTestPatterns) {
  return !unitTestPatterns.length || unitTestPatterns.some((re) => re.test(p));
}

/**
 * Returns true for a path that is a unit test file: a test file by its name, not ignored, not end
 * to end and, when unitTestPatterns (pipeline.unitTestFiles) is not empty, a match of one of them.
 */
export function isUnitTestPath(p, e2ePatterns, unitTestPatterns = []) {
  return !ignored(p) && testShaped(p) && !E2E_PART_RE.test(p) && !e2ePatterns.some((re) => re.test(p)) && inUnitList(p, unitTestPatterns);
}

/** Returns the files of the repo that exist: tracked plus untracked, not ignored by git. */
function repoFiles(root) {
  const tracked = lines0(git(['ls-files', '-z'], root));
  const untracked = lines0(git(['ls-files', '--others', '--exclude-standard', '-z'], root));
  return [...new Set([...tracked, ...untracked])].filter((p) => existsSync(path.join(root, p)));
}

/**
 * Returns the change against the merge base of HEAD and base: {change, unknown}. change = the
 * counted paths (not under .plans/ or changelog.d/) whose entry now differs from the merge base
 * (committed, uncommitted and untracked; a version-only raise of the version file does not count),
 * sorted. unknown = the paths of a submodule whose content is not known.
 */
export function changeOf(root, base, versionFile) {
  const mb = oneLine(git(['merge-base', 'HEAD', base], root));
  const change = [];
  const unknown = [];
  for (const p of changedPaths(root, mb).filter((x) => !ignored(x)).sort()) {
    const now = entryOf(root, p, versionFile, mb);
    const want = baseEntry(root, mb, p, versionFile);
    if (ALWAYS_CHANGED.has(now) || ALWAYS_CHANGED.has(want)) unknown.push(p);
    else if (now !== want) change.push(p);
  }
  return { change, unknown };
}

/**
 * Returns the name key of a path, or null. The key is the base name without its last extension
 * (case.service.ts → case.service). When another repo file has the same base name, the key is the
 * parent folder name (skill-5-ship/SKILL.md → skill-5-ship); a root file with such a name has no
 * key. A key shorter than 3 characters is null. baseNameCount maps a base name to its count of
 * files (the path itself included).
 */
export function nameKey(p, baseNameCount) {
  const clean = p.replace(/\/+$/, '');
  const base = path.posix.basename(clean);
  let key;
  if ((baseNameCount.get(base) ?? 0) > 1) {
    const dir = path.posix.dirname(clean);
    if (dir === '.' || dir === '') return null;
    key = path.posix.basename(dir);
  } else {
    const dot = base.lastIndexOf('.');
    key = dot > 0 ? base.slice(0, dot) : base;
  }
  return key.length >= MIN_KEY ? key : null;
}

// a file that the import graph reads (JS and TS); the graph has no links out of other files
const GRAPH_EXT_RE = /\.(?:[cm]?[jt]sx?)$/;
const RESOLVE_EXTS = ['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.mts', '.cts'];
const JS_TO_TS = [[/\.js$/, ['.ts', '.tsx']], [/\.mjs$/, ['.mts']], [/\.cjs$/, ['.cts']]];
// a quoted text with no newline, or a template literal (an escaped backtick does not end it); a
// comment, or a regex literal (a "/" at a line start or after one of ( , = : [ ! & | ? { } ;),
// outside a text matches first and gives no text, so a quote in it pairs with nothing
const TEXT_RE = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|(?<=(?:^|[\n(,=:[!&|?{};])[ \t]*)\/(?![/*])(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/|'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\[\s\S])*)`/g;

/** Returns the JSON text with the comments and the trailing commas removed, both only outside a string. */
function plainJson(text) {
  const scan = (src, step) => {
    let out = '';
    for (let i = 0; i < src.length; i++) {
      if (src[i] === '"') {
        let j = i + 1;
        while (j < src.length && src[j] !== '"') j += src[j] === '\\' ? 2 : 1;
        out += src.slice(i, j + 1);
        i = j;
        continue;
      }
      const r = step(src, i);
      if (r === null) out += src[i];
      else { out += r.add; i = r.to; }
    }
    return out;
  };
  const noComments = scan(text, (s, i) => {
    if (s[i] === '/' && s[i + 1] === '/') {
      const end = s.indexOf('\n', i);
      return end < 0 ? { add: '', to: s.length } : { add: '\n', to: end };
    }
    if (s[i] === '/' && s[i + 1] === '*') {
      const end = s.indexOf('*/', i + 2);
      return { add: ' ', to: end < 0 ? s.length : end + 1 };
    }
    return null;
  });
  return scan(noComments, (s, i) => (s[i] === ',' && /^,\s*[}\]]/.test(s.slice(i, i + 200)) ? { add: '', to: i } : null));
}

/**
 * Reads one config file (a repo-relative path) and the configs that its "extends" names with a
 * relative path ("./" or "../"; a package name is skipped; a later entry of a list wins), as
 * TypeScript merges them: an option of the file wins over the one it extends. Returns
 * {baseUrl, paths, pathsDir} (baseUrl relative to the root and resolved from the folder of the file
 * that sets it; pathsDir = the folder of the file that sets paths), or null when the file does not
 * parse. seen stops a loop of extends.
 */
function tsConfigOptions(root, rel, seen) {
  if (seen.has(rel)) return { baseUrl: undefined, paths: undefined, pathsDir: '.' };
  seen.add(rel);
  let json;
  // a byte order mark (editors on Windows write one) is not valid JSON; trimStart() removes it;
  // a stack overflow (RangeError) is no parse error: it goes on to the caller
  try { json = JSON.parse(plainJson(readFileSync(path.join(root, rel), 'utf8').trimStart())); } catch (e) {
    if (e instanceof RangeError) throw e;
    return null;
  }
  if (!json || typeof json !== 'object') return null;
  const dir = path.posix.dirname(rel);
  let merged = { baseUrl: undefined, paths: undefined, pathsDir: '.' };
  const parents = typeof json.extends === 'string' ? [json.extends] : Array.isArray(json.extends) ? json.extends : [];
  for (const ext of parents) {
    if (typeof ext !== 'string' || !/^\.\.?\//.test(ext)) continue;
    let parent = path.posix.join(dir, ext);
    if (!existsSync(path.join(root, parent)) && !parent.endsWith('.json')) parent += '.json';
    if (!existsSync(path.join(root, parent))) continue;
    const got = tsConfigOptions(root, parent, seen);
    if (!got) continue;
    merged = {
      baseUrl: got.baseUrl ?? merged.baseUrl,
      paths: got.paths ?? merged.paths,
      pathsDir: got.paths ? got.pathsDir : merged.pathsDir,
    };
  }
  const opts = json.compilerOptions;
  if (opts && typeof opts === 'object') {
    if (typeof opts.baseUrl === 'string') merged.baseUrl = path.posix.join(dir, opts.baseUrl);
    if (opts.paths && typeof opts.paths === 'object') { merged.paths = opts.paths; merged.pathsDir = dir; }
  }
  return merged;
}

/**
 * Reads compilerOptions.paths and baseUrl of <root>/tsconfig.json, else <root>/jsconfig.json, also
 * from the configs that it extends with a relative path. Returns a list of {key, star, targets}
 * (targets relative to the root: from baseUrl, else from the folder of the file that sets paths).
 * Returns [] when no file exists or the root file does not parse.
 */
function tsAliases(root) {
  for (const name of ['tsconfig.json', 'jsconfig.json']) {
    if (!existsSync(path.join(root, name))) continue;
    const opts = tsConfigOptions(root, name, new Set());
    if (!opts || !opts.paths) return [];
    const from = opts.baseUrl ?? opts.pathsDir;
    const out = [];
    for (const [key, list] of Object.entries(opts.paths)) {
      if (!Array.isArray(list)) continue;
      const star = key.endsWith('*');
      const targets = list.filter((t) => typeof t === 'string').map((t) => path.posix.join(from, t));
      out.push({ key: star ? key.slice(0, -1) : key, star, targets });
    }
    return out;
  }
  return [];
}

// the end of the text right before an import text: from, import, import( or require(, then spaces
// (pathTexts() skips the spaces and the block comments right before the text first)
const IMPORT_BEFORE_RE = /(?<![\w$.])(?:from|import|import\s*\(|require\s*\()\s*$/;
// how far back the import check looks from the end of the code before the text
const IMPORT_LOOKBACK = 64;

/**
 * Returns the path texts of a JS or TS file: a list of {t, imp}. The texts are quoted texts, comma
 * runs of them joined with "/", and template literals, not in comments or regex literals. imp is
 * true when the text is in an import position: a quoted text or a template literal with no "${",
 * directly after from, import, import( or require( (spaces and block comments in between are
 * allowed, for example a webpackChunkName comment between import( and the text). A comma run is
 * never an import. A text that is in an import position at least once has imp true.
 */
function pathTexts(text) {
  const found = [];
  const isImport = (start) => {
    // skip back over all the spaces and the block comments right before the text (a magic comment of a bundler)
    let end = start;
    for (;;) {
      while (end > 0 && /\s/.test(text[end - 1])) end--;
      if (end < 2 || text[end - 1] !== '/' || text[end - 2] !== '*') break;
      const open = text.lastIndexOf('/*', end - 3);
      if (open < 0) break;
      end = open;
    }
    return IMPORT_BEFORE_RE.test(text.slice(Math.max(0, end - IMPORT_LOOKBACK), end));
  };
  for (const m of text.matchAll(TEXT_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    // a comment or a regex literal: no text
    if (m[1] === undefined && m[2] === undefined && m[3] === undefined) continue;
    if (m[3] !== undefined) {
      const at = m[3].indexOf('${');
      if (at < 0) found.push({ t: m[3], start, end, quoted: false, imp: isImport(start) });
      else if (m[3].slice(0, at).endsWith('/')) found.push({ t: m[3].slice(0, at), start, end, quoted: false, imp: false });
      continue;
    }
    found.push({ t: m[1] ?? m[2], start, end, quoted: true, imp: isImport(start) });
  }
  const out = new Map();
  const add = (t, imp) => out.set(t, (out.get(t) ?? false) || imp);
  let run = [];
  const flush = () => {
    if (run.length > 1) add(run.map((x) => x.t).join('/'), false);
    run = [];
  };
  for (const x of found) {
    add(x.t, x.imp);
    if (!x.quoted) { flush(); continue; }
    const prev = run[run.length - 1];
    if (prev && !/^\s*,\s*$/.test(text.slice(prev.end, x.start))) flush();
    run.push(x);
  }
  flush();
  return [...out]
    .filter(([t]) => t !== '' && !t.startsWith('node:') && !t.includes('://') && !/\s/.test(t))
    .map(([t, imp]) => ({ t, imp }));
}

/**
 * Returns the import graph of the repo: a Map from a repo path to the Set of repo paths that link
 * to it (its importers). files = the repo files; extra = paths that do not exist any more but can
 * be link targets (deleted files of the change). Only a JS or TS file that is not under .plans/ or
 * changelog.d/ has links out: each import and each path text in it (a quoted text, a comma run of
 * quoted texts joined with "/", a template literal; not in a comment or a regex literal) that resolves to a target file, against the
 * folder of the file, the repo root, or (for a text with a "/") a parent folder of the file. A text
 * may name a target with no extension, a folder with an index file, or a .js name of a .ts file.
 * The folder rule (only with opts.folders): a text with a "/" that names a folder (from the folder
 * of the file or the root) links to every file below it (a text that ends with "/" does so also
 * when the folder has an index file); "..", "../", "/" and a bare word link no folder. A text that
 * ends with "/" never links to the index file of the folder. The aliases of compilerOptions.paths
 * in the root tsconfig.json or jsconfig.json (also from the configs that it extends with a
 * relative path) resolve from baseUrl, else from the folder of the file that sets paths.
 * opts.folders (default false): true → a text that names a folder links to the files below it (the
 * folder rule above); with false, such a text links to no file, and the other links stay.
 * opts.importsOnly (default false): true → only the texts in an import position link (a quoted text
 * or a template literal directly after from, import, import( or require(), with the same candidates
 * and aliases; a comma run never does.
 */
export function importGraph(root, files, extra = [], opts = {}) {
  const folders = opts.folders === true;
  const importsOnly = opts.importsOnly === true;
  const targets = new Set([...files, ...extra]);
  const below = new Map();
  for (const f of targets) {
    for (let d = path.posix.dirname(f); d !== '.' && d !== '/' && d !== ''; d = path.posix.dirname(d)) {
      if (!below.has(d)) below.set(d, []);
      below.get(d).push(f);
    }
  }
  const aliases = tsAliases(root);
  const graph = new Map();
  const link = (to, from) => {
    if (to === from) return;
    if (!graph.has(to)) graph.set(to, new Set());
    graph.get(to).add(from);
  };
  // the files a candidate path names; folder = the folder rule may apply; dirText = the text ends
  // with "/" (a folder, never a module name), so the folder rule wins over an index file in it
  const resolveOne = (c, folder, dirText) => {
    const hits = [];
    if (folder && dirText && below.has(c)) return folders ? below.get(c) : [];
    if (targets.has(c)) return [c];
    for (const ext of RESOLVE_EXTS) {
      if (targets.has(c + ext)) hits.push(c + ext);
      if (targets.has(`${c}/index${ext}`)) hits.push(`${c}/index${ext}`);
    }
    if (hits.length) return hits;
    for (const [re, exts] of JS_TO_TS) {
      if (re.test(c)) for (const ext of exts) if (targets.has(c.replace(re, ext))) hits.push(c.replace(re, ext));
    }
    if (hits.length) return hits;
    return folders && folder && below.has(c) ? below.get(c) : [];
  };
  const clean = (c) => c.replace(/\/+$/, '');
  const usable = (c) => c !== '' && c !== '.' && !c.startsWith('..') && !c.startsWith('/');
  for (const file of files) {
    if (!GRAPH_EXT_RE.test(file) || ignored(file)) continue;
    let text;
    try { text = readFileSync(path.join(root, file), 'utf8'); } catch { continue; }
    const dir = path.posix.dirname(file);
    const parents = [];
    for (let d = path.posix.dirname(dir); dir !== '.' && d !== '.' && d !== '/'; d = path.posix.dirname(d)) parents.push(d);
    for (const { t, imp } of pathTexts(text)) {
      if (importsOnly && !imp) continue;
      const dirText = t.endsWith('/');
      const last = t.replace(/\/$/, '').split('/').pop();
      const folderText = t.includes('/') && !t.startsWith('/') && last !== '' && last !== '.' && last !== '..';
      const cands = [[path.posix.join(dir, t), folderText], [path.posix.join('.', t), folderText]];
      if (t.includes('/')) for (const d of parents) cands.push([path.posix.join(d, t), false]);
      for (const a of aliases) {
        if (a.star ? !t.startsWith(a.key) : t !== a.key) continue;
        const rest = a.star ? t.slice(a.key.length) : '';
        for (const target of a.targets) cands.push([path.posix.normalize(target.replace('*', rest)), false]);
      }
      for (const [raw, folder] of cands) {
        const c = clean(raw);
        if (!usable(c)) continue;
        for (const to of resolveOne(c, folder, dirText)) link(to, file);
      }
    }
  }
  return graph;
}

/**
 * Returns the Set of test support files of an import-only graph (importGraph() with importsOnly).
 * The set starts empty and grows until nothing changes: a file joins when it has at least one
 * importer and every importer is in testSet (the unit test files) or already in the set. So a
 * cycle of files that no test imports never joins.
 */
export function testSupportFiles(imports, testSet) {
  const support = new Set();
  for (let grew = true; grew;) {
    grew = false;
    for (const [to, from] of imports) {
      if (support.has(to) || !from.size) continue;
      if ([...from].every((f) => testSet.has(f) || support.has(f))) { support.add(to); grew = true; }
    }
  }
  return support;
}

/**
 * Returns {byPath, testFiles}: for each path the sorted unit test files that test it, and the
 * sorted list of all unit test files of the repo. The tests of a path: the path itself and the unit
 * test files that reach it through the import graph, when it is a unit test file that exists; only
 * the unit test files that reach it through the import graph (no name key) for a deleted unit test
 * file, for example a deleted helper (a deleted test-shaped file outside pipeline.unitTestFiles is
 * treated like any other path); else the unit test files that reach
 * the path through the import graph (directly or through other files), plus the unit test files
 * that the graph cannot read (not JS or TS) whose text holds the name key of the path
 * (case-sensitive); when no test file reaches the path through the graph, the unit test files
 * whose text holds the name key. Each file is read once.
 * The walk (textLinks 'ends', the default): from each node it follows the import links (the
 * import-only graph). It follows a path-text link only at the first step of a walk from a JS or TS
 * path (GRAPH_EXT_RE), or when the file that holds the text is a unit test file or a test support
 * file. The support set starts empty and grows until nothing changes: a file joins when it has at
 * least one importer in the import-only graph and every such importer is a unit test file or
 * already in the set (a cycle of files that no test imports never joins).
 * opts (no opts gives the lists above):
 *   nameKey (default true): false → the name key selects no test file.
 *   folders (default false): passed to importGraph().
 *   textLinks (default 'ends'): 'all' → the walk follows every path-text link at every step. With
 *     'all' and folders true, the lists are those of the old rule.
 *   testWalk (default true): false → a reached unit test file is a test of the path, but the walk
 *     does not go on through it.
 *   cut (default []): repo paths that the walk does not go on through; a cut path that is the path
 *     itself is still walked from.
 */
export function testsOf(root, paths, e2ePatterns, unitTestPatterns = [], opts = {}) {
  const useKey = opts.nameKey !== false;
  const testWalk = opts.testWalk !== false;
  const cut = new Set(opts.cut ?? []);
  const files = repoFiles(root);
  const testFiles = files.filter((p) => isUnitTestPath(p, e2ePatterns, unitTestPatterns)).sort();
  const testSet = new Set(testFiles);
  const otherTests = testFiles.filter((t) => !GRAPH_EXT_RE.test(t));
  const texts = new Map();
  const textOf = (t) => {
    if (!texts.has(t)) texts.set(t, readFileSync(path.join(root, t), 'utf8'));
    return texts.get(t);
  };
  const fileSet = new Set(files);
  const baseCount = new Map();
  for (const f of files) {
    const b = path.posix.basename(f);
    baseCount.set(b, (baseCount.get(b) ?? 0) + 1);
  }
  const folders = opts.folders === true;
  const allTexts = opts.textLinks === 'all';
  const extra = paths.filter((p) => !fileSet.has(p));
  const graph = importGraph(root, files, extra, { folders });
  const imports = allTexts ? graph : importGraph(root, files, extra, { folders, importsOnly: true });
  const support = allTexts ? new Set() : testSupportFiles(imports, testSet);
  // the importers of node n that the walk from p follows
  const importersOf = (n, p) => {
    if (allTexts) return graph.get(n) ?? [];
    const out = new Set(imports.get(n) ?? []);
    const first = n === p && GRAPH_EXT_RE.test(p);
    for (const from of graph.get(n) ?? []) {
      if (first || testSet.has(from) || support.has(from)) out.add(from);
    }
    return out;
  };
  // the unit test files that reach p through the graph, directly or through other files
  const reachedTests = (p) => {
    const seen = new Set([p]);
    const queue = [p];
    const found = [];
    for (let i = 0; i < queue.length; i++) {
      for (const from of importersOf(queue[i], p)) {
        if (seen.has(from)) continue;
        seen.add(from);
        // a test file can be a helper that other tests import: the walk goes on through it
        const isTest = testSet.has(from);
        if (isTest) found.push(from);
        if (cut.has(from) || (isTest && !testWalk)) continue;
        queue.push(from);
      }
    }
    return found;
  };
  const byPath = new Map();
  for (const p of paths) {
    // a test file can be a helper that other tests import (for example __tests__/setup.js): they are its tests too
    if (testSet.has(p)) { byPath.set(p, [...new Set([p, ...reachedTests(p)])].sort()); continue; }
    // a deleted unit test file: only the tests that still import it (a deleted helper); its name key selects nothing
    if (!fileSet.has(p) && testShaped(p) && inUnitList(p, unitTestPatterns)) { byPath.set(p, reachedTests(p).sort()); continue; }
    // the path itself counts once, also when it is deleted (no longer a repo file)
    const base = path.posix.basename(p.replace(/\/+$/, ''));
    const count = (baseCount.get(base) ?? 0) + (fileSet.has(p) ? 0 : 1);
    const key = useKey ? nameKey(p, new Map([[base, count]])) : null;
    const byKey = (list) => (key ? list.filter((t) => textOf(t).includes(key)) : []);
    const reached = reachedTests(p);
    // the name key runs over all test files only when no test reaches the path through the graph
    byPath.set(p, reached.length ? [...new Set([...reached, ...byKey(otherTests)])].sort() : byKey(testFiles));
  }
  return { byPath, testFiles };
}

/**
 * Picks the scoped unit tests of the change: the change since the mark when mark is set (a green
 * full run), else the change against the merge base. Returns {tests, noTest, changed, since}
 * (tests sorted; noTest = the paths of the change with no test file; a deleted unit test file that
 * no test imports needs none; since = the recordedAt of the mark, or null), or {reason}
 * when the full suite must run: "unknown submodule: …" or "odd test file name: …".
 */
export function scopedTests(root, base, versionFile, mark = null) {
  const e2ePatterns = e2ePathsOf(root);
  const unitTestPatterns = unitTestFilesOf(root);
  let change;
  let unknown;
  if (mark) {
    // the change since the green full run: the counted paths whose entry differs from the mark
    const entries = changedEntries(root, mark);
    const isUnknown = (x) => ALWAYS_CHANGED.has(x.now) || ALWAYS_CHANGED.has(x.want);
    unknown = entries.filter(isUnknown).map((x) => x.p);
    change = entries.filter((x) => !isUnknown(x)).map((x) => x.p);
  } else {
    ({ change, unknown } = changeOf(root, base, versionFile));
  }
  if (unknown.length) return { reason: `unknown submodule: ${listPaths(unknown)}` };
  const { byPath } = testsOf(root, change, e2ePatterns, unitTestPatterns);
  const tests = new Set();
  const noTest = [];
  for (const p of change) {
    const list = byPath.get(p);
    for (const t of list) tests.add(t);
    // deleting a unit test file that no test imports cannot break another test
    if (!list.length && !(testShaped(p) && inUnitList(p, unitTestPatterns) && !existsSync(path.join(root, p)))) noTest.push(p);
  }
  const sorted = [...tests].sort();
  const odd = sorted.find((t) => /[\n\r]/.test(t));
  if (odd !== undefined) return { reason: `odd test file name: ${show(odd)}` };
  return { tests: sorted, noTest, changed: change.length, since: mark ? mark.recordedAt : null };
}

/**
 * Returns the paths of tests that another unit test file can load (a helper): the text of another
 * unit test file holds the base name of the path without its last extension
 * (__tests__/setup.js → setup), or that name is shorter than 3 characters. A helper can break the
 * tests that load it, so it is not a test file that can run alone.
 */
function helperTests(root, tests, e2ePatterns, unitTestPatterns = []) {
  if (!tests.length) return [];
  const testFiles = repoFiles(root).filter((p) => isUnitTestPath(p, e2ePatterns, unitTestPatterns));
  const texts = new Map();
  const textOf = (t) => {
    if (!texts.has(t)) texts.set(t, readFileSync(path.join(root, t), 'utf8'));
    return texts.get(t);
  };
  return tests.filter((p) => {
    const base = path.posix.basename(p.replace(/\/+$/, ''));
    const dot = base.lastIndexOf('.');
    const key = dot > 0 ? base.slice(0, dot) : base;
    return key.length < MIN_KEY || testFiles.some((t) => t !== p && textOf(t).includes(key));
  });
}

/**
 * Checks that only unit test files changed since the green full run. Returns null when each path
 * that differs from the mark is a unit test file by its name and pipeline.unitTestFiles (the disk is
 * not read, so a deleted unit test file passes and a deleted end-to-end file does not) that no other unit test file
 * names (helperTests), and no path under .plans/ or changelog.d/ that differs from the merge base
 * of HEAD and base matches pipeline.unitPaths. Else returns the list of the other paths, sorted.
 */
export function onlyTests(root, mark, base) {
  const e2ePatterns = e2ePathsOf(root);
  const unitTestPatterns = unitTestFilesOf(root);
  const mb = oneLine(git(['merge-base', 'HEAD', base], root));
  // the paths the marks ignore count when a pattern names them (the same rule as covers full)
  const extra = coveredPaths(changedPaths(root, mb).filter((x) => ignored(x)), unitPathsOf(root));
  const changed = changedEntries(root, mark).map((x) => x.p);
  const other = changed.filter((p) => !isUnitTestPath(p, e2ePatterns, unitTestPatterns));
  const helpers = helperTests(root, changed.filter((p) => isUnitTestPath(p, e2ePatterns, unitTestPatterns)), e2ePatterns, unitTestPatterns);
  const all = [...new Set([...other, ...helpers, ...extra])].sort();
  return all.length ? all : null;
}

/** Returns the real path of p, or the resolved path when it does not exist. */
function realOrResolved(p) {
  try { return realpathSync(p); } catch { return path.resolve(p); }
}

/**
 * Returns the repo-relative unit test file of a name that a test runner printed, or null. A
 * file:/// URL or an absolute path below the repo root becomes repo-relative; a path that is not a
 * repo file and is the end of exactly one test file path becomes that test file.
 */
export function normalizeFailed(root, name, testFiles, files = testFiles) {
  const realRoot = realOrResolved(root);
  let p = String(name).trim().replace(/\\/g, '/');
  if (p.startsWith('file://')) {
    try { p = fileURLToPath(p); } catch { return null; }
  }
  if (path.isAbsolute(p)) {
    const rel = path.relative(realRoot, realOrResolved(p));
    if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return null;
    p = rel.split(path.sep).join('/');
  }
  p = p.replace(/^(\.\/)+/, '');
  if (testFiles.includes(p)) return p;
  if (files.includes(p)) return null;
  const hits = testFiles.filter((t) => t.endsWith(`/${p}`));
  return hits.length === 1 ? hits[0] : null;
}

/**
 * Decides which failed test files may run again alone. Returns {rerun} (repo-relative, in the
 * given order, no duplicates) or {reason}: "not a test file: …", "unknown submodule: …" or
 * "touched by the change: …" (a file in the change or a scoped test of it), in that order.
 * opts.scoped (default true): with false, only the files of the change count as touched, and
 * the scoped tests of the change are not looked up.
 */
export function flakyFiles(root, base, versionFile, names, opts = {}) {
  const scoped = opts.scoped !== false;
  const e2ePatterns = e2ePathsOf(root);
  const unitTestPatterns = unitTestFilesOf(root);
  const files = repoFiles(root);
  const testFiles = files.filter((p) => isUnitTestPath(p, e2ePatterns, unitTestPatterns));
  const norm = names.map((n) => ({ n, f: normalizeFailed(root, n, testFiles, files) }));
  const bad = norm.filter((x) => x.f === null).map((x) => x.n);
  if (bad.length) return { reason: `not a test file: ${listPaths(bad)}` };
  const { change, unknown } = changeOf(root, base, versionFile);
  if (unknown.length) return { reason: `unknown submodule: ${listPaths(unknown)}` };
  const touched = new Set(change);
  if (scoped) {
    const { byPath } = testsOf(root, change, e2ePatterns, unitTestPatterns);
    for (const list of byPath.values()) for (const t of list) touched.add(t);
  }
  const rerun = [...new Set(norm.map((x) => x.f))];
  const hit = rerun.filter((f) => touched.has(f));
  if (hit.length) return { reason: `touched by the change: ${listPaths(hit)}` };
  return { rerun };
}

/** Parses the command line. Returns {cmd, suite, report, base, versionFile, files} or {usage}. */
export function parseArgs(argv) {
  const [cmd, suite, ...rest] = argv;
  if (!['start', 'record', 'check', 'covers', 'scope', 'flaky'].includes(cmd) || typeof suite !== 'string' || !SUITE_RE.test(suite)) return { usage: true };
  // only the end-to-end suite and the unit suite have a path list
  if (cmd === 'covers' && suite !== 'e2e' && suite !== 'full') return { usage: true };
  // only the unit suite has scoped tests and flaky reruns
  if ((cmd === 'scope' || cmd === 'flaky') && suite !== 'full') return { usage: true };
  const opts = {};
  const files = [];
  const names = { '--report': 'report', '--base': 'base', '--version-file': 'versionFile', '--file': 'file', '--only': 'only' };
  for (let i = 0; i < rest.length; i += 2) {
    const key = names[rest[i]];
    if (!key || rest[i + 1] === undefined || rest[i + 1] === '') return { usage: true };
    if (key === 'file') files.push(rest[i + 1]);
    else opts[key] = rest[i + 1];
  }
  // only scope takes --only, with the value "tests" and a report (the green run is its mark)
  if (opts.only !== undefined && (cmd !== 'scope' || opts.only !== 'tests' || opts.report === undefined)) return { usage: true };
  if (cmd === 'scope' || cmd === 'flaky') {
    if ((cmd === 'flaky' && opts.report !== undefined) || !opts.base) return { usage: true };
    if (cmd === 'flaky' ? !files.length : files.length) return { usage: true };
    return cmd === 'flaky' ? { cmd, suite, ...opts, files } : { cmd, suite, ...opts };
  }
  if (files.length) return { usage: true };
  if (!opts.report) return { usage: true };
  // covers full compares against the merge base too: --base is required
  if (cmd === 'covers' && suite === 'full') return opts.base ? { cmd, suite, ...opts } : { usage: true };
  if (cmd === 'start' ? !opts.base : opts.base !== undefined || opts.versionFile !== undefined) return { usage: true };
  return { cmd, suite, ...opts };
}

/** Runs one command. Writes its messages and returns the exit code (0, 1 or 2). */
export function main(argv, cwd = process.cwd()) {
  const a = parseArgs(argv);
  if (a.usage) {
    // a bad start or record call leaves no mark of its suite (the contract of every error)
    const [cmd, suite, ...rest] = argv;
    const at = rest.indexOf('--report');
    const rep = at >= 0 ? rest[at + 1] : undefined;
    if ((cmd === 'start' || cmd === 'record') && typeof suite === 'string' && SUITE_RE.test(suite) && rep) {
      const file = path.resolve(cwd, rep);
      rmSync(markPath(file, suite), { force: true });
      rmSync(pendingPath(file, suite), { force: true });
    }
    console.error(USAGE);
    return 2;
  }
  // flaky takes no --report; scope reads the mark only with --report
  const report = a.report === undefined ? null : path.resolve(cwd, a.report);
  const mark = report && markPath(report, a.suite);
  const pending = report && pendingPath(report, a.suite);
  try {
    const root = oneLine(git(['rev-parse', '--show-toplevel'], cwd));
    if (a.cmd === 'scope') {
      // always read: a bad base is exit 2, also with a mark
      git(['merge-base', 'HEAD', a.base], root);
      let green = null;
      if (report && existsSync(mark)) {
        const m = readMark(mark, a.suite, false);
        if (!m.mark) { console.error(`no mark: ${mark} (${m.reason})`); return 2; }
        green = m.mark;
      }
      if (a.only === 'tests') {
        if (!green) { console.log(`no green run: ${mark}`); return 1; }
        const other = onlyTests(root, green, a.base);
        if (other) { console.log(`not only test files: ${listPaths(other)}`); return 1; }
      }
      const r = scopedTests(root, a.base, normalVersionFile(a.versionFile), green);
      if (r.reason) { console.log(r.reason); return 1; }
      const since = r.since ? ` since the green run at ${hhmm(r.since)}` : '';
      console.log(`scoped: ${r.tests.length} test files (${r.changed} changed files${since})`);
      console.log(`no test: ${r.noTest.length ? listPaths(r.noTest) : 'none'}`);
      for (const t of r.tests) console.log(t);
      return 0;
    }
    if (a.cmd === 'flaky') {
      const r = flakyFiles(root, a.base, normalVersionFile(a.versionFile), a.files);
      if (r.reason) { console.log(r.reason); return 1; }
      console.log(`rerun alone: ${r.rerun.length} test files`);
      for (const f of r.rerun) console.log(f);
      return 0;
    }
    if (a.cmd === 'start') {
      rmSync(mark, { force: true });
      rmSync(pending, { force: true });
      const base = oneLine(git(['merge-base', 'HEAD', a.base], root));
      const versionFile = normalVersionFile(a.versionFile);
      const files = {};
      for (const p of changedPaths(root, base).filter((x) => !ignored(x)).sort()) files[p] = entryOf(root, p, versionFile, base);
      writeAtomic(pending, { v: 1, suite: a.suite, base, versionFile, files });
      console.log(`started: ${a.suite} (${Object.keys(files).length} files)`);
      return 0;
    }
    if (a.cmd === 'record') {
      const r = readMark(pending, a.suite, true);
      rmSync(pending, { force: true });
      rmSync(mark, { force: true });
      if (!r.mark) { console.error(`no pending mark: ${pending} (${r.reason})`); return 2; }
      const changed = compare(root, r.mark);
      if (changed.length) { console.log(`not recorded: the suite changed ${listPaths(changed)}`); return 2; }
      const { v, suite, base, versionFile, files } = r.mark;
      writeAtomic(mark, { v, suite, base, recordedAt: new Date().toISOString(), versionFile, files });
      console.log(`recorded: ${a.suite} (${Object.keys(files).length} files)`);
      return 0;
    }
    if (a.cmd === 'covers' && a.suite === 'full') {
      // read when it runs, never cached: a changed answer counts at once
      const patterns = unitPathsOf(root);
      if (!patterns.length) { console.error('no unit-suite paths: pipeline.unitPaths in .claude/bootstrap.json is empty'); return 2; }
      // always read: a bad base is exit 2, also with a mark
      const mb = oneLine(git(['merge-base', 'HEAD', a.base], root));
      // the paths the marks ignore count when a pattern names them
      const extra = coveredPaths(changedPaths(root, mb).filter((x) => ignored(x)), patterns);
      let hit;
      let n;
      if (!existsSync(mark)) {
        // no green full run yet: can the unit suite see the change against the merge base?
        const { change, unknown } = changeOf(root, a.base, normalVersionFile(a.versionFile));
        hit = [...coveredPaths(change, patterns), ...unknown];
        n = change.length + unknown.length;
      } else {
        const r = readMark(mark, a.suite, false);
        if (!r.mark) { console.error(`no mark: ${mark} (${r.reason})`); return 2; }
        const entries = changedEntries(root, r.mark);
        // a submodule whose content is not known always counts as covered
        const unknown = entries.filter((x) => ALWAYS_CHANGED.has(x.now) || ALWAYS_CHANGED.has(x.want)).map((x) => x.p);
        hit = [...coveredPaths(entries.map((x) => x.p), patterns), ...unknown];
        n = entries.length;
      }
      hit = [...new Set([...hit, ...extra])].sort();
      if (hit.length) { console.log(`covered: ${listPaths(hit)}`); return 1; }
      console.log(`not covered: ${n} changed files, none matches a unit-suite path`);
      return 0;
    }
    if (a.cmd === 'covers') {
      // read when it runs, never cached: a changed answer counts at once
      const patterns = e2ePathsOf(root);
      if (!patterns.length) { console.error('no end-to-end paths: pipeline.e2ePaths in .claude/bootstrap.json is empty'); return 2; }
      const r = readMark(mark, a.suite, false);
      if (!r.mark) { console.error(`no mark: ${mark} (${r.reason})`); return 2; }
      const entries = changedEntries(root, r.mark);
      const changed = entries.map((x) => x.p);
      // a submodule whose content is not known always counts as covered
      const unknown = entries.filter((x) => ALWAYS_CHANGED.has(x.now) || ALWAYS_CHANGED.has(x.want)).map((x) => x.p);
      const hit = [...new Set([...coveredPaths(changed, patterns), ...unknown])].sort();
      if (hit.length) { console.log(`covered: ${listPaths(hit)}`); return 1; }
      console.log(`not covered: ${changed.length} changed files, none matches an end-to-end path`);
      return 0;
    }
    const r = readMark(mark, a.suite, false);
    if (!r.mark) { console.error(`no mark: ${mark} (${r.reason})`); return 2; }
    const changed = compare(root, r.mark);
    if (changed.length) { console.log(`changed: ${listPaths(changed)}`); return 1; }
    console.log(`unchanged since ${hhmm(r.mark.recordedAt)} (${r.mark.recordedAt}, ${Object.keys(r.mark.files).length} files)`);
    return 0;
  } catch (e) {
    // check, covers, scope and flaky only read: an error deletes no mark
    if (a.cmd === 'start' || a.cmd === 'record') {
      rmSync(mark, { force: true });
      rmSync(pending, { force: true });
    }
    console.error(`suite-mark ${a.cmd}: ${String(e.stderr || '').trim() || e.message}`);
    return 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
