**Validation round:** 2

## Plan validation: 20261220-022334-telegram-two-way-bot.md

**Verdict:** APPROVE WITH CHANGES

The round-1 changes hold up against the code. The Resume checks in step 10 match `conductorResume()`. The fence, the error handling and the redaction are consistent. All the CTX keys, return shapes and signatures the plan names exist on main. One real gap is left: the saved `getUpdates` offset can make the bot stop hearing messages after a quiet week, or after a token change. Some test details are also wrong: case (i) fails as written, and case (p) cannot reach the code it tests.

### Blocking issues

- [Edge case / wrong data] The saved update offset never resets, so the bot can go deaf. Evidence: step 10 (plan line 143) reads `getUpdates(c, loadBot().offset, …)` and skips "the update when its `update_id` is lower than the fresh `offset`". `telegram-bot.json` keeps `offset` with no time and no bot identity (Contracts, plan line 78; `readBot()` in step 5, plan line 137). The Telegram Bot API docs for `Update.update_id` say: "If there are no new updates for at least a week, then identifier of the next update will be chosen randomly instead of sequentially." After a week with no message to the bot, which is normal for an owner who replies only now and then, the next `update_id` can be lower than the saved offset. Two things then go wrong. Telegram does not return the update, because `offset` asks only for ids at or above it. The local skip also drops it. The bot then hears nothing, and a restart does not help, because the offset is on disk. The same thing happens when the owner changes the token to a new bot: `setup.mjs` lines 16-25 keep the old file, and the new bot's ids can be lower. I could not check this live (a real bot is out of bounds for a review). The fix: save `offsetAt` (and the bot id, the part of the token before `:`, which is not secret) next to `offset`. When `offsetAt` is more than 24 hours old, or the bot id changed, use offset 0 and skip no update by id. Telegram keeps updates for only 24 hours, so offset 0 brings back no update that was already handled. Add a `bot.test.mjs` case and a `poll.test.mjs` case for each condition (an old offset with a lower `update_id` is handled; a new bot id resets the offset).

### Non-blocking concerns

- [Test gap: test fails as written] Case (i) (plan line 166) expects the status card HTML to hold `group shop: shop-api`, but `cardHtml()` of plan 1 step 2 (`.plans/20261218-133305-telegram-readable-cards.md:101`) bolds "a leading label of a later line (1 to 3 words of letters before a `:` that has a space … after it)". So the HTML is `<b>group shop:</b> shop-api` and the `includes` check fails. Step 15 (plan line 176) has the same risk for `group cd-tg: cd-tg-api, cd-tg-web` (it depends on whether `cd-tg` counts as a word of letters). Suggestion: check the text with the tags removed, or check `<b>group shop:</b> shop-api` exactly.
- [Test gap: case (p) cannot run] Case (p) (plan line 173) needs the loop of `pollTick()` ("the loop of `pollTick()` logs `telegram: poll failed` and goes on"). But step 14 (plan line 157) says "`onTick()` runs only in cases a and n", and step 12 exposes only `pollOnce: bot.pollOnce` (plan line 155). So the test cannot reach `pollTick()`. Suggestion: also expose `pollTick` for the tests, or let case (p) start the loop with `onTick()` and stop it by setting `holdsLock` to false before the test ends. A loop that keeps running holds the test process open with its waits.
- [Docs drift] `docs/plans-dashboard.md:852` says "A send that fails writes `telegram: send failed …` to the server log". Plan 1 step 9 (readable-cards plan line 108) uses the same text. Step 1 (plan line 133) changes the log line to `telegram: <method> failed …`, so a failed send logs `telegram: sendMessage failed …`. Step 16 does not update that line. Suggestion: keep `send failed` for `sendMessage` in `botCall()`, or update the guide line in step 16.
- [Fence] `endThread(group, msg)` (plan line 152) writes `telegram-bot.json` after the `await sendCard()` of `onConductorAsk()` (step 12, plan line 155). The fence rule of step 10 (plan line 142) covers "every bot state change … after an `await`", but `endThread` lists only "load, change, save, no `await`". Suggestion: say that `endThread` also checks `ctx.holdsLock()` first, so only the lock holder writes the file (as the round-1 decision F10 says).
- [Redaction test] Case (o) (plan line 172) checks only the status card and the note. The toast (`answerCallbackQuery` `text`) carries the same `failed: token=sk-test-0000` text. Step 10 says answers are redacted too (plan line 142). Suggestion: also check the toast in case (o).
- [Lock lost after the use mark] In the button path (plan line 146), the used mark is saved and then the lock can move during `await setButtons()`. The new lock holder then sees a used button, and the owner's tap gets no toast and starts nothing. The guide line of step 16 says only that a message or tap "just before a crash" can be lost. Suggestion: name a lock change in the same guide line, or do the `setButtons()` call after the action.
- [Imports] Step 10 lists the imports of `poll.mjs` (`envMs`, `redactFull`, the Telegram calls, `bot.mjs`), but the Resume check also needs `node:path` and `existsSync` of `node:fs` for the plan file (plan line 146). Suggestion: name them, or use `ctx.path` and `ctx.existsSync` (both are CTX keys, `server.mjs:519`) and add them to `TELEGRAM_NEEDS`.
- [Test fixtures] Step 15 (plan line 176) puts "a reply of chat 42" into the list. `parseUpdate()` needs `chat.type === 'private'` (step 5, plan line 137), so the e2e update must carry `chat: { id: 42, type: 'private' }` and `from.id: 42`. Suggestion: say so in step 15. Also, step 8's "exact lines" of `ledgerText()` depend on `Date.now()` through `runTimesText(run, now = Date.now())` (`features/conductor/conductor.mjs:315`), so give the plan row no `run`, or pin the time.
- [Context wording] Context (plan line 30) says Telegram "never answers HTTP 409". When the lock changes hands, or right after `npm run restart`, the old long poll can still be open at Telegram for up to 50 s, so the new holder can get one 409. Step 10 handles it (30 s wait), so the result is right; only the text is too strong.

