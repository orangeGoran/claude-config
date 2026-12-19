// sandbox.mjs — the sandbox of one ticket of the A/B test harness: the base repo, the bare origin, ticket.json,
// the lock, one clone per run, the strip commit, the result commit and the cleanup. Guide: docs/ab-test.md.

import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, renameSync, linkSync, readdirSync, realpathSync, openSync, writeSync, closeSync, lstatSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

/** The fixed git options of every git command of the harness: an identity, no signing, no hooks, no fsmonitor command. */
export const GIT_OPTS = ['-c', 'user.name=ab-test', '-c', 'user.email=ab-test@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false'];

/** The diff options of a harness diff in a tree that side B changed: no external diff command and no textconv command. */
export const NO_DIFF_CMDS = ['--no-ext-diff', '--no-textconv'];

/** Gives the harness root: `env.AB_TEST_DIR`, else `~/.cache/claude-ab-test`. */
export function harnessRoot(env = process.env) {
  return env?.AB_TEST_DIR || path.join(os.homedir(), '.cache', 'claude-ab-test');
}

/** Gives the number of `text` when it is a positive whole number (digits only), else null. Example: `'311'` → 311, `'3.5'` → null. */
export function wholeNumber(text) {
  const s = String(text ?? '');
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** The paths of test files: a `test/` folder, a `.test.mjs` or a `.selftest.mjs` file. */
export const TEST_PATH = /(^|\/)test\/|\.test\.mjs$|\.selftest\.mjs$/;

const nameStatusRows = (nameStatus) => String(nameStatus ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const parts = l.split('\t');
  return { status: parts[0][0], path: parts[parts.length - 1] };
});

/**
 * Gives the test paths of `git diff --name-status --no-renames` lines that the PR adds or changes (status D is left out).
 * `pattern` (a RegExp) tells a test path; default TEST_PATH (claude-config). A target gives its `testPattern`.
 */
export function hiddenPaths(nameStatus, pattern = TEST_PATH) {
  return nameStatusRows(nameStatus).filter((r) => r.status !== 'D' && pattern.test(r.path)).map((r) => r.path);
}

/** Gives the sandbox folder of a ticket: `<root>/<key>/<number>` for a target key, else `<root>/<number>`. */
export function targetDir(root, key, number) {
  return key ? path.join(root, key, String(number)) : path.join(root, String(number));
}

/** The time (ms) between SIGTERM and SIGKILL when the harness stops a process group. */
export const KILL_WAIT_MS = 10000;

/** The agent config that side B must not see: a path equal to or below one entry, plus every CLAUDE.md. */
export const STRIP = ['.claude/settings.json', '.claude/settings.local.json', '.claude/skills/', '.claude/agents/', '.claude/commands/', '.codex/'];

/** Tells if `name` (a repo path) is agent config: equal to or below a STRIP entry, or a CLAUDE.md in any folder. */
export function isStripped(name) {
  const n = String(name);
  if (path.posix.basename(n) === 'CLAUDE.md') return true;
  return STRIP.some((s) => (s.endsWith('/') ? n === s.slice(0, -1) || n.startsWith(s) : n === s));
}

/** Gives the names for which isStripped() is true: prepare refuses a PR that changes one of them. */
export function refusedPaths(names) {
  return (names || []).filter(isStripped);
}

/**
 * Gives the plan files that hold the PR's solution: each path below `.plans/` (not `.plans/done/` or `.plans/.validations/`)
 * with status M or D, and for each one the glob `.plans/.validations/<slug>-*`. Returns `{ paths, globs }`.
 * Example: `D .plans/x.md` → paths `['.plans/x.md']`, globs `['.plans/.validations/x-*']`.
 */
export function planLeaks(nameStatus) {
  const paths = [], globs = [];
  for (const r of nameStatusRows(nameStatus)) {
    if (!r.path.startsWith('.plans/') || r.path.startsWith('.plans/done/') || r.path.startsWith('.plans/.validations/')) continue;
    if (r.status !== 'M' && r.status !== 'D') continue;
    paths.push(r.path);
    globs.push(`.plans/.validations/${path.posix.basename(r.path).replace(/\.md$/, '')}-*`);
  }
  return { paths, globs };
}

