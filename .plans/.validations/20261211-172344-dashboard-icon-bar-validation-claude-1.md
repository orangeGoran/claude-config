**Validation round:** 1

## Plan validation: 20261211-172344-dashboard-icon-bar.md

**Verdict:** APPROVE WITH CHANGES

The plan is well grounded: every symbol, line, selector and Swift line it names exists as stated (page.html:8 header group, top-menu.js:83-107, router.js:17, tour.js:20, base.css:31-46, board.css:35, review.css:70, insights.css:2, styles.mjs CSS_FILES, app.js:2691/2694/2712/2747-2752/2803, main.swift:622/686, build.test.mjs:124-154). Two D1 "leave the view" paths give the wrong state, one test file that breaks is missing, and the docs list misses three lines.

### Blocking issues

- [Discrepancy / wrong state] D1 and step 2 leave the Board with `ctx.showBoard(false)`. That function only sets `boardOn` and redraws (app.js:2803 `function showBoard(on) { boardOn = on; applyView(); renderBoard(); }`). It does not call `syncUrl()`, so the address keeps `?view=board` (syncUrl at app.js:407-423 runs only from renderEmptyDetail/renderDetail), a reload opens the Board again, a plan opened beside the board (`selected`) stays open with no `renderList()`, and Back is wrong. The real exit is `leaveBoard()` (app.js:2809, bound to `#boardExit` at app.js:3495), which clears `selected` and calls `renderEmptyDetail()` → `syncUrl()` (guide.js:43-45). — Fix: in D1, step 2 and the ctx object, leave the Board with `ctx.byId('boardExit').click()` (a script that drives the page clicks its buttons, apps/dashboard/AGENTS.md) or pass `leaveBoard` in ctx instead of `showBoard`.
- [Discrepancy / wrong state] D1 leaves Stats with `showDashboard()`. `showInsights()` saves `routerState.dashSearch = location.search` before it clears the board (router.js:25-27), and `showDashboard()` calls `ctx.readUrl(true)` (router.js:36), which sets `boardOn = q.get('view') === 'board'` (app.js:443). So Stats opened from the Board → 🗂 or ⌘B opens the Board again, the list stays hidden by `body.boardview`, `dash-side-hide` is already removed, and 🗂 is not pressed. This contradicts the Browser test row "Stats | `/dashboard` opens, list shows" and example step 5. — Fix: after `showDashboard()`, when `ctx.boardOn` is true, also leave the Board (same exit as above); add a unit/page check and a Browser test row "Board → Stats → 🗂".
- [Breaking change not listed] `apps/dashboard/test/dashboard-state.test.mjs:124` asserts `/<div class="hdl"><h1 id="home" class="pagetabs"><a /`. Step 4 removes `#home`, so `npm test` (the last "How to verify" command) fails. The file is not in Affected files or Breaking changes; the plan's own grep (`'home'\|pagetab`) misses it because the test quotes `id="home"`. — Fix: add the file to Affected files and Breaking changes, and a step that changes the assertion to `/<div class="hdl"><button id="hdmenuBtn"/` (the "no icon before the first header item" intent stays).
- [Breaking change incomplete] `apps/dashboard/test/dashboard-insights.test.mjs:313-314` assert the `.pagetab:not([aria-current="page"])` transform and the `.pagetabs.anim … pt-in` animation in the page CSS. Step 5 deletes those rules, but step 12 only names the switch block (284-286) and the `home` handler checks (369-373). — Fix: step 12 also removes (or inverts to `doesNotMatch`) lines 313-314, and line 373 (`plainClick` in top-menu.js) moves to activity-bar.js.

### Non-blocking concerns

