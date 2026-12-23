// worker.mjs — a test worker: runs waiting test parts of another computer's test line.
//
// Usage: node apps/test-worker/worker.mjs --url <url> --token-file <file> [--repo <origin> …]
//          [--name <name>] [--home <folder>] [--budget <cores>] [--gh-login] [--bench <on|off>]
//          [--page <on|off>] [--page-bind <address>] [--page-port <n>] [--open <on|off>]
//
// The worker asks the worker port of a dashboard for work (a long poll), fetches the commit of a job
// from origin into a warm clone, checks it out in a warm job folder of the repo (<home>/trees/<repo key>/<n>,
// used again so an install stays), updates the submodules, runs the install step when its key changed,
// runs the part through the check-slot.mjs of that commit (so its own core budget holds), and sends the
// exit code and the output back. With no --repo the worker takes every origin that the dashboard sends (the dashboard
// offers only the parts of its projects with test workers on); each --repo limits it to the origins named. The setup output goes to <home>/logs/<repo key>-<n>-setup.log.
// --gh-login lets every git call of the worker use the gh login for https://github.com (private repos and
// SSH submodule URLs of github.com). A job with os 'darwin' (a part that runs a test with the Mac-only mark)
// is refused on another OS with "needs macos". The poll says `caps=patch,snapshot`: a job of a run with uncommitted
// changes has `patch: { sha256, bytes }`; the worker downloads the patch (`GET /worker/patch`), checks its
// SHA-256 and applies it with `git apply` on the base commit before the checks read the tree (a failure is
// refused with "patch failed"). Such a job can have `snapshot: true` in place of the patch: the worker then gets the
// files of the run from the dashboard and builds a warm snapshot folder (<home>/snaps/<repo key>/<n>) with no clone,
// no fetch and no submodule update (snapshot.mjs). With --bench on (the default) the worker measures its speed score (bench.mjs) before a
// poll when it runs no job and its score in <home>/speed.json is missing or a day old, and sends the score with each
// poll.
// While a job runs, the worker prints a status line every 30 s (phase, time, CPU, memory, processes, test counts, the
// test files that run now, the time since the last output; a warning after 120 s with no output), a step line when a
// setup step ends, and a summary line at the end of the job (job-status.mjs). Every line after the home lock also goes
// to <home>/logs/worker.log (renamed to worker.log.1 at 5 MB). With --page on (the default) the worker serves a
// read-only page of its running jobs and its last 100 lines on http://<--page-bind>:<--page-port>/ (127.0.0.1:4896 by
// default; page.mjs); a port in use prints one "page not started" line and the worker goes on. --open on opens that page
// in the default browser once it serves (start.mjs passes it; the default is off).
// The poll also sends the commit of the worker code (`ver`) and the cap `update`. The answer `{ update: true }` pulls origin/main
// into this checkout, lets the running jobs end and starts the worker again with the new code (update.mjs).
// Guide: docs/plans-dashboard.md, "Test workers".
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import {
  accessSync, appendFileSync, constants as fsConstants, existsSync, fstatSync, linkSync, mkdirSync, openSync, closeSync, readFileSync, readSync,
  readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { pathToFileURL } from 'node:url';
import { installKeyOf, installStep } from '../dashboard/core/install-step.mjs';
import {
  budgetOf, isAlive, poolDirOf, startOf, DONE_LINE_RE,
} from '../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs';
import { argsAllowed, normalizeOrigin } from '../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs';
import {
  countsOf, fileLog, newProgress, outputAt, readAll, readProgress, SILENT_WARN_MS, STATUS_MS, statusOf, statusText, statusTextOf,
  stepText, summaryText, treeOf,
} from './job-status.mjs';
import { makeWorkerBench } from './bench.mjs';
import { workerId } from './worker-id.mjs';
import { PAGE_PORT, pageBindOk, pageLine, pageUrl, startWorkerPage } from './page.mjs';
import { dropSnapFolder, giveBackSnap, runSnapshot, snapFolderOf, snapFolders, snapLogOf, takeSnapFolder } from './snapshot.mjs';
import { pullCode, RESTART_CODE, supervise, SUPERVISED, versionOf } from './update.mjs';

/** The most output bytes that one done sends: the last 4 MB. */
export const OUTPUT_MAX = 4 * 1024 * 1024;
/** The output bytes of the second done after a 413: the last 1 MB. */
export const OUTPUT_SMALL = 1024 * 1024;
/** The refusal texts (fixed, no URL and no git output). */
export const REFUSED = {
  origin: 'origin not allowed', commit: 'commit not on origin', install: 'install failed', submodules: 'submodules failed',
  wrapper: 'old wrapper', setup: 'setup failed', args: 'options not allowed', os: 'needs macos', patch: 'patch failed',
  snapTooBig: 'snapshot too big', snapFailed: 'snapshot failed', snapChanged: 'snapshot changed',
};
/** The request timeout (ms) of the worker's long poll: the worker port's 50 s poll plus 5 s, so a dead poll shows soon. */
export const POLL_TIMEOUT_MS = 55000;
/** The wait (ms) after a failed poll: first 5 s, doubled up to 30 s. */
export const BACKOFF_MS = [5000, 30000];
const NAME_RE = /^[A-Za-z0-9._-]{1,40}$/;
const GIT_TIMEOUT_MS = 10 * 60 * 1000;
/** The time (ms) of one setup step: a submodule command or the install (as SETUP_MS of the branch suite). */
const SETUP_MS = 20 * 60 * 1000;
/** The characters of a gh path that the git credential helper takes with no quoting. */
const GH_PATH_RE = /^[A-Za-z0-9._/+_-]+$/;
const PATCH_APPLY_MS = 60 * 1000;
/** The phases whose output the status tick reads (the setup log or the job output): only they get the no-output warning. */
const OUTPUT_PHASES = new Set(['submodules', 'install', 'test']);
/** The most bytes of an answer that is not 200 to a request with a size limit (the JSON of a 410 or a 404). */
const RAW_OTHER_MAX = 64 * 1024;
/** The count of the last worker lines that the worker page shows. */
const PAGE_LINES = 100;
const two = (n) => String(n).padStart(2, '0');

/** Gives the local time `at` as `YYYY-MM-DD HH:MM:SS` (the stamp of the job lines). */
export function stamp(at = new Date()) {
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}`;
}

/** Gives true for a loopback address or an address of the Tailscale ranges 100.64.0.0/10 and fd7a:115c:a1e0::/48. */
export function allowedAddress(a) {
  const s = String(a || '').toLowerCase();
  if (s === '::1') return true;
  const v4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (v4) {
    const [x, y] = [Number(v4[1]), Number(v4[2])];
    if (!v4.slice(1).every((n) => Number(n) <= 255)) return false;
    return x === 127 || (x === 100 && y >= 64 && y <= 127);
  }
  return s.startsWith('fd7a:115c:a1e0:');
}

/**
 * Gives a `lookup` function for `http.request`: it resolves the host with `resolve` (`dns.lookup` by default; all
 * answers) and fails when one answer is not a loopback or Tailscale address, so a changed DNS answer never gets the
 * token. With `options.all` it gives the list, else the first address and its family.
 */
export function checkedLookup(resolve = dns.lookup) {
  return (host, options, cb) => {
    if (typeof options === 'function') { cb = options; options = {}; }
    resolve(host, { ...(typeof options === 'object' ? options : {}), all: true }, (err, list) => {
      if (err) return cb(err);
      const addrs = Array.isArray(list) ? list : [];
      if (!addrs.length || !addrs.every((x) => allowedAddress(x.address))) {
        const e = new Error('test worker: the coordinator address is not a Tailscale or loopback address');
        e.code = 'EADDRNOTALLOWED';
        return cb(e);
      }
      if (options?.all) return cb(null, addrs);
      return cb(null, addrs[0].address, addrs[0].family);
    });
  };
}

/** Gives true when the URL may get the token: `https:`, or `http:` whose host resolves only to allowed addresses. */
export async function urlOk(raw, resolve = dns.lookup) {
  let u;
  try { u = new URL(raw); } catch { return false; }
  if (u.username || u.password) return false;
  if (u.protocol === 'https:') return true;
  if (u.protocol !== 'http:') return false;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  return new Promise((r) => checkedLookup(resolve)(host, { all: true }, (e) => r(!e)));
}

/** Parses the command line. Gives the options, or `{ error }`. */
export function parseOptions(argv) {
  const o = {
    url: null, tokenFile: null, repos: [], name: os.hostname().split('.')[0], home: path.join(os.homedir(), '.cache', 'claude-test-worker'), budget: null,
    ghLogin: false, bench: 'on', page: 'on', pageBind: '127.0.0.1', pagePort: PAGE_PORT, open: 'off',
  };
  const known = ['--url', '--token-file', '--repo', '--name', '--home', '--budget', '--bench', '--page', '--page-bind', '--page-port', '--open'];
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--gh-login') { o.ghLogin = true; continue; }
    if (!known.includes(k)) return { error: `unknown option ${k}` };
    if (v === undefined) return { error: `${k} needs a value` };
    i++;
    if (k === '--url') o.url = v;
    else if (k === '--token-file') o.tokenFile = v;
    else if (k === '--repo') {
      const n = normalizeOrigin(v);
      if (!n) return { error: '--repo must be an https or file origin with no login' };
      o.repos.push(n);
    } else if (k === '--name') o.name = v;
    else if (k === '--home') o.home = path.resolve(v);
    else if (k === '--budget') {
      if (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 64) return { error: '--budget must be a whole number from 1 to 64' };
      o.budget = Number(v);
    } else if (k === '--bench') {
      if (v !== 'on' && v !== 'off') return { error: '--bench must be on or off' };
      o.bench = v;
    } else if (k === '--page') {
      if (v !== 'on' && v !== 'off') return { error: '--page must be on or off' };
      o.page = v;
    } else if (k === '--open') {
      if (v !== 'on' && v !== 'off') return { error: '--open must be on or off' };
      o.open = v;
    } else if (k === '--page-bind') {
      // checked before the home lock: a bad bind never starts the home cleanup
      if (!pageBindOk(v)) return { error: '--page-bind must be 127.0.0.1, ::1 or a Tailscale address of this computer' };
      o.pageBind = v;
    } else if (k === '--page-port') {
      if (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 65535) return { error: '--page-port must be a whole number from 1 to 65535' };
      o.pagePort = Number(v);
    }
  }
  o.name = String(o.name || 'worker').replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 40);
  if (!o.url || !o.tokenFile) return { error: '--url and --token-file are needed' };
  if (!NAME_RE.test(o.name)) return { error: '--name must match [A-Za-z0-9._-]{1,40}' };
  return o;
}

/** Writes `{"cores": n}` into `<pool>/budget.json` through a temp file and a rename. */
export function writeBudget(pool, n) {
  mkdirSync(pool, { recursive: true });
  const tmp = path.join(pool, `.tmp-${process.pid}-budget`);
  writeFileSync(tmp, JSON.stringify({ cores: n }) + '\n');
  renameSync(tmp, path.join(pool, 'budget.json'));
}

/**
 * Takes the home lock `<home>/worker.lock` (created with `wx`, text `{ pid, start }`). A lock of a pid that is not alive,
 * or of a reused pid, is renamed to `worker.lock.old-<pid>` and the create is tried once more. Gives true when this
 * process holds the lock.
 */
export function takeLock(home, pid = process.pid) {
  mkdirSync(home, { recursive: true });
  const file = path.join(home, 'worker.lock');
  const text = JSON.stringify({ pid, start: startOf(pid) });
  const create = () => {
    try { writeFileSync(file, text, { flag: 'wx' }); return true; } catch (e) { if (e.code === 'EEXIST') return false; throw e; }
  };
  if (create()) return true;
  let info = null;
  try { info = JSON.parse(readFileSync(file, 'utf8')); } catch { /* a half file: treat as stale */ }
  const live = Number.isInteger(info?.pid) && info.pid > 0 && isAlive(info.pid) && (!info.start || startOf(info.pid) === info.start);
  if (live) return false;
  const old = path.join(home, `worker.lock.old-${info?.pid ?? 'bad'}`);
  try { renameSync(file, old); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  // another worker may have made a new lock between the read and the rename: give that lock back
  let moved = null;
  try { moved = JSON.parse(readFileSync(old, 'utf8')); } catch { /* gone or half */ }
  if (moved && info && moved.pid !== info.pid) {
    try { linkSync(old, file); rmSync(old, { force: true }); } catch { /* a new lock exists already */ }
    return false;
  }
  return create();
}

/** Deletes the home lock when it is this process's lock. */
export function dropLock(home, pid = process.pid) {
  const file = path.join(home, 'worker.lock');
  try { if (JSON.parse(readFileSync(file, 'utf8')).pid === pid) rmSync(file, { force: true }); } catch { /* gone */ }
}

/** Keeps the last `max` bytes of a UTF-8 text, cut at a character start. Gives `{ text, cut }` (`cut`: the dropped bytes). */
export function lastBytes(text, max) {
  const buf = Buffer.from(String(text ?? ''), 'utf8');
  if (buf.length <= max) return { text: buf.toString('utf8'), cut: 0 };
  let start = buf.length - max;
  while (start < buf.length && (buf[start] & 0xc0) === 0x80) start++;
  return { text: buf.subarray(start).toString('utf8'), cut: start };
}

/**
 * Reads only the last `max` bytes of a file, so a very big test output does not fill the memory. The text starts at
 * a UTF-8 character start. Gives `{ text, cut }`: `cut` is the count of bytes before the text.
 * Example: a 10 MB file and max 4 MB → the last 4 MB and cut 6 MB.
 */
export function tailOf(file, max) {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const from = Math.max(0, size - max);
    const buf = Buffer.alloc(size - from);
    let got = 0;
    while (got < buf.length) {
      const n = readSync(fd, buf, got, buf.length - got, from + got);
      if (n <= 0) break;
      got += n;
    }
    let start = 0;
    if (from > 0) while (start < got && (buf[start] & 0xc0) === 0x80) start++;
    return { text: buf.subarray(start, got).toString('utf8'), cut: from + start };
  } finally {
    closeSync(fd);
  }
}

/** The most bytes of the error text that a refusal sends to the dashboard: the last 2000. */
const WHY_MAX = 2000;
/** Gives the end of an error text (WHY_MAX). A cut first line goes away: a half secret in it is not found and removed later. */
const whyText = (text, { text: end, cut } = lastBytes(String(text).trim(), WHY_MAX)) => (cut ? end.replace(/^[^\n]*\n/, '') : end);

/**
 * Gives the cause of a failed child from its execFile error `e` and its stderr: `{ code, timedOut, text }`, the
 * `detail` of a refusal. Example: a fetch with no network → `{ code: 128, timedOut: false, text: 'fatal: unable to access …' }`.
 */
const whyOf = (e, err) => ({
  code: Number.isInteger(e.code) ? e.code : null, timedOut: e.killed === true,
  text: whyText(String(err || '').trim() || (typeof e.code === 'string' ? e.code : '')),
});

/** Runs git with async execFile. Gives `{ ok, out, why }` (`why`: whyOf() of a failed call, else null); never throws. */
const git = (cwd, args, env) => new Promise((resolve) => {
  execFile('git', args, { cwd, timeout: GIT_TIMEOUT_MS, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, env: { ...env, GIT_TERMINAL_PROMPT: '0' } },
    (e, out, err) => resolve({ ok: !e, out: String(out || ''), why: e ? whyOf(e, err) : null }));
});

/**
 * Lists all processes with `ps -A -ww -o pid=,ppid=,pcpu=,rss=,args=` (5 s, LC_ALL=C; `-ww`: the full command line).
 * Gives the stdout, or '' on an error (no `ps`, a timeout); never throws.
 */
const psList = () => new Promise((resolve) => {
  execFile('ps', ['-A', '-ww', '-o', 'pid=,ppid=,pcpu=,rss=,args='],
    { timeout: 5000, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C' } },
    (e, out) => resolve(e ? '' : String(out || '')));
});

const nap = (ms) => new Promise((r) => setTimeout(r, ms));

/** Gives the sha1 hex of a text or the bytes of a buffer. */
const sha1 = (data) => createHash('sha1').update(data).digest('hex');

/**
 * Gives the environment of the worker's git calls. With no `ghPath`, gives `env` itself. Else a copy whose
 * `GIT_CONFIG_COUNT` is the old count (0 when missing or not a whole number) + 4, with 4 more keys after the old
 * ones: `credential.https://github.com.helper` = '' (clears the helpers of the other config files for that URL),
 * `credential.https://github.com.helper` = `!<ghPath> auth git-credential` (`ghPath` in single quotes when it has a
 * character outside [A-Za-z0-9._/+_-]), and `url.https://github.com/.insteadOf`
 * = `git@github.com:` and = `ssh://git@github.com/` (an SSH URL of github.com goes through HTTPS). The owner's git
 * config does not change (git 2.31 or newer reads these keys).
 * Example: `gitAuthEnv({ GIT_CONFIG_COUNT: '1', … }, { ghPath: '/opt/homebrew/bin/gh' })` → count '5', keys 1–4 added.
 */
export function gitAuthEnv(env, { ghPath = null } = {}) {
  if (!ghPath) return env;
  const raw = String(env?.GIT_CONFIG_COUNT ?? '');
  const n = /^\d+$/.test(raw) ? Number(raw) : 0;
  // a path with any character outside GH_PATH_RE (a space, $, ;, a quote) goes in single quotes for the helper shell
  const gh = GH_PATH_RE.test(ghPath) ? ghPath : `'${ghPath.replaceAll("'", "'\\''")}'`;
  const pairs = [
    ['credential.https://github.com.helper', ''],
    ['credential.https://github.com.helper', `!${gh} auth git-credential`],
    ['url.https://github.com/.insteadOf', 'git@github.com:'],
    ['url.https://github.com/.insteadOf', 'ssh://git@github.com/'],
  ];
  const out = { ...env, GIT_CONFIG_COUNT: String(n + pairs.length) };
  pairs.forEach(([k, v], i) => { out[`GIT_CONFIG_KEY_${n + i}`] = k; out[`GIT_CONFIG_VALUE_${n + i}`] = v; });
  return out;
}

/**
 * Runs one setup step of the job `j` (a submodule command or the install), as suiteRunner() of the branch suite
 * (features/test-line/branch-suite.mjs) does: `cmd args` in `cwd`, detached in its own process group, with the
 * environment `env` plus GIT_TERMINAL_PROMPT=0, and stdout and stderr appended to `logFile`. It sets `j.child`, so
 * stopJob() stops the group, and sets it back to null when the child ends. On the timeout it sends SIGTERM to the group,
 * after `graceMs` (30 s) SIGKILL to the group (by PID), and SIGKILL to the group at once when a leader ends that timed
 * out, failed (a code that is not 0) or belongs to a stopped job.
 * A job with `j.stopped` starts nothing and gives `{ code: 143, timedOut: false }`. Gives `{ code, timedOut }` (127 when
 * the child cannot start, with one `cannot start <cmd>: <code>` line in `logFile`; 128 + the signal number for a signal); the step passed only with code 0 and no timeout.
 */
export function runStep(j, cmd, args, cwd, env, logFile, timeoutMs, { graceMs = 30000 } = {}) {
  if (j.stopped) return Promise.resolve({ code: 143, timedOut: false });
  return new Promise((resolve) => {
    let done = false, timedOut = false, timer = null, killer = null, child = null;
    const end = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer); clearTimeout(killer);
      if (child && j.child === child) j.child = null;
      resolve({ code, timedOut });
    };
    let fd;
    try { mkdirSync(path.dirname(logFile), { recursive: true }); fd = openSync(logFile, 'a'); } catch { end(127); return; }
    try {
      child = spawn(cmd, args, { cwd, env: { ...env, GIT_TERMINAL_PROMPT: '0' }, detached: true, stdio: ['ignore', fd, fd] });
    } catch { try { closeSync(fd); } catch { /* closed */ } end(127); return; }
    try { closeSync(fd); } catch { /* closed */ }
    child.on('error', (e) => {
      // a missing tool (ENOENT) writes nothing itself: the setup log that the install failed line names says why
      try { appendFileSync(logFile, `test worker: cannot start ${cmd}: ${e?.code || 'error'}\n`); } catch { /* no log */ }
      end(127);
    });
    if (!Number.isInteger(child.pid)) return;
    j.child = child;
    timer = setTimeout(() => {
      timedOut = true;
      try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone */ }
      killer = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }, graceMs);
    }, timeoutMs);
    child.on('close', (code, signal) => {
      const result = Number.isInteger(code) ? code : 128 + (os.constants.signals[signal] || 0);
      // a timed-out, stopped or failed leader that ended can leave children in its group (a package manager, a git
      // clone) that trap SIGTERM: the caller then removes the folder, so they must not write in it any more
      if (timedOut || j.stopped || result !== 0) { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }
      end(result);
    });
  });
}

