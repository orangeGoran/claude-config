// The job book of the test workers: which worker waits, which job it holds, and the result of each job.
// Pure: no I/O, the time comes from `now`, so a test drives it with a fake clock.
// Guide: docs/plans-dashboard.md, "Test workers".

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

const HOLDS = new Set(['reserved', 'waiting', 'run']);
const ENDED = new Set(['done', 'lost', 'refused', 'dropped', 'cancelled']);

/**
 * Tells if the OS of the worker's last poll fits the spec: an 'any' spec fits every worker; a 'darwin'
 * spec (also a spec with no os, from a wrapper of plan 1) fits only a worker that polled with os=darwin.
 */
export const osFits = (w, spec) => spec.os === 'any' || w.os === 'darwin';

/** Tells if the worker can take a patch job: only a worker whose last poll named `caps=patch`. A clean spec fits every worker. */
export const capsFit = (w, spec) => spec.patch !== true || (Array.isArray(w.caps) && w.caps.includes('patch'));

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

/**
 * Makes an empty job book. `now` (default Date.now) gives the time in ms; `patchStoreMax` (default
 * PATCH_STORE_MAX) is the most bytes of all kept patches.
 * Gives:
 * - `seen(name, { budget, os, caps })`: notes a worker that asks for work (`caps`: the words of its poll, for
 *   example `['patch']`).
 * - `wait(name, alive)` → `{ promise, drop() }`: the long poll of a worker. The promise gives a job
 *   (`{ id, origin, sha, suite, part, parts, args, os }`) or null. A second wait of the same name ends the
 *   first with null. `drop()` ends it with null; a job that is not handed stays for the next poll.
 *   `alive()` (default always true) is asked before a job is handed; false drops the poll. The waiting
 *   jobs of the worker are tried oldest first; a job whose OS does not fit this poll ends as lost.
 * - `offer(spec)` → `{ state: 'reserved', worker }`, `{ state: 'expired' }` (the id is known and its
 *   reservation ended) or null (no worker free). A worker takes a spec when it has a live poll, its
 *   free cores (budget − the cores of its reserved, waiting and running jobs) are at least
 *   min(need, budget), and its OS fits (`osFits()`: `spec.os` 'any', or a worker that polled with
 *   os=darwin; a spec with no os counts as 'darwin'). The same id again gives the same answer.
 * - `confirm(id)` → 'given' (handed to the waiting poll), 'waiting' (kept for the next poll, at most
 *   60 s) or null (the reservation is gone or unknown, or the job ended as lost because the worker
 *   polled again with an OS that does not fit).
 * - `beat(name, id)` and `done(name, id, body)` → 'ok', 'gone' (lost, cancelled, dropped or another
 *   worker's job) or 'unknown'. A beat or done of a job that is already done gives 'ok' and changes
 *   nothing. A done body is `{ code, output, root, cut }` or `{ refused: '<reason>' }`.
 * - A patch offer (`spec.patch === true`, a run with changes) goes only to a worker with `patch` caps. Its
 *   reservation waits 30 s for the upload, then 20 s for the confirm. `patch(id, { sha256, data })` (data a
 *   Buffer) → 'ok' (kept; the same sha256 again is 'ok' too), 'unknown', 'gone' (the reservation ended),
 *   'conflict' (another sha256), 'bad' (a job with no patch: true) or 'full' (all patches would pass
 *   patchStoreMax). `confirm(id)` of a patch job with no upload gives 'conflict'. The job of the poll gets
 *   `patch: { sha256, bytes }`. `patchBytes(name, id)` → the Buffer for the worker of a running job, 'gone'
 *   or 'unknown'. A job that ends drops its patch at once.
 * - `cancel(id)` → true when the id is known. The job is gone for its worker.
 * - `job(id)` → the job answer `{ state, worker, code?, output?, root?, cut?, reason? }` (a dropped or
 *   cancelled job is 'lost'), or null for an unknown id.
 * - `workers()` → `[{ name, budget, os, polling, held, jobs, seen }]`.
 * - `expire()`: drops reservations with no confirm for 10 s (a patch offer: 30 s with no upload, 20 s after
 *   the upload), loses waiting jobs after 60 s and running jobs with no beat for 30 s, and forgets ended jobs
 *   after 10 min. Every other call runs it first.
 */
