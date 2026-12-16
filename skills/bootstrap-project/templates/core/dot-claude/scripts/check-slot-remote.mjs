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
import path from 'node:path';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';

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

/** Runs git in root with a 5 s timeout. Gives its stdout, or null on any error. */
const git = (root, args) => new Promise((resolve) => {
  execFile('git', args, { cwd: root, timeout: GIT_TIMEOUT_MS, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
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
 * Finds the files of root that have the Mac-only mark in their first MAC_ONLY_LINES lines, with one
 * `git grep` (tracked files, and untracked files that git does not ignore). Gives a Set of paths
 * relative to root with `/` separators (empty when no file has the mark), or null when git fails.
 */
export function markedFiles(root) {
  return new Promise((resolve) => {
    // grep.column=false: a user setting grep.column=true adds a column field, and the parse below then misses files
    execFile('git', ['-c', 'grep.column=false', 'grep', '-z', '-n', '-I', '--no-color', '--untracked', '-E', MAC_ONLY_GREP],
      { cwd: root, timeout: GIT_TIMEOUT_MS, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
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
 * - A git error → 'darwin'.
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

/**
 * Tells if a run can go to a test worker. Gives `{ sha, origin }`, or null when the git root has
 * changes (`git status --porcelain`), no `origin/*` branch has HEAD, the origin is null after
 * normalizeOrigin(), a git call fails, argsAllowed() refuses the arguments, or an argument that does not start with - is an absolute
 * path or a path outside the root, also with a test selector (`<path>::<name>`, `<path>:<line>`):
 * the worker does not have that file.
 */
export async function spillable(root, suite, args = []) {
  const outside = (a) => {
    const p = a.replace(/::.*$/, '').replace(/:\d+(?::\d+)?$/, '');
    if (path.isAbsolute(p)) return true;
    const rel = path.relative(root, path.resolve(root, p));
    return rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
  };
  if (!argsAllowed(args)) return null;
  if (args.some((a) => typeof a === 'string' && !a.startsWith('-') && outside(a))) return null;
  const status = await git(root, ['--no-optional-locks', 'status', '--porcelain']);
  if (status === null || status.trim()) return null;
  const sha = (await git(root, ['rev-parse', 'HEAD']))?.trim();
  if (!sha || !/^[0-9a-f]{40}$/.test(sha)) return null;
  const branches = await git(root, ['branch', '-r', '--contains', sha, '--list', 'origin/*']);
  if (!branches || !branches.trim()) return null;
  const origin = normalizeOrigin((await git(root, ['remote', 'get-url', 'origin']))?.trim());
  if (!origin) return null;
  return { sha, origin };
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
 * worker }` on 200, `{ kind: 'queued' }` on 202 (no worker free now: the part waits in the
 * coordinator's queue; read it with jobState()), `{ kind: 'none' }` on 204, `{ kind: 'expired' }` on
 * 410, `{ kind: 'bad' }` on 400, `{ kind: 'error' }` on a network error or a timeout (2 s), else
 * `{ kind: 'other' }`.
 */
export async function offerPart(remote, body) {
  let r;
  try { r = await call(remote, 'POST', '/api/workers/offer', body); } catch { return { kind: 'error' }; }
  if (r.status === 200 && r.body?.state === 'reserved' && typeof r.body.worker === 'string') return { kind: 'reserved', worker: r.body.worker };
  // call() reads a body only on 200: the status alone says queued
  if (r.status === 202) return { kind: 'queued' };
  if (r.status === 204) return { kind: 'none' };
  if (r.status === 410) return { kind: 'expired' };
  if (r.status === 400) return { kind: 'bad' };
  return { kind: 'other' };
}

/**
 * Confirms a reservation (POST /api/workers/confirm). Gives 'given' or 'waiting' (the job is with
 * the worker or waits for its next poll), 'dropped' (410: the reservation is gone), or null (a
 * network error, a timeout or another answer: try again with the same id).
 */
export async function confirmPart(remote, id) {
  let r;
  try { r = await call(remote, 'POST', '/api/workers/confirm', { id }); } catch { return null; }
  if (r.status === 410) return 'dropped';
  if (r.status === 200 && (r.body?.state === 'given' || r.body?.state === 'waiting')) return r.body.state;
  return null;
}

/**
 * Reads a job (GET /api/workers/job?id=). Gives the job answer `{ state, worker, code?, output?,
 * root?, reason?, cut? }`, `{ state: 'lost', reason: 'dashboard restarted' }` on 404 (the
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
