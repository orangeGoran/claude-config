## Plan validation (codex): 20261216-233010-branch-suite-install-key.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- None.

### Non-blocking concerns

- [Docs] The proposed guide text says a failed submodule-status read stops the run without stating that the read occurs only when an install step is configured and its manifest exists — [branch-suite.mjs:334](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-line/branch-suite.mjs:334), [plan:88](/Users/gorantubic/Workspace/claude-config/.plans/20261216-233010-branch-suite-install-key.md:88) — qualify the sentence so it describes that condition.

### Edge cases the plan should address

- None beyond those already covered in the plan.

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
Update the plan at .plans/20261216-233010-branch-suite-install-key.md. A validation found the issue below. Keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Qualify the proposed guide sentence about a failed submodule-status read: that read occurs only when an install step is configured and its manifest exists. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:334; .plans/20261216-233010-branch-suite-install-key.md:88)

ADD THESE EDGE CASES:
- None.

Do not change anything the validation did not flag.
```