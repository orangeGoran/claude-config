**Validation round:** 2

## Plan validation: 20261129-172837-conductor-chat-and-events.md

**Verdict:** NEEDS REWORK

The round 1 rewrite fixed the root chat, the intro, the room, the `doneDir`, the model and mode, and the growth rule correctly. The new delivery state machine (steps 11–14) has gaps. In some of them a batch is lost (this breaks D5). In others delivery stops until the chat closes, a failure loop resends at once, or a test cannot fail.

### Blocking issues

- [Edge cases / D5] `a.deliver` is never cleared when step 11 puts an uncarried `sending` file back, and step 11 then returns "when `a.deliver` is set". The delivery stops for good. — Plan step 11: "when the `sending` file has lines and no live turn carries it (`!a.deliver` or no `ch`), put its lines in front of the queue and delete it. Return … when `a.deliver` is set". Ways to get there: (1) the relay died while the server was down, so `chatReattach()` drops the meta file (server.mjs:2936) and there is no `ch`; (2) `chatMessage()` stops waiting for a closing chat after 5 s and calls `chats.delete(key)` (server.mjs:3537-3538), so the later `done()` returns early (server.mjs:3506) and never acks; (3) the "off" path in step 11 deletes the files but not `deliver`. — After any of these, every later `conductorDeliver()` returns at once, and no batch is ever sent again. — Fix: when step 11 puts the `sending` lines back (or deletes them because the conductor is off), save `deliver: null` in the same write. Add a test: write `ask/conductor.json` with `deliver: { kind: 'batch', … }` and a `sending` file, start a server with no relay, check that the line is delivered.

- [Edge cases / D5] The turn match `ch.turnsEnded >= a.deliver.turn` compares a per-process counter with a saved number from another `ch`. After a restart, or after a chat that replaced the old one, the server acks the wrong turn. — `chatAttach()` makes every `ch` with `turnsEnded: 0` (server.mjs:3484), and `sentTurns` starts unset. The relay replays the last `result` line first: on a `result` it clears `turn` and then pushes that `result` (chat-relay.mjs:32,36), and a new connection gets `turn` again (chat-relay.mjs:81). — (a) A batch is held in a turn. The server restarts and `chatReattach()` attaches. The replayed old `result` gives `turnsEnded = 1` and runs `conductorAck(ch, <old turn's ok>)`. When `deliver.turn` is 1, the server deletes `sending` while the batch turn still runs. When it is above 1, no ack ever comes, and with B1 delivery stops. The plan's test "Restart with a carried batch" passes or fails depending on the turns that ran before it. (b) After the 5 s close path (server.mjs:3537-3539), a new `ch` counts the owner's turns from 0. Its first good `result` reaches `deliver.turn` and deletes a batch that no turn carried, so the batch is lost. — Fix: save the identity of the `ch` with `deliver` (for example a random `ch.id` set in `chatAttach()`). Ack only on the first `result` of that same `ch` after the send. For any other `ch`, including a reattached one, treat the batch as not carried: put it back and clear `deliver` (D5 allows a duplicate). Or, on reattach, skip the replayed `result` lines that come before the first new line. Say which one in step 14 and in Reference implementation → Deviations.

- [Edge cases / Q2 A] `chatIdleNow()` needs `turnsEnded >= sentTurns`. A message the owner queues during a turn is answered in that same turn (one `result` for both), so the counter stays behind for the life of the process. — The repo models this behaviour of claude: dashboard.test.mjs:92-94 ("a message that comes during a turn is answered in that turn: one result for both"), server.mjs:3401-3402. The page offers it as the "Queue" button (app.js:1499). — After one queued message, `chatIdleNow()` stays false until the idle close (`CHAT_IDLE_MS` = 15 minutes, server.mjs:2802). The 15 minutes start again with each owner message. So no batch arrives while the owner works with the conductor, which goes against the Goal ("one batch message when the chat is idle"). — Fix: do not count sends. Use `!ch.busy && !ch.closing && !ch.waits.size && !ch.bg.size` plus a short settle after the last `result` (for example 2 s with no `message_start`, because queued messages start their own turn at once: dashboard.test.mjs:69-75). Add a test: the owner sends `hold`, queues one message, stops, and then a batch arrives within one or two ticks.

