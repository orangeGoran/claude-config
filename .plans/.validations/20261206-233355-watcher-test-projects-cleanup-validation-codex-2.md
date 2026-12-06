## Plan validation (codex): 20261206-233355-watcher-test-projects-cleanup.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Verification] Step 4 treats `fail: 0` as success, but `test-cost.mjs` also reports zero failures when TAP counts are missing, and can fail for a spawn error, signal, missing timing output, or nonzero child exit — [scripts/test-cost.mjs:62](/Users/gorantubic/Workspace/claude-config/scripts/test-cost.mjs:62), [scripts/test-cost.mjs:63](/Users/gorantubic/Workspace/claude-config/scripts/test-cost.mjs:63) — The plan can accept an incomplete or failed run as its passing “after” measurement — Require exit status 0 and a row with no `why` value, as well as valid test counts, before proceeding.
- [Failure diagnosis] Step 5 concludes that a test which fails alone was broken by this change, and that one which passes alone and does not name the four projects failed from load — [.plans/20261206-233355-watcher-test-projects-cleanup.md:113](/Users/gorantubic/Workspace/claude-config/.plans/20261206-233355-watcher-test-projects-cleanup.md:113), [apps/dashboard/test/watcher.test.mjs:1099](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/watcher.test.mjs:1099) — Tests can depend on earlier tests’ setup or fail because of another ordering or shared-state regression; an isolated result does not prove either cause. This can misclassify a regression and leave a failing suite open — Compare failures against the unchanged baseline and investigate shared state; require a passing full file before treating the change as verified.

### Non-blocking concerns

- [Review limit] The requested `git ls-files` rules inventory did not return a file list in this sandbox. The root and dashboard rules were read, but the absence of further applicable `AGENTS.md` files is not verified — A successful rules inventory would prove it.
- [Measurement] The historical CPU and fake-`gh` call counts cannot be verified from repository files because the plan says the temporary evidence was deleted — [.plans/20261206-233355-watcher-test-projects-cleanup.md:55](/Users/gorantubic/Workspace/claude-config/.plans/20261206-233355-watcher-test-projects-cleanup.md:55) — Retain the planned before-and-after measurements in the run report.

### Edge cases the plan should address

- A measurement ends without TAP counts or timing output — A zero displayed failure count must not count as a successful test run.
- A test passes alone but fails after earlier tests — Shared state or test order may explain the failure.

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
Update the plan at .plans/20261206-233355-watcher-test-projects-cleanup.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require the test-cost command to exit 0 and its row to have valid test counts and no “why” value before accepting the after measurement. A displayed fail count of 0 alone is insufficient. (evidence: scripts/test-cost.mjs:62, scripts/test-cost.mjs:63, scripts/test-cost.mjs:221)
2. Replace the automatic failure classifications based on running a test alone. Compare failures against the unchanged baseline, investigate ordering and shared-state dependencies, and require a passing full watcher test file before treating the change as verified. (evidence: .plans/20261206-233355-watcher-test-projects-cleanup.md:110, apps/dashboard/test/watcher.test.mjs:1099)

SHOULD FIX:
1. Confirm the full inventory of applicable AGENTS.md files with the plan-validation inventory command; the reviewer’s sandbox did not return a file list.
2. Keep the before-and-after measurement rows in the run report, since the historical temporary call-count evidence is no longer available. (evidence: .plans/20261206-233355-watcher-test-projects-cleanup.md:55)

ADD THESE EDGE CASES:
- A measurement ends without TAP counts or timing output and displays zero failures.
- A test passes alone but fails after earlier tests because of shared state or test order.

Do not change anything the validation did not flag.
```