/** The default command runner: spawnSync with an argument array and no shell. */
export const defaultRun = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts });

/** Runs a command with `run`, throws an Error with the command and its stderr on a failure, gives the trimmed stdout. */
const must = (run, cmd, args, opts) => {
  const r = run(cmd, args, opts);
  if (!r || r.error || r.status !== 0) {
    const why = r?.error ? (r.error.code || r.error.message) : String(r?.stderr ?? '').trim().split('\n')[0] || `exit ${r?.status}`;
    throw new Error(`${cmd} ${args.filter((a) => !GIT_OPTS.includes(a)).slice(0, 4).join(' ')} failed: ${why}`);
  }
  return String(r.stdout ?? '').trim();
};
const git = (run, args, opts) => must(run, 'git', [...GIT_OPTS, ...args], opts);

/**
 * Gives the other worktrees of the checkout `repo`: the `worktree <path>` lines of `git worktree list --porcelain`,
 * without `repo` itself (compared by real path). They can hold the merged code of a ticket, so side B must not read them.
 * Gives [] when `repo` is not set or git fails.
 */
export function otherWorktrees(repo, run = defaultRun) {
  if (!repo) return [];
  const real = (p) => { try { return realpathSync(p); } catch { return p; } };
  let r;
  try { r = run('git', [...GIT_OPTS, '-C', repo, 'worktree', 'list', '--porcelain']); } catch { return []; }
  if (!r || r.error || r.status !== 0) return [];
  const self = real(repo).replace(/\/+$/, '');
  return String(r.stdout ?? '').split('\n').filter((l) => l.startsWith('worktree '))
    .map((l) => l.slice('worktree '.length).replace(/\/+$/, ''))
    .filter((p) => p && real(p).replace(/\/+$/, '') !== self);
}

/** Tells if a process with `pid` lives (EPERM counts as alive). */
export const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

/** Removes the files of `globs` (only the form `<folder>/<prefix>*`) below `root`. */
const removeGlobs = (root, globs) => {
  for (const g of globs) {
    const dir = path.join(root, path.posix.dirname(g));
    const prefix = path.posix.basename(g).replace(/\*$/, '');
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) if (name.startsWith(prefix)) rmSync(path.join(dir, name), { recursive: true, force: true });
  }
};

/**
 * Writes the tree of the submodule `sub` (a repo path) at `commit` into `<into>/<sub>`, from the local submodule checkout
 * `<repo>/<sub>`. Throws `submodule <sub> has no commit <id8>: run git -C <repo>/<sub> fetch (or git submodule update
 * --init)` when that folder is not its own git checkout or does not have the commit. `tar` is the temp archive file.
 * `spec` (optional) are pathspecs for `git archive` (for example `['.', ':!.claude']`), so the left-out paths are never
 * unpacked.
 */
export function writeSubmodule({ repo, sub, commit, into, tar, run = defaultRun, spec = [] }) {
  const src = path.join(repo, sub);
  const hint = () => new Error(`submodule ${sub} has no commit ${String(commit).slice(0, 8)}: run git -C ${src} fetch (or git submodule update --init)`);
  const real = (p) => { try { return realpathSync(p); } catch { return null; } };
  const self = real(src);
  if (!self) throw hint();
  // a folder that is not its own checkout gives the top level of the parent repo
  const top = run('git', [...GIT_OPTS, '-C', src, 'rev-parse', '--show-toplevel']);
  if (!top || top.error || top.status !== 0 || real(String(top.stdout ?? '').trim()) !== self) throw hint();
  const has = run('git', [...GIT_OPTS, '-C', src, 'cat-file', '-e', `${commit}^{commit}`]);
  if (!has || has.error || has.status !== 0) throw hint();
  const dest = path.join(into, sub);
  mkdirSync(dest, { recursive: true });
  git(run, ['-C', src, 'archive', '--format=tar', '-o', tar, commit, ...spec]);
  must(run, 'tar', ['-xf', tar, '-C', dest]);
  rmSync(tar, { force: true });
}

