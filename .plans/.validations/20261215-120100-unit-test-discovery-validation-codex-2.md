## Plan validation (codex): 20261215-120100-unit-test-discovery.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- None.

### Non-blocking concerns

- [Example] The proposed example pattern describes Jest-style `.spec.ts` files, while the existing example’s “Test (one file)” command uses Vitest. The example does not establish that Vitest discovers only those files. A reader who copies it could exclude runnable tests from scoped runs. Use an example consistent with the example runner and its discovery configuration, or use an empty list. — [.plans/20261215-120100-unit-test-discovery.md:98](/Users/gorantubic/Workspace/claude-config/.plans/20261215-120100-unit-test-discovery.md:98), [bootstrap.example.json:22](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/references/bootstrap.example.json:22)

### Edge cases the plan should address

- An empty `unitTestFiles` list — the implementation treats it like a missing list; add a scope test that proves this default explicitly.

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
Update the plan at .plans/20261215-120100-unit-test-discovery.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Make the bootstrap.example.json unitTestFiles example consistent with its Vitest “Test (one file)” command and an established discovery configuration, or use an empty list. (evidence: .plans/20261215-120100-unit-test-discovery.md:98; skills/bootstrap-project/references/bootstrap.example.json:22)

ADD THESE EDGE CASES:
- An empty unitTestFiles list preserves the same scope as a missing list. (evidence: .plans/20261215-120100-unit-test-discovery.md:90)

Do not change anything the validation did not flag.
```