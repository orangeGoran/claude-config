# Validation round 3 — 20261217-090858-stacked-pr-final-base

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES, no blocking)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK)

## Findings

| ID | Validator | Kind | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| X-B1 | Codex | blocking | `stackHold(proj, n)` reads `b.head`, which is out of its scope | VALID | Signature `stackHold(proj, n, head)`; runPrAction() passes `b.head`; test checks the compare path |
| X-B2 | Codex | blocking | changelog-validate.mjs is not a Commands row | PARTIALLY VALID | Removed from How to verify (no new Commands row: scope); step 14 says `/changelog-entry` runs the validator, as changelog.d/AGENTS.md asks |
| X-B3 | Codex | blocking | Add the full suite to How to verify | INVALID | Root AGENTS.md: "Test (full)" runs as the batched suite in a pipeline run (unit-suite.md Batched suite); the global rule "Scoped verification during development: run only tests related to the change; full suite only at final verification". The run does the full suite by its own rules |
| X-N1 | Codex | non-blocking | Rendered text cannot prove the real PR base | VALID (already in plan) | Harness constraints names the owner's first stacked run as the evidence; the run report lists it |
| X-E1 | Codex | edge | Report with no Stacked on line plus a body paragraph | VALID | The body counts also next to a report; test |
| C-S1 | Claude | suggestion | Old child PRs on `auto/<parent>` would be refused for good | VALID | `baseRefName` in STACK_HEAD_JQ; a PR base `auto/…` gives no hold; Old data sentence rewritten; test |
| C-S2 | Claude | suggestion | Failed compare read gives a misleading text | VALID | baseMergeText null → "Cannot check … try the merge again" |
| C-S3 | Claude | suggestion | The base-merge hold missing from Goal, step 11, Breaking changes count | VALID | Goal step 3, step 11, Breaking changes ("up to three") |
| C-S4 | Claude | suggestion | Tests for compare argument order and a bad merge_commit_sha | VALID | Tests added |
| C-S5 | Claude | suggestion | The report read can throw with no autoRunsDir | VALID | Step 7 reads inside a try, as runBase(); test with `PROJ` |
| C-S6 | Claude | suggestion | autoUpdatePrs off: only /merge-parent lifts the hold | VALID | Docs step 12 |

Found by one validator only: X-B1, X-B2, X-E1 (Codex); C-S1 to C-S6 (Claude).

## Regressions (step a, round 2 edits)

- REGRESSION (found by Claude C-S1): the round-2 Old data sentence described a case that `stack_pr_of()` refuses, and missed the stuck old child PR. Fixed this round (C-S1).

## Validation response

Accepted blocking fix: X-B1. Next: round 4 (the last).
