**Validation round:** 3

## Plan validation: 20261205-203446-chat-subagent-steps.md

**Verdict:** APPROVE WITH CHANGES

No blocking issue. The round-1 and round-2 fixes are in the plan and match the code. All named symbols exist with the signatures the plan states. One open point of the Context (is `toolUseId` in the meta file while the agent runs?) now has evidence: yes. The findings below are small gaps in the page steps and edge cases.

### Blocking issues

None.

### Non-blocking concerns

- [Evidence / Context] The plan says "This session did not check whether `toolUseId` is written at the start". New evidence: in one session folder under `~/.claude/projects/` (main checkout of this repo), a background `plan-validator` subagent that was still running (its `.jsonl` grew between two `ls -la` reads, 20:48 → 20:50) had a `.meta.json` with `"toolUseId":"toolu_…"` and `"model":"…"` and **no** `"finished"` key. Its finished sibling meta files had `"finished":true`. Its main-transcript result had `"isAsync":true,"status":"async_launched"` and an `agentId`, and the notifications had `<task-id>a…</task-id>\n<tool-use-id>toolu_…</tool-use-id>`. So link (b) works while the agent runs, and `finished` absent = running. — commands: `grep -o '"agentType":"[^"]*"\|"model":"[^"]*"\|"toolUseId":"[^"]*"' <meta>`, `grep -o -r '"[a-zA-Z]*":[^,"]*' <meta files>`, `ls -la <jsonl> <meta>`. — Suggestion: replace the "did not check" sentence in Context with this fact; keep the browser-test check as a regression check, not an open question.
- [Page wiring] Step 12 loads nested rows only from the `toggle` listener. Two cases depend on the browser firing `toggle` for a `<details open>` that `innerHTML` inserts: (1) `chatLoadEnd(c, 'init')` resets `c.subs = {}` (step 11) but `c.open` is not reset (`apps/dashboard/page/app.js:1992` resets only `session`, `items`, `first`, `total`), so an Agent row at an open index paints "loading steps…"; (2) the 5 s timer only walks entries of `ch.subs` (step 12), so an open row with no cache entry is never polled. If `toggle` does not fire on insert (WKWebView in Shipyard is the risk), the row says "loading steps…" for ever. — Suggestion: at the end of `chatLoadEnd()`, call `subLoad(c, tid)` for each open `details.ctool` with a `.csub` block whose `tid` has no `c.subs` entry; then the toggle path is not required. Add it to the browser test ("Refresh button with an open Agent row").
- [Page harness] No existing test cuts `chatItemBody()` out of `page/app.js` (the only check is the regex at `apps/dashboard/test/dashboard.test.mjs:5721` on `chatItemHtml`). `chatItemBody()` reads `md`, `esc`, `escA` (`app.js:4405`), `clock`, `chatTime`, `atTitle`, `selChip`, `chatQs`, `localOnly`, `chatIssues`, `CUR_ISSUES`; `subRowsHtml()` will also read `logFolds` (`app.js:4250`, a `const` declared after it). — Suggestion: name the slice (`function chatItemHtml(` to `function chatState(`, which holds `subRowsHtml()` when step 9 puts it after `chatItemBody()`) and list the stubs in Harness constraints, so the test author does not guess.
- [Header state] Step 9 shows only `running…` or `done`. `subEnd` holds the `<status>` of the notification (step 3), which can be another value than `completed` (for example a failed or killed agent). — Suggestion: show `subEnd` when it is not `completed` (for example `general-purpose · claude-test · failed`), and the run log stays as it is.
- [Test isolation] The new server tests append `Agent` calls with no result (`toolu_sub2`, `toolu_sub5`, `toolu_sub6`, `toolu_sub7`) to the shared `demo/demo-plan` transcript that later tests also read (`dashboard.test.mjs:2011-2053` pattern). The page's `chatLoad('new')` starts from the first tool that is not done; server tests that compare `total` or the last items after these tests could change. Not verified which later tests read that transcript. — Suggestion: give each new test its own `before` offset (as the image test does at `:2039`), or add the result lines at the end of each test.

### Edge cases the plan should address

