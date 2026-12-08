## Plan validation (codex): 20261208-162824-fresh-session-every-step.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Retry] A failed suite result remains eligible after the Fix round: the newest suite-exit line still follows the newest suite-cut line, so the next Final run can consume the same failure instead of requesting the second suite cut promised by the plan — `.plans/20261208-162824-fresh-session-every-step.md:127`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:145` — track result consumption per gate or attempt, and test a failed suite followed by a fix and a new suite run.
- [Error handling] A green suite whose mark cannot be recorded has no defined re-entry behavior. `record` can exit 2 when counted files changed, so the next `check full` need not succeed; the plan handles only exit 0 with a recorded mark or a non-zero suite exit — `.plans/20261208-162824-fresh-session-every-step.md:122`; `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:14` — define a safe response to failed `start` and failed `record`, including how to avoid reusing an unverified result, and test both.
- [Integration] The launcher hardcodes `node .claude/scripts/check-slot.mjs full` as the full-test command, while the existing skill runs the project's **Test (full)** command and permits that row to be unavailable — `.plans/20261208-162824-fresh-session-every-step.md:122`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:109`; `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:8` — specify how the launcher obtains and runs the actual configured command, or prove and enforce that every supported project uses this wrapper; cover unavailable and differently configured commands.

### Non-blocking concerns

- [Verification] The fake suite test checks the parent command line, but does not establish that the real `sh -c` process retains the marker throughout a real suite or that the dashboard detects it — `.plans/20261208-162824-fresh-session-every-step.md:152`; `apps/dashboard/server.mjs:578` — include this in the first upgraded-run check, or add a representative process-liveness test.

### Edge cases the plan should address

- A launcher interruption after the suite ends but before its result or mark is written — recovery must not reuse a stale result or leave the run silently stopped.
- A suite result from an earlier attempt with the same gate — it must be consumed only once.
- A green suite with a failed mark operation — it must not be reported as reusable.
- A project whose full-test command is unavailable or differs from the check-slot wrapper.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261208-162824-fresh-session-every-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Track consumption of each suite result by gate and attempt so that a failed result followed by a Fix round causes a new suite cut rather than consuming the old result again. Add a test for that sequence. (evidence: .plans/20261208-162824-fresh-session-every-step.md:127; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:145)
2. Define safe handling for suite-mark start and record failures, including a green suite whose mark cannot be recorded, and test both failures. Do not treat an unrecorded result as reusable. (evidence: .plans/20261208-162824-fresh-session-every-step.md:122; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:14)
3. Specify how the launcher runs the project's actual Test (full) command, or prove and enforce that every supported project uses the check-slot wrapper. Cover unavailable and differently configured commands. (evidence: .plans/20261208-162824-fresh-session-every-step.md:122; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:109; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:8)

SHOULD FIX:
1. Verify that the real suite process retains the liveness marker throughout the run and that the dashboard detects it, either in the first upgraded-run check or a representative process-liveness test. (evidence: .plans/20261208-162824-fresh-session-every-step.md:152; apps/dashboard/server.mjs:578)

ADD THESE EDGE CASES:
- Launcher interruption after the suite ends but before its result or mark is written.
- A result from an earlier attempt with the same gate.
- A green suite with a failed mark operation.
- A project with an unavailable or differently configured full-test command.

Do not change anything the validation did not flag.
```