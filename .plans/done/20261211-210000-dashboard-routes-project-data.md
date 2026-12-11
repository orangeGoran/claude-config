# Plan: Move the per-project data and the summarizer to route modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 14)
- **Tickets**: #160
- **Waits for**: nothing (the server and page lanes are merged)

## Goal

The `// ---------- per-project data` section and the background summarizer of `apps/dashboard/server.mjs` move to route modules in `apps/dashboard/routes/`, each under 800 lines, with `<AREA>_NEEDS` and `<area>Routes(ctx)`, as plans 3a to 3f and 13 do. No endpoint changes; nothing changes for the user.

Example, end to end:

1. Today a fix to the phase that a plan card shows for a running pipeline means a search in `server.mjs` (2,302 lines) for `parseReport`, `reportPhase` and `pipelineRunInfo`.
2. After this plan, these functions are in `apps/dashboard/routes/project-plans.mjs` (203 lines); `server.mjs` is 1,703 lines.

## Decisions taken for the owner

- Three modules, so each stays under 800 lines. None has `ROUTES` rows; each returns `routes: []`:
  - `routes/project-plans.mjs` (203 lines): the plan files, the plan metadata and summaries, the plan title, branch and base, the validation index and the run reports.
  - `routes/project-runs.mjs` (282): the chat activity, the worktree of a plan, the processes, the runs, the exit files, the sessions and `listPlans`.
  - `routes/project-state.mjs` (212): `fullState`, the state and group caches, `invalidateState`, the insights body and the background summarizer.
- `server.mjs` keeps thin local names for the moved functions that other sections call, so the callers do not change.
- Reassigned state (for example the validation pass counter and the state generation) goes through getters and setters; shared maps and sets stay one object.
- Each function destructures from the context only the names it uses; the context check test of plan 13 now covers these three modules too.

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/server.mjs` — the sections leave; it builds the three modules from `CTX` and checks them with `contextProblems`.
- `apps/dashboard/routes/project-plans.mjs`, `project-runs.mjs`, `project-state.mjs` — new.
- `apps/dashboard/test/routes-project-plans.test.mjs`, `routes-project-runs.test.mjs`, `routes-project-state.test.mjs` — new unit tests of the modules.
- `apps/dashboard/test/watcher-context-cleanup.test.mjs` — also checks the three new modules.

## Steps

1. Move the plan files, the metadata and the run reports to `routes/project-plans.mjs`. Done.
2. Move the runs, the processes, the sessions and `listPlans` to `routes/project-runs.mjs`. Done.
3. Move the full state, its caches, the insights body and the summarizer to `routes/project-state.mjs`. Done.
4. Add the unit test files. Done.

## How to verify

- `node --test --test-timeout=600000` on the route-modules, router, state, runs, routes-* test files and every test file that names a moved function (32 files): 259 tests, 259 pass.
- `node --test apps/dashboard/test/routes-project-plans.test.mjs apps/dashboard/test/routes-project-runs.test.mjs apps/dashboard/test/routes-project-state.test.mjs apps/dashboard/test/watcher-context-cleanup.test.mjs apps/dashboard/test/dashboard-route-modules.test.mjs`: 18 tests, 18 pass.
- Every quoted text of the old `server.mjs` (559) is still in `server.mjs` or `routes/*.mjs`.
- The full suite runs once at the end of the lane.

## Open items

- `server.mjs` is still 1,703 lines; plan 15 of the parent plan moves the GitHub actions and the worktrees.
