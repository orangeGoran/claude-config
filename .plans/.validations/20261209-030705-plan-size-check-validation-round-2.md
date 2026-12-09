# Validation round 2: 20261209-030705-plan-size-check.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (0 blocking, 12 non-blocking) — `20261209-030705-plan-size-check-validation-claude-2.md`
- Codex: ON — NEEDS REWORK (2 blocking, 2 non-blocking) — `20261209-030705-plan-size-check-validation-codex-2.md`
- Regressions from round 1 edits: none. Step a: no `:line` citations in the plan text; steps unchanged (1–11), every `step <n>` still points at the right step; the round-1 fixes reached Goal, Context, Decisions, Contracts, Reference implementation, Affected files, Wiring, Breaking changes, Steps and Tests (Claude confirmed against the source).

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X-B1, C-N3 | both | Split adds a parent plan and a link that the Step 7 staging command leaves out | VALID | Decision "Staging after a split"; step 5 adds the staging line; test checks it in Step 7 |
| X-B2, C-N2 | both | Second split or a draft with a parent makes a nested or orphaned parent | VALID | One parent plan per split chain: the existing parent, or one new parent; the second split adds to it; Decision, step 4, test |
| C-N1 | Claude | Whole-sentence assert breaks when plan 3 merges | VALID | Test checks `the plan-size rows` only |
| C-N4 | Claude | `not split further:` vs `not split:` | VALID | One form: `not split:` |
| C-N5 | Claude | Goal example format differs from step 5 | VALID | Goal item 5 uses the real line |
| C-N6 | Claude | `Size:` line has no unknown-files form | VALID | `<n \| unknown>` |
| C-N7 | Claude | `measurePlan` options default | VALID | `= {}` |
| C-N8 | Claude | `Buffer` import; module list | VALID | `node:buffer` import; Hard rules list |
| C-N9 | Claude | Skill-text test not per step | VALID | Test checks per step |
| C-N10 | Claude | run-report assert cannot fail | VALID | Marked as a guard |
| C-N11 | Claude | Only the first path per item counts | VALID | Stated in step 1 |
| C-N12 | Claude | Parent item 6 still `not written yet` | VALID | Parent plan item 6 now names the plan file (items 4 and 5 belong to other lead chats: not changed) |
| X-N1 | Codex | Record the first real run's split checks | VALID | Harness constraints |
| X-N2 | Codex | Ticket list not verifiable read-only | RAISED BEFORE (round 1, X-N2) | No change |

Findings only one validator found: C-N1, C-N4–C-N12 (Claude); X-N1 (Codex). Both: the staging and the nested parent.

## Validation response

Accepted: all VALID items. Raised before: 1. No owner question. Round 2 is the last round (`--max-rounds 2`).

## Final edits check

- `diff -u` of `-pre-round-2.md` against the plan read hunk by hunk; each does what its finding asked.
- Problem found and fixed: the "Split in place" decision still said "writes the parent plan next to it", which contradicted the new one-parent rule. Fixed in **Decisions taken for the owner** ("puts the other parts into one parent plan (rule below)"). Checked again: no "not split further" and no "parent plan next to it" is left; step 4, the decisions and the tests use the same rule.
- Unresolved: none.
