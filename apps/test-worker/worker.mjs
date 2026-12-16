// worker.mjs — a test worker: runs waiting test parts of another computer's test line.
//
// Usage: node apps/test-worker/worker.mjs --url <url> --token-file <file> --repo <origin> [--repo <origin> …]
//          [--name <name>] [--home <folder>] [--budget <cores>]
//
// The worker asks the worker port of a dashboard for work (a long poll), fetches the commit of a job
// from origin into a warm clone, runs the part through the check-slot.mjs of that commit (so its own
// core budget holds), and sends the exit code and the output back. A job with os 'darwin' (a part that
// runs a test with the Mac-only mark) is refused on another OS with "needs macos". The poll says `caps=patch`:
// a job of a run with uncommitted changes has `patch: { sha256, bytes }`; the worker downloads the patch
// (`GET /worker/patch`), checks its SHA-256 and applies it with `git apply` on the base commit before the
// checks read the tree (a failure is refused with "patch failed"). Guide: docs/plans-dashboard.md, "Test workers".
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import {
  existsSync, fstatSync, linkSync, mkdirSync, openSync, closeSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  budgetOf, isAlive, poolDirOf, startOf, DONE_LINE_RE,
} from '../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs';
import { argsAllowed, normalizeOrigin } from '../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs';

/** The most output bytes that one done sends: the last 4 MB. */
export const OUTPUT_MAX = 4 * 1024 * 1024;
/** The output bytes of the second done after a 413: the last 1 MB. */
export const OUTPUT_SMALL = 1024 * 1024;
/** The refusal texts (fixed, no URL and no git output). */
export const REFUSED = {
  origin: 'origin not allowed', commit: 'commit not on origin', install: 'install command', submodules: 'submodules',
  wrapper: 'old wrapper', setup: 'setup failed', args: 'options not allowed', os: 'needs macos', patch: 'patch failed',
};
/** The request timeout (ms) of the worker's long poll: the worker port's 50 s poll plus 5 s, so a dead poll shows soon. */
export const POLL_TIMEOUT_MS = 55000;
/** The wait (ms) after a failed poll: first 5 s, doubled up to 30 s. */
export const BACKOFF_MS = [5000, 30000];
const NAME_RE = /^[A-Za-z0-9._-]{1,40}$/;
const GIT_TIMEOUT_MS = 10 * 60 * 1000;
const PATCH_APPLY_MS = 60 * 1000;
/** The most bytes of an answer that is not 200 to a request with a size limit (the JSON of a 410 or a 404). */
const RAW_OTHER_MAX = 64 * 1024;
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
  const o = { url: null, tokenFile: null, repos: [], name: os.hostname().split('.')[0], home: path.join(os.homedir(), '.cache', 'claude-test-worker'), budget: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (!['--url', '--token-file', '--repo', '--name', '--home', '--budget'].includes(k)) return { error: `unknown option ${k}` };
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
    }
  }
  o.name = String(o.name || 'worker').replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 40);
  if (!o.url || !o.tokenFile || !o.repos.length) return { error: '--url, --token-file and --repo are needed' };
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

/** Runs git with async execFile. Gives `{ ok, out }`; never throws. */
const git = (cwd, args, env) => new Promise((resolve) => {
  execFile('git', args, { cwd, timeout: GIT_TIMEOUT_MS, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, env: { ...env, GIT_TERMINAL_PROMPT: '0' } },
    (e, out) => resolve({ ok: !e, out: String(out || '') }));
});

