**Validation round:** 3

## Plan validation: 20261129-172837-conductor-chat-and-events.md

**Verdict:** NEEDS REWORK

The new carrier design (`ch.carrying` in memory, acked only by its own chat object) is sound against the relay replay and `chatReattach()`: `chat-relay.mjs:32` clears its replay buffer at each `result`, so a reconnect never replays an old `result`, and a reattached `ch` (built fresh in `chatAttach()`, `server.mjs:3483`) carries nothing. Two local defects break the delivery as written. Both have one-line fixes.

### Blocking issues

- [Edge cases / wrong behavior] The idle recheck after the context refresh always fails, so a batch never goes to an open chat. Evidence: step 6 sets `ch.lastLineAt = Date.now()` "for each stdout line" (`chatAttach()` stdout handler, `server.mjs:3494-3503`), and `chatContextRefresh()` waits for a `control_response` stdout line (`server.mjs:3312-3314`, resolved in `chatOnLine()` `server.mjs:3424-3426`). Step 12 then runs `await chatContextRefresh(ch)` and returns when `!chatIdleNow(ch)`, where `chatIdleNow()` needs 3 s with no line (D12). The refresh answer has just set `lastLineAt`, so the check fails each time. Why it breaks: an open conductor gets no batch until the 15-minute idle close (`CHAT_IDLE_MS`, `server.mjs:2802`). After the close, the next tick starts a new process with the fixed `acceptEdits`/`default` picks, so the owner's picks are lost. The tests "Busy chat…" ("within 5 s"), "A failed turn…" (resend at the next tick), "Pause after 3 fails", "Stop pauses", "Restart with a carried batch", "Fresh session" (the notes turn in the old session) and "Model and mode kept" all need delivery to an open chat, so they cannot pass. Fix: in step 6, set `ch.lastLineAt` only for lines that are not `control_response` (the answers to the dashboard's own requests are not activity of `claude`). Or record the time before the await and compare `lastLineAt` with it. Add a unit-level or e2e assertion that a batch reaches an open, idle chat within 5 s.
- [D11 contradiction] A failed `result` resends after 3.5 s, not at the next tick. Evidence: step 15 calls `conductorSoon(ch.proj.group)` after every `result` of a group chat. Step 14 puts a failed batch back in the queue in the same branch, and `conductorSoon` delivers 3.5 s later. This breaks D11 ("A failed delivery is never sent again at once … waits for the next watcher tick"). With the real `WATCH_MS` of 60 s (`server.mjs:2069`), three failures pause delivery in about 10 s. The test "A failed turn puts the batch back, no instant resend" fails ("no second copy of the batch before the next tick"). Fix: in step 15, skip `conductorSoon()` when `conductorAck()` has just failed a carried batch: for example, let `conductorAck()` return `'failed'` and call `conductorSoon()` only otherwise. Or keep a `ch.retryAfterTick`/group flag that `conductorDeliver()` honors when called from the timer.

### Non-blocking concerns