- A chat process that is killed (idle close, dashboard restart) while a background agent runs: no notification and no `finished` arrive, so `running` stays `true` and an open row polls every 5 s for good. — Say what ends it (for example: no `running` when the subagent file has not changed for N minutes, or when the chat is not live), or state that the poll is cheap and accepted.
- An open Agent row after a session switch or the Refresh button (`apps/dashboard/page/app.js:1770`): see the Page wiring concern above.
- Older transcripts where the subagent call is named `Task`, not `Agent`: they get no `tid` and no block. The current transcripts use `Agent` (0 `Task` tool_use lines in the sample session). — State it in Context as a known limit, or accept `Task` too.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`readTranscript` server.mjs:5821, `transcriptLine` :5799, `userItems` :5724, `assistantItems` :5785, `chatTranscript` :5842, `itemsPage` :5853, `chatImage` :5872, `lastYouText` :6458, `logLine` :7447, `logHistory` :7474, `/api/chat` GET block :7824-7841; `chatLoadEnd` app.js:1965, `chatItemHtml` :2097, `chatItemBody` :2101, `logFolds`/`logItemHtml`/`logListHtml` :4250-4252, `paintLog` :4276, `loadLogItems` :4286, `escA` :4405; `raw()` dashboard.test.mjs:2118; History bullet docs/plans-dashboard.md:463)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `grep -rln "transcriptLine\|userItems\|assistantItems\|readTranscript"` in apps, scripts, test, .claude/scripts finds only server.mjs; `/api/chat/history` consumers are app.js and two test files, extra fields only)
- [x] Wiring & registration matches the code (route block at server.mjs:7824; no name collision for `csub`, `subLoad`, `subPaint`, `subRowsHtml`, `wrapCodeCopy`, `chatSubagent`, `subagentLine`, `SUB_KEPT`, `subFirst`, `subMeta`, `transcriptMsg`)
- [x] Scope stays inside the goal; no open decision is taken silently (roadmap "Open decisions: None at the repo level")
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no sign-in and no tenants; 403 by `crossSiteReason`, server.mjs:189 and :7660)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up ids only)
- [x] Global rules affect every project respected (not touched)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source yet)
- [x] "How to verify" commands are real and can fail (`.claude/scripts/changelog-validate.mjs` exists; the grep text matches step 15)

```
Update the plan at .plans/20261205-203446-chat-subagent-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Context, replace "This session did not check whether toolUseId is written at the start" with the measured fact: a running background subagent's .meta.json already has "toolUseId" and has no "finished" key; finished ones have "finished":true. Keep the browser-test read as a regression check. (evidence: a running plan-validator subagent's meta file under ~/.claude/projects/, its .jsonl still growing)
2. Step 11/12: at the end of chatLoadEnd(), call subLoad(c, tid) for each open details.ctool whose .csub block has no c.subs entry, so an open Agent row loads after chatLoad('init') (c.subs reset, c.open kept) without relying on a toggle event on insert. Add "Refresh with an open Agent row" to the browser test. (evidence: apps/dashboard/page/app.js:1992, :1770)
3. Tests: name the slice for the chatItemBody()/subRowsHtml() harness (function chatItemHtml( to function chatState() and list the globals to stub (md, esc, escA, clock, chatTime, atTitle, selChip, chatQs, localOnly, chatIssues, CUR_ISSUES, logFolds). (evidence: apps/dashboard/page/app.js:2097-2127, :4250, :4405)
4. Step 9: show the subEnd status in the header when it is not "completed" (for example "failed"). (evidence: step 3 stores tagText(s, 'status'))
5. Tests: give each new server test its own before offset, or add result lines at the end, so the shared demo/demo-plan transcript keeps no unfinished Agent calls for later tests. (evidence: apps/dashboard/test/dashboard.test.mjs:2039)

ADD THESE EDGE CASES:
- The chat process is killed while a background agent runs: no notification and no "finished" arrive; say what ends "running" and the 5 s poll.
- Older transcripts that name the call Task instead of Agent: accept it or state it as a known limit.

Do not change anything the validation did not flag.
```
