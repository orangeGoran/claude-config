## Plan validation (codex): 20261207-212429-quota-guard.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Watcher freshness] The planned watcher treats a cached reading as current after `usageClaudeRefresh()` fails, and emits `quota-open` when a reading merely ages out. The refresh keeps the last reading on failure and does not report success ([server.mjs:4792](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4792)); dashboard rules prohibit watcher events from cached values that may be old ([AGENTS.md:16](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:16)). This can falsely tell conductors that quota is OK. Separate the fail-open gate policy from event transitions: retain the saved event state when freshness is unknown, and emit a transition only from a confirmed current reading or a known reset. Test failed refresh and expiry.
- [Account switch] The plan says a successful API read replaces both windows, but `usageClaudeSave()` merges only windows present in the response into the existing file ([server.mjs:4717](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4717), [server.mjs:4803](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4803)). A partial response after a subscription switch can retain the old account’s high window and keep the gate closed. Specify account-safe replacement or another way to invalidate absent old windows, and test a partial response after a switch.
- [Delivery and recovery] Step 11 saves the new window before sending events and the notification ([plan:123](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:123)). If the process stops or a delivery fails after that write, the next tick sees the saved window and skips the remaining deliveries. This violates the promised event for each group and notification per crossing. Specify durable per-recipient delivery or an explicit retry and deduplication scheme, including lock loss and restart tests.
- [Fleet behavior] Passing quota into `stepWave()` as `paused` also prevents the template collector from starting ([fleet.mjs:88](/Users/gorantubic/Workspace/claude-config/apps/dashboard/fleet.mjs:88), [fleet.mjs:177](/Users/gorantubic/Workspace/claude-config/apps/dashboard/fleet.mjs:177)). The plan specifies holding new upgrade runs, but does not identify this additional effect or decide whether the collector should wait. Define the intended collector behavior and implement and test the hold at the appropriate boundary.

### Non-blocking concerns

- [Browser timing] The header polls usage every 60 seconds ([app.js:8922](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:8922)), so the browser-test expectation that the chip disappears within one watcher tick is not guaranteed ([plan:177](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:177)). Give the test an expectation consistent with the polling interval or specify a refresh triggered by the transition.
- [Fleet tests] The proposed fleet test checks the displayed reason but does not prove that a held wave starts no upgrade and resumes after the hold clears ([plan:146](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:146)). Add a behavioral test for both transitions.

### Edge cases the plan should address

- A reading expires or the API fails while a hold is active: the gate may fail open by policy, but the conductor must not receive a false “quota OK” event.
- A successful response contains only one window after a subscription switch: an old window must not be attributed to the new account.
- The watcher loses its lock or stops between saving a transition and delivering it to multiple groups and the notifier.
- The held window changes directly from weekly to 5-hour, or a group is added while a hold is active: define which events each conductor receives.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-212429-quota-guard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Separate the gate's fail-open policy from watcher event transitions. Keep the saved event state when a refresh fails or freshness is unknown; emit a transition only from a confirmed current reading or a known reset. Add failed-refresh and expiry tests. (evidence: apps/dashboard/server.mjs:4792; apps/dashboard/AGENTS.md:16)
2. Make successful usage API reads safe across subscription changes when a response omits a window: replace or invalidate old-account windows as appropriate, and test a partial response after a switch. (evidence: apps/dashboard/server.mjs:4717; apps/dashboard/server.mjs:4803)
3. Specify durable delivery, retry and deduplication for each group's event and the notification when a watcher stops, loses its lock, or encounters a failure after recording a transition. Add recovery tests. (evidence: .plans/20261207-212429-quota-guard.md:123)
4. Decide and specify whether the quota hold also stops the fleet template collector. Implement the hold at the appropriate boundary and test the collector behavior. (evidence: apps/dashboard/fleet.mjs:88; apps/dashboard/fleet.mjs:177)

SHOULD FIX:
1. Align the browser-test expectation for the header chip with the 60-second usage poll, or specify an immediate transition refresh. (evidence: apps/dashboard/page/app.js:8922; .plans/20261207-212429-quota-guard.md:177)
2. Add a fleet behavior test proving that a hold prevents an upgrade start and that the wave resumes after the hold clears. (evidence: .plans/20261207-212429-quota-guard.md:146)

ADD THESE EDGE CASES:
- API failure or reading expiry during an active hold.
- A partial usage response after switching subscriptions.
- Lock loss or restart between recording a transition and delivering all events and the notification.
- A direct weekly-to-5-hour hold change, and a group added during an active hold.

Do not change anything the validation did not flag.
```