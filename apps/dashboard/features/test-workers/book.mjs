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
/** The time (ms) that a queued offer lives after its last offer or read. */
export const QUEUE_MS = 60 * 1000;
/** The time (ms) after its last poll that a worker still counts as known: an offer that no worker can take now is queued. */
export const SEEN_MS = 60 * 1000;
/** The time (ms) that a handed job waits for its receipt (the first beat or a done) before it goes back to the queue. */
export const RECEIPT_MS = 15 * 1000;
/** The most hands of one job with no receipt; after the last one the job is lost with the reason `not received`. */
export const MAX_HANDS = 2;
/** The time (ms) that a held job can go with no read of its wrapper (`confirm()` or `job()`) before it is lost. */
export const READ_MS = 60 * 1000;

const HOLDS = new Set(['reserved', 'waiting', 'handed', 'run']);
const ENDED = new Set(['done', 'lost', 'refused', 'dropped', 'cancelled']);

/**
 * Tells if the OS of the worker's last poll fits the spec: an 'any' spec fits every worker; a 'darwin'
 * spec (also a spec with no os, from a wrapper of plan 1) fits only a worker that polled with os=darwin.
 */
export const osFits = (w, spec) => spec.os === 'any' || w.os === 'darwin';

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
 * Makes an empty job book. Options:
 * - `now` (default Date.now) gives the time in ms.
 * - `stallMs` (default 0 = off): when the time since the last `expire()` is more than `stallMs` (the dashboard
 *   stalled), the book adds that gap to the clocks of the jobs it holds before it judges them, so a stall is not
 *   a dead worker.
 * - `note(event, fields)` (default no-op): gets one call per job event: `handed` `{ id, worker, hands }`,
 *   `received` and `again` `{ id, worker }`, and `lost`, `done`, `refused`, `cancelled`, `dropped`
 *   `{ id, worker, reason, code }`. An error of `note` never changes a job.
 * The job states: `reserved` → `handed` (given to a poll) or `waiting` (kept for the next poll) → `run` (the first
 * beat or a done is the receipt) → `done`, `refused` or `lost`. A handed job with no receipt for 15 s goes back to
 * `waiting` (and to a live poll of its worker at once), at most 2 hands; a late receipt of a `waiting` job that was
 * handed before counts.
 * Gives:
 * - `seen(name, { budget, os })`: notes a worker that asks for work. Its old poll ends with null (a new request of
 *   the worker means it does not read the old one).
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
 * - The match (on each call, and after each call that frees cores or adds a poll) walks the queued
 *   jobs oldest first and reserves each one that a worker can take now: not off, a live poll, free cores
 *   (budget − the cores of its reserved, waiting, handed and running jobs) of at least min(need, budget),
 *   and an OS that fits (`osFits()`: `spec.os` 'any', or a worker that polled with os=darwin; a spec with
 *   no os counts as 'darwin'); of those, the worker with the most free cores. A job that does not fit
 *   stays queued and does not block a later, smaller one. The 10 s confirm window starts at the reservation.
 * - `confirm(id)` → 'given' (handed to the waiting poll), 'waiting' (kept for the next poll, at most
 *   60 s) or null (the reservation is gone or unknown, the id is still queued, or the job ended as lost
 *   because the worker polled again with an OS that does not fit).
 * - `beat(name, id)` and `done(name, id, body)` → 'ok', 'gone' (lost, cancelled, dropped or another
 *   worker's job) or 'unknown'. A beat or done of a job that is already done gives 'ok' and changes
 *   nothing. A done body is `{ code, output, root, cut }` or `{ refused: '<reason>' }`.
 * - `cancel(id)` → true when the id is known. A held job is gone for its worker (reason `cancelled`); a queued
 *   job leaves the queue (reason `cancelled`); an ended job keeps its state and reason.
 * - `job(id)` → the job answer `{ state, worker, code?, output?, root?, cut?, reason? }` (a dropped or
 *   cancelled job is 'lost'; a queued job is `{ state: 'queued' }`, and the read keeps it alive), or null for
 *   an unknown id. A lost answer has the reason: `no beat`, `not received`, `no poll`, `no reader`, `wrong os`,
 *   `cancelled` or `dropped`. A read of a held job marks it as read.
 * - `setOff(names)`: the off workers. `offer()` gives no new job to an off worker, and the match reserves no
 *   queued job for it. A job that was reserved or waiting for it before the switch still goes to it, and a
 *   running job keeps its beat and its done.
 * - `workers()` → `[{ name, os, budget, held, polling, seenAt, off, jobs: [<job id>] }]`, sorted by name. The list
 *   holds a worker that polled in the last 10 min, holds a job, or is off (an off name that never polled has `os`,
 *   `budget` and `seenAt` null). `jobs` are the ids of its reserved, waiting, handed and running jobs.
 * - `liveJobs()` → `[{ id, pid, worker, project, suite, part, parts, state, since }]` of the reserved, waiting,
 *   handed and running jobs (`pid` is the first number of the id, `project` the spec's project or null, `since` the
 *   reservation time). With `workers()` it gives the answer of `GET /api/workers`.
 * - `expire()`: drops reservations with no confirm for 10 s and queued jobs with no offer or read for 60 s,
 *   sends a handed job with no receipt for 15 s back to the queue (lost after 2 hands), loses waiting jobs after
 *   60 s, running jobs with no beat for 30 s and held jobs with no read for 60 s, forgets ended jobs after
 *   10 min, then runs the match. An off worker is never forgotten. Every other call runs it first.
 */
export function makeBook({ now = Date.now, stallMs = 0, note = () => {} } = {}) {
  const workers = new Map();
  const jobs = new Map();
  let off = new Set();
  let last = now();

  /** Calls `note`; its error never stops the book. */
  const say = (event, fields) => {
    try { note(event, fields); } catch { /* a log error changes no job */ }
  };

  const workerOf = (name) => {
    let w = workers.get(name);
    if (!w) { w = { name, budget: 1, os: '', seen: now(), poll: null }; workers.set(name, w); }
    return w;
  };
  const heldBy = (name) => {
    let held = 0;
    for (const j of jobs.values()) if (j.worker === name && HOLDS.has(j.state)) held += j.hold;
    return held;
  };
  /** Ends the job in `state`; the caller sets `j.reason` first. */
  const end = (j, state) => {
    j.state = state;
    j.endedAt = now();
    say(state, { id: j.id, worker: j.worker, reason: j.reason, code: j.code });
  };
  /** Tells if the worker can take the spec: on, a live poll, min(need, budget) free cores, and an OS that fits. */
  const fits = (w, spec) => !off.has(w.name) && !!w.poll && w.budget - heldBy(w.name) >= Math.min(spec.need, w.budget) && osFits(w, spec);
  const payload = (j) => {
    const { id, origin, sha, suite, part, parts, args } = j.spec;
    return { id, origin, sha, suite, part, parts, args, os: j.spec.os ?? 'darwin' };
  };
  /**
   * Hands the job to the worker's poll when it has a live one. Gives true when handed. When the OS of
   * the worker's last poll does not fit the job (it polled again with another OS after the reservation),
   * the job ends as lost (its cores are free, the wrapper puts the part in its line again) and the poll
   * stays for the next job.
   */
  const hand = (j) => {
    const w = workers.get(j.worker);
    const poll = w?.poll;
    if (!poll) return false;
    if (!osFits(w, j.spec)) { j.reason = 'wrong os'; end(j, 'lost'); return false; }
    w.poll = null;
    if (!poll.alive()) { poll.resolve(null); return false; }
    j.state = 'handed';
    j.handedAt = now();
    j.hands = (j.hands || 0) + 1;
    j.beat = now();
    poll.resolve(payload(j));
    say('handed', { id: j.id, worker: j.worker, hands: j.hands });
    return true;
  };
  /** Ends the open poll of the worker `name` with null. */
  const endPoll = (name) => {
    const w = workers.get(name);
    if (w?.poll) { const old = w.poll; w.poll = null; old.resolve(null); }
  };
  /** Tells if a beat or done of the job's worker is its receipt: a handed job, or a waiting job that was handed before. */
  const receivable = (j) => j.state === 'handed' || (j.state === 'waiting' && (j.hands || 0) >= 1);

  /** The free worker for the spec now: the one with the most free cores that fits(), or null. */
  const bestFor = (spec) => {
    let best = null;
    for (const w of workers.values()) {
      if (!fits(w, spec)) continue;
      const free = w.budget - heldBy(w.name);
      if (!best || free > best.free) best = { w, free, hold: Math.min(spec.need, w.budget) };
    }
    return best;
  };
  /**
   * Reserves the queued jobs that a worker can take now, oldest first (the insertion order of the job
   * map). A job that does not fit stays queued, and the walk goes on. The confirm window starts here.
   */
  const match = () => {
    for (const j of jobs.values()) {
      if (j.state !== 'queued') continue;
      const best = bestFor(j.spec);
      if (!best) continue;
      j.state = 'reserved';
      j.worker = best.w.name;
      j.hold = best.hold;
      j.at = now();
      j.since = j.at;
    }
  };
  /** Tells if a worker that is not off and whose OS fits the spec has a poll now or was seen in the last SEEN_MS. */
  const known = (spec) => {
    const t = now();
    for (const w of workers.values()) if (!off.has(w.name) && (w.poll || t - w.seen < SEEN_MS) && osFits(w, spec)) return true;
    return false;
  };

  const expire = () => {
    const t = now();
    if (stallMs > 0 && t - last > stallMs) {
      // the dashboard stalled: the gap is no time of the jobs
      const gap = t - last;
      for (const j of jobs.values()) {
        // a queued entry keeps its place: the stall is no time without a read
        if (j.state === 'queued') { j.alive += gap; continue; }
        if (!HOLDS.has(j.state)) continue;
        if (j.state === 'reserved' || j.state === 'waiting') j.at += gap;
        if (j.state === 'handed' || j.state === 'run') { j.handedAt += gap; j.beat += gap; }
        if (j.read !== undefined) j.read += gap;
      }
    }
    last = t;
    for (const [id, j] of jobs) {
      if (j.state === 'reserved' && t - j.at >= RESERVE_MS) { j.reason = 'dropped'; end(j, 'dropped'); }
      else if (j.state === 'queued' && t - j.alive >= QUEUE_MS) { j.reason = 'dropped'; end(j, 'dropped'); }
      else if (j.state === 'handed' && t - j.handedAt >= RECEIPT_MS) {
        if (j.hands < MAX_HANDS) {
          j.state = 'waiting';
          j.at = t;
          say('again', { id: j.id, worker: j.worker });
          hand(j);
        } else {
          j.reason = 'not received';
          end(j, 'lost');
        }
      } else if (j.state === 'waiting' && t - j.at >= WAITING_MS) { j.reason = 'no poll'; end(j, 'lost'); }
      else if (j.state === 'run' && t - j.beat >= BEAT_MS) { j.reason = 'no beat'; end(j, 'lost'); }
      else if (ENDED.has(j.state) && t - j.endedAt >= KEEP_MS) jobs.delete(id);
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
    seen(name, { budget, os }) {
      endPoll(name);
      expire();
      const w = workerOf(name);
      w.budget = budget;
      w.os = os;
      w.seen = now();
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
      const drop = () => { if (w.poll === poll) { w.poll = null; resolve(null); } };
      return { promise, drop };
    },

    offer(spec) {
      expire();
      const had = jobs.get(spec.id);
      if (had) {
        if (HOLDS.has(had.state)) return { state: 'reserved', worker: had.worker };
        if (had.state === 'queued') { had.alive = now(); return { state: 'queued' }; }
        return { state: 'expired' };
      }
      if (!known(spec)) return null;
      // the end of the queue: an older queued job that fits takes the cores first
      const j = { id: spec.id, spec, state: 'queued', alive: now() };
      jobs.set(spec.id, j);
      match();
      return j.state === 'reserved' ? { state: 'reserved', worker: j.worker } : { state: 'queued' };
    },

    confirm(id) {
      expire();
      const j = jobs.get(id);
      if (!j || j.state === 'dropped' || j.state === 'cancelled' || j.state === 'queued') return null;
      if (j.state === 'reserved') {
        j.read = now();
        if (hand(j)) return 'given';
        // hand() ended the job as lost: the OS of the worker changed after the reservation
        if (j.state === 'lost') return null;
        j.state = 'waiting';
        j.at = now();
        return 'waiting';
      }
      if (HOLDS.has(j.state)) j.read = now();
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
      if (receivable(j)) {
        j.state = 'run';
        j.beat = now();
        say('received', { id: j.id, worker: j.worker });
        return 'ok';
      }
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
      // a done is a receipt too: a refusal can come before a beat that failed
      if (j.state !== 'run' && !receivable(j)) return 'gone';
      if (typeof body?.refused === 'string') {
        j.reason = body.refused;
        end(j, 'refused');
        match();
        return 'ok';
      }
      const { text, cut } = lastBytes(body?.output);
      j.code = Number.isInteger(body?.code) ? body.code : 1;
      j.output = text;
      j.root = typeof body?.root === 'string' ? body.root : '';
      j.cut = (Number.isInteger(body?.cut) && body.cut > 0 ? body.cut : 0) + cut;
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
      if (HOLDS.has(j.state)) { j.read = now(); return { state: j.state, ...base }; }
      if (j.state === 'done') return { state: 'done', ...base, code: j.code, output: j.output, root: j.root, cut: j.cut };
      if (j.state === 'refused') return { state: 'refused', ...base, reason: j.reason };
      return j.reason ? { state: 'lost', ...base, reason: j.reason } : { state: 'lost', ...base };
    },

    setOff(names) {
      off = new Set(Array.isArray(names) ? names : []);
    },

    workers() {
      expire();
      const idsOf = (name) => [...jobs.values()].filter((j) => j.worker === name && HOLDS.has(j.state)).map((j) => j.id);
      const list = [...workers.values()].map((w) => ({
        name: w.name, os: w.os, budget: w.budget, held: heldBy(w.name), polling: !!w.poll,
        seenAt: w.seen, off: off.has(w.name), jobs: idsOf(w.name),
      }));
      for (const name of off) {
        if (!workers.has(name)) list.push({ name, os: null, budget: null, held: 0, polling: false, seenAt: null, off: true, jobs: [] });
      }
      return list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    },

    liveJobs() {
      expire();
      return [...jobs.values()].filter((j) => HOLDS.has(j.state)).map((j) => ({
        id: j.id, pid: Number(j.id.split('-')[0]), worker: j.worker, project: j.spec.project ?? null,
        suite: j.spec.suite, part: j.spec.part, parts: j.spec.parts, state: j.state, since: j.since,
      }));
    },

    expire,
  };
}
