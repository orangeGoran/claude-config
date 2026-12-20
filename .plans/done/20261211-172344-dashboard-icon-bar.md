# Plan: The icon bar and the side bar

- **Base**: main
- **Parent**: .plans/done/20261211-172343-dashboard-navigation-parent.md
- **Tickets**: #95
- **Sprint**: dashboard-navigation
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Plan 1 of the Dashboard navigation parent plan. The dashboard gets a thin icon bar at its left edge, as in VS Code: 🗂 Plans, 💬 Chats, ⚓ Ship, 📊 Stats and, at the bottom, ⚙ Settings. ⌘B (Ctrl+B on other systems) and a click on 🗂 show or hide the plan list, and the page remembers the choice. The header loses the Ship / Stats switch, **＋** and **💬**; it keeps **⋯**, **Code**, the project picker, the Plan / Files switch and the tabs. Until plan 3 builds the Chats side view, 💬 in the icon bar opens today's chat list. At 600 px or less, the plan list starts hidden, so the plan view gets the full width (ticket #95). In Shipyard, ⌘B shows or hides the side bar, and View → Board moves to ⇧⌘B.

Example, end to end (made-up values):

1. Ana opens `http://127.0.0.1:4899/dashboard` at 1440 px. At the left edge, the icon bar shows 🗂 (pressed), 💬 with a blue `1` (one chat works), ⚓ (current page), 📊 and ⚙. The header starts with **⋯**, **Code** and the picker; it has no Ship / Stats switch, no **＋** and no **💬**.
2. Ana presses ⌘B. The plan list and its divider hide; the plan view takes the width. 🗂 is no longer pressed. She reloads the page: the list stays hidden (`localStorage` `dash-side-hide` is `1`).
3. She clicks 🗂. The list shows again, and `dash-side-hide` is removed.
4. She opens ⋯ → Board. The board hides the list as before. She clicks 🗂: the board closes, and the plan list shows.
5. She clicks 📊. Insights opens at `/insights`, and 📊 is the current page. She clicks 🗂: the Dashboard opens with the list.
6. She clicks 💬. The ⌘K palette opens with only the chats, as the header button did. Its **＋ New chat** row opens the new-session sheet.
7. Ana opens the page at 390 px. The plan list starts hidden, and the plan view uses the width next to the icon bar. She taps 🗂, then a plan row: the plan opens and the list hides again. The narrow start does not change `dash-side-hide`.
8. In Shipyard, ⌘B hides the side bar, and ⇧⌘B opens the board.

## Context

