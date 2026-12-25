## Plan validation (codex): 20261225-203043-page-gets-last-state.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] A page request can select an old state before a mutation and finish painting after it. The proposed server-side generation barrier does not revoke that response; the page also drops a requested refresh while another refresh is in flight — `apps/dashboard/page/js/shell/state-poll.js:11`, `apps/dashboard/page/js/main.js:303`, `.plans/20261225-203043-page-gets-last-state.md:115` — a hold can disappear or remain absent after the click — add a client-side ordering or invalidation mechanism and test a delayed response across a successful mutation.
- [Concurrency] The delayed refresh checks whether a build runs only when it schedules the timer. A fresh request can start a build before the timer fires; if that build is already older than `STATE_CACHE_MS` when the callback runs, `buildStateBody()` starts another one — `.plans/20261225-203043-page-gets-last-state.md:112`, `apps/dashboard/routes/project-state.mjs:95` — this breaks the one-background-build goal under load — recheck at timer execution and specify how the refresh coordinates with an in-flight build, including builds older than the cache window.
- [Integration shape] The proposed worktree limiter does not cover `git worktree list`, which runs before the limited per-worktree work — `apps/dashboard/routes/worktrees.mjs:76`, `.plans/20261225-203043-page-gets-last-state.md:120` — concurrent project refreshes can exceed the promised four Git processes — include every Git call made by the worktree list in the shared limit and test overlapping refreshes of multiple projects.
- [Performance] The active-row yield comes after synchronous work that `Promise.all(...map(...))` performs for every row, including `planFacts()` and, for pipeline projects, `pipelineRunInfo()` — `apps/dashboard/routes/project-runs.mjs:293`, `.plans/20261225-203043-page-gets-last-state.md:119` — a large active list can still block the event loop before the first planned turn; the proposed test measures work after that point — add a turn before the per-row synchronous work as well as after the live check, and test that prefix for both project kinds.
- [Shared state] Overlapping `listPlans()` calls each publish their branch map when they finish, regardless of which started later — `apps/dashboard/routes/project-runs.mjs:412`, `apps/dashboard/features/plans/project-plans.mjs:51` — the longer interleaving introduced by the plan can let an older build overwrite the newer branch mapping used to find a plan’s worktree, despite the proposed ordering of `lastState` — specify ownership or ordering for publishing that map and test an older call finishing last.

### Non-blocking concerns

- [Verification] The post-merge load command prints the state median but exits according to the **maximum** state and usage times, with defaults of 1,000 ms and 100 ms respectively — `apps/dashboard/bin/state-load.mjs:65`, `apps/dashboard/bin/state-load.mjs:99`, `.plans/20261225-203043-page-gets-last-state.md:190` — explain how to assess the 300 ms median separately from those failure limits, or adjust the measurement so its exit status matches the stated acceptance criterion.
- [Not verified] The plan’s claim about the open pipeline tickets was not verified through repository reading. An authorized read of the current issue list would establish it.

### Edge cases the plan should address

- A timer becomes due while a fresh build is still running past the cache window.
- A state or ledger response begun before a page mutation arrives after the mutation and after a newer response.
- Several projects start worktree refreshes at the same time.
- Two state builds for the same project finish out of order after its branch mapping changes.
- An active plan’s synchronous work before the live check is slow for both pipeline and generic projects.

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
1. Add client-side ordering or invalidation so a state or ledger response begun before a successful page mutation cannot paint afterward, and ensure a refresh requested during an in-flight refresh is not lost. Add a delayed-response test. (evidence: apps/dashboard/page/js/shell/state-poll.js:11, apps/dashboard/page/js/main.js:303, .plans/20261225-203043-page-gets-last-state.md:115)
2. Recheck the in-flight build when the background timer fires and specify how to coordinate with a build that has passed STATE_CACHE_MS. Add a test for a fresh request starting between scheduling and firing. (evidence: .plans/20261225-203043-page-gets-last-state.md:112, apps/dashboard/routes/project-state.mjs:95)
3. Put git worktree list as well as per-worktree Git calls under the shared four-process limit, and test concurrent refreshes of multiple projects. (evidence: apps/dashboard/routes/worktrees.mjs:76, .plans/20261225-203043-page-gets-last-state.md:120)
4. Yield before active-row synchronous work as well as after the live check, and test slow pre-check work for pipeline and generic projects. (evidence: apps/dashboard/routes/project-runs.mjs:293, .plans/20261225-203043-page-gets-last-state.md:119)
5. Specify ordering or ownership for publishing projectPlans.planBranches so an older overlapping listPlans call cannot replace a newer map, and test out-of-order completion. (evidence: apps/dashboard/routes/project-runs.mjs:412, apps/dashboard/features/plans/project-plans.mjs:51)

SHOULD FIX:
1. Align the post-merge measurement instructions and exit criteria with the stated 300 ms median target; the load tool currently fails on maximum state and usage times. (evidence: apps/dashboard/bin/state-load.mjs:65, apps/dashboard/bin/state-load.mjs:99, .plans/20261225-203043-page-gets-last-state.md:190)
2. Verify or qualify the claim about open pipeline tickets. (evidence: .plans/20261225-203043-page-gets-last-state.md:26)

ADD THESE EDGE CASES:
- A refresh timer fires while a fresh build remains in flight beyond the cache window.
- A state or ledger response begun before a mutation arrives after the mutation and a newer response.
- Several projects refresh worktrees concurrently.
- Two builds for one project finish out of order after a branch mapping changes.
- Active-row work before the live check is slow in pipeline and generic projects.

Do not change anything the validation did not flag.
```