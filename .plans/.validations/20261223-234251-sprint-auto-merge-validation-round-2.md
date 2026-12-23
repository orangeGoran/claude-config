# Validation round 2: 20261223-234251-sprint-auto-merge.md

- **Claude**: ON (APPROVE WITH CHANGES)
- **Codex**: ON (NEEDS REWORK)
- **Regressions**: 0 in the round 1 edits (step numbers, references and lane checked)
- **Raised before**: 0

## Findings

| # | Raised by | Blocking | Finding | Verdict | Change in the plan |
| --- | --- | --- | --- | --- | --- |
| G1 | Claude | yes | Old runs of a check on the same commit count as failed | VALID, proved: `gh pr view 483 --json statusCheckRollup` lists a cancelled and a newer run of "Changelog Gate" | `newestChecks()`, step 4, tests |
| G2 | Codex | yes | The merge call does not enforce the PR conditions at the moment of the merge | PARTIALLY VALID: no GitHub merge call does this. `gh pr merge` cannot name the base, and this is the owner's hardest rule. Branch rules are covered by the `mergeStateStatus` `CLEAN` condition of the last read | The limit and its worst case are in Context; the mechanism stays |
| G3 | Codex | yes | The PR author's association is not checked | VALID (`apps/dashboard/AGENTS.md`, "GitHub text is trusted only from a person with write access") | Step 13, decision, test |
| G4 | Codex | yes | A question added after the cached ticket read is missed | VALID | Fresh `refreshQuestions()` directly before the last PR read, step 15, test |
| G5 | Codex | yes | A lost answer of `gh pr ready` can work against the owner | VALID | `readied` stays, the command runs one time per PR, step 14, decision, test |
| G6 | Codex | yes | Records are removed before the PR list is known | VALID | Step 12, test |
| G7 | both (blocking in Codex) | yes | The setting of an ended sprint stays when `st` is null | VALID (`watcher.mjs` `watchTick()`, `needsState()`) | Steps 11, 12 and 19, test |
| G8 | Codex | yes | The last sprint check leaves out file errors and the project base | VALID | `sprintOk()` and `mayAct()`, steps 1, 14 and 15, test |
| G9 | Codex | no | The last checks do not run before `gh pr ready` | VALID | `mayAct()` in step 14, test |
| G10 | both | no | It is not proved here that GitHub marks the PR as merged and gives its merge commit | VALID | Harness constraints and an Open item: the owner tries it first with a throwaway sprint |
| G11 | Claude | no | `state.full` covers the whole group | VALID | Step 3, test |
| G12 | Claude | no | A URL in the question text hides the result | VALID | Step 2, test |
| G13 | Claude | no | `drop()` must run before the proposal is written | VALID | Step 19, test |
| G14 | Claude | no | The source of the report and the plan text is not named | VALID | Step 12 |
| G15 | Claude | no | `autoMerge` of a `missing` entry | VALID | Contracts |
| G16 | Claude | no | Merge order PR not in the list, null check list, null lock | VALID | Steps 4, 12 and 13 |

Only Codex found: G2 to G6, G8, G9. Only Claude found: G1, G11 to G16.

## Validation response

All findings are accepted, G2 in part. No finding needs an owner decision: each fix makes the merge stricter and stays inside the rules (c) and (h). `prDetail()` counts checks in the same loose way in the PR tab; the plan reports it and does not change it.

## Final edits check

No validator read the edits of this round. Two problems found and fixed:

- Tests, `questionHold()`: the case "a full list" went against the new step 3. Removed.
- Steps 3 and 15: `questionHold()` had no input for the ticket limit and no clear time for "newer than". It has `limit` and `since` now, and step 15 sets `since`.

Unresolved problems: none.