- Parent plan sections: Goal; "Decisions taken by the owner (2026-12-11, in the chat)" (Layout, ⌘B); "Plans, in order" item 1.
- Decisions taken for this plan: question 1 A (2026-12-11, in the chat) — ⌘B shows or hides the side bar, and Shipyard's View → Board moves to ⇧⌘B. The layout and ⌘B decisions of the parent plan.
- Open decisions this plan does not take: none. The peek and the search are plan 2; the Chats side view is plan 3; the other keys are plan 4.
- Ticket #95 (the plan view is a thin column at 390 px, found by the browser test of PR #94): the narrow start of step 4 fixes it. The browser test checks it.
- Shared file with the dashboard split: split plan 16 ([#162](https://github.com/orangeGoran/claude-config/issues/162), the rest of `app.js`) moves the key handler, the palette and `window.dashboard` out of `app.js`. The two plans run at the same time (no Waits for: a shared file is not a code dependency). The PR that merges second runs `/merge-parent` and carries the 4 `app.js` spots of step 7 into the modules that hold those blocks then. Split plans 12 (#140, the entry rename) and 17 (#163, feature folders) only move files, `activity-bar.js` and `.css` included.
- Old data: the only stored value is the new `dash-side-hide` key; a browser without it shows the list. The old `dash-side-w` width key stays in use. No fix-up.

## Decisions taken for the owner

- **D1 — 🗂 and ⌘B are one action, `toggleSideBar()`.** When a view hides the list by itself (Stats, the Board, Files changed), the action leaves that view and shows the list: Stats → `showDashboard()`, and then it checks the view again, because `showInsights()` keeps the Dashboard query and `showDashboard()` reads it back with `readUrl(true)` (`view=board` brings the Board back, `tab=files` brings Files changed back): it then leaves the Board or Files changed as below; the Board → `leaveBoard()` (the page's own exit, bound to `#boardExit`: it clears the open plan and goes through `renderEmptyDetail()` → `syncUrl()`, so `view=board` leaves the address; `showBoard(false)` would keep it); Files changed → a click on `#rback`. Else it flips the hidden state. Reason: a key with no visible effect would look broken.
- **D2 — The hidden state is saved only from a wide window.** `dash-side-hide` is `1` or absent. At 600 px or less (the same `max-width:600px` as `base.css`), the list starts hidden, a click that opens a plan row hides it again (the same rule as the row handler in `page/js/ship/plans.js`: an `.item[data-key]` click whose target has no `data-check`, so a tick of the queue box keeps the list), and nothing is saved. Reason: the phone layout must not change the desktop choice.
- **D3 — The page links keep their ids.** ⚓ is `<a id="pageDash" href="/dashboard">` and 📊 is `<a id="pageIns" href="/insights">`, now in the icon bar; `applyPage()` in `router.js` keeps setting `aria-current` on them. A plain click switches the page in place; ⌘, Ctrl or Shift click opens the link in a new tab (the `plainClick` rule of today's switch). The 3D swap animation of the header switch goes. Reason: fewer changes; the links still work without the script.
- **D4 — 💬 keeps its id and its count.** `#chatsBtn` and `#chatsN` move into the icon bar; `drawChatsBtn()` and the `openSearch('chat')` click in `top-menu.js` stay as they are. Plan 3 changes what the click does. Reason: one change at a time.
- **D5 — ＋ goes without a new place.** ⌃N (⌘N in Shipyard, Alt+N elsewhere), the palette action "New session" and the **＋ New chat** row of the 💬 list still open the sheet. Reason: owner decision; plan 3 puts **＋ New** in the Chats side view.
- **D6 — 🗂 shows "pressed" only while the list is on screen.** `aria-pressed` is `true` when the list is not hidden and no view hides it; a `MutationObserver` on the `body` class keeps it right when Stats, the Board or Files changed opens or closes. Reason: the icon tells the truth in every view.
- **D7 — In Shipyard, only the menu takes ⌘B.** The page's ⌘B line runs only when `nativeMenu` is false (Shipyard calls `useNativeMenu()` once its header is the title bar). Reason: if the key reached both the menu item and the page handler, the list would hide and show again; ⌘K does not have this risk, because a second `openSearch()` call does no harm.
- **D8 — The tour shows the list.** `startTour()` calls `showSideBar()` (it leaves the Board or Files changed, as D1 does, and shows the list for this page, no save), because its steps point at `aside` and `.launchbar`, which have no box while the list is hidden.

## Hard rules

- **Restart after dashboard changes:** the plan changes `page/` files. The run is in a worktree and does not restart; its report lists under Open items: "after the merge and git pull, run `npm run restart`, then `npm run build-app` for the Shipyard menu keys".
- **No npm dependencies:** plain browser JS, CSS and Swift. No package.
- **Public repo: no private data:** the tests use made-up names; the docs name no private path.
- **Global rules affect every project:** not touched; no change to the root `CLAUDE.md` or `skills/`.
- **Never stop processes by name:** the browser test starts a test dashboard on a free port (`DASH_PORT=<port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`) and stops it by its PID.
- **Tests for logic changes:** the pure helpers of `activity-bar.js` get `apps/dashboard/test/dashboard-activity-bar.test.mjs`; the page structure, the key and the hook get checks there and in the changed page tests; the Shipyard menu keys in `apps/plans-mac/test/build.test.mjs`.
- **Docs: current state only:** `docs/plans-dashboard.md` gets an "Icon bar and side bar" section and updated lines, in ASD-STE100, one line per paragraph, no history.

## Contracts

The project has no shared contract source. Changed:

- The Shipyard hook contract (`window.dashboard`): new hook `toggleSideBar`. Consumer: `apps/plans-mac/src/main.swift` (the new View → Side Bar item). The hook contract test lists it.
- The page markup that tests read: `#home`, `#newBtn` leave `page.html`; `#chatsBtn`, `#chatsN`, `#pageDash`, `#pageIns` move into `#actbar`. The Shipyard title bar script reads only `header.mainhd`, `.hdl`, `#hdtabs`, `#stabs`, `.hright` (`apps/plans-mac/AGENTS.md`); they stay.

No endpoint changes.

## Reference implementation

- Closest existing pattern: the plan list divider in `page/js/files/selected-lines.js` (`setSideWidth()`, the `dash-side-w` key, the `asplit` handlers) for a remembered layout choice; the view classes that hide the list (`body.boardview aside` in `page/js/ship/board.css`, `body.insightsview aside` in `page/js/stats/insights.css`, `body.review aside` in `page/js/pr/review.css`); the page switch wiring in `page/js/shell/top-menu.js` (`initTopMenu()`, `plainClick`, the `home` click) and `page/js/shell/router.js` (`applyPage()`, `showDashboard()`, `showInsights()`); the global key handler in `page/app.js` (the ⌘K line `(IS_MAC ? e.metaKey : e.ctrlKey) && e.code === 'KeyK'`) and the `window.dashboard` object with `tabHook()`; the Shipyard menu line `NSMenuItem(title: "Board", action: #selector(board(_:)), keyEquivalent: "b")` and `@objc func board(_ sender: Any?) { call("toggleBoard()") }`.
- Files read end to end for this plan: `apps/dashboard/page/page.html`, `apps/dashboard/page/js/shell/top-menu.js`, `apps/dashboard/page/js/shell/router.js`, `apps/dashboard/page/styles.mjs`, `apps/dashboard/AGENTS.md`, `apps/plans-mac/AGENTS.md`; read in part: `apps/dashboard/page/app.js` (`keysOwned`, the global keydown handler, `window.dashboard`, `applyView()`, `showBoard()`), `apps/dashboard/page/js/files/selected-lines.js` (`setSideWidth()`, the `rback` handlers, the `review` class), `apps/dashboard/page/js/shell/base.css` (the header, `.pagetabs`, `aside`, the 600 px media rule), `apps/dashboard/page/js/setup/tour.js` (`TOUR`), `apps/plans-mac/src/main.swift` (the View menu, `board()`), `apps/plans-mac/test/build.test.mjs` (the hook and key tests), `apps/dashboard/test/dashboard-insights.test.mjs` (the page switch test), `apps/dashboard/test/dashboard-sessions-page.test.mjs` (the chats and new-session checks), `apps/dashboard/test/insights-math.test.mjs` (a module test).
- Mirror:
  - `setSideWidth()` + `dash-side-w` → `applySide()` + `dash-side-hide` in `page/js/shell/activity-bar.js`.
  - the `home` click handler and `plainClick` of `top-menu.js` → the `pageDash` / `pageIns` click handlers in `activity-bar.js`.
  - `body.boardview aside, body.boardview #asplit { display:none; }` → `body.sidehide aside, body.sidehide #asplit { display:none; }` in `page/js/shell/activity-bar.css`.
  - the ⌘K line of the global handler → a ⌘B line next to it.
  - `toggleBoard: tabHook(toggleBoard)` → `toggleSideBar: tabHook(toggleSideBar)`; `board()` in Swift → `sideBar()`.
  - `page/js/insights-math.js` + `test/insights-math.test.mjs` → `page/js/shell/activity-bar.js` + `test/dashboard-activity-bar.test.mjs`.
- Deviations: the icon bar is a new `<nav>` in `.wrap`, not part of the header — the Shipyard title bar script owns the header row and reads only its parts.

## Affected files

- `apps/dashboard/page/page.html` — modified: the `#actbar` nav before `aside`; `#home`, `#newBtn` and `#chatsBtn` leave the header.
- `apps/dashboard/page/js/shell/activity-bar.js` — new: the pure helpers sideStartHidden, sideStep and sidePressed; applySide, toggleSideBar and initActivityBar.
- `apps/dashboard/page/js/shell/activity-bar.css` — new: the icon bar, its buttons and badge, and the sidehide rule.
- `apps/dashboard/page/styles.mjs` — modified: activity-bar.css after base.css.
- `apps/dashboard/page/js/shell/base.css` — modified: the .pagetabs, .pagetab and pt-in / pt-out rules go.
- `apps/dashboard/page/js/shell/top-menu.js` — modified: the home click handler, plainClick, the router import and the newBtn line go; alignHeaderSwitch is exported.
- `apps/dashboard/page/js/shell/router.js` — modified: the home title line in applyPage goes.
- `apps/dashboard/page/js/setup/tour.js` — modified: a first step for the icon bar; the menu-bar step points at the header group, not home; the tour shows the list first.
- `apps/dashboard/page/app.js` — modified: the import and the initActivityBar call, the ⌘B line of the global key handler, the toggleSideBar hook.
- `apps/plans-mac/src/main.swift` — modified: View → Side Bar on ⌘B, View → Board on ⇧⌘B, the sideBar action.
- `apps/plans-mac/test/build.test.mjs` — modified: the hook list and the key map.
- `apps/dashboard/test/dashboard-activity-bar.test.mjs` — new: unit and page checks.
- `apps/dashboard/test/dashboard-insights.test.mjs` — modified: the page switch test reads the icon bar.
- `apps/dashboard/test/dashboard-sessions-page.test.mjs` — modified: the chatsBtn markup check and the newBtn check.
- `apps/dashboard/test/dashboard-state.test.mjs` — modified: the header check no longer expects the home switch.
- `apps/dashboard/page/js/files/selected-lines.js` — modified: the divider drag measures from the list's left edge.
- `docs/plans-dashboard.md` — modified: the "Icon bar and side bar" section and the lines that name the header switch, ＋, 💬 and ⌘B.
- `docs/roadmap.md` — modified: the parent plan line says plan 1 is built (the pipeline run's doc step).
- `changelog.d/20261211-dashboard-icon-bar.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `initActivityBar`, `toggleSideBar` | `page/js/shell/activity-bar.js` | named exports | `page/app.js` (`import … from './js/shell/activity-bar.js'`) | the server serves `page/js/<folder>/<file>.js` with no change (dashboard AGENTS.md) |
| `alignHeaderSwitch` | `page/js/shell/top-menu.js` | named export (new) | `page/js/shell/activity-bar.js` (`import … from './top-menu.js'`) | none |
| `activity-bar.css` | `page/js/shell/activity-bar.css` | — | — | `CSS_FILES` in `page/styles.mjs` |
| `toggleSideBar` hook | `page/app.js` `window.dashboard` | `window.dashboard` | `main.swift` `call("toggleSideBar()")` | the hook contract test in `apps/plans-mac/test/build.test.mjs` |

## Breaking changes

- `#home` (the Ship / Stats switch) leaves the page. Consumers: `top-menu.js` (its click handler, removed), `router.js` (`applyPage()` sets its title, removed), `tour.js` (the menu-bar step, repointed), `test/dashboard-insights.test.mjs` (updated). Found with `grep -rn "'home'\|pagetab" apps/dashboard/page apps/dashboard/test apps/plans-mac`.
- `#newBtn` leaves the page. Consumers: `top-menu.js` (removed line), `test/dashboard-sessions-page.test.mjs` (updated). Found with `grep -rn newBtn apps docs`.
- Shipyard ⌘B changes from Board to Side Bar; Board is ⇧⌘B. Consumers: `docs/plans-dashboard.md` "Mac app" table; `build.test.mjs`.

## Steps

1. Create `apps/dashboard/page/js/shell/activity-bar.js` with three pure exports, each with a doc comment in ASD-STE100:
   - `sideStartHidden(saved, narrow)` → `true` when `narrow`, else `saved === '1'`.
   - `sideStep(hidden, blocked)` → `{ hidden: false, leave: blocked }` when `blocked` is `'insights'`, `'board'` or `'review'`; else `{ hidden: !hidden, leave: '' }`.
   - `sidePressed(hidden, blocked)` → `!hidden && !blocked`.
   No top-level `document` access.
2. In the same file, add `export const sideState = { hidden: false }`, and `initActivityBar(operations)` with `ctx` = `{ byId, openSettings, leaveBoard, get boardOn }`:
   - `narrow()` = `matchMedia('(max-width:600px)').matches`; `blockedNow()` = `'insights'` when `routerState.pageNow === 'insights'`, `'board'` when `ctx.boardOn`, `'review'` when `document.body.classList.contains('review')`, else `''`.
   - `applySide()`: `document.body.classList.toggle('sidehide', sideState.hidden)`; `#actPlans` `aria-pressed` = `sidePressed(...)`; then `alignHeaderSwitch()` at once (export it from `top-menu.js`), so the header edge that Files changed keeps is never the edge of a list that is already hidden (the `ResizeObserver` call comes later).
   - `toggleSideBar()` (exported): run `sideStep()`; leave the view (D1: `'insights'` → `showDashboard()`, then `blockedNow()` again; `'board'` → `ctx.leaveBoard()`; `'review'` → `ctx.byId('rback')?.click()`); set `sideState.hidden`; `applySide()`; when not `narrow()`, write or remove `dash-side-hide` in a `try`.
   - `showSideBar()` (exported, for the tour, D8): leave a view that hides the list, with the same code as `toggleSideBar()` (one shared inner `leaveBlocking()` that runs the D1 leave until `blockedNow()` is `''`, at most 3 passes, so a leave that fails cannot loop forever); then `sideState.hidden = false`; `applySide()`; no save.
   - At init: `sideState.hidden = sideStartHidden(localStorage value, narrow())` (read in a `try`); `applySide()`; a `MutationObserver` on `document.body` `class` calls the `aria-pressed` paint; `#actPlans` click → `toggleSideBar()`; `#actSettings` click → `ctx.openSettings()`; `#pageDash` / `#pageIns` click: a plain click (`const plainClick = (e) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.button);`, moved from `top-menu.js`) prevents the default and calls `showDashboard()` or `showInsights()` when that page is not open; a `#side` click while `narrow()`, where `e.target.closest('.item[data-key]')` is set and `e.target.dataset.check` is not (D2; use `closest()` on the target only: the row handler's `renderList()` has already replaced the row, so a `#side.contains()` check would fail), sets hidden and calls `applySide()` (no save).
   Import `routerState`, `showDashboard`, `showInsights` from `./router.js`.
3. Create `apps/dashboard/page/js/shell/activity-bar.css`: `.actbar` (a column, `width:calc(48px * var(--fs))`, `flex-shrink:0`, `border-right:1px solid var(--line)`, `background:var(--panel)`), `.actbtn` (40 px square, no fill, `color:var(--dim)`; hover `var(--fg)`), `.actbtn[aria-pressed="true"], .actbtn[aria-current="page"]` (a 2 px `var(--accent)` left border, `color:var(--fg)`), `.actsep`, `.actgrow` (`flex:1`), `.actbtn #chatsN` as a small badge at the button corner (the selector needs the class: `palette.css`, which loads later, has a `#chatsN` margin and padding rule), and `body.sidehide aside, body.sidehide #asplit { display:none; }`, and in a `@media (max-width:600px)` block `aside { max-width:calc(100vw - 80px - 48px * var(--fs)); }` (the `base.css` limit does not count the icon bar). Add `'js/shell/activity-bar.css'` right after `'js/shell/base.css'` in `CSS_FILES` of `apps/dashboard/page/styles.mjs`.
4. In `apps/dashboard/page/page.html`: remove `<h1 id="home" …>…</h1>`, `#newBtn` and `#chatsBtn` from `.hdl`. Insert, as the first child of `.wrap`, `<nav id="actbar" class="actbar" aria-label="Views">` with, in order: `<button id="actPlans" class="actbtn" aria-pressed="true" aria-label="Plans" title="Plans: show or hide the plan list (⌘B; Ctrl+B on Windows and Linux)">🗂</button>`, `<button id="chatsBtn" class="actbtn" title="All chats" aria-label="All chats">💬<span id="chatsN" class="chip" hidden></span></button>`, `<span class="actsep"></span>`, `<a class="actbtn" id="pageDash" href="/dashboard" title="Ship: the plans" aria-label="Ship">⚓</a>`, `<a class="actbtn" id="pageIns" href="/insights" title="Stats: the run log" aria-label="Stats">📊</a>`, `<span class="actgrow"></span>`, `<button id="actSettings" class="actbtn" title="Settings" aria-label="Settings">⚙</button>`.
5. In `apps/dashboard/page/js/shell/base.css`, remove the `.pagetabs` and `.pagetab` rules, the `pt-in` / `pt-out` keyframes and their reduced-motion rule, with their comment; in the comment above `header.mainhd`, replace "Ship | Stats, the ⋯ menu" with "the ⋯ menu".
6. In `apps/dashboard/page/js/shell/top-menu.js`: remove the `router.js` import, `plainClick`, the `byId('home')` click handler with its comment, the `byId('newBtn')` line, and `openNewSession` from the `initTopMenu()` destructuring (and from its call in `app.js`), as nothing in `top-menu.js` uses it then. Keep the `chatsBtn` line and `drawChatsBtn()`. Export `alignHeaderSwitch()` (add `export`; its doc comment stays). In `apps/dashboard/page/js/shell/router.js` `applyPage()`, remove the `ctx.byId('home').title = …` line. In `apps/dashboard/page/js/files/selected-lines.js`, the `asplit` pointer drag sets the width relative to the list's left edge: `setSideWidth(ev.clientX - document.querySelector('aside').getBoundingClientRect().left)` (today it passes `ev.clientX`, which would add the icon bar's width).
7. In `apps/dashboard/page/app.js`: import `initActivityBar, toggleSideBar` from `./js/shell/activity-bar.js`; after the `initTopMenu(...)` call, call `initActivityBar({ byId, openSettings, leaveBoard, get boardOn() { return boardOn; } })`; in the global keydown handler, after `if (open) return;`, add `if (!nativeMenu && (IS_MAC ? e.metaKey : e.ctrlKey) && e.code === 'KeyB' && !e.altKey && !e.shiftKey) { e.preventDefault(); return toggleSideBar(); }` (D7; `nativeMenu` is the `let` next to `useNativeMenu()`, declared before the handler runs); add `toggleSideBar: tabHook(toggleSideBar)` to `window.dashboard`; in the empty 💬 list text of the palette, replace `'No chats yet. Press ＋ (' + … + ') to ask about a project.'` with `'No chats yet. Press ' + (IS_MAC ? '⌃N' : 'Alt+N') + ' to ask about a project.'`.
8. In `apps/dashboard/page/js/setup/tour.js` `TOUR`: add a first step `{ el: () => byId('actbar'), title: 'The icon bar', body: '🗂 shows or hides the plan list (⌘B). 💬 lists the chats. ⚓ Ship shows the plans, 📊 Stats shows the run log. ⚙ opens Settings.' }`; in the menu-bar step, replace `byId(ctx.nativeMenu ? 'home' : 'hdmenuBtn')` with `ctx.nativeMenu ? document.querySelector('.mainhd .hdl') : byId('hdmenuBtn')`; import `showSideBar` from `../shell/activity-bar.js` and call it in `startTour()` on the line right after `setPage('dashboard'); syncUrl();` (D8; the test in `dashboard-insights.test.mjs` checks that `startTour()` starts with that line).
9. In `apps/plans-mac/src/main.swift`: change the Board line to `keyEquivalent: "B"`; add before it `item(view, NSMenuItem(title: "Side Bar", action: #selector(sideBar(_:)), keyEquivalent: "b"))`; add `@objc func sideBar(_ sender: Any?) { call("toggleSideBar()") }` next to `board()`.
10. In `apps/plans-mac/test/build.test.mjs`: add `'toggleSideBar'` to the sorted list of the hook test and rename it "eighteen"; in the key test set `b: 'toggleSideBar()'` and add `B: 'toggleBoard()'`.
11. Write `apps/dashboard/test/dashboard-activity-bar.test.mjs` (see Tests).
12. Update `apps/dashboard/test/dashboard-insights.test.mjs` ("the page: the Ship | Stats switch …"): read `#pageDash` and `#pageIns` from the `<nav id="actbar"` block; replace the `home` handler checks with checks on the `pageDash` / `pageIns` handlers and `plainClick` in `activity-bar.js`; remove the two `.pagetab` / `pt-in` CSS checks (step 5 deletes those rules) and assert that `pageCss()` has no `.pagetabs`; assert that `page.html` has no `id="home"`. Update `apps/dashboard/test/dashboard-state.test.mjs`: its check `<div class="hdl"><h1 id="home" class="pagetabs"><a ` becomes a check that `.hdl` starts with `#hdmenuBtn` (no icon before it), with the same message.
13. Update `apps/dashboard/test/dashboard-sessions-page.test.mjs`: the `chatsBtn` regex takes `class="actbtn"` inside `#actbar`; replace the `newBtn` match with `assert.doesNotMatch(page, /id="newBtn"/)`.
14. Update `docs/plans-dashboard.md`: a new section "Icon bar and side bar" before "Tabs and keyboard shortcuts" (the five icons, ⌘B / Ctrl+B and the 🗂 click, what happens in Stats, the Board and Files changed, the saved choice, the start at 600 px or less); the Quick reference line "See what the runs cost" (📊 in the icon bar); the Insights line about the page switch; the "Tabs and keyboard shortcuts" first line (the tabs are right of **⋯**, **Code**, the picker and the switch); a ⌘B / Ctrl+B row in its key table; the "New session" line (no **＋** button); the project chat line (**💬** is in the icon bar); the Mac app table (⌘B Side bar, ⇧⌘B Board); the hook list (`toggleSideBar()`); the View menu list (Side Bar); the Insights line "Back on **Ship**" (⚓ in the icon bar); the known limit "can take ⌘K, ⌘L and ⌘B before the menu" (⌘B is now the side bar).
15. Update `docs/roadmap.md`: in the "Dashboard navigation" parent line, mark plan 1 as built with its `.plans/done/` path.
16. Add `changelog.d/20261211-dashboard-icon-bar.yaml` with `/changelog-entry` (kind `changed`, audience `both`, scope `dashboard`, with a `customer` `en` text: the README asks for `both` on a changed screen), and run `node .claude/scripts/changelog-validate.mjs --base origin/main` (must print `PASS`).

## Tests

### Unit tests

`apps/dashboard/test/dashboard-activity-bar.test.mjs`, which imports `../page/js/shell/activity-bar.js`:

- `sideStartHidden`: `(null, false)` → false; `('1', false)` → true; `(null, true)` → true; `('0', false)` → false. Proves the saved choice and the narrow start.
- `sideStep`: `(false, '')` → `{ hidden: true, leave: '' }`; `(true, '')` → `{ hidden: false, leave: '' }`; `(true, 'board')`, `(false, 'insights')`, `(false, 'review')` → `{ hidden: false, leave: <view> }`. Proves D1: a key in a view that hides the list leaves the view.
- `sidePressed`: `(false, '')` → true; `(true, '')` → false; `(false, 'board')` → false. Proves D6.
- Page checks (text of the files): `page.html` has `<nav id="actbar"` before `<aside>`, with `actPlans`, `chatsBtn`, `pageDash`, `pageIns`, `actSettings` in this order; `.hdl` has no `id="home"`, `id="newBtn"` or `id="chatsBtn"`; `app.js` has the ⌘B line with `!nativeMenu` after `if (open) return;`, `initActivityBar({ byId, openSettings, leaveBoard,`, and no `Press ＋` text; `activity-bar.js` has the narrow `#side` rule with `.item[data-key]` and `dataset.check`; `selected-lines.js` passes `ev.clientX - ` the list's left edge to `setSideWidth`; `tour.js` calls `showSideBar()` in `startTour()`; in `activity-bar.js`, `toggleSideBar()` and `showSideBar()` both call `leaveBlocking()`, and `leaveBlocking()` calls `blockedNow()` again after `showDashboard()` (D1); and `toggleSideBar: tabHook(toggleSideBar)` in `window.dashboard`; `CSS_FILES` lists `js/shell/activity-bar.css` right after `js/shell/base.css`; `pageCss()` holds `body.sidehide aside, body.sidehide #asplit { display:none; }`; `activity-bar.js` writes `dash-side-hide` only behind `!narrow()`.

`apps/plans-mac/test/build.test.mjs`: the hook list has `toggleSideBar`; ⌘b → `toggleSideBar()`, ⌘B → `toggleBoard()`.

### End-to-end tests

None: the plan adds no endpoint. The browser test covers the clicks and keys.

### Harness constraints

The node tests read the page as text and cannot click or press keys; `localStorage`, `matchMedia` and the `MutationObserver` need a real browser. Those checks go into the Browser test. The Shipyard menu keys need the built app; the owner checks them after `npm run build-app` (Open item in the run report: ⌘B hides and shows the side bar once per press, ⇧⌘B opens the board).

### AI output

None.

## Browser test

- Routes: `/dashboard` (a plan open, the checklist of a group, the Board), `/insights`.
- Siblings: the Board (`body.boardview`), Insights (`body.insightsview`) and Files changed (`body.review`) also hide the plan list; each must work with 🗂 and ⌘B. The header Plan / Files switch must still line up with the list's right edge (`alignHeaderSwitch()`), and fit its content when the list is hidden.
- Same in every place: 🗂 click and ⌘B in each view.

  | View | 🗂 click | ⌘B (Ctrl+B) |
  | --- | --- | --- |
  | Plan open, list on | list hides, `dash-side-hide` = `1` | same |
  | Plan open, list hidden | list shows, key removed | same |
  | Board | board closes, list shows | same |
  | Stats | `/dashboard` opens, list shows | same |
  | Board, then ⋯ → Stats | `/dashboard` opens with no Board and no `view=board` in the address, list shows | same |
  | A plan in Files changed, then ⋯ → Stats | `/dashboard` opens on the plan (not Files changed), list shows | same |
  | Board with a plan open beside it | board closes, address has no `view=board`, reload shows no Board | same |
  | Files changed | back to the plan, list shows | same |

- Also check: drag the divider, reload, and the list keeps the dragged width (no extra 48 px); hide the list, open Files changed, go back: the Plan / Files switch fits its content and does not keep an old edge; at 390 px, tick a queue box: the list stays; the tour (⋯ → Add project → the tour) with the list hidden, and again with the Board open, shows the list and spotlights it and the launch bar; at 390 px with the list shown, the list leaves room for the plan area.

- Widths: 1440 px and 390 px with touch. At 390 px: the list starts hidden, the plan view is not a thin column (ticket #95), 🗂 shows the list, a plan tap hides it, and `dash-side-hide` does not change.
- Account and data: a test dashboard on a free port with a made-up project and two plans (the browser-test profile of `plans-dashboard`); start it as a background Bash task (`DASH_PORT=<port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`, allowed by `RUN_EXTRA_ALLOW`); before the first click, check that every project root in its `/api/state` is inside the test folder (dashboard AGENTS.md); stop it with TaskStop by its task id (its own process, never by name).
- What to compare: the old app on http://127.0.0.1:4899 against the new code. Must differ: the icon bar at the left; no Ship / Stats switch, **＋** or **💬** in the header; ⌘B hides the list; the 390 px plan view is wide. Must stay the same: the picker, ⌘K, ⌃N, the 💬 count, the Board, Insights and Files changed.

## How to verify

```bash
node --test apps/dashboard/test/dashboard-activity-bar.test.mjs
node --test apps/dashboard/test/dashboard-insights.test.mjs
node --test apps/dashboard/test/dashboard-sessions-page.test.mjs
node --test apps/plans-mac/test/build.test.mjs
node --test apps/dashboard/test/dashboard-state.test.mjs
node --test apps/dashboard/test/dashboard-header.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
