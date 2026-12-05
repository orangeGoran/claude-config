## Plan validation (codex): 20261205-203446-chat-subagent-steps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Paging] A background agent’s notification changes an already completed tool item, but the plan does not update the chat’s incremental history loading to retrieve that item. `chatLoadEnd()` normally requests from the end or the first unfinished tool; the background Agent row is already `done` — [app.js:1971](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:1971), [plan:92](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:92) — the page can retain stale `agent` and `subEnd` fields after a notification. Update the history refresh strategy for background Agent rows and test a notification arriving after later chat rows.
- [Error handling] The plan treats a file that disappears during a scan as an empty result, but passes the selected file to `readTranscript()` without covering its read. That function catches `statSync()` errors only; `openSync()` and `readSync()` can still throw if the file disappears or becomes unreadable — [server.mjs:5823](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:5823), [plan:95](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:95) — a normal file race can fail the request instead of returning the promised empty response. Specify handling for the complete read and test the race.

### Non-blocking concerns

- [Verification] The transcript format and lifecycle claims in the Context are observations of a real session and were not verified in this read-only review. The planned browser test with a real subagent would provide additional evidence — [plan:12](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:12), [plan:156](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:156).
- [Discovery] The required `git ls-files` command failed in this environment because Git could not create its temporary cache. A file search found the root, dashboard and changelog rules, which were read; checking the Git listing in an environment where it works would confirm no applicable untracked rule file was missed.

### Edge cases the plan should address

- A background notification arrives after other rows have been appended — the existing incremental history request can omit the changed Agent item.
- A selected subagent file disappears or becomes unreadable between its metadata check and transcript read — the route should return its documented empty result without an uncaught read error.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261205-203446-chat-subagent-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update the chat history refresh strategy so a background Agent item receives its changed agent and subEnd fields when a notification arrives after the tool result and later chat rows. Add a test for that sequence. The current incremental loader starts at the end or an unfinished tool, while the background Agent item is already done (evidence: apps/dashboard/page/app.js:1971; .plans/20261205-203446-chat-subagent-steps.md:92).
2. Handle errors across the selected subagent transcript’s complete read, including a file disappearing or becoming unreadable after its metadata check, and add a test for that race. Return the plan’s documented empty result instead of letting the read fail the request (evidence: apps/dashboard/server.mjs:5823; .plans/20261205-203446-chat-subagent-steps.md:95).

SHOULD FIX:
1. Record the result of the planned real-subagent browser test as evidence for the transcript format and lifecycle assumptions; those observations could not be verified in the read-only review (evidence: .plans/20261205-203446-chat-subagent-steps.md:12; .plans/20261205-203446-chat-subagent-steps.md:156).
2. Confirm the applicable AGENTS.md list with the prescribed git ls-files command in an environment where Git can create its temporary cache; the validation’s command failed (evidence: .codex/skills/validate-plan/SKILL.md, “How to work”, step 2).

ADD THESE EDGE CASES:
- A background notification arrives after later chat rows and updates an Agent item that is already marked done.
- A selected subagent file disappears or becomes unreadable between its metadata check and transcript read.

Do not change anything the validation did not flag.
```