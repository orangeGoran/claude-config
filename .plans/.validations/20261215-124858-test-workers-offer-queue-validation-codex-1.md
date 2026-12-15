## Plan validation (codex): 20261215-124858-test-workers-offer-queue.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The local admission loop only reads tickets whose part state is `wait`. Step 5 says to skip `queued` in the gone scan, but does not add a path that detects a queued ticket changing to `run` — [check-slot.mjs:1362](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1362), [plan:76](/Users/gorantubic/Workspace/claude-config/.plans/20261215-124858-test-workers-offer-queue.md:76) — the line can assign local cores while the wrapper never starts the part or cancels its remote entry. Specify ticket inspection and local admission for queued parts, including cancellation before the local run.
- [FIFO] New offers still reserve immediately “as today” before entering the queue — [plan:73](/Users/gorantubic/Workspace/claude-config/.plans/20261215-124858-test-workers-offer-queue.md:73), [book.mjs:125](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/book.mjs:125) — a newer offer can take cores while an older fitting job is queued, contrary to the FIFO decision. Route new offers through the same matching order and test that a newcomer cannot overtake a fitting queued job.
- [State transitions] Adding `queued` without changing `confirm()` makes confirmation of a queued ID fall through to `given` — [book.mjs:141](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/book.mjs:141), [book.mjs:153](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/book.mjs:153) — the API can claim a job was handed to a worker when it was not. Define and test rejection of confirmation until reservation.
- [Compatibility] An old wrapper does not always repeat the same ID: after a 202 it returns the part to `wait` and selects the highest-numbered currently waiting part on its next offer — [check-slot.mjs:1312](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1312), [check-slot.mjs:1323](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1323) — if the queued part starts locally, its abandoned entry can be reserved while another part is offered, holding worker cores until expiry. Define the compatibility behavior and test this transition with the actual old wrapper.
- [Template] The plan has no **Reference implementation** or **Wiring & registration** section, and its Tests section has no **Harness constraints** — [plan:50](/Users/gorantubic/Workspace/claude-config/.plans/20261215-124858-test-workers-offer-queue.md:50), [plan:83](/Users/gorantubic/Workspace/claude-config/.plans/20261215-124858-test-workers-offer-queue.md:83) — these required sections leave the reference behavior, integration and test isolation unspecified. Add them, naming the existing coordinator and wrapper paths and the constraints of their test harnesses.

### Non-blocking concerns

- [Timing] The example says expiry occurs exactly 15 seconds after the last read, but the coordinator’s periodic expiry timer runs every five seconds — [routes.mjs:22](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/routes.mjs:22), [routes.mjs:156](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/routes.mjs:156). Describe expiry as occurring on the next expiry check after the threshold.
- [Discrepancy] The plan names `p.id`, while the existing wrapper keeps the remote ID in `p.job` — [plan:76](/Users/gorantubic/Workspace/claude-config/.plans/20261215-124858-test-workers-offer-queue.md:76), [check-slot.mjs:1342](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1342). Use the existing field or explicitly explain the change.

### Edge cases the plan should address

- A queued job expires or is cancelled just as a worker poll arrives — matching must not reserve an ended entry.
- A queued ticket disappears, or a pool error stops the run — cancel the remote entry and release or re-enqueue the local ticket consistently.
- A worker’s poll is no longer alive when matching runs — do not reserve capacity against a dead poll.
- The dashboard restarts or job-state reads time out while a part is queued — preserve the local ticket and avoid duplicate execution.
- Several jobs have the same queue timestamp — define a stable FIFO tie-breaker.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261215-124858-test-workers-offer-queue.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify how the wrapper inspects a queued part’s local ticket, detects its admission to run, cancels the queued remote job and starts the local part. The current admission loop only inspects parts in state wait (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1362; plan:76).
2. Route new offers through the same FIFO matching order as existing queued jobs, and test that a newcomer cannot overtake an older fitting entry (evidence: plan:73; apps/dashboard/features/test-workers/book.mjs:125).
3. Define and test rejection of confirm for a queued ID until it has been reserved; the current confirm function otherwise falls through to given (evidence: apps/dashboard/features/test-workers/book.mjs:141 and :153).
4. Define compatibility when an old wrapper’s queued part starts locally and it next offers a different waiting part. Test with the actual old wrapper, including cleanup of the abandoned entry and its possible reservation (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1312 and :1323).
5. Add Reference implementation, Wiring & registration and Tests harness constraints sections. Name the existing coordinator and wrapper paths and the test harness isolation requirements (evidence: plan:50 and :83).

SHOULD FIX:
1. Describe queue expiry as occurring on the next expiry check after the 15-second threshold, rather than at an exact instant (evidence: apps/dashboard/features/test-workers/routes.mjs:22 and :156).
2. Use the existing p.job field for the remote ID or explain why a new field is needed (evidence: plan:76; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1342).

ADD THESE EDGE CASES:
- Cancellation or expiry concurrent with matching a worker poll.
- A queued local ticket disappears or a pool error ends the run.
- A worker poll is no longer alive when matching runs.
- Dashboard restart or job-state timeouts while queued, without duplicate execution.
- Stable FIFO ordering for entries with the same timestamp.

Do not change anything the validation did not flag.
```