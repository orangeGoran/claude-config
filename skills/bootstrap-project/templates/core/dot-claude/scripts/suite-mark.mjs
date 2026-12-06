#!/usr/bin/env node
// suite-mark.mjs — record the files of a green full test run, and check them before the next one.
//
//   node .claude/scripts/suite-mark.mjs start <suite> --report <report .md> --base <ref> [--version-file <path>]
//   node .claude/scripts/suite-mark.mjs record <suite> --report <report .md>
//   node .claude/scripts/suite-mark.mjs check <suite> --report <report .md>
//   node .claude/scripts/suite-mark.mjs covers e2e --report <report .md>
//
// <suite> matches ^[a-z0-9]+$ (the pipeline skills use "full" and "e2e").
// start  — run right before the full command. Deletes the mark of the suite and writes the
//          pending mark <report dir>/<slug>-suite-<suite>.pending.json with the entries of now.
// record — run right after the full command passed. When no counted file changed during the
//          run, writes the mark <report dir>/<slug>-suite-<suite>.json (exit 0); else exit 2.
//          It deletes the pending mark in every outcome.
// check  — exit 0: no counted file changed since the mark; exit 1: a counted file changed;
//          exit 2: no mark, a bad mark or an error. A run never reuses a suite on exit 2.
// covers — suite e2e only. Reads the regular expressions pipeline.e2ePaths of
//          <repo root>/.claude/bootstrap.json when it runs, and matches the files that changed
//          since the e2e mark against them. Exit 0: no changed file matches ("not covered: …");
//          exit 1: one or more match, or a submodule whose content is not known ("covered: …");
//          exit 2: no list (missing or empty), a bad answers file or pattern, no mark, a bad mark
//          or an error. A run never skips the suite on exit 1 or 2. It only reads: it never
//          writes or deletes a mark.
//
// The files: the changes against the merge base (git diff, committed or not) plus the untracked
// files that git does not ignore. Edits under .plans/ and changelog.d/ and the version field of
// the version file do not count. An entry is <git mode>:<content hash>, so the mark survives the
// commit of the same content. Writes only the two mark files next to the report.
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { readFileSync, writeFileSync, renameSync, rmSync, lstatSync, readlinkSync, realpathSync } from 'node:fs';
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
const USAGE = [
  'usage:',
  '  node .claude/scripts/suite-mark.mjs start <suite> --report <report .md> --base <ref> [--version-file <path>]',
  '  node .claude/scripts/suite-mark.mjs record <suite> --report <report .md>',
  '  node .claude/scripts/suite-mark.mjs check <suite> --report <report .md>',
  '  node .claude/scripts/suite-mark.mjs covers e2e --report <report .md>',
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
 * 160000:<commit> or 160000:uninitialized|dirty|unregistered (a folder), or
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
    if (git(['-C', abs, 'status', '--porcelain=v1', '-z', '--untracked-files=all'], cwd).length > 0) return '160000:dirty';
    return '160000:' + oneLine(git(['-C', abs, 'rev-parse', 'HEAD'], cwd));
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
 * Reads pipeline.e2ePaths of <root>/.claude/bootstrap.json and returns the list of RegExp.
 * Returns [] when the file, the pipeline key or the field is missing. Throws when the file is
 * not valid JSON, the field is not a list of texts, or a text is not a valid regular expression.
 */
export function e2ePathsOf(root) {
  const file = path.join(root, '.claude', 'bootstrap.json');
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  let answers;
  try { answers = JSON.parse(text); } catch (e) { throw new Error(`${file}: bad JSON (${e.message})`); }
  const list = answers && typeof answers === 'object' ? answers.pipeline?.e2ePaths : undefined;
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list) || !list.every((x) => typeof x === 'string')) throw new Error(`${file}: pipeline.e2ePaths is not a list of texts`);
  return list.map((x) => {
    try { return new RegExp(x); } catch { throw new Error(`${file}: pipeline.e2ePaths: ${JSON.stringify(x)} is not a valid regular expression`); }
  });
}

/** Returns the paths of changed that match one of the patterns, in their order. */
export function coveredPaths(changed, patterns) {
  return changed.filter((p) => patterns.some((re) => re.test(p)));
}

/** Parses the command line. Returns {cmd, suite, report, base, versionFile} or {usage}. */
export function parseArgs(argv) {
  const [cmd, suite, ...rest] = argv;
  if (!['start', 'record', 'check', 'covers'].includes(cmd) || typeof suite !== 'string' || !SUITE_RE.test(suite)) return { usage: true };
  // only the end-to-end suite has a path list
  if (cmd === 'covers' && suite !== 'e2e') return { usage: true };
  const opts = {};
  const names = { '--report': 'report', '--base': 'base', '--version-file': 'versionFile' };
  for (let i = 0; i < rest.length; i += 2) {
    const key = names[rest[i]];
    if (!key || rest[i + 1] === undefined || rest[i + 1] === '') return { usage: true };
    opts[key] = rest[i + 1];
  }
  if (!opts.report) return { usage: true };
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
  const report = path.resolve(cwd, a.report);
  const mark = markPath(report, a.suite);
  const pending = pendingPath(report, a.suite);
  try {
    const root = oneLine(git(['rev-parse', '--show-toplevel'], cwd));
    if (a.cmd === 'start') {
      rmSync(mark, { force: true });
      rmSync(pending, { force: true });
      const base = oneLine(git(['merge-base', 'HEAD', a.base], root));
      const versionFile = a.versionFile ? path.posix.normalize(a.versionFile.replace(/\\/g, '/')).replace(/^\.\//, '') : null;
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
    // check and covers only read: an error deletes no mark
    if (a.cmd === 'start' || a.cmd === 'record') {
      rmSync(mark, { force: true });
      rmSync(pending, { force: true });
    }
    console.error(`suite-mark ${a.cmd}: ${String(e.stderr || '').trim() || e.message}`);
    return 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
