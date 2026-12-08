## Plan validation (codex): 20261208-105044-conductor-chat-notes.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] Step 7 identifies an upgrade chat by checking whether `planSessions(proj, slug).addDirs` is empty, but ordinary plan sessions return no `addDirs` property. A direct `.length` check would throw when starting the plan chats this feature targets. Upgrade sessions can also return an empty array when their worktree is absent, so emptiness does not reliably identify them. — [server.mjs:4996](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4996), [server.mjs:5554](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:5554), [plan:136](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:136) — Use an explicit upgrade-session check, reuse the session data already obtained by `chatStart()`, and test both an ordinary session without `addDirs` and an upgrade session without a worktree.

- [Queue failure] When the queue append fails, `addEvents()` catches the error and still writes the project event log. The proposed route then returns 500 and says a retry is safe, but each retry writes another `chat-note` to `events.jsonl` even though none reached the conductor. — [server.mjs:3087](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3087), [plan:135](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:135) — Define and implement the failed-queue behavior so a retry does not create duplicate logged notes; add a queue-write-failure test.

- [Template discrepancy] Step 9 says the dashboard sends top-level lines of `## Needs you` and `## Diagnosis` as open items, while Step 1 classifies `Needs you` as questions and excludes solved or resolved diagnoses. The resulting template would give every upgraded project an inaccurate report contract. — [plan:130](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:130), [plan:138](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:138) — Make the template wording match the specified parser and its exclusions.

### Non-blocking concerns

- [Verification] The browser-test setup requires a throwaway dashboard and a real Claude session, but does not state the dashboard identity check required before the test writes or clicks. — [apps/dashboard/AGENTS.md](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md), [plan:177](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:177) — Add the `/api/state` project-root check to the test setup.
- [Verification] The real Claude permission behavior cannot be established by this read-only review; the fake harness checks arguments only. — [plan:164](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:164) — Retain the real-session browser test and record its result.

### Edge cases the plan should address

- A queue append succeeds but the HTTP response is lost — a caller retry can enqueue the same note again; document the at-least-once behavior or add an idempotency mechanism.
- An upgrade session has no existing worktree — it must still be excluded from the plan-chat rule.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261208-105044-conductor-chat-notes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the addDirs-emptiness test with an explicit upgrade-session check, reuse the session data already obtained by chatStart(), and test both an ordinary session without addDirs and an upgrade session without a worktree. Ordinary planSessions results omit addDirs, and an upgrade can return an empty array. (evidence: apps/dashboard/server.mjs:4996, apps/dashboard/server.mjs:5554, .plans/20261208-105044-conductor-chat-notes.md:136)
2. Define and implement queue-write-failure behavior that does not append duplicate chat-note entries to events.jsonl on retries; add a test for a failed queue append. addEvents currently catches that failure and continues to the event-log write. (evidence: apps/dashboard/server.mjs:3087, .plans/20261208-105044-conductor-chat-notes.md:135)
3. Correct the template text to match the parser: Needs you list lines are questions, and solved or resolved Diagnosis sections are excluded. (evidence: .plans/20261208-105044-conductor-chat-notes.md:130, .plans/20261208-105044-conductor-chat-notes.md:138)

SHOULD FIX:
1. Add the required /api/state project-root identity check before the browser test writes or clicks on the throwaway dashboard. (evidence: apps/dashboard/AGENTS.md, .plans/20261208-105044-conductor-chat-notes.md:177)
2. Retain the real Claude session test and record whether the permission rule and system prompt work; the fake harness only checks arguments. (evidence: .plans/20261208-105044-conductor-chat-notes.md:164)

ADD THESE EDGE CASES:
- A queue append succeeds but the HTTP response is lost: document that a retry can enqueue the note again, or specify an idempotency mechanism.
- An upgrade session has no existing worktree and must still be excluded from the plan-chat rule.

Do not change anything the validation did not flag.
```