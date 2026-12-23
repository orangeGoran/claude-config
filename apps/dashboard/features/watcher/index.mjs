import { watcherRoutes, WATCHER_NEEDS } from './watcher.mjs';
import { START_READY_NEEDS } from './start-ready.mjs';
import { watcherConditionsRoutes, WATCHER_CONDITIONS_NEEDS } from './watcher-conditions.mjs';
import { watcherPrUpdateRoutes, WATCHER_PR_UPDATE_NEEDS } from './watcher-pr-update.mjs';
import { watcherStackRoutes, WATCHER_STACK_NEEDS } from './watcher-stack.mjs';
import { watcherNotifyRoutes, WATCHER_NOTIFY_NEEDS } from './watcher-notify.mjs';

export const NEEDS = [...new Set([...WATCHER_NEEDS, ...START_READY_NEEDS, ...WATCHER_CONDITIONS_NEEDS, ...WATCHER_PR_UPDATE_NEEDS, ...WATCHER_STACK_NEEDS, ...WATCHER_NOTIFY_NEEDS])];

/** Build the watcher and its helpers. */
export function routes(ctx) {
  const watcher = watcherRoutes(ctx);
  const prUpdate = watcherPrUpdateRoutes(ctx);
  const stack = watcherStackRoutes(ctx, { prUpdateBusy: prUpdate.prUpdateBusy, prUpdateHeld: prUpdate.prUpdateHeld, holdPrLock: prUpdate.holdPrLock });
  const notify = watcherNotifyRoutes(ctx);
  const conditions = watcherConditionsRoutes(ctx);
  return { ...watcher, get watching() { return watcher.watching; }, conditions, prUpdate, stack, notify };
}
