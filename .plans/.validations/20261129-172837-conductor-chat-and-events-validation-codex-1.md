## Plan validation (codex): 20261129-172837-conductor-chat-and-events.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] A first message sent by the owner cannot reliably start the conductor. The plan sets `root: true` only in `conductorDeliver()`, but permits the owner to send through the chat route before an event arrives. `chatStart()` rejects a chat with no session unless it is a root chat — `apps/dashboard/server.mjs:3459`, `apps/dashboard/server.mjs:3463`; plan steps 5 and 7 — Initialize the group chat as a root chat before **any** first send, and test an owner message before the first event.
- [Fresh session] The notes-turn state machine advances when `saving` is true, without checking that the notes turn succeeded. A failed send, interrupted or failed result, restart, or concurrent delivery trigger can therefore discard the old session before notes are saved — `apps/dashboard/server.mjs:3440`, `apps/dashboard/server.mjs:3526`; plan step 7 — Define explicit pending and successful notes-turn states, recover them after restart, and start the fresh session only after the intended turn succeeds.
- [Event loss] `chatMessage()` returns success after writing to the relay, before Claude has started or completed the turn. Its asynchronous exit handler reports later process failures separately — `apps/dashboard/server.mjs:3546`, `apps/dashboard/server.mjs:3553`, `apps/dashboard/server.mjs:3559`, `apps/dashboard/server.mjs:3505`. The plan restores the emptied queue only on an immediate `{ ok: false }`, so its fake-Claude startup-failure test cannot establish the promised retry — Define the delivery acknowledgement and failure boundary, implement recovery for failures within that boundary, and align the at-most-once claim and tests with it.
- [Integration] A batch can exceed the chat’s 20,000-character input limit: 50 event lines can each contain several fields capped individually at 200 characters. `chatMessage()` silently truncates the entire message, including the overflow notice — `apps/dashboard/server.mjs:3528`; plan step 1 — Bound the complete intro and batch to the actual chat limit, preserve whole event lines and an accurate overflow notice, and test the boundary.
- [Concurrency] The per-group set serializes only delivery calls in one server; settings writes and queue clearing can occur in another dashboard sharing the same HOME. Turning the conductor off while delivery awaits a send can restore events after the off operation, or a delivery can proceed after off — `apps/dashboard/server.mjs:2553`, `apps/dashboard/server.mjs:3934`; plan steps 6–7 — Specify cross-process coordination and fencing for queue mutations, off transitions and delivery, with a two-dashboard race test.
- [Security and scope] The plan describes `acceptEdits` as permitting edits to `ledger.md` while other tools ask, but passes that mode to the existing chat process with its normal user, project and local settings — `apps/dashboard/server.mjs:3473`. The intro’s request not to change a repo is not an enforcement boundary; automatic edits can extend beyond the ledger, contrary to the stated read-and-advise scope — Define and test an enforceable permission boundary for automated turns, or obtain an owner decision to broaden that scope.
- [Owner decision] The orchestrator parent orders phase 3 immediately after phase 5 in the `Waits for` chain — `.plans/20261123-100855-orchestrator-parent.md:99`. This child has no `Waits for` header and does not arrange the stated successor dependency — Add the agreed dependency chain or record an owner-approved change to the order.
- [Tests] The new route’s proposed cases cover success, validation and cross-site refusal, but omit the required 404 behavior and do not systematically cover the changed group chat endpoints — `apps/dashboard/server.mjs:3887`, `apps/dashboard/server.mjs:3894`; plan Tests, routes case — Specify applicable success, validation, 403 and 404 cases for each endpoint, explicitly identifying outcomes that do not apply to this local API.

### Non-blocking concerns

- [Reference] `/api/plan` returns HTTP 200 with `(plan not found)` for a missing plan, so the CLI’s non-200 error handling does not report that case as an error — `apps/dashboard/server.mjs:3843` — Specify and test the intended CLI behavior for a missing plan.
- [Release note] The changelog rules require the validator to print `PASS`, but the plan’s verification commands omit it — `changelog.d/AGENTS.md:8` — Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification.
- [References] The plan names other open plan paths whose current existence was not established by the review. Check those paths against the checkout at implementation time and update stale references.

### Edge cases the plan should address

- An owner sends the first message while the conductor is off or before any event arrives.
- A notes turn fails, is interrupted, or is replayed after a server restart.
- A relay accepts a message but Claude exits before processing it.
- Maximum-length event fields and a long intro exceed the chat message limit.
- Two dashboards race delivery, a settings change, lock loss, or queue restoration.
- The conductor is turned off while a delivery is in flight.
- A requested plan no longer exists.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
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
- [x] “How to verify” commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-172837-conductor-chat-and-events.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Initialize the conductor as a root chat before any first send, including an owner message before the first event, and add a test. (evidence: apps/dashboard/server.mjs:3459, apps/dashboard/server.mjs:3463)
2. Define explicit pending and successful notes-turn states, recover them after restart, and start a fresh session only after the intended notes turn succeeds. Cover failed sends, failed or interrupted results, and concurrent triggers. (evidence: apps/dashboard/server.mjs:3440, apps/dashboard/server.mjs:3526)
3. Define the queue delivery acknowledgement and failure boundary, recover failures within that boundary, and align the at-most-once claim and startup-failure test with the actual asynchronous relay behavior. (evidence: apps/dashboard/server.mjs:3505, apps/dashboard/server.mjs:3546, apps/dashboard/server.mjs:3553, apps/dashboard/server.mjs:3559)
4. Bound the full intro and batch to the chat input limit, preserve whole event lines and an accurate overflow notice, and test maximum-length fields. (evidence: apps/dashboard/server.mjs:3528)
5. Coordinate and fence queue mutations, off transitions and delivery across dashboards sharing a HOME; add a two-dashboard race test. (evidence: apps/dashboard/server.mjs:2553, apps/dashboard/server.mjs:3934)
6. Define and test an enforceable permission boundary for automated turns that matches the read-and-advise scope, or obtain an owner decision to broaden the scope. Do not rely on prompt text as enforcement. (evidence: apps/dashboard/server.mjs:3473)
7. Add the phase 3 dependency chain agreed in the orchestrator parent, or record an owner-approved change to that order. (evidence: .plans/20261123-100855-orchestrator-parent.md:99)
8. Specify applicable success, validation, 403 and 404 tests for the new route and each changed group chat endpoint; identify outcomes that do not apply to this local API. (evidence: apps/dashboard/server.mjs:3887, apps/dashboard/server.mjs:3894)

SHOULD FIX:
1. Specify and test the CLI response to a missing plan, which currently returns HTTP 200 with a placeholder. (evidence: apps/dashboard/server.mjs:3843)
2. Add the required changelog validation command to How to verify. (evidence: changelog.d/AGENTS.md:8)
3. Verify the named sibling plan paths against the checkout and update stale references. (evidence: .plans/20261129-172837-conductor-chat-and-events.md:115)

ADD THESE EDGE CASES:
- An owner sends the first message before any event arrives or while the conductor is off.
- A notes turn fails, is interrupted, or is replayed after restart.
- A relay accepts a message but Claude exits before processing it.
- Maximum-length event fields and a long intro exceed the chat message limit.
- Two dashboards race delivery, settings changes, lock loss, or queue restoration.
- The conductor is turned off during delivery.
- A requested plan no longer exists.

Do not change anything the validation did not flag.
```