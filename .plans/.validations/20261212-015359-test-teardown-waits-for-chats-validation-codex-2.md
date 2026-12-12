## Plan validation (codex): 20261212-015359-test-teardown-waits-for-chats.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Race condition] `endRelay()` treats a missing socket or `ECONNREFUSED` as proof that the chat ended, but the dashboard writes chat metadata and starts the detached relay before its socket is listening. Cleanup can therefore resolve successfully while a newly started relay and its child are still running — `apps/dashboard/features/chat/routes.mjs:104`, `apps/dashboard/chat-relay.mjs:98`, `.plans/20261212-015359-test-teardown-waits-for-chats.md:37` — distinguish a relay that has not started yet from one known to have ended, retain a bounded wait, and test cleanup during relay startup.
- [Breaking change] The proposed `stopServer()` guard omits the existing null-child case, although `cleanup()` calls `stop(activeServer)` and the existing helper explicitly accepts a missing child — `apps/dashboard/test/dashboard-helpers.mjs:253`, `apps/dashboard/test/dashboard-helpers.mjs:304`, `.plans/20261212-015359-test-teardown-waits-for-chats.md:36` — preserve the null guard and test cleanup when server setup did not complete.
- [Process handling] The process-table filter `pgid !== pid` does not establish that a child belongs to the server’s process group; it also selects a child in another process group that it does not lead. The plan promises to preserve processes outside the server’s group but can kill one — `.plans/20261212-015359-test-teardown-waits-for-chats.md:19`, `.plans/20261212-015359-test-teardown-waits-for-chats.md:36` — obtain the server’s actual process group and compare child group IDs with it; cover a child in a different group.
- [Race condition] The prescribed `SIGSTOP` followed immediately by one process-table snapshot does not wait for the server to enter the stopped state. The server can start a child between the snapshot and delivery of the stop signal, leaving that writer alive after teardown — `.plans/20261212-015359-test-teardown-waits-for-chats.md:36` — specify how to confirm the server is stopped before enumerating children, and cover the exit and signal-error races without leaving the server stopped.

### Non-blocking concerns

- [Verification] The ticket’s exact writer is not verified because the failure log is unavailable, as the plan acknowledges — `.plans/20261212-015359-test-teardown-waits-for-chats.md:11` — retain that qualification in the implementation report and assess the fix with the planned tests.
- [Test portability] An immediate `process.kill(normalPid, 0)` assertion may observe an exited child that has not yet been reaped — `.plans/20261212-015359-test-teardown-waits-for-chats.md:97` — use a bounded wait or another observable that distinguishes a running writer from an exited process.

### Edge cases the plan should address

- A relay socket appears after cleanup first checks it — its child must still receive the kill request.
- The server exits between the initial state check and `SIGSTOP` — cleanup must finish without throwing or waiting forever.
- A server child belongs to a different process group without being its leader — teardown must preserve it.
- A child survives briefly as a zombie after being killed — the test must not mistake that state for a running writer.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-015359-test-teardown-waits-for-chats.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change relay cleanup to distinguish a relay that is still starting from one known to have ended. Keep a bounded wait and add a test where cleanup begins before the socket is listening. Metadata is written and the relay is spawned before it listens, so ENOENT or ECONNREFUSED alone can be premature (evidence: apps/dashboard/features/chat/routes.mjs:104, apps/dashboard/chat-relay.mjs:98, .plans/20261212-015359-test-teardown-waits-for-chats.md:37).
2. Preserve the existing no-op for a missing server child in stopServer(), and test cleanup when server setup did not complete (evidence: apps/dashboard/test/dashboard-helpers.mjs:253, apps/dashboard/test/dashboard-helpers.mjs:304, .plans/20261212-015359-test-teardown-waits-for-chats.md:36).
3. Compare each child’s process group with the server’s actual process group instead of using pgid !== pid. Add a test for a child in a different group that is not its leader (evidence: .plans/20261212-015359-test-teardown-waits-for-chats.md:19, .plans/20261212-015359-test-teardown-waits-for-chats.md:36).
4. Specify how stopServer() confirms the server is stopped before taking the process snapshot, and handle server exit and signal errors without leaving it stopped or waiting forever. Add tests for these races (evidence: .plans/20261212-015359-test-teardown-waits-for-chats.md:36).

SHOULD FIX:
1. Keep the qualification that the failed run’s exact writer is unverified in the implementation report (evidence: .plans/20261212-015359-test-teardown-waits-for-chats.md:11).
2. Replace the immediate process.kill(normalPid, 0) assertion with a bounded or state-aware check that does not treat an unreaped exited child as a running writer (evidence: .plans/20261212-015359-test-teardown-waits-for-chats.md:97).

ADD THESE EDGE CASES:
- A relay socket appears after cleanup first checks it.
- The server exits between the initial state check and SIGSTOP.
- A server child belongs to a different process group without being its leader.
- A killed child remains briefly as a zombie before it is reaped.

Do not change anything the validation did not flag.
```