- [Edge case] A stopped batch is not paused when the interrupt's `result` is good. Step 14 checks `ch.stoppedByOwner` only in the failure branch. The existing fake ends an interrupted turn with `error_during_execution` (`apps/dashboard/test/dashboard.test.mjs:70-73`), but the plan's new fake does not say which `result` an interrupt gives. Suggestion: say that the fake answers an interrupt with `subtype: 'error_during_execution', is_error: true` (as the existing fake does). Also say that a Stop pauses whatever the `result` is, and clear `ch.stoppedByOwner` at each ack, so that a later failure on the same `ch` does not pause on an old Stop.
- [Edge case] A replaced chat object can ack another chat's batch. In `chatMessage()`'s 5 s close path (`server.mjs:3535-3539`), the old `ch` leaves `chats` while its process can still write. Step 11 then puts its `sending` lines back, and a new `ch` carries a new batch in the same `sending` file. A late `result` or exit of the old `ch` then deletes or moves the new batch. A late good `result` followed by a failure of the new `ch` loses the new batch. This is very unlikely (a killed process rarely writes a good `result`). Suggestion: in step 14, act on the `sending` file only when `chats.get(ch.key) === ch`, or when the carried batch id (for example the `at` of its first line, kept in `ch.carrying`) matches the file.
- [Edge case] A lost lock keeps a carrier forever. Step 14 returns before `ch.carrying = null` when `!holdsLock()`. When the server gets the lock again, step 11 sees that `ch` still carries and never puts the `sending` file back until that chat ends. Suggestion: clear `ch.carrying` before the `holdsLock()` return.
- [Robustness] `conductorAck()` runs inside the stdout data listener and the `exit` listener (`server.mjs:3494`, `3505-3514`). A throw there (a failed rename, an unexpected `fence()`) is an uncaught exception in an EventEmitter listener and ends the server. Suggestion: wrap both calls in try/catch with one log line.
- [Edge case] "New chat" on the conductor leaves `baseUsed` and `notes` of the old session. `chatRestart()` resets only `current` and `fork` (`server.mjs:3648-3651`), so the growth rule of D2 measures the new session against the old base. Suggestion: reset `baseUsed: null, notes: null, notesFails: 0` in `chatRestart()` for a group chat. Or let step 12 reset them when `a.context.session !== a.current?.id`.
- [Edge case] A turn that never ends (the existing fake's `hang`, `dashboard.test.mjs:97`) holds `ch.carrying`, so delivery waits until the owner clicks Stop (then the 8 s kill, `server.mjs:3628`) or the process ends. This is acceptable, but the conductor docs section should say that a turn that does not end blocks the next batches.

### Edge cases the plan should address

- An idle open chat gets its batch within the 3.5 s window. Without the fix above, only a closed chat ever gets one.
- A failed `result`: the next attempt comes only at the next watcher tick, never from `conductorSoon()`.
- Stop whose interrupt `result` is good: the chat is paused all the same, and `stoppedByOwner` does not leak into the next batch.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`chatOnLine`, `chatAttach` `done()`, `chatStop`, `chatMessage` close path, `chatReattach`, `lockState`/`holdsLock`/`fence`, `addEvents`, `safeGroup`, `/api/events` limit 1000, `/api/plan` "(plan not found)", page functions in `app.js`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `syncChat` callers `app.js:766,1172,3922`; `chatMetas[` at `app.js:1298,1302,1319,1636`)
- [x] Wiring & registration matches the code (POST chat lines `server.mjs:4022-4027` sit after the guard at `server.mjs:3994`; the plan routes `group` bodies before it)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (several e2e tests cannot pass with step 6 and step 15 as written)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261129-172837-conductor-chat-and-events.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 6, set ch.lastLineAt only for stdout lines that are not control_response (or have step 12 compare lastLineAt with the time taken before the await). Today, the answer of the dashboard's own get_context_usage request in step 12 resets the 3 s quiet time, so the idle recheck after the await always fails and an open conductor never gets a batch until the 15-minute idle close. Add an assertion that an open, idle conductor gets its batch within 5 s. (evidence: apps/dashboard/server.mjs:3312-3314, 3424-3426, 3494-3503, 2802)
2. In step 15, do not call conductorSoon() after a result that failed a carried batch (for example, conductorAck() returns 'failed' and the result branch then skips conductorSoon()), so a failure waits for the next watcher tick as D11 says, and the test "A failed turn puts the batch back, no instant resend" can pass. (evidence: plan steps 14-15; apps/dashboard/server.mjs:2069)

SHOULD FIX:
1. Say that the new fake claude answers an interrupt with subtype 'error_during_execution', is_error true (as the existing fake does). Say that a Stop pauses whatever the result is. Clear ch.stoppedByOwner at each ack. (evidence: apps/dashboard/test/dashboard.test.mjs:70-73)
2. In step 14, act on the sending file only when chats.get(ch.key) === ch or the carried batch id matches, so a chat object that chatMessage's 5 s close path replaced cannot delete or move a newer batch. (evidence: apps/dashboard/server.mjs:3535-3539)
3. In step 14, clear ch.carrying before the holdsLock() return. (evidence: plan step 14)
4. Wrap the conductorAck() calls in chatOnLine() and done() in try/catch with one log line. A throw in those listeners ends the server. (evidence: apps/dashboard/server.mjs:3494-3514)
5. Reset baseUsed, notes and notesFails when the conductor gets New chat (chatRestart), or when the saved context session is not a.current.id. (evidence: apps/dashboard/server.mjs:3648-3651)

ADD THESE EDGE CASES:
- An idle, open conductor gets its batch within the 3.5 s window.
- A failed result is retried only at the next watcher tick.
- A Stop whose interrupt result is good still pauses delivery, and the flag does not leak into the next batch.
- A turn that never ends blocks the next batches until Stop (say it in the docs section).

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
