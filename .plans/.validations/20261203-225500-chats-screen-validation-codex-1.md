## Plan validation (codex): 20261203-225500-chats-screen.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] The plan removes `#newBtn` but does not remove or replace its existing event binding — `apps/dashboard/page/app.js:7923` — calling `addEventListener` on the missing element would stop page initialization. Explicitly remove the binding when adding the new screen handlers.
- [Navigation] Adding `screen` and `chat` to `want` does not update `syncUrl()`’s equality and history decisions — `apps/dashboard/page/app.js:1135` — a screen or chat change alone can return without updating the URL, and Back and Forward cannot restore it. Include both fields in the equality and push decisions, and test screen and chat changes through Back and Forward.
- [Refresh] The plan refreshes the Chats list but does not refresh the open chat header or sprint page — `.plans/20261203-225500-chats-screen.md:119` — an owner message, conductor state, sprint progress or ticket links can stay stale while the list changes. Specify a refresh of the selected detail on changed state, while preserving chat drafts and text selection, and test it.
- [Restart rule] The restart instruction omits the condition that live chats must be running under the relay — `.plans/20261203-225500-chats-screen.md:44` — the report could instruct an unsafe restart. State that `npm run restart` runs only when `pgrep -fl chat-relay.mjs` shows the live chats run under the relay.

### Non-blocking concerns

- [Verification] The browser-test setup puts `--port` after the `ask` arguments, while the documented CLI syntax puts it before the command — `apps/dashboard/dash.mjs:15` — correct the example and specify the required `propose-sprint` arguments.
- [Consumers] `fullState()` also feeds the sprint watcher, and `state-load.mjs` compares serialized answers rather than ignoring an additive field — `apps/dashboard/server.mjs:4094`, `apps/dashboard/state-load.mjs:115` — record these consumers and assess the extra sprint-state work and comparison behavior.
- [Verification] The read-only review could not establish that the browser scenarios or the changed implementation pass. Run the planned browser scenarios and verification commands during implementation.

### Edge cases the plan should address

- A selected chat or sprint disappears, is archived, or leaves the project picker’s scope — define the selection and detail fallback.
- Search or state filters hide an asking row — keep the header count based on the picker, independent of list filters.
- A conductor has both an owner message and a permission card — count that conductor once.
- A saved project-chat tab is restored before state has loaded — remove it after the chat can be identified without discarding unknown plan tabs.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [ ] Restart after dashboard changes respected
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
Update the plan at .plans/20261203-225500-chats-screen.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the existing #newBtn event binding when the button is replaced, and verify page initialization and the new-session controls (evidence: apps/dashboard/page/app.js:7923).
2. Update syncUrl() equality and history push decisions for both screen and chat, and test screen and chat changes through Back and Forward (evidence: apps/dashboard/page/app.js:1135).
3. Refresh the selected chat header or sprint detail when state changes, while preserving drafts and text selection; test changes to an owner message and sprint progress (evidence: .plans/20261203-225500-chats-screen.md:119).
4. State that npm run restart is conditional on pgrep showing that live chats run under the relay (evidence: .plans/20261203-225500-chats-screen.md:44; AGENTS.md:9).

SHOULD FIX:
1. Put --port before the dash.mjs command in the browser-test example and specify the required propose-sprint arguments (evidence: apps/dashboard/dash.mjs:15).
2. Record the sprint watcher and state-load comparison as fullState() consumers, and assess the added sprint-state work and comparison behavior (evidence: apps/dashboard/server.mjs:4094; apps/dashboard/state-load.mjs:115).

ADD THESE EDGE CASES:
- A selected chat or sprint disappears, is archived, or leaves the project pick.
- List search or state filters hide an asking row, while header counts still follow the picker.
- A conductor has both an owner message and a permission card and counts once.
- A saved project-chat tab is restored before state has loaded.

Do not change anything the validation did not flag.
```