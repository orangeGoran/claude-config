**Validation round:** 4 — Claude ON (APPROVE), Codex ON
**Target:** .plans/20261225-203043-page-gets-last-state.md

| F# | Raised by | Severity | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex | Blocking | INVALID | `validationIndex()` (`features/plans/project-plans.mjs`) stamps an index with the pass number at its read. An older call can write it under the newer pass only after the newer pass started, so the newer call never gets an index that is older than its own start. An index that is not settled holds for one pass, and the next pass reads the folder again. That is the promise of the comment there. |
| F2 | Codex | Blocking | PARTIALLY VALID | The Context line sounded like a guarantee of a fresh build. It describes a wait that is accepted. The text now says that it occurs only when a first PR list is there; with no PR list there is nothing to correct. No new mechanism. |
| F3 | Codex | Edge case | VALID | A test for `STATE_STALE_MS: 0`. |
| F4 | Codex | Should fix | VALID, no change | The owner's measurement and the browser test are the proof of the times. The plan says so. |
| F5 | Claude | Optional | VALID | The comment "cached for 15 s" in `watcher-pr-update-a.test.mjs` changes (step 15, Affected files, How to verify). |

Only one validator found each of these findings.

Regressions of the round 3 edits: none.

Raised before: 0.

Lane: full (no change).

## Final edits check

- Context (first Groups page request): agrees with step 11 and its test.
- Step 15, Affected files and How to verify all name `watcher-pr-update-a.test.mjs`.
- Tests: the new case agrees with step 6 (an age of 0 ms or more is never less than 0).
- No step was renumbered. No `:line` citation is in the plan.
- Problems found: none. Unresolved: none.

```
## Validation response — .plans/20261225-203043-page-gets-last-state.md

Accepted and fixed:
- F3: a test for DASH_STATE_STALE_MS = 0
- F5: the comment in the watcher test

Partially accepted:
- F2: the Context line is corrected. The wait is an accepted cost, not a guarantee

Rejected:
- F1: an index that an older call writes during a newer pass was read after the newer pass started, so the newer call never gets data from before its own start; an unsettled index is read again in the next pass

Status: all blocking items resolved
```
