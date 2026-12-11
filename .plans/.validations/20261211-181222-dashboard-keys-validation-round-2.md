# Validation round 2 — 20261211-181222-dashboard-keys

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, no blocking issue; round 1 fixes landed)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK, 2 blocking)
- Regressions from round 1 edits: 1 (F2: the round 1 `showChats` fix did not handle a view that hides the side bar)
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | the `Waits for` lines can start the plan before Q1 and Q2 are answered | PARTIALLY VALID: the conductor asked for the `Waits for` line; a lead chat cannot set ⏸ Hold | new owner question Q3 (hold now, or remove the lines) |
| F2 | Codex (blocking) | `showChats` ignores Stats, the Board and Files changed (plan 3 `blockedNow()`) | VALID, REGRESSION of round 1 | D7: exported `showChats()` in `activity-bar.js` uses `sideClick(…, blockedNow())`; step 5; Affected files; page check; browser check from each view |
| F3 | Codex | plan 3 puts a lead under the first sprint only | VALID (minor) | the unit test keeps the second-sprint copy only as a guard |
| F4 | Claude | Control+Shift+A in a macOS text box | VALID | known limit in step 8; browser check with the focus in the chat box |
| F5 | Claude | one `KEYS` row per doc row (Esc rows) | VALID | steps 2 and 8 |
| F6 | Codex | recheck plan 2 and 3 interfaces after merge | RAISED BEFORE (round 1, F13) | none |

## Validation response

Both blocking findings handled; F1 became owner question Q3.

## Final edits check

Read the diff of the pre-round-2 snapshot against the plan. Fixed in this check: step 2 still listed "Esc in the peek" as its own `KEYS` row, against step 8; step 2 now says one row per doc row. Unresolved problems: none.
