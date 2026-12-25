**Validation round:** 3

## Plan validation: 20261225-203043-page-gets-last-state.md

**Verdict:** APPROVE

### Blocking issues
- None.

### Non-blocking concerns
- [Tests] The two existing tests that guard what step 13 changes are not in "How to verify". `apps/dashboard/features/checklist/dashboard-ledger.test.mjs:73-75` proves on a real server that a group's active plans share one `ps` read, and that a plan path that exists but cannot be read (a folder `broken.md`) still gives 500. `apps/dashboard/features/launch/gate-live.test.mjs:58` proves that the archived live checks of the gate, through the real `pipelineLive()`, share one `ps` read. Both should stay green with step 13 as written. — Add both files to the command list, so a wrong "gone or unreadable" check or a wrong `pipelineLive()` split fails in the scoped run and not only in the full suite.
- [Tests] The 50 ms timer of step 6 is `unref()`. A unit test of `routes-project-state.test.mjs` that waits only for that timer (with a build held by a plain promise) has nothing that keeps the event loop alive, so `node --test` can end it with "Promise resolution is still pending but the event loop has already resolved". — Say in Harness constraints that these cases wait with a normal (ref'd) `setTimeout` or poll, or use mock timers.

### Edge cases the plan should address
- None new. Checked and covered: overlapping builds (`n` and `gen` only go up, so an older build never replaces a newer one); a build that starts before a click and ends after it; a plan that moves to `done/` during the loop (`doneFiles()` is read after the active rows); a run that ends between the two loops (`reportAt` is read in the second loop, so the grace time of `markBlocked()` applies); generic projects (`launchGeneric()` does not use `launches`); the limiter and the single `setImmediate` wait in `routes-worktrees.test.mjs:26` and `:34` (only microtasks are added).

### Not verified
- The statement about the open `from-pipeline` tickets (Context). The `gh issue list` command that the plan names would prove it.
- The timing claims (parent plan "Measured", the 300 ms median). Only the owner's run of `state-load.mjs` after the merge proves them.
- No test was run, as asked.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the 403 case is there, and a bad group keeps its existing 400 test)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`; the test dashboard start matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`; no deny rule matches)
- [x] Release note step present

```
Update the plan at .plans/20261225-203043-page-gets-last-state.md. A validation found no blocking issue. The items below are optional; keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Add `node .claude/scripts/check-slot.mjs one apps/dashboard/features/checklist/dashboard-ledger.test.mjs` and `node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/gate-live.test.mjs` to "How to verify": they guard the shared ps read and the unreadable plan file that step 13 touches (evidence: apps/dashboard/features/checklist/dashboard-ledger.test.mjs:73, apps/dashboard/features/launch/gate-live.test.mjs:58)
2. Say in Harness constraints that the unit tests of the 50 ms timer wait with a ref'd timer or mock timers, because the timer of step 6 is unref() (evidence: plan step 6)

ADD THESE EDGE CASES:
- None.

Do not change anything the validation did not flag.
```
