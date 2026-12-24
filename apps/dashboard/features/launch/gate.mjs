// The launch gate of the whole computer: the run limit, the last start, the count of the live runs of all projects and
// the check that lets a plan start now, with the slot shares of the groups.
// Pure helpers: ../../core/launch-gate.mjs, ../../core/watch.mjs, ../../core/env.mjs, ./group-share.js.
// Guide: docs/plans-dashboard.md, "Launch queue".
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runningCount, redact } from '../../core/watch.mjs';
import { envMs } from '../../core/env.mjs';
import { gateCheck } from '../../core/launch-gate.mjs';
import { nextHolds, rowReady, shareBlock, shareSlots, shareText } from './group-share.js';

/**
 * Makes the launch gate of one server from the server context `ctx`. `gateFile` is the path of launch-gate.json,
 * `quota` is the usage hold (quota-guard.mjs), `pause` is the store of ⏸ Pause all (pause-store.mjs), `shares` is the
 * store of the slot shares (share-store.mjs), and `readQueue()` gives every plan in the launch line. The module keeps
 * the due auto-resumes and the hold times of the slot shares. Gives an object with these keys:
 * - `loadGate()`, `saveGate({ maxRuns, quotaPct })`: read and write the run limit.
 * - `noteStart()`: writes "now" as the last start; `loadLast()`: reads the time of the last start.
 * - `testHoldNow()`: the text of the test hold (DASH_GATE_HOLD_FILE), or null.
 * - `gateNow(projects)`: checks the gate now; `lastGate()`: the result of the last gate check, or null.
 * - `testGateDelay()`: the test wait after an open gate (DASH_TEST_TICK only).
 * - `noteDue(key, due)`: the watcher tells that the auto-resume of the plan `key` is due, or not due any more.
 * - `noteOriginHeld(key, held)`: the watcher tells that the origin copy of the plan `key` holds its start, or not any more.
 *   `isOriginHeld(key)`: true while the plan has that mark.
 * - `shareWait(gate, group, key, order)`: why the plan `key` of `group` must wait for another group, or null.
 * - `groupRanks(projects)`: a Map of group -> its place in the group order.
 */
