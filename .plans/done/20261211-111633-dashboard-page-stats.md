# Plan: Move the Stats page (filter header and panels) to browser modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 7)
- **Tickets**: #135
- **Waits for**: plan 6 (the page shell)

## Goal

The Insights drawing section of `apps/dashboard/page/app.js` (the Stats page, `/insights`) moves into browser modules in `apps/dashboard/page/js/stats/`: one shared filter header and one file per panel. No endpoint changes; the screen stays the same.

Example, end to end:

1. Today a fix to the "Speed" panel of Stats means a search in the Insights drawing section of `app.js` (9,406 lines after plan 6).
2. After this plan, the panel is `page/js/stats/speed.js` (16 lines); the range, type and project chips that every panel reads are in `page/js/stats/filters.js`, and `renderInsights` is in `page/js/stats/page.js`. `app.js` is 8,997 lines.

## Decisions taken for the owner

- The Insights state (`insData`, `insF`, `insMetric`, …) is one exported object, `insState` of `filters.js`, as `routerState` of plan 6 is.
- One file per panel, named after what the panel shows: `weeks.js`, `chat-kinds.js`, `phases.js`, `projects.js`, `pull-requests.js`, `top.js`, `speed.js`, `quality.js`. Small helpers that several panels use are in `panel-kit.js`.
- The panels take their data as arguments and return HTML, so a Node test imports them directly. Some panels also read the shared view values of `insState` (the metric and the table mode), as the code in `app.js` did; this plan moves code only and does not change that.

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency, no build step.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/page/app.js` — the Insights drawing section leaves; it imports the stats modules and calls `initInsightsFilters` and `initInsightsPage`.
- `apps/dashboard/page/js/stats/filters.js`, `page.js`, `panel-kit.js`, `weeks.js`, `chat-kinds.js`, `phases.js`, `projects.js`, `pull-requests.js`, `top.js`, `speed.js`, `quality.js` — new.
- `apps/dashboard/test/dashboard-insights.test.mjs` — the harnesses read the new module files.
- `apps/dashboard/test/stats-panels.test.mjs` — new unit tests of the panels.

## Steps

1. Move the filter header and the Insights state to `stats/filters.js`. Done.
2. Move the panels and `renderInsights` to one file per panel and `stats/page.js`. Done.
3. Add the unit test file of the panels. Done.

## How to verify

- Related tests on the branch: every `dashboard-*.test.mjs` and the page module unit tests pass (266 tests, 0 fail), and `stats-panels.test.mjs` (15 tests) passes.

## Open items

- None.
