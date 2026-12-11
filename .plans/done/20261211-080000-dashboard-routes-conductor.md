# Plan: Move the group ledger, the conductor, the lead chats and dash push to route modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 3d)
- **Tickets**: #130
- **Waits for**: plan 2 (the shared server context), merged

## Goal

The sections group ledger, conductor, lead chats and conductor actions, and dash push of `apps/dashboard/server.mjs` move to route modules in `apps/dashboard/routes/`, with `<AREA>_NEEDS` and `<area>Routes(ctx)`, as plan 2 and plans 3a to 3c do. No endpoint changes; nothing changes for the user.

Example, end to end:

1. Today a fix to the lead chat slots means a search in `server.mjs` (7,171 lines) for the lead section and its route rows.
2. After this plan, the lead chats and the conductor are in `apps/dashboard/routes/conductor.mjs` (698 lines) with their `/api/conductor*` and `/api/lead*` rows; `server.mjs` is 6,018 lines.

## Decisions taken for the owner

- Three modules, so each file stays under 800 lines: `routes/ledger.mjs` (the group ledger and the `/api/ledger*` rows), `routes/conductor.mjs` (the conductor, the lead chats and conductor actions, and their rows), `routes/dash-push.mjs` (dash push).
- Each module is created from the shared `CTX` (`ledgerRoutes(CTX)`, `conductorRoutes(CTX)`, `dashPushRoutes(CTX)`) and checked with `contextProblems`, as `sprintsRoutes(CTX)` is. Values made later in start-up come in as lazy functions in `CTX`.
- Functions that the watcher, the chats and the other modules call are reached through the module object (for example `conductor.*`, `ledger.*`), as `sprints.*` and `launch.*` are.

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/server.mjs` — the four sections and their route rows leave; `CTX` gets the keys the modules need; the modules are created and checked.
- `apps/dashboard/routes/ledger.mjs`, `routes/conductor.mjs`, `routes/dash-push.mjs` — new.
- `apps/dashboard/routes/sprints.mjs`, `apps/dashboard/test/routes-sprints.test.mjs` — lazy reads of the ledger values, for the start-up order.
- `apps/dashboard/test/routes-ledger.test.mjs`, `routes-conductor.test.mjs`, `routes-dash-push.test.mjs` — new unit tests: the `*_NEEDS` lists, the route rows, and the pure helpers.

## Steps

1. Move the group ledger to `routes/ledger.mjs`. Done.
2. Move the conductor and the lead chats to `routes/conductor.mjs`; create the ledger module from `CTX`. Done.
3. Move dash push to `routes/dash-push.mjs`. Done.
4. Add the unit test files of the three modules. Done.

## How to verify

- Full suite on the branch: 1548 tests, 1539 pass, 0 fail, 9 skipped.

## Open items

- `pushCause()` of `routes/dash-push.mjs` has no direct unit test: it is not exported, and this plan moves code only.
