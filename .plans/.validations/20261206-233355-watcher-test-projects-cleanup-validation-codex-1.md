## Plan validation (codex): 20261206-233355-watcher-test-projects-cleanup.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Verification] The baseline cost command cannot identify a failed test for the comparison required in step 4. `test-cost.mjs` captures TAP output and prints only counts and a reason, not test names — [scripts/test-cost.mjs:149](/Users/gorantubic/Workspace/claude-config/scripts/test-cost.mjs:149), [scripts/test-cost.mjs:168](/Users/gorantubic/Workspace/claude-config/scripts/test-cost.mjs:168), [plan:107](/Users/gorantubic/Workspace/claude-config/.plans/20261206-233355-watcher-test-projects-cleanup.md:107) — a later failure cannot be attributed to the baseline as instructed. Capture a named baseline test result using an allowed command, or stop and report a baseline failure instead of attributing it to load.
- [Test guard] The proposed final assertion uses `registry()`, which returns `[]` when the registry file is missing, unreadable or invalid JSON — [watcher.test.mjs:192](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/watcher.test.mjs:192), [plan:106](/Users/gorantubic/Workspace/claude-config/.plans/20261206-233355-watcher-test-projects-cleanup.md:106) — the guard can pass without verifying an empty registry. Read and parse the file without swallowing errors and assert that `projects` is an empty array.

### Non-blocking concerns

- [Accuracy] The proposed dashboard rule says each project causes two `gh` reads on *each* tick, but the code can reuse an in-flight list refresh — [server.mjs:4543](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4543). Describe the usual cost without making an unconditional count.
- [Measurement] The reported timings and historical call counts cannot be verified by this read-only review; the plan says the temporary call logs are deleted — [plan:128](/Users/gorantubic/Workspace/claude-config/.plans/20261206-233355-watcher-test-projects-cleanup.md:128). The planned before-and-after run can verify the current measurement.
- [Reference] Issue #69 was not verified within the skill’s read-only limits. Reading the issue would verify its stated scope.

### Edge cases the plan should address

- A missing, unreadable, malformed or incorrectly shaped registry must fail the final guard.
- A failing baseline must retain enough detail to compare individual failures, or stop the comparison.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — issue #69 was not verified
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
Update the plan at .plans/20261206-233355-watcher-test-projects-cleanup.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make baseline failure comparison possible by capturing named baseline test results with an allowed command, or stop and report a baseline failure instead of attributing a later failure to load. The cost script prints counts and a reason but not the captured TAP test names (evidence: scripts/test-cost.mjs:149, scripts/test-cost.mjs:168, .plans/20261206-233355-watcher-test-projects-cleanup.md:107).
2. Make the final guard read and parse the registry without swallowing errors, and assert that projects is an empty array. The existing registry() helper returns [] on read or parse errors (evidence: apps/dashboard/test/watcher.test.mjs:192, .plans/20261206-233355-watcher-test-projects-cleanup.md:106).

SHOULD FIX:
1. Describe the watcher’s usual PR-read cost without saying that exactly two gh reads occur for every project on every tick; an in-flight refresh can be reused (evidence: apps/dashboard/server.mjs:4543).
2. Treat the historical timing and call-count measurements as unverified unless their evidence is available; the temporary call logs are deleted (evidence: .plans/20261206-233355-watcher-test-projects-cleanup.md:128).
3. Verify issue #69’s scope from the issue before relying on that reference (evidence: .plans/20261206-114057-parallel-runs-parent.md:26).

ADD THESE EDGE CASES:
- A missing, unreadable, malformed or incorrectly shaped registry must fail the final guard.
- A failing baseline must retain enough detail to compare individual failures, or stop the comparison.

Do not change anything the validation did not flag.
```