const nap = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Makes a worker. Options: `url`, `token`, `repos` (normalized origins), `name`, `home`, `env` (the environment of
 * the jobs; also gives the pool folder), `resolve` (the DNS lookup of `checkedLookup`), `log`, `platform` (default
 * process.platform; only the `needs macos` check reads it: a job whose os is not 'any' needs 'darwin'; the poll always
 * sends process.platform as `os`), and the test hooks
 * `beatMs` (10000), `doneRetryMs` (5000), `doneMaxMs` (120000), `backoffMs` (BACKOFF_MS), `pollTimeoutMs`
 * (POLL_TIMEOUT_MS).
 * Gives `{ loop(), stop(), runJob(job), jobs }`: `loop()` asks for work until `stop()`, then waits until the running
 * jobs cleaned up (so the home lock stays until then); `stop()` stops the job groups by PID and sends no done.
 * `log` gets one line per job event: `test worker <name>: <stamp> job <id> got job <repo> <sha7> <suite>`,
 * `done exit <code> in <s> s`, `refused (<reason>)` (both with `; not sent (<status or no answer>)` when the done
 * rule ended with no 200), `lost (the coordinator answered <404|410>)` (once per job), `stopped`, and
 * `again; already running` for a job id that runs already (the worker starts no second run).
 */
