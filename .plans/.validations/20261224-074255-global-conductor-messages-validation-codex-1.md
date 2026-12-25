## Plan validation (codex): 20261224-074255-global-conductor-messages.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Turn ownership] Messages received during a turn are retained for the next turn even when Claude already consumed them. A later autonomous background turn can therefore pass an earlier owner message, contrary to R2’s requirement that such a turn have no message to pass. The same rules replace a retained message if another message arrives after the result but before the next turn starts. — `.plans/20261224-074255-global-conductor-messages.md:44`, `apps/dashboard/features/chat/chat-session.mjs:247` at prerequisite commit `c145581e` — Define how messages are associated with the turn that actually consumes them, including the interval between turns, and add tests for both cases.
- [Duplicate side effects] The plan treats any `addEvents()` error as a failed queue write and leaves the messages eligible for retry. `addEvents()` writes the conductor queue first, then writes and maintains the event log; a later failure can occur after the queue append succeeded. A retry can enqueue the same instruction twice, while the first response incorrectly says it failed. — `.plans/20261224-074255-global-conductor-messages.md:172`, `apps/dashboard/features/watcher/watcher-notify.mjs:96` — Make the queue append outcome authoritative even when a later event-log operation fails, preserve the existing callers’ error behavior, and test that failure and retry path.

### Non-blocking concerns

- [Message fidelity] The plan promises the owner’s text “word for word” but explicitly trims it and normalizes line endings. Leading whitespace can be meaningful, for example in an indented instruction. — `.plans/20261224-074255-global-conductor-messages.md:18`, `.plans/20261224-074255-global-conductor-messages.md:154` — Preserve the original text or state the normalization precisely and test it.
- [Endpoint tests] The end-to-end cases cover success, validation and 403, but do not specify a 404 case for the new route’s routing behavior. — `.plans/20261224-074255-global-conductor-messages.md:208` — Add a request to an unknown path and assert 404.

### Edge cases the plan should address

- A message sent during a turn is consumed in that turn, then a background task starts another turn — the earlier message must not become eligible again.
- A message is queued during a turn, and another arrives after its result but before the queued turn starts — neither should be silently lost or attributed to the wrong turn.
- The conductor queue append succeeds but the event-log append or maintenance fails — a retry must not duplicate the instruction.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — the prerequisite is not merged into this checkout; its named commit was reviewed, but the eventual merged integration is not yet verifiable.
- [ ] Reference implementation mirrored, deviations justified — the queue’s partial-failure behavior needs a design.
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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261224-074255-global-conductor-messages.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how owner messages are associated with the turn that actually consumes them. Prevent a message already consumed in one turn from becoming eligible during an autonomous background turn, and prevent a retained queued message from being replaced by a new message between turns. Add tests for both sequences. (evidence: .plans/20261224-074255-global-conductor-messages.md:44; apps/dashboard/features/chat/chat-session.mjs:247 at prerequisite commit c145581e)
2. Make the conductor queue append outcome authoritative when a later event-log write or maintenance step fails. Preserve existing addEvents callers’ error behavior, and test that retrying after this partial failure does not enqueue the owner’s instruction twice. (evidence: .plans/20261224-074255-global-conductor-messages.md:172; apps/dashboard/features/watcher/watcher-notify.mjs:96)

SHOULD FIX:
1. Preserve the owner’s original text, including meaningful leading whitespace, or state the trimming and line-ending normalization precisely and test them. (evidence: .plans/20261224-074255-global-conductor-messages.md:18; .plans/20261224-074255-global-conductor-messages.md:154)
2. Add an end-to-end assertion that an unknown route returns 404. (evidence: .plans/20261224-074255-global-conductor-messages.md:208)

ADD THESE EDGE CASES:
- A message sent during a turn is consumed in that turn, then a background task starts another turn.
- A message is queued during a turn, and another arrives after its result but before the queued turn starts.
- The conductor queue append succeeds but the event-log append or maintenance fails, followed by a retry.

Do not change anything the validation did not flag.
```