/** The folder number names of a warm folder list: `<n>`, `<n>.busy`, `<n>.install-key`. */
const FOLDER_RE = /^(\d+)(\.busy|\.install-key)?$/;

/**
 * Makes a worker. Options: `url`, `token`, `repos` (normalized origins; empty: every origin of the dashboard), `name`, `id`
 * (default null; the id of workerId(), sent as `worker=<id>` with each poll: a 409 answer means that another worker uses
 * the name, and `log` gets one line for it until the next 200 or 204), `home`, `env` (the environment of the jobs; also gives the pool folder), `resolve` (the DNS lookup of `checkedLookup`), `log`, `platform` (default
 * process.platform; only the `needs macos` check reads it: a job whose os is not 'any' needs 'darwin'; the poll always
 * sends process.platform as `os`), `ghPath` (default null: the git calls, the submodule update and the install get
 * gitAuthEnv() of this gh path; the test run never gets it), `folders` (the warm folders of warmFolders(), default
 * `{ free: {}, next: {} }`), `snaps` (the snapshot folders of snapFolders(), the same default), `bench` (default false; true: before a poll with no running job, makeWorkerBench() of
 * bench.mjs measures the speed when `<home>/speed.json` is stale, and each poll sends the score), and the test hooks
 * `benchOpts` (passed to makeWorkerBench(): `measure`, `speedFile`, `now`, `dayMs`), `beatMs` (10000), `doneRetryMs` (5000), `doneMaxMs` (120000), `backoffMs` (BACKOFF_MS), `pollTimeoutMs`
 * (POLL_TIMEOUT_MS), `setupMs` (20 min: the time of one setup step), `setupGraceMs` (30000: SIGTERM to SIGKILL),
 * `statusMs` (STATUS_MS: the time between two status lines), `silentWarnMs` (SILENT_WARN_MS: the time with no output
 * before the warning), `sampleMs` (5000: the age of a process sample that the status tick and the page take again)
 * and `ps` (psList(): gives the process list text of `ps`). One process sample (`ps`) runs at a time per job; a new
 * phase gets its own sample at once.
 * `progress` (default: no lines) gets the status lines of a job, with the same prefix as the job lines: `step <name>
 * <s.s> s` when a step ends (fetch, checkout, patch, submodules, install, test), `status <phase> …` every `statusMs`
 * while the job runs (job-status.mjs statusText()), and one `summary <outcome> in <s> s …` line as the last line of
 * the job. `log` keeps only the job lines.
 * A job takes a free warm folder of its repo (`<home>/trees/<repo key>/<n>`; checkout --force and `git clean -ffdq`,
 * which keeps ignored files such as node_modules) or makes a new one (a number that is never used twice), marks it
 * with `<n>.busy`, and gives it back after a done or a refusal before any setup step. A stopped job, a thrown error or a
 * refusal after a setup step started removes the folder. A job with `snapshot: true` takes a snapshot folder
 * (`<home>/snaps/<repo key>/<n>`) by the same rules; its first setup step is the build of the folder (runSnapshot()).
 * Gives `{ loop(), stop(), runJob(job), jobs, request, pageState(name) }`: `loop()` asks for work until `stop()`, then waits until the running
 * jobs cleaned up (so the home lock stays until then); `stop()` stops the job groups and a running measure by PID and
 * sends no done; `pageState(name)` gives the page state `{ name, at, jobs: [{ id, repo, sha, suite, part, parts,
 * startedAt, text, warn }], lines: [] }` (`text`: statusTextOf() of the job status, null before the first status) and
 * starts a process sample of each job when the last one is older than `sampleMs` (it does not wait for it).
 * `version` (default null) is the commit of the worker code: with it the poll adds `ver` and the cap `update`, and the
 * answer `{ update: true }` calls `pull()` (pullCode(): null, or the failed step, which the next polls send as
 * `updateError`). After a good pull the loop asks for no more work, waits for the running jobs and gives `'restart'`.
 * `log` gets one line per job event: `test worker <name>: <stamp> job <id> got job <repo> <sha7> <suite> (<snapshot|patch|git>)`,
 * `done exit <code> in <s> s`, `refused (<reason>)` (both with `; not sent (<status or no answer>)` when the done
 * rule ended with no 200), `lost (the coordinator answered <404|410>)` (once per job), `stopped`, and
 * `again; already running` for a job id that runs already (the worker starts no second run).
 */
