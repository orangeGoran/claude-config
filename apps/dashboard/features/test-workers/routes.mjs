// The route module of the test workers: the local endpoints for the check-slot wrapper (offer, confirm, job, cancel,
// the worker list) on the main port, and the start of the worker port from ~/.claude/pipeline-dashboard/workers.json.
// Guide: docs/plans-dashboard.md, "Test workers"; the files: skills/bootstrap-project/references/contracts.md, "Test line".
import { chmodSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { Buffer } from 'node:buffer';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lineNow, machineCores, poolDir } from '../../core/test-line.mjs';
import { redact } from '../../core/watch.mjs';
import { isAlive } from '../../../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs';
import { argsAllowed, normalizeOrigin } from '../../../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs';
import { BENCH_V, lineMark } from '../../../test-worker/bench.mjs';
import { ENDED, HERE_NAME, STATUS_PHASES, makeBook } from './book.mjs';
import { contact, makeHealth } from './health.mjs';
import { makeHereSpeed } from './here-speed.mjs';
import { JOBS_DIR, makeJobStore } from './job-store.mjs';
import { makeSnaps } from './snapshot.mjs';
import { NAME_RE, startWorkerPort } from './worker-port.mjs';

/** The keys of the server context (`CTX`) that this module reads. The server does not start when one is missing. */
export const TEST_WORKERS_NEEDS = ['json', 'ENV', 'allProjects', 'gitRaw', 'CENTRAL', 'PORT', 'loadJson', 'writeJsonFile', 'holdsLock', 'notifyMac', 'telegramNow'];

/** The claude-config checkout that runs this dashboard. */
const CHECKOUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
/** The rule of the clone URL in the join answer: the page puts it in a shell command, so only plain URL characters. */
const CLONE_RE = /^https:\/\/[A-Za-z0-9.:-]+\/[A-Za-z0-9._~\/-]+$/;

/**
 * The files that a running worker loads, as git paths: only a change of these makes a worker old. The test
 * "WORKER_CODE holds each file that worker.mjs imports" checks the list.
 */
export const WORKER_CODE = ['apps/test-worker', ':(exclude)apps/test-worker/test', 'apps/dashboard/core/install-step.mjs',
  'skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs',
  'skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs'];
/** The branch that the workers update from (pullCode() of apps/test-worker/update.mjs), as this checkout last saw it. */
const WORKER_REF = 'refs/remotes/origin/main';

/** The default port of the worker port. */
export const WORKER_PORT = 4897;
/** The log line of a bind address that fails the address rule (fixed text, no address). */
export const BAD_BIND = 'test workers: bind must be a Tailscale or loopback address of this computer';
const ORIGIN_KEEP_MS = 5 * 60 * 1000;
/** How long a good result of the root check of an offer is kept (ms). */
const ROOT_KEEP_MS = 5 * 60 * 1000;
/** How long a result that is not good (a failed or late root check, a project with no origin) is kept (ms). */
const ROOT_BAD_KEEP_MS = 30 * 1000;
/**
 * The time (ms) from the start of an offer that the offer waits for its project lookup and its root check together:
 * the wrapper waits 2 s for the answer. The lookup and the check go on after it.
 */
const ROOT_CHECK_MS = 1000;
/** The time (ms) that one root check, or one origin lookup, can take. */
const ROOT_LIMIT_MS = 10 * 1000;
/** The most characters of the `root` of an offer. */
const ROOT_MAX = 4096;
const EXPIRE_MS = 5000;
/** How long the default book keeps the read score of this computer (ms): at most one read of the score file per second. */
export const HERE_KEEP_MS = 1000;
/** The most names that the off list of the worker switch can hold. */
export const OFF_MAX = 64;
/** The file name of the worker switch in `ctx.CENTRAL`: `{"off": ["<name>", …]}`. */
export const OFF_FILE = 'test-workers-off.json';

/** Reads the off names of the switch file; a missing or bad file gives no off name. */
export function readOff(file) {
  const j = readJson(file);
  const list = j && typeof j === 'object' && Array.isArray(j.off) ? j.off : [];
  return [...new Set(list.filter((n) => typeof n === 'string' && NAME_RE.test(n)))].slice(0, OFF_MAX);
}

/** The highest place of the owner's worker order (1 is first). */
export const RANK_TOP = 99;
/** The file name of the owner's worker order in `ctx.CENTRAL`: `{"rank": {"<name>": <place>, …}}`; the name HERE_NAME is this computer. */
export const RANK_FILE = 'test-workers-rank.json';

/** Tells if `n` is a place of the owner's order: a whole number from 1 to RANK_TOP. */
const placeOk = (n) => Number.isInteger(n) && n >= 1 && n <= RANK_TOP;
/** Tells if `n` is a name of the owner's order: a worker name, or HERE_NAME (this computer). */
const rankName = (n) => typeof n === 'string' && (n === HERE_NAME || NAME_RE.test(n));

/**
 * Reads the owner's order of the rank file as a Map of name → place; a missing or bad file gives an empty Map, and a
 * bad name or place is dropped. HERE_NAME is a good name and counts in the at most OFF_MAX names.
 * Example: `{"rank":{"mini":1,"@here":2,"pc":"x"}}` → Map { mini → 1, @here → 2 }.
 */
export function readRank(file) {
  const j = readJson(file);
  const r = j && typeof j === 'object' && j.rank && typeof j.rank === 'object' && !Array.isArray(j.rank) ? j.rank : {};
  return new Map(Object.entries(r).filter(([n, p]) => rankName(n) && placeOk(p)).slice(0, OFF_MAX));
}

/**
 * Gives the checked place `{ name, rank }` of a `POST /api/workers/rank` body, or null. `name` must match the worker
 * name rule or be HERE_NAME (this computer); `rank` is a whole number from 1 to RANK_TOP, or null (the name leaves the
 * owner's order). Example: `{ name: '@here', rank: 2 }` is good; `{ name: '@other', rank: 2 }` → null.
 */
