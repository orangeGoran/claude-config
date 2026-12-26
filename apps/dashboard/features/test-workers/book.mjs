// The job book of the test workers: which worker waits, which job it holds, and the result of each job.
// Pure: no I/O, the time comes from `now`, so a test drives it with a fake clock.
// Guide: docs/plans-dashboard.md, "Test workers".

import { redactFull } from '../../core/watch.mjs';

/** The time (ms) that a reservation waits for its confirm before it is dropped. */
export const RESERVE_MS = 10 * 1000;
/** The time (ms) that a running job can go without a beat before it is lost. */
export const BEAT_MS = 30 * 1000;
/** The time (ms) that a confirmed job waits for the next poll of its worker before it is lost. */
export const WAITING_MS = 60 * 1000;
/** The time (ms) that the book keeps an ended job (for the wrapper) and its id (for the expired answer). */
export const KEEP_MS = 10 * 60 * 1000;
/** The most output bytes that the book keeps of one job: the last 4 MB. */
export const OUTPUT_MAX = 4 * 1024 * 1024;
/** The time (ms) that a reservation of a patch offer waits for its upload before it is dropped. */
export const PATCH_RESERVE_MS = 30 * 1000;
/** The time (ms) that a reservation of a patch offer waits for its confirm after the upload. */
export const PATCH_CONFIRM_MS = 20 * 1000;
/** The most bytes of all patches that the book keeps together: 64 MB. */
export const PATCH_STORE_MAX = 64 * 1024 * 1024;
/** The time (ms) that a queued offer lives after its last offer or read. */
export const QUEUE_MS = 60 * 1000;
/** The time (ms) after its last poll that a worker still counts as known: an offer that no worker can take now is queued. */
export const SEEN_MS = 60 * 1000;
/** The time (ms) after a hand in which an ahead offer counts the worker as polling: it asks again at once, while its job runs. */
export const REPOLL_MS = 5 * 1000;
/** The time (ms) that a handed job waits for its receipt (the first beat or a done) before it goes back to the queue. */
export const RECEIPT_MS = 15 * 1000;
/** The most hands of one job with no receipt; after the last one the job is lost with the reason `not received`. */
export const MAX_HANDS = 2;
/** The time (ms) that a held job can go with no read of its wrapper (`confirm()` or `job()`) before it is lost. */
export const READ_MS = 60 * 1000;
/** The expected run time (ms) of a part on this computer when the book kept no run time of the same part. */
export const DEFAULT_LOCAL_MS = 60 * 1000;
/** The most parts whose last run time the book keeps; the oldest key goes first. */
export const RUN_KEYS = 200;
/**
 * The name of this computer in the owner's order (`setRank()`). `NAME_RE` of worker-port.mjs refuses `@`, so no
 * worker can have this name. Example: `new Map([['mini', 1], [HERE_NAME, 2]])` puts `mini` above this computer.
 */
export const HERE_NAME = '@here';

/** The age (ms) after which a kept job status is old and `liveJobs()` gives no status: the same as the beat limit. */
export const STATUS_MAX_MS = 30 * 1000;

const HOLDS = new Set(['reserved', 'waiting', 'handed', 'run']);
/** The job states that a store keeps over a dashboard restart (`setStore()`). */
const KEPT = new Set(['waiting', 'handed', 'run', 'done', 'refused']);
/** The phases in which the worker has all files of the run: it asks the dashboard for no patch and no snapshot after them. */
const FILES_HERE = new Set(['submodules', 'install', 'test', 'done']);
/** The job fields that a store keeps: no patch data (up to 8 MB), no status and no clock that a restore sets again. */
const KEPT_KEYS = ['id', 'spec', 'state', 'worker', 'hold', 'snap', 'patch', 'patchSha', 'patchBytes', 'filesHere', 'hands', 'since', 'firstAt',
  'testAt', 'statusSeq', 'code', 'output', 'root', 'cut', 'reason', 'detail', 'endedAt'];

/**
 * The 8 phases of a job status, as PHASES of apps/test-worker/job-status.mjs (dashboard code imports nothing from
 * apps/test-worker/; book-status.test.mjs checks that the two lists are equal).
 */
export const STATUS_PHASES = Object.freeze(['wait', 'fetch', 'checkout', 'patch', 'submodules', 'install', 'test', 'done']);
const DAY_MS = 24 * 60 * 60 * 1000;
// the number fields of a job status with their highest value; a value that is not a whole number from 0 to it is null
const STATUS_NUMS = {
  elapsedMs: 7 * DAY_MS, silentMs: 7 * DAY_MS, cpu: 100000, rssKb: 1e10, procs: 100000, pass: 1e7, fail: 1e7, skip: 1e7,
  fileCount: 100000,
};
const STATUS_FILES_MAX = 5;
// control characters, and the text-direction marks that can make a shown name read as another text
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const wholeIn = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);

/**
 * Gives the checked job status of a beat body with the time `at`, or null. A status that is not a plain object, has a
 * phase that is not one of the 8 phases, or a `seq` that is not a whole number from 0 to 1e9 gives null. A number
 * field that is missing, not whole or out of range becomes null; `warn` that is not a boolean becomes false; `files`
 * keeps at most 5 strings of 1 to 200 characters with no control characters and no text-direction marks.
 * Example: `{ seq: 1, phase: 'test', cpu: 1.5, warn: 'yes', files: ['a\nb', 'x.test.mjs'] }` → `cpu: null`,
 * `warn: false`, `files: ['x.test.mjs']`.
 */
export function checkStatus(s, at) {
  if (!s || typeof s !== 'object' || Array.isArray(s) || Object.getPrototypeOf(s) !== Object.prototype) return null;
  if (typeof s.phase !== 'string' || !STATUS_PHASES.includes(s.phase)) return null;
  const seq = wholeIn(s.seq, 1e9);
  if (seq === null) return null;
  const out = { seq, phase: s.phase };
  for (const [k, max] of Object.entries(STATUS_NUMS)) out[k] = wholeIn(s[k], max);
  out.files = (Array.isArray(s.files) ? s.files : [])
    .filter((f) => typeof f === 'string' && f.length >= 1 && f.length <= 200 && !CONTROL_RE.test(f))
    .slice(0, STATUS_FILES_MAX);
  out.warn = typeof s.warn === 'boolean' ? s.warn : false;
  out.at = at;
  return out;
}
/** The states of an ended job; `note` of makeBook() gets each one as its event name. */
export const ENDED = new Set(['done', 'lost', 'refused', 'dropped', 'cancelled']);

