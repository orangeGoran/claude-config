# Validation round 1 — 20261218-140958-test-stage-base-failures-partial-fallback

- Claude (plan-validator): ON — NEEDS REWORK
- Codex (validate-plan): ON — NEEDS REWORK
- Regressions from the previous round: none (first round)

## Findings

| # | Validator | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| C1 | Claude | The sort/open allow rules in `runExtra` never reach an upgraded repo: `RUN_EXTRA_ALLOW` is in the CONFIG block that the upgrade keeps | VALID (blocking) | `render.mjs` `keepConfig()`; this repo's `.claude/scripts/auto-pipeline.sh` has no lane-check rule, `.claude/settings.json` has it | Rules moved to the shared `allow` list (`CODEX_STEP_RULES`); decision, step 8, step 9, Wiring, Tests, After the merge updated |
| C2 | Claude | Rules for every repo put `codex-step.mjs` into a codex-off `auto-pipeline.sh`; `test/bootstrap-project-codex-steps.test.mjs:367` asserts it is absent | VALID (blocking) | test line 367 `assert.doesNotMatch(sh, /…codex-step\.mjs/)` | Solved by C1; step 9 and Tests check it stays absent |
| C3 | Claude | Goal says 48 failed files; the block has 44 `- failed:` and 13 `- sandbox:` | VALID | the live `-codex-test.txt` | Count fixed (Goal, Context risk) with the grep command |
| C4 | Claude | Step 12 dropped the third sentence of the skill-3-test evidence bullet | VALID | `skill-3-test/SKILL.md` Step 2 bullet | The bullet stays word for word; the sort rule is added after it |
| C5 | Claude | Codex reads skill-3-test and unit-suite.md, so the new sort rule could run inside its fix loop | VALID | `pipeline-test/SKILL.md` line 8 | Replacement bullet "The sort rules of the test skill" in step 11 |
| C6 | Claude + Codex (non-blocking) | The skill's "not in the diff" filter misses tracked uncommitted edits | VALID | `changeOf()` of `suite-mark.mjs` | No own filter: every still-failing file goes to `sort`, which says `in the change` itself; a test case for an uncommitted edit |
| C7 | Claude + Codex B1 | `open` gives a partial step after a `codex exit`/timeout/finish error fallback that left a result block, and accepts an incomplete done block | VALID (blocking) | `auto-pipeline.sh` `codex_step()` reasons; `parseResult()` Summary/Lint checks | `openWork(text, reportText)` checks the fallback reason, lint-error line, Summary and Lint first; tests for each rejected case |
| C8 | Claude | No launch-preflight line for the new rules, not named as a deviation | VALID | `check_run_permissions` lists lane-check | Named as a deviation with the reason (a denied call is no stop) |
| C9 | Claude | `checklist.md` and `contracts.md` need the new caller and reader | VALID (already step 17) | plan step 17 | No change |
| C10 | Claude | The `open` test should spawn the script | VALID | selftest style | Test changed to a spawned process |
| C11 | Claude | Sibling plan `20261218-140959-test-tmp-outside-repo` edits the same template and test file | VALID | the plan file exists | Named in Context |
| C12 | Claude | Edge cases: e2e-only sandbox files with no e2e row; zero open unit files; resume of the session | VALID | — | Step 12 covers each |
| C13 | Claude | The plan takes the parent's open decision and narrows item 3; parents need updates | VALID | parent Plans/Open decisions | Parent plans updated (see below) |
| X2 | Codex | Codex evidence can be stale after a lint rewrite or a changed test helper | PARTIALLY VALID (blocking) | `codex_step()` lint loop; `importGraph()` | Any session edit other than an open file or a new plan test file runs the Scoped gate; a lint-error line refuses partial; a silent formatter rewrite is an accepted risk, named |
| X3 | Codex | The sort writes `- base failure:` when the base run gives no test names and the branch does | VALID (blocking) | `sortFailures()` `baseNames.size` check | New decision and step 4: `- failed: … the base run gives no test names`; test case |
| X4 | Codex | The sorted-failure exception conflicts with the zero-failure check of Step 3 | VALID (blocking) | `skill-3-test` Step 3 item 3; `unit-suite.md` item 2 | Decision "A sorted gate passes with its raw counts"; step 12 changes Step 3 item 3; step 15 keeps raw counts |
| X5 | Codex | The child contradicts the parent (direct importers, open trust decision) | VALID (blocking) | parent Plans items 3, 4 and Open decisions | Parent plans updated with the owner decision of 2026-12-18 |

## Regressions

None (first round).

## Parent plans changed

- `.plans/20261218-114812-test-stage-cost-parent.md`: items 3 and 4 link this plan; owner decision added; the plan 4 open decision removed.
- `.plans/20261215-120000-codex-test-fallbacks-parent.md`: child 3 open decision moved to Owner decisions.

## Validation response

All 13 Claude findings and 5 Codex blocking findings + 1 should-fix were checked against the repo. 18 VALID or PARTIALLY VALID, applied to the plan; 0 INVALID. Only Claude found C1/C2 (the CONFIG block and the codex-off test); only Codex found X3 (base runs with no test names) and X4 (the Step 3 zero-failure check). Accepted blocking fixes → round 2.