export function rankOf(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  if (!rankName(b.name)) return null;
  if (b.rank !== null && !placeOk(b.rank)) return null;
  return { name: b.name, rank: b.rank };
}

/**
 * Gives the checked switch `{ name, on }` of a `POST /api/workers/switch` body, or null.
 * `name` must match the worker name rule and `on` must be a boolean.
 */
export function switchOf(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  if (typeof b.name !== 'string' || !NAME_RE.test(b.name) || typeof b.on !== 'boolean') return null;
  return { name: b.name, on: b.on };
}

/** Gives true for an address in the Tailscale ranges 100.64.0.0/10 or fd7a:115c:a1e0::/48. */
export function tailscaleAddress(a) {
  const s = String(a || '').toLowerCase();
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (v4) return Number(v4[1]) === 100 && Number(v4[2]) >= 64 && Number(v4[2]) <= 127 && v4.slice(1).every((n) => Number(n) <= 255);
  return s.startsWith('fd7a:115c:a1e0:');
}

/**
 * Gives true when `bind` may carry the worker port: a loopback address (`127.0.0.1`, `::1`), or a Tailscale address
 * that a local network interface has (`nets()` gives the shape of `os.networkInterfaces()`).
 * Example: `0.0.0.0`, `::` and `192.168.1.10` give false.
 */
export function bindOk(bind, nets = os.networkInterfaces) {
  if (bind === '127.0.0.1' || bind === '::1') return true;
  if (!tailscaleAddress(bind)) return false;
  const want = String(bind).toLowerCase();
  return Object.values(nets() || {}).flat().some((n) => String(n?.address || '').toLowerCase() === want);
}

const REASON_RE = /^[a-z ]{1,40}$/;
const two = (n) => String(n).padStart(2, '0');

/**
 * Gives the dashboard log line of one job event of the book (`note` of makeBook()), with the local time `at`:
 * `test workers: <YYYY-MM-DD HH:MM:SS> job <id> <text>`. A reason that does not match `^[a-z ]{1,40}$` (the refusal
 * text comes from the worker) prints as `unknown`. The event `patch` says why a run with changes is no snapshot job:
 * `job <id> stays a patch (<reason>)`. A refusal adds its step and exit code: `refused (setup failed) at fetch, exit 128`.
 * Example: `jobLine('lost', { id: '1-2-1', reason: 'no beat' })` → `test workers: 2026-12-15 14:18:02 job 1-2-1 lost (no beat)`.
 */
export function jobLine(event, fields = {}, at = new Date()) {
  const stamp = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}`;
  const reason = typeof fields.reason === 'string' && REASON_RE.test(fields.reason) ? fields.reason : 'unknown';
  const texts = {
    handed: () => `handed to ${fields.worker} (try ${fields.hands})`,
    received: () => `received by ${fields.worker}`,
    again: () => 'back in the queue (not received)',
    lost: () => `lost (${reason})`,
    done: () => `done exit ${fields.code}`,
    refused: () => `refused (${reason})` + (STATUS_PHASES.includes(fields.step) ? ` at ${fields.step}` : '') + (Number.isInteger(fields.exit) ? `, exit ${fields.exit}` : ''),
    patch: () => `stays a patch (${reason})`,
    cancelled: () => 'cancelled',
    dropped: () => 'dropped',
  };
  const text = texts[event] ? texts[event]() : 'unknown event';
  return `test workers: ${stamp} job ${fields.id} ${text}`;
}

/** Reads a JSON file; gives null for a missing or bad file. */
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };

/** Writes `text` to `file` through a temp file and a rename, so no reader gets a half file. `mode` sets the temp file mode. */
function writeAtomic(file, text, mode) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.tmp-${process.pid}-${path.basename(file)}`);
  let moved = false;
  try {
    writeFileSync(tmp, text, mode === undefined ? undefined : { mode });
    renameSync(tmp, file);
    moved = true;
  } finally {
    if (!moved) rmSync(tmp, { force: true });
  }
}

/** Deletes `remote.json` of the pool when it names this process or a pid that is not alive. */
function dropRemote(file) {
  const j = readJson(file);
  if (j === null) { rmSync(file, { force: true }); return; }
  const pid = j?.pid;
  if (pid === process.pid || !Number.isInteger(pid) || pid <= 0 || !isAlive(pid)) rmSync(file, { force: true });
}

/** Tells if `remote.json` of the pool names another dashboard that is alive (its file must stay as it is). */
function otherLive(file) {
  const pid = readJson(file)?.pid;
  return Number.isInteger(pid) && pid > 0 && pid !== process.pid && isAlive(pid);
}

const ID_RE = /^[0-9]+-[0-9]+-[0-9]+$/;
const SHA_RE = /^[0-9a-f]{40}$/;
const SUITES = new Set(['full', 'e2e', 'one']);
const OSES = new Set(['darwin', 'any']);
const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const SHA256_RE = /^[0-9a-f]{64}$/;
/** The most bytes of one patch after the base64 decode: 8 MB. */
export const PATCH_BYTES_MAX = 8 * 1024 * 1024;
/** The most characters of the base64 text of one patch (4 * ceil(PATCH_BYTES_MAX / 3)). */
export const PATCH_TEXT_MAX = 4 * Math.ceil(PATCH_BYTES_MAX / 3);
/** The HTTP code of each answer of book.patch(). */
const PATCH_CODES = { ok: 200, unknown: 404, gone: 410, conflict: 409, bad: 400, full: 503 };

/**
 * Gives the checked patch upload `{ id, sha256, data }` (`data` a Buffer), or `{ code, error }` for a refusal:
 * 400 (a bad id, sha256 or data, a base64 text that does not decode to itself, or bytes whose SHA-256 is not
 * `sha256`) or 413 (more than PATCH_TEXT_MAX characters or PATCH_BYTES_MAX bytes). `data: ""` is an empty patch.
 */
