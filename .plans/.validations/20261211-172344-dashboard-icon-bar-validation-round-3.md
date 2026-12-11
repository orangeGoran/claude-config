# Validation round 3 — 20261211-172344-dashboard-icon-bar.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking findings (`20261211-172344-dashboard-icon-bar-validation-claude-3.md`)
- Codex: ON — NEEDS REWORK (`20261211-172344-dashboard-icon-bar-validation-codex-3.md`)
- Regressions from round 2 edits: none. Claude checked each round 2 fix against the source.

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | The tour from the Board: `showSideBar()` does not beat `body.boardview aside { display:none }` | VALID | `board.css` line 35; `tour.js` `startTour()` does not leave the Board | Step 2: `showSideBar()` shares `leaveBlocking()` with `toggleSideBar()`; D8; browser check |
| F2 | Codex | `alignHeaderSwitch()` with a hidden list and Files changed | RAISED BEFORE (round 1, F11) | no new evidence: with the list hidden, `side.offsetWidth` is 0 so the kept edge is 0 and the group fits its content | none |
| F3 | Codex | The PID stop command is not named, so its permission is not checked | PARTIALLY VALID | no `kill` allow rule in `.claude/settings.json` or `RUN_EXTRA_ALLOW` | Browser test: start as a background Bash task, stop with TaskStop by its task id |
| F4 | Claude | At 600 px or less, `aside { max-width:calc(100vw - 80px) }` does not count the icon bar | VALID | `base.css` 600 px media block | Step 3: narrow max-width rule; browser check |
| F5 | Claude | No node check for the D1 re-check after `showDashboard()` | VALID | Tests section | Unit test page check |
| F6 | Claude | Parent plan and roadmap line are not on main yet | VALID, owner action | git status | Final report: push with the plan |
| F7 | Claude | `.wrap` padding puts the icon bar 6 px in | INVALID for this plan | cosmetic; the same padding frames the list today | none |
| F8 | Claude | Window grows past 600 px: the narrow start stays hidden | INVALID | intended: D2 does not save and does not follow resizes; 🗂 or ⌘B shows it | none |
| F9 | Claude | No double-click to keep a tab at 390 px | INVALID | the tab menu keeps a tab too; a phone has no double-click habit | none |

Findings raised by only one validator: F1-F3 (Codex); F4-F9 (Claude).

## Validation response

Applied F1, F3, F4, F5. F2 is raised before with no new evidence. F6 goes to the final report. F7-F9 rejected.