### Edge cases the plan should address

- A quiet week or a new bot token with a saved offset (blocking item above). Without a fix, the bot can stop hearing messages for good.
- A callback answer that comes late. Telegram shows a spinner on the button until `answerCallbackQuery`. The Resume path calls `setButtons()`, the checks and `resumeRun()` (which awaits `pipelineLive()`) before the answer. When that takes long, Telegram can refuse the late answer. Answering first and then sending the result as the note would avoid it (the note already carries the result).
- The lock moves during `resumeRun()`. `before()` (plan line 146) checks the chat and the hold but not `holdsLock()`. This does no harm, because `POST /api/resume` runs on any dashboard (`features/launch/routes.mjs:706-712`) and the used mark and offset stop a second handle. It is listed only so that the run does not add a fence there by mistake.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (main: `resumeRun` and `RESUME_BUSY` `features/launch/routes.mjs:153-173,720`; `conductorResume` `features/conductor/ask-po.mjs:363-444`; `chatPost`/`chatSendOwner` `features/chat/chat-actions.mjs:487-509,538`; `ledgerState`/`groupChatProj` `features/checklist/routes.mjs:122,346,418`; `ownsConductors`/`NOT_OWNER` `features/conductor/routes.mjs:796`; `pipelineRunInfo().outcome` `features/plans/project-plans.mjs:233-246`; `PR_UPDATE_BUSY` `server.mjs:346`; `chats`, `parkedWorking`, `holdsLock`, `loadMeta`, `safeName`, `projByName`, `allProjects`, `launchNow`, `ledgerNow`, `conductorNow`, `chatMessage`, `pipelineRunInfo` in CTX `server.mjs:519-528`; `CONDUCTOR_SLUG` imported `server.mjs:55`; plan-1 names checked against its steps 1, 2, 3, 5, 6, 7, 9, 13)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `sendTelegram` only in `setup.mjs`, `routes.mjs`, `telegram.test.mjs`; the docs log line is the only drift, see above)
- [x] Wiring & registration matches the code (`KNOWN_USES` has `server.mjs` → `conductor` and `bin/dash.mjs` → `conductor`, `test/features.test.mjs:161-162`; deferred keys `chats`/`parkedWorking` pass the needs check, `server.mjs:535-537`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the inbound bot path covers another chat, case e)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` `.claude/settings.json:38` and `RUN_EXTRA_ALLOW` `auto-pipeline.sh:82`; `Bash(node .claude/scripts/changelog-validate.mjs*)` `.claude/settings.json:53`; no deny rule matches; all named test files exist or are new in the plan)

```
Update the plan at .plans/20261220-022334-telegram-two-way-bot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Stop a saved offset from making the bot go deaf. Telegram picks a random next update_id after a week with no updates, and a new bot token has its own ids, so a saved offset can be higher than every new id. Then Telegram returns nothing, and the local "lower than the offset" skip drops the update too. Save offsetAt and the bot id (the token part before ':') in telegram-bot.json next to offset. When offsetAt is more than 24 hours old or the bot id changed, call getUpdates with offset 0 and skip no update by id (Telegram keeps updates for only 24 hours, so nothing that was already handled comes back). Update Contracts, steps 5 and 10, and add a bot.test.mjs case and a poll.test.mjs case for each condition. (evidence: plan step 10 line 143, Contracts line 78; Telegram Bot API Update.update_id; features/telegram/setup.mjs:16-25)

SHOULD FIX:
1. Fix case (i) and the step 15 check for the label bold of plan 1's cardHtml(): "group shop: shop-api" shows as "<b>group shop:</b> shop-api". Check the text with the tags removed, or check the bold form. (evidence: .plans/20261218-133305-telegram-readable-cards.md:101; plan lines 166, 176)
2. Make case (p) reachable: expose pollTick for the tests, or let case (p) start the loop with onTick() and end it with holdsLock false before the test ends. Today step 14 says onTick() runs only in cases a and n. (evidence: plan lines 155, 157, 173)
3. Keep the log text "telegram: send failed …" for sendMessage in botCall(), or update docs/plans-dashboard.md:852 in step 16. (evidence: docs/plans-dashboard.md:852; plan line 133)
4. Say that endThread() checks ctx.holdsLock() before its write, as the step 10 fence rule asks. (evidence: plan lines 142, 152, 155)
5. In case (o), also check that the answerCallbackQuery text is redacted. (evidence: plan lines 142, 172)
6. Name the node:path and node:fs (existsSync) imports of poll.mjs, or use ctx.path and ctx.existsSync and add them to TELEGRAM_NEEDS. (evidence: plan lines 142, 146; server.mjs:519)
7. In step 15, give the reply update chat { id: 42, type: 'private' } and from.id 42. In step 8, give the plan row no run, or pin the time (runTimesText reads Date.now()). (evidence: plan lines 137, 140, 176; features/conductor/conductor.mjs:315)
8. In the step 16 guide line, also name a tap lost when the lock moves after the used mark. Soften Context line 30: one 409 can come when the lock changes hands or after a restart (step 10 handles it). (evidence: plan lines 30, 146, 177)

ADD THESE EDGE CASES:
- A quiet week, or a new bot token, with a saved offset: the next message is still handled.
- A late answerCallbackQuery: answer the tap first, then send the result as the note.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
