## Plan validation (codex): 20261212-014309-launch-gap-test-load-safe.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Race] The plan waits for `argsOf(root)` before reading `startsOf(root)`, but `PIPE_SCRIPT` writes `args.log` before the added `starts.log` line — `apps/dashboard/features/watcher/watcher-helpers.mjs:111`; `.plans/20261212-014309-launch-gap-test-load-safe.md:77` — the wait can finish while the timestamp record is absent, causing an intermittent failure under load — wait for the required complete timestamp records before asserting their values.
- [Race] The first gap test retains its wait for exactly one argument line — `apps/dashboard/features/watcher/watcher-launch-queue.test.mjs:80`; `.plans/20261212-014309-launch-gap-test-load-safe.md:80` — if both launchers write before the next observation, the count is already two and the wait times out — remove that transient-state dependency or wait for at least one complete start record.
- [Measurement] The launcher reads a shared last-start file after it is spawned; a delayed launcher can read a later start’s timestamp — `apps/dashboard/features/launch/routes.mjs:66`, `apps/dashboard/features/launch/routes.mjs:296`, `apps/dashboard/features/launch/routes.mjs:471` — the recorded time is not necessarily its own, so the planned assertions can fail on a correct implementation or compare the wrong starts — capture each timestamp at its owning start in a way that cannot be overwritten before association, and test delayed launcher execution.

### Non-blocking concerns

- [Verification] The proposed `grep` finds any occurrence of `startsOf(root)`, including the helper declaration, so it does not establish that the gap assertions exist — `.plans/20261212-014309-launch-gap-test-load-safe.md:118` — remove the redundant check or replace it with a check that proves the stated condition.
- [Evidence] The ticket counts and prior 25-run result cannot be verified within the read-only review limits — `.plans/20261212-014309-launch-gap-test-load-safe.md:29`, `.plans/20261212-014309-launch-gap-test-load-safe.md:37` — retain supporting issue or run evidence if those claims are needed.

### Edge cases the plan should address

- A launcher is scheduled only after a later start updates `launch-last.json` — the recorded timestamp must still belong to the correct launch.
- Both starts occur before the first polling observation — the test must not wait for a count that cannot recur.
- The arguments log is visible before the timestamp log — assertions must wait for complete records.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-014309-launch-gap-test-load-safe.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Wait for the required complete timestamp records before asserting their values; PIPE_SCRIPT writes args.log before the proposed starts.log line, so an argsOf wait does not synchronize the timestamp read. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:111; .plans/20261212-014309-launch-gap-test-load-safe.md:77)
2. Remove the first test's dependency on observing exactly one start, or wait for at least one complete record, so both starts occurring before a poll cannot cause a timeout. (evidence: apps/dashboard/features/watcher/watcher-launch-queue.test.mjs:80; .plans/20261212-014309-launch-gap-test-load-safe.md:80)
3. Capture each timestamp at its owning start without relying on a spawned launcher reading the shared last-start file before it is overwritten. Add coverage for delayed launcher execution. (evidence: apps/dashboard/features/launch/routes.mjs:66; apps/dashboard/features/launch/routes.mjs:296; apps/dashboard/features/launch/routes.mjs:471)

SHOULD FIX:
1. Remove the redundant grep or replace it with a check that proves the timestamp assertions exist; the proposed search can match the helper declaration alone. (evidence: .plans/20261212-014309-launch-gap-test-load-safe.md:118)
2. Retain supporting issue or run evidence if the ticket counts and 25-run result are needed; they were not verified in the read-only review. (evidence: .plans/20261212-014309-launch-gap-test-load-safe.md:29; .plans/20261212-014309-launch-gap-test-load-safe.md:37)

ADD THESE EDGE CASES:
- A launcher is scheduled after a later start updates launch-last.json.
- Both starts occur before the first polling observation.
- The arguments log is visible before the timestamp log.

Do not change anything the validation did not flag.
```