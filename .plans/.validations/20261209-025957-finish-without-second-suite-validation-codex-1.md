## Plan validation (codex): 20261209-025957-finish-without-second-suite.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Control flow] Part 1 still runs `Test (full)` in the finish session when a deferred fix changes no production code. The proposed edit only intercepts the Scoped gate’s fallback, while the existing `Else run Test (full) once` branch also applies to unattended runs. A test-only or documentation-only fix can therefore cause a full suite in Part 1 and another in Part 4. Specify separate unattended and interactive branches, deferring the unattended full run to Part 4. — [skill-6-finish/SKILL.md:70](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:70), [plan:93](/Users/gorantubic/Workspace/claude-config/.plans/20261209-025957-finish-without-second-suite.md:93)
- [Control flow] The Scoped gate also falls back to a full run when `Test (one file)` is unavailable, even if `scope full` succeeds. The plan’s stated decision covers only scope exits 1 and 2, leaving that path ambiguous. Defer every Scoped gate fallback for unattended finish Part 1, including an unavailable one-file test command, and test that case. — [skill-auto-pipeline/SKILL.md:152](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:152), [plan:31](/Users/gorantubic/Workspace/claude-config/.plans/20261209-025957-finish-without-second-suite.md:31)
- [Tests for logic changes] The plan changes launcher logic but verifies only the bootstrap test file. The project requires logic-change tests to run with `npm test`; add the repository’s full-test command, `node .claude/scripts/check-slot.mjs full`, to verification. — [AGENTS.md:15](/Users/gorantubic/Workspace/claude-config/AGENTS.md:15), [plan:127](/Users/gorantubic/Workspace/claude-config/.plans/20261209-025957-finish-without-second-suite.md:127)

### Non-blocking concerns

- [Scope] The goal and release-note instruction say the finish suite runs at most once and never in its session, but the plan explicitly retains in-session runs for disabled fresh sessions and after a failed suite’s fix round. Qualify those statements so they describe the shipped behavior. — [plan:10](/Users/gorantubic/Workspace/claude-config/.plans/20261209-025957-finish-without-second-suite.md:10), [plan:26](/Users/gorantubic/Workspace/claude-config/.plans/20261209-025957-finish-without-second-suite.md:26), [plan:34](/Users/gorantubic/Workspace/claude-config/.plans/20261209-025957-finish-without-second-suite.md:34)

### Edge cases the plan should address

- A deferred fix changes only tests or documentation: unattended Part 1 must defer its full suite, and Part 4 must either reuse a valid mark or run the suite.
- `Test (one file)` is unavailable: the Scoped gate’s fallback must also be deferred.
- A failed between-session suite, an unusable result, and a fix-round retry: distinguish the intended in-session fallback from the normal successful cut.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-025957-finish-without-second-suite.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Separate the unattended and interactive paths in finish Part 1 item 8. Defer the unattended full run when a deferred fix changes no production code; retain the interactive full run. Add a test for a test-only or documentation-only fix. (Evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:70; .plans/20261209-025957-finish-without-second-suite.md:93)
2. Defer every unattended finish Part 1 Scoped gate fallback, including when Test (one file) is unavailable, and add coverage for that case. (Evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:152; .plans/20261209-025957-finish-without-second-suite.md:31)
3. Add the full-test command `node .claude/scripts/check-slot.mjs full` to verification so the logic-change tests run with npm test. (Evidence: AGENTS.md:15; .plans/20261209-025957-finish-without-second-suite.md:127)

SHOULD FIX:
1. Qualify the goal and release-note wording to state the exceptions for disabled fresh sessions and the fix round after a failed suite. (Evidence: .plans/20261209-025957-finish-without-second-suite.md:10, :26, :34)

ADD THESE EDGE CASES:
- An unattended deferred fix changes only tests or documentation.
- Test (one file) is unavailable and the Scoped gate would fall back.
- A failed between-session suite, an unusable result, and a fix-round retry take their intended fallback paths.

Do not change anything the validation did not flag.
```