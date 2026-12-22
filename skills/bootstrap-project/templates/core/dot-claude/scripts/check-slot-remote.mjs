// check-slot-remote.mjs — the test-worker client of check-slot.mjs.
//
// check-slot.mjs loads this file with import() only when the pool folder has a valid remote.json
// (the local dashboard's test workers are on). A waiting part of a run can then go to a test worker
// on another computer: the wrapper offers the part to the local dashboard, takes its ticket out of
// the line, confirms, and reads the job until it is done. This file has the git checks and the HTTP
// calls; the line rules stay in check-slot.mjs. It imports nothing from check-slot.mjs.
//
// The Mac-only mark: a test file that needs macOS has a line that is only `// test-worker: macos-only`
// (or the `#` form) in its first 10 lines. macOnlyOf() gives the OS of an offer from these marks:
// 'darwin' (only a Mac worker can take the part) or 'any'.
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { execFile } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';
import { Buffer } from 'node:buffer';

const GIT_TIMEOUT_MS = 5000;
const HTTP_TIMEOUT_MS = 2000;
// a done job answer can hold up to 4 MB of output: its body gets more time than its headers
const JOB_BODY_TIMEOUT_MS = 20000;

/**
 * The test-runner options that an offer can carry: test filters and limits only, none of them loads
 * code. A long option also takes the `--name=value` form; a short option only its bare form.
 */
export const OFFER_OPTIONS = Object.freeze([
  '--test-name-pattern', '--test-skip-pattern', '--test-only', '--test-timeout', '--test-shard',
  '--testNamePattern', '--grep', '-t', '-k', '-g',
]);
// --test-reporter loads a module for any other value
const REPORTERS = new Set(['spec', 'tap', 'dot', 'junit', 'lcov']);

/**
 * Tells if the arguments of an offer are safe for a test worker to run. Gives true when each one is
 * an option of OFFER_OPTIONS, `--test-reporter=<built-in reporter>`, or a relative path with no `..`
 * part (also with a test selector `<path>::<name>` or `<path>:<line>`, or the value of the option
 * before it). Gives false for anything else, for example `--import=data:...` or `/etc/x`.
 */
export function argsAllowed(args) {
  if (!Array.isArray(args)) return false;
  return args.every((a) => {
    if (typeof a !== 'string' || a === '' || a.includes('\0')) return false;
    if (a.startsWith('-')) {
      if (!a.startsWith('--')) return OFFER_OPTIONS.includes(a);
      const eq = a.indexOf('=');
      const name = eq < 0 ? a : a.slice(0, eq);
      if (name === '--test-reporter') return eq > 0 && REPORTERS.has(a.slice(eq + 1));
      return OFFER_OPTIONS.includes(name);
    }
    const p = a.replace(/::.*$/, '').replace(/:\d+(?::\d+)?$/, '');
    return !path.isAbsolute(p) && !p.split(/[\\/]/).includes('..');
  });
}

/**
 * Gives the environment of a git call of this file: `env` with no `GIT_*` variable (a git hook that starts
 * the tests can set GIT_DIR or GIT_INDEX_FILE), with GIT_TERMINAL_PROMPT=0 and the keys of `extra`.
 */
export function gitEnv(env = process.env, extra = {}) {
  const out = {};
  for (const [k, v] of Object.entries(env)) if (!k.startsWith('GIT_')) out[k] = v;
  return { ...out, GIT_TERMINAL_PROMPT: '0', ...extra };
}

/** Runs git in root with a 5 s timeout. Gives its stdout, or null on any error. */
const git = (root, args) => new Promise((resolve) => {
  execFile('git', args, { cwd: root, timeout: GIT_TIMEOUT_MS, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, env: gitEnv() },
    (e, out) => resolve(e ? null : String(out)));
});

/**
 * The Mac-only mark as a JS RegExp: a line that is only `// test-worker: macos-only` or `# test-worker: macos-only`.
 * The blank characters are those of `[[:space:]]` in MAC_ONLY_GREP (also the CR of a CRLF line).
 */
