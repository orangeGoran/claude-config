## Plan validation (codex): 20261203-222518-conductor-lead-slots.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] An explicit `--lead <n> --new` bypasses the unread-reply protection specified for automatic slot selection — `.plans/20261203-222518-conductor-lead-slots.md:29`; `apps/dashboard/server.mjs:5407` — a fresh turn can replace `lastReply` before the conductor reads it. Apply the unread and closing checks to every fresh request, including an explicitly selected slot, and test that case.

- [Concurrency] Marking a reply read in `GET /api/lead` lets a second dashboard write the same chat state file as the conductor-owning dashboard — `.plans/20261203-222518-conductor-lead-slots.md:116`; `apps/dashboard/server.mjs:4808`; `apps/dashboard/server.mjs:6730` — concurrent read-modify-write operations can overwrite a new reply, pending event, or session update. Define an acknowledgement path with one state owner and safe ordering; test an acknowledgement concurrent with a new result and a request through a second dashboard.

- [Integration shape] The planned loop in `leadFlushOne()` does not account for the existing early return when a slot has no pending events — `.plans/20261203-222518-conductor-lead-slots.md:114`; `apps/dashboard/server.mjs:6138` — a literal loop can stop at an empty `lead` slot and leave `lead-2` and `lead-3` events undelivered. Continue past empty slots and test a pending event in a later slot while earlier slots are empty.

### Non-blocking concerns

- [Verification] The plan’s browser comparison refers to the live dashboard at port 4899, whose state is not a fixed baseline — `.plans/20261203-222518-conductor-lead-slots.md:168`. Define the expected appearance and behavior using the test dashboard alone.

### Edge cases the plan should address

- A selected fresh slot has an unread reply or is closing — it must not discard the reply or interrupt the closing session.
- A reply arrives while its prior reply is acknowledged, including through a second dashboard — the new reply and pending events must remain intact.
- Only a later slot has pending events — its events must still flush.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261203-222518-conductor-lead-slots.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Apply the unread-reply and closing checks to every fresh request, including one with an explicit --lead slot, and add tests proving that it cannot overwrite an unread reply. (evidence: .plans/20261203-222518-conductor-lead-slots.md:29; apps/dashboard/server.mjs:5407)
2. Define a reply acknowledgement path with one state owner and safe ordering across dashboards. Add tests for an acknowledgement concurrent with a new result and for acknowledgement through a second dashboard. (evidence: .plans/20261203-222518-conductor-lead-slots.md:116; apps/dashboard/server.mjs:4808; apps/dashboard/server.mjs:6730)
3. Specify that leadFlushOne continues past slots with no pending events, and test a pending event in a later slot while the earlier slots are empty. (evidence: .plans/20261203-222518-conductor-lead-slots.md:114; apps/dashboard/server.mjs:6138)

SHOULD FIX:
1. Define the browser test's expected appearance and behavior using the test dashboard alone, without relying on the live dashboard as a baseline. (evidence: .plans/20261203-222518-conductor-lead-slots.md:168)

ADD THESE EDGE CASES:
- An explicitly selected fresh slot has an unread reply or is closing.
- A new reply arrives while the prior reply is acknowledged, including through a second dashboard.
- Only a later slot has pending events.

Do not change anything the validation did not flag.
```