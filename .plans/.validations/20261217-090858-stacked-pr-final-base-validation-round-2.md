# Validation round 2 — 20261217-090858-stacked-pr-final-base

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, no blocking)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)

## Findings

| ID | Validator | Kind | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| X-B1 | Codex | blocking | After the parent merges, the guard lets the child merge before the PR update merged the base in | VALID | A squash merge of the child before the update can bring back parent code that a later parent fix removed (the 3-way merge takes the child side when the base side equals the merge base). Step 6 baseMergeText() + STACK_COMPARE_JQ; step 7 compare read of the parent's merge_commit_sha with the reviewed head; tests for ahead, identical, behind, diverged, read failure; Breaking changes; docs step 12 |
| X-S1 | Codex | suggestion | changelog-validate.mjs missing from How to verify | VALID | Added (allow rule `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`) |
| C-S1 | Claude | suggestion | watcher-watcher.test.mjs also merges through the API | VALID | Breaking changes + How to verify |
| C-S2 | Claude | suggestion | Third stale launcher comment (stacked run block) | VALID | Step 5 |
| C-S3 | Claude | suggestion | contracts.md Final base row lacks the new readers | VALID | Step 11 |
| C-S4 | Claude | suggestion | Lane count | VALID | Measured with lane-check.mjs plan: 14 files |
| C-E1 / X-E1,E2 | both | edge | Mixed chain with an old parent on `auto/<grandparent>`; parent fix after the child started | VALID | Old data sentence; the X-B1 compare covers the fix case |

Found by one validator only: X-B1, X-S1 (Codex); C-S1, C-S2, C-S3 (Claude).

## Regressions (step a, round 1 edits)

None. Self-check fixes before this round's validators: Affected files and Wiring rows named only the first exports (propagated); the hand-off Breaking changes line was labelled skill-5-ship (fixed to the run's commit-mode hand-off).

## Validation response

Accepted blocking fix: X-B1. Next: round 3.