export function patchOf(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { code: 400, error: 'bad body' };
  const { id, sha256, data } = b;
  if (typeof id !== 'string' || !ID_RE.test(id)) return { code: 400, error: 'bad id' };
  if (typeof sha256 !== 'string' || !SHA256_RE.test(sha256)) return { code: 400, error: 'bad sha256' };
  if (typeof data !== 'string') return { code: 400, error: 'bad data' };
  if (data.length > PATCH_TEXT_MAX) return { code: 413, error: 'too big' };
  const bytes = Buffer.from(data, 'base64');
  if (bytes.toString('base64') !== data) return { code: 400, error: 'bad data' };
  if (bytes.length > PATCH_BYTES_MAX) return { code: 413, error: 'too big' };
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) return { code: 400, error: 'sha256 mismatch' };
  return { id, sha256, data: bytes };
}

/**
 * Gives the checked offer `{ id, origin, sha, suite, part, parts, args, need, os, patch?, snapshotOnly?, ahead?, root? }` with the
 * normalized origin, or null. The args must pass argsAllowed() (only the known test-runner options and relative paths).
 * `os` is 'darwin' (only a Mac worker can take the part) or 'any'; a missing `os` (a wrapper of plan 1, which
 * does not know the Mac-only mark) is 'darwin'; another value gives null.
 * `patch` is missing (a clean tree), `true` (the run sends its changes as a patch) or `'snapshot'` (a run with submodule
 * edits, which a patch cannot hold: it gives `patch: true, snapshotOnly: true`); another value gives null.
 * `ahead` is missing or `true` (the part did not join the local line yet: only a worker above this computer in the
 * owner's order can take it); another value gives null.
 * `root` is the run folder (an absolute path of at most ROOT_MAX characters with no NUL); another value is dropped and
 * the offer stays valid, so a wrapper never stops its offers because of it.
 */
export function offerOf(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  const { id, origin, sha, suite, part, parts, args, need } = b;
  const needOs = b.os === undefined ? 'darwin' : b.os;
  if (!OSES.has(needOs)) return null;
  const only = b.patch === 'snapshot';
  if (b.patch !== undefined && b.patch !== true && !only) return null;
  if (b.ahead !== undefined && b.ahead !== true) return null;
  if (typeof id !== 'string' || !ID_RE.test(id)) return null;
  if (typeof sha !== 'string' || !SHA_RE.test(sha)) return null;
  if (!SUITES.has(suite)) return null;
  if (!whole(part, 1, 16) || !whole(parts, 1, 16) || part > parts) return null;
  if (!whole(need, 1, 64)) return null;
  if (!Array.isArray(args) || args.length > 64 || !args.every((a) => typeof a === 'string' && a.length <= 4096)) return null;
  if (!argsAllowed(args)) return null;
  const o = typeof origin === 'string' ? normalizeOrigin(origin) : null;
  if (!o) return null;
  const rootOk = typeof b.root === 'string' && b.root.length <= ROOT_MAX && path.isAbsolute(b.root) && !b.root.includes('\0');
  return { id, origin: o, sha, suite, part, parts, args, need, os: needOs, ...(b.patch === true || only ? { patch: true } : {}), ...(only ? { snapshotOnly: true } : {}), ...(b.ahead === true ? { ahead: true } : {}), ...(rootOk ? { root: b.root } : {}) };
}