/**
 * Tells if the OS of the worker's last poll fits the spec: an 'any' spec fits every worker; a 'darwin'
 * spec (also a spec with no os, from a wrapper of plan 1) fits only a worker that polled with os=darwin.
 */
export const osFits = (w, spec) => spec.os === 'any' || w.os === 'darwin';

/** Tells if the last poll of the worker named the cap `word`. */
const hasCap = (w, word) => Array.isArray(w.caps) && w.caps.includes(word);

/**
 * Tells if the worker can take the spec: a run with changes (`patch: true`) needs a worker whose last poll named
 * `patch`, or `snapshot` when the spec has `snapshot: true` too. A clean spec fits every worker. A spec with
 * `snapshotOnly: true` (a run with submodule edits, which a patch cannot hold) needs `snapshot: true` beside it and a
 * worker with `snapshot` caps; with no `snapshot: true` it fits no worker.
 */
export const capsFit = (w, spec) => {
  const snapshot = spec.snapshot === true && hasCap(w, 'snapshot');
  if (spec.snapshotOnly === true) return snapshot;
  return spec.patch !== true || hasCap(w, 'patch') || snapshot;
};

/**
 * Gives the valid speed score (ms) of the worker `w`, or null: valid only when `benchV` is a number, `w.speed` is an
 * object, its `v` is `benchV` (a score of another workload version counts as no score) and its `ms` is a finite
 * number above 0.
 * Example: speedOf({ speed: { ms: 40000, at: 1, v: 1 } }, 1) → 40000; with `v` 2, `ms` 0, or `benchV` null → null.
 */
export function speedOf(w, benchV) {
  if (typeof benchV !== 'number') return null;
  const s = w?.speed;
  if (!s || typeof s !== 'object' || s.v !== benchV) return null;
  return typeof s.ms === 'number' && Number.isFinite(s.ms) && s.ms > 0 ? s.ms : null;
}

/**
 * Gives the time (ms) that a queued part waits before a worker slower than this computer can take it:
 * `(workerMs / hereMs − 1) × expectMs`, with no rounding. Gives 0 when a score is null, `hereMs` ≤ 0, or the
 * worker is not slower (`workerMs` ≤ `hereMs`).
 * Example: slowWait(70000, 35000, 122500) → 122500; slowWait(30000, 35000, 60000) → 0.
 */
export function slowWait(workerMs, hereMs, expectMs) {
  if (workerMs === null || workerMs === undefined || hereMs === null || hereMs === undefined) return 0;
  if (hereMs <= 0 || workerMs <= hereMs) return 0;
  return (workerMs / hereMs - 1) * expectMs;
}

/**
 * Keeps the last `max` bytes of a UTF-8 text. The cut moves forward to the next character start.
 * Gives `{ text, cut }` with `cut` the count of bytes really dropped (0 when nothing was cut).
 */
export function lastBytes(text, max = OUTPUT_MAX) {
  const buf = Buffer.from(String(text ?? ''), 'utf8');
  if (buf.length <= max) return { text: buf.toString('utf8'), cut: 0 };
  let start = buf.length - max;
  while (start < buf.length && (buf[start] & 0xc0) === 0x80) start++;
  return { text: buf.subarray(start).toString('utf8'), cut: start };
}

/** The most characters of the error text of a refusal that the book keeps. */
const DETAIL_MAX = 2000;

/**
 * Checks the `detail` of a refused done (it comes from the worker): `{ step, code, timedOut, text }` with `step` one of
 * STATUS_PHASES or null, `code` a whole number or null, and `text` the end of the error text with no secrets
 * (redactFull()), no colour codes and no control characters. No object (a worker with older code) → null.
 * Example: `{ step: 'fetch', code: 128, text: 'fatal: no route' }` → `{ step: 'fetch', code: 128, timedOut: false, text: 'fatal: no route' }`.
 */
export function refusalDetail(d) {
  if (!d || typeof d !== 'object') return null;
  const plain = (typeof d.text === 'string' ? d.text : '').slice(-2 * DETAIL_MAX).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
    .replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  return { step: STATUS_PHASES.includes(d.step) ? d.step : null, code: Number.isInteger(d.code) ? d.code : null,
    timedOut: d.timedOut === true, text: redactFull(plain).trim().slice(-DETAIL_MAX) };
}

