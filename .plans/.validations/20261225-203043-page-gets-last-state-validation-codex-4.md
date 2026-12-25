## Plan validation (codex): 20261225-203043-page-gets-last-state.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The plan saves a per-call `indexPass` for the branch map but leaves validation-index caching tied to the mutable global pass. An older `listPlans()` call can resume after a newer call starts and populate an unsettled validation index under the newer pass. On a filesystem with coarse timestamps, the newer call can then reuse that index after the directory changes and report an outdated validation count. — [project-plans.mjs:70](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/plans/project-plans.mjs:70), [project-plans.mjs:103](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/plans/project-plans.mjs:103), [plan:128](/Users/gorantubic/Workspace/claude-config/.plans/20261225-203043-page-gets-last-state.md:128) — Pass each call’s identity through the validation-index lookup and add an overlapping-call test with an unsettled directory and unchanged mtime.
- [First load] The plan promises a fresh build for the first Groups page request after restart, but its proposed `freshLists()` change forces one only when a first PR list has an `at` value. If there are no GitHub-backed projects, or no first list has loaded, an existing stale state remains usable. — [plan:27](/Users/gorantubic/Workspace/claude-config/.plans/20261225-203043-page-gets-last-state.md:27), [plan:121](/Users/gorantubic/Workspace/claude-config/.plans/20261225-203043-page-gets-last-state.md:121), [routes.mjs:40](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/epics/routes.mjs:40), [routes.mjs:101](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/epics/routes.mjs:101) — Explicitly force the first Groups request to use a build started after its initialization, including when no PR list is available, and test those cases.

### Non-blocking concerns

- [Verification] The latency target and the claim that the page normally receives a build about one tick old cannot be verified by reading. The planned post-merge load measurement and browser test are needed to prove them. — [plan:22](/Users/gorantubic/Workspace/claude-config/.plans/20261225-203043-page-gets-last-state.md:22), [plan:206](/Users/gorantubic/Workspace/claude-config/.plans/20261225-203043-page-gets-last-state.md:206)

### Edge cases the plan should address

- Two overlapping `listPlans()` calls share an unsettled validation directory whose contents change without a distinct mtime — the newer call must not reuse the older call’s index.
- The first Groups request has no GitHub-backed project, or its first PR-list read fails — it must still meet the stated first-load guarantee.
- `DASH_STATE_STALE_MS=0` — explicitly test that it disables stale answers.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
Update the plan at .plans/20261225-203043-page-gets-last-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Give each listPlans() call its own identity through the validation-index lookup. Prevent an older overlapping call from populating an unsettled index under the newer call’s pass, and add an overlapping-call test where directory contents change without a distinct mtime. Update the affected files, wiring and consumers accordingly. (evidence: apps/dashboard/features/plans/project-plans.mjs:70, apps/dashboard/features/plans/project-plans.mjs:103, .plans/20261225-203043-page-gets-last-state.md:128)
2. Force the first Groups page request after restart to use a build started after its initialization, including when there are no GitHub-backed projects or no first PR list is available. Add tests for both cases. (evidence: .plans/20261225-203043-page-gets-last-state.md:27, .plans/20261225-203043-page-gets-last-state.md:121, apps/dashboard/features/epics/routes.mjs:40, apps/dashboard/features/epics/routes.mjs:101)

SHOULD FIX:
1. Keep the post-merge latency measurement and browser test as the evidence for the latency and freshness claims; those claims cannot be proved by reading. (evidence: .plans/20261225-203043-page-gets-last-state.md:22, .plans/20261225-203043-page-gets-last-state.md:206)

ADD THESE EDGE CASES:
- Two overlapping listPlans() calls share an unsettled validation directory whose contents change without a distinct mtime.
- The first Groups request has no GitHub-backed project, or its first PR-list read fails.
- DASH_STATE_STALE_MS=0 disables stale answers.

Do not change anything the validation did not flag.
```