export const MAC_ONLY_RE = /^[ \t\v\f\r]*(\/\/|#)[ \t\v\f\r]*test-worker:[ \t\v\f\r]*macos-only[ \t\v\f\r]*$/;
/** The mark counts only in the first MAC_ONLY_LINES lines of a file. */
export const MAC_ONLY_LINES = 10;
// the same rule as MAC_ONLY_RE, in the POSIX form of git grep -E (a line holds no LF)
const MAC_ONLY_GREP = '^[[:space:]]*(//|#)[[:space:]]*test-worker:[[:space:]]*macos-only[[:space:]]*$';

/**
 * Gives the paths of the checked-out submodules of root, also nested ones, relative to root with `/`
 * separators. A root with no `.gitmodules` gives [] with no git call. Gives null when git fails.
 * Example: `contracts` with the nested submodule `schemas` → ['contracts', 'contracts/schemas'].
 */
async function submodulePaths(root) {
  if (!existsSync(path.join(root, '.gitmodules'))) return [];
  // the command runs in the shell of git: printf ends each path with a NUL
  const out = await git(root, ['submodule', 'foreach', '--quiet', '--recursive', 'printf "%s\\0" "$displaypath"']);
  return out === null ? null : out.split('\0').filter(Boolean);
}

/**
 * Finds the files of root that have the Mac-only mark in their first MAC_ONLY_LINES lines, with one
 * `git grep` in root and one in each checked-out submodule, also nested ones (tracked files, and
 * untracked files that git does not ignore). Gives a Set of paths relative to root with `/` separators
 * (empty when no file has the mark), or null when the marks are not known: a git call fails, or a submodule
 * is not checked out (a worker checks it out, so its marked files would run there).
 * Example: a marked `mac.test.mjs` in the submodule `contracts` → `contracts/mac.test.mjs`.
 */
export async function markedFiles(root) {
  // git grep --untracked does not look into submodules
  const subs = await submodulePaths(root);
  if (subs === null) return null;
  if (existsSync(path.join(root, '.gitmodules'))) {
    // a status line that starts with - is a submodule that is not checked out: foreach skips it, but a worker checks it out
    const status = await git(root, ['submodule', 'status', '--recursive']);
    if (status === null || /^-/m.test(status)) return null;
  }
  const all = new Set();
  for (const sub of ['', ...subs]) {
    const found = await grepMarks(path.join(root, sub));
    if (found === null) return null;
    for (const f of found) all.add(sub ? `${sub}/${f}` : f);
  }
  return all;
}

/** The marked files of one work tree, relative to it (submodules not included), or null when git fails. */
function grepMarks(root) {
  return new Promise((resolve) => {
    // grep.column=false: a user setting grep.column=true adds a column field, and the parse below then misses files
    execFile('git', ['-c', 'grep.column=false', 'grep', '-z', '-n', '-I', '--no-color', '--untracked', '-E', MAC_ONLY_GREP],
      { cwd: root, timeout: GIT_TIMEOUT_MS, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, env: gitEnv() },
      (e, out) => {
        // exit 1 is "no match", not an error
        if (e) { resolve(e.code === 1 && !e.killed && !String(out ?? '') ? new Set() : null); return; }
        const set = new Set();
        // each match: <path> NUL <line> NUL <text> LF; the text cannot hold a LF
        const fields = String(out).split('\0');
        for (let i = 0; i + 1 < fields.length; i += 2) {
          const file = i === 0 ? fields[i] : fields[i].slice(fields[i].indexOf('\n') + 1);
          const line = Number(fields[i + 1]);
          if (file && Number.isInteger(line) && line <= MAC_ONLY_LINES) set.add(file.split(path.sep).join('/'));
        }
        resolve(set);
      });
  });
}

/**
 * Gives the OS that a part needs: 'darwin' (only a Mac worker can take it) or 'any'.
 * - No marked file in root → 'any'.
 * - full or e2e → 'darwin' when root has a marked file (a suite part runs files known only after the cut).
 * - one → 'darwin' when a path argument (relative to root, a selector `::<name>` or `:<line>` cut off)
 *   is a marked file, a folder that holds one (both compared without case), or holds a glob character
 *   (`*`, `?`, `[`); else 'any'.
 *   Option arguments (they start with -) do not count; the value of an option given as its own
 *   argument counts as a path (the safe side).
 * - A git error, or a submodule that is not checked out → 'darwin'.
 * `marked` (optional) is the answer of markedFiles(root) that the caller has already; a run with several
 * parts reads the marks once and gives them to each call. Without it, the call reads them itself.
 */
export async function macOnlyOf(root, suite, args = [], marked) {
  if (marked === undefined) marked = await markedFiles(root);
  if (marked === null) return 'darwin';
  if (marked.size === 0) return 'any';
  if (suite !== 'one') return 'darwin';
  // the paths compare without case: on a Mac `Apps/Mac/x.test.mjs` opens `apps/mac/x.test.mjs` (the safe side elsewhere)
  const lower = [...marked].map((f) => f.toLowerCase());
  const hit = (a) => {
    if (typeof a !== 'string' || a === '' || a.startsWith('-')) return false;
    const p = a.replace(/::.*$/, '').replace(/:\d+(?::\d+)?$/, '');
    if (/[*?[]/.test(p)) return true;
    const rel = path.relative(root, path.resolve(root, p)).split(path.sep).join('/').toLowerCase();
    if (rel === '') return true;
    for (const f of lower) if (f === rel || f.startsWith(`${rel}/`)) return true;
    return false;
  };
  return (Array.isArray(args) ? args : []).some(hit) ? 'darwin' : 'any';
}

/**
 * Gives the origin URL in one form that two computers can compare, or null when it must not leave
 * this computer or cannot be compared. `git@<host>:<path>` becomes `https://<host>/<path>`; an
 * `https:` or `file:` URL keeps its form; an absolute path stays a path. A trailing `/` is dropped.
 * Null: a URL with a login (user or password), another scheme (`http:`, `ssh:`, …), a query or a
 * fragment, or a relative path.
 * Example: `git@github.com:example/claude-config.git` → `https://github.com/example/claude-config.git`.
 */
export function normalizeOrigin(url) {
  if (typeof url !== 'string') return null;
  let u = url.trim();
  if (!u) return null;
  const scp = u.match(/^git@([A-Za-z0-9.-]+):(?!\/\/)(.+)$/);
  if (scp) u = `https://${scp[1]}/${scp[2].replace(/^\/+/, '')}`;
  if (u.startsWith('/')) {
    const p = path.posix.normalize(u).replace(/\/+$/, '');
    return p || null;
  }
  let parsed;
  try { parsed = new URL(u); } catch { return null; }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'file:') return null;
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
  if (parsed.protocol === 'https:' && !parsed.host) return null;
  const pathname = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.protocol}//${parsed.host.toLowerCase()}${pathname}`;
}

