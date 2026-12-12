# Validation round 3 — 20261207-205558-plan-base-drives-run.md

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-3.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-3.md`)
- Before the round: the plan was updated by hand to the dashboard split (#163) paths (`features/pr/routes.mjs` `localTarget()`, `features/plans/project-plans.mjs` `planBase()`, `features/conductor/routes.mjs` `goBlob()`, `features/sprints/sprints.mjs` `SPRINT_NAME_RE`, `features/contracts-jump/contracts-jump.mjs` `jumpPlanText()`). Both validators confirmed those paths.
- Regressions: none (first round of this run).

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | `codex_step()` and `run_suite_between()` still use `BASE_BRANCH` | VALID | `auto-pipeline.sh` template :901, :904, :1017, :1106, :1109; both run in the `start_session()` subshell (:1146) | Step 3, D5 sentence, Affected files, Breaking changes, unit tests |
| F2 | Claude B2, Codex B2 | Items 3, 5.2, 5.3 moved to phase files; `unit-suite.md:71` not named | VALID | `phase-verify.md:7`, `phase-document-commit.md:21,22,26`, `unit-suite.md:71` | Step 9, Affected files, Reference implementation, D5, unit tests |
| F3 | Claude B3, Codex B3 | `skill-4-verify` lines 189 (tree mark) and 192 (Codex test-review `--base`) not covered | VALID | `skill-4-verify/SKILL.md:189,192` | Step 7, Affected files, unit tests |
| F4 | Claude B4 | `'planBase'` in `GITHUB_NEEDS` breaks `fakeCtx()` | VALID | `features/pr/routes-github.test.mjs:22,65` | Step 10, Affected files, How to verify |
| F5 | Claude B5 | Step 11 names wrong assertions | VALID (more than reported) | `test/bootstrap-project.test.mjs:158,614,618`, `bootstrap-project-fresh-sessions.test.mjs:314,315`, `bootstrap-project-pipeline-skill.test.mjs:580`, `bootstrap-project-codex-steps.test.mjs:324`, `bootstrap-project-run-rules.test.mjs:430` | Step 11, Affected files |
| F6 | Claude S1 | Helpers and the `--trust-worktree` test live in other files | VALID | `test/bootstrap-project-helpers.mjs:25` (`bootstrapRepo`), `pipelineBash` import at `test/bootstrap-project.test.mjs:9`; `bootstrap-project-pipeline-skill.test.mjs:402` | Reference implementation, Wiring, Tests |
| F7 | Claude S2 | `test/bootstrap-project.test.mjs` is 721 lines: new file | VALID | `wc -l` | New `test/bootstrap-project-run-base.test.mjs` in Hard rules, Affected files, Tests, How to verify |
| F8 | Claude S3 | 3d-2 hand push decision was taken (2A, 2026-12-09) | VALID | parent plan 3d-2 item | Context, D1 wording (decision unchanged) |
| F9 | Claude S4 | `--status` / `--cleanup` read report Base without the D2 check | VALID | step 5 | Step 5: fall back to `BASE_BRANCH` on a bad value; one test |
| F10 | Claude S5 | `contracts.md` should name `watcher-conditions.mjs` as the `planBase` reader | VALID | `features/watcher/watcher-conditions.mjs:54` | Step 12 |
| F11 | Claude S6 | Assert the `ship.mjs merge … --base sprint/demo` rule | VALID | `auto-pipeline.sh` template :332 | Unit tests |
| F12 | Codex N1 | Record the `/code-review` interface check in the run report | VALID | plan Harness constraints | One sentence |

Only Claude found F4–F11; only Codex found F12. Both found F1–F3.

## Validation response

All 12 findings accepted and applied to the plan. No owner decision needed: F8 only brings the plan in line with the owner's 2A answer in the parent plan; D1–D5 and the owner answers are kept.
