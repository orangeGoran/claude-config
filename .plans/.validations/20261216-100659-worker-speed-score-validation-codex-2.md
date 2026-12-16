## Plan validation (codex): 20261216-100659-worker-speed-score.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The plan says no part is queued for a worker while it measures, but the coordinator considers a worker known for 60 seconds after its last poll and queues matching offers during that time — `apps/dashboard/features/test-workers/book.mjs:23`, `apps/dashboard/features/test-workers/book.mjs:242`, `apps/dashboard/features/test-workers/book.mjs:326`; plan line 36 — a part can wait for a worker that is unavailable for a one-to-two-minute benchmark. Specify how the coordinator learns that measurement has begun and excludes that worker from new queued offers, while preserving the existing placement rule, and test the transition.
- [Parent-plan discrepancy] Checking the line once per second can miss a running ticket that starts and ends between checks — `.plans/20261216-100659-worker-speed-parent.md:17`; `.plans/20261216-100659-worker-speed-score.md:31` — the parent requires every run that overlaps a running ticket to be dropped, so the proposed check can save a contaminated score. Specify a way to detect every overlap, or record an owner decision that changes the parent rule, and test a short overlapping ticket.

### Non-blocking concerns

- [Tests] The worker success test supplies a bare score, while `measure()` returns `{ ok: true, score }` — `.plans/20261216-100659-worker-speed-score.md:120`, `.plans/20261216-100659-worker-speed-score.md:161` — update the fake to use the declared return shape.
- [Shutdown] The timeout and abort instructions send only `SIGTERM` to the process group — `.plans/20261216-100659-worker-speed-score.md:119` — specify a bounded escalation for a child that ignores it, and test that no workload remains.

### Edge cases the plan should address

- A worker begins measuring immediately after its long poll ends and receives an offer within the coordinator’s 60-second known-worker window.
- A running ticket exists entirely between two quiet checks.
- A workload child ignores `SIGTERM` or exits concurrently with cancellation.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261216-100659-worker-speed-score.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify how the coordinator learns that a worker has begun measuring and excludes it from new queued offers, while preserving the existing placement rule. Add a test for an offer immediately after the worker's poll ends. The coordinator currently treats a recently seen worker as known for 60 seconds and queues offers during that window (evidence: apps/dashboard/features/test-workers/book.mjs:23, apps/dashboard/features/test-workers/book.mjs:242, apps/dashboard/features/test-workers/book.mjs:326; .plans/20261216-100659-worker-speed-score.md:36).
2. Specify how to detect every overlap between a benchmark run and a running test-line ticket, including a ticket shorter than the sampling interval, and test it. Alternatively, record an owner decision that changes the parent rule. The parent requires every overlapping run to be dropped, but the plan permits a one-second sampling gap (evidence: .plans/20261216-100659-worker-speed-parent.md:17; .plans/20261216-100659-worker-speed-score.md:31).

SHOULD FIX:
1. Change the worker success-test fake to return { ok: true, score }, matching the measure() contract (evidence: .plans/20261216-100659-worker-speed-score.md:120, .plans/20261216-100659-worker-speed-score.md:161).
2. Specify bounded escalation when a workload process ignores SIGTERM, and test that cancellation leaves no workload process (evidence: .plans/20261216-100659-worker-speed-score.md:119).

ADD THESE EDGE CASES:
- An offer arrives within 60 seconds after a worker ends its poll and begins measuring.
- A running ticket starts and ends between two quiet checks.
- A workload child ignores SIGTERM or exits concurrently with cancellation.

Do not change anything the validation did not flag.
```