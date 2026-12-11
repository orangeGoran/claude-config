# Plan: Split the page styles into one CSS file per page area

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 11)
- **Tickets**: #139
- **Waits for**: plans 7 to 10 (merged)

## Goal

`apps/dashboard/page/app.css` (1,766 lines) is split into 22 CSS files below `apps/dashboard/page/js/<area>/`, next to the modules of their page area. The browser gets the same CSS, byte for byte. No endpoint changes; nothing changes for the user.

Example, end to end:

1. Today a fix to the look of the Fleet drawer means a search in `app.css` (1,766 lines) for its rules.
2. After this plan, the Fleet rules are in `page/js/drawers/fleet.css` (12 lines), beside the drawer code.
3. At startup the server reads the files of `CSS_FILES` in `page/styles.mjs`, in order, and puts them at the `<!--@CSS-->` mark of `page.html`, as it did with `app.css`.

## Decisions taken for the owner

- The cascade order stays the same: the files are contiguous pieces of the old file, in their old order. An area that came back later in the old file has two files (for example `ship/plan-list.css` and `ship/plan-tree.css`); no rule changed its place.
- `page/styles.mjs` holds the ordered list (`CSS_FILES`) and `pageCss()`, which joins them with nothing between, so the result equals the old `app.css`.
- The theme, the base layout and the shared buttons go to `page/js/shell/`.
- The CSS stays inlined into the page: no new request, no new endpoint.

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency, no build step.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/page/app.css` — removed.
- `apps/dashboard/page/js/{shell,ship,drawers,setup,pr,chat,alerts,stats,checklist}/*.css` — new, 22 files.
- `apps/dashboard/page/styles.mjs` — new: `CSS_FILES` and `pageCss()`.
- `apps/dashboard/server.mjs` — `pageCss()` at the `<!--@CSS-->` mark.
- 8 test files that read `app.css` now read `pageCss()` or the one CSS file they check.
- `apps/dashboard/test/page-styles.test.mjs` — new: every CSS file below `page/` is in `CSS_FILES` once, exists, and is under 800 lines.
- `AGENTS.md`, `apps/dashboard/AGENTS.md` (the rule "Page CSS files stay in cascade order"), `docs/plans-dashboard.md`, `apps/plans-mac/src/main.swift` (a comment) — the new file names.

## Steps

1. Cut `app.css` into 22 files, add `styles.mjs`, use `pageCss()` in the server, update the tests and the docs. Done.
2. Add the unit test. Done.

## How to verify

- `pageCss()` compared with `cmp` against the `app.css` of main: identical.
- `node --test --test-timeout=600000` on page-styles, dashboard-chat, header, insights, page-checklist, page-sprints-a, page-sprints-b, sessions-page, not-ready, page-modules and page-layout test files: 95 tests, 95 pass.
- The full suite runs once at the end of the lane.

## Open items

- None.
