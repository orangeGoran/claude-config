## Plan validation (codex): 20261215-161225-branch-suite-spill-slot.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Queue ordering] Step 7 checks `canStart()` before checking whether a different request for the same project is waiting. If capacity becomes available before `startWaiting()` runs, a new ▶ Run now request can start ahead of the older request. The older request remains queued and may run later against a newer tip. The existing implementation checks the waiting request before accepting another one — [.plans/20261215-161225-branch-suite-spill-slot.md:107](/Users/gorantubic/Workspace/claude-config/.plans/20261215-161225-branch-suite-spill-slot.md:107), [branch-suite.mjs:549](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-line/branch-suite.mjs:549). Check for a different waiting request before starting a new one, and apply the same ordering to `mergeBackRun()`.
- [Dependency integration] The plan assumes the merged forms of #275 and #276, including `mergeBackRun()`, `catchUp()`, the report job and three test/helper files. They are not present in the current checkout, so their signatures and control flow cannot be verified against the plan. Step 8 defers reading them until implementation, but their final shape may invalidate the prescribed changes — [.plans/20261215-161225-branch-suite-spill-slot.md:35](/Users/gorantubic/Workspace/claude-config/.plans/20261215-161225-branch-suite-spill-slot.md:35), [.plans/20261215-161225-branch-suite-spill-slot.md:108](/Users/gorantubic/Workspace/claude-config/.plans/20261215-161225-branch-suite-spill-slot.md:108). Revalidate and update the integration steps after both dependencies merge and before this plan runs.

### Non-blocking concerns

- [Verification] The `grep` command succeeds if `workersNow` appears in either listed file; it does not prove both wiring points exist — [.plans/20261215-161225-branch-suite-spill-slot.md:169](/Users/gorantubic/Workspace/claude-config/.plans/20261215-161225-branch-suite-spill-slot.md:169). Check each file separately or rely on a test that verifies both.

### Edge cases the plan should address

- A different branch is already queued for a project when capacity becomes free and a new Run now or merge-back request arrives. The earlier request must retain its place.
- A worker counted as recently seen disconnects before the suite offers its work. The plan accepts local-line fallback; test that the queued suite continues and completes under that fallback.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261215-161225-branch-suite-spill-slot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Check for an existing waiting request for a different branch before starting a new Run now request, and preserve the same ordering in mergeBackRun(). Add tests for both paths when capacity has become free. The current prescribed order can start the newer request ahead of the queued request. (evidence: .plans/20261215-161225-branch-suite-spill-slot.md:107; apps/dashboard/features/test-line/branch-suite.mjs:549)
2. After #275 and #276 merge, revalidate the plan against their actual mergeBackRun(), catchUp(), report job and test helpers, and update the integration steps and tests before this plan runs. These dependency implementations are not present in the current checkout, so their signatures and control flow cannot yet be verified. (evidence: .plans/20261215-161225-branch-suite-spill-slot.md:35; .plans/20261215-161225-branch-suite-spill-slot.md:108)

SHOULD FIX:
1. Check workersNow in each wiring file separately, or use a test that proves both wiring points; the current grep succeeds when only one file matches. (evidence: .plans/20261215-161225-branch-suite-spill-slot.md:169)

ADD THESE EDGE CASES:
- A different branch is already queued when capacity becomes free and a new Run now or merge-back request arrives; retain the earlier request's place.
- A recently seen worker disconnects before the offer; verify that the suite falls back to the local line and completes.

Do not change anything the validation did not flag.
```