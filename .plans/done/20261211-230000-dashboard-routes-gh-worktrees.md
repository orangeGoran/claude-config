# Plan: Move the GitHub actions and the worktrees to route modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 15)
- **Tickets**: #161
- **Waits for**: nothing (the server and page lanes are merged)

## Goal

The sections contracts jump, pull requests, needs-triage issues, PO questions and worktrees outside the plan pipeline of `apps/dashboard/server.mjs` move to route modules in `apps/dashboard/routes/`, each under 800 lines, with `<AREA>_NEEDS` and `<area>Routes(ctx)`, as plans 3a to 3f, 13 and 14 do. No endpoint changes; nothing changes for the user.

Example, end to end:

1. Today a fix to the PR list of a plan card (for example the PR open time) means a search in `server.mjs` (1,703 lines) for `PR_JQ`, `refreshPrList` and `prsFor`.
2. After this plan, these are in `apps/dashboard/routes/gh-lists.mjs` (221 lines); `server.mjs` is 1,197 lines.

## Decisions taken for the owner

- Three modules, so each stays under 800 lines. None has `ROUTES` rows; each returns `routes: []`:
  - `routes/plan-actions.mjs` (200 lines): the contracts jump (cards, trust file, Confirm) and `archivePlan` and `unarchivePlan`.
  - `routes/gh-lists.mjs` (221): the PR, needs-triage and PO question lists that the server reads with `gh`.
  - `routes/worktrees.mjs` (160): the worktrees outside the plan pipeline, `gitIn`, `pullRoot` and `pullRootNow`.
- `server.mjs` keeps thin local names for the moved functions that other sections call, so the callers do not change. Shared lists (`prLists`, `triageLists`, `questionLists`, the worktree lists) stay one object each.
- Plan 13 left a thin `notifyMac` wrapper in `server.mjs` that the mute guard test (`dashboard-scope-mute.test.mjs`: every `notifyMac(` call passes the project first) did not accept. The context now gives `notifyMac: (proj, ...args) => watcherNotify.notifyMac(proj, ...args)`, and the wrapper is gone. That test was failing before the change and passes after it.

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/server.mjs` — the sections leave; it builds the three modules from `CTX` and checks them with `contextProblems`; the `notifyMac` context entry.
- `apps/dashboard/routes/plan-actions.mjs`, `gh-lists.mjs`, `worktrees.mjs` — new.
- `apps/dashboard/test/dashboard-insights.test.mjs` — reads the PR list code from `routes/gh-lists.mjs`.
- `apps/dashboard/test/routes-plan-actions.test.mjs`, `routes-gh-lists.test.mjs`, `routes-worktrees.test.mjs` — new unit tests of the modules.
- `apps/dashboard/test/watcher-context-cleanup.test.mjs` — also checks the three new modules.

## Steps

1. Move the contracts jump and the archive actions to `routes/plan-actions.mjs`. Done.
2. Move the PR, needs-triage and PO question lists to `routes/gh-lists.mjs`. Done.
3. Move the worktrees to `routes/worktrees.mjs`. Done.
4. Fix the `notifyMac` context entry. Done.
5. Add the unit test files. Done.

## How to verify

- `node --test --test-timeout=600000` on the route-modules, router, state, runs, scope-mute, insights, routes-*, watcher-* test files and every test file that names a moved function (82 files): 631 tests, 631 pass.
- `node --test apps/dashboard/test/routes-plan-actions.test.mjs apps/dashboard/test/routes-gh-lists.test.mjs apps/dashboard/test/routes-worktrees.test.mjs apps/dashboard/test/watcher-context-cleanup.test.mjs apps/dashboard/test/dashboard-route-modules.test.mjs`: 20 tests, 20 pass.
- Every quoted text of the old `server.mjs` (482) is still in `server.mjs` or `routes/*.mjs`.
- The full suite runs once at the end of the lane.

## Open items

- `server.mjs` is 1,197 lines, not the 800 lines that the parent plan expected. It keeps the imports and settings, the module builds with their thin names, the launch queue and git helpers that stay in the server, http, the route table with `CTX`, the page and the startup.
