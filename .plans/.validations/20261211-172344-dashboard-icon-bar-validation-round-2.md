# Validation round 2 — 20261211-172344-dashboard-icon-bar.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`20261211-172344-dashboard-icon-bar-validation-claude-2.md`)
- Codex: ON — NEEDS REWORK (`20261211-172344-dashboard-icon-bar-validation-codex-2.md`)
- Regressions from round 1 edits: 1 — the D8 fix (call `showSideBar()` first in `startTour()`) would break the check in `dashboard-insights.test.mjs` that `startTour()` starts with `setPage('dashboard'); syncUrl();` (F1). Fixed this round.

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking, REGRESSION) | `showSideBar()` as the first line of `startTour()` breaks an existing test | VALID | `dashboard-insights.test.mjs` asserts `^function startTour\(\) \{\n  setPage\('dashboard'\); syncUrl\(\);` | Step 8: call it on the next line |
| F2 | Claude | Stats → 🗂 after Files changed reopens Files changed (`tab=files` in the kept query) | VALID | `app.js` `readUrl()` sets `prTab[selected] = q.get('tab')` | D1 and step 2: check the view again after `showDashboard()`; browser row |
| F3 | Claude | `palette.css` `#chatsN` rule loads later and overrides the badge | VALID | `palette.css` line 28; `styles.mjs` order | Step 3: `.actbtn #chatsN` |
| F4 | Claude | `base.css` header comment still names "Ship \| Stats" | VALID | `base.css` comment above `header.mainhd` | Step 5 |
| F5 | Claude | `openNewSession` passed to `initTopMenu()` but unused after the change | VALID | `top-menu.js` `initTopMenu()` destructuring | Step 6 |
| F6 | Claude | How to verify misses `dashboard-state` and `dashboard-header` tests | VALID | step 12 edits `dashboard-state.test.mjs`; `dashboard-header.test.mjs` tests `alignHeaderSwitch()` | How to verify |
| F7 | Claude | The narrow rule must use `closest()` on the target, not `contains()` | VALID | `plans.js` row handler calls `renderList()` before the click bubbles | Step 2 |
| F8 | Claude | Decisions out of order (D7, D8, D6) | VALID | plan text | Reordered |
| F9 | Codex (blocking) | `section#board` `order:-1` moves the Board ahead of the icon bar | INVALID | `page.html`: `#board` is inside `.mainrow` in `.maincol`; the icon bar is a child of `.wrap`, so the order rule does not reach it | none |
| F10 | Codex (blocking) | Changelog audience `internal` for a visible screen change; no validate command | VALID | `changelog.d/README.md` "Choose an audience"; `changelog.d/AGENTS.md` | Step 16 (`both` + `customer`), How to verify |
| F11 | Codex | Browser test must check the test dashboard owns its project roots | VALID | `apps/dashboard/AGENTS.md` "A test dashboard proves it is its own before it writes" | Browser test account line |
| F12 | Codex | Shipyard key check stays an Open item | VALID (already in the plan) | Harness constraints | none |

Findings raised by only one validator: F1-F8 (Claude); F9-F11 (Codex).

## Validation response

Applied F1-F8, F10, F11. Rejected F9 with the page structure as evidence. F12 needed no change.
