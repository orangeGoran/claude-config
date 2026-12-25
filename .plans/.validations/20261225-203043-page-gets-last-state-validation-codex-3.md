## Plan validation (codex): 20261225-203043-page-gets-last-state.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] Preventing an older `listPlans()` call from publishing its branch map can make its returned state inconsistent. `fullState()` filters worktrees using the shared map immediately after awaiting that call, so an older build can return a plan from its own snapshot but filter worktrees with a newer build’s map. A worktree can then appear both as a plan and as a separate worktree. — `apps/dashboard/routes/project-runs.mjs:411`, `apps/dashboard/routes/project-state.mjs:61`, `.plans/20261225-203043-page-gets-last-state.md:128` — Give each state build the branch map associated with its own rows while separately protecting the shared map from older writes; test overlapping calls whose branch maps differ.
- [Concurrency] The proposed launch snapshot is taken only after the process read, but run reports are read before that await. A launcher can exit during the process read after the report was read; the process snapshot can also predate the new run. The later launch snapshot then contains no entry, leaving the row with neither a live run nor a starting launch. The launch gate counts those fields when it allocates slots. — `.plans/20261225-203043-page-gets-last-state.md:125`, `apps/dashboard/features/launch/routes.mjs:81`, `apps/dashboard/features/launch/routes.mjs:98`, `apps/dashboard/features/launch/gate.mjs:77`, `apps/dashboard/core/watch.mjs:299` — Specify a consistent way to cover launches across the report and process reads, and test a launcher that exits during the process read.

### Non-blocking concerns

- [Not verified] The claim that no open `from-pipeline` ticket has this cause depends on a GitHub issue listing. The review’s read-only limits do not permit verifying that external state. — `.plans/20261225-203043-page-gets-last-state.md:29` — Recheck the issue list during planning if that claim affects scope.

### Edge cases the plan should address

- Two overlapping builds observe different plan branch maps and finish in reverse order — each response must filter worktrees against its own plan rows.
- A launcher starts and exits while the shared process read is pending — the row and launch gate must not lose the start.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261225-203043-page-gets-last-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep each state build’s worktree filtering consistent with the branch map of its own plan rows, while still preventing an older call from replacing the newer shared map. Add a test with overlapping calls that see different maps and finish in reverse order. (evidence: apps/dashboard/routes/project-runs.mjs:411, apps/dashboard/routes/project-state.mjs:61, .plans/20261225-203043-page-gets-last-state.md:128)
2. Cover launch state across both the report reads and the shared process read, including a launcher that exits while that read is pending. Ensure the row and launch gate do not lose the start, and add a regression test. (evidence: .plans/20261225-203043-page-gets-last-state.md:125, apps/dashboard/features/launch/routes.mjs:81, apps/dashboard/features/launch/routes.mjs:98, apps/dashboard/features/launch/gate.mjs:77, apps/dashboard/core/watch.mjs:299)

SHOULD FIX:
1. Recheck the open from-pipeline issue list if the claim that none has this cause affects the plan’s scope; it could not be verified within the review’s read-only limits. (evidence: .plans/20261225-203043-page-gets-last-state.md:29)

ADD THESE EDGE CASES:
- Overlapping state builds see different plan branch maps and finish in reverse order.
- A launcher starts and exits while the shared process read is pending.

Do not change anything the validation did not flag.
```