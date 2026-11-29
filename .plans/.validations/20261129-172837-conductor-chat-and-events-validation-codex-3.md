## Plan validation (codex): 20261129-172837-conductor-chat-and-events.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data loss] Queueing before `events.jsonl` does not give at-least-once delivery from the watcher: `watchProject()` saves the new PR state before calling `addEvents()`, and saves other watcher state before its final `addEvents()` call. A crash or queue write failure in either gap can permanently suppress the event on the next tick. — [server.mjs:2420](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2420), [server.mjs:2528](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2528) — Specify a durable event handoff that preserves the existing safeguards against repeated pulls and launches, with crash tests covering state persistence through queue insertion.
- [Delivery] The plan treats the first `result` after a batch is sent as the batch’s acknowledgment, but the existing chat code explicitly allows an owner message sent during a turn to receive a separate result. A late owner turn can therefore produce the first result after the idle check; acknowledging it can delete an unread batch. — [server.mjs:3402](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3402), [plan:32](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:32) — Define a way to associate the acknowledgment with the batch’s actual turn, and test separate results and delayed output.
- [Wiring and concurrency] `chatMessage()` is asynchronous, but step 13 checks its return and assigns `carrying` as though the call were synchronous. Awaiting it without additional coordination also leaves a window for a result or process exit before `carrying` is installed. — [server.mjs:3526](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3526), [plan:134](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:134) — Specify an atomic send and ownership handoff that handles asynchronous success, failure, immediate result and immediate exit.
- [Ownership] The plan fences sends on a secondary dashboard, but permits that dashboard to call the other group chat mutation routes. `chatReattach()` currently connects to relay metadata from its own port, while chat state is shared on disk; a secondary dashboard can change the shared session or mode while the watcher owner is delivering. — [server.mjs:2929](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2929), [server.mjs:4022](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4022), [plan:56](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:56) — Define and enforce ownership for all group chat mutations and shared chat-state writes, including switch changes, and test concurrent requests across dashboards.
- [Security and permissions] The plan asserts that `acceptEdits` confines automatic edits to the group folder and relies on that assertion to describe what the conductor can change. The repository shows the mode and settings passed to Claude, but does not establish that boundary; the plan itself says its fake cannot verify it. — [server.mjs:3474](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3474), [plan:30](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:30) — Treat the boundary as unverified, obtain evidence from the real CLI before relying on it, and specify a safe permission design if it does not hold. Also account for the owner’s existing allow rules.

### Non-blocking concerns

- [Reference implementation] The plan says all messages sent during a running turn share one result, while the existing lifecycle explicitly says they may have separate results. — [server.mjs:3402](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3402) — Correct D12 and the corresponding test assumptions.
- [Verification] The real CLI permission behavior and real notes turn cannot be verified by this read-only review. — [plan:185](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172837-conductor-chat-and-events.md:185) — Record the real CLI version, observed permissions and result in the run report.

### Edge cases the plan should address

- A watcher loses its lock between the two writes of a queue move, or while an old chat produces a result — the new owner must recover the batch without an unfenced write.
- The switch changes off and back on while a batch or notes turn is in flight — an old result must not acknowledge or alter the new delivery state.
- A group has enough projects, or a dashboard path is long enough, to make the intro exceed the assumed size — the first message must remain within the input limit.
- A user forks, starts a new session or stops the chat during a carried batch — the batch must have one clear owner and be recovered once.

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
- [x] “How to verify” commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-172837-conductor-chat-and-events.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify a durable watcher-to-queue handoff that survives a crash or write failure after watcher state is saved, while preserving the safeguards against repeated pulls and launches. Add crash tests for the complete handoff. (evidence: apps/dashboard/server.mjs:2420, apps/dashboard/server.mjs:2528)
2. Associate each acknowledgment with the delivered batch's actual turn; do not acknowledge the first unrelated result. Test delayed output and owner messages that receive separate results. (evidence: apps/dashboard/server.mjs:3402, .plans/20261129-172837-conductor-chat-and-events.md:32)
3. Specify an atomic asynchronous send and carrying handoff, including immediate result, immediate process exit, send failure and chat replacement. (evidence: apps/dashboard/server.mjs:3526, .plans/20261129-172837-conductor-chat-and-events.md:134)
4. Define and enforce watcher ownership for every group chat mutation and shared chat-state write, including switch changes. Test concurrent requests from two dashboards. (evidence: apps/dashboard/server.mjs:2929, apps/dashboard/server.mjs:4022, .plans/20261129-172837-conductor-chat-and-events.md:56)
5. Treat the claimed acceptEdits filesystem boundary as unverified. Obtain evidence from the real CLI before relying on it, account for existing owner allow rules, and specify a safe permission design if the boundary does not hold. (evidence: apps/dashboard/server.mjs:3474, .plans/20261129-172837-conductor-chat-and-events.md:30)

SHOULD FIX:
1. Correct D12 and its tests to account for messages in a running turn that may produce separate results. (evidence: apps/dashboard/server.mjs:3402)
2. Record the real CLI version, observed permissions and notes-turn result in the run report. (evidence: .plans/20261129-172837-conductor-chat-and-events.md:185)

ADD THESE EDGE CASES:
- Lock loss during a queue move or while an old chat produces a result.
- Turning the switch off and back on while a batch or notes turn is in flight.
- An intro that exceeds its assumed size because of many projects or a long dashboard path.
- Fork, new-session and Stop requests during a carried batch.

Do not change anything the validation did not flag.
```