export function makeWorker({
  url, token, repos, name, home, env = process.env, resolve = dns.lookup, log = (l) => console.error(l), platform = process.platform,
  beatMs = 10000, doneRetryMs = 5000, doneMaxMs = 120000, backoffMs = BACKOFF_MS, pollTimeoutMs = POLL_TIMEOUT_MS,
}) {
  const base = new URL(url);
  const mod = base.protocol === 'https:' ? https : http;
  const lookup = base.protocol === 'http:' ? checkedLookup(resolve) : undefined;
  const pool = poolDirOf(env);
  const cores = Math.max(1, typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length);
  const jobs = new Map();
  const chains = new Map();
  let stopping = false;
  let pollReq = null;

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

  /** Stops the job: sets `stopped` and stops its process group by its PID. */
  const stopJob = (j) => {
    j.stopped = true;
    if (j.child?.pid) { try { process.kill(-j.child.pid, 'SIGTERM'); } catch { /* gone */ } }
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

  /** Runs one job: beat, clone or fetch, checks, the run, done, cleanup. */
  const runJob = async (job) => {
    const j = { id: job.id, stopped: false, lost: false, child: null };
    jobs.set(job.id, j);
    const started = Date.now();
    const say = (text) => log(jobText(job.id, text));
    const origin = normalizeOrigin(job.origin);
    const repo = origin ? path.posix.basename(origin).replace(/\.git$/, '') : 'unknown';
    const part = Number(job.parts) > 1 ? ` part ${job.part}/${job.parts}` : '';
    say(`got job ${repo} ${String(job.sha || '').slice(0, 7)} ${job.suite}${part}`);
    const beat = async () => {
      if (j.stopped) return;
      try {
        const r = await request('POST', `/worker/beat?${q}`, { id: job.id });
        if ((r.status === 410 || r.status === 404) && !j.stopped && !j.lost) {
          j.lost = true;
          say(`lost (the coordinator answered ${r.status})`);
          stopJob(j);
        }
      } catch { /* a missed beat: the next one tries again */ }
    };
    beat();
    const timer = setInterval(beat, beatMs);
    const key = origin ? createHash('sha256').update(origin).digest('hex').slice(0, 12) : null;
    const clone = key ? path.join(home, 'repos', key) : null;
    const folder = path.join(home, 'jobs', String(job.id).replace(/[^0-9-]/g, ''));
    const patchFile = `${folder}.patch`;
    let added = false;
    const finish = async (body) => {
      if (j.stopped) return;
      const status = await sendDone(j, { id: job.id, ...body });
      // a beat logged the lost line already, or stop() ended the job (the finally block logs `stopped`)
      if (j.lost || j.stopped) return;
      // the coordinator lost or cancelled the job: the done did not count
      if (status === 404 || status === 410) { j.lost = true; say(`lost (the coordinator answered ${status})`); return; }
      const text = typeof body.refused === 'string' ? `refused (${body.refused})`
        : `done exit ${body.code} in ${Math.round((Date.now() - started) / 1000)} s`;
      // the done rule ended with no 200: the coordinator never got the result
      say(status === 200 ? text : `${text}; not sent (${status || 'no answer'})`);
    };
    try {
      if (!origin || !repos.includes(origin)) { await finish({ refused: REFUSED.origin }); return; }
      // the coordinator checks the args too; the worker checks again before it clones or runs anything
      if (!argsAllowed(job.args ?? [])) { await finish({ refused: REFUSED.args }); return; }
      // a job that needs macOS (also a job with no os, from a coordinator of plan 1) runs only on a Mac
      if (job.os !== 'any' && platform !== 'darwin') { await finish({ refused: REFUSED.os }); return; }
      const setup = await serial(key, async () => {
        if (j.stopped) return 'stopped';
        mkdirSync(path.join(home, 'repos'), { recursive: true });
        if (!existsSync(clone)) {
          const c = await git(home, ['clone', '-q', '--no-checkout', origin, clone], env);
          if (!c.ok) { rmSync(clone, { recursive: true, force: true }); return 'setup'; }
        } else {
          const f = await git(clone, ['fetch', '-q', '--prune', 'origin'], env);
          if (!f.ok) return 'setup';
        }
        if (j.stopped) return 'stopped';
        const b = await git(clone, ['branch', '-r', '--contains', job.sha, '--list', 'origin/*'], env);
        if (!b.ok || !b.out.trim()) return 'commit';
        if (j.stopped) return 'stopped';
        mkdirSync(path.join(home, 'jobs'), { recursive: true });
        const w = await git(clone, ['worktree', 'add', '-q', '--detach', folder, job.sha], env);
        if (!w.ok) return 'setup';
        added = true;
        return 'ok';
      });
      if (setup === 'stopped' || j.stopped) return;
      if (setup !== 'ok') { await finish({ refused: REFUSED[setup] }); return; }
      // a run with uncommitted changes: put its patch on the base commit before the checks read the tree
      if (job.patch) {
        if (j.stopped) return;
        const applied = await applyPatch(job, folder, patchFile);
        if (applied === 'stop') { stopJob(j); return; }
        if (applied !== 'ok') { await finish({ refused: REFUSED.patch }); return; }
        if (j.stopped) return;
      }
      let answers = {};
      try { answers = JSON.parse(readFileSync(path.join(folder, '.claude', 'bootstrap.json'), 'utf8')); } catch { answers = {}; }
      const install = answers?.stack?.installCmd;
      if (typeof install === 'string' && install.trim()) { await finish({ refused: REFUSED.install }); return; }
      if (existsSync(path.join(folder, '.gitmodules'))) { await finish({ refused: REFUSED.submodules }); return; }
      if (!existsSync(path.join(folder, '.claude', 'scripts', 'check-slot-remote.mjs'))) { await finish({ refused: REFUSED.wrapper }); return; }
      if (j.stopped) return;

      const childEnv = { ...env, CHECK_SLOT_NO_REMOTE: '1' };
      delete childEnv.CHECK_SLOT_HELD;
      delete childEnv.CI;
      delete childEnv.CHECK_SLOT_PART;
      if (job.suite !== 'one' && job.parts > 1) childEnv.CHECK_SLOT_PART = `${job.part}/${job.parts}`;
      const outFile = path.join(home, 'jobs', `${path.basename(folder)}.out`);
      const fd = openSync(outFile, 'w');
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
      }
      if (j.stopped) { rmSync(outFile, { force: true }); return; }
      const raw = tailOf(outFile, OUTPUT_MAX);
      rmSync(outFile, { force: true });
      const clean = raw.text.split('\n').filter((l) => !DONE_LINE_RE.test(l.replace(/\r$/, ''))).join('\n');
      const { text, cut } = lastBytes(clean, OUTPUT_MAX);
      await finish({ code, output: text, root: realpathSync(folder), cut: raw.cut + cut });
    } catch {
      await finish({ refused: REFUSED.setup });
    } finally {
      clearInterval(timer);
      if (j.stopped && !j.lost) say('stopped');
      jobs.delete(job.id);
      if (added) await serial(key, () => git(clone, ['worktree', 'remove', '--force', folder], env));
      rmSync(folder, { recursive: true, force: true });
      rmSync(patchFile, { force: true });
    }
  };

  /**
   * Downloads the patch of `job` (`GET /worker/patch`, at most `job.patch.bytes` bytes), checks its SHA-256 and, when it
   * has bytes, writes it to `file` and runs `git apply --binary --whitespace=nowarn` in `folder` (60 s).
   * Gives 'ok', 'stop' (the coordinator answered 410 or 404: the job is gone) or 'failed'.
   */
  const applyPatch = async (job, folder, file) => {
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
        { cwd: folder, timeout: PATCH_APPLY_MS, env: { ...env, GIT_TERMINAL_PROMPT: '0' } }, (e) => done(!e));
    });
    return ok ? 'ok' : 'failed';
  };

  /** Asks for work until `stop()`, then waits until the running jobs cleaned up. A failed request waits 5 s, then up to 30 s. */
  const loop = async () => {
    const running = new Set();
    try {
      await ask(running);
    } finally {
      await Promise.allSettled(running);
    }
  };
  const ask = async (running) => {
    let wait = backoffMs[0];
    while (!stopping) {
      const budget = budgetOf({}, cores, pool);
      let r;
      try {
        r = await request('GET', `/worker/next?${q}&budget=${budget}&os=${encodeURIComponent(process.platform)}&caps=patch`, undefined, pollTimeoutMs);
      } catch {
        r = null;
      }
      if (stopping) break;
      if (r && (r.status === 200 || r.status === 204)) {
        wait = backoffMs[0];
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
      await nap(wait);
      wait = Math.min(wait * 2, backoffMs[1]);
    }
  };

  const stop = () => {
    stopping = true;
    for (const j of jobs.values()) stopJob(j);
    pollReq?.destroy();
  };

  return { loop, stop, runJob, jobs, request };
}