- [Consistency] Step 2 inlines the plain-click test (`!(e.metaKey || e.ctrlKey || e.shiftKey || e.button)`) but step 12 checks "`plainClick` in `activity-bar.js`" and the Mirror line says the `plainClick` of top-menu.js moves. — Name it `const plainClick = (e) => …` in activity-bar.js (exported or not), so the test has one thing to match.
- [Docs] Step 14 misses three lines that become wrong: docs/plans-dashboard.md:311 (the `window.dashboard` hook list needs `toggleSideBar()`), :351 (the View menu list needs Side Bar), :252 ("Back on **Ship**" — the switch is now ⚓ in the icon bar). Line 392 ("can take ⌘K, ⌘L and ⌘B before the menu") should be read again for the new ⌘B meaning.
- [Stale UI text] app.js:2610 says "No chats yet. Press ＋ (⌃N) to ask about a project." The ＋ button leaves the page (D5). — Change it to name only the key (and the **＋ New chat** row), and add app.js to the step list for it.
- [Edge] The `#side` click rule (step 2) matches any `.item` row. A tick of the queue box (`input[data-check]`, plans.js:459/470) on a narrow screen would hide the list. — Match `.item[data-key]` and skip `e.target.closest('[data-check]')`, as the row handler does (plans.js:459).
- [Edge] The tour (tour.js:12 and :18) points at `aside` and `.launchbar`. With the list hidden (saved choice or the 600 px start), both have a zero box and the spotlight lands at the top-left corner. — In `startTour()` show the list (set `sideState.hidden = false` without a save, then `applySide()`), or skip those steps when `aside` has no width.
- [Edge] Flash on load: `page.html` ships `aria-pressed="true"` and no `sidehide` class; the saved hidden state applies only after the module runs, so the list can show for one frame. Acceptable, but say so or check it in the Browser test.
- [Edge] Narrow start is read once at init. A window that goes from wide to 600 px or less keeps the list, and one that goes from narrow to wide keeps it hidden with no saved key. State this as intended in D2 or add a `matchMedia` change listener.
- [Edge] At 390 px with the list shown, the icon bar (48 px) plus `aside { max-width:calc(100vw - 80px) }` (base.css:113) plus the `.wrap` padding (panel-frame.css:5) leave about 20 px for the plan view. That is fine while the list is temporary, but the Browser test should say what is expected there.
- [Shipyard, not verified] ⌘B is now handled by both the page key handler and the View → Side Bar menu item. `toggleSideBar` is the first toggle that both paths call (⌘K's `openSearch` is idempotent, app.js:2518), so a double delivery would hide and show again. The docs line 392 suggests WebKit gives the page the key first and a handled (`preventDefault`) key does not reach the menu, but this was not proven here. — Add to the owner's Open item after `npm run build-app`: "⌘B toggles the side bar once".
- [Estimate] Context says ticket #95 was found by the browser test of PR #94; not verified here (no `gh` call in this review).

### Edge cases the plan should address

- Board → Stats → 🗂 / ⌘B — `dashSearch` brings the Board back (router.js:25, app.js:443).
- Board with a card's plan open (`bpanel`) → 🗂 — `selected` and the URL must clear, as `leaveBoard()` does.
- Reload after leaving the Board by 🗂 — the URL must not hold `view=board`.
- Queue-box tick in the plan list at 600 px or less — must not hide the list.
- Tour started with the list hidden.
- ⌘B while the palette is open — the page returns at `if (open) return;` and `tabHook` blocks the Shipyard hook; say it does nothing (consistent with the other tab keys).
- ⌘B while a dialog owns the keys (`keysOwned()`) and while Monaco (Files changed) has the focus — the capture-phase handler runs first; the Browser test should press ⌘B in Files changed with the diff editor focused.
- Two browser windows: `dash-side-hide` is shared, but there is no `storage` listener; the other window keeps its state until reload (acceptable; say so).

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated — they do, but dashboard-state.test.mjs:124 and dashboard-insights.test.mjs:313-314 are missing consumers
- [x] Reference implementation mirrored, deviations justified (the `<nav>` in `.wrap` deviation is justified by the Shipyard header script, main.swift:71-81)
- [ ] Breaking changes for changed symbols listed (consumer search done) — dashboard-state.test.mjs:124 missing
- [x] Wiring & registration matches the code (CSS_FILES, app.js import, `window.dashboard` hook, main.swift `call(...)`, build.test hook list)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — no endpoint
- [x] Restart after dashboard changes respected (Open item with `npm run restart` and `npm run build-app`)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (test dashboard stopped by PID)
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected — docs/plans-dashboard.md:252, :311, :351 not in step 14
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` and `Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json; the test dashboard via `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in RUN_EXTRA_ALLOW of auto-pipeline.sh:76; no deny rule matches)

```
Update the plan at .plans/20261211-172344-dashboard-icon-bar.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In D1, step 2 and the initActivityBar ctx, leave the Board with the real exit (ctx.byId('boardExit').click(), or pass leaveBoard), not showBoard(false). showBoard(false) does not call syncUrl, so ?view=board stays in the address and a card's plan stays open. (evidence: apps/dashboard/page/app.js:2803, app.js:2809, app.js:3495, js/setup/guide.js:43-45)
2. In D1 and step 2, after showDashboard() from Stats, leave the Board too when ctx.boardOn is true: showDashboard restores dashSearch with view=board, so the list stays hidden. Add a Browser test row "Board → Stats → 🗂". (evidence: apps/dashboard/page/js/shell/router.js:25-27 and :36, app.js:443)
3. Add apps/dashboard/test/dashboard-state.test.mjs to Affected files and Breaking changes, with a step that changes the assertion /<div class="hdl"><h1 id="home" class="pagetabs"><a / to /<div class="hdl"><button id="hdmenuBtn"/. (evidence: apps/dashboard/test/dashboard-state.test.mjs:124)
4. In step 12, also remove or invert the .pagetab / .pagetabs.anim CSS assertions, and move the plainClick assertion to activity-bar.js. (evidence: apps/dashboard/test/dashboard-insights.test.mjs:313-314, :373)

SHOULD FIX:
1. Declare const plainClick in activity-bar.js (step 2), so step 12 can match it. (evidence: apps/dashboard/page/js/shell/top-menu.js:98)
2. Add to step 14: the window.dashboard hook list gets toggleSideBar(); the View menu list gets Side Bar; the "Back on Ship" sentence names ⚓; read the ⌘B known limit again. (evidence: docs/plans-dashboard.md:252, :311, :351, :392)
3. Change the empty 💬 list text "No chats yet. Press ＋ (⌃N) …": the ＋ button is gone. Add app.js to the step for it. (evidence: apps/dashboard/page/app.js:2610)
4. Make the narrow #side click rule match .item[data-key] and skip clicks on [data-check] (the queue box). (evidence: apps/dashboard/page/js/ship/plans.js:457-470)
5. Make startTour show the list (no save) or skip the aside and .launchbar steps when the list is hidden. (evidence: apps/dashboard/page/js/setup/tour.js:12, :18, :29-39)
6. Add to the Shipyard Open item: "⌘B toggles the side bar once (page key and menu item both call toggleSideBar)". (evidence: apps/plans-mac/src/main.swift:686, apps/dashboard/page/app.js:2518)

ADD THESE EDGE CASES:
- Board with a card's plan open → 🗂: the plan and ?view=board clear; a reload shows the list.
- Board → Stats → 🗂 / ⌘B: the Dashboard opens with the list, not the Board.
- Queue-box tick at 600 px or less: the list stays.
- Tour started with the list hidden.
- ⌘B with the palette open, with a dialog open, and with the Files changed diff editor focused.
- A window resized across 600 px after load (say what happens).
- Two windows share dash-side-hide with no storage listener (say so).

Do not change anything the validation did not flag.
```
