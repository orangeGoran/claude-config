# Validation round 3: 20261212-211909-sprint-engines.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking issue (`20261212-211909-sprint-engines-validation-claude-3.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`20261212-211909-sprint-engines-validation-codex-3.md`)
- Regressions from the round 2 edits: none (the validators checked each round-2 edit against the code; the planner checked the step numbers and the moved test lines)
- Raised before: 1 (F9)

## Findings

| ID | Validator | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | Removing the first of two Engines lines can make an old second line the value | VALID | parseSprint keeps the first header value (`sprints.mjs` HEADER_RE loop, `!(m[1] in head)`). setSprintEngines() now removes every Engines line and writes one; POST /api/sprint/engines refuses a file with two lines (409); tests added. |
| F2 | Claude | Hard rules says `skills/` is not touched, but step 16 edits contracts.md | VALID | Hard rules line rewritten. |
| F3 | Claude | contracts.md env row still says only `engines.json` | VALID | `skills/bootstrap-project/references/contracts.md:23`; step 16 updates it. |
| F4 | Claude | The step 8 catch path has no test | VALID | The try/catch moved into enginesFor() (step 6d); server.mjs keeps one CTX line; a route test with a throwing stat added. |
| F5 | Claude | `dash launch` does not call launchPipeline() itself | VALID | It writes a go record that the watcher starts (`features/conductor/routes.mjs`, `watcher.mjs:264`). Wording fixed. |
| F6 | Claude | Test teardown can fail while detached children write | VALID | The test removes its folder after the children exit, with RM_RETRY (`apps/dashboard/test/teardown.mjs:24`). |
| F7 | Claude (edge) | A resume with no worktree and the plan in `<plansDir>/done/` | VALID | Step 9 adds that fourth path. |
| F8 | Claude (edge) | The group key depends on the key order of engineEnv() | VALID | Step 9 says engineEnv() writes keys in ENGINE_STEPS order, then the note. |
| F9 | Codex | The 11 open tickets claim is not verified | RAISED BEFORE (round 1, F13) | No new evidence. No change. |
| F10 | Codex | More launcher groups can mix failure output in `_dashboard.log` | INVALID for this plan | The shared log and the offset read are there today: launchPipeline() already makes one launcher call per mode and fast lane (`launch/routes.mjs:105-115`), so concurrent calls exist now. The plan does not change how a failure is read. A separate ticket can take it. |

Only Claude found F2–F8. Only Codex found F1, F9, F10.

## Validation response

Accepted and applied: F1–F8. Rejected: F10 (existing behavior, outside this plan). Raised before: F9.

Note for the owner (pre-existing, not planned): concurrent launcher calls share `_dashboard.log`, so the failure text of one plan can hold lines of another launcher (F10).
