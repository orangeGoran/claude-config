# Validation round 1: 20261220-135508-stale-tests-after-direct-commits

- Claude: ON (APPROVE WITH CHANGES, no blocking issues)
- Codex: ON (APPROVE WITH CHANGES, 2 blocking issues)
- Regressions: none (first round of the run)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | One check-slot call with six files runs three server test files in one node --test part; apps/dashboard/AGENTS.md says run the server test files one at a time | VALID | How to verify: four calls one after the other; the three server test files each in their own call |
| F2 | Codex (blocking) | git diff --stat cannot fail | VALID (also Claude) | Replaced by `git diff --quiet origin/main -- . ':(exclude,glob)**/*.test.mjs' ':(exclude).plans'`; checked in the main checkout: it lists only non-test, non-plan files |
| F3 | Codex | The revert check of the @@ tests cannot reach the rendered file of the test | VALID | Steps 1 and 2 add an assert that the LEFTOVER pattern rejects @@END@@ and @@IF HAS_TICKETS@@ and accepts @@ -0,0 +1 @@ (covers the edge case "both in one file"); Tests updated |
| F4 | Codex | Reproduction and PR #422 status not verified | INVALID | The planning session ran the 8 files through check-slot on origin/main 34095464 (50 pass, 8 fail); the Claude validator read PR #422 with gh (open, changes only dashboard-router and test-line-guard tests) |
| F5 | Codex edge case | No cin element in the checklist harness | VALID, already covered | Harness constraints already says the optional chain does nothing; Claude confirmed |
| F6 | Claude | Name that a full suite can still show #387 timing failures and PR #422 failures | VALID | Note under How to verify |
| F7 | Claude | A later stale assert in the same test can fail after the first fix | VALID | New step 7 (later asserts in scope when they come from the root cause commits) |
| F8 | Claude | Step 1 comment leaves out @@IFNOT NAME@@ and the link to render.mjs | VALID | Comment names all four forms and renderText() of render.mjs |
| F9 | Claude | check-slot calls run in the background with check-slot.mjs wait | VALID | Named in How to verify |

Only Codex found F1 and F3; only Claude found F6 to F9.

## Validation response

Accepted: F1, F2, F3, F6, F7, F8, F9 (F5 already covered). Rejected: F4 (evidence above). Blocking fixes applied (F1, F2), so round 2 runs.