/** The reasons that spillable() gives to `opts.why`: fixed texts, so the wrapper can print them. */
export const SPILL_WHY = Object.freeze({
  args: 'test arguments not allowed', outside: 'a path outside the repo', origin: 'origin URL not allowed',
  git: 'git error', patch: 'changes and no patch support', submodule: 'changes in a submodule', noBase: 'no commit on origin',
});

/**
 * Tells if a run can go to a test worker. Gives `{ sha, origin, dirty }`:
 * - a clean tree (`git status --porcelain`) whose HEAD an `origin/*` branch has → `{ sha: HEAD, dirty: false }`;
 * - else (changes, or HEAD not on origin) → `{ sha: <base>, dirty: true }`: the base is HEAD when an
 *   origin branch has it, else the first boundary commit (a `-` line) of
 *   `git rev-list --boundary HEAD --not --remotes=origin`. The worker gets the base and a patch (buildPatch()).
 * Gives null when the origin is null after normalizeOrigin(), a git call fails, argsAllowed() refuses
 * the arguments, an argument that does not start with - is an absolute path or a path outside the root,
 * also with a test selector (`<path>::<name>`, `<path>:<line>`) (the worker does not have that file),
 * or, for a dirty run, HEAD has no ancestor on origin. A repo with submodules that did not change spills:
 * the worker updates them.
 * A dirty run gives null also when `opts.patch` is not true: a caller that cannot send a patch (a
 * check-slot.mjs older than the patch rule) would offer the base alone, and the worker would test old code.
 * A changed submodule (another commit, changed or untracked files in it, also in a nested one, whatever
 * its `ignore` setting and `status.showUntrackedFiles` say) cannot go in a patch: the worker checks the
 * submodules out at the commits of the base. With `opts.snapshot` true (the caller offers such a run only
 * as a snapshot, never with a patch) the answer has `dirty: true` and `snapshotOnly: true`; without it
 * the answer is null.
 * `opts.why`, when it is a function, gets the reason of a null as one fixed text before the return
 * (SPILL_WHY values). Example: a change in `contracts/` of a repo with the submodule `contracts` →
 * with `snapshot: true` `{ sha, origin, dirty: true, snapshotOnly: true }`; without it
 * why('changes in a submodule'), null.
 */
