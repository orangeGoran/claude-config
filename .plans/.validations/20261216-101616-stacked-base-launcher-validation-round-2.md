# Validation round 2: 20261216-101616-stacked-base-launcher.md

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-2.md`
- Regressions from round 1 edits: 1 (G1 below: the round-1 `report_base_problem()` text broke the old-report fallback). Both validators found it; fixed this round.

## Findings

| ID | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| G1 | Claude + Codex (blocking) | `report_base_problem()` refuses an old report with no Base line (`report_base` prints nothing, `base_problem ""` fails); today the callers turn a missing line into `BASE_BRANCH` | VALID (REGRESSION of round 1) | Step 2: missing line → `$BASE_BRANCH`, empty value still refused, own slug from the report file name; S5 says it; tests for both cases |
| G2 | Claude | `need_tools()` checks only `claude` and `jq`; the launcher never called gh | VALID | Hard rules and S4 text fixed: first gh call, a missing gh gives the S4 SKIP |
| G3 | Claude | S4 does not say where gh runs, nor keep stderr apart from the JSON | VALID | S4: runs in `$REPO`, stderr to a temp file of `$RUNS_DIR` |
| G4 | Claude | A bare `--stack-on auto/x` is read as two plan names | VALID | S3 and step 3 refuse it; test |
| G5 | Claude | Existing tests read the skill sentences that steps 9 and 10 change | VALID | Steps 9 and 10 add sentences and keep the old ones word for word; the test files are named |
| G6 | Claude | No exact SKIP text for a fork PR | VALID | S4 text added |
| G7 | Claude | Skip tests after the gh check need a fake gh with a good PR | VALID | Tests say so |
| G8 | Claude + Codex (non-blocking) | `isStackBase()` of plan-lanes leaves out the own-branch rule | VALID | Step 8 and a plan-lanes test |
| G9 | Claude | The place of the Stacked on line next to the changelog-entry marker is not stated | VALID | S6: after the marker; rendered-text test |
| G10 | Claude | Step 4 is too long | VALID | Split: new step 4 `stack_pr_of()`, steps renumbered 5 to 16, all step references updated |
| G11 | Claude (edges) | Two open PRs for one head; a repo gh cannot map; a PR number that is not digits | VALID | S4 SKIP texts; tests |

Found by one validator only: G2 to G7, G9 to G11 (Claude). Both: G1, G8.

## Validation response

All 11 findings are valid and applied. None needs an owner decision.

## Final edits check

- Read the diff of this round against `-pre-round-2.md`. Each hunk does what its finding asked.
- Cross-references: the step split moved steps 5 to 15 to 6 to 16; the Tests references now name step 5 (launch), step 7 (`--status`/`--cleanup`), step 8 (plan-lanes), step 11 (dashboard) and step 16 (try by hand); checked with grep.
- Propagation: `stack_pr_of()` is in Affected files; the own-branch rule is in S1, S5, step 8, step 11 and the tests; the gh rules are in S4, Hard rules and the tests.
- Fixes made in this check: none. Unresolved problems: none.