export function makeWorker({
  url, token, repos = [], name, id = null, home, env = process.env, resolve = dns.lookup, log = (l) => console.error(l), platform = process.platform,
  ghPath = null, folders = { free: {}, next: {} }, snaps: snapsAtStart = { free: {}, next: {} },
  beatMs = 10000, doneRetryMs = 5000, doneMaxMs = 120000, backoffMs = BACKOFF_MS, pollTimeoutMs = POLL_TIMEOUT_MS,
  setupMs = SETUP_MS, setupGraceMs = 30000, bench = false, benchOpts = {},
  progress = () => {}, statusMs = STATUS_MS, silentWarnMs = SILENT_WARN_MS, ps = psList, sampleMs = 5000,
  version = null, pull = () => pullCode(undefined, { env: gitAuthEnv(env, { ghPath }), log }),
}) {
  const stepTime = { graceMs: setupGraceMs };
  const gitEnv = gitAuthEnv(env, { ghPath });
  /** The idle warm folder numbers per repo key, lowest first. */
  const free = Object.fromEntries(Object.entries(folders?.free || {}).map(([k, v]) => [k, [...v].sort((a, b) => a - b)]));
  /** The next folder number per repo key (the `next` file can hold a larger one). */
  const nextNo = { ...(folders?.next || {}) };
  /** The idle snapshot folder numbers and the next number per repo key (takeSnapFolder() and giveBackSnap() change it). */
  const snaps = { free: { ...(snapsAtStart?.free || {}) }, next: { ...(snapsAtStart?.next || {}) } };
  const base = new URL(url);
  const mod = base.protocol === 'https:' ? https : http;
  const lookup = base.protocol === 'http:' ? checkedLookup(resolve) : undefined;
  const pool = poolDirOf(env);
  const cores = Math.max(1, typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length);
  const jobs = new Map();
  const chains = new Map();
  let stopping = false;
  let pollReq = null;
  // the speed score (bench.mjs): measured before a poll when no job runs; stop() aborts a running measure
  const wb = bench ? makeWorkerBench({ name, speedFile: path.join(home, 'speed.json'), pool, log, ...benchOpts }) : null;
  const benchStop = new AbortController();

  /**
   * Sends one request. Gives `{ status, body }`; throws on a network error, a timeout or a redirect status.
   * With `rawMax` (a number) it gives `{ status, raw }` (the answer bytes) and throws when a 200 answer has more
   * than `rawMax` bytes (another answer, such as the small JSON of a 410, may have up to RAW_OTHER_MAX bytes).
   */
  const request = (method, route, data, timeoutMs = 30000, { rawMax } = {}) => new Promise((resolveReq, reject) => {
    const payload = data === undefined ? null : Buffer.from(JSON.stringify(data));
    const headers = { authorization: 'Bearer ' + token };
    if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = payload.length; }
    const req = mod.request({
      protocol: base.protocol, hostname: base.hostname.replace(/^\[|\]$/g, ''), port: base.port || undefined,
      path: route, method, headers, lookup, agent: false, timeout: timeoutMs,
    }, (res) => {
      const chunks = [];
      let size = 0;
      // the size limit is for the patch bytes; a 410 or 404 answer has a small JSON body, also for a 0-byte patch
      const limit = rawMax === undefined ? undefined : res.statusCode === 200 ? rawMax : Math.max(rawMax, RAW_OTHER_MAX);
      res.on('data', (c) => {
        size += c.length;
        if (limit !== undefined && size > limit) { req.destroy(new Error('too big')); return; }
        chunks.push(c);
      });
      res.on('end', () => {
        if (res.statusCode >= 300 && res.statusCode < 400) return reject(new Error('redirect'));
        if (rawMax !== undefined) return resolveReq({ status: res.statusCode, raw: Buffer.concat(chunks) });
        const text = Buffer.concat(chunks).toString('utf8');
        let body = null;
        try { body = text ? JSON.parse(text) : null; } catch { body = null; }
        resolveReq({ status: res.statusCode, body });
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (method === 'GET' && route.startsWith('/worker/next')) pollReq = req;
    req.end(payload);
  });

  /** Runs `fn` after the earlier git work of the same clone (one promise chain per clone). */
  const serial = (key, fn) => {
    const run = (chains.get(key) || Promise.resolve()).then(fn, fn);
    chains.set(key, run.catch(() => {}));
    return run;
  };

  const q = `name=${encodeURIComponent(name)}`;
  /** The text of one job line: `test worker <name>: <stamp> job <id> <text>`. */
  const jobText = (id, text) => `test worker ${name}: ${stamp()} job ${id} ${text}`;

  /**
   * Stops the job: sets `stopped` and sends SIGTERM to its process group by its PID. When the group leader still runs
   * after `setupGraceMs`, it sends SIGKILL to the group (a step that traps SIGTERM must not hold the job and the home lock).
   */
  const stopJob = (j) => {
    j.stopped = true;
    const child = j.child;
    if (!child?.pid) return;
    try { process.kill(-child.pid, 'SIGTERM'); } catch { return; /* gone */ }
    const killer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }
    }, setupGraceMs);
    killer.unref?.();
    child.once?.('exit', () => clearTimeout(killer));
  };

  /** Sends done by the done rule: again every `doneRetryMs` until 200, 404 or 410, at most `doneMaxMs`; 413 → once more with 1 MB. */
  const sendDone = async (j, body) => {
    const until = Date.now() + doneMaxMs;
    let small = false;
    while (!stopping) {
      let status = 0;
      try { status = (await request('POST', `/worker/done?${q}`, body)).status; } catch { status = 0; }
      if (status === 200 || status === 404 || status === 410) return status;
      if (status === 413 && !small && typeof body.output === 'string') {
        small = true;
        const r = lastBytes(body.output, OUTPUT_SMALL);
        body = { ...body, output: r.text, cut: (body.cut || 0) + r.cut };
        continue;
      }
      if (Date.now() + doneRetryMs > until) return status;
      await nap(doneRetryMs);
    }
    return 0;
  };

  /** Gives the path of warm folder `n` of the repo `key`, and of its setup log. */
  const folderOf = (key, n) => path.join(home, 'trees', key, String(n));
  /** Gives the end of a setup log for the `detail` of a refusal, or '' when it cannot be read. */
  const logEnd = (file) => { try { return whyText(tailOf(file, 2 * WHY_MAX).text); } catch { return ''; } };
  const setupLogOf = (key, n) => path.join(home, 'logs', `${key}-${n}-setup.log`);

  /**
   * Makes a new warm folder of `key` at `sha` (call inside serial(key)): takes the counter (the larger of the kept
   * number and the `next` file), writes `next` + 1 and `<n>.busy`, deletes a left `<n>.install-key`, then runs
   * `git worktree add`. Gives `{ n, ok, why }`; with ok false the busy folder must be dropped.
   */
  const newFolder = async (key, clone, sha) => {
    const dir = path.join(home, 'trees', key);
    mkdirSync(dir, { recursive: true });
    let onDisk = 1;
    try { onDisk = Number(readFileSync(path.join(dir, 'next'), 'utf8').trim()) || 1; } catch { /* no file yet */ }
    const n = Math.max(nextNo[key] || 1, onDisk);
    nextNo[key] = n + 1;
    writeFileSync(path.join(dir, 'next'), `${n + 1}\n`);
    const f = folderOf(key, n);
    writeFileSync(`${f}.busy`, '');
    rmSync(`${f}.install-key`, { force: true });
    const w = await git(clone, ['worktree', 'add', '-q', '--detach', f, sha], gitEnv);
    return { n, ok: w.ok, why: w.why };
  };

  /**
   * Removes warm folder `n` of `key` (call inside serial(key)): `git worktree remove --force`, the folder, then its
   * `.busy` and `.install-key` files; with `keepLog` false also its setup log. A failed folder delete throws, so the busy
   * mark stays and warmFolders() drops the folder at the next start.
   */
  const dropFolder = async (key, clone, n, { keepLog = false } = {}) => {
    const f = folderOf(key, n);
    await git(clone, ['worktree', 'remove', '--force', f], gitEnv);
    rmSync(f, { recursive: true, force: true });
    rmSync(`${f}.busy`, { force: true });
    rmSync(`${f}.install-key`, { force: true });
    if (!keepLog) rmSync(setupLogOf(key, n), { force: true });
  };

  /**
   * Takes a warm folder of `key` at `sha` (call inside serial(key)): the lowest free one (`<n>.busy`, then checkout
   * --force and `git clean -ffdq`; a failed step drops it), else a new one. Gives `{ n, ok }`.
   */
  const takeFolder = async (key, clone, sha) => {
    const list = free[key] || [];
    if (list.length) {
      const n = list.shift();
      const f = folderOf(key, n);
      writeFileSync(`${f}.busy`, '');
      const c = await git(f, ['checkout', '-q', '--detach', '--force', sha], gitEnv);
      const k = c.ok ? await git(f, ['clean', '-ffdq'], gitEnv) : c;
      if (k.ok) return { n, ok: true };
      await dropFolder(key, clone, n);
    }
    return newFolder(key, clone, sha);
  };

  /** Gives warm folder `n` of `key` back to the free list and deletes its busy mark. */
  const giveBack = (key, n) => {
    rmSync(`${folderOf(key, n)}.busy`, { force: true });
    free[key] = [...(free[key] || []), n].sort((a, b) => a - b);
  };

  /**
   * Updates the submodules of `folder` when it has a .gitmodules file: `git submodule sync`, `update --init --force`
   * and a clean of each submodule, in the git chain of the repo (they write the shared config of the warm clone),
   * each through runStep() with the git environment and 20 min. `onWait()` is called before the wait for the git chain,
   * `onStep('submodules')` before a step starts. Gives true when all passed (or there is nothing to do).
   */
  const submodulesIn = (j, key, folder, logFile, onStep, onWait = () => {}) => {
    if (!existsSync(path.join(folder, '.gitmodules'))) return Promise.resolve(true);
    onWait();
    return serial(key, async () => {
      for (const args of [
        ['submodule', 'sync', '-q', '--recursive'],
        ['submodule', 'update', '-q', '--init', '--recursive', '--force'],
        ['submodule', 'foreach', '-q', '--recursive', 'git', 'clean', '-ffdq'],
      ]) {
        if (j.stopped) return false;
        onStep('submodules');
        const r = await runStep(j, 'git', args, folder, gitEnv, logFile, setupMs, stepTime);
        if (r.code !== 0 || r.timedOut) { j.why = { ...r, text: logEnd(logFile) }; return false; }
      }
      return true;
    });
  };

  /**
   * Runs the install step of `answers` in `folder` when its key changed. No install step (installStep() null) or no
   * manifest → deletes `<folder>.install-key` and gives 'ok'. The key is installKeyOf() of the trimmed command line, the
   * sha1 of each key file's bytes (`none:<file>` when missing) and `git submodule status --recursive` (subLines() drops
   * the describe part). The same key as `<folder>.install-key` → 'ok'. Else the install runs one at a time per repo (a stopped job
   * starts none), with HUSKY=0 and the job environment, 20 min; success writes the key file. `onWait()` is called before
   * the wait for the install of another job of the repo, `onStep('install')` before the install starts. `runSubs` (a
   * snapshot folder) is the submodule status text of the run, used in place of the git call. Gives 'ok' on success,
   * 'install' when the install failed or was stopped, and 'submodules' when git cannot read the submodule status: then
   * no install runs, the key file is deleted and `logFile` gets one line. The two are keys of REFUSED.
   */
  const installIn = async (j, key, folder, answers, logFile, onStep, onWait = () => {}, runSubs = null) => {
    const step = installStep(answers);
    const keyFile = `${folder}.install-key`;
    if (!step || !existsSync(path.join(folder, step.manifest))) { rmSync(keyFile, { force: true }); return 'ok'; }
    const entries = [];
    for (const f of step.files) {
      const p = path.join(folder, f);
      let entry = 'none:' + f;
      try { if (statSync(p).isFile()) entry = sha1(readFileSync(p)); } catch { /* missing */ }
      entries.push(entry);
    }
    let subs = runSubs ?? '';
    if (runSubs === null && existsSync(path.join(folder, '.gitmodules'))) {
      // subLines() in installKeyOf() drops the (describe) part: a moved tag does not change the key
      const s = await git(folder, ['submodule', 'status', '--recursive'], gitEnv);
      if (!s.ok) {
        // an empty submodule part would give the same key for other submodule commits, and a later job would skip its install
        rmSync(keyFile, { force: true });
        appendFileSync(logFile, 'git submodule status --recursive failed\n');
        j.why = s.why;
        return 'submodules';
      }
      subs = s.out;
    }
    const k = installKeyOf(step.line, entries, subs);
    let old = null;
    try { old = readFileSync(keyFile, 'utf8').trim(); } catch { /* no install yet */ }
    if (old === k) return 'ok';
    rmSync(keyFile, { force: true });
    const childEnv = { ...gitEnv, HUSKY: '0', CHECK_SLOT_NO_REMOTE: '1' };
    delete childEnv.CHECK_SLOT_HELD;
    delete childEnv.CI;
    onWait();
    return serial('install:' + key, async () => {
      if (j.stopped) return 'install';
      onStep('install');
      const r = await runStep(j, step.cmd, step.args, folder, childEnv, logFile, setupMs, stepTime);
      if (r.code !== 0 || r.timedOut) { j.why = { ...r, text: logEnd(logFile) }; return 'install'; }
      writeFileSync(keyFile, k + '\n');
      return 'ok';
    });
  };

  /** Runs one job: beat, clone or fetch, checks, the warm folder, submodules, install, the run, done, cleanup. */
  const runJob = async (job) => {
    // why: the cause of a failed step ({ code, timedOut, text }), sent with the refusal
    const j = { id: job.id, stopped: false, lost: false, child: null, why: null };
    jobs.set(job.id, j);
    const started = Date.now();
    const say = (text) => log(jobText(job.id, text));
    const origin = normalizeOrigin(job.origin);
    const repo = origin ? path.posix.basename(origin).replace(/\.git$/, '') : 'unknown';
    const part = Number(job.parts) > 1 ? ` part ${job.part}/${job.parts}` : '';
    // how the files of the run get here: a snapshot, a git checkout with a patch, or a git checkout
    const via = job.snapshot === true ? 'snapshot' : job.patch ? 'patch' : 'git';
    say(`got job ${repo} ${String(job.sha || '').slice(0, 7)} ${job.suite}${part} (${via})`);
    // the fixed facts of the job for the worker page (pageState())
    j.info = { repo, sha: String(job.sha || '').slice(0, 7), suite: job.suite, part: job.part, parts: job.parts, startedAt: started };
    /**
     * The status of the job: the phase (`wait` for the git chain of the repo, then fetch, checkout, patch, submodules,
     * install, test, and `done` for the done request) and its start, the ended steps, the peak CPU and memory, the test
     * count parser, the file that gives the output of the phase (`src`) with the bytes read (`size`), the time of the
     * last output, the outcome of the summary line, whether the job ended (no status line after it), the process tree
     * of the last sample of the phase (`tree`), the number of the last status of the beat (`seq`), the time of the last
     * kept process sample (`sampledAt`, 0: none in this phase) and the running sample (`sampling`, with the phase and the
     * child it samples in `samplingFor`).
     */
    const st = {
      phase: 'wait', at: started, steps: [], peak: { cpu: 0, rssKb: 0 }, progress: newProgress(), counts: null,
      src: null, size: 0, lastOut: started, outcome: null, ended: false, ticking: false, tree: null, seq: 0,
      sampledAt: 0, sampling: null, samplingFor: null,
    };
    const report = (text) => progress(jobText(job.id, text));
    /** Ends the current step (a phase that is not wait or done gets a step line) and starts phase `name`. */
    const mark = (name) => {
      const now = Date.now();
      if (st.phase !== 'wait' && st.phase !== 'done') {
        st.steps.push({ name: st.phase, ms: now - st.at });
        report(stepText(st.phase, now - st.at));
      }
      st.phase = name;
      st.at = now;
      st.lastOut = now;
      // a new phase has a new child: the tree of the old phase is not its tree, and it needs its own sample at once
      st.tree = null;
      st.sampledAt = 0;
    };
    /** Sends one beat with the status of the job (status()); a 410 or a 404 marks the job lost and stops it. */
    const beat = async () => {
      if (j.stopped) return;
      let s = null;
      try { s = status(); } catch { /* the beat still goes */ }
      try {
        const r = await request('POST', `/worker/beat?${q}`, { id: job.id, status: s });
        if ((r.status === 410 || r.status === 404) && !j.stopped && !j.lost) {
          j.lost = true;
          st.outcome = 'lost';
          say(`lost (the coordinator answered ${r.status})`);
          stopJob(j);
        }
      } catch { /* a missed beat: the next one tries again */ }
    };
    const key = origin ?createHash('sha256').update(origin).digest('hex').slice(0, 12) : null;
    const clone = key ? path.join(home, 'repos', key) : null;
    /** The warm folder number of this job (null until taken), and whether it must be dropped (a failed add). */
    let slot = null, bad = false;
    let folder = null;
    /**
     * Reads the new output of the phase: in the test phase all new bytes of the output file go into the test count
     * parser; in another phase only the growth of the setup log counts. New bytes set the time of the last output to
     * the change time of the file (outputAt()), not to the time of the tick.
     */
    const drain = () => {
      if (!st.src) return;
      const seen = () => {
        let mtime = null;
        try { mtime = statSync(st.src).mtimeMs; } catch { /* no file */ }
        st.lastOut = outputAt(st.lastOut, mtime, Date.now());
      };
      if (st.phase === 'test') {
        const before = st.size;
        st.size = readAll(st.src, st.size, (bytes) => { readProgress(st.progress, bytes); });
        if (st.size > before) seen();
        st.counts = countsOf(st.progress);
        return;
      }
      try {
        const size = statSync(st.src).size;
        if (size > st.size) { st.size = size; seen(); }
      } catch { /* no file */ }
    };
    /** The child of the last kept process sample (a sample of another child is not used again). */
    let sampledChild = null;
    /**
     * Takes one process sample of the job child (`ps`, then treeOf()) and keeps its tree in `st.tree` and the peak.
     * It gives the running sample when one runs for the current phase and child (a running sample of an older phase or
     * child is waited for, then a new one starts); it gives at once when the kept sample of this phase and child is
     * younger than `maxAgeMs`. A sample that ends after the job end, a phase change or a child change keeps nothing,
     * so the next call samples again. A sample of another child first drops the kept tree, so a failed sample never
     * shows the tree of an earlier child. Never rejects (a failed `ps` keeps nothing).
     */
    const sample = (maxAgeMs) => {
      const child = j.child;
      const phase = st.phase;
      if (st.sampling) {
        const f = st.samplingFor;
        if (f.phase === phase && f.child === child) return st.sampling;
        return st.sampling.then(() => sample(maxAgeMs));
      }
      if (st.ended) return Promise.resolve();
      if (st.sampledAt > 0 && sampledChild === child && Date.now() - st.sampledAt < maxAgeMs) return Promise.resolve();
      // the tree of another child of this phase is not the tree of this child (a failed sample must not show it)
      if (sampledChild !== child) st.tree = null;
      const run = (async () => {
        try {
          // the test runner gives absolute test paths from its cwd, which is the real path (a symlink in the home resolved)
          let base = folder;
          try { if (folder) base = realpathSync(folder); } catch { /* the folder path as it is */ }
          const tree = child?.pid ? treeOf(await ps(), child.pid, base) : null;
          if (st.ended || st.phase !== phase || j.child !== child) return;
          st.tree = tree;
          if (tree) {
            st.peak.cpu = Math.max(st.peak.cpu, tree.cpu);
            st.peak.rssKb = Math.max(st.peak.rssKb, tree.rssKb);
          }
          st.sampledAt = Date.now();
          sampledChild = child;
        } catch { /* a failed sample keeps nothing: the next call tries again */ }
      })();
      st.sampling = run;
      st.samplingFor = { phase, child };
      // cleared after the assignment: a sample with no `ps` call ends in the same turn
      run.then(() => { if (st.sampling === run) { st.sampling = null; st.samplingFor = null; } });
      return run;
    };
    j.sample = sample;
    /**
     * Prints one status line: reads the new output, then takes a process sample (sample(); a sample of this phase and
     * child younger than `sampleMs` is used again). A tick never prints after the end of the job, after a phase change
     * or for another child (the `ps` wait can take up to 5 s).
     */
    const tick = async () => {
      if (st.ticking || j.stopped || st.ended) return;
      st.ticking = true;
      try {
        drain();
        const child = j.child;
        const phase = st.phase;
        await sample(sampleMs);
        if (st.ended || st.phase !== phase || j.child !== child) return;
        const tree = st.tree;
        const now = Date.now();
        // only a phase whose output the worker reads can be silent: wait, fetch, checkout, patch and done never warn
        const warnMs = OUTPUT_PHASES.has(phase) ? silentWarnMs : Infinity;
        report(statusText({
          phase, elapsedMs: now - started, tree, counts: phase === 'test' ? st.counts : null, silentMs: now - st.lastOut, silentWarnMs: warnMs,
        }));
      } catch { /* a failed tick: the next one tries again */ } finally {
        st.ticking = false;
      }
    };
    /**
     * Gives the status of the job for the beat (statusOf()), or null after the end of the job. It reads the new output
     * first, so the counts and the silent time are fresh; the CPU and memory come from the last tick of the phase.
     */
    const status = () => {
      if (st.ended) return null;
      drain();
      st.seq += 1;
      const now = Date.now();
      const warnMs = OUTPUT_PHASES.has(st.phase) ? silentWarnMs : Infinity;
      return statusOf({
        seq: st.seq, phase: st.phase, elapsedMs: now - started, tree: st.tree, counts: st.phase === 'test' ? st.counts : null,
        silentMs: now - st.lastOut, silentWarnMs: warnMs,
      });
    };
    j.status = status;
    // the first beat calls status(), so it starts only after status() exists
    beat();
    const timer = setInterval(beat, beatMs);
    const ticker = setInterval(tick, statusMs);
    /** How the job ended: 'done' or 'refused' (null: stopped or thrown); and whether a setup child step started. */
    let ended = null, stepStarted = false, threw = false;
    const onStep = (name) => {
      stepStarted = true;
      if (st.phase !== name) mark(name);
    };
    // the wait for the git chain (submodules) or for the install of another job of the repo is phase `wait`, not a step
    const onWait = () => { if (st.phase !== 'wait') mark('wait'); };
    // the patch file is outside the warm folder, so the checks and the tests never see it
    const patchFile = path.join(home, 'jobs', `${String(job.id).replace(/[^0-9-]/g, '')}.patch`);
    // a snapshot job: the downloaded files wait here until the build puts them in the folder
    const isSnap = job.snapshot === true;
    const stage = path.join(home, 'jobs', `${String(job.id).replace(/[^0-9-]/g, '')}.snap`);
    /** The submodule status text of the run (a snapshot job); null: ask git. */
    let runSubs = null;
    const finish = async (body) => {
      if (j.stopped) return;
      // the dashboard shows why: the step that ran, and the exit code and error text of its command
      if (typeof body.refused === 'string') body = { ...body, detail: { step: st.phase, ...(j.why || {}) } };
      // the step lines come before the done or refused line
      mark('done');
      ended = typeof body.refused === 'string' ? 'refused' : 'done';
      const status = await sendDone(j, { id: job.id, ...body });
      // a beat logged the lost line already, or stop() ended the job (the finally block logs `stopped`)
      if (j.lost || j.stopped) return;
      // the coordinator lost or cancelled the job: the done did not count
      if (status === 404 || status === 410) { j.lost = true; st.outcome = 'lost'; say(`lost (the coordinator answered ${status})`); return; }
      const what = typeof body.refused === 'string' ? `refused (${body.refused})` : `done exit ${body.code}`;
      const time = typeof body.refused === 'string' ? '' : ` in ${Math.round((Date.now() - started) / 1000)} s`;
      // the done rule ended with no 200: the coordinator never got the result
      const notSent = status === 200 ? '' : `; not sent (${status || 'no answer'})`;
      st.outcome = what + notSent;
      say(what + time + notSent);
    };
    try {
      // no --repo: every origin of the dashboard; else only the origins named
      if (!origin || (repos.length > 0 && !repos.includes(origin))) { await finish({ refused: REFUSED.origin }); return; }
      // the coordinator checks the args too; the worker checks again before it clones or runs anything
      if (!argsAllowed(job.args ?? [])) { await finish({ refused: REFUSED.args }); return; }
      // a job that needs macOS (also a job with no os, from a coordinator of plan 1) runs only on a Mac
      if (job.os !== 'any' && platform !== 'darwin') { await finish({ refused: REFUSED.os }); return; }
      const setup = await serial(key, async () => {
        if (j.stopped) return 'stopped';
        if (isSnap) {
          slot = takeSnapFolder(home, snaps, key);
          folder = snapFolderOf(home, key, slot);
          return 'ok';
        }
        mark('fetch');
        mkdirSync(path.join(home, 'repos'), { recursive: true });
        if (!existsSync(clone)) {
          const c = await git(home, ['clone', '-q', '--no-checkout', origin, clone], gitEnv);
          if (!c.ok) { j.why = c.why; rmSync(clone, { recursive: true, force: true }); return 'setup'; }
        } else {
          const f = await git(clone, ['fetch', '-q', '--prune', 'origin'], gitEnv);
          if (!f.ok) { j.why = f.why; return 'setup'; }
        }
        if (j.stopped) return 'stopped';
        const b = await git(clone, ['branch', '-r', '--contains', job.sha, '--list', 'origin/*'], gitEnv);
        if (!b.ok || !b.out.trim()) { j.why = b.why; return 'commit'; }
        if (j.stopped) return 'stopped';
        // a free folder whose checkout or clean fails is dropped, and one new folder is made in its place
        mark('checkout');
        const t = await takeFolder(key, clone, job.sha);
        slot = t.n;
        folder = folderOf(key, t.n);
        if (!t.ok) { j.why = t.why; bad = true; return 'setup'; }
        return 'ok';
      });
      if (setup === 'stopped' || j.stopped) return;
      if (setup !== 'ok') { await finish({ refused: REFUSED[setup] }); return; }
      if (isSnap) {
        // outside serial(): a long download does not hold the git work of the other jobs of the repo
        mark('fetch');
        const s = await runSnapshot({ request, q, job, folder, stage, env, stopped: () => j.stopped, onBuild: () => onStep('checkout') });
        rmSync(stage, { recursive: true, force: true });
        if (j.stopped) return;
        if (s.result === 'stop') {
          // the job is still live here, so the coordinator answered 404 or 410: the job is gone there
          j.lost = true;
          st.outcome = 'lost';
          say('lost (the coordinator does not hold the job any more)');
          stopJob(j);
          return;
        }
        if (s.result !== 'ok') { j.why = s.why ? { text: whyText(s.why) } : null; await finish({ refused: REFUSED[s.result] }); return; }
        runSubs = s.subs;
      }
      const logFile = isSnap ? snapLogOf(home, key, slot) : setupLogOf(key, slot);
      mkdirSync(path.dirname(logFile), { recursive: true });
      closeSync(openSync(logFile, 'w'));
      st.src = logFile;
      st.size = 0;
      // a run with uncommitted changes: put its patch on the base commit before the checks read the tree;
      // the next job's checkout --force and clean take the patch out of the warm folder again
      if (job.patch && !isSnap) {
        if (j.stopped) return;
        mkdirSync(path.dirname(patchFile), { recursive: true });
        mark('patch');
        const applied = await applyPatch(j, job, folder, patchFile);
        if (applied === 'stop') { stopJob(j); return; }
        if (applied !== 'ok') { await finish({ refused: REFUSED.patch }); return; }
        if (j.stopped) return;
      }
      let answers = {};
      try { answers = JSON.parse(readFileSync(path.join(folder, '.claude', 'bootstrap.json'), 'utf8')); } catch { answers = {}; }
      // the wrapper check reads only the checked-out folder and starts no child step: a refusal keeps the folder
      if (!existsSync(path.join(folder, '.claude', 'scripts', 'check-slot-remote.mjs'))) { await finish({ refused: REFUSED.wrapper }); return; }
      if (j.stopped) return;
      // the files of the submodules are in the snapshot
      if (!isSnap && !(await submodulesIn(j, key, folder, logFile, onStep, onWait))) {
        if (j.stopped) return;
        log(`test worker: submodules failed for a job of ${key}: see ${logFile}`);
        await finish({ refused: REFUSED.submodules });
        return;
      }
      if (j.stopped) return;
      const inst = await installIn(j, key, folder, answers, logFile, onStep, onWait, runSubs);
      if (inst !== 'ok') {
        if (j.stopped) return;
        log(`test worker: ${inst} failed for a job of ${key}: see ${logFile}`);
        await finish({ refused: REFUSED[inst] });
        return;
      }
      if (j.stopped) return;

      const childEnv = { ...env, CHECK_SLOT_NO_REMOTE: '1' };
      delete childEnv.CHECK_SLOT_HELD;
      delete childEnv.CI;
      delete childEnv.CHECK_SLOT_PART;
      if (job.suite !== 'one' && job.parts > 1) childEnv.CHECK_SLOT_PART = `${job.part}/${job.parts}`;
      mkdirSync(path.join(home, 'jobs'), { recursive: true });
      // the output file is named by the job id: the folders `1` of two repos never share it
      const outFile = path.join(home, 'jobs', `${String(job.id).replace(/[^0-9-]/g, '')}.out`);
      const fd = openSync(outFile, 'w');
      mark('test');
      st.src = outFile;
      st.size = 0;
      st.counts = null;
      let code;
      try {
        code = await new Promise((resolveRun) => {
          const child = spawn(process.execPath, ['.claude/scripts/check-slot.mjs', job.suite, ...(job.args || [])],
            { cwd: folder, env: childEnv, stdio: ['ignore', fd, fd], detached: true });
          j.child = child;
          child.on('error', () => resolveRun(1));
          child.on('exit', (c, sig) => resolveRun(c ?? 128 + (os.constants.signals[sig] || 0)));
        });
      } finally {
        closeSync(fd);
        j.child = null;
      }
      // the last output bytes give the final counts, also of a stopped or lost job (its file is removed next)
      drain();
      mark('done');
      if (j.stopped) { rmSync(outFile, { force: true }); return; }
      const raw = tailOf(outFile, OUTPUT_MAX);
      rmSync(outFile, { force: true });
      const clean = raw.text.split('\n').filter((l) => !DONE_LINE_RE.test(l.replace(/\r$/, ''))).join('\n');
      const { text, cut } = lastBytes(clean, OUTPUT_MAX);
      await finish({ code, output: text, root: realpathSync(folder), cut: raw.cut + cut });
    } catch (e) {
      threw = true;
      // for example a full disk (ENOSPC)
      j.why = { text: whyText(e?.message || e) };
      await finish({ refused: REFUSED.setup });
    } finally {
      st.ended = true;
      clearInterval(timer);
      clearInterval(ticker);
      if (j.stopped && !j.lost) say('stopped');
      mark('done');
      report(summaryText({
        outcome: st.outcome ?? (j.lost ? 'lost' : j.stopped ? 'stopped' : 'ended'), elapsedMs: Date.now() - started,
        steps: st.steps, counts: st.counts, peak: st.peak,
      }));
      jobs.delete(job.id);
      rmSync(patchFile, { force: true });
      if (isSnap) rmSync(stage, { recursive: true, force: true });
      if (slot !== null) {
        // a done or a refusal before any setup step keeps the folder; else children of the group can still write in it
        const keep = !bad && !threw && !j.stopped && (ended === 'done' || (ended === 'refused' && !stepStarted));
        if (keep && isSnap) giveBackSnap(home, snaps, key, slot);
        else if (keep) giveBack(key, slot);
        else {
          // a refused setup keeps its log: the install failed line names it
          const keepLog = ended === 'refused' && stepStarted && !j.stopped;
          await serial(key, () => (isSnap ? dropSnapFolder(home, key, slot, { keepLog }) : dropFolder(key, clone, slot, { keepLog })));
        }
      }
    }
  };

  /**
   * Downloads the patch of `job` (`GET /worker/patch`, at most `job.patch.bytes` bytes), checks its SHA-256 and, when it
   * has bytes, writes it to `file` and runs `git apply --binary --whitespace=nowarn` in `folder` (60 s).
   * Gives 'ok', 'stop' (the coordinator answered 410 or 404: the job is gone) or 'failed'.
   */
  const applyPatch = async (j, job, folder, file) => {
    const want = job.patch;
    if (!want || typeof want.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(want.sha256)) return 'failed';
    if (!Number.isInteger(want.bytes) || want.bytes < 0) return 'failed';
    let r;
    try {
      r = await request('GET', `/worker/patch?id=${encodeURIComponent(job.id)}&${q}`, undefined, 30000, { rawMax: want.bytes });
    } catch {
      return 'failed';
    }
    if (r.status === 410 || r.status === 404) return 'stop';
    if (r.status !== 200 || r.raw.length !== want.bytes) return 'failed';
    if (createHash('sha256').update(r.raw).digest('hex') !== want.sha256) return 'failed';
    if (r.raw.length === 0) return 'ok';
    // a write error (a full disk) is a failed patch: the job ends with the refusal, not as a lost job
    try { writeFileSync(file, r.raw); } catch { return 'failed'; }
    const ok = await new Promise((done) => {
      execFile('git', ['apply', '--binary', '--whitespace=nowarn', file],
        { cwd: folder, timeout: PATCH_APPLY_MS, env: { ...env, GIT_TERMINAL_PROMPT: '0' } }, (e, _out, err) => { if (e) j.why = whyOf(e, err); done(!e); });
    });
    return ok ? 'ok' : 'failed';
  };

  /** Asks for work until `stop()` or a good update (it then gives 'restart'), then waits until the running jobs cleaned up. A failed request waits 5 s, then up to 30 s. */
  const loop = async () => {
    const running = new Set();
    try {
      await ask(running);
    } finally {
      await Promise.allSettled(running);
    }
    return updated && !stopping ? 'restart' : undefined;
  };
  let updated = false;
  let updateError = null;
  const ask = async (running) => {
    let wait = backoffMs[0];
    const me = id ? `&worker=${id}` : '';
    // the state can last for hours: one line per row of 409 answers, and only a 200 or a 204 ends the row
    let taken = false;
    while (!stopping) {
      if (wb && wb.due(jobs.size)) {
        await wb.run(benchStop.signal);
        if (stopping) break;
      }
      const budget = budgetOf({}, cores, pool);
      const speed = wb ? wb.query() : '';
      let r;
      try {
        r = await request('GET', `/worker/next?${q}&budget=${budget}&os=${encodeURIComponent(process.platform)}&caps=patch,snapshot${version ? `,update&ver=${version}${updateError ? `&updateError=${updateError}` : ''}` : ''}${speed}${me}`, undefined, pollTimeoutMs);
      } catch {
        r = null;
      }
      if (stopping) break;
      if (r && (r.status === 200 || r.status === 204)) {
        wait = backoffMs[0];
        taken = false;
        if (version && r.status === 200 && r.body?.update === true) {
          log(`test worker ${name}: update asked; it pulls the new code`);
          updateError = await pull();
          if (updateError) continue;
          updated = true;
          log(`test worker ${name}: the new code is here; it starts again after ${running.size} running job(s)`);
          return;
        }
        if (r.status === 200 && r.body && typeof r.body.id === 'string' && jobs.has(r.body.id)) {
          // the coordinator handed the job again (it saw no receipt): the first copy runs already
          log(jobText(r.body.id, 'again; already running'));
        } else if (r.status === 200 && r.body && typeof r.body.id === 'string') {
          // an error of the cleanup must not stop the worker process (an unhandled rejection)
          const p = runJob(r.body).catch(() => log('test worker: a job cleanup failed'));
          running.add(p);
          p.finally(() => running.delete(p));
        }
        continue;
      }
      if (r?.status === 401) log('test worker: the coordinator refused the token');
      if (r?.status === 409 && !taken) {
        taken = true;
        log(`test worker ${name}: another worker uses the name ${name}; stop it, or start this one with another --name`);
      }
      // stop() ends the wait: a refused worker that the owner stops must not hold its home for up to 30 s
      await new Promise((done) => {
        const end = () => { clearTimeout(timer); benchStop.signal.removeEventListener('abort', end); done(); };
        const timer = setTimeout(end, wait);
        benchStop.signal.addEventListener('abort', end);
      });
      wait = Math.min(wait * 2, backoffMs[1]);
    }
  };

  const stop = () => {
    stopping = true;
    benchStop.abort();
    for (const j of jobs.values()) stopJob(j);
    pollReq?.destroy();
  };

  /**
   * Gives the state of the worker page of the worker `pageName`: one item per running job with its fixed facts and its
   * status text. Each read calls status() of the job (it reads the new output and adds 1 to the status number) and
   * starts a process sample when the last one is older than `sampleMs`, with no wait (sample() never rejects).
   */
  const pageState = (pageName) => {
    const list = [];
    for (const j of jobs.values()) {
      if (!j.info) continue;
      let s = null;
      try { s = j.status?.() ?? null; } catch { /* no status: the row shows starting */ }
      list.push({ id: j.id, ...j.info, text: s ? statusTextOf(s) : null, warn: !!s?.warn });
      j.sample?.(sampleMs);
    }
    return { name: pageName, at: Date.now(), jobs: list, lines: [] };
  };

  return { loop, stop, runJob, jobs, request, pageState };
}

