**Validation round:** 1

## Plan validation: 20261129-172837-conductor-chat-and-events.md

**Verdict:** APPROVE WITH CHANGES

Commands that touched a service or the database: none (only file reads, `grep` and `ls`).

### Blocking issues

- [Edge cases / D5] The "a send that fails puts the events back" path (D5, step 7) almost never runs, and the e2e test "At most once on a failed send" cannot pass. — `apps/dashboard/server.mjs:3546-3559`: `chatMessage()` calls `chatStart()`, which spawns the relay and returns the `ch` object at once (`chatRelayStart()` at `:2919-2927` is synchronous). It then writes the message and returns `{ ok: true }`. A `claude` that exits at start is seen later, in `done()` of `chatAttach()` (`:3505-3513`), which only sets `chatNotes`. `chatMessage()` gives `ok: false` only for an empty text, a bad image, a local lock, a missing folder, a live plan run or a `chatStart()` error (`:3530-3547`). — The queue was emptied before the send, so with a fake `claude` that exits at start the events are lost, and the test "the events stay in the queue, and the next tick tries again" fails against the code the plan describes. — Choose one and write it in step 7 and D5: (a) keep the batch on the chat (`ch.batch = events`), clear it at that turn's `result`, and put it back in front of the queue in `done()` when the chat ends before a `result`; or (b) accept the loss on a crash ("at most once", like `events.jsonl`) and change the test to assert that the events are gone and `chatNotes` has the reason. Keep "one log line per group, not per tick".