/**
 * Gives the submodules (gitlinks, mode 160000) of the tree of `base` in `repo`: `[{ path, commit, moved }]`. `commit` is
 * the gitlink of `merge` when `git diff --name-only <base> <merge> -- <path>` names the path (`moved` true), else the
 * gitlink of `base`.
 */
export function submodulesOf({ repo, base, merge, run = defaultRun }) {
  const links = git(run, ['-C', repo, 'ls-tree', '-r', base]).split('\n').filter((l) => l.startsWith('160000 '));
  return links.map((l) => {
    const [meta, p] = l.split('\t');
    const baseCommit = meta.split(' ')[2];
    const moved = git(run, ['-C', repo, 'diff', '--name-only', base, merge, '--', p]).split('\n').includes(p);
    let commit = baseCommit;
    if (moved) {
      const m = git(run, ['-C', repo, 'ls-tree', merge, '--', p]).split('\t')[0].split(' ');
      if (m[0] === '160000' && m[2]) commit = m[2];
    }
    return { path: p, commit, moved };
  });
}

/**
 * Builds the sandbox of one ticket: `<root>/<ticket>/` with `repo/` (one commit: the base tree of the PR's merge commit
 * without the plan files that hold the solution, with each submodule tree as plain files and no `.gitmodules`), `origin.git`
 * (a bare repo, the only remote, with `main`) and `ticket.json` (`{ number, pr, title, body, base, merge, hidden, repo,
 * target, submodules }`). With `target` (`{ key, testPattern }`), the sandbox is `<root>/<key>/<pr>/`, the ticket number
 * is the PR number, the title comes from `gh pr view` (no issue read) and the hidden paths match `target.testPattern`.
 * It builds in a temp folder and renames it as the last step; a failure removes the temp folder and throws. `run` is the
 * command runner (tests inject one). Gives `{ dir, ticket }`.
 */
