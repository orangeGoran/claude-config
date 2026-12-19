#!/usr/bin/env node
// review-patch.mjs — write the patch of a change into a file, for the lean reviewer of /skill-4-verify.
//
//   node .claude/scripts/review-patch.mjs --base <ref> --out <file>
//
// The patch is the diff of the working tree against the merge base of <ref> and HEAD: the committed,
// staged and unstaged work, plus each untracked file (not ignored) as a new file. Paths below .plans/
// are left out: the reviewer gets the plan as its own path.
// <file> is a relative path below .plans/ (for example .plans/.code-reviews/auto-demo-lean-1.patch);
// the script makes its folder. Another path is a usage error.
//
// Exit 0: prints "patch: <file> (<n> files, <m> lines)", then one line "<status> <path>" per changed file
// (status A, M, D, R or T as git gives it; an untracked file is A). Exit 2: usage, a bad base or an error
// (stderr "review-patch: <message>").
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';

const USAGE = 'usage: node .claude/scripts/review-patch.mjs --base <ref> --out <.plans/… file>';
const GIT_OPTS = ['-c', 'core.quotepath=false', '-c', 'diff.noprefix=false'];
const NO_PLANS = ['--', '.', ':(exclude).plans'];

/** Runs git in `cwd` and gives `{ status, stdout, stderr }`. It never throws. */
function git(args, cwd) {
  const r = spawnSync('git', [...GIT_OPTS, ...args], { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return { status: r.status, stdout: r.stdout || '', stderr: String(r.stderr || r.error?.message || '').trim() };
}

/** Gives the stdout of a git command that must exit 0; else throws an error with `what`. */
function gitOk(args, cwd, what) {
  const r = git(args, cwd);
  if (r.status !== 0) throw new Error(`${what}: ${r.stderr || 'git exit ' + r.status}`);
  return r.stdout;
}

/**
 * Tells if `out` is a relative path below `.plans/` that does not leave it (no `..` part, no absolute path).
 * Example: `.plans/.code-reviews/x.patch` → true; `../x.patch`, `/tmp/x.patch`, `src/x.patch` → false.
 */
export function outOk(out) {
  if (typeof out !== 'string' || !out || path.isAbsolute(out)) return false;
  const parts = out.split(/[\\/]+/);
  return parts[0] === '.plans' && parts.length > 1 && parts.at(-1) !== '' && !parts.includes('..');
}

/**
 * Builds the patch of the change in the repo `cwd` against the merge base of `base` and HEAD.
 * Gives `{ text, files: [{ status, path }] }`: the tracked diff (committed, staged and unstaged work, with renames)
 * and each untracked file that git does not ignore as a new file. Paths below `.plans/` are left out. Throws on a bad base.
 * Example: a branch that changed src/a.js and added the untracked src/b.js → files `[{ status: 'M', path: 'src/a.js' }, { status: 'A', path: 'src/b.js' }]`.
 */
export function buildPatch(cwd, base) {
  const mb = gitOk(['merge-base', base, 'HEAD'], cwd, `bad base ${base}`).trim();
  const tracked = gitOk(['diff', '--no-color', '--no-ext-diff', '--find-renames', mb, ...NO_PLANS], cwd, 'git diff');
  const files = gitOk(['diff', '--name-status', '--find-renames', mb, ...NO_PLANS], cwd, 'git diff --name-status')
    .split('\n').filter(Boolean).map((line) => {
      const cols = line.split('\t');
      return { status: cols[0][0], path: cols.at(-1) };
    });
  const untracked = gitOk(['ls-files', '--others', '--exclude-standard', '-z', ...NO_PLANS], cwd, 'git ls-files').split('\0').filter(Boolean);
  const parts = [tracked];
  for (const f of untracked) {
    // exit 1 means "there is a difference": the normal result for a new file
    const r = git(['diff', '--no-color', '--no-ext-diff', '--no-index', '--', '/dev/null', f], cwd);
    if (r.status !== 0 && r.status !== 1) throw new Error(`git diff --no-index ${f}: ${r.stderr}`);
    parts.push(r.stdout);
    files.push({ status: 'A', path: f });
  }
  return { text: parts.filter(Boolean).join(''), files };
}

/** Reads `--base <ref>` and `--out <file>` from `argv`; gives `{ base, out }` or null on a usage error. */
export function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i];
    if ((k !== '--base' && k !== '--out') || typeof argv[i + 1] !== 'string' || k.slice(2) in o) return null;
    o[k.slice(2)] = argv[i + 1];
  }
  return o.base && o.out ? o : null;
}

/** The command: writes the patch file and prints the summary line and the changed files. Gives the exit code. */
export function main(argv, cwd = process.cwd()) {
  const a = parseArgs(argv);
  if (!a || !outOk(a.out)) { console.error(`review-patch: ${USAGE}`); return 2; }
  try {
    const root = gitOk(['rev-parse', '--show-toplevel'], cwd, 'not a git repo').trim();
    const { text, files } = buildPatch(root, a.base);
    const file = path.join(root, a.out);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
    const lines = text ? text.split('\n').length - (text.endsWith('\n') ? 1 : 0) : 0;
    console.log(`patch: ${a.out} (${files.length} files, ${lines} lines)`);
    for (const f of files) console.log(`${f.status} ${f.path}`);
    return 0;
  } catch (e) {
    console.error(`review-patch: ${e.message}`);
    return 2;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