export async function spillable(root, suite, args = [], { patch = false, snapshot = false, why } = {}) {
  const no = (reason) => { if (typeof why === 'function') why(reason); return null; };
  const outside = (a) => {
    const p = a.replace(/::.*$/, '').replace(/:\d+(?::\d+)?$/, '');
    if (path.isAbsolute(p)) return true;
    const rel = path.relative(root, path.resolve(root, p));
    return rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
  };
  if (!argsAllowed(args)) return no(SPILL_WHY.args);
  if (args.some((a) => typeof a === 'string' && !a.startsWith('-') && outside(a))) return no(SPILL_WHY.outside);
  const origin = normalizeOrigin((await git(root, ['remote', 'get-url', 'origin']))?.trim());
  if (!origin) return no(SPILL_WHY.origin);
  // porcelain v2 marks a submodule entry (`1`, `2` or `u` line) with a field that starts with S; --ignore-submodules=none
  // also shows a submodule whose .gitmodules entry says ignore = dirty or all. `normal` overrules a setting `no` and
  // gives one line for a new folder, so a folder with very many new files does not pass the output limit of git()
  const status = await git(root, ['--no-optional-locks', '-c', 'status.showUntrackedFiles=normal', 'status', '--porcelain=v2', '--ignore-submodules=none']);
  if (status === null) return no(SPILL_WHY.git);
  let subChanged = status.split('\n').some((l) => /^[12u] \S+ S/.test(l));
  if (!subChanged) {
    // the status of root does not show each change: a submodule can hide its new files, or a nested one with ignore = all
    const subs = await submodulePaths(root);
    if (subs === null) return no(SPILL_WHY.git);
    for (const sub of subs) {
      const s = await git(path.join(root, sub), ['--no-optional-locks', '-c', 'status.showUntrackedFiles=normal', 'status', '--porcelain', '--ignore-submodules=none']);
      if (s === null) return no(SPILL_WHY.git);
      if (s.trim()) { subChanged = true; break; }
    }
  }
  const head = (await git(root, ['rev-parse', 'HEAD']))?.trim();
  if (!head || !/^[0-9a-f]{40}$/.test(head)) return no(SPILL_WHY.git);
  const branches = await git(root, ['branch', '-r', '--contains', head, '--list', 'origin/*']);
  if (branches === null) return no(SPILL_WHY.git);
  const onOrigin = !!branches.trim();
  if (onOrigin && !status.trim() && !subChanged) return { sha: head, origin, dirty: false };
  if (patch !== true) return no(SPILL_WHY.patch);
  if (subChanged && snapshot !== true) return no(SPILL_WHY.submodule);
  const only = subChanged ? { snapshotOnly: true } : {};
  if (onOrigin) return { sha: head, origin, dirty: true, ...only };
  const bound = await git(root, ['rev-list', '--boundary', 'HEAD', '--not', '--remotes=origin']);
  if (bound === null) return no(SPILL_WHY.git);
  const base = bound.split('\n').find((l) => l.startsWith('-'))?.slice(1).trim();
  if (!base || !/^[0-9a-f]{40}$/.test(base)) return no(SPILL_WHY.noBase);
  return { sha: base, origin, dirty: true, ...only };
}

