## Plan validation (codex): 20261210-111919-unit-suite-covers.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] `check full` can skip the suite before `covers full` checks explicitly named `.plans/` or `changelog.d/` paths. The plan says such paths count when a pattern names them, but preserves `check full` as the first gate and leaves its ignore rule unchanged — [.plans/20261210-111919-unit-suite-covers.md:38](/Users/gorantubic/Workspace/claude-config/.plans/20261210-111919-unit-suite-covers.md:38), [suite-mark.mjs:219](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:219), [skill-auto-pipeline/SKILL.md:154](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:154). After a green mark, a change to a named ignored path can therefore reuse the mark without running a suite that reads that path. Make reuse account for explicitly named ignored paths, and test that case.

### Non-blocking concerns

- None.

### Edge cases the plan should address

- A green full mark followed only by a change to a `.plans/` or `changelog.d/` path matched by `pipeline.unitPaths` — the first gate must not reuse the mark without checking that change.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-111919-unit-suite-covers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make green full-mark reuse account for changes to .plans/ or changelog.d/ paths explicitly matched by pipeline.unitPaths, before check full can skip the suite. Add a test for a green mark followed only by such a change. The planned covers full check currently comes after check full, while changedEntries filters these paths out. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:219; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:154; .plans/20261210-111919-unit-suite-covers.md:38)

SHOULD FIX:
None.

ADD THESE EDGE CASES:
- A green full mark followed only by a change to a .plans/ or changelog.d/ path matched by pipeline.unitPaths must not allow reuse without checking that change.

Do not change anything the validation did not flag.
```