- [Edge cases / wiring] The owner cannot send the first message to a conductor that has had no delivery yet, and a session that the owner starts never gets the intro. — `server.mjs:3462-3463`: `const id = a.current ? a.current.id : a.root ? null : (sessions.at(-1) || {}).id; if (!id && !a.root) return { error: 'This plan has no Claude session to continue yet.' };`. Plan step 7 sets `root: true` only inside `conductorDeliver()`. Step 11/12 make `hasChat()` true for every conductor and show the panel beside every checklist, also when the conductor is off. Step 7 sends the intro only when `!a.current`, so after the owner's first message (or after the owner's ⟲ Fork, `chatRestart()` at `:3644-3656`) the first batch has no intro. — The panel shows for every group and its Send gives "This plan has no Claude session to continue yet."; a conductor started by the owner never learns its role, its `dash` commands or D4. — In step 4, make `chatStart()` treat `proj.isGroup` as a root chat (set `a.root = true` before the `id` line). In step 7, record the session that got the intro (for example `a.introFor = <session id>` set in `chatOnLine()`'s session branch when the first delivered text had the intro) and send the intro when `a.introFor !== a.current?.id`. Add an e2e case: the owner sends the first message to a new conductor → 200 `{ ok: true }`; the next batch holds the intro.

- [Tests] The "Fresh session" test cannot trigger the notes turn as written. — `server.mjs:3312-3321`, `:3433`, `:3443`, `:3516-3521`: `ch.context` is asked of `claude` only when the session opens, at the end of each turn and at most every 15 s during a turn. Step 7 reads `used = ch?.context?.used ?? a.context?.used`. The test writes `250000` to `ctx.txt` and then a merge comes; the open chat still has the old `ch.context` (1000), so `needsFresh()` is false and the batch goes into the old session. — The test fails against a correct implementation of step 7. — In step 7, when `ch` is open and not busy, `await chatContextRefresh(ch)` before the `needsFresh()` check (one control request, the same as the turn end does); or write in the test that one owner turn runs after `ctx.txt` changes. Also write that the test sets `ctx.txt` back to a small number after the fresh start, so later cases do not loop.

### Non-blocking concerns

- [Edge cases / D2] The minimum `freshAtTokens` of 20,000 can be below the size of a new session (system prompt, tools, the user's CLAUDE.md, the intro). No command measured that size. A new session whose first context is already at or above the limit gets a notes turn and a new session at every batch. — D2, step 7, `needsFresh()`. — Skip the fresh check for the session that the server started fresh until it has had one batch (for example `a.freshSession === a.current.id`), or raise the minimum and state the measurement.

- [Edge cases / step 7] `saving: true` can stay behind. When the notes turn is sent but the context then drops below the limit (the owner ran `/compact`), or `chatMessage()` gives `ok: false`, step 7 never clears `saving`. The next time the limit is reached, the else branch kills the session with no notes turn. — Step 7. — Clear `saving` when `needsFresh()` is false, and when the notes `chatMessage()` gives `ok: false`.

- [Edge cases / step 7] The batch message passes `model: 'default'`. `applyModeModel()` sends `set_model` when the model differs (`server.mjs:3296-3297`), so each batch undoes a model the owner picked in the panel. — Pass `model: ch?.model || 'default'`.

- [Edge cases / Q2 A] The busy check in step 7 does not include background tasks. The page and the idle close count `ch.bg.size` as "working" (`server.mjs:608`, `:3281`). — Add `ch.bg.size` to "return when `ch` is busy, has waits or is closing".

- [Pseudo project] `groupChatProj()` has no `doneDir`. `chatMessage()` → `selectionTag()` → `planPathOf()` runs `path.join(proj.doneDir, …)` when the selection side is `plan` (`server.mjs:3015-3018`, `:3581`), which throws a TypeError (HTTP 500). The page keeps `chatSel` across views and sends it with the next message (`app.js:1604`, `:1613-1614`), so a selection made in a plan goes to the conductor. — Add `doneDir` (for example `<LEDGER_DIR>/<group>/no-plans/done`) to the object in step 3, and in step 11 clear `chatSel` when `chatBind()` binds a conductor (or ignore `selection` for a group chat on the server). The other fields on the chat path are present: `name`, `root`, `plansDir`, `stateDir`, `logsDir`, `hasPipeline` (read by `planSessions()` `:2994-3003`, `sessionIdsInLog()` `:544-557`, `followVscodeCopy()` `:2976-2988`, `chatMessage()` `:3543-3544`, `chatFile()` `:2963`, `chatStart()` meta `:3472`); `logHistory()` reads `autoRunsDir` but is not on the chat path.

- [Edge cases / fresh session] After the reset in step 7 (`current: null`, `context: null`), `a.own` still lists the old session. Until the new session id arrives, `chatTranscript()` falls back to `sessions.at(-1)` (`server.mjs:3188`), which is the old session (`planSessions()` `:2999`), so `chatState()` and `GET /api/ledger` show the old history and the old 250,000 context for a moment. — Acceptable; state it in the docs, or record the new session's start so the page does not show the old one.

- [Edge cases / fresh session] The kill in the `saving` branch runs at the `result` of the notes turn. A message that the owner queued during that turn starts a new turn at once (`server.mjs:3625-3626` comment); the kill ends it with no answer. — Skip the kill while `ch.busy` is true again, and try again at the next `result`.

- [Edge cases / restart] Between the kill of the old relay and its exit, a server restart finds two meta files with the key `group:<group>/conductor`; `chatReattach()` keeps the first one in `readdir` order and kills the other (`server.mjs:2937-2939`). The kept one can be the old relay. — Delete the old relay's meta file (`ch.metaFile`) at the kill in step 7.

- [Tests] "No watcher, no delivery" cannot fail: with `DASH_WATCH_MS=0` nothing calls `conductorDeliver()` (`watchTick()` never runs, `server.mjs:2602`). The only other trigger is a chat `result`. — Make the test send one owner message to the conductor and assert that the queued event is still in the file after the `result` (that path checks `holdsLock()`).

- [Tests / hard rule "Never stop processes by name"] "Stopped chat" says to "kill the relay child by its PID from the chat meta file", but the meta file has no PID: `chatRelayStart()` writes `{ ...meta, sock }` (`server.mjs:2924`), and the relay sends `claude`'s PID only on its socket (`apps/dashboard/chat-relay.mjs:79`). — Write `{"relay":"kill"}` to the socket named in the meta file (the protocol at `chat-relay.mjs:9`, `:89`), or read the `p` line from the socket.

- [Hard rule "Never stop processes by name"] The Hard rules line says the `after()` cleanup of `dashboard.test.mjs` is "reused". A `node:test` `after()` belongs to its own file, so `conductor.test.mjs` needs its own. The existing cleanup runs `pkill -f <socket path>` (`apps/dashboard/test/dashboard.test.mjs:229`, `apps/dashboard/test/watcher.test.mjs:205`). — Say what the new file does: the same unique-socket cleanup as `watcher.test.mjs:199-206`, or the socket kill above.

- [Tests] The fake `claude` of `dashboard.test.mjs` gives the id `ses-probe` to every start without `--resume` (`dashboard.test.mjs:50`). The "Fresh session" case asserts "a new `current.id`". — Write that the new fake gives each start without `--resume` a new id.

- [Edge cases / not verified] D3 says that `acceptEdits` lets a night-time turn edit `ledger.md` with no permission card. The conductor's folder is under `~/.claude/`. That Claude Code edits there with no card is not verified; the fake `claude` cannot show it. If a card comes, the notes turn waits and step 7 returns at "has waits" until the owner answers. — Add it to the Browser test (one real notes turn), and say what happens to a notes turn that waits on a card.

- [Page] `chatWho(p)` uses `p.group` as the sign of a conductor. Plan items have no `group` today (checked: `apps/dashboard/page/app.js` reads `.group` only from `state` projects, lines 571, 586, 4345, 5332), but `hasChat()` would turn true for any later item with a `group`. — Use a dedicated marker, for example `p.conductor: true`.

- [Page] The ⟶ "view in diff" link on a chat tool line calls `chatJump(find(c.key) || c.p, …)` (`app.js:1267`), which opens Files for the pseudo item. — Do not render `.cjump` for a conductor.

- [Steps] Steps 7, 11, 12 and 13 are each far longer than 2–5 minutes (step 7 alone holds the state machine, the queue, the lock, the busy set and the error log). — Split them (for example 7a lock/busy/queue, 7b fresh session, 7c failed send).

- [Commands] Step 18 leaves the `.claude/settings.json` allow rule to the owner; AGENTS.md "Commands" says to add it "in the same change". The plan gives the reason (a headless run cannot write `.claude/`) and lists it under Open items. Not verified that a headless run cannot write it. — Keep, and name it in the run report's Open items.

- [Route] `POST /api/conductor`: write that `freshAtTokens` is checked only when the key is present, and what a non-boolean `on` gives (400 or ignored). `groupChatProj()` runs `mkdirSync` on every GET chat request (the EventSource and the history are polled); make the `mkdirSync` only on the POST and delivery paths.

### Edge cases the plan should address

- A first owner message to a conductor that has had no delivery — today it gives "This plan has no Claude session to continue yet." (`server.mjs:3463`).
- A session started by the owner, or a Fork, followed by the first batch — the intro must still come once per session.
- A `claude` that ends before the `result` of the batch turn — the events are lost or put back (decide, D5).
- A new session that is already above `freshAtTokens` — no notes-and-fresh loop.
- The owner runs `/compact` while `saving` is set — `saving` must be cleared.
- A message that the owner queued during the notes turn — the kill must not end its turn.
- The conductor waits on a permission card at night — the queue grows; `queued` shows it; the notes turn may never end.
- A group renamed or emptied while its conductor runs — `chatReattach()` kills it (`groupChatProj()` gives `null`), and the queue file stays in the old folder.
- A server restart between the kill of the old session and the start of the new one — two meta files for one key.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`chatStart`, `chatAttach`, `chatMessage`, `chatOnLine`, `chatRestart`, `chatState`, `chatContextRefresh`, `chatContext`, `chatIdle`, `chatReattach`, `chatRelayStart`, `loadChat`/`saveChat`/`chatFile`, `rootChat`, `planSessions`, `repoAllowRules`, `scoutConfirm`, `resolveProject`, `addEvents` (two callers, `server.mjs:2433`, `:2528`), `watchTick`, `ledgerState`, `ledgerFile`/`LEDGER_DIR`, `holdsLock`, `safeGroup`, `DASH_REPO`, the `/api/chat*` GET block `:3887-3901`, the POST guard `:3994`, `/api/ledger/open` `:3983`; `app.js` `chatBind`, `syncChat`, `chatMetaLoad`, `chatSetMode`, `chatLoad`, `chatItemHtml`, `chatSendMsg`, `chatMenu`, `hasChat`, `checklistHtml`, `renderChecklist`, `renderEmptyDetail`, `showChecklist`; docs sections "Chat with the agent", "Waits for and the event watcher", "Groups and the checklist")
- [ ] Reference implementation mirrored, deviations justified (`doneDir` missing from the pseudo project; root flag set only at delivery, not as `scoutConfirm()` does before the first message)
- [x] Breaking changes for changed symbols listed (consumer search done: `addEvents` callers, `/api/ledger` tests read named fields)
- [x] Wiring & registration matches the code (moving the six POST chat routes above the `!proj || !safeName(b.slug)` guard is safe: no earlier route matches `/api/chat/*`, and the cross-site check runs before all routes, `server.mjs:3781-3782`)
- [x] Scope stays inside the goal; no open decision is taken silently (the Shipyard open decision is taken by owner Q1 A and recorded in step 15)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (403 cross-site and 400 cases are there; the failed-send, fresh-session and no-watcher cases cannot pass or cannot fail as written)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [ ] Never stop processes by name respected (the cleanup and the "Stopped chat" kill are not defined in a way that works)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source; shapes listed by hand with consumers)
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261129-172837-conductor-chat-and-events.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fix D5 and step 7: chatMessage() returns { ok: true } before claude has started (chatStart() is synchronous; a claude that exits at start is seen only in done()). Either keep the sent batch on the chat (ch.batch), clear it at that turn's result, and put it back in front of the queue in done() when the chat ends without a result; or accept the loss and change the "At most once on a failed send" test to assert that. Keep one log line per group. (evidence: apps/dashboard/server.mjs:3505-3513, 3526-3559, 2919-2927)
2. Make the conductor a root chat from its first message, whoever sends it: in step 4, chatStart() sets a.root = true for proj.isGroup before the id line. In step 7, send the intro once per session (record the session that got it, for example a.introFor), not only when a.current is empty. Add an e2e case: the owner's first message to a new conductor gives { ok: true }, and the next batch holds the intro. (evidence: apps/dashboard/server.mjs:3462-3463, 3644-3656)
3. Make the fresh-session check see the current context: in step 7, when ch is open and idle, await chatContextRefresh(ch) before needsFresh(); and in the "Fresh session" test, set ctx.txt back to a small number after the new session starts. (evidence: apps/dashboard/server.mjs:3312-3321, 3433, 3443)