/**
 * Removes the work left by a crash: `git worktree prune` in each warm clone, then `<home>/jobs` (the output files).
 * The warm folders (`<home>/trees`) and the setup logs (`<home>/logs`) stay; warmFolders() checks them.
 */
export async function cleanHome(home, env = process.env) {
  const repos = path.join(home, 'repos');
  for (const d of existsSync(repos) ? readdirSync(repos) : []) await git(path.join(repos, d), ['worktree', 'prune'], env);
  rmSync(path.join(home, 'jobs'), { recursive: true, force: true });
}

/**
 * Reads the warm folders of `<home>/trees/<repo key>/<n>` at the start (one worker per home lock). Only folders with a
 * number name count. A folder with a `<n>.busy` mark (a job of a killed worker, or a crash inside `git worktree add`)
 * and a folder that is not a working worktree (`git rev-parse --show-toplevel` fails or names another path) are
 * removed: first the folder, then its `.busy`, `.install-key` and setup log files, then `git worktree prune` in the
 * clone. A `.busy` or `.install-key` file with no folder is deleted. A `<key>-<n>-setup.log` of `<home>/logs` with no
 * good warm folder (the log of a refused job) is deleted. An error with one folder logs one line and skips it. Gives `{ free, next }` for makeWorker(): `free[key]` the good folder numbers, lowest first; `next[key]` the larger
 * of the `next` file and the highest number on disk + 1, so a dropped number is never used again.
 * Example: `trees/3f2a1b9c0d4e/` with `1`, `2`, `2.busy` → `{ free: { '3f2a1b9c0d4e': [1] }, next: { '3f2a1b9c0d4e': 3 } }`.
 */
