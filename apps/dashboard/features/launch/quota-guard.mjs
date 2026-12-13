// The quota guard of the launch feature: it holds new runs while the Claude usage is near its limit, moves the
// Codex steps to Claude while the Codex usage is near its limit, and tells the conductors and the owner once per crossing.
// Guide: docs/plans-dashboard.md, "Launch queue". Pure helpers: ../../core/launch-gate.mjs, ../../engines.mjs.
import path from 'node:path';
import { quotaHold, codexHold, quotaNote } from '../../core/launch-gate.mjs';
import { codexNearWindow, CODEX_NEAR_PCT } from '../../engines.mjs';
import { redact } from '../../core/watch.mjs';

/** The default limit (%) of the Claude and the Codex usage (launch-gate.json `quotaPct`, ⚙ Settings): the Codex limit of engines.mjs. */
export const DEFAULT_QUOTA_PCT = CODEX_NEAR_PCT;
/** A Claude reading older than this (ms) does not hold the gate: the gate must not stay shut on a value it cannot check again. */
export const QUOTA_MAX_AGE_MS = 2 * 60 * 60 * 1000;
/** A watcher event comes only from a reading that is not older than this (ms). */
export const QUOTA_EVENT_AGE_MS = 10 * 60 * 1000;
/** The words of each window name in the notification subtitle and the event lines. */
export const QUOTA_LABEL = { seven_day: 'weekly', five_hour: '5-hour' };
/** The pseudo project of the quota notification: the parentheses cannot occur in a registry name, so it is never muted. */
export const QUOTA_PROJ = { name: '(quota)' };

/**
 * Makes the quota guard from the server context `ctx` and the path of launch-gate.json (`gateFile`).
 * Gives `{ QUOTA_FILE, loadQuotaPct, quotaHoldNow, codexHoldNow, quotaWatch }`:
 * - `loadQuotaPct()`: the limit, an integer 50–100 from `gateFile`, else DEFAULT_QUOTA_PCT.
 * - `quotaHoldNow()`: the Claude hold of the gate now (`quotaHold()`), or null.
 * - `codexHoldNow(reading?)`: the Codex hold now (`codexHold()`), or null; a read that throws gives null. `reading` is a
 *   `usageCodex()` result that the caller read already (so the session files are read once), else it reads them.
 * - `quotaWatch(projects)`: one watcher step. It saves the held windows in quota-guard.json, sends one `quota-hold`
 *   or `quota-open` event to the first project of each group, and one notification for a `quota-hold`.
 *   It runs only in the server that holds the watcher lock (the writes call `ctx.fence()`).
 */
