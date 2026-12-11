# Validation round 4 — 20261211-172344-dashboard-icon-bar.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking findings (`20261211-172344-dashboard-icon-bar-validation-claude-4.md`)
- Codex: ON — APPROVE WITH CHANGES (`20261211-172344-dashboard-icon-bar-validation-codex-4.md`)
- Regressions from round 3 edits: none. Claude checked `showSideBar()` inside `startTour()` against the Board, Files changed and the checklist redraw.

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | The header edge that Files changed keeps can be the edge of a list that was just hidden, because the `ResizeObserver` call is async | PARTIALLY VALID | new evidence beyond round 1 F11: `alignHeaderSwitch()` runs from a `ResizeObserver` on `aside` and from a `MutationObserver` on the root only, not on `body`. A user cannot click between a hide and the observer call, but a direct call is cheap and removes the doubt | Step 2: `applySide()` calls `alignHeaderSwitch()` at once; step 6 exports it; Affected files; Wiring |
| F2 | Claude | `leaveBlocking()` "until `blockedNow()` is `''`" can loop forever if a leave fails | VALID | `#rback` can be missing while `review` is set | Step 2: at most 3 passes |
| F3 | Claude | TaskStop has no allow rule in `.claude/` | INVALID as a plan change | TaskStop is a harness tool, not a Bash command; the run's end also stops its background tasks | none |
| F4 | Codex | Browser and Shipyard behavior need the browser test and the owner's check | VALID (already in the plan) | Harness constraints, Browser test | none |

Findings raised by only one validator: F1, F4 (Codex); F2, F3 (Claude).

Owner input this round (chat, not a validator): the dashboard split runs at the same time. Added a Context line: split plan 16 (#162) shares `app.js`; no Waits for; the PR that merges second runs `/merge-parent`; split plans 12 and 17 only move files.

## Validation response

Applied F1, F2 and the split note. F3 rejected. F4 needed no change.

## Final edits check

Diff of `-pre-round-4.md` against the plan, read hunk by hunk:

- Context, split note: correct ticket numbers (#162, #140, #163 from the split parent plan); "4 `app.js` spots of step 7" matches step 7 (import + init call, ⌘B line, hook, empty-list text).
- Step 2 `applySide()` calls `alignHeaderSwitch()`: it needs the export. Fixed in the same round: step 6 exports it (already in the hunk); the Affected files line of `top-menu.js` and a Wiring & registration row were missing — added. No import cycle: `activity-bar.js` → `top-menu.js` → nothing of `activity-bar.js`; `top-menu.js` has no top-level `document` access, so the node test that imports `activity-bar.js` still loads.
- Step 2 `leaveBlocking()` limit: consistent with D1 and D8.
- Cross-references: no step was added or renumbered; "step 7" in Context is right.
- Lane check after the edits: `full (off: pipeline.fastLane is not set)`, unchanged.

Unresolved problems: none.
