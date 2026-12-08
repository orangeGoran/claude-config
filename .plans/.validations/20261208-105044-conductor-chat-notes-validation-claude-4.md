**Validation round:** 4

## Plan validation: 20261208-105044-conductor-chat-notes.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round-3 fixes (decision log `-validation-round-3.md`, diff against `-pre-round-3.md`), checked against the code. The owner decision (AI drafts, owner click sends, no `dash tell`, no caller identity per parent 4A) is not questioned. F15 and F16 are not raised again.

### Round-3 fixes checked

| Fix | Result | Evidence |
| --- | --- | --- |
| F3 draft key `<mid>.<bi>#<n>`, `bi` from `assistantItems()` | **Does not work on real transcripts** (blocking B1) | server.mjs:5160-5163; real transcript format (below) |
| F4 `out.at` from `addEvents()` | Correct: `at` is made once at server.mjs:3091 and used for the queue and the log lines (3092, 3101) | server.mjs:3087-3111 |
| F5 `notesSent` uncapped, at-least-once gap | Correct. Every other writer of the chat file spreads or mutates the freshly loaded object, so `notesSent` survives: chatEnd 5812-5815, chatRestart 5823-5830, chatSwitch 5905-5931, archive 2259-2263, chatMessage 5680-5717. `conductorTell()` is sync, so no load/await/save race with them | server.mjs lines cited |
| F2 `paintDrafts(c, root)` in `chatLoadEnd()` and `chatState()` | Correct places. `c.st` starts as `{}` (app.js:1696), `chatState()` replaces `c.st` (app.js:2162), the first `state` event comes on connect (server.mjs:5996) | app.js:1961-2018, 2160-2196 |
| F2 `chatEmitState()` after Send | Correct: key `proj.name + '/' + slug`, emits only with clients | server.mjs:5275-5278 |
| F1 D13 kinds `chat`/`upgrade`/`wt` and plan-file check for the hint | Correct: app.js:5679 (`wt`), 5686 (`upgrade`), 5691 (`chat`); plans have no `kind`; `proj.plansDir`/`proj.doneDir` exist (server.mjs:269) | — |
| F7 `stopsRun()` shared with the notification | The condition matches server.mjs:4044-4048, but the planned unit test cannot import it (N1) | — |
| F10 `fetch()` + `answer()` | Correct: `post()` alerts on `output` (app.js:4102); error bodies are `{ error }` (server.mjs:7104, 6850), `NOT_OWNER` is `{ ok: false, output }` | app.js:4091-4105 |
| F8 log line texts | Present in step 6 and quoted in the e2e test | plan lines 157, 192 |
| F9 filled marks list | The list exists at dashboard.test.mjs:5821 | — |

### Blocking issues

- [Discrepancy / round-3 fix F3] `bi` = "the index of the item's text block in that message's `content`" is 0 for every text block in a real Claude Code transcript, so the key collision of F3 stays. — server.mjs:5160-5163 loops over `j.message.content` of ONE transcript line. Claude Code writes each content block as its own JSONL line with the same `message.id` and a one-block `content`. Checked read-only in a real transcript of this repo (`~/.claude/projects/<this repo>/fc235736-….jsonl`): `msg_011Chp3kq1BgLCfR9nehV2YH` is three lines (`[{"type":"text"…}]`, `[{"type":"tool_use"…}]`, `[{"type":"tool_use"…}]`); a search for a line whose content has a `text` block after another block found 0 matches. The live `landing` code reads the same one-block lines (server.mjs:5503). — Why it breaks: two text blocks of one message both get key `<mid>.0#0`. A Send of the second draft gets 200 `already: true` (step 6 (4)), writes nothing, and the box shows "Sent". The owner's note is lost with no word. The planned test (plan line 181, "a transcript message with two text blocks gives … `bi` 0 and 1") uses one line with two blocks, so it passes while real data fails. — Fix: make `bi` a per-message counter of text items, not the content index. Keep a `Map` mid → next index on the transcript state `t` (made in readTranscript, server.mjs:5200, so it survives the incremental reads of 5204-5213), and set `bi` from it in `assistantItems()`. Test both forms through `GET /api/chat/history` with a fixture transcript: two lines with the same `message.id`, one text block each (the real form), gives `bi` 0 and 1; one line with two text blocks also gives 0 and 1.

### Non-blocking concerns

