# Validation round 2: 20261212-211909-sprint-engines.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`20261212-211909-sprint-engines-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`20261212-211909-sprint-engines-validation-codex-2.md`)
- Regressions from the round 1 edits: none (diff of pre-round-1 and pre-round-2 read; citations, step numbers and the enginesFor rename checked in every section)
- Raised before: 0

## Findings

| ID | Validator | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | ckSprintParts() does not pick the new sprintEnginesHtml(), so five page test files throw | VALID | `test/dashboard-page-helpers.mjs:30` picks sprintBoxHtml with a fixed regex list. Step 14 adds the pick; step 12 makes it a top-level function; Affected files and How to verify list the five files. |
| F2 | Codex (blocking) | Resume prefers the main copy over the worktree copy of the plan | VALID | The resume continues the worktree. Step 9 now reads the worktree, then worktree done/, then plansDir; test of conflicting Sprint lines added; docs step 16. |
| F3 | Claude | The fake-context launch test setup is not spelled out | VALID | `routes-launch.test.mjs:65-75` has never() stubs for chatEnd, relatedEnv, pipelineModes. Tests bullet names the overrides, the temp files, the known resume mode, until() and set compare. |
| F4 | Claude | Two checks are in the wrong test bullet | VALID | Moved to the routes-sprints bullet. |
| F5 | Claude | A sprint read error can fail a direct launch or resume | VALID | Step 8 adds sprintEnginesOf with try/catch and null. |
| F6 | Claude | Docs should say what a bad Engines line does | VALID | Step 16 says it is a sprint error, as a bad Kind line. |
| F7 | Claude (optional) | Worktree paths assume `.plans/` | INVALID for this plan | The launcher uses the same `.plans/` paths in the worktree today (validator's own note). No change. |
| F8 | Codex | The e2e test does not show a watcher or launch-line start | PARTIALLY VALID | With the queue on, /api/launch goes through startFromLine() (`launch/routes.mjs:435,529`); the watcher (`watcher.mjs:264`) and dash launch call launchPipeline(), which the fake-context test proves. The Tests section now says so. |
| F9 | Codex (edge) | A start after a settings change uses the new settings | VALID (already covered) | enginesFor() reads the sprint file at each call; the e2e `dash sprint-engines` part proves it. Stated in the Tests section. |

Only Claude found F1, F3–F7. Only Codex found F2, F8, F9.

## Validation response

Accepted and applied: F1–F6, F9 (text). Partially applied: F8 (explained, no new test). Rejected: F7.