/** Removes the work left by a crash: `git worktree prune` in each warm clone, then every folder of `<home>/jobs`. */
export async function cleanHome(home, env = process.env) {
  const repos = path.join(home, 'repos');
  for (const d of existsSync(repos) ? readdirSync(repos) : []) await git(path.join(repos, d), ['worktree', 'prune'], env);
  rmSync(path.join(home, 'jobs'), { recursive: true, force: true });
}

/** Runs the worker command. Gives the exit code (2 on a bad option, a bad URL or a busy home). */
export async function main(argv, env = process.env, { resolve = dns.lookup, log = (l) => console.error(l) } = {}) {
  const o = parseOptions(argv);
  if (o.error) { log(`test worker: ${o.error}`); return 2; }
  if (!(await urlOk(o.url, resolve))) {
    log('test worker: --url must be https, or http with a Tailscale or loopback address');
    return 2;
  }
  if (!takeLock(o.home)) { log(`test worker: another worker uses ${o.home}`); return 2; }
  let worker = null;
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
    try { token = readFileSync(o.tokenFile, 'utf8').trim(); } catch { log('test worker: cannot read the token file'); return 2; }
    if (!token) { log('test worker: the token file is empty'); return 2; }
    if (o.budget !== null) writeBudget(poolDirOf(env), o.budget);
    await cleanHome(o.home, env);
    worker = makeWorker({ url: o.url, token, repos: o.repos, name: o.name, home: o.home, env, resolve, log });
    // a signal during the start (worker still null) is a stop request too: the loop then asks for no work
    if (signals > 0) { worker.stop(); return 0; }
    log(`test worker ${o.name}: asks ${new URL(o.url).host} for work`);
    await worker.loop();
    return 0;
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    dropLock(o.home);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2));
}