- [Tests / Wiring] The `stopsRun()` unit test (plan line 182, "watch.test.mjs or watcher.test.mjs") cannot import a helper of server.mjs. D8 and step 5 put it "next to `note`" in `watchProject()` (server.mjs:4040-4049). watcher.test.mjs runs server.mjs as a child process (watcher.test.mjs:21), and no test imports server.mjs. — Put `export function stopsRun(e, was)` in `watch.mjs` next to `outcomeEvents()` (pure, with no imports), add it to the `./watch.mjs` import line (server.mjs:39), to Wiring & registration and to Affected files, and test it in watch.test.mjs.
- [Tests] "conductor.test.mjs (or the test file of the transcript reader)" (plan line 181): the transcript reader is in server.mjs, so this is an e2e test through `GET /api/chat/history`. Name that route and the fixture form (see B1).
- [Template gap] The server.mjs bullet of Affected files (plan line 121) does not list the `bi` change of `assistantItems()`, the `stopsRun()` helper, the `chatEmitState()` call and the `tellTimes` map. Add them so the file list matches the steps.
- [Page] The chat log click listener returns at `if (!b) return;` for a non-`.ccopy` click (app.js:1781-1782). Step 8 should say that the `.cnote-send` branch goes before that line.
- [Browser test / allow rule] The test dashboard command has an allow rule only when it starts with `DASH_PORT=` (`Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`, `.claude/scripts/auto-pipeline.sh:68`). The test needs a throwaway HOME: write `DASH_PORT=<port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 HOME=<dir> node apps/dashboard/server.mjs`, not `HOME=… DASH_PORT=…`, or the headless run stops at it.

### Edge cases the plan should address

- The Send `fetch()` rejects (the server is down during `npm run restart`, or the network drops) — `answer()` (app.js:4091) handles a non-JSON answer, not a rejected fetch. Catch it, keep the text, enable the button, and show a short error in the status line.
- Two text blocks of one message that each hold a `conductor-note` draft — the B1 case; add it to the e2e test of the route (two keys `<mid>.0#0` and `<mid>.1#0` both queue).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (the `bi` contract does not hold for real transcripts: B1)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `addEvents(` callers, `mid` readers at server.mjs:5163, 5293, 5503)
- [ ] Wiring & registration matches the code (`stopsRun()` is not in the table and cannot be unit-tested where it is planned)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no caller identity by parent 4A; cross-site and NOT_OWNER covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261208-105044-conductor-chat-notes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change `bi` from "the index of the text block in the message's content" to a per-message counter of text items: Claude Code writes each content block as its own transcript line with the same message.id, so the content index is always 0 and two text blocks of one message still share the key `<mid>.0#0` (a second Send then answers `already: true` and the note is lost). Keep a Map mid -> next index on the transcript state `t` made in readTranscript(), so it survives the incremental reads, and set `bi` from it in assistantItems(). Update D12, Contracts, step 6 and the Tests: an e2e test through GET /api/chat/history with a fixture transcript of two lines with the same message.id (one text block each) gives bi 0 and 1, and one line with two text blocks also gives 0 and 1. (evidence: apps/dashboard/server.mjs:5160-5163, 5196-5214, 5503; a real transcript writes msg_011Chp3kq1BgLCfR9nehV2YH as three one-block lines)

SHOULD FIX:
1. Put `stopsRun(e, was)` in apps/dashboard/watch.mjs as a pure export next to outcomeEvents(), import it on the ./watch.mjs line of server.mjs, use it in the run-outcome branch of `note` and in step 5, add it to Wiring & registration and Affected files, and test it in watch.test.mjs: a helper inside server.mjs cannot be imported by a test. (evidence: apps/dashboard/server.mjs:39, 4040-4049; apps/dashboard/test/watcher.test.mjs:21)
2. Name the transcript test as an e2e test through GET /api/chat/history (the reader is in server.mjs), not "conductor.test.mjs or the test file of the transcript reader". (evidence: plan Tests line "a transcript message with two text blocks")
3. List in the server.mjs bullet of Affected files: the `bi` counter of assistantItems(), stopsRun() (or its move to watch.mjs), the chatEmitState() call and the tellTimes map. (evidence: plan Affected files)
4. In step 8, say that the `.cnote-send` branch goes before the `if (!b) return;` line of the chat log click listener. (evidence: apps/dashboard/page/app.js:1781-1782)
5. In the Browser test, start the test dashboard with DASH_PORT first and HOME after it (`DASH_PORT=<port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 HOME=<dir> node apps/dashboard/server.mjs`), so the allow rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` matches. (evidence: .claude/scripts/auto-pipeline.sh:68)

ADD THESE EDGE CASES:
- The Send fetch() rejects (server down during a restart): catch it, keep the text, enable the button, show a short error in the status line.
- Two text blocks of one message, each with a conductor-note draft: both keys queue (e2e).

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
