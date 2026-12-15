# Validation round 2: 20261215-161225-branch-suite-spill-slot.md

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 edits: 2, both fixed before the validators ran: "Step 7 writes this" (now step 12) and "(step 4)" for the #275/#276 adaptation (now steps 6 and 8). The snapshot was taken again after the fix.

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex only | ▶ Run now checks `canStart()` before a waiting request of another branch: a newer request can start ahead of an older one | VALID | New decision "older waiting request keeps its place"; steps 7 and 8; tests in both test files |
| F2 | Codex only | #275/#276 final shapes cannot be checked now | PARTIALLY VALID | Already in step 8; made stricter: a rule difference stops the run and goes to Open items. The `Waits for` lines make the run start only after both merge |
| F3 | Claude only | A #276 report job (`sha: null`) matches #275's "this branch runs" in `mergeBackRun()` | VALID | Step 8: a report job is not "this branch runs"; one test |
| F4 | Claude only | The `recover()` skip is not proven on the tick path (fake PIDs not in `alive`) | VALID | #319 case and merge-back case put the PID in `t.alive` and check the saved `running` |
| F5 | Claude only | No test shows that a spill job does not take the local slot | VALID | New unit case |
| F6 | Claude only | Server test: `workers.json` before `tickServer()`, `CHECK_SLOT_DIR`, the Bearer header, `until()` | VALID | End-to-end section rewritten |
| F7 | Claude only | Server test checks only the positive case | VALID | A first tick with no poll starts nothing |
| F8 | Claude only | #319 unit case start order; `t.tick()` hangs on a gated job | VALID | Case rewritten |
| F9 | Claude only | Step 9: #275's extra `view()` rows and `mergeBack` field | VALID | Named in step 9 |
| F10 | Claude only | `suite-slots.mjs` shape has a closure loop | VALID | `startQueued()` inside `suiteSlots()`, with `projOf`, `tipsOf`, `runJob`, `log` passed in |
| F11 | Claude only | Step 5: does `startWaiting()` run after a report-job start | VALID | Step 5: the tick returns; the next tick runs it |
| F12 | Claude only | "parent Open decisions" does not list the two new open decisions | VALID | Added to the parent's Open decisions (plan file edit by the lead); Context line updated |
| F13 | Claude only | Note the local-job-that-spills side effect and the tip reads during jobs | VALID | "Known side effects" bullet in Context |
| F14 | Codex only | The `grep` in How to verify passes with one file | VALID | Two greps |
| F15 | Codex only | Edge case: a seen worker leaves before the offer; test the local fallback | INVALID (for this plan) | The fallback is check-slot behaviour (plan 1 tests: no worker → the part stays in the line); this plan has no code on that path |

## Validation response

Applied F1, F3–F14; F2 partly; rejected F15 with the reason above. No owner decision needed.

## Final edits check

- Problem: the removal of the parent-plan sentence in step 12 joined steps 12 and 13 on one line. Fixed (step 13 on its own line). Checked again: the step numbers 1–13 are in order; the references "step 4", "step 6", "steps 6 and 8", "steps 6–9", "Step 12" point at the right steps.
- Checked: every new rule (older request keeps its place, report job in `mergeBackRun()`) is in Context, Steps and Tests.
- Unresolved: none.
