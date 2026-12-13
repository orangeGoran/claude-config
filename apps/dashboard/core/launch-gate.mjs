// Pure helpers of the launch queue and its resource gate (docs/plans-dashboard.md, "Launch queue").
// No imports: features/launch/routes.mjs reads the machine, the files and the plans, and gives the values here.

const NAME = /^[A-Za-z0-9._-]+$/;
const ID = /^[0-9a-f]{16}$/;

/**
 * Reads the free memory from the output of `memory_pressure -Q` (macOS).
 * Returns the number of the line "System-wide memory free percentage: <n>%", or null when the text has no such line.
 */
export function parseMemoryFree(text) {
  const m = /System-wide memory free percentage:\s*(\d+(?:\.\d+)?)\s*%/.exec(String(text ?? ''));
  return m ? Number(m[1]) : null;
}

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Gives the local time `YYYY-MM-DD HH:MM` of `ms`, or `'the reset'` when `ms` is not a positive number.
 * Example: the ms of `new Date(2026, 11, 14, 21, 0)` → `2026-12-14 21:00`.
 */
export function quotaWhen(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return 'the reset';
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

const CLAUDE_TEXT = {
  seven_day: (h) => `weekly quota ${h.pct}% - no new runs; switch subscription or wait until ${quotaWhen(h.resetsAt)}`,
  five_hour: (h) => `5-hour quota ${h.pct}% - no new runs; wait until ${quotaWhen(h.resetsAt)} or switch subscription`,
};

/**
 * Tells if the Claude usage holds new runs. `windows` is the array of `usageClaude().windows`
 * (`[{ name, pct, resetsAt, at, reset? }]`). It looks at `seven_day` first, then `five_hour`; other names are skipped.
 * A window is skipped when it has `reset: true`, when `at` is not a number, when `now - at > maxAgeMs`, or when
 * `at` is more than 1 minute after `now`. The first window with `pct >= limitPct` gives
 * `{ engine: 'claude', window, pct, resetsAt, at, reason }`; else the result is null.
 * Example: `[{ name: 'seven_day', pct: 94, resetsAt, at: now }]`, limit 90 → a hold with the reason
 * `weekly quota 94% - no new runs; switch subscription or wait until <time>`.
 */
export function quotaHold({ windows, limitPct, now, maxAgeMs }) {
  const list = Array.isArray(windows) ? windows : [];
  for (const name of ['seven_day', 'five_hour']) {
    const w = list.find((x) => x && x.name === name);
    if (!w || w.reset || typeof w.at !== 'number') continue;
    if (now - w.at > maxAgeMs || w.at > now + 60000) continue;
    if (!(typeof w.pct === 'number' && w.pct >= limitPct)) continue;
    const h = { engine: 'claude', window: name, pct: w.pct, resetsAt: w.resetsAt, at: w.at };
    return { ...h, reason: CLAUDE_TEXT[name](h) };
  }
  return null;
}

/**
 * Tells if the Codex usage moves the Codex steps to Claude. `win` is the window that `codexNearWindow()` of
 * `engines.mjs` picked; `codexUsed` is true when a step of `engines.json` is `codex`.
 * Returns null when `codexUsed` is false or `win` is null, else `{ engine: 'codex', window, pct, resetsAt, at, reason }`.
 * Example: a `seven_day` window at 93 % → reason `Codex weekly quota 93% - Codex steps run on Claude until <time>`.
 */
export function codexHold({ win, codexUsed }) {
  if (!codexUsed || !win) return null;
  const label = win.name === 'seven_day' ? 'weekly' : win.name === 'five_hour' ? '5-hour' : win.name;
  return {
    engine: 'codex', window: win.name, pct: win.pct, resetsAt: win.resetsAt, at: win.at,
    reason: `Codex ${label} quota ${win.pct}% - Codex steps run on Claude until ${quotaWhen(win.resetsAt)}`,
  };
}

/**
 * Gives the text of the owner notification of a hold. A hold with `engine: 'codex'` gives the Codex text;
 * every other hold gives the Claude text. A Codex window other than `seven_day` and `five_hour` keeps its own name.
 * Example: a Claude `seven_day` hold at 94 % → `Claude weekly quota at 94%: switch subscription`.
 */
export function quotaNote(hold) {
  const weekly = hold.window === 'seven_day';
  if (hold.engine === 'codex') {
    const name = hold.window === 'five_hour' ? '5-hour' : hold.window;
    return weekly ? `Codex weekly quota at ${hold.pct}%: Codex steps run on Claude`
      : `Codex ${name} quota at ${hold.pct}%: Codex steps run on Claude until ${quotaWhen(hold.resetsAt)}`;
  }
  return weekly ? `Claude weekly quota at ${hold.pct}%: switch subscription`
    : `Claude 5-hour quota at ${hold.pct}%: wait until ${quotaWhen(hold.resetsAt)} or switch subscription`;
}

/**
 * Tells if the gate lets a plan start now. Returns `{ open, reason }`; `reason` is null when the gate is open.
 * The checks run in this order, and the first one that fails gives the reason:
 * the Claude quota (`quota`, a hold of `quotaHold()`; a null `quota` skips this check), the runs on the computer
 * (`running` < `maxRuns`), the 1-minute CPU load (`load` < `budget`, the test core
 * budget; with no `budget`, `load` < `cores`), the free memory (`memFree` > `minFreePct`; a null `memFree` skips
 * this check), and the gap since the last start (`now - lastStartAt` >= `gapMs`; a `lastStartAt` after `now` counts as 0).
 * Example: `{ running: 2, maxRuns: 6, load: 11, cores: 14, budget: 10, ... }` → `{ open: false, reason: 'CPU load 11.0/10' }`.
 */
export function gateCheck({ quota, running, maxRuns, load, cores, budget, memFree, minFreePct, lastStartAt, gapMs, now }) {
  const limit = budget ?? cores;
  if (quota) return { open: false, reason: quota.reason };
  if (running >= maxRuns) return { open: false, reason: `runs ${running}/${maxRuns}` };
  if (!(load < limit)) return { open: false, reason: `CPU load ${Number(load).toFixed(1)}/${limit}` };
  if (memFree != null && memFree <= minFreePct) return { open: false, reason: `memory ${memFree}% free` };
  const last = lastStartAt > now ? 0 : lastStartAt || 0;
  if (now - last < gapMs) return { open: false, reason: `next start in ${Math.ceil((gapMs - (now - last)) / 1000)} s` };
  return { open: true, reason: null };
}

/**
 * Gives the full text of a closed gate, for the row of a plan that waits for a run slot.
 * Returns null when `g` is null or the gate is open. The lead is `g.quota.reason` when `g.quota` is set (the quota
 * check runs first), else "all run slots are in use" when `running >= maxRuns`, else `g.reason`.
 * The load shows against `g.budget` (else `g.cores`). The memory part shows only when `memFree` is a number.
 * Example: `{ open: false, reason: 'runs 3/3', running: 3, maxRuns: 3, load: 4.12, cores: 14, budget: 10, memFree: 42 }`
 * → `all run slots are in use (run slots 3/3, CPU load 4.1/10, memory 42% free)`.
 */
export function gateText(g) {
  if (!g || g.open) return null;
  const lead = g.quota ? g.quota.reason : g.running >= g.maxRuns ? 'all run slots are in use' : g.reason;
  const mem = typeof g.memFree === 'number' ? `, memory ${g.memFree}% free` : '';
  return `${lead} (run slots ${g.running}/${g.maxRuns}, CPU load ${Number(g.load).toFixed(1)}/${g.budget ?? g.cores}${mem})`;
}

/**
 * Gives the items of the launch line in start order. It keeps only the items with a valid shape
 * (`id` of 16 hex characters, `project` and `slug` of letters, digits, `.`, `_` or `-`, `at` a date),
 * and sorts them by `at`, then by project, then by slug.
 */
export function queueOrder(items) {
  return (items || [])
    .filter((it) => it && typeof it === 'object' && ID.test(it.id || '')
      && typeof it.project === 'string' && NAME.test(it.project)
      && typeof it.slug === 'string' && NAME.test(it.slug)
      && typeof it.at === 'string' && Number.isFinite(Date.parse(it.at)))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at)
      || (a.project < b.project ? -1 : a.project > b.project ? 1 : 0)
      || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

/**
 * Tells what the launch line does with one item now:
 * - `'drop'`: the item can never start. `plan` is null, archived or proposed, its run is live,
 *   it has a worktree, or it runs (`plan.running === true`, a fresh `running` report).
 *   A marked item (`startedAt`) is also dropped when the plan has a run report written at or after the mark
 *   (`plan.reportAt >= item.startedAt`): that start happened, also when its run ended and its worktree is gone.
 * - `'wait'`: the item keeps its place. It was marked as started less than `pendingMs` ago,
 *   its chat (`chat`: `{ busy, bg, waits }`) is busy, has background tasks or asks for a permission,
 *   or it was marked and its launcher process is still alive (`launcherAlive`),
 *   or the owner holds it (`plan.hold`) and it is not marked.
 * - `'retry'`: it was marked more than `pendingMs` ago and no launcher runs: put it back in line.
 * - `'start'`: start it now.
 * A parked plan and a plan with an old report and no worktree start, as ▶ Launch starts them.
 */
export function itemAction(item, plan, chat, now, pendingMs, launcherAlive) {
  if (!plan || plan.archived || plan.status === 'proposed' || plan.live || plan.worktree || plan.running === true) return 'drop';
  const marked = item && item.startedAt != null;
  if (marked && plan.run && plan.reportAt != null && plan.reportAt >= item.startedAt) return 'drop';
  if (!marked && plan.hold) return 'wait';
  if (marked && now - item.startedAt < pendingMs) return 'wait';
  if (chat && (chat.busy || chat.bg || chat.waits)) return 'wait';
  if (marked && launcherAlive) return 'wait';
  if (marked) return 'retry';
  return 'start';
}

/**
 * Gives the reason of a 'drop' from `itemAction()`, for the log line and the row's "didn't start" text.
 */
export function dropReason(plan) {
  if (!plan) return 'no plan';
  if (plan.archived) return 'the plan is done';
  if (plan.status === 'proposed') return 'the plan is proposed';
  if (plan.live) return 'a run is live';
  if (plan.worktree) return 'the plan has a worktree';
  if (plan.running) return 'the plan is running';
  return 'the plan has a run report from this start';
}