- [Edge cases / Q2 A] Step 12 waits for `await chatContextRefresh(ch)` (up to 20 s, server.mjs:3238). Then it sends or kills with no new idle check. — The parent plan's Q2 A says "It never sends an event into a turn that runs" (.plans/20261129-172836-conductor-parent.md:25). During the wait the owner can send a message, so the batch goes into a running turn, or the notes-done kill ends the owner's turn. Also, steps 12 and 13 save `{ ...a, … }` with the `a` read in step 11, before the wait. That old copy overwrites the `context` that `chatContextRefresh()` just saved (server.mjs:3318-3319), and the `current`/`own` that `chatOnLine()` saves (server.mjs:3383-3392). — Fix: after each `await`, read `ch = chats.get(key)` again, check `chatIdleNow(ch)` and that it is the same `ch`, and return if it is not. Make every save of the chat state "`loadChat()`, change one field, `saveChat()`" with no `await` in between. After the fresh reset, use the new `a` for the room in step 13.

- [Edge cases] A failed turn resends at once, with no limit. — Step 14: on a failure `conductorAck()` puts the batch back, then runs `setTimeout(() => conductorDeliver(group)…, 0)`. (1) `exit-at-start` (in real use: claude not logged in, a broken binary): `chatRelayStart()` returns at once (server.mjs:2919-2927), so `chatMessage()` gives `ok: true` and `done()` acks a failure. The server then starts the next relay at once, in an endless loop of process starts. (2) A `result` that keeps failing (for example an API error) gives one paid turn after another. (3) The owner clicks Stop on a batch turn. The interrupt ends it with `error_during_execution` (server.mjs:3625-3626, app.js:1527 "Stopped"), and the same batch comes back at once, so Stop does not stop. Also, the test "A claude that ends at start" expects "one log line names the group", but only a `chatMessage()` `ok: false` writes that line (step 13), and a start failure never gives `ok: false`. — Fix: after a failed ack, do not run `conductorDeliver()` again at once; wait for the next watcher tick. Log once per group in `conductorAck()` too, until a send works. Cap the tries of one batch (as the notes turn has 2): after n failed turns, keep it in the queue, stop the tries, and show it in `conductor` of `GET /api/ledger`. Decide what an owner Stop means (recommended: the batch counts as delivered), and add a test.

- [Tests] The test "No watcher, no delivery" cannot fail. — `conductorAck()` "does nothing unless `a.deliver` is set" (step 14), and the owner's `hello` turn sets no `deliver`. So nothing calls `conductorDeliver()` outside `watchTick()`, and with `DASH_WATCH_MS=0` `watchTick()` never runs (server.mjs:2602). The `holdsLock()` check is never reached. Round 1 F16 is not fixed. — Fix: let the test write `ask/conductor.json` with a `deliver` of the same `ch`, or of none, plus a `sending` file. Or let the `result` branch of an idle group chat call `conductorDeliver()`; that also sends a waiting batch right after an owner turn ends. Then state what the test asserts.

- [D7] `conductorAck()` has no `holdsLock()`/`fence()`. — Each dashboard has its own chats (`CHAT_DIR` per port, server.mjs:2875), but all of them share `groups/<g>/ask/conductor.json` (`chatFile()` under `stateDir`, server.mjs:2963) and the queue files. Example: the owner chats with the conductor on a second dashboard that does not hold the lock. A `result` there runs `conductorAck()`, which deletes or puts back the `sending` file and clears the `deliver` of the lock holder. That breaks D7 ("Only the dashboard that holds the watcher lock writes the queue and the `sending` file") and can lose a batch. — Fix: `conductorAck()` returns unless `holdsLock()`, and calls `fence()` before each write. Extend the "two dashboards" test: the owner's turn on the second server does not change `sending` or `deliver`.

### Non-blocking concerns

