**Validation round:** 1

## Plan validation: 20261205-203446-chat-subagent-steps.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Breaking changes / Wiring] The run log crashes on every Agent or Skill row. — `apps/dashboard/server.mjs:7033` (`logLine()` calls `assistantItems()`, so run-log items get the new `tid`) + `apps/dashboard/page/app.js:4251` (`logItemHtml()` → `chatItemHtml()` → `chatItemBody(it, lg)`) + `app.js:4288` (`lg = { key, p, items, first, total, open }`, no `subs`). — Step 8 reads `c.subs[it.tid]`. For `lg`, `c.subs` is `undefined`, so `chatItemBody()` throws a TypeError and `paintLog()` never paints the side-pane log of any pipeline run that used an Agent or a Skill. The plan's Breaking changes section says "`tid` on Agent/Skill rows too, which `logListHtml()` ignores". That is wrong: `logListHtml()` renders each row with `chatItemBody()`. — Fix: in `chatItemBody()`, add the nested block only when `c.subs` exists (`it.tid && c.subs`), or leave `tid` out of `logLine()` items. The run log already shows the subagent's steps inline (`sub: true`), so it needs no nested block. List `logItemHtml()`/`paintLog()` as a consumer under Breaking changes, and add a harness assertion: `chatItemBody()` with a `tid` item and a `c` that has no `subs` returns no `csub` and does not throw. The same guard applies to the nested `c`-like object `{ p, open }` in step 7: a `Skill` row inside a subagent file also gets `tid` (through `transcriptMsg()` → `assistantItems()`), and that object has no `subs` either.

- [Discrepancy vs. real data] A background agent shows `running: false` as soon as it starts, so the 5 s reload never runs for it. — Plan step 4: "for a background call (`it.out` has `async_launched` text, or `subEnd` is set)". Real data: the tool_result text of a background Agent is `"Async agent launched successfully. (This tool result is internal metadata …)\nagentId: …"`. Measured with `grep -o "\"text\":\"Async agent launched successfully.\{0,700\}"` on the measured session's transcript: the text does not contain `async_launched`. That string is only in `toolUseResult.status`. — The tool_result sets `it.done = true` (`server.mjs:5300`). Step 4 then treats the call as foreground, so `running = !it.done = false`. The page timer (step 10) only polls entries with `running`, so the nested rows of a background agent never grow. This is the main case of the Goal. The unit test "Background agent" asserts `running: true`, but its fixture does not say what the tool_result content holds, so a fixture with hand-written text can hide the bug. — Fix: in step 2, set a flag from the structured field (`if (j.toolUseResult?.status === 'async_launched' || j.toolUseResult?.isAsync === true) it.bg = true`). In step 4, use `it.bg` instead of a text match on `it.out`. In the test, write the tool_result content as the real format (`'Async agent launched successfully.\nagentId: a0000000000000001 …'`) so that the test fails with the text-match version.

- [Wrong data] The nested agent rows copy the wrong message. — `app.js:2111` (an `agent` row renders `<button class="ccopy cmsg" data-copymsg="' + it.i + '">`) + `app.js:1787` (the `#clog` click listener copies `c.items[+b.dataset.copymsg]`). — Step 7 renders the nested rows with `chatItemBody()`, so each nested agent text row gets a Copy button with its own subagent index. A click copies the main chat item with the same index, which is a different message, or nothing. — Fix: in step 10, when the copy button is inside `.csub`, read the item from `c.subs[tid].items[i]`. Or render nested agent rows without `data-copymsg`, so the code falls back to copying the `<pre>`. Add a harness assertion for this.

### Non-blocking concerns

