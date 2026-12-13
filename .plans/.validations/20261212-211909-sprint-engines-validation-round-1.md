# Validation round 1: 20261212-211909-sprint-engines.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`20261212-211909-sprint-engines-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`20261212-211909-sprint-engines-validation-codex-1.md`)
- Regressions: none (first round of this run)

## Findings

| ID | Validator | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | The test "sprints.mjs has no imports" fails after step 4 | VALID | `features/sprints/sprints.test.mjs:35-39`. Step 5, Affected files and Deviations now change that test to allow only `../../engines.mjs`. |
| F2 | Claude (blocking) | No test can fail on the env group key of launchPipeline(); the e2e test runs with the queue on | VALID | `launch/routes.mjs:504,612` start each queued plan alone. Added a fake-context test in `routes-launch.test.mjs` with a recording launcher (Tests, step 9, Affected files). |
| F3 | Codex (blocking) | Resume reads only `<plansDir>/<slug>.md`; the plan can be in the worktree's `.plans/done/` | VALID | `ctx.worktreeOf` is in LAUNCH_NEEDS (`launch/routes.mjs:451,500`). Step 9 reads plansDir, then the worktree, then worktree `done/`; test added; docs step 16. |
| F4 | Claude | `engines` names both the handler and the lookup | VALID | Renamed the lookup to enginesFor(); the handler is returned as `setEngines` (step 6, step 8, Wiring, Affected files). |
| F5 | Claude | dash.mjs may import only the conductor feature | VALID | `test/features.test.mjs` KNOWN_USES `'bin/dash.mjs': ['conductor']`. Step 10 and a Deviation say it imports ENGINE_STEPS/ENGINE_VALUES from `../engines.mjs`. |
| F6 | Claude | The AUTO_PIPELINE_ENGINE_NOTE description is stale in contracts.md and the launcher comment | PARTIALLY VALID | `skills/bootstrap-project/references/contracts.md:79` updated in step 16. The comment at `auto-pipeline.sh:39` (repo copy and template) is an owner open item: `.claude/` is not writable by a run, and a template-only change would make the copies differ. |
| F7 | Claude | enginesFor() also uses an ended sprint | VALID | Now only LIVE_STATUSES (step 6d), with tests. |
| F8 | Claude | The Engines error hardcodes the step list | VALID | Built from ENGINE_STEPS (step 4), test checks it. |
| F9 | Claude | Deviation lists ENGINE_VALUE_LABELS, step 4 does not | VALID | Deviation now lists only ENGINE_STEPS and ENGINE_VALUES (labels are used by engineChoices() in engines.mjs). |
| F10 | Claude | writeSprint() has no Engines option; watcher-helpers.mjs is 790 lines | VALID | The e2e test writes the line itself; helpers unchanged. |
| F11 | Claude | E2E log lines must be matched by slug, after settle() | VALID | Tests section updated. |
| F12 | Claude | Step 16 misses the conductor paragraph and the dash table | VALID | Step 16 updated. |
| F13 | Claude + Codex | The "11 open from-pipeline tickets" claim is not verified | INVALID | The planner ran `gh issue list --label from-pipeline --state open --json number,title --limit 100` in this session: 11 tickets (#236, #227, #210, #187, #186, #110, #108, #100, #85, #84, #83). The validators could not run gh. |
| F14 | Claude (edge) | A bad Engines line should give the global env | VALID | parseSprint gives `{}` on error; enginesFor() test. |
| F15 | Claude (edge) | A state tick can close an open dropdown | VALID | `features/checklist/panel.js` renderChecklist() paints when the ledger text changes. Step 13 adds a focus rule; Browser test checks it. |
| F16 | Claude (edge) | Two quick picks can give 409 | VALID | Step 13 names the alert and repaint; Browser test covers a 409. |
| F17 | Claude (edge) | A plan of a proposed or paused sprint gets its engines | VALID | Intended (LIVE_STATUSES); test added for enginesFor(). |
| F18 | Codex | The page test does not exercise the change handler, a failed POST or a tick during a save | PARTIALLY VALID | The page tests have no DOM harness (they test HTML text). The Browser test now checks a save, a 409 and a tick with an open dropdown; the Tests section says so. |
| F19 | Codex (edge) | Duplicate Engines header lines | VALID | parseSprint gives `the header has more than one Engines line` (step 4, test). |

Only Claude found F1, F2, F4–F12, F14–F17. Only Codex found F3, F18, F19.

## Validation response

Accepted and applied: F1–F5, F7–F12, F14–F17, F19. Partially applied: F6 (the launcher comment is an owner open item), F18 (covered by the Browser test). Rejected: F13 (the planner read the tickets in this session).
