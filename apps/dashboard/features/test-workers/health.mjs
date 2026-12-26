// The health check of the test workers: which worker needs the owner (switched off, not running, or it refuses the tests
// of a project), and the one Telegram card and Mac notification for it. Guide: docs/plans-dashboard.md, "Worker alarms".
import path from 'node:path';
import { redactFull } from '../../core/watch.mjs';
import { NAME_RE } from './worker-port.mjs';
import { HERE_NAME, SEEN_MS } from './book.mjs';

/** How long (ms) a problem can fix itself before it rings. A lost worker had no contact for SEEN_MS before that. */
export const GRACE_MS = 2 * 60 * 1000;
/** A gap (ms) between two checks that is longer than this is a sleep of this computer: it is no grace time. */
export const GAP_MS = 30 * 1000;
/** How long (ms) a refusal with no newer refusal and no good run counts as a problem. */
export const REFUSED_MS = 24 * 60 * 60 * 1000;
/** The refusals that come from the worker computer, not from the commit or the options of the run. */
export const WORKER_REFUSALS = ['setup failed', 'install failed', 'submodules failed', 'origin not allowed'];
/** The file of the known workers in `ctx.CENTRAL`: `{"workers": {"<name>": <problem or null>}}`. */
export const HEALTH_FILE = 'test-workers-health.json';
const DETAIL_MAX = 200;

/** Tells if the worker row `w` of `book.workers()` has contact at the time `now`: a poll, a running job, or seen in the last SEEN_MS. */
export const contact = (w, now) => !!w && (w.polling || w.held > 0 || (w.seenAt != null && now - w.seenAt <= SEEN_MS));

/** Gives the problem that the worker row `w` (or undefined) has at the time `now`, or null. `prev` is its problem of the last check. */
function problemOf(w, prev, now) {
  if (w?.off) return { kind: 'off', since: now };
  // a worker that updates sends no poll until it started again
  if (w?.updating && now - w.seenAt < 3 * GRACE_MS) return null;
  if (!contact(w, now)) return { kind: 'lost', since: w?.seenAt ?? null };
  const okAt = (project) => w.okAt?.[project ?? ''] ?? 0;
  const r = w.refused && WORKER_REFUSALS.includes(w.refused.reason) ? w.refused : null;
  // the problem of the last check stays until a good run of the same project, also when another project was refused since
  if (prev?.kind === 'refused') {
    const at = r && r.project === prev.project ? Math.max(r.at, prev.at) : prev.at;
    if (okAt(prev.project) < at && now - at < REFUSED_MS) return { ...prev, at };
  }
  if (!r || okAt(r.project) >= r.at || now - r.at >= REFUSED_MS) return null;
  const text = String(r.detail?.text || '').trim().split('\n').pop().slice(0, DETAIL_MAX);
  return { kind: 'refused', since: r.at, at: r.at, project: r.project ?? null, reason: r.reason, step: r.detail?.step ?? null, text: redactFull(text) };
}

const same = (a, b) => !!a && !!b && a.kind === b.kind && (a.project ?? null) === (b.project ?? null);

/**
 * One check. `known` is a Map of worker name → problem or null (the last check), `rows` the answer of `book.workers()`.
 * A row joins `known` when it has contact, a place in the owner's order, or is off; it leaves only by a remove.
 * `gap` is the time (ms) since the last check, and `canRing` false keeps a due problem for a later check.
 * Gives `{ known, ring, back }`: `ring` has the names whose problem is older than GRACE_MS and did not ring yet, and
 * `back` the names whose problem rang and is over.
 * Example: `mini` has no contact for 60 s → a `lost` problem; 2 min later → `ring: ['mini']`; it polls again → `back: ['mini']`.
 */
export function healthStep(known, rows, now, { gap = 0, canRing = true } = {}) {
  const byName = new Map(rows.filter((w) => w.name !== HERE_NAME).map((w) => [w.name, w]));
  const names = new Set(known.keys());
  for (const [name, w] of byName) if (contact(w, now) || w.off || w.rank != null) names.add(name);
  const next = new Map(), ring = [], back = [];
  for (const name of names) {
    const last = known.get(name) ?? null;
    const row = byName.get(name);
    // a refusal waits under a lost problem: a worker that connects again (for example after a restart) still has it
    const prev = last?.kind === 'lost' && last.under && contact(row, now) ? last.under : last;
    const p = problemOf(row, prev, now);
    if (!p) {
      if (prev?.rung) back.push(name);
      next.set(name, null);
      continue;
    }
    const bad = same(prev, p)
      ? { ...p, since: prev.since, ringAt: prev.ringAt + (gap > GAP_MS && !prev.rung ? gap : 0), rung: prev.rung }
      : { ...p, ringAt: now + GRACE_MS, rung: false };
    const under = p.kind === 'lost' ? (prev?.kind === 'refused' ? prev : prev?.under) : null;
    if (under) bad.under = under;
    if (!bad.rung && canRing && now >= bad.ringAt) { bad.rung = true; ring.push(name); }
    next.set(name, bad);
  }
  return { known: next, ring, back };
}

