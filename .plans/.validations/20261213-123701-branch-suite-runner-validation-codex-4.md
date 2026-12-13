## Plan validation (codex): 20261213-123701-branch-suite-runner.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Flaky check] The plan runs all failed files together in one `check-slot.mjs one <files>` invocation, but the parent decision requires each failed file to run alone. Tests that interact can therefore be classified as persistent failures even when each passes alone, and a partial output can misclassify files as flaky. — `.plans/20261213-123701-branch-suite-runner.md:156`; `.plans/20261213-123700-batched-full-suite-parent.md:13` — Run each failed file separately and classify it from its own exit code; test interacting files and missing failure markers.
- [Output ownership] `suiteRunner` appends output, while each branch uses the same named output and flaky-output paths. Calling these a “new file per run” does not specify how old content is removed or isolated. Earlier failures and counts can then contaminate later results. — `.plans/20261213-123701-branch-suite-runner.md:152`; `.plans/20261213-123701-branch-suite-runner.md:156` — Give each run and each flaky check a unique output file, or explicitly truncate its files once before the first child writes; test consecutive runs with different results.
- [Restart recovery] Setup invokes `gitIn` for fetch and worktree operations without recording those child PIDs, although recovery treats a null or dead recorded PID as proof that no child remains. A dashboard restart during one of those operations can start another job while the earlier Git process still changes the repository. — `.plans/20261213-123701-branch-suite-runner.md:154`; `.plans/20261213-123701-branch-suite-runner.md:157` — Track and recover every mutating setup child, including Git operations, or use another durable ownership mechanism; test restart during fetch and worktree creation.

### Non-blocking concerns

- [Verification] The browser-test command uses a fixed port in its example. The dashboard rules require a free port and ownership check before a test script posts or clicks. The plan mentions a free port only if 4911 is taken; make the ownership check explicit. — `.plans/20261213-123701-branch-suite-runner.md:241`; `apps/dashboard/AGENTS.md:31`.
- [Validation limit] The review was read-only. Behavior under launchd, real package installs, and a real remote was not verified; the plan’s stated harness constraints also exclude those cases.

### Edge cases the plan should address

- A full run fails two files whose results change when they run together — each must receive an independent flaky check.
- A green run follows a red run for the same branch — prior output must not affect its counts or result.
- The dashboard restarts while a setup Git child is still alive — recovery must prevent a second job from modifying the same repository.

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
Update the plan at .plans/20261213-123701-branch-suite-runner.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Run each failed test file alone for its flaky check, and classify each file from its own exit code. Add tests for files that interact and for missing failure markers. (Evidence: .plans/20261213-123701-branch-suite-runner.md:156; .plans/20261213-123700-batched-full-suite-parent.md:13)
2. Isolate output for each run and flaky check, either with unique paths or by explicitly truncating each file once before its first child writes. Test consecutive runs with different results. (Evidence: .plans/20261213-123701-branch-suite-runner.md:152; .plans/20261213-123701-branch-suite-runner.md:156)
3. Track and recover every mutating setup child, including Git fetch and worktree operations, or define another durable ownership mechanism. Test dashboard restart while fetch and worktree creation are in progress. (Evidence: .plans/20261213-123701-branch-suite-runner.md:154; .plans/20261213-123701-branch-suite-runner.md:157)

SHOULD FIX:
1. Make the browser test choose a free port and verify that the dashboard owns only the test's project roots before posting or clicking. (Evidence: .plans/20261213-123701-branch-suite-runner.md:241; apps/dashboard/AGENTS.md:31)

ADD THESE EDGE CASES:
- Two failed files whose results change when they run together.
- A green run after a red run on the same branch, with no stale output in the result.
- A dashboard restart while a setup Git child is still alive.

Do not change anything the validation did not flag.
```