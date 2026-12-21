#!/usr/bin/env node
// lane-check.mjs — decide if a plan, or the change of a branch, meets the fast-lane rules.
//
//   node .claude/scripts/lane-check.mjs plan <plan .md>
//   node .claude/scripts/lane-check.mjs diff --base <ref>
//
// It reads pipeline.fastLane of <repo root>/.claude/bootstrap.json when it runs. No such answer:
// "full (off: pipeline.fastLane is not set)". The rules, in this order (the first that fails wins):
//   R1 size       — more files than maxFiles (default 4); diff mode: also more changed lines than
//                   maxLines (default 150). Test files and Markdown files do not count in the size
//                   (the other rules still check them). Plan mode: no Affected files section, or an
//                   item with no path.
//   R2 dependency — a manifest (stack.manifest(s), default package.json) or a lockfile (stack.lockfiles
//                   plus a fixed list, in every folder), or a submodule (a changed or dirty submodule,
//                   or an untracked embedded repo).
//   R3 contract   — the contract source (rules.contracts.source) or a protected path (rules.protectedPaths).
//   R4 migration  — a migrations/ folder, or (plan mode) a migration hint word in the plan text.
//   R5 owner question — plan mode only: an open bullet under "## Questions for the owner".
//   R6 risky path — a path that matches a pipeline.fastLane.riskyPaths pattern.
// Plan mode: a folder entry also fails R3 when the contract source is below it, and R3, R4 or R6
// when a tracked file below it fails that rule (`src/db/` above `src/db/migrations/`).
// The paths that never count: .plans/**, changelog.d/**, and the version file (changelog.versionFile)
// when only its version changed (plan mode: its Affected files item says "version" and names no
// dependency, script, engine, peer, overrides or resolutions change).
//
// Exit 0: prints "fast". Exit 1: prints "full (<reason>)". Exit 2: usage, a missing plan file, a bad
// answers file or pattern, a bad base or an error (stderr "lane-check: <message>").
// It only reads: it writes no file.
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { readFileSync, lstatSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';

const USAGE = [
  'usage:',
  '  node .claude/scripts/lane-check.mjs plan <plan .md>',
  '  node .claude/scripts/lane-check.mjs diff --base <ref>',
].join('\n');
const OFF = 'off: pipeline.fastLane is not set';
const VERSION_MASK = '<version>';
// the lockfiles of the common package managers (R2 matches the base name, in every folder)
export const LOCKFILES = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock', 'npm-shrinkwrap.json', 'Cargo.lock',
  'poetry.lock', 'uv.lock', 'Pipfile.lock', 'Gemfile.lock', 'composer.lock', 'go.sum', 'Package.resolved'];
// a migration folder (the same rule as addsMigration of plan-lanes.mjs)
export const MIGRATION_PATH_RE = /(^|\/)migrations?\//;
// a top-level list item at column 0: `- `, `* `, `+ ` or `1. ` / `1) ` (the same as conductor.mjs)
const BULLET_RE = /^([-*+] |\d{1,9}[.)] )/;
// a bullet that says there is no question: `None`, `none.`, `N/A`, `-`
const NO_QUESTION_RE = /^(none|n\/a|-+)\.?$/i;
// a version-file item that names one of these words is not a version-only change
const NOT_VERSION_ONLY_RE = /depend|script|engine|peer|overrides|resolutions/i;
// the word "version" (not "conversion"), in a version-file item
const VERSION_WORD_RE = /\bversion\b/i;
// the plan header line that /skill-1-plan Step 5.5 writes (`- **Lane**: full (<reason>)`)
const LANE_LINE_RE = /^\s*[-*+] \*\*Lane\*\*:/;
// a test file: a test folder, or a test file name (.test., .spec., .selftest., test_x.py, x_test.go)
export const TEST_PATH_RE = /(^|\/)(__tests__|__mocks__|tests?|specs?|e2e|fixtures?)\/|\.(test|spec|selftest|e2e-spec|e2e)\.[^/]+$|(^|\/)test_[^/]+\.py$|_test\.(go|py)$/;
// a Markdown file (docs, READMEs; a skill or an agent file stays full only through riskyPaths, R6)
export const MARKDOWN_RE = /\.(md|mdx)$/i;
const DEFAULT_MAX_FILES = 4;
const DEFAULT_MAX_LINES = 150;
// a file with a NUL byte in this many first bytes is binary (counts 1 line)
const BINARY_PROBE = 8000;

