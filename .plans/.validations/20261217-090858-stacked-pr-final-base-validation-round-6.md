# Validation round 6: 20261217-090858-stacked-pr-final-base.md

- Run: owner answer 2A (validate on today's main), `--max-rounds 2`, round k = 2 of this run (the last).
- Claude (plan-validator): ON, APPROVE WITH CHANGES, report `-validation-claude-6.md`
- Codex (validate-plan): ON, NEEDS REWORK, report `-validation-codex-6.md`

## Regressions (step a: round 5 edits, diff pre-round-5 → pre-round-6)

None. Claude checked every quote that round 5 added against main 16322b8c (word for word) and the step 9a mechanics (jq text at `routes.mjs:371`, fake gh argv, no other `fail-pr` merge). Cross-references (step 9a) consistent.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (B1) | Interactive ship: step 1 asks for the Stacked on paragraph, but the Step 5 condition needs a report line; interactive has no report. | VALID | Step 2: the condition names the interactive case and the source of `<base>` and `<n>` (`gh pr view <base> --json number`); step 3 condition; Tests (rendered check). |
| F2 | Codex (B2) + Claude (edge case) | After the parent merges, the report scan removes the Stacked on line (`core/pr-update.mjs:240`); a later ship or finish writes the body again with no paragraph; the guard then has no mark while the PR update may still wait. | VALID | New step 7a: `movedReport()` keeps the Stacked on line (its only other reader `report_stacked_on()` has no caller); steps 2/3: the body paragraph needs an `auto/` Base; tests of pr-update, watcher-stack, routes-watcher-stack updated; Goal example, Context, Contracts, Breaking changes, steps 11/12, Tests, How to verify, Affected files, Hard rules, Decisions; parent D12 sentence. |
| F3 | Claude (non-blocking) | Affected files does not name the stack step paragraph of `docs/plans-dashboard.md`. | VALID | Fixed. |
| F4 | Claude (non-blocking) | Hard rules "Tests for logic changes" misses the step 9a test files. | VALID | Fixed (also the 7a files). |
| F5 | Claude (non-blocking) | Contracts does not name the Final base row. | VALID | Fixed. |
| F6 | Claude (non-blocking) | Guard cases where the merge runs need a `ctx.pullRoot` stub. | VALID | Tests note. |

Only Codex found F1. Both found F2 (Claude as an edge case). Raised before: 0.

## Validation response

Applied: F1–F6. Rejected: none. Lane check: full (R1 size: 24 files, limit 4); lane line updated.

## Final edits check

Read `diff -u pre-round-6 plan`. One gap found and fixed: Hard rules "Restart after dashboard changes" did not name `apps/dashboard/core/pr-update.mjs` (step 7a) — fixed in Hard rules. A search for stale text ("removes the Stacked on", "close draft PR", "GitHub moves") finds only the intended quotes (Context line 31 "today it also removes", step 12 old-text quote). Unresolved: none.
Parent plan changed: `.plans/20261216-101615-stacked-plans-parent.md` (D12 sentence: the Stacked on line stays).
