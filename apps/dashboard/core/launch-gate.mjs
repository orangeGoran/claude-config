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

/**
 * Tells if the gate lets a plan start now. Returns `{ open, reason }`; `reason` is null when the gate is open.
 * The checks run in this order, and the first one that fails gives the reason:
 * the runs on the computer (`running` < `maxRuns`), the 1-minute CPU load (`load` < `budget`, the test core
 * budget; with no `budget`, `load` < `cores`), the free memory (`memFree` > `minFreePct`; a null `memFree` skips
 * this check), and the gap since the last start (`now - lastStartAt` >= `gapMs`; a `lastStartAt` after `now` counts as 0).
 * Example: `{ running: 2, maxRuns: 6, load: 11, cores: 14, budget: 10, ... }` → `{ open: false, reason: 'CPU load 11.0/10' }`.
 */
export function gateCheck({ running, maxRuns, load, cores, budget, memFree, minFreePct, lastStartAt, gapMs, now }) {
  const limit = budget ?? cores;
  if (running >= maxRuns) return { open: false, reason: `runs ${running}/${maxRuns}` };
  if (!(load < limit)) return { open: false, reason: `CPU load ${Number(load).toFixed(1)}/${limit}` };
  if (memFree != null && memFree <= minFreePct) return { open: false, reason: `memory ${memFree}% free` };
  const last = lastStartAt > now ? 0 : lastStartAt || 0;
  if (now - last < gapMs) return { open: false, reason: `next start in ${Math.ceil((gapMs - (now - last)) / 1000)} s` };
  return { open: true, reason: null };
}

/**
 * Gives the full text of a closed gate, for the row of a plan that waits for a run slot.
 * Returns null when `g` is null or the gate is open. The lead is "all run slots are in use" when
 * `running >= maxRuns`, else `g.reason`. The load shows against `g.budget` (else `g.cores`). The memory part shows
 * only when `memFree` is a number.
 * Example: `{ open: false, reason: 'runs 3/3', running: 3, maxRuns: 3, load: 4.12, cores: 14, budget: 10, memFree: 42 }`
 * → `all run slots are in use (run slots 3/3, CPU load 4.1/10, memory 42% free)`.
 */
export function gateText(g) {
  if (!g || g.open) return null;
  const lead = g.running >= g.maxRuns ? 'all run slots are in use' : g.reason;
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
