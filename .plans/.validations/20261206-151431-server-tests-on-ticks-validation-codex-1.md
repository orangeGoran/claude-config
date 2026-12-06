## Plan validation (codex): 20261206-151431-server-tests-on-ticks.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Test behavior] The retry test uses `settle()` to wait for the failed batch to return to the queue, but `settle()` requests a tick before every check. A tick can resend the batch before the test observes the queued state, invalidating the subsequent “no tick asked” check. The same issue applies to repeated ticks inside `w.merge()` — `.plans/20261206-151431-server-tests-on-ticks.md:85`, `.plans/20261206-151431-server-tests-on-ticks.md:87`, `apps/dashboard/test/conductor.test.mjs:1322` — explicitly control the tick that sends the first batch, then use a non-ticking wait for the failed result before measuring the no-retry interval.
- [Test coverage] The “next watcher tick” assertion uses `settle()`, which can request multiple ticks before the second copy appears. It therefore does not prove the planned one-tick behavior — `.plans/20261206-151431-server-tests-on-ticks.md:99` — request exactly one tick, then poll the child-process log without requesting further ticks.

### Non-blocking concerns

- [Reference implementation] Plan 1 has not yet supplied the tick route, helpers, or cost script in this checkout, so their final implementation and the cost commands cannot be verified against code. The prerequisite guard is appropriate; recheck the merged implementation before executing this plan — `.plans/20261206-151431-server-tests-on-ticks.md:80`.
- [Timing] A fixed `quiet()` delay does not prove a child process has finished writing under load — `.plans/20261206-151431-server-tests-on-ticks.md:126` — use an observable completion condition where one exists, particularly for negative assertions.

### Edge cases the plan should address

- A failed delivery completes between two `settle()` iterations: the next tick must not resend it before the no-retry observation begins.
- The second copy appears after the requested tick’s response because the fake child process writes asynchronously: the test must wait for that log without issuing another tick.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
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
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-151431-server-tests-on-ticks.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite the failed-delivery retry test so it explicitly controls the tick that sends the first batch, then waits for the failed result and queued state without requesting another tick. Account for ticks that w.merge() may request before the test reaches that wait. (evidence: .plans/20261206-151431-server-tests-on-ticks.md:85, .plans/20261206-151431-server-tests-on-ticks.md:87, apps/dashboard/test/conductor.test.mjs:1322)
2. Request exactly one tick for the retry, then poll for the second child-process log entry without requesting more ticks. Assert that the retry occurred after that single tick. (evidence: .plans/20261206-151431-server-tests-on-ticks.md:99)

SHOULD FIX:
1. Recheck the tick helpers, route and test-cost commands against plan 1's actual merged implementation before execution; they are not yet available in this checkout. (evidence: .plans/20261206-151431-server-tests-on-ticks.md:80)
2. Use an observable child-process completion condition where available, especially before negative assertions, rather than relying solely on the fixed quiet delay. (evidence: .plans/20261206-151431-server-tests-on-ticks.md:126)

ADD THESE EDGE CASES:
- A failed delivery completes between settle iterations, before another tick can resend it.
- The retry's child-process log appears after the tick response, without requiring another tick.

Do not change anything the validation did not flag.
```