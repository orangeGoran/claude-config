# Plan: Move the rest of app.js to page modules

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md (item 16)
- **Tickets**: #162
- **Waits for**: nothing (the server and page lanes are merged)

## Goal

The feature code that was still in `apps/dashboard/page/app.js` moves to browser modules below `apps/dashboard/page/js/`, per the target page layout: the top menu and page-wide parts to `shell/`, the Ship views to `ship/`, the chat to `chat/`, the PR view to `pr/`, Files changed to `files/`, the drawers to `drawers/`, and shared leaf modules to the top of `page/js/`. Each file stays under 800 lines. No endpoint changes; nothing changes for the user.

Example, end to end:

1. Today a fix to the ⌘K command palette (for example how it ranks a plan) means a search in `app.js` (3,896 lines) for `paletteMatch` and `paletteDraw`.
2. After this plan, the palette and the Ctrl+Tab switcher are in `apps/dashboard/page/js/shell/palette.js` (343 lines); `app.js` is 772 lines and holds the page state, the `init*` calls that connect the modules, the first load and the tick.

## Decisions taken for the owner

- The ticket named nine areas (favicon mood ring, Mermaid, run log, session tabs, Ctrl+Tab switcher, command palette, board, new session sheet, sticky note). The owner decided that the same ticket also moves the address-bar code and the worktree view (decision 1A), and then all other feature code that no ticket named ("make leftovers a part of 162"). A new ticket for them would not run in parallel: every piece changes the same `app.js` lines and the same test files.
- Where a module already existed for the area, the code joined it: the address bar joined `shell/router.js` (the page switch), the mute code of the picker bell joined `shell/scope-menu.js`, the sidebar project groups joined `ship/left-menu.js`, the log pane open/close joined `chat/log.js`, and the Starting-list drag joined `ship/launch-bar.js`.
- New modules (lines): `shell/favicon-ring.js` (43), `mermaid.js` (212, a shared leaf next to `markdown.js`), `chat/log.js` (127), `shell/session-tabs.js` (325), `shell/palette.js` (343), `ship/board.js` (172), `chat/new-session.js` (190), `shell/sticky-note.js` (246), `pr/worktree-view.js` (63), `ship/launch-bar.js` (124), `drawers/lanes.js` (212, next to `lanes.css`), `shell/keys.js` (128), `files/image-view.js` (17), `shell/home.js` (8), `shell/state-poll.js` (121), `ship/plan-detail.js` (274), `pr/view.js` (165), `files/diff.js` (106), `files/dividers.js` (78), `shell/list-helpers.js` (99), `shell/copy.js` (75).
- `app.js` keeps the shared helpers that many modules use (`answer`, `post`, the project look `projLook`, the "Not pushed yet" state) and the page state. Each module gets the state it changes through getters and setters in its init context, as the earlier page modules do.
- Tests that cut code from `app.js` by its text now read the module that holds the code. Only the file paths, the end marker of a cut and a `ctx` stub changed; the changed test files hold the same number of checks as before (one local `pick` helper with an `assert.ok` became unused and its checks run through `pickMenu`, which has the same `assert.ok`).

## Hard rules

- Move code only: no endpoint, response or screen change.
- Each new file under 800 lines.
- No new npm dependency, no build step: the page loads the modules as browser ES modules.
- Restart after dashboard changes: `npm run restart` after the merge.

## Affected files

- `apps/dashboard/page/app.js` — the moved code leaves; it imports the modules and calls their `init*` functions.
- `apps/dashboard/page/js/shell/router.js`, `shell/scope-menu.js`, `ship/left-menu.js` — receive the address bar, the mute code and the sidebar project groups.
- The 21 new modules listed above.
- `apps/dashboard/test/page-modules-c.test.mjs` — new unit tests of the moved modules (diff parsing and drawing, divider bounds, list visibility, favicon titles, URL round trip, queue label, log loading, sticky-note bounds, group offer, Shipyard key hooks).
- Path updates in `dashboard-chat`, `dashboard-fleet`, `dashboard-header`, `dashboard-insights`, `dashboard-notifications`, `dashboard-page-layout`, `dashboard-page-pr-modules`, `dashboard-page-sprints-b`, `dashboard-palette`, `dashboard-plans`, `dashboard-scope-mute`, `dashboard-scope-page`, `dashboard-sessions-page`, `dashboard-tabs`, `detail-sig`, `markdown`, `not-ready` and `watch` (`.test.mjs`).

## Steps

1. Favicon mood ring and tab title → `shell/favicon-ring.js`. Done.
2. Mermaid → `mermaid.js`. Done.
3. Run log rows → `chat/log.js`. Done.
4. Session tabs → `shell/session-tabs.js`. Done.
5. Ctrl+Tab switcher and command palette → `shell/palette.js`. Done.
6. Board → `ship/board.js`. Done.
7. New session sheet → `chat/new-session.js`; the mute code → `shell/scope-menu.js`. Done.
8. Sticky note → `shell/sticky-note.js`. Done.
9. Address bar → `shell/router.js`. Done.
10. Worktree view → `pr/worktree-view.js`. Done.
11. Plan status save, queue bar and launch → `ship/launch-bar.js`. Done.
12. Suggest-batch drawer → `drawers/lanes.js`. Done.
13. Keyboard keys and the Shipyard hooks → `shell/keys.js`. Done.
14. Log pane, full-size picture, home screen → `chat/log.js`, `files/image-view.js`, `shell/home.js`; state polling → `shell/state-poll.js`; Starting-list drag → `ship/launch-bar.js`. Done.
15. Plan detail view → `ship/plan-detail.js`. Done.
16. PR tab drawing → `pr/view.js`; diff parsing and drawing → `files/diff.js`; Files-changed dividers → `files/dividers.js`. Done.
17. List helpers → `shell/list-helpers.js`; selection and copy helpers → `shell/copy.js`. Done.
18. Sidebar project groups → `ship/left-menu.js`. Done.
19. Unit tests `page-modules-c.test.mjs`. Done.
20. Review round 1: remove the 26 unused imports of `app.js`; move `linkActions` to `shell/router.js`, the Insights week tooltip to `stats/page.js` and the tab-strip wheel to `shell/session-tabs.js`; a guard test checks that `app.js` has at most 800 lines and uses every import (it fails on the first commit of this lane). Done.

## How to verify

- `node --test` on every test file that reads the page code (55 files): 486 tests, 486 pass after each step.
- `node --test apps/dashboard/test/page-modules-c.test.mjs`: 11 tests, 11 pass.
- `node --check` on `app.js` and every new module.
- The full suite runs once at the end of the lane.
- After the merge and `npm run restart`: the page loads, ⌘K opens the palette, Ctrl+Tab switches tabs, the Board, the sticky note and Files changed work as before.

## Open items

- `app.js` (772 lines) holds the page state, the `init*` calls with their contexts, the shared helpers, the first load and the tick. Plan 12 (#140) renames it to `page/js/main.js`; plan 17 (#163) moves the modules into feature folders.
- `shell/home.js` (8 lines) and `files/image-view.js` (17 lines) are small; plan 17 can fold them into their feature folders.
