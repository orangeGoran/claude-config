**Validation round:** 4

## Plan validation: 20261205-203446-chat-subagent-steps.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The rest of the plan matches the code. One new rule from round 3 gives wrong data: step 6 says a subagent is "not running" whenever the dashboard has no live chat process. The chat panel also shows sessions that no dashboard chat runs: pipeline runs, terminal sessions and VS Code copies. For those, a subagent that is still running shows `done`, and its rows stop reloading. A second, smaller problem: the Refresh button closes every open row, so one browser-test step cannot pass as written.

Example: a pipeline run of plan X is in `/skill-4-verify`. It starts a background `Agent` for the code review. The owner opens plan X's chat panel. `chatTranscript()` gives the run's session (`defaultSession(ps)`). `chats.get('demo/X')` is `undefined`, because the run is a headless `claude -p` that the pipeline script started and not a dashboard chat. The route returns `running: false`, so the header says `done` and the 5 s timer never reloads the rows. The agent works for 10 more minutes, and the owner sees a list that does not change.

### Blocking issues
- None. The `running` finding below gives wrong data in the most common view of a running plan. But a fix in one sentence closes it, and it does not touch the rest of the design, so I list it as a must-fix in SHOULD FIX 1 and not as rework.

### Non-blocking concerns
- [Discrepancy / wrong data] **Step 6: `running` is false when `chats.get(proj.name + '/' + slug)` is missing. This is wrong for every session that is not a dashboard chat.** Evidence:
  - `apps/dashboard/server.mjs:5843-5852`: `chatTranscript()` falls back to `a.current` and `defaultSession(ps)` when there is no live chat.
  - `apps/dashboard/server.mjs:6610-6614`: the chat file check exists for "A VS Code copy, a terminal session or a chat from before a restart" that writes the transcript with no dashboard claude.
  - `docs/plans-dashboard.md:465`: "the panel shows the session's transcript: the run first, then the chat".
  - `docs/plans-dashboard.md:474`: "When VS Code, a terminal session … writes it, the chat loads the new messages".

  In all of these cases `chats.get(...)` is `undefined` while the subagent runs. So the route gives `running: false`, the header (step 9) says `done`, and the timer (step 12) never reloads the row. The goal (line 7, "An `Agent` subagent's rows reload while it runs") then fails for a running pipeline. `chatLoadEnd()` also does not reload an existing `c.subs` entry on a `history` event (step 12 loads only rows with no entry). So the list stays frozen until the owner closes and opens the row.

  Fix: apply the "no live process" rule only when the subagent file is also old. For example: `running` is false when the meta says `finished`, or when there is no live chat **and** the `agent-<id>.jsonl` mtime is older than a set limit (for example `SUB_STALE_MS = 10 * 60 * 1000`); else `it.bg ? !it.subEnd : !it.done`. Keep the killed-chat case (round 3 F8) covered. In the test "No live chat ends it", set the file time back with `utimesSync`. Add a test "No live chat, recent file: still running" (a fresh file and no chat → `running: true`). That test also removes the need to keep the fake chat live for the `running: true` asserts.
- [Discrepancy / browser test cannot pass] **Step 12 and the browser test say that after the chat's Refresh button "an Agent row that was open loads its steps again by itself". Refresh closes every row.** Evidence:
  - `apps/dashboard/page/app.js:1772`: `#crefresh` calls `chatBind(...)`.
  - `apps/dashboard/page/app.js:1702`: `chatBind()` makes a new `c` with `open: new Set()`.
  - `changelog.d/20261129-chat-refresh-button.yaml:7`: the same.

  After Refresh, `c.open` is empty, so no row is open and the step 12 loop at the end of `chatLoadEnd()` has nothing to load. The loop is still useful for a session reload (`chatLoadEnd()` 'init' at `app.js:1993-1996` keeps `c.open`, and `c.again = 'init'` at `app.js:1987`). Fix: change the reason in step 12 and the browser-test step to "after a session reload ('init' from a `history` answer with another session, or a tab switch)". Also say that Refresh closes the rows, as it does today. The other option is to keep `c.open` across `chatBind()` for the same key, but that changes today's Refresh behaviour and is out of scope.
