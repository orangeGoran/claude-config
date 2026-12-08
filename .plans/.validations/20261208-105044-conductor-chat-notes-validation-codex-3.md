## Plan validation (codex): 20261208-105044-conductor-chat-notes.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Idempotency] The queue append and `notesSent` save are separate writes. A crash or failed `saveChat()` after the append leaves a queued note without its sent key; the plan explicitly returns 200 on that failure, so a retry can queue the same owner instruction again. Evicting keys after 50 sends also permits an old draft to be sent again. — [.plans/20261208-105044-conductor-chat-notes.md:55](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:55), [.plans/20261208-105044-conductor-chat-notes.md:156](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:156), [server.mjs:3087](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3087), [server.mjs:4925](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4925) — Specify durable recovery and deduplication across the queue-write boundary and retention period, with failure and restart tests.
- [Wiring] Step 6 uses `at` for the response and `notesSent` without defining how to obtain it. `addEvents()` creates `at` internally and returns no value, so the planned route cannot return the event’s timestamp as specified. — [.plans/20261208-105044-conductor-chat-notes.md:156](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:156), [server.mjs:3091](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3091) — Specify one timestamp owner and pass or return the exact timestamp used for the queued event.
- [Identity] The draft key assumes each chat item has a unique message ID, but `assistantItems()` creates one item per text block and assigns each the same `j.message.id`. Two text blocks in one message can each produce `<mid>#0`, causing one draft to appear sent or suppressing its send. — [server.mjs:5160](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:5160), [.plans/20261208-105044-conductor-chat-notes.md:161](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:161) — Include a stable text-block identity or count drafts across the whole message, and test multiple text blocks sharing a message ID.
- [Security] The plan labels every accepted request as an owner instruction while the endpoint has no caller identity, and it acknowledges that a plan chat with a permissive repository rule can call dashboard routes. Thus the stated guarantee that only an owner click can send a note is not enforced; an AI can submit an instruction attributed to the owner. — [.plans/20261208-105044-conductor-chat-notes.md:76](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:76), [.plans/20261208-105044-conductor-chat-notes.md:80](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:80) — Specify an enforceable owner-approval boundary, or seek the owner’s decision on the weaker trust guarantee before treating the event as an owner instruction.

### Non-blocking concerns

- [Verification] The two `grep` checks succeed when only one named occurrence is present, so they do not prove all required documentation and template changes. — [.plans/20261208-105044-conductor-chat-notes.md:216](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:216) — Use checks that fail for each required location.

### Edge cases the plan should address

- A queued event followed by a chat-file write failure or process restart — a retry must not duplicate the instruction.
- More than 50 sent drafts, then a retry of an older draft — retention must match the promised deduplication behavior.
- Multiple assistant text blocks with the same message ID — each draft needs a distinct, stable key.
- A paused conductor receives a long batch with limited remaining room — [batchText()](/Users/gorantubic/Workspace/claude-config/apps/dashboard/conductor.mjs:224) can truncate its first event; verify that the full note remains available before promising the conductor receives all 500 characters.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261208-105044-conductor-chat-notes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify durable recovery and deduplication when the queue append succeeds but the chat-file write fails or the process restarts. Resolve the 50-key retention conflict with the promise that a sent draft is sent once, and add failure, retry and restart tests. (evidence: .plans/20261208-105044-conductor-chat-notes.md:55, .plans/20261208-105044-conductor-chat-notes.md:156, apps/dashboard/server.mjs:3087, apps/dashboard/server.mjs:4925)
2. Define one owner for the event timestamp and specify how conductorTell obtains the exact timestamp used in the queued event for notesSent and the response. (evidence: .plans/20261208-105044-conductor-chat-notes.md:156, apps/dashboard/server.mjs:3091)
3. Make draft keys unique and stable across multiple text blocks with the same assistant message ID, and add a test for that case. (evidence: apps/dashboard/server.mjs:5160, .plans/20261208-105044-conductor-chat-notes.md:161)
4. Specify an enforceable owner-approval boundary for notes attributed to the owner, or ask the owner to decide whether to accept the weaker trust guarantee before treating the event as an owner instruction. (evidence: .plans/20261208-105044-conductor-chat-notes.md:76, .plans/20261208-105044-conductor-chat-notes.md:80)

SHOULD FIX:
1. Make verification fail when any required documentation or template occurrence is missing, rather than relying on a grep that can succeed on another occurrence. (evidence: .plans/20261208-105044-conductor-chat-notes.md:216)

ADD THESE EDGE CASES:
- A queue append succeeds, then the chat-file write fails or the server restarts before recording the sent key.
- An older draft is retried after more than 50 other drafts were sent.
- Multiple assistant text blocks share one message ID and each contains a draft.
- A long note is the first event in a batch with limited remaining room; ensure its full text remains available to the conductor. (evidence: apps/dashboard/conductor.mjs:224)

Do not change anything the validation did not flag.
```