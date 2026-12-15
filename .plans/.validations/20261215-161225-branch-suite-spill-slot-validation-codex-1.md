## Plan validation (codex): 20261215-161225-branch-suite-spill-slot.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Restart recovery] The proposed `runNow()` leftover check runs when the requested project has no job, but it scans saved `running` entries across all projects. An active in-memory job in another project also has such an entry, so it can be mistaken for an earlier dashboard’s leftover and return 409 instead of starting the requested spill job. The current check is safe only because it runs when there is no global job. — [plan:102](/Users/gorantubic/Workspace/claude-config/.plans/20261215-161225-branch-suite-spill-slot.md:102), [branch-suite.mjs:393](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-line/branch-suite.mjs:393), [branch-suite.mjs:536](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-line/branch-suite.mjs:536) — Exclude projects whose saved run is owned by a current in-memory job, while still blocking on a live leftover in any other project. Test both cases.

- [Lock and recovery] `startWaiting()` is called from a job’s `finally`, but its proposed start checks do not include the watcher lock or the global leftover check. A dashboard that loses the lock, or discovers a live leftover while a job is finishing, can therefore start queued work despite the plan’s stated global block. — [plan:100](/Users/gorantubic/Workspace/claude-config/.plans/20261215-161225-branch-suite-spill-slot.md:100), [plan:28](/Users/gorantubic/Workspace/claude-config/.plans/20261215-161225-branch-suite-spill-slot.md:28), [branch-suite.mjs:470](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-line/branch-suite.mjs:470) — Specify a shared, race-safe start guard for queued requests and tests for lock loss and live leftovers.

- [Public repo] The plan itself contains a client project name in its example, despite the rule that public repository files contain no client names. Its hard-rules section says those names stay in the issue, but they are already in the plan. — [plan:15](/Users/gorantubic/Workspace/claude-config/.plans/20261215-161225-branch-suite-spill-slot.md:15), [plan:44](/Users/gorantubic/Workspace/claude-config/.plans/20261215-161225-branch-suite-spill-slot.md:44) — Replace the identifying example in the plan with made-up project and worker names.

### Non-blocking concerns

- [Prerequisites] The proposed `mergeBackRun()`, `catchUp()`, report job and shared test helper depend on the two prerequisite changes and are not all present in the current checkout. Their final signatures and integration cannot yet be verified. — [plan:34](/Users/gorantubic/Workspace/claude-config/.plans/20261215-161225-branch-suite-spill-slot.md:34), [culprit plan:183](/Users/gorantubic/Workspace/claude-config/.plans/20261213-224917-suite-culprit-ticket.md:183) — Recheck these details against both merged prerequisites before implementation.

### Edge cases the plan should address

- A queued request becomes eligible just as the dashboard loses the watcher lock — it must remain queued.
- A current in-memory job and a live leftover from an earlier dashboard exist in different projects — the current job must not be mistaken for the leftover, but the leftover must still block new starts.
- A report job finishes while another project has a live leftover — its completion must not start queued suite work.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261215-161225-branch-suite-spill-slot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the runNow leftover check so it excludes saved runs owned by current in-memory jobs, but still blocks on a live leftover in any other project. Add tests for both conditions. The current global-job check works differently: active jobs write saved running entries. (evidence: .plans/20261215-161225-branch-suite-spill-slot.md:102; apps/dashboard/features/test-line/branch-suite.mjs:393; apps/dashboard/features/test-line/branch-suite.mjs:536)
2. Give startWaiting a shared, race-safe watcher-lock and global-leftover guard before it starts a queued request, including calls from a job's finally. Add tests for lock loss and live leftovers. (evidence: .plans/20261215-161225-branch-suite-spill-slot.md:100; .plans/20261215-161225-branch-suite-spill-slot.md:28; apps/dashboard/features/test-line/branch-suite.mjs:470)
3. Replace the client-identifying example in the plan itself with made-up project and worker names. (evidence: .plans/20261215-161225-branch-suite-spill-slot.md:15; .plans/20261215-161225-branch-suite-spill-slot.md:44)

SHOULD FIX:
1. Require the implementer to recheck the final signatures and integration of mergeBackRun, catchUp, the report job and the shared helper after both prerequisites merge. They cannot all be verified in the current checkout. (evidence: .plans/20261215-161225-branch-suite-spill-slot.md:34; .plans/20261213-224917-suite-culprit-ticket.md:183)

ADD THESE EDGE CASES:
- A queued request becomes eligible as the dashboard loses the watcher lock; it remains queued.
- A current job and a live leftover exist in different projects; only the leftover blocks new starts.
- A report job finishes while another project has a live leftover; queued suite work does not start.

Do not change anything the validation did not flag.
```