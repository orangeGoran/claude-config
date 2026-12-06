## Plan validation (codex): 20261206-151431-server-tests-on-ticks.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Test behavior] The conversion rules do not account for retries after a delivery fails before a chat starts. In the `home-nostart` test, the wait for `w.ask().paused` depends on three failed delivery attempts, each initiated by a watcher tick. With the timer disabled, leaving that wait as `until()` cannot produce the remaining attempts. — [conductor.test.mjs:1115](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/conductor.test.mjs:1115), [server.mjs:6765](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:6765), [plan:92](/Users/gorantubic/Workspace/claude-config/.plans/20261206-151431-server-tests-on-ticks.md:92) — Explicitly convert the pause wait to `settle()` on `p`, and audit other waits for failure counts or pause state that require further ticks.

### Non-blocking concerns

- [Reference verification] The route, cost script, watcher helpers and dashboard rule are planned by the prerequisite but are not yet present in this checkout. Their final implementation and the cost commands cannot be verified until plan 1 is merged. — [plan:81](/Users/gorantubic/Workspace/claude-config/.plans/20261206-151431-server-tests-on-ticks.md:81) — Keep the prerequisite check and compare the merged implementation before conversion.
- [Load sensitivity] The fixed 1.5-second `quiet()` bound does not prove that a child process has finished writing under load; a delayed write could make a negative assertion pass too early. — [plan:129](/Users/gorantubic/Workspace/claude-config/.plans/20261206-151431-server-tests-on-ticks.md:129) — Prefer a completion signal or an equivalent server-state assertion where available.

### Edge cases the plan should address

- A delivery fails before a chat starts and must be attempted again on subsequent requested ticks — otherwise the pause test waits indefinitely.
- A child log write is delayed beyond `quiet()` under CPU load — a negative log assertion may run before the side effect appears.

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
1. Explicitly convert the home-nostart wait for w.ask().paused to settle() using the test server’s p, so subsequent requested ticks make the remaining failed delivery attempts. Audit the other waits for failure counts or pause state that also depend on further ticks. (evidence: apps/dashboard/test/conductor.test.mjs:1115, apps/dashboard/server.mjs:6765, .plans/20261206-151431-server-tests-on-ticks.md:92)

SHOULD FIX:
1. Prefer a child-process completion signal or an equivalent server-state assertion for negative checks where available; the fixed quiet() delay can end before a delayed log write under load. (evidence: .plans/20261206-151431-server-tests-on-ticks.md:129)
2. After plan 1 merges, verify the actual route, cost script, helpers and dashboard rule against the plan before conversion; they are not yet available in the reviewed checkout. (evidence: .plans/20261206-151431-server-tests-on-ticks.md:81)

ADD THESE EDGE CASES:
- A delivery fails before a chat starts and needs subsequent requested ticks to reach the pause threshold.
- A child log write is delayed beyond quiet() under CPU load.

Do not change anything the validation did not flag.
```