export function quotaGuard(ctx, gateFile) {
  const QUOTA_FILE = path.join(ctx.CENTRAL, 'quota-guard.json');

  const loadQuotaPct = () => {
    const n = (ctx.loadJson(gateFile, null) || {}).quotaPct;
    return Number.isInteger(n) && n >= 50 && n <= 100 ? n : DEFAULT_QUOTA_PCT;
  };
  const quotaHoldNow = () => {
    try {
      return quotaHold({ windows: ctx.usageNow().usageClaude().windows, limitPct: loadQuotaPct(), now: Date.now(), maxAgeMs: QUOTA_MAX_AGE_MS });
    } catch (e) {
      console.log('quota: claude usage not read: ' + redact(e.message || e));
      return null;
    }
  };
  const codexUsed = () => Object.values(ctx.enginesNow().load()).includes('codex');
  const codexHoldNow = (reading) => {
    try {
      return codexHold({ win: codexNearWindow(reading || ctx.usageNow().usageCodex(), Date.now(), loadQuotaPct()), codexUsed: codexUsed() });
    } catch (e) {
      console.log('quota: codex usage not read: ' + redact(e.message || e));
      return null;
    }
  };
  /** Reads quota-guard.json: `{ claude, codex }`, each a window name or null; a missing or bad file gives both null. */
  const loadFile = () => {
    const o = ctx.loadJson(QUOTA_FILE, null);
    const name = (v) => (typeof v === 'string' && v ? v : null);
    return o && typeof o === 'object' ? { claude: name(o.claude), codex: name(o.codex) } : { claude: null, codex: null };
  };
  // the first project of each group, in registry order: one event per group, as the triage step picks one voice per repo
  const voices = (projects) => {
    const seen = new Set(), out = [];
    for (const p of projects || []) if (p && p.group && !seen.has(p.group)) { seen.add(p.group); out.push(p); }
    return out;
  };
  // saves the state first, then the events, then the notification: at most once (a crash loses an event, never repeats one)
  const deliver = (projects, file, key, next, event, note) => {
    ctx.fence();
    file[key] = next;
    ctx.writeJsonFile(QUOTA_FILE, { ...file });
    for (const p of voices(projects)) ctx.addEvents(p, [event]);
    if (note) {
      const proj = QUOTA_PROJ;
      ctx.notifyMac(proj, note.parts, '', { group: note.group });
    }
  };

  const quotaWatch = async (projects) => {
    await ctx.usageNow().usageClaudeRefresh();
    const { windows: wins, apiAt } = ctx.usageNow().usageClaude();
    const now = Date.now(), limit = loadQuotaPct();
    // a future time is no fresh reading (a clock change or a bad file)
    const fresh = (at) => typeof at === 'number' && now - at <= QUOTA_EVENT_AGE_MS && at <= now + 60000;
    const file = loadFile();

    // ---- Claude: the events follow the gate (quotaHoldNow, 2-hour age) ----
    const hold = quotaHoldNow();
    const saved = file.claude;
    let next;
    if (hold) next = fresh(hold.at) ? hold.window : saved;
    else if (saved) {
      const w = (wins || []).find((x) => x.name === saved);
      // known low: past its reset, a fresh reading below the limit, or removed by a fresh OK API replace
      next = (w && (w.reset || (fresh(w.at) && w.pct < limit))) || (!w && fresh(apiAt)) ? null : saved;
    } else next = null;
    if (next !== saved) {
      if (next) {
        deliver(projects, file, 'claude', next,
          { type: 'quota-hold', engine: 'claude', window: hold.window, pct: hold.pct, resetsAt: hold.resetsAt, limit },
          { parts: { title: 'Claude quota', subtitle: QUOTA_LABEL[hold.window] || hold.window, message: quotaNote(hold) }, group: 'plans-quota' });
      } else {
        deliver(projects, file, 'claude', null, { type: 'quota-open', engine: 'claude', window: saved }, null);
      }
    }

    // ---- Codex: the steps move to Claude, the launch goes on ----
    let used, reading, cw;
    try { used = codexUsed(); reading = ctx.usageNow().usageCodex(); cw = reading.windows || []; } catch (e) {
      console.log('quota: codex usage not read: ' + redact(e.message || e));
      return;
    }
    const savedC = file.codex;
    if (!used) {
      // the Codex limit no longer touches a run: clear the saved window with no event
      if (savedC) { ctx.fence(); file.codex = null; ctx.writeJsonFile(QUOTA_FILE, { ...file }); }
      return;
    }
    const ch = codexHoldNow(reading);
    let nextC;
    if (ch) nextC = fresh(ch.at) ? ch.window : savedC;
    else if (savedC) {
      const w = cw.find((x) => x.name === savedC);
      // a missing Codex window is not known low: the Codex reading has no apiAt. The Codex reading changes only when
      // Codex runs, and the held steps run on Claude, so a reading below the limit counts at any age (a raised limit)
      nextC = w && (w.reset || (typeof w.pct === 'number' && w.pct < limit)) ? null : savedC;
    } else nextC = null;
    if (nextC === savedC) return;
    if (nextC) {
      deliver(projects, file, 'codex', nextC,
        { type: 'quota-hold', engine: 'codex', window: ch.window, pct: ch.pct, resetsAt: ch.resetsAt, limit },
        { parts: { title: 'Codex quota', subtitle: QUOTA_LABEL[ch.window] || ch.window, message: quotaNote(ch) }, group: 'plans-quota-codex' });
    } else {
      deliver(projects, file, 'codex', null, { type: 'quota-open', engine: 'codex', window: savedC }, null);
    }
  };

  return { QUOTA_FILE, loadQuotaPct, quotaHoldNow, codexHoldNow, quotaWatch };
}
