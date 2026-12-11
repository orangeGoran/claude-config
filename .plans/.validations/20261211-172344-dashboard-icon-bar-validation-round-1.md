# Validation round 1 — 20261211-172344-dashboard-icon-bar.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`20261211-172344-dashboard-icon-bar-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK (`20261211-172344-dashboard-icon-bar-validation-codex-1.md`)
- Regressions: none (first round of the run).

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | Leaving the Board with `showBoard(false)` keeps `view=board` in the address | VALID | `app.js` `showBoard()` only sets `boardOn`, `applyView()`, `renderBoard()`; `leaveBoard()` clears `selected` and calls `renderEmptyDetail()` | D1, step 2, step 7: `leaveBoard` instead of `showBoard` |
| F2 | Claude (blocking) | Leaving Stats can bring the Board back | VALID | `router.js` `showInsights()` saves `location.search`; `showDashboard()` calls `readUrl(true)` | D1 and step 2: `leaveBoard()` after `showDashboard()` when `boardOn`; Browser test row |
| F3 | Claude (blocking) | `test/dashboard-state.test.mjs` asserts `<h1 id="home" class="pagetabs">` | VALID | `dashboard-state.test.mjs` line 124 | Step 12 and Affected files |
| F4 | Claude (blocking) | Step 12 leaves the `.pagetab` / `pt-in` CSS checks; `plainClick` not declared in `activity-bar.js` | VALID | `dashboard-insights.test.mjs` lines 313-314 | Step 12 removes them; step 2 declares `plainClick` |
| F5 | Claude + Codex (blocking in Codex) | Narrow `#side` rule hides the list on a queue box tick | VALID | `plans.js` row handler returns on `e.target.dataset.check` | D2, step 2: `.item[data-key]` and no `dataset.check`; test and browser check |
| F6 | Codex only (blocking) | Divider drag uses absolute `clientX`, so the icon bar width is added | VALID | `selected-lines.js` `setSideWidth(ev.clientX)` | Step 6 and Affected files; browser check |
| F7 | Claude (should fix) | Doc lines missing: hook list, View menu list, "Back on Ship", ⌘B known limit | VALID | `docs/plans-dashboard.md` "Tabs and keyboard shortcuts", "Mac app", "Insights" | Step 14 |
| F8 | Claude (should fix) | Empty 💬 list text says "Press ＋" | VALID | `app.js` palette empty-row text | Step 7 and a test |
| F9 | Claude (should fix) | Tour steps point at `aside` and `.launchbar` while the list is hidden | VALID | `tour.js` `TOUR` | D8, step 8, browser check |
| F10 | Claude (should fix) | Shipyard ⌘B could reach the menu and the page handler | PARTIALLY VALID | not proven; a double toggle would undo the press | D7: the page line runs only when `!nativeMenu`; owner check kept as Open item |
| F11 | Codex only (non-blocking) | Header switch alignment with a hidden list and Files changed | VALID as a check | `top-menu.js` `alignHeaderSwitch()` keeps `edge` in review | Browser check added; no code change |
| F12 | Codex (non-blocking) | Keep the Shipyard key check as an explicit open item | VALID | needs a built app | Harness constraints text |
| F13 | Claude (minor) | One-frame flash, no resize handling, 20 px left at 390 px with the list shown | INVALID for this plan | the list overlays nothing; showing the list on a phone is the owner's choice and a tap on a row hides it again | none |

Findings raised by only one validator: F1-F4, F7-F10, F13 (Claude); F6, F11 (Codex).

## Validation response

Applied F1-F12 to the plan. F13 rejected: the flash is the same as for the stored list width today, and the 390 px list stays a user choice that the row tap undoes.
