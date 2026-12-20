# Validation round 1 — 20261220-130144-lean-browser-tester

- Claude: ON (APPROVE WITH CHANGES)
- Codex: ON (NEEDS REWORK)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B3 | The agent Limits forbid the `flows/` writes that Step 2.5 (`skill-3-test/SKILL.md` Step 2.5 item 3) keeps | VALID | Limits allow `flows/`, `INDEX.md` and the report page; test checks it |
| F2 | Claude B2, Codex B5 | "A blocked round does not count" has no end and conflicts with the BLOCKED rule and the refused-command rule | VALID | One more try after a setup fix, then BLOCKED; refused command keeps item 3; a blocked round 2 keeps round 1 |
| F3 | Codex B1 | A budget stop leaves untested items with no caller action | VALID | Not-tested items go to the round 2 brief, then open points `not tested (budget)`; phase-implement-test puts them in PR Findings |
| F4 | Codex B2 | The screenshot limit conflicts with the evidence shots (beforeAfterShot, changeShot) | VALID | Evidence shots stay; only extra shots are cut. No owner question: the screenshot line is not an owner decision |
| F5 | Codex B4 | The brief always gives the plan's section and both URLs; the fast lane and follow-ups use their own scope | VALID | Brief takes "the scope of this call" with the compare mode from the caller |
| F6 | Codex B6 | `grep -c` is not a Commands row | VALID | Removed; the tests carry the check |
| F7 | Claude S1 | Write `subagent_type: "browser-tester"` and test it, as verify does for the lean reviewer | VALID | Done |
| F8 | Claude S2 | No fallback when the agent file is missing | VALID | General-purpose Sonnet fallback, as the lean-reviewer fallback |
| F9 | Claude S3 | Background runs: the agent has no tool to watch them | VALID | Scripts run in the foreground; long runs split |
| F10 | Claude S4 | Test title still says Sonnet subagent | VALID | Rename in step 6 |
| F11 | Claude S5 | Vague "once" check | VALID | Exact sentence in the test |
| F12 | Claude S6, Codex S3 | Changed files from the current `origin/<base>`, and no default base | VALID | `<base ref>...HEAD` plus `git status --porcelain`, `<base ref>` as in Scope |
| F13 | Claude S7 | This repo's own `.claude/` copy keeps 3 rounds until the upgrade | VALID | Open item line in How to verify |
| F14 | Codex S1 | Measurement method per tester transcript is vague | VALID | Method written (agentType, unique message ids) |
| F15 | Codex S2 | The repo has an HTTP API | VALID | End-to-end reason fixed |

Only Codex: F3, F4, F5, F6, F14, F15. Only Claude: F7–F11, F13.

## Regressions

None (round 1).

## Validation response

All 15 findings are valid and applied to the plan. No owner decision was needed.
