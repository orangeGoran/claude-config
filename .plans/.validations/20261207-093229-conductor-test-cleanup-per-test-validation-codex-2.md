## Plan validation (codex): 20261207-093229-conductor-test-cleanup-per-test.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Race condition] Cleanup can miss a relay that is starting: the server writes its metadata before it spawns the relay, so its socket may not exist when `killRelay()` connects or when the wait checks `existsSync()`. The hook can then finish before the relay creates its socket. — `apps/dashboard/server.mjs:5541` and `.plans/20261207-093229-conductor-test-cleanup-per-test.md:83` — Wait for startup to resolve before treating a missing socket as termination, and add a test for cleanup during relay startup.
- [Leak detection] The final guard discovers sockets only through metadata, but `chatReattach()` can delete a relay’s metadata immediately after sending it a kill, before the relay has exited. An orphaned live socket can therefore be invisible to both cleanup and the guard. — `apps/dashboard/server.mjs:5564` and `apps/dashboard/chat-relay.mjs:61` — Track the relevant socket paths independently of metadata deletion and make the guard check those paths; test a relay whose metadata disappears before its delayed exit.

### Non-blocking concerns

- [Measurement] File totals do not establish whether duration grows from early to late tests; they show only aggregate wall and CPU time. — `.plans/20261207-093229-conductor-test-cleanup-per-test.md:35` — Describe the totals as an aggregate comparison, or retain per-test timing evidence if the growth claim must be verified.
- [Base check] One `grep` command succeeds when *any* of its five alternatives matches, so its exit status alone cannot prove that all five helpers exist. — `.plans/20261207-093229-conductor-test-cleanup-per-test.md:77` — Require an explicit check for each helper.

### Edge cases the plan should address

- Cleanup starts after metadata is written but before the relay socket is listening.
- A relay’s metadata is removed while its socket remains live during a delayed exit.
- A registry is missing or malformed during cleanup; the guard should still report the affected HOME and any independently tracked live sockets.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — the final predecessor shape remains conditional on its merge.
- [ ] Reference implementation mirrored, deviations justified — relay lifetime differs from what the metadata-only guard assumes.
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
Update the plan at .plans/20261207-093229-conductor-test-cleanup-per-test.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make cleanup handle a relay whose metadata exists before its socket starts listening. Do not treat an initially absent socket as proof that the relay ended; add a test for cleanup during startup. (evidence: apps/dashboard/server.mjs:5541; .plans/20261207-093229-conductor-test-cleanup-per-test.md:83)
2. Track relevant socket paths independently of metadata deletion, and make the final guard check those paths. Add a test where metadata disappears before a delayed relay exit. (evidence: apps/dashboard/server.mjs:5564; apps/dashboard/chat-relay.mjs:61)

SHOULD FIX:
1. Describe before-and-after file totals as an aggregate comparison, or capture per-test timing evidence if the plan must verify that duration no longer grows along the file. (evidence: .plans/20261207-093229-conductor-test-cleanup-per-test.md:35)
2. Make the base check verify each of the five helpers individually; one matching alternative makes the current grep command succeed. (evidence: .plans/20261207-093229-conductor-test-cleanup-per-test.md:77)

ADD THESE EDGE CASES:
- Cleanup starts after metadata is written but before the relay socket is listening.
- A relay’s metadata is removed while its socket remains live during a delayed exit.
- A registry is missing or malformed during cleanup; report the affected HOME and independently tracked live sockets.

Do not change anything the validation did not flag.
```