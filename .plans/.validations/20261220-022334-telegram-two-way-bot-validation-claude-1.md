**Validation round:** 1

## Plan validation: 20261220-022334-telegram-two-way-bot.md

**Verdict:** APPROVE WITH CHANGES

Plan-1 names (cardHtml, cardPlain, CARD_TEXT_MAX, the html option, eventTexts cards, send(c, cards), state.held, holdMs, asksOn, conductorLive, async onConductorAsk(group, text, { open }), dashUrl/selQuery/ledgerNow needs, redactFull) were checked against the steps of `.plans/20261218-133305-telegram-readable-cards.md` (steps 1, 2, 3, 5, 6, 7, 8, 9, 11, 12, 13), not against main. Everything else was checked against main.

### Blocking issues

- [Edge case / owner decision 1B] The Resume button can resume a run that is no longer stopped, and can end a working plan chat. — `apps/dashboard/features/plans/plan-detail.js:219` and `:224` (the page shows ▶ Resume only for `stt === 'stuck'`, or `'review'` with `waitsForAnswer(p)`); `apps/dashboard/features/launch/routes.mjs:153-170` (`resumeRun()` checks only the resume set, `starting`, `pipelineLive()` and `prUpdateHeld()`); `apps/dashboard/features/launch/routes.mjs:66` (`runLauncher()` calls `ctx.chatEnd(proj, s)`); `apps/dashboard/features/conductor/ask-po.mjs:375-377` and `:427-428` (the other non-page caller, `conductorResume()`, refuses while the plan's chat works, because the launcher ends the chat). — The plan's step 10 (button `resume`) only checks `projByName`, `hasPipeline` and `safeName`. A button is valid for 7 days. In that time the owner can resume from the dashboard, the run can end with a PR, and a tap then starts `auto-pipeline.sh --resume` on a finished run (`.claude/scripts/auto-pipeline.sh:1573-1579` needs only the worktree and the report), which uses usage and can push again. A tap can also end a plan chat that the owner works in on the Mac. The page's state gate is part of "the dashboard button" of decision 1B. — Fix: before `resumeRun()`, refuse with a fixed text when the plan file is not in `proj.plansDir` any more, or when `ctx.pipelineRunInfo(proj, slug)` is null or its `outcome` is not a stopped outcome (failed or blocked, the same rows that give `stuck`/`review` on the page). Pass a `before()` to `resumeRun()` that refuses while the plan's chat works (`ctx.chats.get(key)` busy, waits or bg, or `ctx.parkedWorking(key)`), as `conductorResume()` does. Add `pipelineRunInfo`, `chats` and `parkedWorking` to `TELEGRAM_NEEDS` (they are in `CTX`: `apps/dashboard/server.mjs:523-524`). Add poll.test cases: a run whose report says done gives the refusal and no `resumeRun`; a working plan chat gives the refusal.

- [Hard rule: apps/dashboard/AGENTS.md] A new start path outside the launch gate does not check the usage hold. — `apps/dashboard/AGENTS.md:54` ("A path that starts runs without the gate reads `ctx.launchNow()?.quotaHoldNow?.()` itself and holds while it is not null"); `apps/dashboard/features/conductor/ask-po.mjs:378-381` (the conductor resume checks the owner's ⏸ Hold and the usage hold). — The Telegram Resume is a new path that starts a run without the gate. The plan mirrors `/api/resume`, which does not check it, but the rule names new paths. An owner who taps Resume on the phone cannot see the usage hold. — Fix: in the `resume` action, refuse with `the Claude usage hold is on: <reason>` when `ctx.launchNow().quotaHoldNow?.()` is not null, and refuse `held by you` when `ctx.loadMeta(proj)[slug]?.hold` is set (also inside `before()`, as `ask-po.mjs:430`). Add `loadMeta` to `TELEGRAM_NEEDS`. Add a poll.test case for each refusal. Record the deviation from `/api/resume` in Reference implementation.

### Non-blocking concerns

- [Breaking change / test] `botCall()` defines `ok` as "`r.ok` and the JSON `ok`" (step 1). The existing test fakes answer with no `json()` (`apps/dashboard/features/telegram/telegram.test.mjs:34` `({ ok: true, status: 200 })`), so `sendTelegram` would give false and the existing assertion at line 35 fails. Also a missing `json` must not be logged as "no answer". — Say: with no JSON body, `ok` is `r.ok`; the JSON parse has its own try, separate from the request error.
- [Edge case: cross-process write] `telegram-bot.json` holds the poll offset, the `used` marks and the cards. `sendCard()` does load-add-save in every dashboard that sends a card (3A: a second dashboard still sends). A second dashboard that saves between the poller's offset save and the next `getUpdates` writes back the old offset and can drop a `used` mark, so one update or one button can act twice. — Keep the offset and the used marks in a file that only the lock holder writes (for example `telegram-poll.json`), or record cards only in the lock holder. Not verified which non-holder paths send rule cards today (`addEvents()` callers were not traced).
- [Edge case: offset check] Step 10 says "for each update with `update_id >= offset`" and then "load, set offset, save". Do the `update_id >= offset` check on the fresh load inside that sync block, so two `pollOnce()` calls (the loop and a test call, or a future second caller) never handle one update twice.
- [Test harness] poll.test case (n) calls `onTick()` with the lock held, which starts the background loop (step 12) while later cases drive `pollOnce()` directly; the loop then reads the fake's update list too. — Run case (n) with `holdsLock` false during `onTick()` (the release does not need the lock), or end the loop before the next case, and say so in step 14.
- [Test harness] The plan-1 ask e2e test (`conductor-conductor-settings.test.mjs` first test, changed by plan 1 step 13) now also gets `getUpdates` calls from the poll loop. Step 15 should say that its fake counts only `/sendMessage` requests and answers `getUpdates` with `{"ok":true,"result":[]}`.
- [Edge case: thread race] `onConductorAsk()` calls `bot.endThread(group)` after an awaited send. An owner reply that lands during that send writes a new thread, and `endThread` removes it. — End the thread only when its `msg` is the one that was used.
- [Edge case: old updates] After the dashboard was down for hours, `getUpdates` gives presses and replies up to 24 hours old (a callback query has no date). A reply goes to the conductor late with no note. — Consider ignoring a `message` whose `date` is older than, for example, 1 hour (answer with a note), or say in Decisions that a late update acts.
- [Edge case: reply that is a command] `parseUpdate` gives `reply` before `command`, so `/status shop` as a reply to a conductor card goes to the conductor chat as a slash command text. — Say which one wins; the test (f)/(i) cases do not cover it.
- [Edge case: refused token] `getUpdates` HTTP 401/404 (token revoked) gives a 5 s retry and one log line every 5 s for ever. — Use a longer wait (as for 409) for 401/403/404.
- [Callback answer time] The button path awaits `setButtons()` (up to 10 s) and `resumeRun()` before `answerButton()`. Consider `answerButton` timing; Telegram shows a spinner until the answer.
- [Data shape] `ledgerText(d)` gets the in-process object of `ledgerState()`, `dash ledger` gets it after JSON (`apps/dashboard/bin/dash.mjs:121`). Values such as `undefined` or Date objects can print differently. The test of step 8 uses a plain made-up object, so it cannot catch it. — Pass `JSON.parse(JSON.stringify(d))` or say why the shapes are the same.
- [Wiring] `server.mjs` gets a new import of a conductor feature file (`./features/conductor/ledger-text.mjs`). The pair `server.mjs → conductor` exists (`apps/dashboard/test/features.test.mjs:161`), so the test passes, but `apps/dashboard/AGENTS.md:14` wants such uses to shrink. — Consider `ledgerText` on the conductor feature's return object (`CTX.ledgerText: (...a) => features.conductor.main.ledgerText(...a)`) or say why the import is better.
- [Docs: current state] Step 16 writes "plan 2 ... is written" into `docs/roadmap.md:72`. After this PR merges, plans 1 and 2 are built. — Write the state after the merge (plans 1 and 2 built; plan 3 not written yet).
- [Commands / verify scope] How to verify runs only `conductor-ledger.test.mjs` of the `dash ledger` output tests. `grep -rln "'ledger'" apps/dashboard/features` also gives `conductor-lead-slots.test.mjs`, `conductor-sprints-a.test.mjs`, `watcher-sprints.test.mjs`, `watcher-contracts-jump.test.mjs`, `routes-ledger.test.mjs`. The full suite of the pipeline covers them; consider naming the ones that read `dash ledger` text.
- [Plan header] `Lane: full (R1 size: 16 files ...)`, the Affected files list has 17 entries. Not verified how `lane-check.mjs` counts (changelog may not count).
- [Steps] Step 10 uses `envMs` and `redactFull` in `poll.mjs`; name their imports (`../../core/env.mjs`, `../../core/watch.mjs`). `getUpdates()` must forward `fetchFn` to `botCall()`.
- [Tests] No case for `/status` with no arg and exactly one group (the status card), for the 24 h thread limit, or for a reply to a card with no record (help text).

### Edge cases the plan should address

- A Resume tap on a run that ended or was resumed from the Mac in the 7 days — must not start the launcher.
- A Resume tap while the plan's chat works on the Mac — the launcher ends the chat.
- The usage hold and ⏸ Hold during a Resume tap.
- Two processes that write `telegram-bot.json` (offset and used marks).
- Updates that are hours old after a downtime.
- An owner reply during the awaited send of the conductor card (thread end).
- A reply whose text is a `/command`.
- A revoked bot token (401) in the poll loop.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (main: `resumeRun`, `RESUME_BUSY`, `PR_UPDATE_BUSY`, `chatMessage`, `chatPost`, `ownsConductors`, `NOT_OWNER`, `ledgerState` (not exported yet, as the plan says), `groupChatProj`, `CONDUCTOR_SLUG` (imported by server.mjs:55), `planRow`, `enginesText`, `world`, `tick`, `until`, `relaySocks`, `killRelay`, `stop`, `users()`, the launch-line lock check at launch/routes.mjs:577; plan-1 names in plan 1's steps)
- [ ] Reference implementation mirrored, deviations justified (the `/api/resume` mirror leaves out the page's state gate and the usage hold; see blocking items)
- [x] Breaking changes for changed symbols listed (consumer search done: `sendTelegram` in setup.mjs and routes.mjs; `TELEGRAM_NEEDS` only in rules.test.mjs and features/index.mjs)
- [x] Wiring & registration matches the code (no new feature-to-feature import; `bin/dash.mjs → conductor` and `server.mjs → conductor` are in KNOWN_USES)
- [x] Scope stays inside the goal; no open decision is taken silently (Launch and Allow / Deny stay in plan 3; Waits for line present)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; the inbound table covers another chat id; the refusal cases of the blocking items are missing)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (roadmap line says "written" for the state after the merge)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:38 and RUN_EXTRA_ALLOW; `Bash(node .claude/scripts/changelog-validate.mjs*)` in .claude/settings.json:53; all named test files exist or are created by the plan or plan 1)

```
Update the plan at .plans/20261220-022334-telegram-two-way-bot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 10 (button action `resume`), refuse before resumeRun() when the plan file is gone from proj.plansDir, or ctx.pipelineRunInfo(proj, slug) is null, or its outcome is not a stopped outcome (the rows that the page shows as stuck or review); pass a before() to resumeRun() that refuses while the plan's chat works (ctx.chats.get(key) busy/waits/bg, or ctx.parkedWorking(key)), as conductorResume() does. Add pipelineRunInfo, chats and parkedWorking to TELEGRAM_NEEDS, the Wiring table and the fake ctx of steps 13 and 14, and add poll.test cases for a finished run and a working chat (evidence: apps/dashboard/features/plans/plan-detail.js:219,224; apps/dashboard/features/launch/routes.mjs:66,153-170; apps/dashboard/features/conductor/ask-po.mjs:375-377,427-428).
2. In the same action, refuse when ctx.launchNow().quotaHoldNow?.() is not null (the Claude usage hold) and when ctx.loadMeta(proj)[slug]?.hold is set (also inside before()); add loadMeta to TELEGRAM_NEEDS, add a poll.test case for each refusal, and write the deviation from /api/resume in Reference implementation (evidence: apps/dashboard/AGENTS.md:54; apps/dashboard/features/conductor/ask-po.mjs:378-381,430).

SHOULD FIX:
1. In step 1, say that `ok` is r.ok when the answer has no JSON body, and that the JSON parse has its own try, so the existing fakes with no json() still give true (evidence: apps/dashboard/features/telegram/telegram.test.mjs:34-35).
2. Keep the poll offset and the used marks out of the file that every dashboard's sendCard() writes (a file only the lock holder writes), or record cards only in the lock holder (evidence: plan step 11 and decision 3A).
3. In step 10, check `update_id >= offset` on the fresh load inside the sync block that saves the offset.
4. In step 14, run case (n) with holdsLock false during onTick(), or stop the loop before the next case.
5. In step 15, say that the plan-1 ask e2e fake counts only /sendMessage requests and answers getUpdates with {"ok":true,"result":[]}.
6. In step 12, let endThread(group) remove the thread only when its msg is the one used for the send.
7. In step 16, write the roadmap line as the state after the merge (plans 1 and 2 built; plan 3 not written yet) (evidence: docs/roadmap.md:72).
8. In step 10, use a long wait (as for 409) for getUpdates HTTP 401/403/404.
9. In step 10, name the imports of envMs (../../core/env.mjs) and redactFull (../../core/watch.mjs); getUpdates() forwards fetchFn to botCall().
10. Pass ledgerText() a JSON copy of ledgerState() (or say why the in-process object prints the same as dash ledger) (evidence: apps/dashboard/bin/dash.mjs:121).

ADD THESE EDGE CASES:
- Updates hours old after a downtime (a late reply to the conductor): ignore or note.
- A reply whose text starts with "/" (reply or command: which wins).
- /status with no arg and exactly one group gives the status card (test).
- A reply to a card with no record gives the help text (test).
- The 24-hour thread limit (test).

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
