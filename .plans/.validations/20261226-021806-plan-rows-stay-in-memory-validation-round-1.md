# Validation round 1: 20261226-021806-plan-rows-stay-in-memory

- Claude: ON (`20261226-021806-plan-rows-stay-in-memory-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: skipped (fast plan, one Claude round)
- Regressions of an earlier round: 0 (first round)
- Raised before: 0

## Findings

All code evidence is from branch `auto/20261225-203043-page-gets-last-state` (HEAD 68fc1725). Raised by Claude only.

| ID | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- |
| F1 (blocking) | The run log of a project with no pipeline is not in `sig` | VALID | `planSessions()` in `features/chat/routes.mjs` uses `sessionIdsInLog()`; `clearGenericRun()` in `features/launch/routes.mjs` deletes the log | Step 8: log stamp in `sig`, settled rule; two test cases |
| F2 (blocking) | A stopped `lsof` gives "not live" | VALID | `localGuard()` in `features/pr/routes.mjs` calls `pipelineLive()` before `localDiscard()` runs `git reset --hard` | Decisions, steps 6 to 8: null = not known, the transcript decides, the row is not kept; tests |
| F3 | The failed-`lsof` test cannot reach the failed read | VALID | the 4 s window; the setter goes away | Options `lsofMs` and `cwdsMs`; the test counts the calls |
| F4 | Not said if a failed read starts the window | VALID | step 6 | Step 6: each result starts it |
| F5 | `RACY_MS` and `statMemo()` of `core/watch.mjs` not named | VALID | `core/watch.mjs` exports both | Step 1 imports `RACY_MS`; Deviations says why `statMemo()` does not fit |
| F6 | Docs sentence about growing sessions not exact | VALID | root chats and projects with no pipeline run in another folder | Step 12 text corrected |
| F7 | When `validationIndex()` is read | VALID | step 9 | Step 9: with each `names` pass |
| F8 | The report memory stays on with `DASH_STATE_CACHE_MS=0` | VALID | step 4 has no switch | Decision text |
| F9 | `grep -c` exits 1 with `0` | VALID | grep behaviour | How to verify text |
| F10 | Two more test files to run | VALID | both files exist | How to verify |
| F11 | Steps 6 to 9 are long | PARTIALLY VALID | the parts of step 8 depend on each other, and each step names one function group | No change |
| F12 | The measurement has no command | PARTIALLY VALID | the validator accepts it as context | No change |
| E1 | A worktree that goes away and comes back | VALID | `readDisk()` runs after the `names` pass | Step 8: do not keep it; test |
| E2 | No `await` between the read and `set()` | VALID | overlap of two builds | Step 8: doc comment |

## Validation response

All blocking findings, F3 to F10 and both edge cases are in the plan. F11 and F12 need no change.

## Final edits check

- Citation problem found and fixed: the Decisions section pointed to step 5 for the rows that are not kept; the rule is in step 8.
- Propagation problem found and fixed: step 6 said "a promise of the Set", and it can also be null.
- Propagation problem found and fixed: Breaking changes said that the answers of `pipelineLive()` stay the same; they change when the time limit stops `lsof`.
- Unresolved problems: none.
- Lane check after the last edit: fast (no change).