const clock = (ms) => new Date(ms).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/** Gives the `{ title, text }` of the problem `p` of the worker `name`, for the card, the Telegram message and the notification. */
export function problemText(name, p) {
  if (p.kind === 'off') return { title: `Test worker ${name} is switched off`, text: 'It gets no test runs. Turn it on in Settings, "Test workers".' };
  if (p.kind === 'lost') {
    return { title: `Test worker ${name} is not running`,
      text: (p.since == null ? 'It has no contact with this dashboard.' : `No contact since ${clock(p.since)}.`) + ' Check that the computer is on, then start the worker again on it.' };
  }
  return { title: `Test worker ${name} cannot run tests of ${p.project || 'a project'}`,
    text: p.reason + (p.step && p.step !== 'wait' ? ` at ${p.step}` : '') + (p.text ? `: ${p.text}` : '') + '. These tests run on this Mac until it is fixed.' };
}

/**
 * Makes the health check of the worker port from the server context `ctx` and the `book`. The known workers and their
 * problems are in `<CENTRAL>/test-workers-health.json`, so a restart forgets no lost worker and rings no problem twice.
 * - `tick()`: one check. Only the dashboard with the watcher lock rings: the file first, then one Telegram card and one
 *   Mac notification per problem, and one Telegram card when a problem that rang is over.
 * - `problems()`: the problems older than GRACE_MS, as `[{ name, kind, since, at, title, text }]`: `since` is the first
 *   time and `at` the last refusal (null for the other kinds).
 * - `dismiss(name)`: the owner says that the refusal of a worker is fixed. The problem goes with no message, and a newer
 *   refusal is a new problem. Gives false when the worker has no refusal.
 * - `missing(rows)`: the known names that `rows` does not have (the book forgets a worker after 10 min).
 * - `forget(name)`: removes a worker from the known ones.
 */
export function makeHealth(ctx, book, { now = Date.now, log = console.log } = {}) {
  const file = path.join(ctx.CENTRAL, HEALTH_FILE);
  const saved = ctx.loadJson(file, null)?.workers;
  const start = now();
  // the grace time starts again after a restart: the workers need some seconds to connect
  let known = new Map(Object.entries(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {})
    .filter(([n]) => NAME_RE.test(n))
    .map(([n, p]) => [n, p && typeof p === 'object' && ['off', 'lost', 'refused'].includes(p.kind) ? { ...p, rung: p.rung === true, ringAt: p.rung ? p.ringAt : start + GRACE_MS } : null]));
  let last = start;
  let text = JSON.stringify([...known]);
  let failed = false;
  // name → { project, at }: the last refusal that the owner cleared. The book still has it until the worker runs a job
  // or the dashboard restarts, and then it must not come back.
  const cleared = new Map();
  const rowsNow = () => book.workers().map((w) => {
    const c = cleared.get(w.name);
    return c && w.refused && (w.refused.project ?? null) === c.project && w.refused.at <= c.at ? { ...w, refused: null } : w;
  });
  const save = () => {
    const t = JSON.stringify([...known]);
    if (t === text) return;
    try {
      ctx.writeJsonFile(file, { workers: Object.fromEntries(known) });
      text = t; failed = false;
    } catch {
      if (!failed) log('test workers: the health file could not be written');
      failed = true;
    }
  };
  const telegram = (card) => { try { ctx.telegramNow()?.onWorker(card); } catch (e) { log('test workers: telegram: ' + redactFull(String(e?.message || e))); } };
  return {
    tick() {
      const t = now();
      const r = healthStep(known, rowsNow(), t, { gap: t - last, canRing: ctx.holdsLock() });
      last = t;
      known = r.known;
      save();
      for (const name of r.ring) {
        const p = problemText(name, known.get(name));
        telegram(p.title + '\n' + p.text);
        const proj = { name: 'test-workers' };   // a worker belongs to no project, so no mute applies
        try { ctx.notifyMac(proj, { title: p.title, subtitle: 'needs you', message: p.text }, '', { group: 'plans-worker-' + name }); }
        catch (e) { log('test workers: notification: ' + redactFull(String(e?.message || e))); }
      }
      for (const name of r.back) telegram(`Test worker ${name} is OK again\nYou do not need to do anything.`);
    },
    problems() {
      const t = now();
      const due = (p) => (p && (p.rung || t >= p.ringAt) ? p : null);
      return [...known].map(([name, p]) => [name, due(p) ?? due(p?.under)]).filter(([, p]) => p)
        .map(([name, p]) => ({ name, kind: p.kind, since: p.since, at: p.at ?? null, ...problemText(name, p) }));
    },
    missing: (rows) => [...known.keys()].filter((n) => !rows.some((w) => w.name === n)),
    dismiss(name) {
      const p = known.get(name);
      const r = p?.kind === 'refused' ? p : p?.under;
      if (!r) return false;
      cleared.set(name, { project: r.project ?? null, at: now() });
      const { under, ...rest } = p;
      known.set(name, r === p ? null : rest);
      save();
      return true;
    },
    forget(name) { known.delete(name); save(); },
  };
}