SHOULD FIX:
1. Stop a notes-and-fresh loop: skip needsFresh() for the session that the server started fresh until it has had one batch, or raise the 20,000 minimum and give the command that measured a new session's size. (evidence: plan D2, step 7)
2. Clear a.saving when needsFresh() is false and when the notes chatMessage() gives ok: false. (evidence: plan step 7)
3. Pass model: ch?.model || 'default' in the batch and notes messages, so a batch does not undo the owner's model. (evidence: apps/dashboard/server.mjs:3296-3297)
4. Add ch.bg.size to the busy check of step 7. (evidence: apps/dashboard/server.mjs:608, 3281)
5. Add doneDir to the groupChatProj() object, and clear chatSel when chatBind() binds a conductor (or ignore selection for a group chat). (evidence: apps/dashboard/server.mjs:3015-3018, 3581; apps/dashboard/page/app.js:1604, 1613-1614)
6. In the saving branch, do not kill while ch.busy is true again (an owner message queued during the notes turn); try again at the next result. Delete the old relay's meta file at the kill, so a restart cannot reattach the old relay. (evidence: apps/dashboard/server.mjs:3625-3628, 2937-2939)
7. Make "No watcher, no delivery" able to fail: send one owner message to the conductor on the DASH_WATCH_MS=0 server and assert the queued event is still in the file after its result. (evidence: apps/dashboard/server.mjs:2602)
8. In "Stopped chat", end the relay by writing {"relay":"kill"} to the socket named in the meta file; the meta file has no PID. (evidence: apps/dashboard/server.mjs:2924; apps/dashboard/chat-relay.mjs:9, 79, 89)
9. Replace "the existing after() cleanup ... is reused" with what conductor.test.mjs does: its own after() with the unique-socket cleanup of watcher.test.mjs, or the socket kill. (evidence: apps/dashboard/test/watcher.test.mjs:199-206)
10. Write that the new fake claude gives each start without --resume a new session id. (evidence: apps/dashboard/test/dashboard.test.mjs:50)
11. Use a dedicated marker (p.conductor: true) in chatWho()/hasChat() instead of p.group, and do not render the .cjump "view in diff" link for a conductor. (evidence: apps/dashboard/page/app.js:1135, 1267)
12. Split steps 7, 11, 12 and 13 into steps of 2–5 minutes.
13. In POST /api/conductor, check freshAtTokens only when the key is present, and say what a non-boolean on gives. Run mkdirSync in groupChatProj() only on the POST and delivery paths, not on every GET.
14. Add to the Browser test one real notes turn: check that the edit of ledger.md under ~/.claude/ needs no permission card, and say what happens when a notes turn waits on a card.

ADD THESE EDGE CASES:
- A first owner message to a conductor with no delivery yet.
- A session started by the owner or by Fork, then the first batch: the intro comes once.
- A claude that ends before the result of the batch turn.
- A new session already above freshAtTokens.
- The owner runs /compact while saving is set.
- An owner message queued during the notes turn.
- The conductor waits on a permission card at night: the queue grows, queued shows it.
- A group renamed or emptied while its conductor runs.
- A server restart between the kill of the old session and the start of the new one.

Do not change anything the validation did not flag.
```