/**
 * Makes an empty job book. Options:
 * - `now` (default Date.now) gives the time in ms.
 * - `patchStoreMax` (default PATCH_STORE_MAX) is the most bytes of all kept patches.
 * - `stallMs` (default 0 = off): when the time since the last `expire()` is more than `stallMs` (the dashboard
 *   stalled), the book adds that gap to the clocks of the jobs it holds before it judges them, so a stall is not
 *   a dead worker.
 * - `note(event, fields)` (default no-op): gets one call per job event: `handed` `{ id, worker, hands }`,
 *   `received` and `again` `{ id, worker }`, `patch` `{ id, worker, reason }` (a run with changes was reserved as a patch
 *   job and not as a snapshot job, see `spec.stay`), and `lost`, `done`, `refused`, `cancelled`, `dropped`
 *   `{ id, worker, reason, code }`. An error of `note` never changes a job.
 * - `benchV` (default null) is the workload version of the speed score (BENCH_V); a score is valid only with this
 *   `v`. With null no score is valid, and the match uses only the free cores.
 * - `hereSpeed()` (default `() => null`) gives the speed score `{ ms, at, v }` of this computer, or null; an error
 *   counts as null. The match reads it at most once per run, and only while a job is queued; a done of a scored
 *   worker reads it once.
 * The job states: `reserved` → `handed` (given to a poll) or `waiting` (kept for the next poll) → `run` (the first
 * beat or a done is the receipt) → `done`, `refused` or `lost`. A handed job with no receipt for 15 s goes back to
 * `waiting` (and to a live poll of its worker at once), at most 2 hands; a late receipt of a `waiting` job that was
 * handed before counts.
 * Gives:
 * - `seen(name, { budget, os, caps, speed, id })` → true or false: notes a worker that asks for work (`caps`: the words
 *   of its poll, for example `['patch']`; `speed`: its speed score `{ ms, at, v }` of the poll, or null; `id`: the random
 *   id of the worker, default null for an old worker). Its old poll ends with null (a new request of the worker means it
 *   does not read the old one). The match reads the speed (see the match). One worker per name: false, and nothing
 *   changes, while a worker with another id has the name, which is while its poll is live or for 60 s (SEEN_MS) after
 *   the end of its last poll. A worker with no id does not hold its name. Example: `mini` with id A polls → true; `mini`
 *   with id B → false; 60 s after the last poll of A ended, id B → true. Call `wait()` only after true.
 * - `wait(name, alive)` → `{ promise, drop() }`: the long poll of a worker. The promise gives a job
 *   (`{ id, origin, sha, suite, part, parts, args, os }`) or null. A second wait of the same name ends the
 *   first with null before any job is handed. `drop()` ends it with null; a job that is not handed stays for the
 *   next poll. `alive()` (default always true) is asked before a job is handed; false drops the poll. The waiting
 *   jobs of the worker are tried oldest first; a job whose OS does not fit this poll ends as lost (`wrong os`).
 * - `offer(spec)` → `{ state: 'reserved', worker }`, `{ state: 'queued' }`, `{ state: 'expired' }` (the
 *   id is known and its reservation ended) or null (no known worker fits). A new id joins the end of the
 *   queue when a worker that is not off and whose OS fits has a poll now or was seen in the last 60 s
 *   (SEEN_MS), and the match runs at once; with no such worker it gives null and stores nothing. The same
 *   id again gives 'reserved' while it holds, 'queued' while it waits (and keeps its entry alive), else
 *   'expired'. `spec.project` (optional) is the registry name of the project; `liveJobs()` gives it.
 *   An ahead offer (`spec.ahead === true`, a part that did not join the local line yet) is never queued: a new id is
 *   reserved now for the first free worker above this computer (HERE_NAME) in the owner's order, or the answer is
 *   null and the book stores nothing. With no place of this computer in the order it is always null. Example: order
 *   `mini` 1, HERE_NAME 2, `pc` 3 and `mini` full → null, also when `pc` is free. A worker that took a job less than
 *   REPOLL_MS ago and did not poll again yet counts as polling, so the parts of one run can go to it one after the other.
 * - The match (on each call, and after each call that frees cores or adds a poll) walks the queued
 *   jobs oldest first and reserves each one that a worker can take now: not off, a live poll, free cores
 *   (budget − the cores of its reserved, waiting, handed and running jobs) of at least min(need, budget),
 *   and an OS that fits (`osFits()`: `spec.os` 'any', or a worker that polled with os=darwin; a spec with
 *   no os counts as 'darwin'). Of those, a worker in the owner's order (`setRank()`) comes first, the lowest place
 *   first, then the most free cores; then a worker with a valid score (`speedOf()`), the lowest ms first, then the
 *   most free cores; then a worker with no valid score, the most free cores first; a full tie keeps the book order.
 *   The slow-worker wait: when this computer has a valid score, a scored worker that is not in the owner's order and
 *   is slower takes a queued job only when the job was queued `slowWait(workerMs, hereMs, expected)` ms or more
 *   (`expected`: the kept run time of the same part, else DEFAULT_LOCAL_MS). A job that does not fit (or waits)
 *   stays queued and does not block a later, smaller one. The 10 s confirm window starts at the reservation.
 * - The run-time history: a done job (not a refusal) of a worker with a valid score, while this computer has a
 *   valid score, keeps its run time (the first hand to the done) scaled to this computer (`time × hereMs /
 *   workerMs`), per part (origin, suite, part, parts and args), at most RUN_KEYS parts, the oldest dropped first.
 *   The history is in memory only.
 * - `confirm(id)` → 'given' (handed to the waiting poll), 'waiting' (kept for the next poll, at most
 *   60 s) or null (the reservation is gone or unknown, the id is still queued, or the job ended as lost
 *   because the worker polled again with an OS that does not fit).
 * - `beat(name, id, status)` and `done(name, id, body)` → 'ok', 'gone' (lost, cancelled, dropped or another
 *   worker's job) or 'unknown'. A beat or done of a job that is already done gives 'ok' and changes
 *   nothing. A done body is `{ code, output, root, cut }` or `{ refused: '<reason>' }`. A beat that gives 'ok' for a
 *   running job (also the receipt) keeps its `status` (checkStatus(), with the time of the beat): no status
 *   (undefined) keeps the old one; null or a bad status clears it; a status with a `seq` that is not higher than
 *   every `seq` seen before for the job is not kept (a late beat).
 * - A patch offer (`spec.patch === true`, a run with changes) goes only to a worker with `patch` caps (it is
 *   queued only when such a worker is known, and the match reserves it only for such a worker). Its
 *   reservation waits 30 s for the upload, then 20 s for the confirm; a queued patch job gets no upload
 *   ('gone') before its reservation. `patch(id, { sha256, data })` (data a
 *   Buffer) → 'ok' (kept; the same sha256 again is 'ok' too), 'unknown', 'gone' (the reservation ended),
 *   'conflict' (another sha256), 'bad' (a job with no patch: true, or data that differs from the kept
 *   data of the same sha256) or 'full' (all patches would pass patchStoreMax). Jobs with the same sha256 (the
 *   parts of one run) share one kept Buffer, and the store counts it once. `confirm(id)` of a patch job with no upload gives 'conflict'. The job of the poll gets
 *   `patch: { sha256, bytes }`. `patchBytes(name, id)` → the Buffer for the worker of a handed or running job (a download is a receipt), 'gone'
 *   or 'unknown'. A job that ends drops its patch at once. A patch job whose worker polls again with no
 *   `patch` caps ends as lost (`no patch caps`).
 * - A snapshot offer (`spec.patch` and `spec.snapshot` true, with the run folder in `spec.root`) becomes a snapshot job
 *   when the match reserves it for a worker with `snapshot` caps, else it is a patch job. A snapshot job has no
 *   upload: its reservation waits 10 s as a clean one, `patch(id)` gives 'bad', the answers of `offer()` and of
 *   `job()` while it is held have `snapshot: true`, and the job of the poll has `snapshot: true` and no `patch`.
 *   `snapshotOf(name, id)` → `{ root, only }` for the worker of a handed or running snapshot job (a call is a receipt;
 *   `only`: the spec has `snapshotOnly: true`), 'gone' or 'unknown'. A snapshot job whose worker polls again with no
 *   `snapshot` caps ends as lost (`no snapshot caps`).
 *   `spec.snapshotOnly` (optional, true for a run with submodule edits) needs `spec.snapshot` true too: the offer goes
 *   only to a worker with `snapshot` caps and never becomes a patch job; with no such worker `offer()` gives null.
 *   `spec.stay` (optional) is a fixed text: why a patch offer cannot be a snapshot. Its reservation gives one `patch`
 *   event with this reason, and a snapshot offer that becomes a patch job gives one with `no snapshot caps`; a patch
 *   offer with neither key gives none. The worker does not get `stay`.
 * - `cancel(id)` → true when the id is known. A held job is gone for its worker (reason `cancelled`); a queued
 *   job leaves the queue (reason `cancelled`); an ended job keeps its state and reason.
 * - `job(id)` → the job answer `{ state, worker, code?, output?, root?, cut?, reason? }` (a dropped or
 *   cancelled job is 'lost'; a queued job is `{ state: 'queued' }`, and the read keeps it alive), or null for
 *   an unknown id. A lost answer has the reason: `no beat`, `not received`, `no poll`, `no reader`, `wrong os`,
 *   `no patch caps`, `no snapshot caps`, `cancelled` or `dropped`. A read of a held job marks it as read.
 * - `update(name)` → true when the worker can update itself (its last poll named the cap `update`), else false. From then
 *   the match gives it no new job; when each job it holds runs, its poll gets `{ update: true }`. Its next poll (the new
 *   code, or `seen()` with `updateError`) ends the update.
 * - `setOff(names)`: the off workers. `offer()` gives no new job to an off worker, and the match reserves no
 *   queued job for it. A job that was reserved or waiting for it before the switch still goes to it, and a
 *   running job keeps its beat and its done.
 * - `setRank(places)`: the owner's order, a Map of worker name → place (a whole number, 1 first). The match reads it
 *   on its next run. Example: `new Map([['mini', 1]])` puts `mini` before every other worker that can take the job.
 *   The name HERE_NAME is the place of this computer; only an ahead offer reads it (see `offer(spec)`).
 * - `workers()` → `[{ name, os, budget, held, polling, seenAt, off, jobs: [<job id>], speed, rank, refused }]`, sorted by name. The list
 *   holds a worker that polled in the last 10 min, holds a job, is off or has a place in the owner's order (an off or
 *   ranked name that the book does not know has `os`, `budget`, `seenAt` and `speed` null); never HERE_NAME. `speed` is the score of its last poll (`{ ms, at, v }`), or null. `rank` is its place in the owner's order, or null. `jobs` are the ids of its reserved, waiting, handed and running jobs.
 *   `version` is the commit of its code or null, `canUpdate` its cap `update`, `updating` true from update() to its next
 *   poll, and `updateError` the failed step of its last update or null.
 *   `refused` is its last refusal `{ reason, project, at, suite, part, parts, sha, detail }` (project: the registry name or null; detail: refusalDetail()), or null; it stays while the
 *   book keeps the worker. Example: `mini` refused a part of acme-web → `{ reason: 'origin not allowed', project: 'acme-web', at }`.
 * - `liveJobs()` → `[{ id, pid, worker, project, suite, part, parts, state, since, status }]` of the reserved, waiting,
 *   handed and running jobs (`pid` is the first number of the id, `project` the spec's project or null, `since` the
 *   reservation time, `status` the kept status of the last beat with its age `ageMs` and no `at`, or null when none
 *   is kept or it is older than STATUS_MAX_MS). With `workers()` it gives the answer of `GET /api/workers`.
 * - `testRuns()` → `[{ id, worker, project, suite, part, parts, args, ms, code, output }]` of the jobs whose tests run or are
 *   done: `ms` is the time since the first beat with the phase `test` (up to the end of a done job), `code` and `output`
 *   are null while it runs. A job that ended before such a beat is not in it. The test line makes its time estimates from it.
 * - `setStore(store)`: keeps the jobs over a dashboard restart; null stops it. `store` is makeJobStore() of job-store.mjs.
 *   The call takes the jobs of `store.load()` that the book does not know, with new clocks (a restart is no time without a
 *   beat, a poll or a read), and gives their count. From then the book saves a job at each change of its state, and drops
 *   it from the store when it ends with no result or is forgotten. Not saved: a queued or reserved job (the wrapper
 *   offers it again), and a job whose worker still needs its patch or snapshot from this dashboard (the wrapper then runs
 *   the part again). A store error changes no job. Example: `mini` runs `812-3-1`, the dashboard restarts, and the done of
 *   `mini` gives 'ok'; `job('812-3-1')` then has the result.
 * - `expire()`: drops reservations with no confirm for 10 s (a patch offer: 30 s with no upload, 20 s after
 *   the upload) and queued jobs with no offer or read for 60 s,
 *   sends a handed job with no receipt for 15 s back to the queue (lost after 2 hands), loses waiting jobs after
 *   60 s, running jobs with no beat for 30 s and held jobs with no read for 60 s, forgets ended jobs after
 *   10 min, then runs the match. An off worker is never forgotten. Every other call runs it first.
 */
