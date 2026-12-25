## Plan validation (codex): 20261225-203043-page-gets-last-state.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Freshness] A GET can start after a page action begins but before that action finishes. The planned pre-route `needFreshState()` permits a build to start while the mutation is still in progress; the post-route call cannot retract an answer already in flight. That answer can therefore omit the action despite the plan’s promise for every request after the click — `.plans/20261225-203043-page-gets-last-state.md:11`, `apps/dashboard/server.mjs:703` — define and implement a guarantee for overlapping actions and reads, and test a GET held across a slow mutation.
- [Event-loop pacing] Step 13 keeps all `pipelineLive()` checks in one `Promise.all`. Each check resumes after the shared `ps` read and synchronously scans process lines and may call `chatActiveIn()`, including synchronous `lsof`; those checks can still run together without an event-loop turn — `apps/dashboard/routes/project-runs.mjs:55`, `apps/dashboard/routes/project-runs.mjs:66` — pace that work too while preserving one shared process read, and test a slow live check rather than only work before and after it.
- [Browser harness] The browser test clicks Hold on a test dashboard but does not require the ownership check before the click — `.plans/20261225-203043-page-gets-last-state.md:176`, `apps/dashboard/AGENTS.md:43` — require the test to check that every project root returned by its dashboard is inside the throwaway test folder before it clicks or posts.

### Non-blocking concerns

- [Verification] The post-merge measurement says to ignore the exit code and accept a median below 300 ms. The load script reports a median of zero for no samples and separately reports request failures, so a failed run could appear to meet the target — `.plans/20261225-203043-page-gets-last-state.md:197`, `apps/dashboard/bin/state-load.mjs:34`, `apps/dashboard/bin/state-load.mjs:114` — require successful samples and no request or response failures while treating the maximum-time threshold separately.

### Edge cases the plan should address

- A page GET overlaps a slow action, including two overlapping actions, and the action finishes while the build is in flight.
- Many active plans resume their live checks after the same `ps` read; other requests must get a turn during those checks.
- A measurement has no successful state samples or has failed requests despite a low printed median.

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
Update the plan at .plans/20261225-203043-page-gets-last-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define and implement the page-action freshness guarantee for a GET that begins while a mutation is still running. Add a test that holds the mutation open and lets a GET overlap it, including the case where the mutation finishes while the build is in flight. The pre-route generation change alone permits a build before the mutation completes. (evidence: .plans/20261225-203043-page-gets-last-state.md:11, apps/dashboard/server.mjs:703)
2. Pace the work inside the active plans’ live checks after the shared ps read, while retaining one shared process read. Add a test that makes this live-check work slow and verifies that the event loop gets a turn. Promise.all currently resumes the synchronous process scans and possible chatActiveIn/lsof work together. (evidence: apps/dashboard/routes/project-runs.mjs:55, apps/dashboard/routes/project-runs.mjs:66)
3. Add a browser-test step that verifies every project root returned by the test dashboard is inside its throwaway test folder before clicking or posting. (evidence: .plans/20261225-203043-page-gets-last-state.md:176, apps/dashboard/AGENTS.md:43)

SHOULD FIX:
1. Require the post-merge measurement to have successful state samples and no request or response failures before accepting its median; handle the maximum-time threshold separately. An empty sample list prints a zero median. (evidence: .plans/20261225-203043-page-gets-last-state.md:197, apps/dashboard/bin/state-load.mjs:34, apps/dashboard/bin/state-load.mjs:114)

ADD THESE EDGE CASES:
- A page GET overlaps a slow action, including two overlapping actions, and the action finishes while the build is in flight.
- Many active plans resume their live checks after the same ps read, while other requests wait for an event-loop turn.
- A measurement has no successful state samples or has failed requests despite a low printed median.

Do not change anything the validation did not flag.
```