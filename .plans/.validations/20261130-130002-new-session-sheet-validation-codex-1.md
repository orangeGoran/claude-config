## Plan validation (codex): 20261130-130002-new-session-sheet.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The archive guard checks only `ch.busy`, although the proposed state treats background tasks as active work. A chat with `busy === false` and a nonempty `bg` can be archived while its agent still works. — [plan:132](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:132), [plan:134](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:134), [server.mjs:3235](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3235) — Refuse archive while either the turn or background tasks are active, and test that case.
- [Integration] The launch step closes the sheet and calls `afterLaunch()` and `openSession()` without conditioning those actions on a successful response. A rejected launch can appear to have started. — [plan:143](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:143), [server.mjs:4725](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4725) — Specify response handling for both launcher routes: retain the sheet and show the error on failure; perform success actions only on success.
- [Concurrency] `await refresh()` does not ensure the new chat is in page state: `refresh()` returns immediately when another refresh is in progress. Opening the new key can therefore race the state update and fail to open the chat. — [plan:143](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:143), [app.js:4778](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4778) — Await a refresh that includes the newly created chat before opening it, and test an overlapping refresh.
- [Data access] The 50-chat archive cap makes older archived chats impossible to find or unarchive through the specified interface, despite the stated archive-and-search behavior. — [plan:43](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:43), [plan:132](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:132), [plan:141](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:141) — Provide a searchable or paginated path to all archived chats and test recovery beyond the cap.

### Non-blocking concerns

- [Verification] The dependent `appStatus()` implementation is planned, not present in this checkout. Its final wiring and tests cannot be verified until its prerequisite merges. — [plan:28](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:28) — Recheck the merged implementation and extend its behavior tests for project chats.
- [Error handling] The new file-write and send failure paths should identify the existing outer error handler and specify safe error responses and redacted logging, including cleanup if the send throws. — [plan:133](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:133), [server.mjs:4769](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4769).
- [Verification] The browser test requires the owner’s real Claude login and an installed Shipyard app; those flows cannot be verified by this read-only review. — [plan:199](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:199) — Record the manual results during implementation.

### Edge cases the plan should address

- Background tasks remain active after the main turn ends — archiving must not hide a working agent.
- A refresh is already in flight when a chat is created — the new tab must still open.
- A launch is rejected or its request fails — keep the sheet open and show the failure.
- More than 50 archived chats exist — older chats must remain discoverable and recoverable.
- Creation or sending throws after the file is reserved — cleanup and safe error reporting need an explicit owner.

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
Update the plan at .plans/20261130-130002-new-session-sheet.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Refuse chat archive while the turn is busy or background tasks remain active, and add a test for the background-task case. (evidence: .plans/20261130-130002-new-session-sheet.md:132, .plans/20261130-130002-new-session-sheet.md:134, apps/dashboard/server.mjs:3235)
2. Specify response handling for both launch routes: keep the sheet open and show errors on failure; close it and run the success actions only after a successful response. Add failure coverage. (evidence: .plans/20261130-130002-new-session-sheet.md:143, apps/dashboard/server.mjs:4725)
3. Ensure chat creation awaits a refresh that contains the new chat even when another refresh is already in flight, and test that overlap. (evidence: .plans/20261130-130002-new-session-sheet.md:143, apps/dashboard/page/app.js:4778)
4. Provide a searchable or paginated way to find and unarchive every archived chat, including those beyond the 50 returned in state, and test recovery beyond the cap. (evidence: .plans/20261130-130002-new-session-sheet.md:43, .plans/20261130-130002-new-session-sheet.md:132)

SHOULD FIX:
1. Recheck the merged prerequisite's appStatus implementation and extend its behavior tests for project chats. (evidence: .plans/20261130-130002-new-session-sheet.md:28)
2. Specify the outer error handler, safe responses and redacted logging for creation failures, including cleanup when sending throws. (evidence: .plans/20261130-130002-new-session-sheet.md:133, apps/dashboard/server.mjs:4769)
3. Record manual browser and Shipyard verification results during implementation. (evidence: .plans/20261130-130002-new-session-sheet.md:199)

ADD THESE EDGE CASES:
- Background tasks continue after the main turn ends.
- Chat creation overlaps an existing state refresh.
- A launch is rejected or its request fails.
- More than 50 archived chats exist.
- Creation or sending throws after the chat file is reserved.

Do not change anything the validation did not flag.
```