- [Tests / harness] **The test "No live chat ends it" does not say how it makes `live: false` on the shared `demo/demo-plan` chat.** The existing way is `POST /api/chat/new` (`apps/dashboard/test/dashboard.test.mjs:1600-1602`). That call also changes the session that `chatTranscript()` gives: `ch.session` is gone and `a.current` is reset. A `/api/chat/send` changes it again, because the fake claude logs to `ses-probe` or the resumed id (`dashboard.test.mjs:65-69`). So each new test must read `session` from `/api/chat` **after** it sets the live state, and must write its lines to that session's file. Write this into the Tests section. With the mtime fix above, most tests do not need a live chat at all.
- [Verified OK, the caller's question] **The idle close does not drop a chat while a background agent runs.**
  - `chatIdle()` at `server.mjs:5937-5944` reschedules while `ch.busy || ch.waits.size || ch.bg.size || shellsRunning`.
  - `bgTrack()` at `server.mjs:5535-5542` adds `task_started` with `is_backgrounded` and keeps the `background_tasks_changed` list (called at `server.mjs:6070`).
  - A foreground agent or a forked skill keeps `ch.busy` for its turn.
  - `CHAT_IDLE_MS` is a fixed 15 min (`server.mjs:5336`), and the fake claude stays alive on stdin (`dashboard.test.mjs:171-176`). So a server test can keep a chat live, and `live: true` can be checked (`dashboard.test.mjs:1522`).
  - Not verified: that a real claude always sends `task_started` with `is_backgrounded` for a background `Agent`. This is existing behaviour that `leadWorking()` (`server.mjs:6928`) already relies on. The browser test covers it.
- [Scope / doc] Step 15's sentence says the steps "reload while it runs". After the `running` fix this is true for every session. Without the fix, it is false for pipeline runs.

### Edge cases the plan should address
- A subagent of a pipeline run, a terminal session or a VS Code copy that is still running, seen in the chat panel with no dashboard chat. Today's rule shows `done` and does not reload.
- A dashboard restart without the relay, while a pipeline run's subagent works. The pipeline's claude keeps running, but `chats` is empty. The mtime rule covers this case. Today's rule does not.
- Refresh with an open Agent row: the row closes (today's behaviour). The browser-test step must not expect the row to load again by itself.

### Checks that passed
- All named symbols exist with the stated shapes:
  - `readTranscript(file, cwd, parseLine = transcriptLine)` at `server.mjs:5823`, with the shared `transcripts`/`TRANSCRIPTS_KEPT` at `5682-5683`.
  - `transcriptLine` at `5801` (the sidechain skip at `5809`).
  - `userItems` at `5726` (the `<task-notification>` branch at `5764`) and `assistantItems` at `5787`.
  - `chatTranscript` at `5844` (returns `{ id, file, wtPath }`).
  - `itemsPage` at `5855`, `chatImage` at `5874`, `logLine` at `7449` (it calls `assistantItems`/`userItems`), `logHistory` at `7476`, `lastYouText` at `6460` (with `t = { items: [], tools: new Map() }`), `chats` at `5443`, and the `/api/chat` GET block at `7826-7843`.
  - Page: `chatItemHtml` at `app.js:2099`, `chatItemBody` at `2103` (it reads `c.open.has`, so `{ p, open }` works for nested rows), `chatLoadEnd` at `1967` (the Copy wrap loop at `2010-2017`), `logItemHtml` at `4253`, `logListHtml` at `4254`, `loadLogItems` at `4288`, `logFolds` at `4252`, `escA` at `4407`, `chatQs` at `1630`, `localOnly` at `1563`, and `CUR_ISSUES` at `35`.
  - Test file: `raw()` is a `const` at `dashboard.test.mjs:2118`, and the two named reference tests are at `2011` and `2034`.
- Consumer search: `transcriptLine`, `userItems`, `assistantItems` and `readTranscript` appear only in `server.mjs`, as the plan says.
- The chat list `toggle` listener (`app.js:1799-1802`) and the click Copy handler (`app.js:1787-1790`) are as step 12 describes.
- Changelog: `changelog.d/AGENTS.md` rules and the precedent `20261129-chat-refresh-button.yaml` match step 16. `.claude/scripts/changelog-validate.mjs` exists.
- `docs/roadmap.md:45-47` has no open repo-level decision that the plan takes.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (a recent-file "still running" case with no live chat is missing)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261205-203446-chat-subagent-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In step 6, do not set running to false only because chats.get(proj.name + '/' + slug) is missing. The chat panel also shows pipeline runs, terminal sessions and VS Code copies, and none of them is a dashboard chat, so a running subagent would show "done" and never reload. New rule: running is false when the meta says finished, or when there is no live chat AND the agent-<id>.jsonl file has not changed for SUB_STALE_MS (for example 10 minutes); else it.bg ? !it.subEnd : !it.done. Add SUB_STALE_MS next to SUB_KEPT. In the test "No live chat ends it", set the file time back with utimesSync. Add a test "No live chat, recent file: still running" (a fresh file and no live chat give running: true). (evidence: apps/dashboard/server.mjs:5843-5852, apps/dashboard/server.mjs:6610-6614, docs/plans-dashboard.md:465 and :474)
2. In step 12 and the Browser test, take out "after the Refresh button … the row stays open". Refresh calls chatBind(), which makes a new c with open: new Set(), so every row closes. Give the end-of-chatLoadEnd() load a different reason: a session reload ('init' keeps c.open). Change the browser-test step to "after a session reload (another session tab), an open Agent row loads its steps again by itself", and say that Refresh closes the rows, as it does today. (evidence: apps/dashboard/page/app.js:1772, apps/dashboard/page/app.js:1702, apps/dashboard/page/app.js:1993-1996)
3. In the Tests section, say how a test gets live: false (POST /api/chat/new) and live: true (POST /api/chat/send with the fake claude). Say that each test reads session from /api/chat after it changes the live state and writes to that session's file, because /api/chat/new and /api/chat/send change the session that chatTranscript() gives. (evidence: apps/dashboard/test/dashboard.test.mjs:65-69, :1600-1602; apps/dashboard/server.mjs:5846-5847)

ADD THESE EDGE CASES:
- A pipeline run, a terminal session or a VS Code copy whose subagent still runs, seen in the chat panel with no dashboard chat: the steps reload and the header says running.
- A dashboard restart without the relay while a pipeline run's subagent works: the header stays at running while the file grows.
- Refresh with an open Agent row: the row closes, as it does today.

Do not change anything the validation did not flag.
```
