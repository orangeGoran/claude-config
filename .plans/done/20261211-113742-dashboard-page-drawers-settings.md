# Plan: Move the drawers, Settings, the setup guide, the tour and the alerts to page modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 10)
- **Tickets**: #138
- **Waits for**: plan 6 (the folder serving of `page/js/`)

## Goal

The Scout and Fleet drawers, the Settings panel, the setup guide, the tour and the alerts move from `apps/dashboard/page/app.js` to browser modules below `apps/dashboard/page/js/`, as plans 6 and 7 do. Nothing changes on the screen.

Example, end to end:

1. Today a fix to the 🔔 alerts means a search in `app.js` (9,406 lines) for the alerts section and the values it reads.
2. After this plan, the alerts are in `page/js/alerts/alerts.js` (194 lines). `app.js` calls `initAlerts({...})` once, and the module reads the current page values through getters. `app.js` is 8,200 lines.

## Decisions taken for the owner

- One folder per area: `drawers/` (`scout.js` 217 lines, `fleet.js` 76), `settings/` (`panel.js` 316, `launcher.js` 78), `setup/` (`guide.js` 304, `tour.js` 83), `alerts/` (`alerts.js` 194).
- Each module exports its functions and gets the page values through `init<Area>(operations)` with getters and setters, never copies, as `page/js/shell/scope-menu.js` does. Each init call comes before the first top-level call that needs it.
- `revealInSide` and `scrollToSelected` sit in the alerts section text but belong to the left menu: they stay in `app.js` here, and plan 8 (#136) moves them to `page/js/ship/left-menu.js`.
- The lanes view (`renderLanes`, `openLanes`) stays in `app.js`: it is not part of Settings.
- Runs on its own branch `split/page-lane-b` (owner decision 2A in the parent plan).

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency, no build step.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/page/app.js` — the sections leave; it imports the modules and calls their init functions.
- `apps/dashboard/page/js/drawers/`, `settings/`, `setup/`, `alerts/` — new.
- `apps/dashboard/test/dashboard-fleet`, `-header`, `-insights`, `-notifications`, `-page-layout`, `-page-sprints-b`, `-scope-mute`, `-scope-page`, `-sessions-page`, `-tabs`, `-upgrade` `.test.mjs` — the harnesses read the moved code from the new files.
- `apps/dashboard/test/page-modules-b.test.mjs` — new unit tests of the moved modules.

## Steps

1. Move the Scout and Fleet drawers to `page/js/drawers/`. Done.
2. Move Settings and the launcher setup to `page/js/settings/`. Done.
3. Move the setup guide and the tour to `page/js/setup/`. Done.
4. Move the alerts to `page/js/alerts/`. Done.
5. Add the unit test file. Done.

## How to verify

- `node --test --test-timeout=600000 apps/dashboard/test/dashboard-*.test.mjs apps/dashboard/test/scope.test.mjs apps/dashboard/test/insights-math.test.mjs apps/dashboard/test/markdown.test.mjs apps/dashboard/test/watch.test.mjs`: 304 tests, 304 pass.
- `node --test apps/dashboard/test/page-modules-b.test.mjs apps/dashboard/test/dashboard-page-pr-modules.test.mjs`: 26 tests, 26 pass.
- The full suite runs once at the end of the lane.

## Open items

- The Fleet and Scout HTML helpers are not exported, so the unit tests reach them only through the harnesses; this plan moves code only.
