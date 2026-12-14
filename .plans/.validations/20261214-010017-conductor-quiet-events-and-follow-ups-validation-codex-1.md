## Plan validation (codex): 20261214-010017-conductor-quiet-events-and-follow-ups.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Control flow] The late-delivery step is placed after the pending-event move, but `leadFlushOne()` skips the slot when `pending` is empty. After the in-between event is moved, a later tick normally finds an empty list and never examines `heldReply`. — [routes.mjs:280](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/conductor/routes.mjs:280), [plan:112](/Users/gorantubic/Workspace/claude-config/.plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:112) — Restructure the loop so it checks a held reply even when there are no pending events, and test that path.
- [Data loss] The follow-up write is attempted after the event append, and the plan catches its failure without a retry. The watcher marks run tickets as seen, and the lead pending list is cleared, so a transient store error can permanently omit the follow-up from the sprint view. — [watcher.mjs:157](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher.mjs:157), [routes.mjs:285](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/conductor/routes.mjs:285), [plan:121](/Users/gorantubic/Workspace/claude-config/.plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:121) — Specify durable retry or reconciliation, with an idempotent test for a failed write followed by recovery.
- [Ticket identity] Matching an unqualified origin by number alone can attach a follow-up to a different project’s sprint ticket with the same number. The proposed function has no source-project resolution for that comparison. — [plan:118](/Users/gorantubic/Workspace/claude-config/.plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:118), [groups.mjs:50](/Users/gorantubic/Workspace/claude-config/apps/dashboard/core/groups.mjs:50) — Resolve unqualified origins against their source project and compare canonical ticket identities; test two projects with the same issue number.

### Non-blocking concerns

- [Classification] The proposed conductor instruction does not explicitly say how to obtain enough ticket detail to judge whether a run-created ticket is broken; the event carries ticket references rather than ticket titles. — [watch.mjs:169](/Users/gorantubic/Workspace/claude-config/apps/dashboard/core/watch.mjs:169), [plan:110](/Users/gorantubic/Workspace/claude-config/.plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:110) — Specify where the conductor reads the ticket’s substance before classifying it.

### Edge cases the plan should address

- A pending list is empty when a background task ends, and the held reply must still be delivered once.
- A follow-up store write fails after the event is recorded, then succeeds on retry without duplicating the record.
- Two projects in the same group have the same issue number, including unqualified origin references.
- The dashboard restarts between recording a held reply and the next result or late delivery.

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
Update the plan at .plans/20261214-010017-conductor-quiet-events-and-follow-ups.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Restructure leadFlushOne() so it checks and delivers a held reply even when the slot has no pending events. Add a test where the first tick clears pending and a later idle tick delivers the held reply. (evidence: apps/dashboard/features/conductor/routes.mjs:280; .plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:112)
2. Specify durable retry or reconciliation for failed follow-up store writes, without losing the event or creating duplicate records. Add a failure-and-recovery test for both relevant event paths. (evidence: apps/dashboard/features/watcher/watcher.mjs:157; apps/dashboard/features/conductor/routes.mjs:285; .plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:121)
3. Resolve unqualified origin references against their source project and compare canonical ticket identities when matching sprint tickets. Test two projects in the same group with the same issue number. (evidence: .plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:118; apps/dashboard/core/groups.mjs:50)

SHOULD FIX:
1. Specify where the conductor obtains a run-created ticket’s substance before deciding whether it describes something broken. (evidence: apps/dashboard/core/watch.mjs:169; .plans/20261214-010017-conductor-quiet-events-and-follow-ups.md:110)

ADD THESE EDGE CASES:
- An empty pending list when a background task ends.
- A failed follow-up write followed by recovery and an idempotent retry.
- Equal issue numbers in different projects, including unqualified origins.
- A dashboard restart between holding a reply and final or late delivery.

Do not change anything the validation did not flag.
```