export async function warmFolders(home, env = process.env, log = (l) => console.error(l)) {
  const free = {}, next = {};
  const trees = path.join(home, 'trees');
  let keys = [];
  try { keys = readdirSync(trees); } catch { /* no warm folders yet */ }
  for (const key of keys) {
    const dir = path.join(trees, key);
    let names;
    try { if (!statSync(dir).isDirectory()) continue; names = readdirSync(dir); } catch { continue; }
    let high = 0;
    for (const nm of names) { const m = FOLDER_RE.exec(nm); if (m) high = Math.max(high, Number(m[1])); }
    let onDisk = 1;
    try { onDisk = Number(readFileSync(path.join(dir, 'next'), 'utf8').trim()) || 1; } catch { /* no file */ }
    next[key] = Math.max(onDisk, high + 1);
    const nums = names.filter((nm) => /^\d+$/.test(nm)).map(Number).sort((a, b) => a - b);
    let dropped = false;
    for (const n of nums) {
      const f = path.join(dir, String(n));
      try {
        if (!statSync(f).isDirectory()) continue;
        let good = !existsSync(`${f}.busy`);
        if (good) {
          const top = await git(f, ['rev-parse', '--show-toplevel'], env);
          good = top.ok && top.out.trim() === realpathSync(f);
        }
        if (good) { (free[key] ||= []).push(n); continue; }
        rmSync(f, { recursive: true, force: true });
        rmSync(`${f}.busy`, { force: true });
        rmSync(`${f}.install-key`, { force: true });
        rmSync(path.join(home, 'logs', `${key}-${n}-setup.log`), { force: true });
        dropped = true;
      } catch {
        log(`test worker: cannot check the warm folder ${key}/${n}; skipped`);
      }
    }
    // a mark with no folder: a crash before `git worktree add`, or a folder that is gone
    for (const nm of names) {
      const m = FOLDER_RE.exec(nm);
      if (!m || !m[2] || existsSync(path.join(dir, m[1]))) continue;
      try { rmSync(path.join(dir, nm), { force: true }); } catch { log(`test worker: cannot delete ${key}/${nm}; skipped`); }
    }
    const clone = path.join(home, 'repos', key);
    if (dropped && existsSync(clone)) await git(clone, ['worktree', 'prune'], env);
  }
  // the setup log of a refused job outlives its folder until this start (the install failed line names it)
  const logs = path.join(home, 'logs');
  let logNames = [];
  try { logNames = readdirSync(logs); } catch { /* no logs yet */ }
  for (const nm of logNames) {
    const m = /^([0-9a-f]+)-(\d+)-setup\.log$/.exec(nm);
    if (!m || free[m[1]]?.includes(Number(m[2]))) continue;
    try { rmSync(path.join(logs, nm), { force: true }); } catch { log(`test worker: cannot delete the setup log ${nm}; skipped`); }
  }
  return { free, next };
}

