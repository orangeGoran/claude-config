# Plan: Move the event watcher to route modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 13)
- **Tickets**: #159
- **Waits for**: nothing (the server and page lanes are merged)

## Goal

The `// ---------- event watcher` section of `apps/dashboard/server.mjs` moves to route modules in `apps/dashboard/routes/`, each under 800 lines, with `<AREA>_NEEDS` and `<area>Routes(ctx)`, as plans 3a to 3f do. No endpoint changes; nothing changes for the user.

Example, end to end:

1. Today a fix to the PR update after a merge (a conflict in an open `auto/` PR) means a search in `server.mjs` (3,486 lines) for `updateOnePr`, `takePrLock` and `prUpdateBusy`.
2. After this plan, these functions are in `apps/dashboard/routes/watcher-pr-update.mjs` (377 lines); `server.mjs` is 2,302 lines.

## Decisions taken for the owner

- Four modules, so each stays under 800 lines. None has `ROUTES` rows; each returns `routes: []`:
  - `routes/watcher-notify.mjs` (210 lines): the watch file, the watcher lock, the events and the notifications (`noteAsk`, `notifyMac`).
  - `routes/watcher-conditions.mjs` (241): the Waits-for conditions, the submodule checks, `autoMode`, `ownRepo`, `readUpdatedPrs` and `isRunning`.
  - `routes/watcher-pr-update.mjs` (377): the PR update after a merge, with its locks.
  - `routes/watcher.mjs` (461): `watchProject`, `refreshOrder`, `watchTick`, `startWatcher` and `ownsWatcher`.
- `server.mjs` keeps thin local names for the moved functions that other sections call, so the callers do not change.
- Constants and state that other code reads (for example `WATCH_MS`, `STALE_RUN_MS`, `waitStatus`, `startReady`) stay in `server.mjs` and reach the modules through `CTX`; reassigned state goes through getters and setters, never copies.
- `server.mjs` still calls `startWatcher()` at the same place.

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/server.mjs` — the watcher section leaves; it builds the four modules from `CTX` and checks them with `contextProblems`.
- `apps/dashboard/routes/watcher-notify.mjs`, `watcher-conditions.mjs`, `watcher-pr-update.mjs`, `watcher.mjs` — new.
- `apps/dashboard/test/dashboard-notifications.test.mjs`, `dashboard-insights.test.mjs`, `dashboard-route-modules.test.mjs`, `dashboard-router.test.mjs` — read the moved code from the new files.
- `apps/dashboard/test/routes-watcher-notify.test.mjs`, `routes-watcher-conditions.test.mjs`, `routes-watcher-pr-update.test.mjs`, `routes-watcher.test.mjs` — new unit tests of the modules.

## Steps

1. Move the watch file, the lock, the events and the notifications to `routes/watcher-notify.mjs`. Done.
2. Move the conditions and the submodule checks to `routes/watcher-conditions.mjs`. Done.
3. Move the PR update to `routes/watcher-pr-update.mjs`. Done.
4. Move the watcher loop to `routes/watcher.mjs`. Done.
5. Add the unit test files. Done.

## How to verify

- `node --test --test-timeout=600000` on the route-modules, router, state, runs, notifications, insights, routes-* and watcher-* test files: 360 tests, 360 pass.
- `node --test apps/dashboard/test/routes-watcher-notify.test.mjs apps/dashboard/test/routes-watcher-conditions.test.mjs apps/dashboard/test/routes-watcher-pr-update.test.mjs apps/dashboard/test/routes-watcher.test.mjs apps/dashboard/test/dashboard-route-modules.test.mjs`: 19 tests, 19 pass.
- Every quoted text of the old `server.mjs` (796) is still in `server.mjs` or `routes/*.mjs`.
- The full suite runs once at the end of the lane.

## Open items

- `server.mjs` is still 2,302 lines; plans 14 and 15 of the parent plan move the per-project data, the GitHub actions and the worktrees.
