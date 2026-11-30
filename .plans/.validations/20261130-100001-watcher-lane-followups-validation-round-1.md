# Validation round 1 — 20261130-100001-watcher-lane-followups

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: 0 (first round of the run)
- Raised before: 0

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C1 | Claude (blocking) | A merged run still holds: plan-lanes marks shipped only via `.plans/done/<slug>.md` on the local base, and the watcher never pulls its own repo | VALID | `plan-lanes.mjs` "did a run actually ship?" (`ls-tree` on `base`), `runState()`; `server.mjs` `OWN_REPO_NOTE` | D18; `laneHold()` `merged` argument; Step 6 `merged` from `prLists[proj.root].allByBranch`; Goal; Step 16 doc bullet; test "a merged blocker does not hold" |
| C2 | Claude (blocking) | `lanesFixPrompt()` does not ask for `plans[]`, so D6 would hold such checkers forever | VALID | `server.mjs` `lanesFixPrompt()` | D5 widened (object without `plans` = no lane data); Step 7 adds the `plans` line to the prompt; Affected files; Breaking changes; test `web32b` |
| C3 | Claude | Hold deleted at the 4-run limit → repeated notifications | VALID | plan Step 6 (old "delete for each plan that does not pass") | D7 rewritten; Step 6 deletes only on not-met, parked/proposed |
| C4 | Claude | Early `continue` lines keep a stale hold | PARTIALLY VALID | parked/proposed → removed; limit/busy chat keep the last hold by design (no lane read, D3) | D7 states it |
| C5 | Claude + Codex (blocking) | Error reason = command line, not redacted | VALID | `runLanes()` `String(err)`; `redact()` in `watch.mjs` | D6: last non-empty line through `redact()`; Step 2; unit test with a secret-bearing error |
| C6 | Claude | Browser test does not say where the plan-lanes data comes from | VALID | `dashboard.test.mjs` `/api/lanes-all` stand-in | Browser test data line |
| C7 | Claude | Harness constraints: lane data read once per tick | VALID | Step 6 | Harness constraints line |
| C8 | Claude | Parent plan should name this file | VALID | parent "Watcher follow-ups" | parent plan edited (outside the plan file, as the caller asked) |
| X1 | Codex (blocking) | Falsy JSON (`null`, `false`, `0`) would launch | VALID | `runLanes()` returns parsed JSON as is | Step 6 `laneData` rule with a flag (not `??=`), `NO_LANES`; Step 2 non-object → hold; unit and end-to-end tests |
| X2 | Codex (blocking) | A holder missing from `plans[]` is skipped | VALID | Step 2 old text | D19; Step 2; unit test; Harness constraints |
| X3 | Codex | Same blockers, new files → stale `by` | VALID | Step 6 | D7, Step 6 (update `by` with no event), end-to-end check |
| X4 | Codex | Recheck conductor `eventLine()` after PR #21 merges | VALID (already covered) | Context names PR #21 and "find each symbol by its name" | none |

Found by one validator only: C1, C2, C3, C4, C6, C7, C8 (Claude); X1, X2, X3 (Codex). Both: C5.

## Validation response

Accepted and applied: C1, C2, C3, C4 (partly), C5, C6, C7, C8, X1, X2, X3. No change for X4 (already in Context). No owner question: every fix follows from the code and the parent plan's 2b safe-side rule.