/** Runs `cmd args` with async execFile, the environment `env` and a 20 s timeout. Gives `{ ok, out }`; never throws. */
const quick = (cmd, args, env) => new Promise((resolve) => {
  execFile(cmd, args, { env, timeout: 20000, encoding: 'utf8' }, (e, out) => resolve({ ok: !e, out: String(out || '') }));
});

/**
 * Checks the start rules of --gh-login: git 2.31 or newer (GIT_CONFIG_COUNT), the first executable `gh` file in the folders of `env.PATH`
 * whose absolute path has only the characters [A-Za-z0-9._/+_-] (the git helper takes it with no quoting), and
 * `gh auth status --hostname github.com` with exit 0. Gives `{ ghPath }` or `{ error }` (the log line).
 */
export async function ghLogin(env) {
  const v = /git version (\d+)\.(\d+)/.exec((await quick('git', ['--version'], env)).out);
  if (!v || Number(v[1]) < 2 || (Number(v[1]) === 2 && Number(v[2]) < 31)) return { error: 'test worker: --gh-login needs git 2.31 or newer' };
  const dirs = String(env.PATH || '').split(path.delimiter).filter(Boolean);
  // the first executable file `gh`, as the shell finds it (a folder or a file with no x bit is skipped)
  const dir = dirs.find((d) => {
    const p = path.join(d, 'gh');
    try { accessSync(p, fsConstants.X_OK); return statSync(p).isFile(); } catch { return false; }
  });
  const noLogin = { error: 'test worker: --gh-login needs gh logged in to github.com' };
  if (!dir) return noLogin;
  const ghPath = path.resolve(dir, 'gh');
  if (!GH_PATH_RE.test(ghPath)) return { error: 'test worker: the gh path has characters that the git helper cannot take' };
  if (!(await quick(ghPath, ['auth', 'status', '--hostname', 'github.com'], env)).ok) return noLogin;
  return { ghPath };
}