export function prepare({ repo, ticket, pr, root, run = defaultRun, target = null }) {
  const prn = wholeNumber(pr);
  const number = target ? prn : wholeNumber(ticket);
  if (!number || !prn) throw new Error(target ? '--pr must be a positive whole number' : '--ticket and --pr must be positive whole numbers');
  mkdirSync(target ? path.join(root, target.key) : root, { recursive: true });
  const realRoot = realpathSync(root);
  const dir = targetDir(realRoot, target?.key, number);
  const parent = path.dirname(dir);
  if (existsSync(dir)) throw new Error('sandbox exists: run cleanup first');
  let view;
  const fields = target ? 'mergeCommit,state,title' : 'mergeCommit,state';
  try { view = JSON.parse(must(run, 'gh', ['pr', 'view', String(prn), '--json', fields], { cwd: repo })); } catch (e) { throw new Error(`gh pr view ${prn}: ${e.message}`); }
  if (view?.state !== 'MERGED') throw new Error(`PR ${prn} is not merged (state ${view?.state})`);
  const merge = view?.mergeCommit?.oid;
  if (typeof merge !== 'string' || !/^[0-9a-f]{7,64}$/.test(merge)) throw new Error(`PR ${prn} has no merge commit`);
  const has = run('git', [...GIT_OPTS, '-C', repo, 'cat-file', '-e', `${merge}^{commit}`]);
  if (!has || has.status !== 0) throw new Error(`merge commit ${merge} not found: run git fetch origin`);
  const base = git(run, ['-C', repo, 'rev-parse', `${merge}^1`]);
  const nameStatus = git(run, ['-C', repo, 'diff', '--name-status', '--no-renames', base, merge]);
  const names = nameStatus.split('\n').filter(Boolean).map((l) => l.split('\t').pop());
  const refused = refusedPaths(names);
  if (refused.length) throw new Error(`the PR changes agent config: ${refused.join(', ')}`);
  let issue;
  if (target) issue = { title: view?.title, body: '' };
  else {
    try { issue = JSON.parse(must(run, 'gh', ['issue', 'view', String(number), '--json', 'number,title,body'], { cwd: repo })); } catch (e) { throw new Error(`gh issue view ${number}: ${e.message}`); }
  }
  const tmp = path.join(parent, `.tmp-${number}-${process.pid}`);
  rmSync(tmp, { recursive: true, force: true });
  try {
    mkdirSync(path.join(tmp, 'repo'), { recursive: true });
    const tar = path.join(tmp, 'base.tar');
    git(run, ['-C', repo, 'archive', '--format=tar', '-o', tar, base]);
    must(run, 'tar', ['-xf', tar, '-C', path.join(tmp, 'repo')]);
    rmSync(tar);
    // git archive leaves a submodule folder empty: write each submodule tree as plain files
    const submodules = submodulesOf({ repo, base, merge, run });
    for (const s of submodules) writeSubmodule({ repo, sub: s.path, commit: s.commit, into: path.join(tmp, 'repo'), tar: path.join(tmp, 'sub.tar'), run });
    if (submodules.length) rmSync(path.join(tmp, 'repo', '.gitmodules'), { force: true });
    const leaks = planLeaks(nameStatus);
    for (const p of leaks.paths) rmSync(path.join(tmp, 'repo', p), { force: true });
    removeGlobs(path.join(tmp, 'repo'), leaks.globs);
    const r = path.join(tmp, 'repo');
    git(run, ['-C', r, 'init', '-q', '-b', 'main']);
    // -f: the archive holds only tracked files, also those that a .gitignore of the base tree matches
    git(run, ['-C', r, 'add', '-A', '-f']);
    git(run, ['-C', r, 'commit', '-q', '--allow-empty', '-m', `ab: base ${base}`]);
    git(run, ['init', '-q', '--bare', path.join(tmp, 'origin.git')]);
    git(run, ['-C', r, 'remote', 'add', 'origin', '../origin.git']);
    git(run, ['-C', r, 'push', '-q', 'origin', 'main']);
    const hidden = hiddenPaths(nameStatus, target ? new RegExp(target.testPattern) : TEST_PATH);
    const info = { number, pr: prn, title: String(issue?.title ?? ''), body: String(issue?.body ?? ''), base, merge, hidden, repo: path.resolve(repo), target: target?.key ?? null, submodules };
    writeFileSync(path.join(tmp, 'ticket.json'), JSON.stringify(info, null, 2) + '\n');
    renameSync(tmp, dir);
    return { dir, ticket: info };
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}

/** Reads the lock text of `file`: `{ info }` with the parsed JSON, or `{ info: null }` when it is not valid JSON, or null when the file is gone. */
const readLockFile = (file) => {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  try {
    const info = JSON.parse(text);
    return { info: info && typeof info === 'object' ? info : null };
  } catch { return { info: null }; }
};
const isStaleLock = (l) => !l.info || !alive(l.info.pid);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Gives the lock of the sandbox `dir` (`{ pid, start, run, own }`), or null when there is none or it is not valid JSON. */
export function readLock(dir) {
  return readLockFile(path.join(dir, '.lock'))?.info ?? null;
}

const OWN_NAME = /^\.lock\.own-\d+-[0-9a-f]+$/;

/**
 * Claims the stale lock `info` of the sandbox `dir` through its owner file (`info.own`, a name that only that owner had):
 * only the caller whose rename of the owner file succeeds removes `.lock`. A late caller that read the same stale lock
 * finds the owner file gone and removes nothing, so a live lock that another caller linked in the meantime stays.
 * Gives true when this caller removed the stale lock.
 */
export function claimStale(dir, info) {
  if (!OWN_NAME.test(String(info?.own))) return false;
  const claimed = path.join(dir, `${info.own}.claimed-${process.pid}`);
  try { renameSync(path.join(dir, info.own), claimed); } catch (e) { if (e.code === 'ENOENT') return false; throw e; }
  rmSync(path.join(dir, '.lock'), { force: true });
  rmSync(claimed, { force: true });
  return true;
}

/**
 * Takes the lock of the sandbox `dir` for `run` (`b-<n>` or `cleanup`). The lock is made whole: an owner file
 * `.lock.own-<pid>-<random>` linked to `.lock`; the owner file stays while the lock is held.
 * A stale lock (a PID that is not alive) is claimed through its owner file (`claimStale()`), so only one caller removes it.
 * A stale lock with no owner file name (text that is not JSON) is claimed by a rename of `.lock`. When its owner file is
 * gone, a claimer took it: the caller waits while that claimer lives, and uses the rename claim only when the claim file
 * `<owner file>.claimed-<pid>` names a dead PID.
 * A live lock throws `sandbox busy: <run> pid <pid>`.
 */
export function takeLock(dir, run) {
  const file = path.join(dir, '.lock');
  for (let i = 0; i < 200; i++) {
    const own = `.lock.own-${process.pid}-${randomBytes(4).toString('hex')}`;
    const tmp = path.join(dir, own);
    writeFileSync(tmp, JSON.stringify({ pid: process.pid, start: Date.now(), run, own }));
    try { linkSync(tmp, file); return; } catch (e) {
      rmSync(tmp, { force: true });
      if (e.code !== 'EEXIST') throw e;
    }
    const cur = readLockFile(file);
    if (!cur) continue;
    if (!isStaleLock(cur)) throw new Error(`sandbox busy: ${cur.info.run} pid ${cur.info.pid}`);
    const staleOwn = cur.info?.own;
    let deadClaims = [];
    if (OWN_NAME.test(String(staleOwn))) {
      if (existsSync(path.join(dir, staleOwn))) { claimStale(dir, cur.info); pause(5); continue; }
      // The owner file is gone: a claimer took it. While that claimer lives, it removes .lock itself, so wait.
      // Only a claimer that stopped before it removed .lock (its claim file names a dead PID) lets the rename claim go on.
      const prefix = `${staleOwn}.claimed-`;
      deadClaims = readdirSync(dir).filter((f) => f.startsWith(prefix));
      if (!deadClaims.length || deadClaims.some((f) => alive(Number(f.slice(prefix.length))))) { pause(5); continue; }
    }
    const claimed = path.join(dir, `.lock.stale-${process.pid}`);
    try { renameSync(file, claimed); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    const again = readLockFile(claimed);
    if (!again || isStaleLock(again)) {
      rmSync(claimed, { force: true });
      for (const f of deadClaims) rmSync(path.join(dir, f), { force: true });
      continue;
    }
    // another caller's live lock: put it back, then try again (it gives "sandbox busy")
    try { linkSync(claimed, file); } catch { /* a third caller linked first: its lock stays */ }
    rmSync(claimed, { force: true });
    pause(20);
  }
  throw new Error('sandbox busy: the lock did not settle');
}

/** Writes a new `run` name into the lock of the sandbox `dir` that this process holds (a temp file and a rename, so it is never half written). */
export function relabelLock(dir, run) {
  const file = path.join(dir, '.lock');
  const cur = readLockFile(file);
  if (cur?.info?.pid !== process.pid) throw new Error('the lock is not held by this process');
  const tmp = path.join(dir, `.lock.tmp-${process.pid}-${randomBytes(4).toString('hex')}`);
  writeFileSync(tmp, JSON.stringify({ ...cur.info, run }));
  renameSync(tmp, file);
}

/** Frees the lock of the sandbox `dir` and its owner file when the lock names this process; else does nothing. */
export function freeLock(dir) {
  const l = readLockFile(path.join(dir, '.lock'));
  if (l?.info?.pid !== process.pid) return;
  rmSync(path.join(dir, '.lock'), { force: true });
  if (OWN_NAME.test(String(l.info.own))) rmSync(path.join(dir, l.info.own), { force: true });
}

/**
 * Gives true when the judge v3 tests of the sandbox `dir` exist (the folder `judge/v3/`, so also the `.try-<k>` folder of a
 * stopped writer). An entry point that starts an implementer checks it under the lock and refuses when it is true.
 */
export const v3TestsExist = (dir) => existsSync(path.join(dir, 'judge', 'v3'));

/** The refusal text of an implementer entry point when v3TestsExist() is true. */
export const V3_REFUSAL = 'judge v3 tests exist: the implementers must run before judge3';

/** Gives the lowest n ≥ 1 with no `runs/<side>-<n>/` folder in the sandbox `dir`. The caller holds the lock. */
export function nextRun(dir, side) {
  let n = 1;
  while (existsSync(path.join(dir, 'runs', `${side}-${n}`))) n++;
  return n;
}

/**
 * Makes the run folder `runs/<side>-<n>/` and clones `origin.git` (only `main`, no tags) into its `tree/`, on the new branch
 * `ab/<ticket>/<side>-<n>`. Refuses an existing run folder. A failed clone or switch removes the run folder and throws.
 * Gives `{ runDir, tree, branch }`.
 */
export function addRun({ dir, ticket, side, n, run = defaultRun }) {
  const runDir = path.join(dir, 'runs', `${side}-${n}`);
  mkdirSync(path.join(dir, 'runs'), { recursive: true });
  try { mkdirSync(runDir); } catch (e) { if (e.code === 'EEXIST') throw new Error(`run exists: ${side}-${n}`); throw e; }
  const tree = path.join(runDir, 'tree');
  const branch = `ab/${ticket}/${side}-${n}`;
  try {
    git(run, ['clone', '-q', '--single-branch', '--branch', 'main', '--no-tags', path.join(dir, 'origin.git'), tree]);
    git(run, ['-C', tree, 'switch', '-q', '-c', branch]);
  } catch (e) {
    rmSync(runDir, { recursive: true, force: true });
    throw e;
  }
  return { runDir, tree, branch };
}

/**
 * Removes the tracked agent config files (isStripped) from `tree`, commits `ab: strip agent config` and gives the commit id.
 * With `addAll` (after a target setup), the strip commit also takes the files that are not ignored and that the setup made,
 * so they do not count as B's changes in the result commit.
 */
export function stripAgentConfig(tree, run = defaultRun, { addAll = false } = {}) {
  if (addAll) git(run, ['-C', tree, 'add', '-A']);
  const files = git(run, ['-C', tree, 'ls-files', '-z']).split('\0').filter(Boolean).filter(isStripped);
  for (let i = 0; i < files.length; i += 200) git(run, ['-C', tree, 'rm', '-q', '--', ...files.slice(i, i + 200)]);
  git(run, ['-C', tree, 'commit', '-q', '--allow-empty', '-m', 'ab: strip agent config']);
  return git(run, ['-C', tree, 'rev-parse', 'HEAD']);
}

/** The files below `.git/` of a run tree that can make git run a command (a filter, a diff driver, an include): config and info attributes. */
const GIT_CMD_FILES = ['config', 'info/attributes'];

/** Throws when `.git` or `.git/info` of `tree` is not a plain folder (a symlink or a gitfile can point git at other files). */
function plainGitDir(tree) {
  for (const p of ['.git', '.git/info']) {
    const st = lstatSync(path.join(tree, p), { throwIfNoEntry: false });
    // `.git/info` can be missing; `.git` must be there
    if (!st && p === '.git/info') continue;
    if (!st || !st.isDirectory()) throw new Error(`${p} of the run tree is not a plain folder`);
  }
}

/**
 * Gives the text of the `.git/config` and `.git/info/attributes` files of `tree` (null for a missing file). The caller
 * keeps it before side B starts and gives it to commitResult(), which puts the files back before the harness git calls.
 */
export function gitCmdFiles(tree) {
  plainGitDir(tree);
  const out = {};
  for (const f of GIT_CMD_FILES) {
    const full = path.join(tree, '.git', f);
    out[f] = existsSync(full) ? readFileSync(full, 'utf8') : null;
  }
  return out;
}

/**
 * Commits every change of `tree` as `ab: side result` (also an empty one) and gives the commit id. With `gitFiles`
 * (gitCmdFiles() of the tree before side B), it first puts back `.git/config` and `.git/info/attributes`: side B must not
 * leave a git setting (a `core.fsmonitor` command, a clean filter, `diff.external`) that runs its code in a harness git call.
 */
export function commitResult(tree, run = defaultRun, { gitFiles = null } = {}) {
  if (gitFiles) {
    plainGitDir(tree);
    for (const f of GIT_CMD_FILES) {
      const full = path.join(tree, '.git', f);
      // remove first: a symlink in place of the file must not take the write to another file
      rmSync(full, { force: true });
      if (gitFiles[f] !== null && gitFiles[f] !== undefined) {
        mkdirSync(path.dirname(full), { recursive: true });
        writeFileSync(full, gitFiles[f]);
      }
    }
  }
  git(run, ['-C', tree, 'add', '-A']);
  git(run, ['-C', tree, 'commit', '-q', '--allow-empty', '-m', 'ab: side result']);
  return git(run, ['-C', tree, 'rev-parse', 'HEAD']);
}

/**
 * Removes the sandbox `targetDir(root, target, ticket)` after it checks that the folder is below `root`, holds `ticket.json`
 * and is not locked by a live process (it takes the lock itself). Also removes the `.tmp-<ticket>-<pid>` folders of dead
 * PIDs in the same parent folder. `target` is a target key or null (claude-config).
 */
export function cleanup({ root, ticket, target = null }) {
  const number = wholeNumber(ticket);
  if (!number) throw new Error('--ticket must be a positive whole number');
  if (!existsSync(root)) throw new Error(`no harness root: ${root}`);
  const realRoot = realpathSync(root);
  const dir = targetDir(realRoot, target, number);
  const parent = path.dirname(dir);
  for (const name of existsSync(parent) ? readdirSync(parent) : []) {
    const m = name.match(/^\.tmp-(\d+)-(\d+)$/);
    if (m && Number(m[1]) === number && !alive(Number(m[2]))) rmSync(path.join(parent, name), { recursive: true, force: true });
  }
  if (!existsSync(dir)) throw new Error(`no sandbox for ticket ${number}${target ? ` of target ${target}` : ''}`);
  // a symlink can point outside the root: the check uses the real path
  const real = realpathSync(dir);
  const rel = path.relative(realRoot, real);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`not below the harness root: ${real}`);
  if (!existsSync(path.join(real, 'ticket.json'))) throw new Error(`not a sandbox (no ticket.json): ${real}`);
  takeLock(real, 'cleanup');
  rmSync(real, { recursive: true, force: true });
}

const SETUP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

/** Gives the tree id of the index of the git work tree `tree` (`git write-tree`), or null when git fails. */
function indexTree(run, tree) {
  const r = run('git', [...GIT_OPTS, '-C', tree, 'write-tree']);
  return r && !r.error && r.status === 0 ? String(r.stdout).trim() : null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Tells if the process group `pid` has no process left. */
export const groupGone = (pid) => { try { process.kill(-pid, 0); return false; } catch (e) { return e.code === 'ESRCH'; } };

/** Stops the process group `pid`: SIGTERM, then SIGKILL after `killWaitMs`, and waits until the group is gone. */
async function stopGroup(pid, killWaitMs) {
  if (!pid || groupGone(pid)) return;
  try { process.kill(-pid, 'SIGTERM'); } catch { /* the group ended */ }
  for (let waited = 0; waited < killWaitMs && !groupGone(pid); waited += 50) await sleep(50);
  if (groupGone(pid)) return;
  try { process.kill(-pid, 'SIGKILL'); } catch { /* the group ended */ }
  for (let i = 0; i < 200 && !groupGone(pid); i++) await sleep(50);
}

/**
 * Runs the setup commands of `target` (`target.setup`, for example `pnpm install --frozen-lockfile`) in `tree`, one after
 * the other, with the env `env` and stdout and stderr appended to the file `log`. Each command runs detached in its own
 * process group. The group is stopped (SIGTERM, then SIGKILL after `killWaitMs`) at `target.setupMinutes`, on SIGINT,
 * SIGTERM or SIGHUP of the harness, and after a normal exit for the processes left in it. It stops at the first failure.
 * At the end `git -C <tree> diff --quiet` must pass and the index must be the same as at the start (`git write-tree`):
 * a setup must not change a tracked file, also not a staged one.
 * Gives `{ sec, ok, cmd, code, endedAt, signal }`: `cmd` is the failed command (or `setup changed tracked files`), or all
 * commands joined with `; ` when `ok`; `code` is the exit code of the failed command (null for a stop or a spawn error).
 */
export async function runSetup({ tree, target, env, log, spawnImpl = spawn, run = defaultRun, killWaitMs = KILL_WAIT_MS }) {
  const t0 = Date.now();
  const cmds = target?.setup ?? [];
  const label = (c) => c.join(' ');
  const done = (ok, cmd, code = null, signal = null) => ({ sec: Math.round((Date.now() - t0) / 100) / 10, ok, cmd, code, endedAt: Date.now(), signal });
  mkdirSync(path.dirname(log), { recursive: true });
  const fd = openSync(log, 'a');
  let signal = null, current = null, killTimer = null;
  // SIGTERM now, SIGKILL after killWaitMs: a command that ignores SIGTERM must not hold the harness (and its lock) forever
  const stopCurrent = () => {
    const pid = current?.pid;
    if (!pid || killTimer) return;
    try { process.kill(-pid, 'SIGTERM'); } catch { /* the group ended */ }
    killTimer = setTimeout(() => { try { process.kill(-pid, 'SIGKILL'); } catch { /* the group ended */ } }, killWaitMs);
  };
  const onSignal = (sig) => { signal = sig; stopCurrent(); };
  const before = indexTree(run, tree);
  for (const s of SETUP_SIGNALS) process.on(s, onSignal);
  try {
    for (const c of cmds) {
      if (signal) return done(false, label(c), null, signal);
      writeSync(fd, `$ ${label(c)}\n`);
      let timedOut = false;
      const child = spawnImpl(c[0], c.slice(1), { cwd: tree, env, detached: true, stdio: ['ignore', fd, fd] });
      current = child;
      const timer = setTimeout(() => { timedOut = true; stopCurrent(); }, (target.setupMinutes ?? 15) * 60000);
      const exit = await new Promise((resolve) => {
        child.once('error', (e) => resolve({ error: e.code || e.message }));
        child.once('exit', (code, sig) => resolve({ code, sig }));
      });
      clearTimeout(timer);
      clearTimeout(killTimer);
      killTimer = null;
      // a child that the command left in its group must not write to the tree after the setup
      await stopGroup(child.pid, killWaitMs);
      current = null;
      if (signal) return done(false, label(c), null, signal);
      if (timedOut) return done(false, `${label(c)} (stopped after ${target.setupMinutes} min)`);
      if (exit.error) return done(false, `${label(c)} (${exit.error})`);
      if (exit.code !== 0) return done(false, label(c), exit.code ?? exit.sig);
    }
    const diff = run('git', [...GIT_OPTS, '-C', tree, 'diff', '--quiet']);
    if (!diff || diff.error || diff.status !== 0) return done(false, 'setup changed tracked files', diff?.status ?? null);
    // a setup that changes a tracked file and stages it passes `git diff --quiet`: the index must be the one of the start
    if (indexTree(run, tree) !== before) return done(false, 'setup changed tracked files');
    return done(true, cmds.map(label).join('; '));
  } finally {
    clearTimeout(killTimer);
    for (const s of SETUP_SIGNALS) process.off(s, onSignal);
    closeSync(fd);
  }
}