- [Wiring] Step 14 does not say where in the `result` branch `conductorAck(ch, ch.last.ok)` goes. `ch.last` is set at server.mjs:3441, after `turnsEnded++` (3437). — Write "after the `ch.last = …` line" (the end of the branch works).
- [Discrepancy] Step 8, "the part after the last `-` of the name": the names are `<12 hex>-<Date.now().toString(36)>.json` (server.mjs:2922), so the code must strip `.json` and compare with `parseInt(…, 36)`, not as strings.
- [Tests] The fake `claude` reacts to "text contains `hold`/`fail`". The fixed intro and `SAVE_NOTES_TEXT` can contain those words (the page calls the ledger's rules "holds", app.js:5506), and then every intro turn holds or fails. Use unique markers (`FAKE-HOLD`, `FAKE-FAIL`). Also: "`fail next` sets a flag" goes against "fails when the text contains `fail`"; "Notes turn fails twice" names no mechanism in the fake (`SAVE_NOTES_TEXT` has no marker), so use a file flag as for `ctx.txt`; the restart test must start the new server on the same port (`CHAT_DIR` is per port, server.mjs:2875); "no start with its port's chat folder" cannot be read from the fake's log (argv and cwd do not hold it), so check that `chats/<port2>/` has no meta file.
- [Contracts] Step 13 does not give the `dashCmd` for `introText()`. It must have `--port <PORT>` (the step 5 example uses `--port 4899`; a test server is on another port). The D3 allow-rule prefix still matches.
- [Page] app.js:1305 `ch.p.project !== p.project` (in `chatMetaLoad()`) and app.js:1617 `keepTab(c.key)` also read the plan form. Add them to step 17/18 or say why they are safe for a group key.
- [Edge cases] `notes: 'done'` stays set when the context falls again (an owner `/compact`). The next time the session reaches the limit it is renewed with no notes turn. Reset `notes` when `needsFresh()` is false.
- [Edge cases] A conductor that waits on a permission card (D3) has no alert: `chatWaits` exists only for plan keys in `/api/state` (server.mjs:608-609). No batch goes out until the owner opens the checklist. At a minimum, say this in the docs, or show it in the Conductor box.
- [Discrepancy] Step 2 `submodule-behind` → "pin <pin>, upstream <tip>": the docs table has both `tip` and `upstream` (docs/plans-dashboard.md:369). Name the field that is printed.

### Edge cases the plan should address

- The relay died while the server was down, and `deliver` is saved — the batch must go back and `deliver` must clear (B1).
- A reattach while a batch turn runs, and a reattach after it ended while the server was down. The relay replays the last `result` in both cases (B2).
- The owner queues messages during a conductor turn (B3).
- The owner sends during the `await chatContextRefresh()` of step 12 (B4).
- `claude` cannot start, a `result` fails each time, the owner clicks Stop on a batch turn (B5).
- A second dashboard holds the conductor chat (B7).
- The group loses its last project while a `setTimeout` delivery waits: `groupChatProj()` gives `null` (step 11 reads `gp.name`).

Answers to the focus questions: an interrupt gives a `result` (`error_during_execution`). A turn that ignores the interrupt ends with the process after 8 s (server.mjs:3625-3628), so `done()` sees `busy` and acks a failure, which is correct. `/compact` is a turn with a `result` (server.mjs:3309), and `chatMessage()` counts it, which is correct. `ch.last` is set before the end of the branch. The intro (step 7) and the room (step 13) match while `a` is fresh; they differ only with the old `a` after the reset (B4), and the overflow then is at most about 2,000 characters. The fresh reset (`own: []`, `current: null`) works with `planSessions()` (server.mjs:2999 counts only `a.own` for a root chat), `chatTranscript()` (`null` until the new id comes), `chatContext()` (`null`) and `followVscodeCopy()` (returns at once with no `current`, server.mjs:2977). The step order builds after each step.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (the turn-matching deviation still needs a line once B2 is fixed)
- [x] Breaking changes for changed symbols listed (consumer search done: `chats` has no iteration; `addEvents()` callers; `/api/ledger` consumers)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (401/404 do not apply, with the reason given)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the "No watcher" test cannot fail; the fake markers are fragile)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261129-172837-conductor-chat-and-events.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 11, save `deliver: null` in the same write that puts an uncarried `sending` file back in the queue, and in the "off" path. Today step 11 then returns "when a.deliver is set", so delivery stops for good. Add a test that starts with a saved `deliver` and a `sending` file and no relay. (evidence: plan step 11; server.mjs:2936, 3506, 3537-3538)
2. Replace the turn match `ch.turnsEnded >= a.deliver.turn` with an identity match. Save a per-process id of the `ch` in `deliver`, and ack only on the first `result` of that same `ch` after the send. Treat a batch saved under another `ch` (including a reattached one, whose relay replays the last old `result` first) as not carried: put it back and clear `deliver`. Note this in Reference implementation → Deviations. (evidence: server.mjs:3484; chat-relay.mjs:32,36,81; server.mjs:3537-3539)
3. Drop the `sentTurns` count from `chatIdleNow()`. A message queued during a turn is answered in that same turn, so the count stays behind until the 15-minute idle close. Use not busy, not closing, no waits, no background tasks, plus a short settle after the last `result`. Add a test with one queued owner message. (evidence: dashboard.test.mjs:92-94, 69-75; server.mjs:3401-3402, 2802; app.js:1499)
4. In step 12, after `await chatContextRefresh(ch)`, read `ch` again and check `chatIdleNow()` and that it is the same `ch` before you send or kill. Make every chat-state save "loadChat, change one field, saveChat" with no await in between. Use the new `a` for the room in step 13 after the reset. (evidence: server.mjs:3238, 3318-3319, 3383-3392; conductor parent Q2 A line 25)
5. In step 14, do not run `conductorDeliver()` at once after a failed ack; wait for the next tick. Log once per group in `conductorAck()` until a send works (the "ends at start" test expects that line, and `chatMessage()` never gives ok:false for a start failure). Cap the failed tries of one batch, and decide what an owner Stop on a batch turn does (recommended: the batch counts as delivered), with a test. (evidence: server.mjs:2919-2927, 3625-3626; app.js:1527)
6. Make the test "No watcher, no delivery" able to fail. Either seed `deliver` and `sending` so that `conductorAck()` calls `conductorDeliver()`, or let the `result` of an idle group chat call `conductorDeliver()`, and state that. (evidence: plan step 14 "does nothing unless a.deliver is set"; server.mjs:2602)
7. Make `conductorAck()` return unless `holdsLock()`, and call `fence()` before each write, so a second dashboard with the conductor chat open cannot change `sending` or `deliver`. Extend the two-dashboard test. (evidence: server.mjs:2875, 2963; plan D7)

