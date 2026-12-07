## Plan validation (codex): 20261207-204621-fleet-new-wave-wait.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The planned text says a wave starts at the next watcher tick when the watcher is disabled and no other process holds its lock. In that state, `ownsWatcher()` returns true, but no tick timer starts; the plan’s browser test explicitly expects this misleading message. The button is also hidden while the wave cannot start automatically. — [server.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4193), [server.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4203), [plan](/Users/gorantubic/Workspace/claude-config/.plans/20261207-204621-fleet-new-wave-wait.md:141) — Expose whether a watcher can actually run, show an accurate inactive-watcher state, and test that state.
- [Correctness] The helper returns no wait text whenever `last == null`, but `fleetTick()` can start a forced wave when the baseline and newest wave are missing. After **Start wave** sets `force`, the drawer would still offer the button and omit the wait. — [plan](/Users/gorantubic/Workspace/claude-config/.plans/20261207-204621-fleet-new-wave-wait.md:95), [fleet.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/fleet.mjs:114), [fleet.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/fleet.mjs:118), [fleet.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/fleet.mjs:226) — Match the tick’s forced-wave condition and add a test for a null baseline with a matching force.

### Non-blocking concerns

- [Browser test] The test assumes the main checkout’s templates are clean, on the base branch, and pushed. Those conditions are checked at runtime and are not guaranteed by the path alone. — [fleet.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/fleet.mjs:65), [plan](/Users/gorantubic/Workspace/claude-config/.plans/20261207-204621-fleet-new-wave-wait.md:141) — Use an isolated committed test templates repository, or specify a fallback when the main checkout is not ready.

### Edge cases the plan should address

- Watcher disabled with no lock holder — no automatic tick will occur.
- Missing baseline and newest wave with a matching forced hash — the tick can still create a wave.
- Test templates checkout is dirty, on another branch, or not pushed — the browser test cannot reach its expected ready state.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261207-204621-fleet-new-wave-wait.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Distinguish an inactive watcher from a watcher that will run a tick. Specify the needed wiring, accurate drawer text and button behavior, and tests for a dashboard with DASH_WATCH_MS=0 and no lock holder. ownsWatcher() returns true in that state, but no watcher timer starts (evidence: apps/dashboard/server.mjs:4193, apps/dashboard/server.mjs:4203, .plans/20261207-204621-fleet-new-wave-wait.md:141).
2. Match fleetTick() when the baseline and newest wave are missing but force equals the templates hash. Show the pending automatic wave and add a test for that state (evidence: apps/dashboard/routes/fleet.mjs:114, apps/dashboard/routes/fleet.mjs:118, apps/dashboard/routes/fleet.mjs:226, .plans/20261207-204621-fleet-new-wave-wait.md:95).

SHOULD FIX:
1. Make the browser test independent of the main checkout being clean, on the base branch, and pushed, or specify a fallback when it is not ready (evidence: apps/dashboard/routes/fleet.mjs:65, .plans/20261207-204621-fleet-new-wave-wait.md:141).

ADD THESE EDGE CASES:
- Watcher disabled with no lock holder: no automatic tick occurs.
- Null baseline and no newest wave with a matching forced hash.
- Browser-test templates checkout dirty, on another branch, or not pushed.

Do not change anything the validation did not flag.
```