/** Runs git with the arguments in the folder cwd, with no shell. Returns the output as a Buffer. */
function git(args, cwd) {
  return execFileSync('git', args, { cwd, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

const lines0 = (buf) => buf.toString('utf8').split('\0').filter((s) => s !== '');
const oneLine = (buf) => buf.toString('utf8').replace(/\r?\n$/, '');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const noSlash = (p) => p.replace(/\/+$/, '');

/** Returns true for a path whose edits never count (.plans/**, changelog.d/**). */
export function ignored(p) {
  return p.startsWith('.plans/') || p.startsWith('changelog.d/');
}

/** Returns true for a path that does not count in the R1 size: a test file or a Markdown file. */
export function notSized(p) {
  return TEST_PATH_RE.test(p) || MARKDOWN_RE.test(p);
}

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

/** Returns the version file path in the repo-relative form (no "./", forward slashes), or null. */
function normalVersionFile(v) {
  return typeof v === 'string' && v ? path.posix.normalize(v.replace(/\\/g, '/')).replace(/^\.\//, '') : null;
}

/**
 * Converts a rules.protectedPaths glob to a RegExp of repo paths, in the gitignore form of the
 * Claude Code path rules: "**" any folders, "*" any text without "/", "?" one character; a leading
 * "/" anchors at the repo root; a glob with no "/" (other than a trailing one) matches the base name
 * at any depth; a trailing "/" matches everything below. Returns null for an absolute glob
 * ("//…" or "~/…"): it never matches a repo path.
 */
export function globToRegExp(glob) {
  let g = String(glob);
  if (g.startsWith('//') || g.startsWith('~/')) return null;
  g = g.replace(/^\.\//, '');
  const anchored = g.startsWith('/');
  if (anchored) g = g.slice(1);
  const dir = g.endsWith('/');
  if (dir) g = noSlash(g);
  let out = !anchored && !g.includes('/') ? '(?:.*/)?' : '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') {
      if (g[i + 2] === '/') { out += '(?:.*/)?'; i += 2; } else { out += '.*'; i += 1; }
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else out += escapeRe(c);
  }
  if (dir) out += '/.*';
  return new RegExp(`^${out}$`);
}

/**
 * Tells if one of the patterns (globToRegExp) matches the path or one of its parent folders. This is
 * the gitignore rule of the Claude path rules: `src/generated` also covers `src/generated/api.js`.
 */
export function globHit(p, patterns) {
  const parts = String(p).split('/');
  return parts.some((_, i) => {
    const sub = parts.slice(0, i + 1).join('/');
    return patterns.some((re) => re.test(sub));
  });
}

/** Returns true when v is null, undefined or a whole number from lo to hi. */
const okInt = (v, lo, hi) => v === undefined || v === null || (Number.isInteger(v) && v >= lo && v <= hi);
const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x !== '') : []);

/**
 * Reads the fast-lane answers of <root>/.claude/bootstrap.json. Returns {off: true} when the file
 * or pipeline.fastLane is missing (null is the same as missing), else {riskyPaths, maxFiles,
 * maxLines, contractSource, protected, migrationHints, manifests, lockfiles, versionFile}. Throws
 * when the file is not valid JSON, or pipeline.fastLane has a bad field or a bad pattern.
 */
export function fastLaneOf(root) {
  const file = path.join(root, '.claude', 'bootstrap.json');
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return { off: true };
    throw e;
  }
  let answers;
  try { answers = JSON.parse(text); } catch (e) { throw new Error(`${file}: bad JSON (${e.message})`); }
  if (!answers || typeof answers !== 'object') return { off: true };
  const fl = answers.pipeline?.fastLane;
  if (fl === undefined || fl === null) return { off: true };
  if (typeof fl !== 'object' || Array.isArray(fl)) throw new Error(`${file}: pipeline.fastLane must be an object`);
  for (const k of Object.keys(fl)) if (!['riskyPaths', 'maxFiles', 'maxLines'].includes(k)) throw new Error(`${file}: pipeline.fastLane.${k} is unknown (use riskyPaths, maxFiles, maxLines)`);
  const rp = fl.riskyPaths;
  if (!Array.isArray(rp) || !rp.length || !rp.every((x) => typeof x === 'string')) throw new Error(`${file}: pipeline.fastLane.riskyPaths must be a list of one or more texts`);
  const riskyPaths = rp.map((x) => {
    if (x === '') throw new Error(`${file}: pipeline.fastLane.riskyPaths: an empty pattern matches every path`);
    try { return new RegExp(x); } catch { throw new Error(`${file}: pipeline.fastLane.riskyPaths: "${x}" is not a valid regular expression`); }
  });
  if (!okInt(fl.maxFiles, 1, 50)) throw new Error(`${file}: pipeline.fastLane.maxFiles must be a whole number from 1 to 50`);
  if (!okInt(fl.maxLines, 1, 5000)) throw new Error(`${file}: pipeline.fastLane.maxLines must be a whole number from 1 to 5000`);
  const src = answers.rules?.contracts?.source;
  const contractSource = typeof src === 'string' ? noSlash(src.trim().replace(/^\.\//, '')) || null : null;
  const st = answers.stack || {};
  const manifestList = strs(st.manifests).length ? strs(st.manifests) : typeof st.manifest === 'string' && st.manifest ? [st.manifest] : ['package.json'];
  const hints = answers.layout?.migrationHints;
  return {
    riskyPaths,
    maxFiles: fl.maxFiles ?? DEFAULT_MAX_FILES,
    maxLines: fl.maxLines ?? DEFAULT_MAX_LINES,
    contractSource,
    protected: strs(answers.rules?.protectedPaths).map(globToRegExp).filter(Boolean),
    // an empty list keeps the default, the same as render.mjs (LANES_MIGRATION_HINTS of plan-lanes.mjs)
    migrationHints: strs(hints).length ? strs(hints) : ['migration:generate'],
    manifests: manifestList.map((m) => path.posix.basename(noSlash(m))),
    lockfiles: [...new Set([...strs(st.lockfiles).map((m) => path.posix.basename(noSlash(m))), ...LOCKFILES])],
    versionFile: normalVersionFile(answers.changelog?.versionFile),
  };
}

/**
 * Returns the body lines of the first section whose heading is "## <title>" (any case, an
 * optional ":" at its end), outside ``` fences, up to the next "# " or "## " heading. Returns
 * null when the plan has no such section. Each line comes with its fence state.
 */
function sectionLines(text, title) {
  const want = '## ' + title.toLowerCase();
  const out = [];
  let fence = false;
  let inside = false;
  for (const line of String(text).split('\n')) {
    if (/^\s*```/.test(line)) {
      fence = !fence;
      if (inside) out.push({ line, fence: true });
      continue;
    }
    if (!fence && /^#{1,2} /.test(line)) {
      if (inside) return out;
      if (line.trim().replace(/\s*:$/, '').replace(/\s+/g, ' ').toLowerCase() === want) inside = true;
      continue;
    }
    if (inside) out.push({ line, fence });
  }
  return inside ? out : null;
}

/** Returns the top-level list items of section lines: each item text with its indented next lines. */
function itemsOf(lines) {
  const out = [];
  let cur = null;
  for (const { line, fence } of lines) {
    const m = fence ? null : BULLET_RE.exec(line);
    if (m) {
      if (cur !== null) out.push(cur);
      cur = line.slice(m[1].length).trim();
      continue;
    }
    if (cur === null) continue;
    if (!fence && /^\s+\S/.test(line)) cur += ' ' + line.trim();
    else { out.push(cur); cur = null; }
  }
  if (cur !== null) out.push(cur);
  return out;
}

/**
 * Reads the first "## Affected files" section of a plan (outside ``` fences). Returns
 * {found: false} when there is none, else {found: true, items}: one {path, text} per backtick span
 * with no space of each top-level list item ("./" removed; text = the item text without its
 * backtick spans), or one {bad: <item text>} for an item that has no such span.
 */
export function planPaths(text) {
  const lines = sectionLines(text, 'Affected files');
  if (lines === null) return { found: false };
  const items = [];
  for (const item of itemsOf(lines)) {
    const spans = [...item.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((s) => !/\s/.test(s));
    if (!spans.length) { items.push({ bad: item }); continue; }
    const rest = item.replace(/`[^`]*`/g, '').replace(/\s+/g, ' ').trim();
    for (const s of spans) items.push({ path: s.replace(/^(\.\/)+/, ''), text: rest });
  }
  return { found: true, items };
}

/**
 * Returns the count of open questions of a plan: the top-level bullets of its first
 * "## Questions for the owner" section (any case, optional ":"), outside ``` fences, without the
 * bullets that say there is no question (None, N/A, -). The rule of ownerQuestions() of conductor.mjs.
 */
export function ownerQuestionCount(text) {
  const lines = sectionLines(text, 'Questions for the owner');
  if (lines === null) return 0;
  return itemsOf(lines).filter((b) => !NO_QUESTION_RE.test(b.replace(/\s+/g, ' ').trim())).length;
}

/** Returns true when a plan item of the version file says that only the version changes. */
function versionOnlyItem(text) {
  return VERSION_WORD_RE.test(text) && !NOT_VERSION_ONLY_RE.test(text);
}

/**
 * Checks the rules R1–R6 on the paths of a plan ({path, text} items) or of a diff (path texts).
 * R1 counts only the paths that notSized() does not drop (no test files, no Markdown files).
 * opts: lines (diff mode: the changed line count of those paths), planText (plan mode: the R4 hints), questions
 * (plan mode: the open owner questions), submodules (the submodule paths), repoFiles (plan mode:
 * the tracked file paths of the repo). Drops the paths that never count first. A plan path with no
 * trailing "/" is also tested as a folder by R3 (globs), R4 and R6. A plan path is also a folder
 * above other paths: it fails R3 when the contract source is below it, and R3, R4 or R6 when a
 * tracked file below it fails that rule (`src/db/` above `src/db/migrations/`). The R4 hints skip
 * the "- **Lane**:" line. Returns null (fast) or the reason text of the first rule that fails.
 */
export function checkPaths(paths, cfg, { lines, planText, questions, submodules = [], repoFiles = [] } = {}) {
  const kept = [];
  // plan mode: a folder entry can lack its trailing "/" (`src/migrations`), so the path rules also test "<path>/"
  const planFolder = new Set();
  const planPath = new Set();
  const forms = (p) => (planFolder.has(p) ? [p, p + '/'] : [p]);
  // plan mode: the tracked files below a plan path (none for a file, or for a folder that does not exist yet)
  const below = (p) => {
    if (!planPath.has(p) || !noSlash(p)) return [];
    const dir = noSlash(p) + '/';
    return repoFiles.filter((f) => f.startsWith(dir));
  };
  for (const x of paths) {
    const p = typeof x === 'string' ? x : x.path;
    if (typeof x !== 'string') planPath.add(p);
    if (typeof x !== 'string' && !p.endsWith('/')) planFolder.add(p);
    if (ignored(p)) continue;
    // plan mode: the version file is dropped only when its item text says it is a version raise
    if (typeof x !== 'string' && cfg.versionFile && noSlash(p) === cfg.versionFile && versionOnlyItem(x.text)) continue;
    if (!kept.includes(p)) kept.push(p);
  }
  const sized = kept.filter((p) => !notSized(p));
  if (sized.length > cfg.maxFiles) return `R1 size: ${sized.length} files, limit ${cfg.maxFiles}`;
  if (typeof lines === 'number' && lines > cfg.maxLines) return `R1 size: ${lines} changed lines, limit ${cfg.maxLines}`;
  const subs = submodules.filter((s) => !ignored(s));
  if (subs.length) return `R2 dependency: submodule ${subs[0]}`;
  const dep = kept.find((p) => {
    const b = path.posix.basename(noSlash(p));
    return cfg.manifests.includes(b) || cfg.lockfiles.includes(b);
  });
  if (dep !== undefined) return `R2 dependency: ${dep}`;
  const cs = cfg.contractSource;
  const isContract = (f) => (cs && (noSlash(f) === cs || f.startsWith(cs + '/'))) || globHit(f, cfg.protected);
  // a plan folder above the contract source (`src/` above `src/contracts`) holds it
  const holdsSource = (p) => Boolean(cs && planPath.has(p) && noSlash(p) && cs.startsWith(noSlash(p) + '/'));
  const contract = kept.find((p) => forms(p).some(isContract) || holdsSource(p) || below(p).some(isContract));
  if (contract !== undefined) return `R3 contract: ${contract}`;
  const mig = kept.find((p) => forms(p).some((f) => MIGRATION_PATH_RE.test(f)) || below(p).some((f) => MIGRATION_PATH_RE.test(f)));
  if (mig !== undefined) return `R4 migration: ${mig}`;
  if (planText) {
    // the lane line holds an earlier reason (`the plan names "<hint>"`): it must not fail R4 again
    const body = planText.split('\n').filter((l) => !LANE_LINE_RE.test(l)).join('\n');
    const hint = cfg.migrationHints.find((h) => body.includes(h));
    if (hint !== undefined) return `R4 migration: the plan names "${hint}"`;
  }
  if (questions > 0) return `R5 owner question: ${questions} open`;
  const isRisky = (f) => cfg.riskyPaths.some((re) => re.test(f));
  const risky = kept.find((p) => forms(p).some(isRisky) || below(p).some(isRisky));
  if (risky !== undefined) return `R6 risky path: ${risky}`;
  return null;
}

/** Returns the line count of an untracked path: 0 for a folder, 1 for a symlink or a binary file, else its lines. */
function untrackedLines(abs) {
  const st = lstatSync(abs);
  if (st.isDirectory()) return 0;
  if (st.isSymbolicLink()) return 1;
  const buf = readFileSync(abs);
  if (buf.subarray(0, BINARY_PROBE).includes(0)) return 1;
  if (!buf.length) return 0;
  let n = 0;
  for (const b of buf) if (b === 10) n++;
  return buf[buf.length - 1] === 10 ? n : n + 1;
}

/** Returns true when the version file differs from the merge base only in its version value (same regular-file mode). */
function versionOnly(root, mb, vf) {
  const rec = lines0(git(['ls-tree', '-z', mb, '--', vf], root)).find((l) => l.slice(l.indexOf('\t') + 1) === vf);
  if (!rec) return false;
  const [mode, type, object] = rec.slice(0, rec.indexOf('\t')).split(' ');
  if (type !== 'blob' || (mode !== '100644' && mode !== '100755')) return false;
  let st;
  try { st = lstatSync(path.join(root, vf)); } catch { return false; }
  if (!st.isFile()) return false;
  const workMode = st.mode & 0o100 ? '100755' : '100644';
  if (workMode !== mode) return false;
  const baseText = versionlessText(vf, git(['cat-file', 'blob', object], root));
  const workText = versionlessText(vf, readFileSync(path.join(root, vf)));
  return Buffer.compare(baseText, workText) === 0;
}

/**
 * Returns the change of the branch against the merge base of HEAD and base: {paths, lines,
 * submodules}. paths = the tracked changes (committed or not; a rename is a delete plus an add)
 * plus the untracked files that git does not ignore, without .plans/**, changelog.d/** and a
 * version-only change of the version file, sorted. lines = the changed lines of those paths
 * without the test and Markdown files (notSized; a binary file or a symlink counts 1, a folder 0). submodules = the changed or dirty submodules and
 * the untracked embedded repos.
 */
export function diffChange(root, base, versionFile) {
  const mb = oneLine(git(['merge-base', 'HEAD', base], root));
  const opts = ['--no-renames', '--ignore-submodules=none', '-z'];
  const tracked = lines0(git(['diff', '--name-only', ...opts, mb, '--'], root));
  const untrackedRaw = lines0(git(['ls-files', '--others', '--exclude-standard', '-z'], root));
  const raw = git(['diff', '--raw', ...opts, mb, '--'], root).toString('utf8').split('\0');
  const submodules = new Set();
  for (let i = 0; i + 1 < raw.length; i++) {
    if (!raw[i].startsWith(':')) continue;
    const [oldMode, newMode] = raw[i].slice(1).split(' ');
    if (oldMode === '160000' || newMode === '160000') submodules.add(raw[i + 1]);
    i++;
  }
  const untracked = [];
  for (const u of untrackedRaw) {
    const p = noSlash(u);
    let dir = u.endsWith('/');
    if (!dir) { try { dir = lstatSync(path.join(root, p)).isDirectory(); } catch { dir = false; } }
    if (dir) submodules.add(p);
    untracked.push(p);
  }
  const vf = versionFile && tracked.includes(versionFile) && versionOnly(root, mb, versionFile) ? versionFile : null;
  const keep = (p) => !ignored(p) && p !== vf;
  const keptTracked = new Set(tracked.filter(keep));
  let lines = 0;
  const num = git(['diff', '--numstat', ...opts, mb, '--'], root).toString('utf8').split('\0');
  for (const rec of num) {
    const m = rec.match(/^(-|\d+)\t(-|\d+)\t(.*)$/s);
    if (!m || !keptTracked.has(m[3]) || notSized(m[3])) continue;
    lines += m[1] === '-' ? 1 : Number(m[1]) + Number(m[2]);
  }
  const keptUntracked = untracked.filter(keep);
  for (const p of keptUntracked) if (!notSized(p)) lines += untrackedLines(path.join(root, p));
  const paths = [...new Set([...keptTracked, ...keptUntracked])].sort();
  return { paths, lines, submodules: [...submodules].filter((s) => !ignored(s)).sort() };
}

/**
 * Reads the index of the repo with one `git ls-files -s -z` call. Returns {files, submodules}: the
 * tracked paths, and the Affected files paths that the index records as a submodule (mode 160000).
 */
function planIndex(root, items) {
  const recs = lines0(git(['ls-files', '-s', '-z'], root));
  const files = recs.map((l) => l.slice(l.indexOf('\t') + 1));
  const subs = new Set(recs.filter((l) => l.startsWith('160000 ')).map((l) => l.slice(l.indexOf('\t') + 1)));
  return { files, submodules: [...new Set(items.filter((x) => x.path && subs.has(noSlash(x.path))).map((x) => noSlash(x.path)))] };
}

/** Parses the command line. Returns {cmd: 'plan', file} or {cmd: 'diff', base}, or {usage: true}. */
export function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'plan' && rest.length === 1 && rest[0]) return { cmd, file: rest[0] };
  if (cmd === 'diff' && rest.length === 2 && rest[0] === '--base' && rest[1]) return { cmd, base: rest[1] };
  return { usage: true };
}

/** Runs one command. Writes its result and returns the exit code (0, 1 or 2). */
export function main(argv, cwd = process.cwd()) {
  const a = parseArgs(argv);
  if (a.usage) { console.error(USAGE); return 2; }
  try {
    const root = oneLine(git(['rev-parse', '--show-toplevel'], cwd));
    let planText = null;
    if (a.cmd === 'plan') {
      const file = path.resolve(cwd, a.file);
      try { planText = readFileSync(file, 'utf8'); } catch (e) { throw new Error(e.code === 'ENOENT' ? `no plan file: ${a.file}` : e.message); }
    }
    // read when it runs, never cached: a changed answer counts at once
    const cfg = fastLaneOf(root);
    let reason;
    if (cfg.off) reason = OFF;
    else if (a.cmd === 'plan') {
      const pp = planPaths(planText);
      const bad = pp.found ? pp.items.find((x) => x.bad !== undefined) : undefined;
      if (!pp.found) reason = 'R1 size: no Affected files section';
      else if (bad) reason = `R1 size: Affected files item without a path: "${bad.bad}"`;
      else {
        const idx = planIndex(root, pp.items);
        reason = checkPaths(pp.items, cfg, { planText, questions: ownerQuestionCount(planText), submodules: idx.submodules, repoFiles: idx.files });
      }
    } else {
      const d = diffChange(root, a.base, cfg.versionFile);
      reason = checkPaths(d.paths, cfg, { lines: d.lines, submodules: d.submodules });
    }
    if (reason === null) { console.log('fast'); return 0; }
    console.log(`full (${reason})`);
    return 1;
  } catch (e) {
    console.error(`lane-check: ${String(e.stderr || '').trim() || e.message}`);
    return 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