/** The time (ms) that one buildPatch() may take in total. */
export const PATCH_BUILD_MS = 20000;
/** The time (ms) that one uploadPatch() may take. */
export const PATCH_UPLOAD_MS = 10000;
/**
 * The time (ms) from the offer that the build and the upload of a patch may take together: the dashboard keeps a
 * patch reservation 30 s with no upload, and 5 s stay for the offer answer and the clocks of the two computers.
 */
export const PATCH_WINDOW_MS = 25000;
/** The default size limit of one patch: 8 MB. */
export const PATCH_MAX = 8 * 1024 * 1024;

/** Runs git with async execFile and a buffer result. Gives `{ out }` or `{ error }` (the error of execFile). */
const gitBuf = (root, args, env, timeout, maxBuffer) => new Promise((resolve) => {
  if (timeout <= 0) { resolve({ error: { code: 'ETIMEDOUT' } }); return; }
  execFile('git', args, { cwd: root, timeout, encoding: 'buffer', maxBuffer, env },
    (e, out) => resolve(e ? { error: e } : { out: Buffer.isBuffer(out) ? out : Buffer.from(out ?? '') }));
});

/**
 * Builds the patch of root against the commit `base`: every local commit after base, each changed tracked
 * file and each new file that git does not ignore. It works on a copy of the real index in a temp folder
 * (`GIT_INDEX_FILE`), runs `git add -A` and `git diff-index --cached -p --binary --full-index
 * --no-textconv --no-ext-diff <base>`; the real index does not change. The whole build has `ms`.
 * Options: `tmp` (the parent of the temp folder, default os.tmpdir()), `max` (bytes, default PATCH_MAX),
 * `ms` (the time limit, default PATCH_BUILD_MS; a build that fails after its time ran out gives 'slow'),
 * `env` (the caller environment, default process.env; its GIT_* keys are dropped).
 * Gives `{ bytes, sha256 }` (an empty Buffer for no change), `{ error: 'too big' }` (more than max bytes, or
 * new files that git does not ignore of more than max bytes together: checked before `git add` reads them),
 * `{ error: 'slow' }` (the time limit), or `{ error: 'failed' }` (a git error, or a patch with a gitlink: mode 160000, also a removed one).
 */
export async function buildPatch(root, base, { tmp = os.tmpdir(), max = PATCH_MAX, env = process.env, ms = PATCH_BUILD_MS } = {}) {
  const until = Date.now() + ms;
  const left = () => until - Date.now();
  const r = await buildIn(root, base, { tmp, max, env, left });
  return r.error === 'failed' && left() <= 0 ? { error: 'slow' } : r;
}

/** The work of buildPatch(); `left()` gives the ms that are left. */
async function buildIn(root, base, { tmp, max, env, left }) {
  let dir = null;
  try {
    dir = mkdtempSync(path.join(tmp, 'check-slot-patch-'));
    const index = path.join(dir, 'index');
    const plain = gitEnv(env);
    const withIndex = gitEnv(env, { GIT_INDEX_FILE: index });
    const where = await gitBuf(root, ['rev-parse', '--git-path', 'index'], plain, left(), 1024 * 1024);
    if (where.error) return { error: 'failed' };
    const real = path.resolve(root, where.out.toString('utf8').trim());
    if (existsSync(real)) copyFileSync(real, index);
    else if ((await gitBuf(root, ['read-tree', 'HEAD'], withIndex, left(), 1024 * 1024)).error) return { error: 'failed' };
    // new files go into the patch whole: when they are more than max bytes together, stop before git add hashes them
    const news = await gitBuf(root, ['ls-files', '-z', '--others', '--exclude-standard'], plain, left(), 16 * 1024 * 1024);
    if (news.error) return { error: 'failed' };
    let newBytes = 0;
    for (const f of news.out.toString('utf8').split('\0')) {
      if (!f) continue;
      try { newBytes += lstatSync(path.join(root, f)).size; } catch { /* gone since the list: git add skips it too */ }
      if (newBytes > max) return { error: 'too big' };
    }
    if ((await gitBuf(root, ['add', '-A'], withIndex, left(), 4 * 1024 * 1024)).error) return { error: 'failed' };
    const d = await gitBuf(root, ['diff-index', '--cached', '-p', '--binary', '--full-index', '--no-textconv', '--no-ext-diff', base, '--'],
      withIndex, left(), max + 1024 * 1024);
    if (d.error) return { error: d.error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'too big' : 'failed' };
    if (d.out.length > max) return { error: 'too big' };
    // a folder with its own .git becomes a gitlink, which a worker cannot apply
    if (/^((new|deleted) file mode 160000|index [0-9a-f]+\.\.[0-9a-f]+ 160000)$/m.test(d.out.toString('latin1'))) return { error: 'failed' };
    return { bytes: d.out, sha256: createHash('sha256').update(d.out).digest('hex') };
  } catch {
    return { error: 'failed' };
  } finally {
    if (dir) { try { rmSync(dir, { recursive: true, force: true }); } catch { /* a temp folder */ } }
  }
}

