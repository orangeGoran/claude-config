## Plan validation (codex): 20261206-114058-tick-on-demand.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The conversion rules leave a watcher-triggered wait without a tick. The second half of the dash-push test writes a merged PR and then waits for a Git hook to create `held`; that hook runs only when the watcher processes the merge. The plan says to keep `until()` for a file the test writes or a log caused by the test, but does not identify this watcher-triggered hook as requiring an unawaited tick. With the timer disabled, the test waits indefinitely. — [watcher.test.mjs:5115](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/watcher.test.mjs:5115), [plan:127](/Users/gorantubic/Workspace/claude-config/.plans/20261206-114058-tick-on-demand.md:127) — Add an explicit conversion: start `tick()` without awaiting it after updating the PR, wait for the hook marker, perform the push assertion, release the hook, then await the tick.

- [Concurrency] A single `queueNext` boolean cannot represent multiple scheduled follow-up checks. A launch can start a check while an earlier follow-up callback is pending; if that check schedules another follow-up, the earlier callback clears the shared flag while the later callback still waits. `runTestTick()` can then answer before all scheduled checks finish. — [server.mjs:5111](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:5111), [plan:118](/Users/gorantubic/Workspace/claude-config/.plans/20261206-114058-tick-on-demand.md:118) — Track pending callbacks with a count or an explicitly owned promise, and test overlapping scheduled follow-ups.

- [Process lifecycle] The orphan-load test can race the load child’s startup. `busyCode` captures `process.ppid` inside the child, while the proposed parent exits immediately after spawning it. If the child starts after reparenting, it records the new parent as its baseline and never detects the original parent’s exit, leaving a busy process behind in normal mode. — [plan:111](/Users/gorantubic/Workspace/claude-config/.plans/20261206-114058-tick-on-demand.md:111), [plan:162](/Users/gorantubic/Workspace/claude-config/.plans/20261206-114058-tick-on-demand.md:162) — Pass the expected parent PID to the load child and check it on startup and during its loop; test exit when the original parent has already gone.

### Non-blocking concerns

- [Documentation] The proposed roadmap line says plan 1 “is planned,” although the run adds that line while implementing it. — [plan:145](/Users/gorantubic/Workspace/claude-config/.plans/20261206-114058-tick-on-demand.md:145) — Describe its state at the end of the run so the roadmap remains current.
- [Verification] The reported baseline and timing claims cannot be verified by this read-only review. — [plan:13](/Users/gorantubic/Workspace/claude-config/.plans/20261206-114058-tick-on-demand.md:13) — The planned before-and-after measurements will establish them during the run.

### Edge cases the plan should address

- A follow-up queue callback remains pending while another check schedules a further callback — the tick response must wait for both.
- A load child starts only after its spawning parent exits — it must detect the lost parent immediately.
- A watcher tick blocks in a Git hook until the test releases it — the test must drive the tick concurrently with the assertion and release.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-114058-tick-on-demand.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Explicitly convert the dash-push test’s watcher-triggered Git hook wait: start a tick without awaiting it after the PR update, wait for the hook marker, perform the push assertion, release the hook, and await the tick. (evidence: apps/dashboard/test/watcher.test.mjs:5115; .plans/20261206-114058-tick-on-demand.md:127)
2. Replace the single queueNext boolean with a count or explicitly owned promise that tracks every pending follow-up callback. Add a test with overlapping scheduled follow-ups and prove the tick response waits for all of them. (evidence: apps/dashboard/server.mjs:5111; .plans/20261206-114058-tick-on-demand.md:118)
3. Pass the expected parent PID into each load child and check it at startup and during the loop, so a child started after its parent exits cannot adopt the wrong baseline. Test that startup race. (evidence: .plans/20261206-114058-tick-on-demand.md:111; .plans/20261206-114058-tick-on-demand.md:162)

SHOULD FIX:
1. Make the roadmap line describe plan 1’s state at the end of this run rather than calling it planned. (evidence: .plans/20261206-114058-tick-on-demand.md:145)
2. Retain the before-and-after measurements as the verification of the currently unverified baseline and timing claims. (evidence: .plans/20261206-114058-tick-on-demand.md:13)

ADD THESE EDGE CASES:
- Multiple scheduled queue follow-ups overlap.
- A load child starts after its original parent has exited.
- A watcher tick waits inside a Git hook for a release controlled by the test.

Do not change anything the validation did not flag.
```