**Validation round:** 2

## Plan validation: 20261205-203446-chat-subagent-steps.md

**Verdict:** APPROVE WITH CHANGES

Note: `main` moved during this review (a merge landed; `server.mjs` line numbers shifted by about 430 lines). I re-read every function the plan names after the move. Their bodies are unchanged: `userItems()` server.mjs:5724, `assistantItems()` :5785, `transcriptLine()` :5799, `readTranscript()` :5821, `chatTranscript()` :5842, `itemsPage()` :5853, `chatImage()` :5872, `lastYouText()` :6458, `logLine()` :7447, the `/api/chat` GET block :7824-7841. The plan names symbols, not line numbers, so it stays correct.

### Blocking issues

None. The three round-1 blocking issues (run log `lg` without `subs`, the `async_launched` text check, Copy and images of nested rows) are fixed in steps 3, 6, 10 and 12, and I confirmed each fix against the code.

### Non-blocking concerns

- [Discrepancy / design] The meta file holds an exact link that the plan does not use. Context says the meta file is `{"agentType":…,"model":…,…}`. A real meta file of an `Agent` subagent also has `"toolUseId":"toolu_…"` (the id of the Agent call in the main transcript), and `"finished":true` at the end. In one session with 5 subagents, the 3 `Agent` subagents have `toolUseId`; the 2 forked-skill subagents do not. The `toolUseId` value is in the main transcript (`grep -c` on the tool id: 5 hits). — Suggestion: in step 6, link first by `meta.toolUseId === tool` (exact; also solves two calls with the same prompt), then by `toolUseResult.agentId` / `<task-id>`, and only then by the prompt. Add the fact to Context. The browser test must confirm that `toolUseId` is in the meta file while the agent still runs (not verified here: no running agent to look at).
- [Edge case / design] `running` for a background agent stays `true` for ever when its `<task-notification>` never lands (the session was stopped or closed while the agent ran). The open row then says `running…` and polls every 5 s for as long as it stays open. — Suggestion: treat `meta.finished === true` as ended too, or stop the page poll after N polls with no new rows; add one test.
- [CSS] Nested rows sit inside `details.ctool`, and `.ctool` sets `font: 11.5px ui-monospace` and `color: var(--dim)` (app.css:823). `.amsg` sets no font or colour (app.css:808, 810). So a nested agent text row inherits small dim monospace. — Suggestion: step 13 resets font and colour for `.csub .amsg` (and keeps `.csub` rows out of the `.ctool summary` nowrap rule where needed).
- [Page] `subPaint()` repaints `.csub` outside `chatItemHtml()`, so `CUR_ISSUES` is not set (app.js:2097-2099) and `#123` links in nested text differ from the first paint. The copy-code wrap of `.amsg.agent pre` runs only in `chatLoadEnd()` (app.js:2008-2015), so a repainted nested code block loses its Copy button. — Suggestion: step 11 sets `CUR_ISSUES` as `chatItemHtml()` does and runs the same `pre` wrap on the repainted `.csub`.
- [Page] Step 10 is ambiguous for a closed row with no cache: does the `<div class="csub" data-sub>` exist then? `subPaint()` repaints only that element, so when a closed row opens and the div is missing, the loaded rows do not show until the next chat repaint. — Suggestion: say that the div is always written for an item with `tid` (empty when closed and not cached).
- [Safety] `tid: b.id` (step 2) is not checked, but it goes into the HTML attribute `data-sub` and into a `.csub[data-sub="…"]` selector (steps 10, 11). — Suggestion: set `tid` only when `b.id` matches `/^[\w-]{1,100}$/` (the route regex of step 6), and use `escA()` in the attribute.
- [Server] `readTranscript()` returns `{ items: [] }` with no `tools` when `statSync` fails (server.mjs:5823). Step 6 then calls `t.tools.get(tool)` and throws; the handler's catch gives a 500 (server.mjs:8159-8160), not the planned 404. — Suggestion: `t.tools?.get(tool)`.
- [Server] Step 4 `subagentLine()` drops "the first `user` line whose `message.content` is a string" with a `t.seenPrompt` flag. If the first line is not such a line, a later string user line (a hand-back, a note) is dropped. Real files: the first line is a string `user` line in both kinds (a forked skill's first line also has `isMeta:true`). — Suggestion: drop it only when it is the first parsed message line of the file.
- [Verify] `grep -n "subagent" docs/plans-dashboard.md` already matches today (docs/plans-dashboard.md:463, "A subagent's report"), so it cannot fail. — Suggestion: grep for a phrase of the new sentence, for example `own steps`.
- [Wording] Hard rules and Browser test cite "rule 7 / 8 / 9 / 10 of `apps/dashboard/AGENTS.md`". Those are line numbers of the file (the rules are the 3rd to 6th bullets), and the file just got a new bullet. — Suggestion: name the rules by their titles ("Run the server test files one at a time", "A test dashboard proves it is its own before it writes", "A real claude under a throwaway HOME needs the keychain", "`page/app.js` holds no literal HTML comment mark").
- [Tests] The `raw()` helper is a `const` at dashboard.test.mjs:2116, after the existing chat tests (2009, 2032), and the test "archives a plan and puts it back" (2053) archives `demo-plan`. — Suggestion: put the new server tests next to the image test (before 2053) and check that `raw` is defined when they run, or put the 403 check in a test after line 2116.
- [Real data] Real transcripts hold the same `<task-notification>` 3 to 6 times (queued attachment and user line). Setting `subEnd` again is harmless; a test with the notification twice proves it.

### Edge cases the plan should address

- Background agent whose notification never comes (session stopped) — the row polls and says `running…` for ever.
- Two `Agent` calls with the same prompt while both run — the plan gives no link; `meta.toolUseId` would give the right one.
- The page's session and the server's `chatTranscript()` session differ for a moment (a tab switch) — the route gives 404 and the block shows "No steps found"; the next init load clears `c.subs`. Say that this is the expected result.
- A subagent that starts its own subagent (`spawnDepth` 2 in the meta file) writes a file in the same folder; it must not be linked to a main-chat Agent call by prompt.
- The same notification line twice in the transcript.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: only server.mjs and page/app.js)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (the docs grep cannot fail)