/**
 * Gives the paths of the worker home that the page hides (pageLine()): the home as given and, when it differs, its
 * real path (a home behind a symlink). Example: `/var/x` on macOS gives `['/var/x', '/private/var/x']`.
 */
export function pageHomes(home) {
  const homes = [home];
  try { const real = realpathSync(home); if (real !== home) homes.push(real); } catch { /* the home as given */ }
  return homes;
}

/**
 * Gives the program and its arguments that open `url` in the default browser on `platform`, or null when the platform
 * has no known opener. Example: `('http://127.0.0.1:4896/', 'darwin')` → `['open', ['http://127.0.0.1:4896/']]`.
 */
export function openCommand(url, platform = process.platform) {
  if (platform === 'darwin') return ['open', [url]];
  if (platform === 'win32') return ['cmd', ['/c', 'start', '', url]];
  if (platform === 'linux' || platform === 'freebsd' || platform === 'openbsd') return ['xdg-open', [url]];
  return null;
}

/** Opens `url` in the default browser (openCommand()). A missing opener is no error: the worker goes on. */
export function openInBrowser(url, { platform = process.platform, run = spawn } = {}) {
  const c = openCommand(url, platform);
  if (!c) return false;
  try {
    const child = run(c[0], c[1], { stdio: 'ignore', detached: true });
    child.on?.('error', () => {});
    child.unref?.();
    return true;
  } catch { return false; }
}