export function makeBook({ now = Date.now, patchStoreMax = PATCH_STORE_MAX } = {}) {
  const workers = new Map();
  const jobs = new Map();

  const workerOf = (name) => {
    let w = workers.get(name);
    if (!w) { w = { name, budget: 1, os: '', caps: [], seen: now(), poll: null }; workers.set(name, w); }
    return w;
  };
  /** The bytes of all kept patches. */
  const stored = () => {
    let sum = 0;
    for (const j of jobs.values()) if (j.patchData) sum += j.patchData.length;
    return sum;
  };
  /** The time (ms) that a reservation waits before it is dropped, and the time it counts from. */
  const reserveLimit = (j) => {
    if (j.spec.patch !== true) return [j.at, RESERVE_MS];
    return j.patch === 'sent' ? [j.patchAt, PATCH_CONFIRM_MS] : [j.at, PATCH_RESERVE_MS];
  };
  const heldBy = (name) => {
    let held = 0;
    for (const j of jobs.values()) if (j.worker === name && HOLDS.has(j.state)) held += j.hold;
    return held;
  };
  // an ended job drops its patch at once (the job record stays KEEP_MS)
  const end = (j, state) => { j.state = state; j.endedAt = now(); j.patchData = null; };
  /** Tells if the worker can take the spec: a live poll, min(need, budget) free cores, an OS that fits, and the patch caps for a patch job. */
  const fits = (w, spec) => !!w.poll && w.budget - heldBy(w.name) >= Math.min(spec.need, w.budget) && osFits(w, spec) && capsFit(w, spec);
  const payload = (j) => {
    const { id, origin, sha, suite, part, parts, args } = j.spec;
    const out = { id, origin, sha, suite, part, parts, args, os: j.spec.os ?? 'darwin' };
    if (j.spec.patch === true) out.patch = { sha256: j.patchSha, bytes: j.patchBytes };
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
    if (!osFits(w, j.spec) || !capsFit(w, j.spec)) { end(j, 'lost'); return false; }
    w.poll = null;
    if (!poll.alive()) { poll.resolve(null); return false; }
    j.state = 'run';
    j.beat = now();
    poll.resolve(payload(j));
    return true;
  };

  const expire = () => {
    const t = now();
    for (const [id, j] of jobs) {
      if (j.state === 'reserved') {
        const [from, limit] = reserveLimit(j);
        if (t - from >= limit) end(j, 'dropped');
      }
      else if (j.state === 'waiting' && t - j.at >= WAITING_MS) end(j, 'lost');
      else if (j.state === 'run' && t - j.beat >= BEAT_MS) end(j, 'lost');
      else if (ENDED.has(j.state) && t - j.endedAt >= KEEP_MS) jobs.delete(id);
    }
    for (const [name, w] of workers) {
      if (!w.poll && t - w.seen >= KEEP_MS && heldBy(name) === 0) workers.delete(name);
    }
  };

  return {
    seen(name, { budget, os, caps }) {
      expire();
      const w = workerOf(name);
      w.budget = budget;
      w.os = os;
      w.caps = Array.isArray(caps) ? caps : [];
      w.seen = now();
    },

    wait(name, alive = () => true) {
      expire();
      const w = workerOf(name);
      w.seen = now();
      if (w.poll) { const old = w.poll; w.poll = null; old.resolve(null); }
      let resolve;
      const promise = new Promise((r) => { resolve = r; });
      const poll = { resolve, alive };
      w.poll = poll;
      // a confirmed job that waits for this worker goes out at once, the oldest first; a job that does not
      // fit the OS of this poll ends as lost, and the next one is tried
      const waiting = [...jobs.values()].filter((j) => j.worker === name && j.state === 'waiting').sort((x, y) => x.at - y.at);
      for (const j of waiting) if (w.poll !== poll || hand(j)) break;
      const drop = () => { if (w.poll === poll) { w.poll = null; resolve(null); } };
      return { promise, drop };
    },

    offer(spec) {
      expire();
      const known = jobs.get(spec.id);
      if (known) return HOLDS.has(known.state) ? { state: 'reserved', worker: known.worker } : { state: 'expired' };
      let best = null;
      for (const w of workers.values()) {
        if (!fits(w, spec)) continue;
        const free = w.budget - heldBy(w.name);
        if (!best || free > best.free) best = { w, free, hold: Math.min(spec.need, w.budget) };
      }
      if (!best) return null;
      const j = { id: spec.id, spec, worker: best.w.name, hold: best.hold, state: 'reserved', at: now() };
      if (spec.patch === true) j.patch = 'wait';
      jobs.set(spec.id, j);
      return { state: 'reserved', worker: best.w.name };
    },

    patch(id, { sha256, data }) {
      expire();
      const j = jobs.get(id);
      if (!j) return 'unknown';
      if (j.spec.patch !== true) return 'bad';
      if (ENDED.has(j.state)) return 'gone';
      if (j.patch === 'sent') return j.patchSha === sha256 ? 'ok' : 'conflict';
      if (j.state !== 'reserved') return 'gone';
      if (stored() + data.length > patchStoreMax) return 'full';
      j.patch = 'sent';
      j.patchSha = sha256;
      j.patchBytes = data.length;
      j.patchData = data;
      j.patchAt = now();
      return 'ok';
    },

    patchBytes(name, id) {
      expire();
      const j = jobs.get(id);
      if (!j) return 'unknown';
      if (j.worker !== name || j.state !== 'run' || !j.patchData) return 'gone';
      return j.patchData;
    },

    confirm(id) {
      expire();
      const j = jobs.get(id);
      if (!j || j.state === 'dropped' || j.state === 'cancelled') return null;
      if (j.state === 'reserved' && j.patch === 'wait') return 'conflict';
      if (j.state === 'reserved') {
        if (hand(j)) return 'given';
        // hand() ended the job as lost: the OS of the worker changed after the reservation
        if (j.state === 'lost') return null;
        j.state = 'waiting';
        j.at = now();
        return 'waiting';
      }
      if (j.state === 'waiting') return 'waiting';
      if (j.state === 'lost' && j.beat === undefined) return null;
      return 'given';
    },

    beat(name, id) {
      expire();
      const j = jobs.get(id);
      if (!j) return 'unknown';
      if (j.worker !== name) return 'gone';
      if (j.state === 'done') return 'ok';
      if (j.state !== 'run') return 'gone';
      j.beat = now();
      return 'ok';
    },

    done(name, id, body) {
      expire();
      const j = jobs.get(id);
      if (!j) return 'unknown';
      if (j.worker !== name) return 'gone';
      if (j.state === 'done' || j.state === 'refused') return 'ok';
      if (j.state !== 'run') return 'gone';
      if (typeof body?.refused === 'string') {
        j.reason = body.refused;
        end(j, 'refused');
        return 'ok';
      }
      const { text, cut } = lastBytes(body?.output);
      j.code = Number.isInteger(body?.code) ? body.code : 1;
      j.output = text;
      j.root = typeof body?.root === 'string' ? body.root : '';
      j.cut = (Number.isInteger(body?.cut) && body.cut > 0 ? body.cut : 0) + cut;
      end(j, 'done');
      return 'ok';
    },

    cancel(id) {
      expire();
      const j = jobs.get(id);
      if (!j) return false;
      if (HOLDS.has(j.state)) end(j, 'cancelled');
      return true;
    },

    job(id) {
      expire();
      const j = jobs.get(id);
      if (!j) return null;
      const base = { worker: j.worker };
      if (HOLDS.has(j.state)) return { state: j.state, ...base };
      if (j.state === 'done') return { state: 'done', ...base, code: j.code, output: j.output, root: j.root, cut: j.cut };
      if (j.state === 'refused') return { state: 'refused', ...base, reason: j.reason };
      return { state: 'lost', ...base };
    },

    workers() {
      expire();
      return [...workers.values()].map((w) => ({
        name: w.name, budget: w.budget, os: w.os, polling: !!w.poll, held: heldBy(w.name),
        jobs: [...jobs.values()].filter((j) => j.worker === w.name && HOLDS.has(j.state)).length, seen: w.seen,
      }));
    },

    expire,
  };
}