/**
 * Sends a patch of a reserved patch offer (POST /api/workers/patch `{ id, sha256, data }`, data in base64)
 * with a limit of `ms` (default PATCH_UPLOAD_MS). Gives 'ok' (200), 'none' (404: no such route, or the id is
 * unknown), 'full' (503), 'gone' (410 or 409), 'big' (413), 'bad' (400), 'slow' (the time limit, also an `ms`
 * of 0 or less: no request), or 'error' (a network error or another status).
 */
export async function uploadPatch(remote, id, patch, ms = PATCH_UPLOAD_MS) {
  if (!(ms > 0)) return 'slow';
  const signal = AbortSignal.timeout(ms);
  let res;
  try {
    res = await fetch(`${remote.url}/api/workers/patch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, sha256: patch.sha256, data: Buffer.from(patch.bytes).toString('base64') }),
      redirect: 'error',
      signal,
    });
    try { await res.arrayBuffer(); } catch { /* the body is not needed */ }
  } catch {
    return signal.aborted ? 'slow' : 'error';
  }
  const kinds = { 200: 'ok', 404: 'none', 503: 'full', 410: 'gone', 409: 'gone', 413: 'big', 400: 'bad' };
  return kinds[res.status] ?? 'error';
}

/**
 * Sends one request to the coordinator. Gives { status, body } (body: the JSON of a 200 answer, else
 * null; also null when the body does not arrive in bodyMs). The headers must arrive in 2 s, else it
 * throws (as on a network error). bodyMs starts when the headers arrived (default 2 s).
 */
async function call(remote, method, route, data, bodyMs = HTTP_TIMEOUT_MS) {
  const ctl = new AbortController();
  let timer = setTimeout(() => ctl.abort(new Error('timeout')), HTTP_TIMEOUT_MS);
  try {
    const res = await fetch(remote.url + route, {
      method,
      headers: data === undefined ? {} : { 'content-type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: 'error',
      signal: ctl.signal,
    });
    clearTimeout(timer);
    timer = setTimeout(() => ctl.abort(new Error('timeout')), bodyMs);
    let body = null;
    if (res.status === 200) {
      try { body = await res.json(); } catch { body = null; }
    } else {
      try { await res.arrayBuffer(); } catch { /* the body is not needed */ }
    }
    return { status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Offers a waiting part to the coordinator (POST /api/workers/offer). Gives `{ kind: 'reserved',
 * worker }` on 200 (with `snapshot: true` when the answer has it: the worker gets the files of the run
 * folder from the coordinator, so the run sends no patch), `{ kind: 'queued' }` on 202 (no worker free now: the part waits in the
 * coordinator's queue; read it with jobState()), `{ kind: 'none' }` on 204, `{ kind: 'expired' }` on
 * 410, `{ kind: 'bad' }` on 400, `{ kind: 'error' }` on a network error or a timeout (2 s), else
 * `{ kind: 'other' }`.
 * A 200 with `state: 'none'` gives `{ kind: 'none', reason }` (`reason` only when it is a string): the
 * dashboard answers so only an offer with `patch: 'snapshot'`.
 * The body has `patch: true` when `body.patch` is true (a run with changes) and `patch: 'snapshot'` when it is
 * 'snapshot' (a run with submodule changes: only a snapshot can carry it; an older dashboard answers 400, so
 * 'bad'); else it has no patch key.
 * Every other key, also `root` (the run folder), goes as it is.
 * `ahead: true` in the body is an offer before the part joins the line, only for the workers above this
 * computer in the owner's order: a new one gives 'reserved' or 'none'. 'queued' comes only from an older
 * dashboard that ignores the key; the wrapper then cancels the entry.
 */
export async function offerPart(remote, body) {
  const { patch, ...rest } = body;
  const sent = patch === true || patch === 'snapshot' ? { ...rest, patch } : rest;
  let r;
  try { r = await call(remote, 'POST', '/api/workers/offer', sent); } catch { return { kind: 'error' }; }
  if (r.status === 200 && r.body?.state === 'reserved' && typeof r.body.worker === 'string') {
    return { kind: 'reserved', worker: r.body.worker, ...(r.body.snapshot === true ? { snapshot: true } : {}) };
  }
  if (r.status === 200 && r.body?.state === 'none') {
    return { kind: 'none', ...(typeof r.body.reason === 'string' ? { reason: r.body.reason } : {}) };
  }
  // call() reads a body only on 200: the status alone says queued
  if (r.status === 202) return { kind: 'queued' };
  if (r.status === 204) return { kind: 'none' };
  if (r.status === 410) return { kind: 'expired' };
  if (r.status === 400) return { kind: 'bad' };
  return { kind: 'other' };
}

/**
 * Confirms a reservation (POST /api/workers/confirm). Gives 'given' or 'waiting' (the job is with
 * the worker or waits for its next poll), 'dropped' (410: the reservation is gone; 409: a patch job
 * with no patch), or null (a network error, a timeout or another answer: try again with the same id).
 */
export async function confirmPart(remote, id) {
  let r;
  try { r = await call(remote, 'POST', '/api/workers/confirm', { id }); } catch { return null; }
  if (r.status === 410 || r.status === 409) return 'dropped';
  if (r.status === 200 && (r.body?.state === 'given' || r.body?.state === 'waiting')) return r.body.state;
  return null;
}

/**
 * Reads a job (GET /api/workers/job?id=). Gives the job answer `{ state, worker, code?, output?,
 * root?, reason?, cut?, snapshot? }` (`snapshot: true` with `reserved`: as in offerPart()), `{ state: 'lost', reason: 'dashboard restarted' }` on 404 (the
 * dashboard has no such job: it restarted), or null on a network error, a timeout or another
 * answer. A lost answer of the dashboard has a reason (no beat, not received, no poll, no reader,
 * cancelled) when the dashboard knows it. The headers get 2 s; the body (up to 4 MB of output in a
 * done answer) gets 20 s after them.
 */
export async function jobState(remote, id) {
  let r;
  try { r = await call(remote, 'GET', `/api/workers/job?id=${encodeURIComponent(id)}`, undefined, JOB_BODY_TIMEOUT_MS); } catch { return null; }
  if (r.status === 404) return { state: 'lost', reason: 'dashboard restarted' };
  if (r.status === 200 && r.body && typeof r.body.state === 'string') return r.body;
  return null;
}

/** Cancels a job (POST /api/workers/cancel). Never throws; the answer is not read. */
export async function cancelJob(remote, id) {
  try { await call(remote, 'POST', '/api/workers/cancel', { id }); } catch (e) {
    if (process.env.CHECK_SLOT_DEBUG === '1') console.error(`[check-slot] cancel ${id}: ${e.message}`);
  }
}

/**
 * Gives the output of a worker job as this computer shows it: every line that doneRe matches
 * (the done line of the worker's own wrapper) is removed, and each workerRoot (the job folder of
 * the worker) becomes root. doneRe is DONE_LINE_RE of check-slot.mjs, passed by its main().
 */
export function remoteOutput(text, workerRoot, root, doneRe) {
  let t = String(text ?? '');
  if (typeof workerRoot === 'string' && workerRoot) t = t.split(workerRoot).join(root);
  const re = new RegExp(doneRe.source, doneRe.flags.replace(/g/g, ''));
  return t.split('\n').filter((l) => !re.test(l.replace(/\r$/, ''))).join('\n');
}