export function launchGate(ctx, { gateFile, quota, pause, shares, readQueue }) {
  const LAST_FILE = path.join(ctx.CENTRAL, 'launch-last.json');
  const DEFAULT_MAX_RUNS = 6;                // runs at the same time on the computer, all projects (⚙ Settings)
  const CRASH_FREE_MS = 60 * 1000;           // the launch gate: a "running" report with no process stops counting after this

  /** The cap of runs at the same time on the computer: an integer 1–50 from launch-gate.json, else 6. */
  const loadGate = () => {
    const n = (ctx.loadJson(gateFile, null) || {}).maxRuns;
    return Number.isInteger(n) && n >= 1 && n <= 50 ? n : DEFAULT_MAX_RUNS;
  };
  /** Writes launch-gate.json; a key that is not given keeps its current value. */
  const saveGate = ({ maxRuns, quotaPct }) =>
    ctx.writeJsonFile(gateFile, { maxRuns: maxRuns ?? loadGate(), quotaPct: quotaPct ?? quota.loadQuotaPct() });
  /** The time (ms) of the last start in any server, from launch-last.json; 0 when none. */
  const loadLast = () => {
    const v = (ctx.loadJson(LAST_FILE, null) || {}).at;
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  };
  /** Writes "now" as the last start. Every start calls it: the line, the watcher, a resume, a generic launcher (D3). */
  const noteStart = () => {
    try { ctx.writeJsonFile(LAST_FILE, { at: Date.now() }); }
    catch (e) { console.log('launch queue: cannot write the last start: ' + redact(e.message || e)); }
  };

  /**
   * Reads the test hold of the DASH_GATE_HOLD_FILE test hook: the `hold` text of that JSON file, or null.
   * With no hook, no file or no `hold` text, the result is null and the hook does not close the gate.
   */
  const testHoldNow = () => {
    const f = process.env.DASH_GATE_HOLD_FILE;
    if (!f) return null;
    try { const h = JSON.parse(readFileSync(f, 'utf8')).hold; return typeof h === 'string' && h ? h : null; }
    catch { return null; }
  };
  /**
   * Counts the runs of all `projects`: the running plans, the live runs of plans already moved to done/,
   * and the starts marked in the launch line in the last PENDING_MS that no plan row shows yet.
   * Puts the rows of each project in `rowsBy` (project name -> rows of listPlans()), and adds one
   * `{ name, plansMs, liveMs }` per project to `times` (the time of its listPlans() call, and of its archived live checks).
   * `usedBy` (an object with no prototype) gets the same counts per group; `''` is for the projects with no group.
   * Cost per project: one listPlans(), with one shared `ps` read for its active plans, and one more shared `ps` read for
   * the live checks of its plans in done/. These checks must start together: calls of pipelineLive() that come one after
   * the other each start their own `ps`. It runs only while the line is not empty, at a watcher start, and on
   * GET /api/launch-gate?check=1. A slow check writes the `launch gate: slow check` log line (gateNow()).
   */
  const globalRunning = async (projects, rowsBy, times, usedBy) => {
    let n = 0;
    const count = (p, runs) => { const g = p?.group || ''; n += runs; usedBy[g] = (usedBy[g] || 0) + runs; };
    for (const p of projects) {
      const t0 = performance.now();
      const rows = await ctx.listPlans(p);
      const t1 = performance.now();
      rowsBy.set(p.name, rows);
      // a live process counts for as long as it runs; a "running" report with no process (a run that died with
      // its launcher, for example in a reboot) holds its place only CRASH_FREE_MS after its last write, not STALE_RUN_MS
      count(p, runningCount(rows.filter((x) => !x.archived), Date.now(), CRASH_FREE_MS));
      const done = rows.filter((r) => r.archived && (!p.hasPipeline || r.worktree));
      const live = await Promise.all(done.map((r) => (p.hasPipeline ? ctx.pipelineLive(p, r.slug) : ctx.genericRunInfo(p, r.slug).live)));
      count(p, live.filter(Boolean).length);
      times.push({ name: p.name, plansMs: Math.round(t1 - t0), liveMs: Math.round(performance.now() - t1) });
    }
    // a start marked in the line (D9) that its plan does not show yet: a launcher still in its preflight after a
    // server stop. It counts for PENDING_MS only, so a mark of a launch that died cannot hold the gate for ever.
    let line = [];
    try { line = readQueue(); } catch {}
    for (const it of line) {
      if (it.startedAt == null || Date.now() - it.startedAt >= ctx.PENDING_MS) continue;
      const row = (rowsBy.get(it.project) || []).find((r) => r.slug === it.slug && !r.archived);
      if (!row || (runningCount([row], Date.now(), ctx.STALE_RUN_MS) === 0 && !row.worktree)) count(projects.find((p) => p.name === it.project), 1);
    }
    return n;
  };
  // the plans whose auto-resume after a usage limit is due now, from the last watcher tick that reached them (noteDue())
  const dueResumes = new Set();
  /** Tells that the auto-resume of the plan `key` is due (`due` true) or not due any more. No other code knows the due time. */
  const noteDue = (key, due) => { if (due) dueResumes.add(key); else dueResumes.delete(key); };
  // the plans that the watcher holds because of their origin copy, from the last watcher tick that checked them
  const originHeld = new Set();
  /** Tells that the origin copy of the plan `key` holds its start (`held` true) or not any more. The plan row has no field for it. */
  const noteOriginHeld = (key, held) => { if (held) originHeld.add(key); else originHeld.delete(key); };
  /** Tells if the plan `key` has the mark of noteOriginHeld(). */
  const isOriginHeld = (key) => originHeld.has(key);
  /**
   * Gives the share picture of one check: the groups in their order, the slots, the used slots (`usedBy`) and the ready
   * plans of each group, and `paused`: the keys of the runs that Resume all starts again (a held plan is not in it).
   */
  const sharePicture = (projects, rowsBy, usedBy, maxRuns) => {
    const groups = shares.list(projects), paused = new Set(), ready = Object.create(null);
    // an archived row has no `hold` field, so the hold comes from plan-meta.json
    for (const { project, slug } of pause.load().runs) {
      const p = projects.find((x) => x.name === project);
      if (p && !ctx.loadMeta(p)[slug]?.hold) paused.add(project + '/' + slug);
    }
    for (const g of groups) ready[g.group] = [];
    for (const p of projects) {
      if (!p.hasPipeline) continue;
      for (const row of rowsBy.get(p.name) || []) if (rowReady(row, { paused, due: dueResumes, originHeld })) ready[p.group || ''].push(row.key);
    }
    return { groups, slots: shareSlots(groups, maxRuns), running: usedBy, paused, ready };
  };
  // the time that each group has its turn with no start (nextHolds()), written by the newest check only
  let shareHolds = null;
  // the result of the last gate check in this server, for the reason in a queued row
  let lastGate = null;
  // the number of the newest gate check that started, and of the check that wrote lastGate
  let gateSeq = 0, lastGateSeq = 0;
  /**
   * Checks the gate now: `{ open, reason, running, maxRuns, lastStartAt, quota, share, rowsBy }`.
   * `share` is the picture for `shareWait()`: `{ groups, slots, running, paused, ready, skip }`.
   * It reads the Claude usage again first (the usage API at most once a minute), so `quota` is the Claude usage hold
   * (`quotaHold()`) or null; a hold closes the gate before every other check. `usageMs` is the time of the usage read.
   * `lastStartAt` is read first, so a start in any server during the awaits shows
   * as a changed value later.
   * The result goes into lastGate only when no check that started later wrote lastGate first,
   * so a slow old check never replaces a newer result.
   */
  const gateNow = async (projects) => {
    const seq = ++gateSeq;
    const start = performance.now();
    const lastStartAt = loadLast();
    const rowsBy = new Map();
    const times = [], usedBy = Object.create(null);
    const running = await globalRunning(projects, rowsBy, times, usedBy);
    const tm = performance.now();
    await ctx.usageNow().usageClaudeRefresh();
    const usageMs = Math.round(performance.now() - tm);
    const maxRuns = loadGate();
    const q = quota.quotaHoldNow();
    const paused = pause.reason();
    const g = gateCheck({ paused, running, maxRuns, testHold: testHoldNow(), lastStartAt, gapMs: ctx.GAP_MS, now: Date.now(), quota: q });
    const picture = sharePicture(projects, rowsBy, usedBy, maxRuns);
    const turns = nextHolds(shareHolds, picture, { open: g.open, now: Date.now(), holdMs: envMs('DASH_SHARE_HOLD_MS', 300000, 86400000) });
    const result = { ...g, running, maxRuns, lastStartAt, quota: q, paused, share: { ...picture, skip: turns.skip }, at: Date.now() };
    if (seq > lastGateSeq) { lastGate = result; lastGateSeq = seq; shareHolds = turns.holds; }
    const total = Math.round(performance.now() - start);
    if (total >= envMs('DASH_GATE_SLOW_MS', 5000, 600000)) console.log(slowGateLine(total, usageMs, times));
    return { ...result, rowsBy };
  };
  /**
   * Gives the log line of a slow gate check: the total time, the time of the usage read, and the 3 slowest projects
   * (by plansMs + liveMs). The short parts come first, so the 500-character cut of redact() never removes them.
   */
  const slowGateLine = (total, usageMs, times) => {
    const slowest = [...times].sort((a, b) => (b.plansMs + b.liveMs) - (a.plansMs + a.liveMs)).slice(0, 3)
      .map((t) => `${t.name} plans ${t.plansMs} ms live ${t.liveMs} ms`);
    return redact(`launch gate: slow check ${total} ms (usage ${usageMs} ms; slowest: ${slowest.join(', ') || 'none'})`);
  };
  /**
   * Test hook (only with DASH_TEST_TICK=1): waits DASH_TEST_GATE_DELAY_MS after a gate check that found the gate open,
   * before the start. A test can then change the plan (for example ⏸ Hold) between the gate check and the start.
   */
  const testGateDelay = async () => {
    const delay = ctx.TEST_TICK ? +process.env.DASH_TEST_GATE_DELAY_MS : 0;
    if (delay > 0) { console.log('launch gate: test delay'); await new Promise((r) => setTimeout(r, delay)); }
  };
  /**
   * Tells why the plan `key` of `group` must not start now although the gate is open: another group goes first (slot
   * shares). `gate` is a result of gateNow(), `order` the owner's start order. Null when the plan can start, when it is
   * in the start order (the start order wins), and when the launch line is off (then there are no shares).
   * Every automatic start asks this with the result of its own gate check; the owner's Start now and Resume do not.
   * Example: `waits for beta: 0 of its 2 slots are in use (slot shares)`.
   */
  const shareWait = (gate, group, key, order = ctx.loadOrder()) => {
    if (!gate?.share || !ctx.queueOn() || order.includes(key)) return null;
    const block = shareBlock(gate.share, group || '');
    return block && shareText(block);
  };
  /**
   * Gives a Map of group -> its place in the group order (0 is first), for the order of the projects in a watcher tick.
   * The Map is empty when the launch line is off: then there are no shares, and the registry order counts.
   */
  const groupRanks = (projects) => new Map(ctx.queueOn() ? shares.list(projects).map((g, i) => [g.group, i]) : []);
  return { loadGate, saveGate, loadLast, noteStart, testHoldNow, gateNow, lastGate: () => lastGate, testGateDelay, noteDue, noteOriginHeld, isOriginHeld, shareWait, groupRanks };
}