```
Update the plan at .plans/20261205-203446-chat-subagent-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Add to Context that an Agent subagent's meta file has "toolUseId" (the Agent call's tool_use id) and "finished"; forked-skill meta files have no toolUseId. In step 6, link first by meta.toolUseId === tool, then by agentId / task-id, then by prompt. Add a test, and a browser-test check that toolUseId is there while the agent runs. (evidence: a real subagents/agent-*.meta.json; server.mjs:5872 chatImage pattern)
2. Stop the endless "running…" of a background agent whose task-notification never comes: treat meta "finished": true as ended, or stop the page poll after a number of polls with no new rows. (evidence: plan step 6 "running = it.bg ? !it.subEnd : !it.done")
3. In step 13, reset font and colour for .csub .amsg: .ctool sets monospace 11.5px and var(--dim), and .amsg sets neither. (evidence: apps/dashboard/page/app.css:808, 810, 823)
4. In step 11, let subPaint() set CUR_ISSUES as chatItemHtml() does, and run the .amsg.agent pre copy-button wrap on the repainted .csub. (evidence: apps/dashboard/page/app.js:2097-2099, 2008-2015)
5. In step 10, say that the <div class="csub" data-sub> is always written for an item with tid (empty when the row is closed and not cached), so subPaint() has a target. (evidence: plan step 10)
6. In step 2, set tid only when b.id matches /^[\w-]{1,100}$/, and escape it with escA() in data-sub. (evidence: apps/dashboard/server.mjs:5790-5793)
7. In step 6, use t.tools?.get(tool): readTranscript() returns { items: [] } with no tools when stat fails, which gives a 500. (evidence: apps/dashboard/server.mjs:5823, 8159-8160)
8. In step 4, drop the prompt only when it is the first parsed message line, not "the first string user line" anywhere. (evidence: plan step 4)
9. Change the docs check in How to verify to a phrase of the new sentence (for example "own steps"); "subagent" already matches today. (evidence: docs/plans-dashboard.md:463)
10. Name the apps/dashboard/AGENTS.md rules by title, not "rule 7/8/9/10" (those are line numbers). (evidence: apps/dashboard/AGENTS.md)
11. Place the new server tests next to the image test, before "archives a plan and puts it back", and make sure raw() (a const at line 2116) is defined when the 403 check runs. (evidence: apps/dashboard/test/dashboard.test.mjs:2032, 2053, 2116)

ADD THESE EDGE CASES:
- A background agent whose task-notification never lands.
- Two running Agent calls with the same prompt (linked by meta.toolUseId).
- The same task-notification twice in the transcript.
- A subagent's own subagent (spawnDepth 2) in the same subagents/ folder is not linked to a main Agent call.
- A session switch between the page and the server: the route gives 404 and the block says "No steps found".

Do not change anything the validation did not flag.
```
