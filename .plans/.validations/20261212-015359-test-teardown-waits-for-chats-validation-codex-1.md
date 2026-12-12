## Plan validation (codex): 20261212-015359-test-teardown-waits-for-chats.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Project rules] The plan says no restart is needed, but it changes files under `apps/dashboard/features/` — [AGENTS.md:9](/Users/gorantubic/Workspace/claude-config/AGENTS.md:9), [plan:37](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015359-test-teardown-waits-for-chats.md:37) — the restart rule applies to changes anywhere in that directory. Require `npm run restart` after the change lands in the main checkout, and list it under Open items for a worktree run.
- [Correctness] The plan treats any socket close or error as proof that the child ended — [chat-relay.mjs:74](/Users/gorantubic/Workspace/claude-config/apps/dashboard/chat-relay.mjs:74), [plan:33](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015359-test-teardown-waits-for-chats.md:33) — a newer connection replaces the current client while the child remains alive. That can return early and leave the teardown race in place. Distinguish an observed `x` frame or a confirmed absent relay from a premature disconnect, and specify bounded retry or another reliable completion check.
- [Integration] The proposed three-second limit applies separately to each relay, while `cleanupTest()` processes them sequentially inside a ten-second `until()` — [conductor-helpers.mjs:375](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/conductor/conductor-helpers.mjs:375), [plan:73](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015359-test-teardown-waits-for-chats.md:73) — several slow relays can exhaust the outer deadline before cleanup can verify they are gone. Specify how cleanup handles multiple slow relays within a consistent deadline, and test that case.

### Non-blocking concerns

- [Test reliability] The real-relay tests do not specify waiting for the socket and child signal handlers to be ready before calling `endRelay()` — [plan:88](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015359-test-teardown-waits-for-chats.md:88), [chat-relay.mjs:98](/Users/gorantubic/Workspace/claude-config/apps/dashboard/chat-relay.mjs:98). Add an explicit readiness handshake and cleanup for failures before the PID is returned.
- [Accuracy] The breaking-changes section says the conductor helper waits up to five seconds, but its proposed call uses three seconds — [plan:73](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015359-test-teardown-waits-for-chats.md:73), [plan:81](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015359-test-teardown-waits-for-chats.md:81). Make the description consistent with the final design.

### Edge cases the plan should address

- A second client replaces the teardown connection before the child exits; teardown must not report a confirmed end.
- Several relays exit slowly or ignore SIGTERM; cleanup must remain bounded and account for each relay.
- A relay or child has not finished starting when the test sends SIGTERM; the test must wait for readiness and clean up on failure.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [ ] Restart after dashboard changes respected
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
Update the plan at .plans/20261212-015359-test-teardown-waits-for-chats.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require npm run restart after the feature-helper changes land in the main checkout; for a worktree run, list the restart under Open items. Remove the claim that test helpers under features/ are exempt. (evidence: AGENTS.md:9; .plans/20261212-015359-test-teardown-waits-for-chats.md:37)
2. Do not treat every socket close or error as proof that the child ended. Specify how endRelay distinguishes an x frame or confirmed absent relay from a premature disconnect, and how it retries or otherwise checks completion within a bound. Add a test for a replacement connection. (evidence: apps/dashboard/chat-relay.mjs:74; .plans/20261212-015359-test-teardown-waits-for-chats.md:33)
3. Specify how cleanupTest handles multiple slow relays without sequential per-relay waits exhausting its outer deadline before verification. Add a test with multiple slow relays. (evidence: apps/dashboard/features/conductor/conductor-helpers.mjs:375; .plans/20261212-015359-test-teardown-waits-for-chats.md:73)

SHOULD FIX:
1. Add a socket and child readiness handshake to the real-relay tests, and ensure failures before the PID is returned clean up spawned processes. (evidence: .plans/20261212-015359-test-teardown-waits-for-chats.md:88; apps/dashboard/chat-relay.mjs:98)
2. Make the stated conductor timeout consistent with the final implementation. (evidence: .plans/20261212-015359-test-teardown-waits-for-chats.md:73; .plans/20261212-015359-test-teardown-waits-for-chats.md:81)

ADD THESE EDGE CASES:
- A second client replaces the teardown connection before the child exits.
- Several relays exit slowly or ignore SIGTERM.
- The relay or child is not ready when the test attempts to send SIGTERM.

Do not change anything the validation did not flag.
```