SHOULD FIX:
1. In step 14, say that `conductorAck(ch, ch.last.ok)` goes after the `ch.last = …` line of the result branch. (evidence: server.mjs:3437-3441)
2. In step 8, strip `.json` and compare the start part with `parseInt(…, 36)`. (evidence: server.mjs:2922)
3. Give the fake `claude` unique markers (`FAKE-HOLD`, `FAKE-FAIL`) and a file flag for "fail the next N answers". Fix the "fail next" contradiction. Start the restart test's new server on the same port. Check the second server by an empty `chats/<port2>/`, not by the fake's log. (evidence: app.js:5506 "holds"; server.mjs:2875)
4. In step 13, give the `dashCmd` of `introText()` as `node <DASH_REPO>/apps/dashboard/dash.mjs --port <PORT>`.
5. Add app.js:1305 (`ch.p.project !== p.project`) and app.js:1617 (`keepTab(c.key)`) to steps 17/18, or say why they are safe.
6. Reset `notes` when `needsFresh()` is false, so a later renewal gets its notes turn.
7. Say in the docs, or show in the Conductor box, that a conductor waiting on a permission card gets no alert. (evidence: server.mjs:608-609)
8. In step 2, name the `submodule-behind` field that is printed (`tip` or `upstream`). (evidence: docs/plans-dashboard.md:369)

ADD THESE EDGE CASES:
- The relay died while the server was down, with `deliver` saved.
- A reattach while the batch turn runs, and after it ended while the server was down (the replayed last result).
- The owner queues messages during a conductor turn.
- The owner sends during step 12's await.
- claude cannot start; a result fails each time; the owner clicks Stop on a batch turn.
- A second dashboard holds the conductor chat.
- The group loses its last project while a delayed delivery waits (`groupChatProj()` gives null).

Do not change anything the validation did not flag.
```
