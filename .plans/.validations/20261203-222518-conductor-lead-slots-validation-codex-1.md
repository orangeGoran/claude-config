## Plan validation (codex): 20261203-222518-conductor-lead-slots.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The plan assumes there is no asynchronous gap between choosing a free slot and starting its turn, but `chatMessage()` waits when a chat is closing. Two requests can therefore select the same slot before either starts its turn. — `apps/dashboard/server.mjs:5538`, `.plans/20261203-222518-conductor-lead-slots.md:30` — Reserve the slot across the asynchronous start, release the reservation on failure, and test simultaneous sends including a closing chat.
- [Lost context] Reusing an idle slot can replace its session before the conductor reads the full previous reply. Events contain only the first 1,000 characters, while `dash lead` reads the slot’s single `lastReply`, which a later result overwrites. Naming the plan in an answer does not recover an unread question or plan path. — `apps/dashboard/server.mjs:5408`, `apps/dashboard/conductor.mjs:167`, `.plans/20261203-222518-conductor-lead-slots.md:31` — Preserve each reply until it is consumed, or prevent reuse until the conductor has read it; test delayed delivery and reuse.
- [Integration] The plan changes the shared `[data-lead]` handler to require a slot, but the sprint’s **Open lead** button also uses that handler and supplies only a project. — `apps/dashboard/page/app.js:7316`, `apps/dashboard/page/app.js:7693` — Specify a default slot for existing project-only buttons or update that producer, and test its navigation. Also update the checklist’s display and render key for object-valued `ckChat`; the current code stringifies it. — `apps/dashboard/page/app.js:7533`, `apps/dashboard/page/app.js:7668`.

### Non-blocking concerns

- [Event delivery] The proposed restart test says events never repeat, but the existing flush contract explicitly permits repeats after a crash between writing events and shortening pending state. — `apps/dashboard/server.mjs:6128` — Distinguish replay deduplication from the existing at-least-once delivery guarantee.
- [Verification] The browser comparison uses the dashboard on port 4899, whose identity and state are not established by the test setup. — `.plans/20261203-222518-conductor-lead-slots.md:163` — Use a verified test baseline or state that the comparison is observational.

### Edge cases the plan should address

- A selected slot is closing or fails to start while another request selects a slot.
- A reply is queued or truncated when the slot is reused before the conductor reads it.
- A sprint **Open lead** button has no slot attribute, and two selected slots share the same project.
- A flush fails for one slot while other slots have pending events.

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
Update the plan at .plans/20261203-222518-conductor-lead-slots.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Reserve a selected lead slot through asynchronous startup, release it on failure, and test simultaneous sends including a closing chat. The current chatMessage() can await a closing child before starting the turn, so the proposed no-await assumption does not hold. (evidence: apps/dashboard/server.mjs:5538; .plans/20261203-222518-conductor-lead-slots.md:30)
2. Preserve each full lead reply until the conductor consumes it, or prevent slot reuse until it has been read. Test delayed event delivery and reuse: the event carries only a reply prefix and a later result overwrites the slot's lastReply. (evidence: apps/dashboard/server.mjs:5408; apps/dashboard/conductor.mjs:167; .plans/20261203-222518-conductor-lead-slots.md:31)
3. Update all users of the shared data-lead handler, including the sprint Open lead button, or define its default slot. Update the selected-chat display and render key for object-valued ckChat, and test navigation between slots and from the sprint button. (evidence: apps/dashboard/page/app.js:7316; apps/dashboard/page/app.js:7533; apps/dashboard/page/app.js:7668; apps/dashboard/page/app.js:7693)

SHOULD FIX:
1. State that replay deduplication is distinct from the existing at-least-once event delivery guarantee, which can repeat an event after a crash during flushing. (evidence: apps/dashboard/server.mjs:6128)
2. Use a verified test baseline for the browser comparison, or identify the comparison with port 4899 as observational. (evidence: .plans/20261203-222518-conductor-lead-slots.md:163)

ADD THESE EDGE CASES:
- A selected slot is closing or fails to start while another request selects a slot.
- A reply is queued or truncated when the slot is reused before the conductor reads it.
- A sprint Open lead button has no slot attribute, and two selected slots share the same project.
- A flush fails for one slot while other slots have pending events.

Do not change anything the validation did not flag.
```