- [Scope / UX] Every inline Skill row gets an empty nested block. — Real data: inline skills give `toolUseResult: { success: true, commandName: 'skill-2-implement' }` with no `agentId` (same grep). Step 1 puts `tid` on every `Skill`, and step 8 adds the block for every `tid`. So `/skill-2-implement`, `/skill-3-test` and similar rows show "loading steps…" and then an empty subagent block. — Suggestion: render the block for `Agent` rows, and for `Skill` rows only when `it.agent` is set. Or have the route say `forked: false` and have the page hide the block.
- [Goal gap] A forked skill shows no steps while it runs. — Real data: the forked `/code-review` result line (`status: 'forked'`, `agentId`, `result: …`) comes only when the fork ends, and a `Skill` call has no `prompt` to match (plan Context line 18 says so). While the fork runs, the route gives `agent: null`. The Goal says "The rows reload while the subagent runs", and the Browser test expects a forked `/code-review` row to show its steps. — Suggestion: state this limit in the Goal and the Browser test, or add a fallback for a running `Skill`. One fallback: the newest `agent-*.jsonl` that no other call claimed, created after the tool_use time, with a `meta.json` of `requestShape: 'foreground'`.
- [Pattern / performance] Subagent files go into the shared 12-entry transcript cache. — `server.mjs:5247-5248` (`TRANSCRIPTS_KEPT = 12`), and `server.mjs:6018-6019`: `lastYouText()` says on purpose that it reads "not through the shared transcript cache, so many copy tabs do not push the open chats out of it". — A chat with several open subagents that poll every 5 s pushes the main transcripts out, and each push makes the next `/api/chat/history` read the whole file again (several MB after a long run). Suggestion: give `chatSubagent()` its own small cache (or a raised limit), and say why the plan differs from `lastYouText()`.
- [Edge] The prompt-match scan reads whole files. — Step 4: "takes the first whose first line parses". Subagent files in the measured session are 0.26–1.0 MB (`ls -la …/subagents`). Read only a bounded head (for example 256 KB, up to the first `\n`). Do not use `readFileSync`.
- [Edge] One user line can hold several tool_results and only one `toolUseResult`. — `userItems()` loops over every `tool_result` block (`server.mjs:5296-5306`), and the grep output shows lines with more than one `tool_result`. Step 2 would put the same `agentId` on every Agent item of that line. Suggestion: set `it.agent` only when the line has one tool_result, or when the result text holds `agentId: <id>`.
- [Simpler link] The `<task-notification>` of an agent carries `<task-id><agentId></task-id>` next to `<tool-use-id>` (grep of the measured session). Step 2 can also set `it.agent` from it, which links a background agent even when the launch line was not read.
- [Page state] Folded groups in the nested list keep no open state. — Step 7 mirrors `logListHtml()`, which renders `details.cgroup` with `data-g` (`app.js:4260-4261`). The `#clog` toggle listener (`app.js:1797-1800`) handles only `data-i`, and step 10 talks only about `data-i` inside `.csub`. Handle `data-g` in `.csub` too, as the log does (`app.js:4324-4328`).
- [Page] A `details` that is parsed with the `open` attribute fires `toggle`. So each `chatLoad('new')` repaint of an open Agent row starts a `subLoad()`. The `loading` guard of step 9 covers this; say so in step 9 or 10.
- [Stale field] `subEnd` reaches the page only when the Agent item is fetched again, and `chatLoadEnd()` fetches `from` the first tool that is not done (`app.js:1971-1973`). A background Agent is `done` after its launch line, so its `subEnd` on the page stays unset. The plan uses `running` from the route for the header, so it works. But the Contracts line says `chatItemBody()` consumes `subEnd`. Either remove that claim or say that the page uses the route's `running`.
- [Breaking-changes list] The direct `transcriptLine()` caller outside `readTranscript()` is `lastYouText()` (`server.mjs:6032`, which builds its own `t` at `server.mjs:6027`). Step 1 covers it ("both places that make `t`"). The Breaking-changes bullet only names "the context size read, the first-time read". Name `lastYouText()` explicitly.
- [Browser test] A real `claude` in a test dashboard with a throwaway HOME needs the keychain link (`apps/dashboard/AGENTS.md:10`), and the test dashboard must prove that its project roots are its own before it posts (`apps/dashboard/AGENTS.md:9`). Mention both in the Browser test.
- [Harness] `chatItemBody()` reads many globals (`esc`, `escA`, `md`, `atTitle`, `clock`, `took`, `chatTime`, `selChip`, `chatQs`, `localOnly`, `CUR_ISSUES` through `md`). The cut-out harness must declare them all (rule 7 of `apps/dashboard/AGENTS.md`). No existing test cuts out `chatItemBody()` (grep shows only the regex test at `dashboard.test.mjs:5570`), so the plan's "in the style of the existing tests" means the `inline()`/`md()` cut-outs (`dashboard.test.mjs:5531`, `5999`). Say that.
- [Public repo] Context line 14 names a real session id and a worktree of this repo. That is not a secret and not client data, but the plan is pushed to the public `main`. Consider "a session of a pipeline run in this repo".
- [Older sessions] Older transcripts may name the subagent tool `Task`, not `Agent`. This is not verified in this review. If old sessions should nest too, include `Task` in step 1.

### Edge cases the plan should address

- Two `Agent` calls with the same prompt (parallel reviewers) — the prompt fallback links both to the newest file. Skip agent ids that another item already claims, and files older than the tool_use time.
- The chat opens a Fork copy (`tr.id` is the copy) — Agent calls copied from the base session have their `subagents/` folder under the base session id, so the route gives `agent: null`. Fall back to the line's `sessionId` folder, or state the limit.
- A background agent that `SendMessage` continues after its `<task-notification>` — the file grows again, but `subEnd` is set and `running` stays `false`. The measured `agent-a52493f2191dc99ff.jsonl` changed on a later day than its launch.
- A subagent file that is replaced or truncated — `readTranscript()` resets `t` (`server.mjs:5392`). Confirm that `t.seenPrompt` resets with it, so the first prompt line is dropped again.
- A nested `Skill`/`Agent` row inside a subagent (depth 2) — it must not crash (see blocking item 1) and must not open a third nested level.
- The chat switches session (`init`) while a nested `subLoad()` is in flight — the answer must be dropped when `ch !== c` or `c.subs` was reset, as `chatLoadEnd()` does (`app.js:1984`).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (minor: Breaking changes leaves out `lastYouText()`)
- [ ] Reference implementation mirrored, deviations justified (the shared transcript cache goes against the `lastYouText()` reason, with no reason given)
- [ ] Breaking changes for changed symbols listed (the run log `logItemHtml()`/`paintLog()` consumer is missing and gets broken)
- [x] Wiring & registration matches the code (route block `server.mjs:7394-7411`, `proj`/`slug` in scope, `chatQs()` at `app.js:1628`)
- [x] Scope stays inside the goal; no open decision is taken silently (roadmap: "None at the repo level"; 1B taken by the owner)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no sign-in; the guard is unchanged; 404 cases listed)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (see the non-blocking note on the session id)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (`docs/plans-dashboard.md:425` History bullet exists)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`npm test` = `package.json:8`; `node --test <file>` is in AGENTS.md)

