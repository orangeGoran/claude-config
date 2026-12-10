## Plan validation (codex): 20261210-111919-unit-suite-covers.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Coverage] `covers full` uses `changeOf()` and `changedEntries()`, which discard `.plans/` and `changelog.d/` before matching `pipeline.unitPaths`. A project can list either path because its test command reads it, yet a change there can still produce exit 0 and skip the suite. This conflicts with the instruction to list every path the runner reads. Evidence: [suite-mark.mjs:94](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:94), [suite-mark.mjs:220](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:220), [plan:107](/Users/gorantubic/Workspace/claude-config/.plans/20261210-111919-unit-suite-covers.md:107). Make the coverage comparison include these paths, or explicitly prevent skipping when the configured suite can read them; add tests for both mark and no-mark cases.

### Non-blocking concerns

- [Contract] The contract says a bad base exits 2, but the valid-mark path does not use or validate `--base`. Clarify that a bad base is detected only when there is no mark, or validate it in both paths. Evidence: [plan:50](/Users/gorantubic/Workspace/claude-config/.plans/20261210-111919-unit-suite-covers.md:50), [plan:107](/Users/gorantubic/Workspace/claude-config/.plans/20261210-111919-unit-suite-covers.md:107).

### Edge cases the plan should address

- A configured unit path under `.plans/` or `changelog.d/` changes, both with and without a green mark — the suite must not be skipped solely because the existing mark comparison ignores that path.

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
1. Make covers full account safely for configured unit paths under .plans/ and changelog.d/: include them in its coverage comparison or prevent skipping when the suite can read them. Add tests with and without a full mark. The existing ignored() filter removes these paths before changedEntries() compares them, so a matching unitPaths expression cannot prevent a skip (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:94, skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:220, .plans/20261210-111919-unit-suite-covers.md:107).

SHOULD FIX:
1. Clarify that a bad --base is detected only when no mark exists, or require validation of the base even when a valid mark exists (evidence: .plans/20261210-111919-unit-suite-covers.md:50, .plans/20261210-111919-unit-suite-covers.md:107).

ADD THESE EDGE CASES:
- A configured unit path under .plans/ or changelog.d/ changes, with a green full mark and without one.

Do not change anything the validation did not flag.
```