export function makeBook({ now = Date.now, stallMs = 0, note = () => {}, patchStoreMax = PATCH_STORE_MAX, benchV = null, hereSpeed = () => null } = {}) {
  const workers = new Map();
  const jobs = new Map();
  // the scaled run time (ms) of the last done job of each part, oldest key first
  const runs = new Map();
  let off = new Set();
  // the owner's order: worker name → place (1 first)
  let rank = new Map();
  let last = now();
  // the job files (setStore()), or null
  let store = null;

  /** Saves the job in the store when a restart can go on with it; a store error changes no job. */
  const keep = (j) => {
    if (!store || !KEPT.has(j.state)) return;
    if (!ENDED.has(j.state) && j.spec.patch === true && !j.filesHere) return;
    try { store.save(Object.fromEntries(KEPT_KEYS.map((k) => [k, j[k]]))); } catch { /* a restart loses this job */ }
  };
  /** Drops the job from the store. */
  const unkeep = (id) => {
    try { store?.drop(id); } catch { /* the next start drops it */ }
  };

  /** The place of this computer in the owner's order, or null. */
  const hereRank = () => rank.get(HERE_NAME) ?? null;
  /** The valid speed score (ms) of this computer, or null; an error of `hereSpeed()` gives null. */
  const hereMs = () => {
    try { return speedOf({ speed: hereSpeed() }, benchV); } catch { return null; }
  };
  /** The key of a part in the run-time history. */
  const runKey = (spec) => JSON.stringify([spec.origin, spec.suite, spec.part, spec.parts, spec.args]);

  /** Calls `note`; its error never stops the book. */
  const say = (event, fields) => {
    try { note(event, fields); } catch { /* a log error changes no job */ }
  };

  const workerOf = (name) => {
    let w = workers.get(name);
    if (!w) { w = { name, budget: 1, os: '', caps: [], speed: null, id: null, seen: now(), nameAt: now(), poll: null }; workers.set(name, w); }
    return w;
  };
  /** The kept patch data of the sha256, or null. Jobs with the same sha256 (the parts of one run) share one Buffer. */
  const keptBy = (sha256) => {
    for (const j of jobs.values()) if (j.patchData && j.patchSha === sha256) return j.patchData;
    return null;
  };
  /** The bytes of all kept patches; a patch that several jobs share counts once. */
  const stored = () => {
    const seen = new Set();
    let sum = 0;
    for (const j of jobs.values()) {
      if (!j.patchData || seen.has(j.patchSha)) continue;
      seen.add(j.patchSha);
      sum += j.patchData.length;
    }
    return sum;
  };
  /** The time (ms) that a reservation waits before it is dropped, and the time it counts from. */
  const reserveLimit = (j) => {
    if (j.spec.patch !== true || j.snap) return [j.at, RESERVE_MS];
    return j.patch === 'sent' ? [j.patchAt, PATCH_CONFIRM_MS] : [j.at, PATCH_RESERVE_MS];
  };
  const heldBy = (name) => {
    let held = 0;
    for (const j of jobs.values()) if (j.worker === name && HOLDS.has(j.state)) held += j.hold;
    return held;
  };
  /** Ends the job in `state`; the caller sets `j.reason` first. An ended job drops its patch at once (the job record stays KEEP_MS). */
  const end = (j, state) => {
    j.state = state;
    j.endedAt = now();
    j.patchData = null;
    if (KEPT.has(state)) keep(j); else unkeep(j.id);
    say(state, { id: j.id, worker: j.worker, reason: j.reason, code: j.code, ...(j.detail ? { step: j.detail.step, exit: j.detail.code } : {}) });
  };
  /**
   * Tells if the worker has a live poll. For an ahead offer a hand less than REPOLL_MS ago counts too: the worker polls
   * again at once, and confirm() keeps the job for that poll.
   */
  const polls = (w, spec) => !!w.poll || (spec.ahead === true && w.handAt !== undefined && now() - w.handAt < REPOLL_MS);
  /** Tells if the worker can take the spec: on, a live poll (`polls()`), min(need, budget) free cores, an OS that fits, and the patch caps for a patch job. */
  const fits = (w, spec) => !off.has(w.name) && !w.update && polls(w, spec) && w.budget - heldBy(w.name) >= Math.min(spec.need, w.budget) && osFits(w, spec) && capsFit(w, spec);
  const payload = (j) => {
    const { id, origin, sha, suite, part, parts, args } = j.spec;
    const out = { id, origin, sha, suite, part, parts, args, os: j.spec.os ?? 'darwin' };
    if (j.snap) out.snapshot = true;
    else if (j.spec.patch === true) out.patch = { sha256: j.patchSha, bytes: j.patchBytes };
    return out;
  };
  /**
   * Hands the job to the worker's poll when it has a live one. Gives true when handed. When the OS or the
   * caps of the worker's last poll do not fit the job (it polled again with another OS after the reservation),
   * the job ends as lost (its cores are free, the wrapper puts the part in its line again) and the poll
   * stays for the next job.
   */
  const hand = (j) => {
    const w = workers.get(j.worker);
    const poll = w?.poll;
    if (!poll) return false;
    if (!osFits(w, j.spec)) { j.reason = 'wrong os'; end(j, 'lost'); return false; }
    // the kind of the job is fixed at its reservation: a snapshot job never becomes a patch job, or the other way
    const cap = j.snap ? 'snapshot' : j.spec.patch === true ? 'patch' : null;
    if (cap && !hasCap(w, cap)) { j.reason = `no ${cap} caps`; end(j, 'lost'); return false; }
    w.poll = null;
    if (!poll.alive()) { poll.resolve(null); return false; }
    j.state = 'handed';
    j.handedAt = now();
    w.handAt = j.handedAt;
    w.nameAt = j.handedAt;
    // the run time counts from the first hand only
    j.firstAt ??= now();
    j.hands = (j.hands || 0) + 1;
    j.beat = now();
    // before the answer goes out: a restart right after it must know the job
    keep(j);
    poll.resolve(payload(j));
    say('handed', { id: j.id, worker: j.worker, hands: j.hands });
    return true;
  };
  /** Ends the open poll of the worker `name` with null. */
  const endPoll = (name) => {
    const w = workers.get(name);
    if (w?.poll) { const old = w.poll; w.poll = null; old.resolve(null); }
  };
  /** The answer of a held job for its wrapper: `snapshot: true` tells it to upload no patch. */
  const heldOut = (j, state) => ({ state, worker: j.worker, ...(j.snap ? { snapshot: true } : {}) });
  /** Tells if a beat or done of the job's worker is its receipt: a handed job, or a waiting job that was handed before. */
  const receivable = (j) => j.state === 'handed' || (j.state === 'waiting' && (j.hands || 0) >= 1);
  /**
   * Keeps the status of a beat on the running job `j`: no status key (undefined) keeps the old one; a bad status or
   * null clears the shown status; a good one replaces it only when its `seq` is higher than every `seq` seen before
   * (`j.statusSeq`, which a clear does not lower), so a late beat never brings old values back.
   */
  const keepStatus = (j, status) => {
    if (status === undefined) return;
    const c = checkStatus(status, now());
    if (c === null) { j.status = null; return; }
    if (c.seq > (j.statusSeq ?? -1)) {
      j.status = c; j.statusSeq = c.seq;
      const had = [j.filesHere, j.testAt];
      if (FILES_HERE.has(c.phase)) j.filesHere = true;
      if (c.phase === 'test') j.testAt ??= c.at;
      if (had[0] !== j.filesHere || had[1] !== j.testAt) keep(j);
    }
  };
  /** Gives the kept status of `j` with its age `ageMs` and no `at`, or null (no status, or older than STATUS_MAX_MS). */
  const statusOut = (j) => {
    if (!j.status) return null;
    const age = now() - j.status.at;
    if (age > STATUS_MAX_MS) return null;
    const { at, ...rest } = j.status;
    return { ...rest, ageMs: age };
  };

  /**
   * The worker for the queued job `j` now, or null: of the workers that fit(), the ones in the owner's order first
   * (the lowest place, then the most free cores), then the scored ones (the lowest ms, then the most free cores),
   * then the unscored ones (the most free cores); a stable sort keeps the book order on a full tie. A scored worker
   * that is not in the owner's order and is slower than this computer (`here` ms) is skipped while the job waited
   * less than slowWait(). With `below` (the place of this computer, for an ahead offer) only a worker with a lower
   * place takes part. `kept` (a Map of worker name → cores) are free cores that older queued jobs get first.
   */
  const bestFor = (spec, j, here, below = null, kept = new Map()) => {
    const list = [];
    for (const w of workers.values()) {
      if (!fits(w, spec)) continue;
      const place = rank.get(w.name) ?? null;
      if (below !== null && (place === null || place >= below)) continue;
      const free = w.budget - heldBy(w.name) - (kept.get(w.name) ?? 0);
      const hold = Math.min(spec.need, w.budget);
      if (free < hold) continue;
      list.push({ w, free, ms: speedOf(w, benchV), hold, rank: place });
    }
    list.sort((a, b) => {
      // the owner's order first: the lowest place first, then the most free cores
      if ((a.rank === null) !== (b.rank === null)) return a.rank === null ? 1 : -1;
      if (a.rank !== null) return a.rank !== b.rank ? a.rank - b.rank : b.free - a.free;
      if ((a.ms === null) !== (b.ms === null)) return a.ms === null ? 1 : -1;
      if (a.ms !== null && a.ms !== b.ms) return a.ms - b.ms;
      return b.free - a.free;
    });
    const key = runKey(spec);
    const expected = runs.has(key) ? runs.get(key) : DEFAULT_LOCAL_MS;
    const waited = now() - j.queuedAt;
    for (const c of list) {
      // a worker in the owner's order has no slow-worker wait
      if (c.rank === null && c.ms !== null && waited < slowWait(c.ms, here, expected)) continue;
      return c;
    }
    return null;
  };
  /** Reserves the job for the worker of `best` (an answer of bestFor()). The confirm window starts here. */
  const reserve = (j, best) => {
    j.state = 'reserved';
    j.worker = best.w.name;
    j.hold = best.hold;
    j.at = now();
    j.since = j.at;
    // a snapshot job: the worker asks for the files, so the reservation waits for no upload
    if (j.spec.patch === true && j.spec.snapshot === true && hasCap(best.w, 'snapshot')) { j.snap = true; delete j.patch; }
    else if (j.spec.patch === true && (j.spec.snapshot === true || j.spec.stay)) say('patch', { id: j.id, worker: j.worker, reason: j.spec.stay ?? 'no snapshot caps' });
  };
  /**
   * Reserves the queued jobs that a worker can take now, oldest first (the insertion order of the job
   * map). A job that does not fit stays queued, and the walk goes on.
   */
  const match = () => {
    // an update waits for the reserved, waiting and handed jobs: the worker asks for no work after it
    for (const w of workers.values()) {
      if (w.update !== 'asked' || !w.poll || [...jobs.values()].some((j) => j.worker === w.name && HOLDS.has(j.state) && j.state !== 'run')) continue;
      const poll = w.poll;
      w.poll = null;
      if (!poll.alive()) { poll.resolve(null); continue; }
      w.update = 'sent';
      // the update ends the poll: the name time counts from here, as in hand() and drop()
      w.nameAt = now();
      poll.resolve({ update: true });
    }
    // read at most once per run, and only when a job is queued: the score of this computer can come from a file
    let here;
    for (const j of jobs.values()) {
      if (j.state !== 'queued') continue;
      if (here === undefined) here = hereMs();
      const best = bestFor(j.spec, j, here);
      if (best) reserve(j, best);
    }
  };
  /** Tells if a worker that is not off and whose OS and caps fit the spec has a poll now or was seen in the last SEEN_MS. */
  const known = (spec) => {
    const t = now();
    for (const w of workers.values()) if (!off.has(w.name) && (w.poll || t - w.seen < SEEN_MS) && osFits(w, spec) && capsFit(w, spec)) return true;
    return false;
  };

  const expire = () => {
    const t = now();
    if (stallMs > 0 && t - last > stallMs) {
      // the dashboard stalled: the gap is no time of the jobs
      const gap = t - last;
      for (const j of jobs.values()) {
        // a queued entry keeps its place: the stall is no time without a read
        // and the stall is no wait time of the slow-worker wait
        if (j.state === 'queued') { j.alive += gap; j.queuedAt += gap; continue; }
        if (!HOLDS.has(j.state)) continue;
        // the stall is no run time either (a job that was never handed has no firstAt)
        if (j.firstAt !== undefined) j.firstAt += gap;
        if (j.state === 'reserved' || j.state === 'waiting') j.at += gap;
        if (j.patchAt !== undefined) j.patchAt += gap;
        if (j.state === 'handed' || j.state === 'run') { j.handedAt += gap; j.beat += gap; }
        if (j.read !== undefined) j.read += gap;
      }
    }
    last = t;
    for (const [id, j] of jobs) {
      if (j.state === 'reserved') {
        const [from, limit] = reserveLimit(j);
        if (t - from >= limit) { j.reason = 'dropped'; end(j, 'dropped'); }
      } else if (j.state === 'queued' && t - j.alive >= QUEUE_MS) { j.reason = 'dropped'; end(j, 'dropped'); }
      else if (j.state === 'handed' && t - j.handedAt >= RECEIPT_MS) {
        if (j.hands < MAX_HANDS) {
          j.state = 'waiting';
          j.at = t;
          keep(j);
          say('again', { id: j.id, worker: j.worker });
          hand(j);
        } else {
          j.reason = 'not received';
          end(j, 'lost');
        }
      } else if (j.state === 'waiting' && t - j.at >= WAITING_MS) { j.reason = 'no poll'; end(j, 'lost'); }
      else if (j.state === 'run' && t - j.beat >= BEAT_MS) { j.reason = 'no beat'; end(j, 'lost'); }
      else if (ENDED.has(j.state) && t - j.endedAt >= KEEP_MS) { jobs.delete(id); unkeep(id); }
      // the reader rule: a wrapper that gave up reads no more; its job ends and the worker stops at its next beat
      if (HOLDS.has(j.state) && j.state !== 'reserved' && j.read !== undefined && t - j.read >= READ_MS) {
        j.reason = 'no reader';
        end(j, 'lost');
      }
    }
    for (const [name, w] of workers) {
      if (!w.poll && t - w.seen >= KEEP_MS && heldBy(name) === 0 && !off.has(name)) workers.delete(name);
    }
    // after the drops: an ended entry is never reserved
    match();
  };

  return {
    seen(name, { budget, os, caps, speed, version, updateError, id = null }) {
      // one worker per name: another live worker keeps its poll, its time and its caps
      const had = workers.get(name);
      if (had?.id && had.id !== id && (had.poll?.alive() || now() - had.nameAt < SEEN_MS)) return false;
      endPoll(name);
      expire();
      const w = workerOf(name);
      // a poll after the update message: the worker runs the new code, or its update failed
      if (w.update === 'sent') w.update = null;
      w.version = version ?? null;
      w.updateError = updateError ?? null;
      w.budget = budget;
      w.os = os;
      w.caps = Array.isArray(caps) ? caps : [];
      w.speed = speed && typeof speed === 'object' ? { ms: speed.ms, at: speed.at, v: speed.v } : null;
      w.id = id;
      w.seen = now();
      w.nameAt = w.seen;
      return true;
    },

    wait(name, alive = () => true) {
      // the old poll ends first, so a job that expire() hands again never goes to the poll that this one replaces
      endPoll(name);
      expire();
      const w = workerOf(name);
      w.seen = now();
      let resolve;
      const promise = new Promise((r) => { resolve = r; });
      const poll = { resolve, alive };
      w.poll = poll;
      // a confirmed job that waits for this worker goes out at once, the oldest first; a job that does not
      // fit the OS of this poll ends as lost, and the next one is tried
      const waiting = [...jobs.values()].filter((j) => j.worker === name && j.state === 'waiting').sort((x, y) => x.at - y.at);
      for (const j of waiting) if (w.poll !== poll || hand(j)) break;
      match();
      // the name time counts from the end of the poll: an idle poll is open for 50 s, and its start would leave only 10 s
      const drop = () => { if (w.poll === poll) { w.poll = null; w.nameAt = now(); resolve(null); } };
      return { promise, drop };
    },

    offer(spec) {
      expire();
      const had = jobs.get(spec.id);
      if (had) {
        if (HOLDS.has(had.state)) return heldOut(had, 'reserved');
        if (had.state === 'queued') { had.alive = now(); return { state: 'queued' }; }
        return { state: 'expired' };
      }
      if (spec.ahead === true && hereRank() === null) return null;
      if (!known(spec)) return null;
      // the end of the queue: an older queued job that fits takes the cores first
      // queuedAt: the slow-worker wait counts from the first offer
      const j = { id: spec.id, spec, state: 'queued', alive: now(), queuedAt: now() };
      // a patch job waits for its upload from the reservation on (reserveLimit() counts from j.at)
      if (spec.patch === true) j.patch = 'wait';
      if (spec.ahead === true) {
        // never queued: with no free worker above this computer the part starts here, and nothing is stored
        const here = hereMs();
        // match() skips a worker that did not poll again yet (REPOLL_MS): the older queued jobs that such a worker can
        // take at its next poll keep their cores
        const kept = new Map();
        for (const q of jobs.values()) {
          if (q.state !== 'queued') continue;
          const next = bestFor({ ...q.spec, ahead: true }, q, here, null, kept);
          if (next) kept.set(next.w.name, (kept.get(next.w.name) ?? 0) + next.hold);
        }
        const best = bestFor(spec, j, here, hereRank(), kept);
        if (!best) return null;
        reserve(j, best);
        jobs.set(spec.id, j);
        return heldOut(j, 'reserved');
      }
      jobs.set(spec.id, j);
      match();
      return j.state === 'reserved' ? heldOut(j, 'reserved') : { state: 'queued' };
    },

    patch(id, { sha256, data }) {
      expire();
      const j = jobs.get(id);
      if (!j) return 'unknown';
      if (j.spec.patch !== true || j.snap) return 'bad';
      if (ENDED.has(j.state)) return 'gone';
      if (j.patch === 'sent') return j.patchSha === sha256 ? 'ok' : 'conflict';
      if (j.state !== 'reserved') return 'gone';
      const kept = keptBy(sha256);
      if (kept && !kept.equals(data)) return 'bad';
      if (!kept && stored() + data.length > patchStoreMax) return 'full';
      j.patch = 'sent';
      j.patchSha = sha256;
      j.patchBytes = data.length;
      j.patchData = kept || data;
      j.patchAt = now();
      return 'ok';
    },

    patchBytes(name, id) {
      expire();
      const j = jobs.get(id);
      if (!j) return 'unknown';
      if (j.worker !== name || !j.patchData) return 'gone';
      // a download is a receipt too, as a beat: the first beat of the worker can fail
      if (receivable(j)) {
        j.state = 'run';
        j.beat = now();
        say('received', { id: j.id, worker: j.worker });
      }
      if (j.state !== 'run') return 'gone';
      return j.patchData;
    },

    snapshotOf(name, id) {
      expire();
      const j = jobs.get(id);
      if (!j) return 'unknown';
      if (j.worker !== name || !j.snap) return 'gone';
      // a request for the files is a receipt too, as the patch download
      if (receivable(j)) {
        j.state = 'run';
        j.beat = now();
        say('received', { id: j.id, worker: j.worker });
      }
      if (j.state !== 'run') return 'gone';
      return { root: j.spec.root, only: j.spec.snapshotOnly === true };
    },

    confirm(id) {
      expire();
      const j = jobs.get(id);
      if (!j || j.state === 'dropped' || j.state === 'cancelled' || j.state === 'queued') return null;
      if (j.state === 'reserved' && j.patch === 'wait') return 'conflict';
      if (j.state === 'reserved') {
        j.read = now();
        if (hand(j)) return 'given';
        // hand() ended the job as lost: the OS of the worker changed after the reservation
        if (j.state === 'lost') return null;
        j.state = 'waiting';
        j.at = now();
        keep(j);
        return 'waiting';
      }
      if (HOLDS.has(j.state)) j.read = now();
      if (j.state === 'waiting') return 'waiting';
      if (j.state === 'lost' && j.beat === undefined) return null;
      return 'given';
    },

    beat(name, id, status) {
      expire();
      const j = jobs.get(id);
      if (!j) return 'unknown';
      if (j.worker !== name) return 'gone';
      if (j.state === 'done') return 'ok';
      if (receivable(j)) {
        j.state = 'run';
        j.beat = now();
        keepStatus(j, status);
        keep(j);
        say('received', { id: j.id, worker: j.worker });
        return 'ok';
      }
      if (j.state !== 'run') return 'gone';
      j.beat = now();
      keepStatus(j, status);
      return 'ok';
    },

    done(name, id, body) {
      expire();
      const j = jobs.get(id);
      if (!j) return 'unknown';
      if (j.worker !== name) return 'gone';
      if (j.state === 'done' || j.state === 'refused') return 'ok';
      // a done is a receipt too: a refusal can come before a beat that failed
      if (j.state !== 'run' && !receivable(j)) return 'gone';
      if (typeof body?.refused === 'string') {
        j.reason = body.refused;
        j.detail = refusalDetail(body.detail);
        // the last refusal of the worker stays on its row: a refusal of its setup (for example a repo it may not test)
        // repeats for each run, and the run only says it in its own output
        const w = workers.get(name);
        if (w) w.refused = { reason: body.refused.slice(0, 80), project: j.spec.project ?? null, at: now(),
          suite: j.spec.suite, part: j.spec.part, parts: j.spec.parts, sha: j.spec.sha, detail: j.detail };
        end(j, 'refused');
        match();
        return 'ok';
      }
      const { text, cut } = lastBytes(body?.output);
      j.code = Number.isInteger(body?.code) ? body.code : 1;
      j.output = text;
      j.root = typeof body?.root === 'string' ? body.root : '';
      j.cut = (Number.isInteger(body?.cut) && body.cut > 0 ? body.cut : 0) + cut;
      // the run-time history: the run time from the first hand, scaled to this computer
      const workerMs = speedOf(workers.get(name), benchV);
      const here = typeof j.firstAt === 'number' && workerMs !== null ? hereMs() : null;
      if (here !== null) {
        const key = runKey(j.spec);
        runs.delete(key);
        runs.set(key, ((now() - j.firstAt) * here) / workerMs);
        if (runs.size > RUN_KEYS) runs.delete(runs.keys().next().value);
      }
      // the last good run per project: it ends the alarm of an older refusal (health.mjs)
      const by = workers.get(name);
      if (by) by.okAt = { ...by.okAt, [j.spec.project ?? '']: now() };
      end(j, 'done');
      match();
      return 'ok';
    },

    cancel(id) {
      expire();
      const j = jobs.get(id);
      if (!j) return false;
      if (j.state === 'queued') { j.reason = 'cancelled'; end(j, 'cancelled'); }
      else if (HOLDS.has(j.state)) { j.reason = 'cancelled'; end(j, 'cancelled'); match(); }
      return true;
    },

    job(id) {
      expire();
      const j = jobs.get(id);
      if (!j) return null;
      if (j.state === 'queued') { j.alive = now(); return { state: 'queued' }; }
      const base = { worker: j.worker };
      if (HOLDS.has(j.state)) { j.read = now(); return heldOut(j, j.state); }
      if (j.state === 'done') return { state: 'done', ...base, code: j.code, output: j.output, root: j.root, cut: j.cut };
      if (j.state === 'refused') return { state: 'refused', ...base, reason: j.reason };
      return j.reason ? { state: 'lost', ...base, reason: j.reason } : { state: 'lost', ...base };
    },

    update(name) {
      expire();
      const w = workers.get(name);
      if (!w || !hasCap(w, 'update')) return false;
      w.update ??= 'asked';
      match();
      return true;
    },

    setStore(next) {
      store = next;
      let count = 0;
      for (const r of store?.load() ?? []) {
        if (jobs.has(r.id)) continue;
        // a file of another version or a file that a person changed
        if (!KEPT.has(r.state) || !r.spec || typeof r.spec !== 'object' || typeof r.worker !== 'string' || !Number.isInteger(r.hold)) { unkeep(r.id); continue; }
        const j = Object.fromEntries(KEPT_KEYS.filter((k) => r[k] !== undefined).map((k) => [k, r[k]]));
        if (!ENDED.has(j.state)) j.at = j.handedAt = j.beat = j.read = now();
        jobs.set(j.id, j);
        count++;
      }
      return count;
    },

    setOff(names) {
      off = new Set(Array.isArray(names) ? names : []);
    },

    setRank(places) {
      rank = new Map(places instanceof Map ? places : []);
    },

    workers() {
      expire();
      const idsOf = (name) => [...jobs.values()].filter((j) => j.worker === name && HOLDS.has(j.state)).map((j) => j.id);
      const list = [...workers.values()].map((w) => ({
        name: w.name, os: w.os, budget: w.budget, held: heldBy(w.name), polling: !!w.poll,
        seenAt: w.seen, off: off.has(w.name), jobs: idsOf(w.name), speed: w.speed ? { ...w.speed } : null,
        rank: rank.get(w.name) ?? null, refused: w.refused ? { ...w.refused } : null,
        version: w.version ?? null, canUpdate: hasCap(w, 'update'), updating: !!w.update, updateError: w.updateError ?? null, okAt: { ...w.okAt },
      }));
      // an off or ranked name that the book does not hold (it sleeps): the Settings form needs its switch and its place
      for (const name of new Set([...off, ...rank.keys()])) {
        if (name === HERE_NAME || workers.has(name)) continue;
        list.push({ name, os: null, budget: null, held: 0, polling: false, seenAt: null, off: off.has(name), jobs: [], speed: null, rank: rank.get(name) ?? null, refused: null,
          version: null, canUpdate: false, updating: false, updateError: null });
      }
      return list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    },

    liveJobs() {
      expire();
      return [...jobs.values()].filter((j) => HOLDS.has(j.state)).map((j) => ({
        id: j.id, pid: Number(j.id.split('-')[0]), worker: j.worker, project: j.spec.project ?? null,
        suite: j.spec.suite, part: j.spec.part, parts: j.spec.parts, state: j.state, since: j.since,
        status: statusOut(j),
      }));
    },

    testRuns() {
      expire();
      return [...jobs.values()].filter((j) => j.testAt !== undefined && (j.state === 'run' || j.state === 'done')).map((j) => ({
        id: j.id, worker: j.worker, project: j.spec.project ?? null, suite: j.spec.suite, part: j.spec.part, parts: j.spec.parts, args: j.spec.args,
        ms: (j.state === 'done' ? j.endedAt : now()) - j.testAt, code: j.state === 'done' ? j.code : null, output: j.state === 'done' ? j.output : null,
      }));
    },

    expire,
  };
}