```
Update the plan at .plans/20261205-203446-chat-subagent-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Guard the nested block in chatItemBody() so that it runs only when c.subs exists (it.tid && c.subs). The run log renders rows with chatItemBody(it, lg) through logItemHtml(), and lg has no subs. Also: the nested { p, open } object of step 7 has no subs, and a Skill row inside a subagent gets tid. Either keep tid out of logLine() items or rely on the guard. List logItemHtml()/paintLog() under Breaking changes, and add a harness assertion: a tid item with a c that has no subs renders no csub and does not throw. (evidence: apps/dashboard/server.mjs:7033, apps/dashboard/page/app.js:4251, apps/dashboard/page/app.js:4288)
2. Detect a background agent from toolUseResult, not from the result text. The real tool_result text is "Async agent launched successfully. … agentId: …" and has no "async_launched". In step 2, set it.bg = true when j.toolUseResult.status === 'async_launched' (or isAsync). In step 4, use it.bg for running. In the "Background agent" test, write the tool_result content in the real format, so a text-match version fails. (evidence: apps/dashboard/server.mjs:5300 sets done = true; the measured transcript's tool_result text)
3. Make the Copy button of a nested agent row copy the nested message. In the #clog click listener, when the button is inside .csub, read c.subs[tid].items[i], not c.items[i]. Or render nested rows without data-copymsg. Add a harness or page assertion for it. (evidence: apps/dashboard/page/app.js:2111, apps/dashboard/page/app.js:1787)

SHOULD FIX:
1. Show the nested block on Skill rows only when the skill forked (it.agent is set). Inline skills (toolUseResult { success, commandName } with no agentId) must not show an empty "loading steps…" block. (evidence: the measured transcript's Skill results)
2. State in the Goal and the Browser test that a forked skill shows its steps only after it ends, because its agentId comes on the final result line and a Skill has no prompt to match. Or add a fallback for a running fork. (evidence: plan Context line 18; the measured forked /code-review results)
3. Do not put subagent files in the shared 12-entry transcript cache, or say why. lastYouText() avoids that cache on purpose so that open chats are not pushed out. (evidence: apps/dashboard/server.mjs:5247-5248, apps/dashboard/server.mjs:6018-6019)
4. In the prompt-match scan, read only a bounded head of each agent-*.jsonl file (for example 256 KB, up to the first newline). (evidence: subagent files are 0.26–1.0 MB)
5. Set it.agent only when the user line has exactly one tool_result, or when the result text names the agentId. A line can hold several tool_results and only one toolUseResult. (evidence: apps/dashboard/server.mjs:5296-5306)
6. Keep the open state of the nested fold groups (data-g inside .csub) as well as the nested rows (data-i). (evidence: apps/dashboard/page/app.js:1797-1800, apps/dashboard/page/app.js:4324-4328)
7. Fix the Contracts line about subEnd: the page never fetches a done Agent item again, so it uses the route's running, not subEnd. (evidence: apps/dashboard/page/app.js:1971-1973)
8. Name lastYouText() (apps/dashboard/server.mjs:6027-6032) under Breaking changes as a direct transcriptLine() caller with its own t.
9. In the Browser test, add the keychain link for a real claude under a throwaway HOME, and the check that the test dashboard's project roots are its own. (evidence: apps/dashboard/AGENTS.md:9-10)
10. In Tests, name which globals the chatItemBody() cut-out declares, and point to the inline()/md() cut-out tests as the pattern. (evidence: apps/dashboard/test/dashboard.test.mjs:5531, apps/dashboard/test/dashboard.test.mjs:5999)

ADD THESE EDGE CASES:
- Two Agent calls with the same prompt: skip agent ids that another item already claims, and files older than the tool_use.
- A Fork copy session: the subagents/ folder is under the base session id; fall back or state the limit.
- A background agent continued with SendMessage after its task-notification: the file grows again while subEnd is set.
- A replaced or truncated subagent file: t.seenPrompt resets with t.
- A nested Skill/Agent inside a subagent: no crash and no third level.
- The chat changes session while a subLoad() is in flight: drop the answer when ch !== c or c.subs was reset.
- Use <task-id> of the agent's <task-notification> as a second agentId link.

Do not change anything the validation did not flag.
```
