# Plan: Move the Ship page's left list, the plan tree and the plans view to page modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 8)
- **Tickets**: #136
- **Waits for**: plan 6 (the shell modules and the folder serving of `page/js/`)

## Goal

The code that draws the Ship page's left list moves from `apps/dashboard/page/app.js` to browser modules below `apps/dashboard/page/js/ship/`, as plans 6 and 7 do. Nothing changes on the screen.

Example, end to end:

1. Today a fix to the folding of a project section in the left list means a search in `app.js` (8,997 lines) for `collapsedProjects`, `renderList` and the group bar.
2. After this plan, the folding state and the group bar are in `page/js/ship/left-menu.js` (97 lines) and `renderList` is in `page/js/ship/plans.js` (476 lines). `app.js` is 8,356 lines.

## Decisions taken for the owner

- The owner chose A (2026-12-11, parent plan, Answered decisions): move the code only. The files follow the target layout below `page/js/ship/`; the screen stays the same.
- Four modules: `plan-tree.js` (90 lines: `ROW0`, `planRows`, `kidChips`, `treeGuides`), `plan-rows.js` (104: the row status helpers), `plans.js` (476: `renderList`, `itemHtml`, `modeLabel`, the worktrees section), `left-menu.js` (97: the folding state and its save functions, `revealInSide`, `scrollToSelected`, `groupFold`, `groupFoldNext`, `groupBarHtml`, the list search and Collapse all wiring).
- Each module gets the page values through `init<Area>(operations)` with getters and setters, as `page/js/shell/scope-menu.js` does. The folding Sets live in `left-menu.js` as exported live bindings; no other file assigns them.
- The project look helpers stay in `app.js`, because other views use them too.

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency, no build step.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/page/app.js` — the sections leave; it imports the modules and calls their init functions.
- `apps/dashboard/page/js/ship/plan-tree.js`, `plan-rows.js`, `plans.js`, `left-menu.js` — new.
- `apps/dashboard/test/dashboard-header`, `-page-layout`, `-page-sprints-b`, `-palette`, `-plans`, `-scope-mute`, `-scope-page`, `-sessions-page`, `-tabs` `.test.mjs` and `watch.test.mjs` — the harnesses read the moved code from the new files.
- `apps/dashboard/test/ship-modules.test.mjs` — new unit tests of the four modules.

## Steps

1. Move the plan tree and the row status helpers. Done.
2. Move the plans view (`renderList`, `itemHtml`, `modeLabel`, the worktrees section). Done.
3. Move the left list wiring and the folding. Done.
4. Add the unit test file. Done.

## How to verify

- `node --test --test-timeout=600000 apps/dashboard/test/dashboard-*.test.mjs apps/dashboard/test/scope.test.mjs apps/dashboard/test/insights-math.test.mjs apps/dashboard/test/markdown.test.mjs apps/dashboard/test/stats-panels.test.mjs apps/dashboard/test/watch.test.mjs`: 313 tests, 313 pass.
- `node --test apps/dashboard/test/ship-modules.test.mjs apps/dashboard/test/dashboard-page-pr-modules.test.mjs`: 26 tests, 26 pass.
- The full suite runs once at the end of the lane.

## Open items

- None.
