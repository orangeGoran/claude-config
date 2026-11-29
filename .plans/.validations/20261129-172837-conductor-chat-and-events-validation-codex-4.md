## Plan validation (codex): 20261129-172837-conductor-chat-and-events.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data loss] Turning the conductor off and on between watcher ticks does not invalidate the carried batch. The settings route only saves settings and flags; cleanup happens later if delivery observes `off`. An old successful result can therefore acknowledge the batch after re-enabling, contrary to the specified test. A delivery awaiting context can also proceed after the switch is turned off. — [.plans/20261129-172837-conductor-chat-and-events.md:141](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:141), [.plans/20261129-172837-conductor-chat-and-events.md:143](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:143) — Define a durable disable generation or an owner-mediated transition that invalidates the carrier and rechecks settings after every await; test both races.
- [Security and data loss] The plan puts `fromConductor` and `carry` in the same body passed from the public chat route to `chatMessage()`. A caller can supply `carry: 'batch'`, causing its result to acknowledge and remove a real sending file, or suppress the owner-message pause reset. — [.plans/20261129-172837-conductor-chat-and-events.md:138](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:138), [apps/dashboard/server.mjs:4022](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4022) — Pass delivery metadata through a private argument or internal function, never from the HTTP body, and test forged fields.
- [Concurrency] Any dashboard may enable the conductor and write `paused` and `fails` to the shared chat state, even while the watcher-owning dashboard writes that same state. `saveChat()` rewrites the entire file, so concurrent updates can lose the session ID or other fields; fixed `.tmp` settings paths can also collide between dashboards. — [.plans/20261129-172837-conductor-chat-and-events.md:141](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:141), [apps/dashboard/server.mjs:2967](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2967) — Give shared chat-state changes one owner and define safe concurrent settings writes and merge semantics; test simultaneous requests across two dashboards.
- [Data safety] `ledgerNote()` reads and rewrites the entire ledger, while the existing edit action opens that same file for people to edit. A note concurrent with an editor save or another dashboard’s note can overwrite changes. — [.plans/20261129-172837-conductor-chat-and-events.md:141](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:141), [apps/dashboard/server.mjs:3982](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3982) — Specify conflict detection or another protocol that preserves concurrent edits, and test both concurrent notes and an external edit.
- [Project rule] The plan defers the new command’s `.claude/settings.json` permission to a later manual action, although the Commands rule requires it in the same change. — [.plans/20261129-172837-conductor-chat-and-events.md:154](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:154), [AGENTS.md:102](/Users/gorantubic/Workspace/claude-config/AGENTS.md:102) — Include both changes in the same change, or resolve the constraint before implementation.

### Non-blocking concerns

- [Verification] The real Claude permission rule and notes behavior cannot be verified by reading. The plan includes a real-CLI browser test; record its CLI version and result as specified. — [.plans/20261129-172837-conductor-chat-and-events.md:205](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:205)
- [Reference] The parent describes a read-only CLI, while this child adds `dash note`. Clarify the parent’s scope to reflect the write command. — [.plans/20261129-172836-conductor-parent.md:24](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172836-conductor-parent.md:24)

### Edge cases the plan should address

- A settings change while context refresh is pending, including off then on before the next watcher tick.
- A forged `carry` or `fromConductor` field in a normal chat request.
- Concurrent ledger edits and simultaneous settings changes from two dashboards.
- A watcher lock takeover while a delivery or settings transition is in progress.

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
1. Define a durable disable generation or owner-mediated transition that invalidates an in-flight carrier even if the switch goes off and on between ticks. Recheck settings after asynchronous context refresh and before sending. Add tests for both races. (evidence: .plans/20261129-172837-conductor-chat-and-events.md:141, .plans/20261129-172837-conductor-chat-and-events.md:143)
2. Keep fromConductor and carry out of the public request body. Pass delivery metadata through a private argument or internal function, and test forged fields on the chat route. (evidence: .plans/20261129-172837-conductor-chat-and-events.md:138, apps/dashboard/server.mjs:4022)
3. Give shared conductor chat-state changes one owner. Define safe concurrent settings writes and merge semantics across dashboards, and test simultaneous requests. (evidence: .plans/20261129-172837-conductor-chat-and-events.md:141, apps/dashboard/server.mjs:2967)
4. Protect ledger notes from overwriting concurrent notes and external editor saves, using conflict detection or another data-preserving protocol. Add tests for both cases. (evidence: .plans/20261129-172837-conductor-chat-and-events.md:141, apps/dashboard/server.mjs:3982)
5. Include the new command and its .claude/settings.json permission in the same change, or resolve the constraint before implementation. (evidence: .plans/20261129-172837-conductor-chat-and-events.md:154, AGENTS.md:102)

SHOULD FIX:
1. Clarify the parent plan's description of the CLI to account for dash note. (evidence: .plans/20261129-172836-conductor-parent.md:24)

ADD THESE EDGE CASES:
- Switch off and on while context refresh or a carried turn is in progress.
- Forged internal delivery fields in a normal chat request.
- Concurrent ledger edits and simultaneous settings changes from two dashboards.
- Watcher lock takeover during delivery or a settings transition.

Do not change anything the validation did not flag.
```