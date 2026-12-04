## Plan validation (codex): 20261203-205827-conductor-go.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The merge-parent guard checks chat activity before awaiting `pipelineLive()`, then sends the message without reserving the chat. Two requests can both pass the idle check and send `/merge-parent` twice to the same chat. The plan’s proposed sequence is at [.plans/20261203-205827-conductor-go.md:67](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:67); `chatMessage()` sends and marks the chat busy only later at [apps/dashboard/server.mjs:5583](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:5583). Add a per-plan reservation held across the asynchronous guards and send, with release on every outcome, and test simultaneous requests.
- [Correctness] The merge-parent guard dereferences `ch.busy`, `ch.waits`, and `ch.bg` even when no chat exists. `chats.get()` can return undefined, and `chatMessage()` explicitly handles that case by starting a chat ([apps/dashboard/server.mjs:5537](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:5537)). Make the guard null-safe and test sending when the plan has no open chat.
- [Signature] D7 requires each Git failure log to include an exit code, but the specified existing `gitIn()` helper returns only `ok`, `out`, and `err` ([apps/dashboard/server.mjs:2774](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2774)). Extend its result safely, or specify another way to obtain the exit code, and update its affected consumers and tests.

### Non-blocking concerns

- [Verification] The plan treats the model’s interpretation and persistence of a go as unverified until an owner exercise after merge ([.plans/20261203-205827-conductor-go.md:210](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:210)). Keep that limitation visible in the run report and record the result of the proposed real-go check.
- [Coverage] The shared push/pull lock has no test of a pull overlapping a push ([.plans/20261203-205827-conductor-go.md:215](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:215)). Add a deterministic test of both acquisition orders if the lock can be isolated for testing.

### Edge cases the plan should address

- Two merge-parent requests for the same idle plan arrive together — only one should send a message.
- A merge-parent request targets a plan whose chat has never been opened — it should start the chat and send once.
- A Git command fails without a numeric exit code, such as a timeout or spawn failure — the fixed log should still report a safe, useful outcome.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261203-205827-conductor-go.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Reserve a plan while merge-parent performs its asynchronous guards and sends its message, release the reservation on every outcome, and test simultaneous requests so only one message is sent. The proposed idle check precedes an await, while chatMessage marks the chat busy only at send time. (evidence: .plans/20261203-205827-conductor-go.md:67; apps/dashboard/server.mjs:5583)
2. Make the merge-parent chat activity guard handle a missing chat and test that it starts a chat and sends once. (evidence: .plans/20261203-205827-conductor-go.md:67; apps/dashboard/server.mjs:5537)
3. Specify how Git exit codes reach the fixed failure logs: extend gitIn's result safely or use another explicit mechanism, and account for its consumers and tests. (evidence: .plans/20261203-205827-conductor-go.md:57; apps/dashboard/server.mjs:2774)

SHOULD FIX:
1. Keep the unverified real-model go behavior visible in the run report and record the outcome of the proposed owner check. (evidence: .plans/20261203-205827-conductor-go.md:210)
2. Add a deterministic test for both push/pull lock acquisition orders if the lock can be isolated for testing. (evidence: .plans/20261203-205827-conductor-go.md:215)

ADD THESE EDGE CASES:
- Two merge-parent requests arrive together for the same idle plan.
- A merge-parent request targets a plan with no open chat.
- A Git command times out or fails to spawn and has no numeric exit code.

Do not change anything the validation did not flag.
```