/**
 * Makes the test-workers area of one server from the server context `ctx` (the keys of TEST_WORKERS_NEEDS).
 * At build it deletes a left `<pool>/remote.json` (pid rule), reads `<CENTRAL>/workers.json`, and with a good `bind`
 * adds a missing token (mode 0600), starts the worker port (`start`) and writes `remote.json` after `ready`.
 * Gives `{ routes, book, close, started }` (`started` resolves after the `remote.json` write or the listen error):
 * - `POST /api/workers/offer` → 200 `{ state: 'reserved', worker }` (a worker is free now, or the queued id was
 *   reserved), 202 `{ state: 'queued' }` (no worker free now, but a worker whose OS (and for a patch offer, caps)
 *   fits has a poll now or was seen in the last 60 s, or only a worker slower than this computer is free and the
 *   slow-worker wait of the book is not over; the same id again gives 202 and keeps the entry alive), 204
 *   (no such worker, no project with `testWorkers` has this origin, or the project lookup or the root check of the
 *   offer is not ready yet), 400 (a bad body) or 410 (the id is known and its reservation ended). A known id gets the
 *   answer of the book at once, with no lookup. With `snapshot: true` in `workers.json`, a patch offer with a good
 *   `root` (a work tree of a registered project with this origin and `testWorkers`, with every submodule checked out)
 *   can get `{ state: 'reserved', worker, snapshot: true }`: the worker asks this dashboard for the files (`makeSnaps()`
 *   of snapshot.mjs), and the wrapper uploads no patch. Another root keeps the patch, and the log line
 *   `stays a patch (<reason>)` says why when the job is reserved.
 *   An offer waits at most 1 s for its project lookup and its root check together. Late → 204, and the wrapper offers
 *   again; the check goes on for at most 10 s, shared by all offers of the same root and origin. A good result is kept
 *   5 min, another result 30 s; when the new check after that is late too, the offer goes on as a patch with the old
 *   reason. An ahead offer with a late root check goes on as a patch (`root check not ready`): the wrapper sends it once.
 *   An offer with `patch: 'snapshot'` (a run with submodule edits) is never a patch job, also not as an ahead offer. Where
 *   another offer gets 204 or stays a patch, it gets 200 `{ state: 'none', reason }` and the book stores nothing. The
 *   reasons: `snapshot switch off`, `no test worker project`, `root check not ready` (the lookup or the check is late),
 *   the reasons of the root check (`no run folder`, `other origin`, …), `no snapshot worker` (no known worker with
 *   `snapshot` caps fits) and, for an ahead offer, `no snapshot worker free`.
 *   A new offer with `ahead: true` gives 200 (a worker above this computer in the owner's
 *   order is free now) or 204, never 202; the same id again gives 200 while it holds, else 410, as every offer id.
 * - `POST /api/workers/patch` with `{ id, sha256, data }` (data in base64) → 200 `{ ok: true }`, 400, 404, 409, 410,
 *   413 or 503 (patchOf() and the answer of book.patch(); a queued id gives 410).
 * - `POST /api/workers/confirm` with `{ id }` → 200 `{ state: 'given' | 'waiting' }`, 409 (a patch offer with no
 *   upload yet) or 410 (also for a queued id).
 * - `GET /api/workers/job?id=` → the job answer of the book (`{ state: 'queued' }` for a queued id; the read
 *   keeps it alive), or 404.
 * - `POST /api/workers/cancel` with `{ id }` → 200 `{ ok }`.
 * - `GET /api/workers` → `{ port, workers, problems, jobs, here, hereName, hereRank, benchV }` (`port` is null with no worker port; `workers`
 *   of `book.workers()`, `jobs` of `book.liveJobs()`, each job with the `status` of its last beat and its age `ageMs`,
 *   or null; `here` the `{ speed, measuring }` of this computer, null until the
 *   worker port listens and when another live dashboard measures; `hereName` HERE_NAME, the name of this
 *   computer in the owner's order; `hereRank` its place, or null; `benchV` the workload version BENCH_V).
 *   Each worker also has `behind`: the count of commits on origin/main that change WORKER_CODE and that it does not run
 *   (0: up to date), or null when its commit is unknown here. `problems` has the workers that need the owner
 *   (`problems()` of makeHealth(), health.mjs).
 * - `POST /api/workers/forget` with `{ name }` → 200 `{ ok: true }` (a worker with no contact leaves the list, the order
 *   and the off list, so it gives no alarm), 400 `{ error: 'bad name' }`, 409 (the worker has contact) or 500.
 * - `POST /api/workers/dismiss` with `{ name }` → 200 `{ ok: true }` (the alarm of a refusal goes; a newer refusal gives
 *   a new alarm), 400 `{ error: 'bad name' }` or 409 (the worker has no such alarm).
 * - `POST /api/workers/update` with `{ name }` → 200 `{ ok: true }` (the worker pulls origin/main and starts again after
 *   its running jobs; `updating` of GET /api/workers shows it), 400 `{ error: 'bad name' }` or 409 with the reason (the
 *   worker is not known, or its code is too old to update itself).
 * - `POST /api/workers/switch` with `{ name, on }` → 200 `{ ok: true, off }` (the new off list, saved in
 *   `<CENTRAL>/test-workers-off.json`), 400 `{ error: 'bad switch' }` (a bad body, or more than 64 off names) or
 *   500 `{ error: 'test workers error' }` (the file could not be written; the book and the file stay as they were).
 * - `POST /api/workers/rank` with `{ name, rank }` (a worker name or HERE_NAME; a place 1 to RANK_TOP, or null to leave the order) → 200
 *   `{ ok: true, rank }` (the new order as an object of name → place, saved in `<CENTRAL>/test-workers-rank.json`),
 *   400 `{ error: 'bad rank' }` (a bad body, or more than 64 names) or 500 `{ error: 'test workers error' }` (the
 *   file could not be written; the book and the file stay as they were).
 * At build it reads the off list of `test-workers-off.json` into the book (`book.setOff()`) and the order of
 * `test-workers-rank.json` (`book.setRank()`).
 * `remote.json` holds `ahead: true` while the order has a worker above this computer (the wrapper then sends ahead
 * offers). A saved place writes the file again; when that write fails, the save still counts, one log line says it, and
 * the expire timer and each `GET /api/workers` try again until the file is written or another live dashboard owns it.
 * After `ready` it builds the speed check of this computer (`makeHereSpeed()` of here-speed.mjs, score file
 * `<CENTRAL>/test-speed.json`, quiet while the test line has no ticket and no live old slot) and starts it; the `here`
 * option replaces the built one (tests). A listen error, or a `remote.json` of another live dashboard (which measures
 * this computer itself), builds and starts nothing.
 * The `rootCheckMs` option replaces the 1 s that an offer waits for its lookup and root check, and `rootLimitMs` the
 * 10 s limit of one root check or origin lookup (tests).
 * With a worker port and no other live dashboard in `remote.json`, the book keeps its jobs in `<CENTRAL>/test-worker-jobs/`
 * (`book.setStore()`, job-store.mjs), so a restart loses no running job and no result; one log line gives the count.
 * `close()` stops the worker port, the expire timer and the speed check, and deletes `remote.json` (pid rule). Only tests call it.
 * With no `book` option it makes the book with the stall rule (`stallMs` twice the 5 s expire timer), the placement by
 * speed (`benchV` BENCH_V, `hereSpeed` the score of the speed check, null before it starts, kept HERE_KEEP_MS), writes one
 * `jobLine()` per job event to `log`, and drops the file list of a snapshot job when the job ends (`drop()` of makeSnaps()).
 */
