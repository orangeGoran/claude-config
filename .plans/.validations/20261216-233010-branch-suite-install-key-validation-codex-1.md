## Plan validation (codex): 20261216-233010-branch-suite-install-key.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Failure handling] A failed submodule-status read uses the constant `none:submodules`, but a successful install saves its key. A second failed read with unchanged command and blobs then matches that saved key and skips installation, even if a submodule changed between runs. This contradicts D4’s safe-side behavior. The existing suite skips when the calculated key matches the saved key and persists the returned key after the run. — `.plans/20261216-233010-branch-suite-install-key.md:29`, `apps/dashboard/features/test-line/branch-suite.mjs:343`, `apps/dashboard/features/test-line/branch-suite.mjs:471` — Stop the run on a failed status read, or ensure a failed read cannot produce a reusable saved key. Add a test with consecutive failures and a changed submodule state.

- [Reference implementation] The specified `subLines()` test removes the leading space from an unchanged submodule line, while the worker currently preserves it with `trimEnd()`. Implementing the expected test result changes worker keys for normal submodule output and violates D2. — `.plans/20261216-233010-branch-suite-install-key.md:98`, `apps/test-worker/worker.mjs:583` — Preserve the leading status character, correct the expected value, and pin compatibility with the existing worker calculation.

### Non-blocking concerns

- [Documentation] The proposed description says the suite uses “the same key rule as the test workers,” although the suite uses Git blob IDs and workers hash file bytes. Describe the shared inputs and submodule normalization without implying identical keys. — `.plans/20261216-233010-branch-suite-install-key.md:28`, `apps/test-worker/worker.mjs:578`

### Edge cases the plan should address

- Consecutive failed submodule-status reads, with a submodule commit change between runs — a reusable failure key can suppress a needed install.
- An unchanged submodule’s leading-space status marker — preserving it is necessary to keep existing worker keys stable.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261216-233010-branch-suite-install-key.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change failed submodule-status handling so a failure cannot produce a reusable saved key that skips a later install. Stop the run on failure, or ensure the failure key is not saved or reused. Add a test with consecutive failed reads and a submodule change between runs. (evidence: .plans/20261216-233010-branch-suite-install-key.md:29, apps/dashboard/features/test-line/branch-suite.mjs:343, apps/dashboard/features/test-line/branch-suite.mjs:471)
2. Preserve the leading status character in subLines(), correct the expected output for an unchanged submodule, and pin compatibility with the worker's existing key calculation. (evidence: .plans/20261216-233010-branch-suite-install-key.md:98, apps/test-worker/worker.mjs:583)

SHOULD FIX:
1. Describe the shared inputs and submodule normalization in the documentation without implying that the suite and worker calculate identical keys: the suite uses Git blob IDs and the worker hashes file bytes. (evidence: .plans/20261216-233010-branch-suite-install-key.md:28, apps/test-worker/worker.mjs:578)

ADD THESE EDGE CASES:
- Consecutive failed submodule-status reads with a submodule commit change between runs.
- The leading-space status marker of an unchanged submodule, including worker-key compatibility.

Do not change anything the validation did not flag.
```