/** Runs the worker command. Gives the exit code (RESTART_CODE after an update; 2 on a bad option, a bad URL, a failed --gh-login check or a busy home). */
export async function main(argv, fullEnv = process.env, { resolve = dns.lookup, log = (l) => console.error(l), openUrl = openInBrowser } = {}) {
  // the mark is for this process only: a test run of this repo on the worker starts its own workers
  const { [SUPERVISED]: supervised, ...env } = fullEnv;
  const o = parseOptions(argv);
  if (o.error) { log(`test worker: ${o.error}`); return 2; }
  if (!(await urlOk(o.url, resolve))) {
    log('test worker: --url must be https, or http with a Tailscale or loopback address');
    return 2;
  }
  let ghPath = null;
  if (o.ghLogin) {
    const g = await ghLogin(env);
    if (g.error) { log(g.error); return 2; }
    ghPath = g.ghPath;
  }
  if (!takeLock(o.home)) { log(`test worker: another worker uses ${o.home}`); return 2; }
  // after the lock: every line of the worker also goes to its log file (the lines before stay on the terminal only),
  // and the last PAGE_LINES lines stay in memory for the worker page
  const toFile = fileLog(path.join(o.home, 'logs', 'worker.log'), { write: log });
  const ring = [];
  const out = (line) => {
    ring.push(line);
    if (ring.length > PAGE_LINES) ring.shift();
    toFile(line);
  };
  let worker = null;
  let page = null;
  // the first signal stops the jobs and lets a running git call end; a second signal exits now
  // (a clone or a fetch can take up to GIT_TIMEOUT_MS; cleanHome() removes what it leaves)
  let signals = 0;
  const onSignal = (sig) => {
    signals += 1;
    if (signals > 1) { dropLock(o.home); process.exit(sig === 'SIGINT' ? 130 : 143); }
    worker?.stop();
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  try {
    let token;
    try { token = readFileSync(o.tokenFile, 'utf8').trim(); } catch { out('test worker: cannot read the token file'); return 2; }
    if (!token) { out('test worker: the token file is empty'); return 2; }
    if (o.budget !== null) writeBudget(poolDirOf(env), o.budget);
    // read before the start work: a pull by hand while the worker runs does not change the code that runs
    const version = await versionOf(undefined, env);
    await cleanHome(o.home, env);
    const folders = await warmFolders(o.home, env, out);
    const snaps = snapFolders(o.home, out);
    worker = makeWorker({
      url: o.url, token, repos: o.repos, name: o.name, id: workerId(o.home), home: o.home, env, resolve, log: out, progress: out, ghPath, folders, snaps, bench: o.bench === 'on', version,
    });
    // a signal during the start (worker still null) is a stop request too: the loop then asks for no work
    if (signals > 0) { worker.stop(); return 0; }
    if (o.page === 'on') {
      // the page never shows a path of the home: the home as given and its real path become <home>
      const homes = pageHomes(o.home);
      const w = worker;
      page = startWorkerPage({
        bind: o.pageBind, port: o.pagePort,
        state: () => ({ ...w.pageState(o.name), lines: ring.map((l) => pageLine(l, homes)) }),
      });
      try {
        await page.ready;
        const url = pageUrl(o.pageBind, page.port());
        out(`test worker ${o.name}: page on ${url}`);
        // after an update the page is open already
        if (o.open === 'on' && !supervised) openUrl(url);
      } catch (e) {
        out(`test worker ${o.name}: page not started (${e?.code || 'error'})`);
        page = null;
      }
    }
    out(`test worker ${o.name}: asks ${new URL(o.url).host} for work`);
    return (await worker.loop()) === 'restart' ? RESTART_CODE : 0;
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await page?.close().catch(() => {});
    dropLock(o.home);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const code = await main(process.argv.slice(2));
  // the first process stays as the parent of each updated worker; an updated worker only ends, and its parent starts it again
  process.exitCode = code === RESTART_CODE && !process.env[SUPERVISED] ? await supervise(process.argv[1], process.argv.slice(2)) : code;
}
