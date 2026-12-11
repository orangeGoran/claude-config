**Validation round:** 2

## Plan validation: 20261211-172344-dashboard-icon-bar.md

**Verdict:** APPROVE WITH CHANGES

Round 1 fixes: all landed and are consistent across D1/D2/D7/D8, Steps, Tests and Browser test. Checked against the source:

- `leaveBoard` is a module-level function declaration in `apps/dashboard/page/app.js:2809` (hoisted), `boardOn` is a `let` at `app.js:2757`, `openSettings` is imported at `app.js:25`, `byId` is module scope. The `initTopMenu(...)` call is at `app.js:3619`, after all of them, so `initActivityBar({ byId, openSettings, leaveBoard, get boardOn() { … } })` in step 7 resolves every name. `leaveBoard()` goes through `renderEmptyDetail()` → `syncUrl()` (`page/js/setup/guide.js:43-45`), so `view=board` leaves the address as D1 says.
- Stats → Board path: `showInsights()` keeps `location.search` (`router.js:25`), `showDashboard()` calls `ctx.readUrl(true)` (`router.js:36`), and `readUrl` sets `boardOn = q.get('view') === 'board'` (`app.js:443`). Reading `ctx.boardOn` through the getter after `showDashboard()` sees the new value. Correct.
- `nativeMenu` is a module-level `let` at `app.js:2722`; the keydown listener (`app.js:2678-2710`) runs only after module evaluation, so there is no TDZ error. `if (open) return;` is at `app.js:2694`, the place step 7 names.
- `tour.js` → `activity-bar.js` → `router.js`: `router.js` imports nothing and has no top-level `document` access (`router.js:6-9`); `activity-bar.js` does not import `tour.js` or `app.js`. No import cycle. `byId` in `tour.js` is a module `let` set in `initTour()` (`tour.js:2,6`), so `byId('actbar')` in step 8 works.
- Narrow queue-box rule: mirrors `plans.js:457-459` (`.item[data-key]`, `e.target.dataset.check`). Inner row buttons call `stopPropagation()` (`plans.js:242-444`), so they never reach a `#side` listener.
- Divider fix: `selected-lines.js:60` today passes `ev.clientX`; `setSideWidth()` clamps to 280 px .. 50% of the window (`selected-lines.js:107-112`). The plan's `ev.clientX - aside.getBoundingClientRect().left` is right.
- `dashboard-state.test.mjs:124` and `dashboard-insights.test.mjs:284-286, 313-314, 369-373` are named in step 12. `dashboard-sessions-page.test.mjs:151,153,213` in step 13. Empty chat text `app.js:2610` in step 7. Doc lines `docs/plans-dashboard.md:252, 311, 325, 334, 367, 392` in step 14.
- Shipyard key test regex (`build.test.mjs:145`) captures `"B"` as its own key, as it does for `T`; `b: 'toggleSideBar()', B: 'toggleBoard()'` works. Hook count goes from 17 to 18 (`build.test.mjs:124-129`).

### Blocking issues

- [Tests / discrepancy] Step 8 puts `showSideBar()` "first in `startTour()`", but `apps/dashboard/test/dashboard-insights.test.mjs:346-347` asserts `startTour` starts with `^function startTour\(\) \{\n  setPage\('dashboard'\); syncUrl\(\);`. — `apps/dashboard/test/dashboard-insights.test.mjs:347`, `apps/dashboard/page/js/setup/tour.js:29-30` — the run's own test fails, and step 12 does not list this assertion. — Either call `showSideBar()` on the line right after `setPage('dashboard'); syncUrl();` (it still runs before the tour paints, at `setTimeout(paintTour, 150)`, `tour.js:38`), or add the update of `dashboard-insights.test.mjs:347` to step 12. The first is smaller. Make D8, step 8 and the Unit test line say the same.

### Non-blocking concerns

