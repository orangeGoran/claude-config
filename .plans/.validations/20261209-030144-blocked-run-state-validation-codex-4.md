## Plan validation (codex): 20261209-030144-blocked-run-state.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Duplicate alerts] A lost run can produce a “Run finished” alert before “Run blocked.” The page alerts as soon as `live` changes from true to false, while the plan waits until the report is at least 60 seconds old before classifying the run as lost — `apps/dashboard/page/js/alerts/alerts.js:192`, `.plans/20261209-030144-blocked-run-state.md:41`, `.plans/20261209-030144-blocked-run-state.md:144` — the owner receives a false completion alert followed by the blocked alert — defer the stopped-run alert while a running outcome is within the lost-session grace period, and test that transition.
- [Duplicate alerts] The planned page deduplication tracks only whether the run is currently blocked. If the same lost session temporarily becomes running and then lost again, `wasBlocked` becomes false and the page alerts again; the watcher’s persisted `repeat` flag exists only on the event, not on `run.blocked` — `.plans/20261209-030144-blocked-run-state.md:43`, `.plans/20261209-030144-blocked-run-state.md:69`, `.plans/20261209-030144-blocked-run-state.md:144` — this breaks the once-per-session notification behavior — give the page a session-aware deduplication mechanism that also survives reloads, and test the flip and restart cases.
- [Secret exposure] The plan sanitizes the denial’s tool input but copies the `BLOCKED` status and, for lost runs, the prior status into the new reason, then sends that reason to Telegram and the conductor — `.plans/20261209-030144-blocked-run-state.md:45`, `.plans/20261209-030144-blocked-run-state.md:47`, `.plans/20261209-030144-blocked-run-state.md:135`, `.plans/20261209-030144-blocked-run-state.md:142` — a status containing a token or URL query can reach additional channels; sanitizing only the denial does not protect it — define a safe reason extraction or redaction policy for every status-derived reason before it enters the event or any notification, with tests for secrets and URL queries.

### Non-blocking concerns

- [Verification limit] The browser test and real notification delivery cannot be verified by this read-only review. The plan identifies a fake notifier and a manual browser test as its evidence — `.plans/20261209-030144-blocked-run-state.md:178` — record their results during implementation.

### Edge cases the plan should address

- A launcher dies just after writing the report: the page observes the process exit before the 60-second grace expires.
- The same lost PID becomes temporarily ineligible for detection because a chat starts or the report timestamp changes, then becomes eligible again, including after a page reload.
- A status contains a fake token or a URL query: no derived reason sent to an event or notification should expose it.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261209-030144-blocked-run-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Prevent the page from reporting “Run finished” when a launcher has died but the report is still inside the 60-second lost-session grace period. Specify and test the transition from live, through the grace period, to one blocked alert. (evidence: apps/dashboard/page/js/alerts/alerts.js:192; .plans/20261209-030144-blocked-run-state.md:41; .plans/20261209-030144-blocked-run-state.md:144)
2. Make page alerts deduplicate a lost session by session identity, including when the same PID temporarily returns to running and after a page reload. Add tests for both cases; the watcher’s event-only repeat flag does not reach run.blocked. (evidence: .plans/20261209-030144-blocked-run-state.md:43; .plans/20261209-030144-blocked-run-state.md:69; .plans/20261209-030144-blocked-run-state.md:144)
3. Define a safe extraction or redaction policy for all status-derived reasons before they enter events or notifications, including the prior status included in a lost reason. Test fake tokens and URL queries in status text across the affected channels. (evidence: .plans/20261209-030144-blocked-run-state.md:45; .plans/20261209-030144-blocked-run-state.md:47; .plans/20261209-030144-blocked-run-state.md:135; .plans/20261209-030144-blocked-run-state.md:142)

SHOULD FIX:
1. Record the manual browser and real notification delivery results during implementation; the automated notifier is fake. (evidence: .plans/20261209-030144-blocked-run-state.md:178)

ADD THESE EDGE CASES:
- A launcher dies just after writing its report, before the 60-second grace expires.
- The same lost PID becomes temporarily ineligible for detection and then eligible again, including after a page reload.
- A status contains a fake token or URL query.

Do not change anything the validation did not flag.
```