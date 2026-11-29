## Plan validation (codex): 20261129-172837-conductor-chat-and-events.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Delivery recovery] The persisted `deliver.turn` is compared with a counter that resets to zero on relay reattachment. A batch sent after several earlier turns can therefore finish after a restart without ever reaching its stored turn number; `deliver` remains set and later batches stop. If no chat is reattached, the recovery step requeues the sending file but does not clear `deliver`, which also blocks delivery. — [.plans/20261129-172837-conductor-chat-and-events.md:135](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:135), [.plans/20261129-172837-conductor-chat-and-events.md:138](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:138), [apps/dashboard/server.mjs:3483](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3483) — Define a restart-safe delivery identity and recovery transition, and test a carried batch after multiple earlier turns and a missing relay.

- [Concurrency] The delivery set serializes only `conductorDeliver()`, while owner chat requests can still send during `await chatContextRefresh(ch)` or start a chat on another dashboard. The existing chat handler accepts messages during a running turn, whose result need not correspond one-to-one with a sent message. The proposed turn counter can consequently acknowledge the wrong turn or leave the queue blocked; two dashboards can also start separate conductors for one group. — [.plans/20261129-172837-conductor-chat-and-events.md:136](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:136), [.plans/20261129-172837-conductor-chat-and-events.md:137](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:137), [apps/dashboard/server.mjs:3401](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3401), [apps/dashboard/server.mjs:3526](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3526) — Specify one cross-dashboard owner for the group chat and serialize owner sends, delivery, fresh-session changes, and acknowledgements around a reliable turn identity.

- [Data loss] Event persistence and queue persistence are separate writes. A crash after the existing event append but before the planned queue append loses that event to the conductor, contrary to the plan’s at-least-once delivery promise. The two-file transfer to `sending` also needs explicit crash recovery for each write boundary. — [apps/dashboard/server.mjs:2163](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2163), [.plans/20261129-172837-conductor-chat-and-events.md:32](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:32), [.plans/20261129-172837-conductor-chat-and-events.md:134](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:134) — Specify a durable, recoverable event-to-queue protocol and test crashes at each persistence boundary.

- [Fresh-session state] The plan loads `a` before awaiting `chatContextRefresh()`, then saves a spread of that stale object. The refresh itself saves context to chat state, and other chat events can update the session while the await is pending. Saving the old object can overwrite those updates and select or reset the wrong session. — [.plans/20261129-172837-conductor-chat-and-events.md:135](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:135), [.plans/20261129-172837-conductor-chat-and-events.md:136](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:136), [apps/dashboard/server.mjs:3312](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3312) — Reload and validate the current chat and session after the await before applying state changes; test a concurrent session update.

- [Message progress] `batchText()` explicitly returns an empty message and `sent: 0` when the first event cannot fit, but delivery still attempts the send and leaves that event at the head of the queue. An intro made large by a sufficiently large group can therefore permanently block all later events. — [.plans/20261129-172837-conductor-chat-and-events.md:127](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:127), [.plans/20261129-172837-conductor-chat-and-events.md:137](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:137), [.plans/20261129-172837-conductor-chat-and-events.md:158](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:158) — Bound the intro and define a forward-progress rule for an event that cannot fit; test both cases.

### Non-blocking concerns

- [Verification] The proposed route tests say 404 does not apply, but the existing image route returns 404 for a missing image. Add a group-chat missing-image case. — [apps/dashboard/server.mjs:3894](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3894), [.plans/20261129-172837-conductor-chat-and-events.md:182](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:182)
- [Permissions] The claimed real Claude permission behavior is not verified by repository reading or the fake harness. The plan identifies a real-client check; record its result before relying on the claimed boundary. — [.plans/20261129-172837-conductor-chat-and-events.md:30](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:30), [.plans/20261129-172837-conductor-chat-and-events.md:188](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:188)

### Edge cases the plan should address

- A relay reconnects after several completed turns, or no relay survives — delivery must recover without permanently retaining `deliver`.
- An owner sends while a context refresh or batch delivery is in progress, including through a second dashboard — only the intended turn may acknowledge the batch.
- A crash occurs between event append, queue append, queue transfer, acknowledgement, and cleanup — queued events must remain recoverable under the promised delivery semantics.
- The intro or one formatted event exceeds the available message room — later events must not remain blocked indefinitely.
- A group image request names a missing image — the route returns 404.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-172837-conductor-chat-and-events.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define a restart-safe delivery identity and recovery transition. Clear or reconcile stale delivery state when no relay survives, and test a carried batch after multiple earlier turns and after a missing relay. (evidence: .plans/20261129-172837-conductor-chat-and-events.md:135, .plans/20261129-172837-conductor-chat-and-events.md:138, apps/dashboard/server.mjs:3483)
2. Specify one cross-dashboard owner for each group chat and serialize owner sends, delivery, fresh-session changes, and acknowledgements around a reliable turn identity. Cover an owner send during context refresh and concurrent requests to two dashboards. (evidence: .plans/20261129-172837-conductor-chat-and-events.md:136, .plans/20261129-172837-conductor-chat-and-events.md:137, apps/dashboard/server.mjs:3401, apps/dashboard/server.mjs:3526)
3. Specify a durable, recoverable event-to-queue protocol and recovery for each queue-to-sending write boundary. Test crashes at each boundary so the stated at-least-once delivery guarantee holds. (evidence: apps/dashboard/server.mjs:2163, .plans/20261129-172837-conductor-chat-and-events.md:32, .plans/20261129-172837-conductor-chat-and-events.md:134)
4. Reload and validate current chat and session state after awaiting context refresh before saving changes. Test a concurrent session update so stale state cannot overwrite it. (evidence: .plans/20261129-172837-conductor-chat-and-events.md:135, .plans/20261129-172837-conductor-chat-and-events.md:136, apps/dashboard/server.mjs:3312)
5. Bound the intro and define forward progress when the first event cannot fit in the available message room. Add tests for both cases. (evidence: .plans/20261129-172837-conductor-chat-and-events.md:127, .plans/20261129-172837-conductor-chat-and-events.md:137, .plans/20261129-172837-conductor-chat-and-events.md:158)

SHOULD FIX:
1. Add a missing-image 404 test for the group chat route and correct the statement that 404 does not apply. (evidence: apps/dashboard/server.mjs:3894, .plans/20261129-172837-conductor-chat-and-events.md:182)
2. Record the result of the real Claude permission check before relying on the claimed permission boundary. (evidence: .plans/20261129-172837-conductor-chat-and-events.md:30, .plans/20261129-172837-conductor-chat-and-events.md:188)

ADD THESE EDGE CASES:
- Relay reconnect after several completed turns and recovery when no relay survives.
- Owner send during context refresh or delivery, including through another dashboard.
- Crashes between event append, queue append, transfer, acknowledgement, and cleanup.
- An intro or event too large for the available message room.
- A group image request for a missing image.

Do not change anything the validation did not flag.
```