export function testWorkersRoutes(ctx, { book, start = startWorkerPort, nets = os.networkInterfaces, log = console.log, here, rootCheckMs = ROOT_CHECK_MS, rootLimitMs = ROOT_LIMIT_MS } = {}) {
  // the speed check of this computer: built and started only after the worker port listens
  let live = null;
  // the score of the speed check, kept HERE_KEEP_MS: a queued part reads test-speed.json at most once a second
  let hereKept = null;
  const hereSpeed = () => {
    if (!live) return null;
    const t = Date.now();
    if (!hereKept || t - hereKept.at >= HERE_KEEP_MS) hereKept = { speed: live.state()?.speed ?? null, at: t };
    return hereKept.speed;
  };
  const workersFile = path.join(ctx.CENTRAL, 'workers.json');
  const conf = readJson(workersFile);
  // the snapshot switch: null (off) keeps every run with changes on the patch path
  const snaps = conf?.snapshot === true ? makeSnaps({ gitRaw: ctx.gitRaw }) : null;
  book ??= makeBook({
    stallMs: 2 * EXPIRE_MS,
    note: (e, f) => {
      // a worker that hears of the end by its beat asks for no list again: the end itself stops the list build
      if (ENDED.has(e)) snaps?.drop(f.id);
      log(jobLine(e, f));
    },
    benchV: BENCH_V, hereSpeed,
  });
  const remoteFile = path.join(poolDir(ctx.ENV), 'remote.json');
  let port = null;
  // the URL and the token for a new worker; used only while the port is on
  let join = null;
  let wp = null;
  let started = Promise.resolve();
  const startHere = () => {
    live = here ?? makeHereSpeed({
      file: path.join(ctx.CENTRAL, 'test-speed.json'),
      quiet: () => { const l = lineNow(ctx.ENV, machineCores()); return l.tickets.length === 0 && l.oldSlots === 0; },
      mark: () => lineMark(poolDir(ctx.ENV)),
      log,
    });
    live.start();
  };

  // the owner's order: the places of <CENTRAL>/test-workers-rank.json (a bad file gives none)
  const rankFile = path.join(ctx.CENTRAL, RANK_FILE);
  let ranks = readRank(rankFile);
  book.setRank(ranks);

  // true after the worker port listens and this process wrote (or tried to write) remote.json
  let listening = false;
  // true while remote.json does not hold the saved order, because a write failed
  let remoteStale = false;
  // the alarms of the workers (health.mjs): only the dashboard that owns remote.json checks them
  let health = null;
  /** Tells if the order has a worker above this computer: the wrapper then offers a part before it starts here. */
  const aheadNow = () => {
    const mine = ranks.get(HERE_NAME);
    return mine !== undefined && [...ranks].some(([n, p]) => n !== HERE_NAME && p < mine);
  };
  /** Writes remote.json of the pool; an error marks it stale and logs once, until a good write. Never throws. */
  const writeRemote = () => {
    try {
      writeAtomic(remoteFile, JSON.stringify({ url: `http://127.0.0.1:${ctx.PORT}`, pid: process.pid, ...(aheadNow() ? { ahead: true } : {}) }) + '\n');
      remoteStale = false;
    } catch {
      if (!remoteStale) log('test workers: remote.json could not be written');
      remoteStale = true;
    }
  };
  /** Writes a stale remote.json again, unless another live dashboard owns the file now. */
  const retryRemote = () => {
    if (!remoteStale || !listening) return;
    if (otherLive(remoteFile)) { remoteStale = false; return; }
    writeRemote();
  };

  try { dropRemote(remoteFile); } catch { /* a pool that cannot be read: nothing to delete */ }
  const bind = conf && typeof conf === 'object' ? conf.bind : undefined;
  if (bind !== undefined && bind !== null && bind !== '') {
    if (typeof bind !== 'string' || !bindOk(bind, nets)) {
      log(BAD_BIND);
    } else if (conf.port !== undefined && !whole(conf.port, 1024, 65535)) {
      log('test workers: port must be a whole number from 1024 to 65535');
    } else {
      try {
        let token = conf.token;
        if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) {
          token = randomBytes(32).toString('hex');
          writeAtomic(workersFile, JSON.stringify({ ...conf, token }, null, 2) + '\n', 0o600);
        }
        chmodSync(workersFile, 0o600);
        port = conf.port ?? WORKER_PORT;
        // a loopback address is of no use on another computer
        if (bind !== '127.0.0.1' && bind !== '::1') join = { url: `http://${bind.includes(':') ? `[${bind}]` : bind}:${port}`, token };
        // before the port listens, so no worker and no wrapper asks for a job that is not back yet. A second dashboard
        // must not take the jobs of the live one
        if (!otherLive(remoteFile)) {
          const kept = book.setStore(makeJobStore(path.join(ctx.CENTRAL, JOBS_DIR)));
          if (kept) log(`test workers: ${kept} job(s) kept from before the restart`);
        }
        wp = start({ bind, port, token, book, snaps, log });
        started = wp.ready.then(() => {
          // two dashboards that share a pool: the live file of the other one stays
          // and that one measures this computer: two measures at the same time would slow each other down
          if (otherLive(remoteFile)) { log('test workers: remote.json names another live dashboard; not replaced'); return; }
          writeRemote();
          health = makeHealth(ctx, book, { log });
          listening = true;
          startHere();
        }, () => {
          book.setStore(null);
          log('test workers: no worker port; waiting test parts stay in the local line');
          port = null;
        });
      } catch {
        log('test workers: workers.json could not be written');
        port = null;
      }
    }
  }

  // the worker switch: the off names of <CENTRAL>/test-workers-off.json (a bad file gives none)
  const offFile = path.join(ctx.CENTRAL, OFF_FILE);
  let offNames = readOff(offFile);
  book.setOff(offNames);

  const timer = setInterval(() => { book.expire(); retryRemote(); health?.tick(); }, EXPIRE_MS);
  timer.unref?.();

  // origin per project root, kept 5 min (no origin: ROOT_BAD_KEEP_MS): root → { origin, at }
  const origins = new Map();
  // the running lookup per project root: root → promise of the origin
  const originRuns = new Map();
  /**
   * Gives the normalized origin of the project folder `root`, or null. Calls that come together share one git call. A git
   * that does not end in `rootLimitMs`, also when its kill does not work (a dead network folder), counts as no origin.
   */
  const originOf = (root) => {
    const kept = origins.get(root);
    if (kept && Date.now() - kept.at < (kept.origin === null ? ROOT_BAD_KEEP_MS : ORIGIN_KEEP_MS)) return Promise.resolve(kept.origin);
    const running = originRuns.get(root);
    if (running) return running;
    const run = (async () => {
      // the entry is in the map before the git call starts, so the finally never comes first
      await null;
      let timer = null;
      const limit = new Promise((r) => { timer = setTimeout(() => r(null), rootLimitMs); });
      timer.unref?.();
      try {
        const r = await Promise.race([ctx.gitRaw(root, ['remote', 'get-url', 'origin'], rootLimitMs), limit]);
        const origin = r?.ok ? normalizeOrigin(String(r.out || '').trim()) : null;
        origins.set(root, { origin, at: Date.now() });
        return origin;
      } finally { clearTimeout(timer); originRuns.delete(root); }
    })();
    originRuns.set(root, run);
    return run;
  };
  /**
   * Gives the registry name of the first project with `testWorkers` whose origin is `origin`, or null. A project whose
   * last lookup gave no origin holds the offer that began at `start` for at most half of `rootCheckMs`, then counts as no
   * origin again; its new lookup goes on. So projects whose git hangs cannot hide a good project after them for ever.
   */
  const projectOf = async (origin, start) => {
    for (const p of ctx.allProjects()) {
      if (p?.testWorkers !== true || !p.root) continue;
      const failed = origins.get(p.root)?.origin === null;
      const run = originOf(p.root);
      if (await (failed ? inTime(run, start + rootCheckMs / 2, null) : run) === origin) return typeof p.name === 'string' ? p.name : '';
    }
    return null;
  };
  /**
   * Gives `{ found, late }`: `found` has the `{ name, root }` of each project with `testWorkers` whose origin is `origin`
   * (two clones give two entries). Starts no more lookups when `left()` (ms) is 0 or less: the list is then not complete.
   * A project whose last lookup gave no origin holds the root check for at most half of `rootLimitMs`, as in
   * projectOf(); when its new lookup still runs then, it is in `late` as `{ name, root, run }` (`run` gives its origin).
   */
  const projectEntriesOf = async (origin, left) => {
    const found = [];
    const late = [];
    for (const p of ctx.allProjects()) {
      if (left() <= 0) break;
      if (p?.testWorkers !== true || !p.root) continue;
      const failed = origins.get(p.root)?.origin === null;
      const run = originOf(p.root);
      const got = await (failed ? inTime(run, Date.now() + left() - rootLimitMs / 2, undefined) : run);
      if (got === origin) found.push({ name: p.name, root: p.root });
      else if (got === undefined) late.push({ name: p.name, root: p.root, run });
    }
    return { found, late };
  };
  /**
   * Waits for the promise `run` at most until the time `until` (ms), then gives `late`; `run` goes on. The timer is not
   * unref()ed: an offer waits for it.
   */
  const inTime = async (run, until, late) => {
    let timer = null;
    const end = new Promise((r) => { timer = setTimeout(() => r(late), Math.max(0, until - Date.now())); });
    try { return await Promise.race([run, end]); } finally { clearTimeout(timer); }
  };
  const ROOT_TIMEOUT = 'root check timeout';
  // the ended root check per root and origin: key → { why, at } (`why` '' for a good root, else the reason)
  const roots = new Map();
  // the running root check per root and origin: key → promise of `why`
  const rootRuns = new Map();
  /**
   * Checks the run folder `root` (a real path) of an offer with git: a work tree of a project of projectEntriesOf(origin) (its own top
   * folder, the same common git folder, all paths real), with every submodule checked out. `left()` is the time (ms)
   * that the check still has. Gives '' for a good root, else a fixed reason text for the log line (REASON_RE).
   */
  const checkRoot = async (root, origin, left) => {
    const git = async (dir, args) => {
      if (left() <= 0) return null;
      const r = await ctx.gitRaw(dir, args, Math.max(1, left()));
      return left() <= 0 ? null : r?.ok ? String(r.out || '') : '';
    };
    /** The real top folder and common git folder of the work tree `dir`; null when the time ended, [] on an error. */
    const treeOf = async (dir) => {
      const out = await git(dir, ['rev-parse', '--show-toplevel', '--git-common-dir']);
      if (out === null) return null;
      const [top, common] = out.split('\n');
      try { return top && common ? [realpathSync(top), realpathSync(path.resolve(dir, common))] : []; } catch { return []; }
    };
    const tree = await treeOf(root);
    if (tree === null) return ROOT_TIMEOUT;
    if (tree[0] !== root) return 'not a work tree';
    let own = false;
    const { found, late } = await projectEntriesOf(origin, left);
    // the late lookups come last: a project that hangs cannot hide a good clone, and a late clone is not `other origin`
    for (const p of [...found, ...late]) {
      if (p.run && await p.run !== origin) continue;
      const t = await treeOf(p.root);
      if (t === null) return ROOT_TIMEOUT;
      if (t[1] === tree[1]) { own = true; break; }
    }
    if (left() <= 0) return ROOT_TIMEOUT;
    if (!own) return 'other origin';
    // not git() of above: here an error and an empty text (no submodule) are different answers
    const subs = await ctx.gitRaw(root, ['submodule', 'status', '--recursive'], Math.max(1, left()));
    if (left() <= 0) return ROOT_TIMEOUT;
    if (!subs?.ok) return 'git error';
    return /^-/m.test(String(subs.out || '')) ? 'submodule not checked out' : '';
  };
  /**
   * Gives the running root check of `key`, or starts one: checkRoot() with its own limit `rootLimitMs`, also when the
   * offer that started it is answered already. Its end keeps the result in `roots`. Never rejects.
   */
  const rootRun = (key, root, origin) => {
    const running = rootRuns.get(key);
    if (running) return running;
    const end = Date.now() + rootLimitMs;
    let timer = null;
    const limit = new Promise((r) => { timer = setTimeout(() => r(ROOT_TIMEOUT), rootLimitMs); });
    // no offer waits for this timer, so it does not keep the process alive
    timer.unref?.();
    const run = Promise.race([checkRoot(root, origin, () => end - Date.now()).catch(() => 'git error'), limit]).then((why) => {
      clearTimeout(timer);
      roots.set(key, { why, at: Date.now() });
      rootRuns.delete(key);
      return why;
    });
    rootRuns.set(key, run);
    return run;
  };
  /**
   * Tells if an offer can be a snapshot: `{ root, why }` with the real path of the run folder and `why` '' for a good
   * root, else `root` null and `why` the reason, or null while the check still runs at `start` + `rootCheckMs`. A late
   * new check after a result that was not good gives the old reason, so a git that hangs holds no run back for ever.
   * The job reads its files from the real path, so a symlink that gets another target after the check changes nothing.
   */
  const rootOf = async (given, origin, start) => {
    let root;
    try { root = realpathSync(given); } catch { return { root: null, why: 'no run folder' }; }
    const key = `${origin}\0${root}`;
    const t = Date.now();
    for (const [k, r] of roots) if (t - r.at >= ROOT_KEEP_MS) roots.delete(k);
    const kept = roots.get(key);
    const why = kept && (kept.why === '' || t - kept.at <= ROOT_BAD_KEEP_MS)
      ? kept.why
      : await inTime(rootRun(key, root, origin), start + rootCheckMs, kept?.why ?? null);
    return { root: why === '' ? root : null, why };
  };
  /**
   * Saves the switch with no await from the read of the off list to the end: the file first (temp file and
   * rename), then the book. Gives the new off list, or throws with the book and the file unchanged.
   */
  const saveSwitch = ({ name, on }) => {
    const next = on ? offNames.filter((n) => n !== name) : (offNames.includes(name) ? offNames : [...offNames, name]);
    if (next.length > OFF_MAX) return null;
    writeAtomic(offFile, JSON.stringify({ off: next }) + '\n');
    offNames = next;
    book.setOff(next);
    return next;
  };
  /**
   * Saves one place with no await from the read of the order to the end: the file first (temp file and rename), then
   * the book, then `remote.json` when it names this process (an error there does not fail the save, see
   * writeRemote()). Gives the new order, null when it would hold more than OFF_MAX names, or throws with both unchanged.
   */
  const saveRank = ({ name, rank }) => {
    const next = new Map(ranks);
    if (rank === null) next.delete(name); else next.set(name, rank);
    if (next.size > OFF_MAX) return null;
    writeAtomic(rankFile, JSON.stringify({ rank: Object.fromEntries(next) }) + '\n');
    ranks = next;
    book.setRank(next);
    if (listening && readJson(remoteFile)?.pid === process.pid) writeRemote();
    return next;
  };
  // the count per worker commit and origin/main commit; the answer of a pair never changes
  const behinds = new Map();
  /** Gives how many commits of origin/main that change WORKER_CODE the commit `version` does not have, or null (unknown). */
  const behindOf = async (version, tip) => {
    if (!version || !tip) return null;
    const key = `${version} ${tip}`;
    if (behinds.has(key)) return behinds.get(key);
    const r = await ctx.gitRaw(CHECKOUT, ['rev-list', '--count', `${version}..${tip}`, '--', ...WORKER_CODE], ROOT_LIMIT_MS);
    const n = r?.ok && /^\d+$/.test(String(r.out).trim()) ? Number(r.out) : null;
    if (behinds.size >= 200) behinds.clear();
    // a commit that is not here yet can come with the next fetch
    if (n !== null) behinds.set(key, n);
    return n;
  };
  /** Gives the workers of the book, each with `behind`. */
  const workersNow = async () => {
    const list = book.workers();
    // a lost worker stays in the list until the owner removes it
    for (const name of health?.missing(list) ?? []) {
      list.push({ name, os: null, budget: null, held: 0, polling: false, seenAt: null, off: false, jobs: [], speed: null, rank: null, refused: null,
        version: null, canUpdate: false, updating: false, updateError: null });
    }
    if (!list.some((w) => w.version)) return list.map((w) => ({ ...w, behind: null }));
    const r = await ctx.gitRaw(CHECKOUT, ['rev-parse', '--verify', '-q', WORKER_REF], ROOT_LIMIT_MS);
    const tip = r?.ok && SHA_RE.test(String(r.out).trim()) ? String(r.out).trim() : null;
    return Promise.all(list.map(async (w) => ({ ...w, behind: await behindOf(w.version, tip) })));
  };
  const idOf = (b) => (b && typeof b === 'object' && typeof b.id === 'string' && ID_RE.test(b.id) ? b.id : null);

  const routes = [
    { method: 'POST', path: '/api/workers/offer', handler: async ({ res, b }) => {
      const begin = Date.now();
      const spec = offerOf(b);
      if (!spec) return ctx.json(res, 400, { error: 'bad offer' });
      const answer = (r) => {
        if (!r) return ctx.json(res, 204, {});
        if (r.state === 'expired') return ctx.json(res, 410, { state: 'expired' });
        if (r.state === 'queued') return ctx.json(res, 202, { state: 'queued' });
        return ctx.json(res, 200, r);
      };
      const only = spec.snapshotOnly === true;
      /** No worker takes the offer: 204, and for a snapshot-only offer the reason, or the job that the id got meanwhile. */
      const none = (reason) => {
        if (!only) return ctx.json(res, 204, {});
        return book.job(spec.id) === null ? ctx.json(res, 200, { state: 'none', reason }) : answer(book.offer(spec));
      };
      // the book knows the id: its answer needs no lookup, and a late lookup must not hide a reservation
      if (book.job(spec.id) !== null) return answer(book.offer(spec));
      if (only && !snaps) return none('snapshot switch off');
      // undefined: the lookup is late; it goes on, so a later offer finds its result
      const project = await inTime(projectOf(spec.origin, begin), begin + rootCheckMs, undefined);
      if (project === undefined) return none('root check not ready');
      if (project === null) return none('no test worker project');
      if (only && !spec.root) return none('no run folder');
      if (snaps && spec.patch === true && spec.root) {
        const { root, why } = await rootOf(spec.root, spec.origin, begin);
        if (why === '') Object.assign(spec, { root, snapshot: true });
        // a patch cannot hold the submodule edits: no `stay`, also not for an ahead offer
        else if (only) return none(why ?? 'root check not ready');
        else if (why !== null) spec.stay = why;
        // the wrapper sends an ahead offer only once
        else if (spec.ahead === true) spec.stay = 'root check not ready';
        // no await from here to book.offer(): the same id that came again meanwhile keeps its one job
        else if (book.job(spec.id) === null) return ctx.json(res, 204, {});
      }
      const r = book.offer({ ...spec, project: project || null });
      return r ? answer(r) : none(spec.ahead === true ? 'no snapshot worker free' : 'no snapshot worker');
    } },
    { method: 'POST', path: '/api/workers/confirm', handler: async ({ res, b }) => {
      const id = idOf(b);
      if (!id) return ctx.json(res, 400, { error: 'bad id' });
      const r = book.confirm(id);
      if (r === 'conflict') return ctx.json(res, 409, { state: 'conflict' });
      return r ? ctx.json(res, 200, { state: r }) : ctx.json(res, 410, { state: 'dropped' });
    } },
    { method: 'POST', path: '/api/workers/patch', handler: async ({ res, b }) => {
      const p = patchOf(b);
      if (p.code) return ctx.json(res, p.code, { error: p.error });
      const r = book.patch(p.id, { sha256: p.sha256, data: p.data });
      const code = PATCH_CODES[r] ?? 400;
      return code === 200 ? ctx.json(res, 200, { ok: true }) : ctx.json(res, code, { state: r });
    } },
    { method: 'GET', path: '/api/workers/job', handler: async ({ res, url }) => {
      const id = url?.searchParams?.get('id') || '';
      if (!ID_RE.test(id)) return ctx.json(res, 400, { error: 'bad id' });
      const j = book.job(id);
      return j ? ctx.json(res, 200, j) : ctx.json(res, 404, { error: 'unknown job' });
    } },
    { method: 'POST', path: '/api/workers/cancel', handler: async ({ res, b }) => {
      const id = idOf(b);
      if (!id) return ctx.json(res, 400, { error: 'bad id' });
      return ctx.json(res, 200, { ok: book.cancel(id) });
    } },
    { method: 'GET', path: '/api/workers', handler: async ({ res }) => {
      retryRemote();
      return ctx.json(res, 200, {
        port, workers: await workersNow(), problems: health?.problems() ?? [], jobs: book.liveJobs(), here: live ? live.state() : null,
        hereName: HERE_NAME, hereRank: ranks.get(HERE_NAME) ?? null, benchV: BENCH_V,
      });
    } },
    // the data of the "Add a test worker" dialog. It holds the token: the server answers only this computer (its
    // loopback check) and refuses each cross-site request (crossSiteReason() of server.mjs)
    { method: 'GET', path: '/api/workers/join', handler: async ({ res }) => {
      if (port === null || !join) return ctx.json(res, 200, { url: null });
      const repo = await originOf(CHECKOUT);
      if (!repo || !CLONE_RE.test(repo)) return ctx.json(res, 200, { url: null, error: 'The claude-config checkout of this dashboard has no https or git@ origin to clone.' });
      return ctx.json(res, 200, { ...join, repo });
    } },
    { method: 'POST', path: '/api/workers/update', handler: async ({ res, b }) => {
      const name = b && typeof b === 'object' && typeof b.name === 'string' && NAME_RE.test(b.name) ? b.name : null;
      if (!name) return ctx.json(res, 400, { error: 'bad name' });
      if (book.update(name)) return ctx.json(res, 200, { ok: true });
      return ctx.json(res, 409, { error: name + ' cannot update itself: it is not connected, or it runs older code. Run git pull and start the worker again on that computer.' });
    } },
    { method: 'POST', path: '/api/workers/dismiss', handler: async ({ res, b }) => {
      const name = b && typeof b === 'object' && typeof b.name === 'string' && NAME_RE.test(b.name) ? b.name : null;
      if (!name) return ctx.json(res, 400, { error: 'bad name' });
      if (health?.dismiss(name)) return ctx.json(res, 200, { ok: true });
      return ctx.json(res, 409, { error: name + ' has no alarm to clear.' });
    } },
    { method: 'POST', path: '/api/workers/forget', handler: async ({ res, b }) => {
      const name = b && typeof b === 'object' && typeof b.name === 'string' && NAME_RE.test(b.name) ? b.name : null;
      if (!name) return ctx.json(res, 400, { error: 'bad name' });
      if (contact(book.workers().find((w) => w.name === name), Date.now())) return ctx.json(res, 409, { error: name + ' is connected. Stop the worker on that computer first.' });
      try {
        saveSwitch({ name, on: true });
        saveRank({ name, rank: null });
      } catch (e) {
        log('test workers: the worker could not be removed: ' + redact(e?.code || 'error'));
        return ctx.json(res, 500, { error: 'test workers error' });
      }
      health?.forget(name);
      return ctx.json(res, 200, { ok: true });
    } },
    { method: 'POST', path: '/api/workers/switch', handler: async ({ res, b }) => {
      const sw = switchOf(b);
      if (!sw) return ctx.json(res, 400, { error: 'bad switch' });
      let off;
      try {
        off = saveSwitch(sw);
      } catch (e) {
        log('test workers: the switch could not be saved: ' + redact(e?.code || 'error'));
        return ctx.json(res, 500, { error: 'test workers error' });
      }
      if (!off) return ctx.json(res, 400, { error: 'bad switch' });
      return ctx.json(res, 200, { ok: true, off });
    } },
    { method: 'POST', path: '/api/workers/rank', handler: async ({ res, b }) => {
      const r = rankOf(b);
      if (!r) return ctx.json(res, 400, { error: 'bad rank' });
      let next;
      try {
        next = saveRank(r);
      } catch (e) {
        log('test workers: the order could not be saved: ' + redact(e?.code || 'error'));
        return ctx.json(res, 500, { error: 'test workers error' });
      }
      if (!next) return ctx.json(res, 400, { error: 'bad rank' });
      return ctx.json(res, 200, { ok: true, rank: Object.fromEntries(next) });
    } },
  ];

  const close = async () => {
    clearInterval(timer);
    await started;
    live?.stop();
    if (wp) await wp.close();
    try { dropRemote(remoteFile); } catch { /* nothing to delete */ }
  };
  return { routes, book, close, started };
}
