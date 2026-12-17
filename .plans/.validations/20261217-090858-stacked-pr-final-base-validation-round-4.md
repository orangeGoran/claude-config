# Validation round 4 — 20261217-090858-stacked-pr-final-base

- Claude: ON (`-validation-claude-4.md`, APPROVE WITH CHANGES, no blocking)
- Codex: ON (`-validation-codex-4.md`, NEEDS REWORK)

## Findings

| ID | Validator | Kind | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| X-B1 | Codex | blocking | Refuse a merge when the head repo is a fork or cannot be read | INVALID | The Merge button merges a PR number that the owner opened and reviewed, with `--match-head-commit`; it does not act on a PR found by its branch name (apps/dashboard/AGENTS.md "A PR found by its branch name can come from a fork" is about such steps). A fork PR merges today with no check; this plan adds a hold for stacked run PRs and must not add a new refusal for every fork PR (scope; and the existing merge tests use fake gh answers with no repo fields). Named as a known limit in step 7 |
| X-B2 | Codex | blocking | An interactive stacked ship writes no Stacked on paragraph, so the guard misses the PR | VALID | Step 1: the interactive sentence also asks for the Stacked on paragraph; the body fallback then holds the PR |
| X-B3 | Codex | blocking | A stale report number can hide a different open parent in the body | PARTIALLY VALID | Earlier X-E2 (round 1) rejected the "later run" case for the report alone; the new evidence is the body as a second source. Step 7 now checks both numbers (each can only add a hold); test with #399 and #400 |
| X-N1 | Codex | non-blocking | Real PR base proven only by the first real run | RAISED BEFORE (round 3, X-N1) | No change |
| C-S1 | Claude | suggestion | Broken Old data sentence | VALID | Removed the dangling clause |
| C-S2 | Claude | suggestion | Step 13 roadmap text is already in the tree | VALID | Step 13 sets only the plan 2 status |
| C-S3 | Claude | suggestion | Step 11 must replace "the plans dashboard does not pass it yet" | VALID | Step 11 |
| C-S4 | Claude | suggestion | Step 12 must keep a sentence for old PRs on an `auto/` base | VALID | Step 12 |
| C-E1 | Claude | edge | A compare read that always fails | VALID | Step 7 known limits |

Found by one validator only: X-B1, X-B2, X-B3 (Codex); C-S1 to C-E1 (Claude).

## Regressions (step a, round 3 edits)

- REGRESSION: the round-3 Old data edit left a dangling clause (C-S1). Fixed this round.

## Final edits check

- Hunks read against pre-round-4: each does what its finding asked.
- Fix made in this check: Breaking changes said "up to three" reads; with two parent numbers it can be more. Reworded (Breaking changes section).
- Cross-references: step numbers unchanged (1 to 15); "step 7" and "step 6" references still point at the guard and the module.
- Propagation: the two-parent rule is in step 7 and Tests; Contracts already names both sources; the interactive paragraph is in step 1 and Context (interactive limits).
- Lane: `node .claude/scripts/lane-check.mjs plan` → `full (R1 size: 14 files, limit 4)`, unchanged.
- Unresolved: none.

## Validation response

Accepted blocking fixes: X-B2, X-B3 (partial). Rejected: X-B1. Round 4 was the last round: status READY (round 4 edits self-checked).
