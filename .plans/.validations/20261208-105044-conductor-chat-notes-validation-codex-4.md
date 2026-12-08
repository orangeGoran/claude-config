## Plan validation (codex): 20261208-105044-conductor-chat-notes.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Rendering] The draft-box condition says `it.bi` must be set, but the first text block has index `0` — [plan:162](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:162), [plan:181](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:181). A truthiness check would hide drafts in the usual first text block. Require an explicit integer or null check and test index zero.
- [Data integrity] After Send, the page deletes the edited draft and repaints from the original draft text; `notesSent` stores only the time — [plan:163](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:163), [plan:165](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:165). The read-only box can therefore show text different from what the owner sent, including after reload. Persist and display the sent text with its timestamp, and test an edited draft through reload.
- [Error handling] The Send handler has no specified rejection handling for `fetch()` — [plan:165](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:165); `answer()` only handles a response after `fetch()` succeeds — [app.js:4091](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4091). A network failure can leave Send disabled without an error. Catch the rejection, preserve the edit, show an error and re-enable Send; test retry after a lost response.

### Non-blocking concerns

- [Documentation] The planned event-table wording says the brief is present only when the outcome changes, but D8 also sends it when status changes to `PR OPEN` with the same outcome — [plan:169](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:169). Make the documentation match D8.
- [Verification] The browser-test fixture names one draft, but its steps require a second draft after the conductor is turned off — [plan:210](/Users/gorantubic/Workspace/claude-config/.plans/20261208-105044-conductor-chat-notes.md:210). Specify two drafts in the fixture.

### Edge cases the plan should address

- A first text block with `bi: 0` — it must render a sendable draft.
- An edited draft after Send, state repaint and reload — the displayed text must match the queued text.
- A failed request or lost response — the owner must retain the edit and be able to retry without creating an extra event.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261208-105044-conductor-chat-notes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require an explicit integer or null check for the text-block index so bi: 0 renders a draft box, and add a test for the first text block. (evidence: .plans/20261208-105044-conductor-chat-notes.md:162 and :181)
2. Persist the actual sent text with its timestamp and show it in the read-only box after Send, repaint and reload. Test an edited draft through reload. (evidence: .plans/20261208-105044-conductor-chat-notes.md:163 and :165)
3. Catch fetch rejection in the Send handler, retain the edited text, show an error and re-enable Send. Test retry after a failed request or lost response. (evidence: .plans/20261208-105044-conductor-chat-notes.md:165; apps/dashboard/page/app.js:4091)

SHOULD FIX:
1. Make the run-outcome documentation include the same-outcome transition to PR OPEN described by D8. (evidence: .plans/20261208-105044-conductor-chat-notes.md:169)
2. Specify two draft blocks in the browser-test fixture because the test sends a second draft. (evidence: .plans/20261208-105044-conductor-chat-notes.md:210)

ADD THESE EDGE CASES:
- A first text block with bi: 0 renders a sendable draft.
- An edited draft displays the queued text after Send, repaint and reload.
- A failed request or lost response preserves the edit and permits an idempotent retry.

Do not change anything the validation did not flag.
```