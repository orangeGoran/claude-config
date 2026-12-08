## Plan validation (codex): 20261208-162824-fresh-session-every-step.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data integrity] A failed suite result is accepted when `HEAD` matches, even if counted uncommitted files changed during or after the suite. This can occur in verify and commit modes, where the plan permits a dirty tree. The plan relies on a later `suite-mark record` to detect the change, but the existing Flaky rule treats a passing retry as green before recording and does not make a failed record invalidate that result. The run can therefore proceed without a green suite for its current tree. — `.plans/20261208-162824-fresh-session-every-step.md:46`, `.plans/20261208-162824-fresh-session-every-step.md:138`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:144` — Require the failed result to match the suite’s counted tree before using it, and treat a failed record after a flaky retry as requiring a new full run. Add coverage for a counted uncommitted file changing during the suite.

### Non-blocking concerns

- [Verification] The planned tests use a fake Claude process and check rendered instructions, so they cannot prove that a real session follows the new cut and re-entry instructions. The plan identifies a first upgraded run as the practical check. — `.plans/20261208-162824-fresh-session-every-step.md:207` — Keep that check open until it has been observed.

### Edge cases the plan should address

- A counted uncommitted file changes while a failed suite runs, or before its result is consumed — matching `HEAD` alone does not establish that the failure belongs to the current tree.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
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
1. Require a failed between-session suite result to match the current counted tree, including uncommitted files, before the session uses it. Make a failed suite-mark record after a flaky retry require a new full run instead of accepting the retry as green. Add coverage for a counted uncommitted file changing during or after the suite. Matching HEAD alone does not detect that change. (evidence: .plans/20261208-162824-fresh-session-every-step.md:46, .plans/20261208-162824-fresh-session-every-step.md:138, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:144)

SHOULD FIX:
1. Keep the first upgraded pipeline run as an open verification item until a real session has demonstrated the cut and re-entry behavior; the fake-Claude tests cannot prove model compliance. (evidence: .plans/20261208-162824-fresh-session-every-step.md:207)

ADD THESE EDGE CASES:
- A counted uncommitted file changes during a failed suite or before its result is consumed.

Do not change anything the validation did not flag.
```