- [Edge case / D1] Stats → 🗂 when the Dashboard was in Files changed before Stats: `showDashboard()` reads `tab=files` back (`app.js:444-445`, `prTab[selected] = q.get('tab')`), so `body.review` comes back and hides the list again. D1 leaves the Board after `showDashboard()` but not Files changed. — `apps/dashboard/page/app.js:445`, `apps/dashboard/page/js/shell/router.js:36` — After `showDashboard()`, also leave Files changed (for example set `prTab[selected] = 'plan'` through a ctx operation, or click `#rback` when `body.review` is set after the draw), and add a Browser test row "Files changed, then ⋯ → Stats, then 🗂: Dashboard opens on the plan, list shows".
- [CSS cascade] `page/js/shell/palette.css:28` has `#chatsN { margin-left:4px; padding:0 5px; … }` and loads after `activity-bar.css` (`styles.mjs:25` vs. the new line after `styles.mjs:5`). A plain `#chatsN` badge rule in `activity-bar.css` loses on `margin-left` and `padding`. — Use `.actbtn #chatsN` in step 3, or move/remove the palette.css rule (it styles the old header badge).
- [Stale comment] `base.css:47-49` ("one header row of Shipyard: Ship | Stats, the ⋯ menu, …") still names the switch after step 5. — Update that comment in step 5.
- [Dead ctx key] After step 6 removes the `newBtn` line, `initTopMenu` still destructures `openNewSession` (`top-menu.js:74`) and `app.js:3619` still passes it. — Drop it from both, or say why it stays.
- [How to verify] `apps/dashboard/test/dashboard-state.test.mjs` is modified (step 12) but has no scoped line in "How to verify"; only the full suite covers it. — Add `node --test apps/dashboard/test/dashboard-state.test.mjs` (also `dashboard-header.test.mjs`, which reads `.hdl`, `dashboard-header.test.mjs:124`).
- [Narrow click handler] The row handler calls `renderList()` (`plans.js:468`), which replaces `#side` content before the click bubbles to `#side`. `e.target.closest('.item[data-key]')` still works on the detached node, but a `byId('side').contains(e.target)` check would not. — Say in step 2 to use `closest()` only.
- [Template] The decision list reads D1, D2, D3, D4, D5, D7, D8, D6. — Order them by number.

### Edge cases the plan should address

- Files changed, then Stats, then 🗂 or ⌘B — the list must show (see above); today the plan only covers the Board path.
- Window resized from 390 px to 1440 px with the list hidden by the narrow start — the list stays hidden with no saved key; 🗂 fixes it. Round 1 rejected this (F13); no change asked, listed only so the Browser test does not report it as a bug.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — `dashboard-insights.test.mjs:347` (startTour first line) is missed
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — no endpoint
- [x] Restart after dashboard changes respected (Open item in the run report)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (stop by PID)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` and `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:36,39`; the test dashboard start matches `RUN_EXTRA_ALLOW` `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `.claude/scripts/auto-pipeline.sh:76`; no deny rule matches)

```
Update the plan at .plans/20261211-172344-dashboard-icon-bar.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 8 (and D8 and the Unit test page check), call showSideBar() on the line right after `setPage('dashboard'); syncUrl();` in startTour(), not as its first line, because apps/dashboard/test/dashboard-insights.test.mjs:347 asserts that startTour starts with that line. Or, if it must be first, add the update of that assertion to step 12. (evidence: apps/dashboard/test/dashboard-insights.test.mjs:347, apps/dashboard/page/js/setup/tour.js:29-30)

SHOULD FIX:
1. In D1 and step 2, after showDashboard() also leave Files changed when the restored Dashboard query has tab=files (readUrl sets prTab[selected] from the tab param), so the list shows; add a Browser test row "Files changed, then ⋯ → Stats, then 🗂". (evidence: apps/dashboard/page/app.js:444-445, apps/dashboard/page/js/shell/router.js:36)
2. In step 3, write the badge rule as `.actbtn #chatsN` (or change palette.css), because palette.css loads later and its `#chatsN { margin-left:4px; padding:0 5px }` wins. (evidence: apps/dashboard/page/js/shell/palette.css:28, apps/dashboard/page/styles.mjs:25)
3. In step 5, also update the comment "one header row of Shipyard: Ship | Stats, …". (evidence: apps/dashboard/page/js/shell/base.css:47-49)
4. In step 6/7, remove `openNewSession` from the initTopMenu destructure and from its ctx in app.js, or say why it stays. (evidence: apps/dashboard/page/js/shell/top-menu.js:74, apps/dashboard/page/app.js:3619)
5. Add `node --test apps/dashboard/test/dashboard-state.test.mjs` and `node --test apps/dashboard/test/dashboard-header.test.mjs` to "How to verify". (evidence: apps/dashboard/test/dashboard-state.test.mjs:124, apps/dashboard/test/dashboard-header.test.mjs:124)
6. In step 2, say the narrow #side handler finds the row with e.target.closest('.item[data-key]') and does not check #side.contains(e.target): the row handler's renderList() detaches the target first. (evidence: apps/dashboard/page/js/ship/plans.js:468)
7. Put the decisions in number order (D6 before D7). (evidence: plan lines 33-40)

ADD THESE EDGE CASES:
- Files changed, then Stats, then 🗂 or ⌘B: the Dashboard opens and the list shows.

Do not change anything the validation did not flag.
```
