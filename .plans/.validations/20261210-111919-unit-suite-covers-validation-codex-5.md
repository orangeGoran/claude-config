## Plan validation (codex): 20261210-111919-unit-suite-covers.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] A matching ignored path can bypass `covers full`. The plan keeps `check full` first and leaves its ignored-path behavior unchanged, but `check full` returns success before the new coverage check runs. After a green mark, a change only to a configured `changelog.d/` or `.plans/` path can therefore reuse the old result even though the suite reads that path — `.plans/20261210-111919-unit-suite-covers.md:40`, `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:219`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:155` — make reuse account for configured ignored paths, and test the complete Final-run decision after such a change.
- [Recovery] The plan permits a crash after a failed full run but before the failure Timeline line is written. On resume, `covers full` can then skip the suite if a fix removed the last covered change, leaving a failure without a subsequent green run — `.plans/20261210-111919-unit-suite-covers.md:37`, `.plans/20261210-111919-unit-suite-covers.md:174` — persist or infer the failure state before a skip is possible, including the between-sessions result path, and test that recovery.

### Non-blocking concerns

- [Consistency] The stated rule says every later Final run runs the suite after a failure, but the proposed guard disables only **Covers**; after a later green run records a mark, `check full` can still reuse it — `.plans/20261210-111919-unit-suite-covers.md:12`, `.plans/20261210-111919-unit-suite-covers.md:121` — clarify whether reuse after a subsequent green run is intended and align the rule and tests.

### Edge cases the plan should address

- A configured ignored path changes after a green mark, with no other changed files — the Final run must not reuse evidence for a different suite input.
- A process stops after a failed full suite and before the failure is recorded in the Timeline — resume must require green evidence.
- A full suite fails, is fixed and passes, and a later Final run finds the tree unchanged — define whether reuse is allowed.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261210-111919-unit-suite-covers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the Final run's green-mark reuse account for configured ignored paths before it can skip the suite. Add a test of the complete Final-run decision when only a matching .plans/ or changelog.d/ path changes after a green mark. The current check returns before covers runs and ignores those paths. (evidence: .plans/20261210-111919-unit-suite-covers.md:40; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:219; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:155)
2. Make failure recovery safe when the process stops after a failed full suite and before the Timeline failure line is written. Persist or infer the failure before any coverage skip is possible, including for a suite result between sessions, and add recovery tests. (evidence: .plans/20261210-111919-unit-suite-covers.md:37; .plans/20261210-111919-unit-suite-covers.md:174)

SHOULD FIX:
1. Clarify whether a later Final run may reuse a green mark after a failed suite has subsequently passed, and align the rule and tests. The stated no-skip rule is broader than the Covers-only guard. (evidence: .plans/20261210-111919-unit-suite-covers.md:12; .plans/20261210-111919-unit-suite-covers.md:121)

ADD THESE EDGE CASES:
- A configured ignored path changes after a green mark, with no other changed files.
- A process stops after a failed full suite and before the failure Timeline line is written.
- A full suite fails, is fixed and passes, and a later Final run finds the tree unchanged.

Do not change anything the validation did not flag.
```