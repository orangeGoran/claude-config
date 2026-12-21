**Validation round:** 2

## Plan validation: 20261220-182321-telegram-launch-and-allow.md

**Verdict:** APPROVE WITH CHANGES

Round 1 fixes are mostly correct against the code. Confirmed:
- `sprintHold(group, text, project)` is in the returned object of `features/conductor/routes.mjs` (lines 580 and 817), and `conductorNow()` gives `features.conductor.main` (server.mjs:531).
- `mergeWait` is in the sprints object (`features/sprints/routes.mjs:786`), and `sprintsNow()` gives `features.sprints`.
- `quotaHoldNow` is on the launch object (`features/launch/routes.mjs:722`).
- `loadWatch`, `gitRaw(wt, args, timeout)` (which resolves `{ ok, code, out, err }`), `planBase(content)` and `pipelineBase(proj)` are in CTX (server.mjs:268, 355, 423-439, 522-531).
- Every planned `TELEGRAM_NEEDS` key is in CTX: ASK_BUTTONS, pipelineModes, hasMasterMarker, parseWaitsFor, ownerQuestions, poQuestions, worktreeOf, prUpdateHeld, chatNow, queueOn, loadWatch, gitRaw, planBase and pipelineBase. `chatAnswer` is new and is in `chatActionsRoutes()`'s return (chat-actions.mjs:548).
- `chat-session.mjs` reaches `ctx.telegramNow`: CTX has `telegramNow` (server.mjs:531), `features/chat/index.mjs:12-13` passes a Proxy over CTX, and `routes-chat-session.test.mjs:16-19` reads the keys from the source, so the `CHAT_SESSION_NEEDS` addition is required and enough.
- The `tgAsked` save does not conflict with `noteAsk()`'s `rung` save. Both are synchronous load-spread-save of the same chat file (watcher-notify.mjs:191-194), and every other writer spreads `loadChat()` too. `onAsk()` runs after `noteAsk()` returns, so the load sees `rung`.

The remaining findings are below.

### Blocking issues

- [Edge case / wrong data] The ask card has no total length budget, so a long card is lost. Evidence: telegram.mjs:48 (`CARD_TEXT_MAX = 3500` cuts only the text), telegram.mjs:171-176 (an HTML 400 falls back to the plain `text` with no cut), and Telegram's 4096-character message limit. Step 5 makes `code` "never cut". Step 9 allows a 3000-character command and puts the description, which has no length limit, in the text. A 3000-character command with a description of about 1000 characters exceeds 4096. Both the HTML send and the plain fallback are refused, so the owner gets no card. `tgAsked` was saved before the send (step 9), so the card is never tried again. Fix: in step 9, cut the description to a fixed length (for example 200 characters, with `…`). In step 5 or step 9, when the text plus `code` is longer than about 3900 characters, drop `code` and the buttons (the "no buttons" card). Add a test with a 3000-character command and a 1500-character description: the card has no buttons, and the send has 4096 characters or fewer.
- [Security] A command can look different on the phone from the command that runs. Evidence: the step 9 checks (plan lines 43 and 141) and watcher-notify.mjs:199. `noteAsk()` accepts only printable ASCII (`/^[\x20-\x7e]{1,120}$/`). The plan accepts any characters that `redactFull()` leaves unchanged. A command with bidi or invisible format characters (U+202E, U+200B and other `\p{Cf}` characters), `\r`, ANSI escapes or other control characters shows as a different command in Telegram, and Allow approves what really runs. This breaks parent decision 1B ("the card shows the full command before Allow"). Fix: add to the full-input checks that the command has no `\p{Cc}` character except `\n` and `\t`, and no `\p{Cf}` character (or allow only printable ASCII plus `\n` and `\t`). Add one case with U+202E and one with `\r` to the "No buttons" tests.

### Non-blocking concerns

- [Discrepancy with the launcher] Evidence: auto-pipeline.sh:1822 and 1854 (`git cat-file -e "origin/$BASE_BRANCH:.plans/<file>"` after a fetch) and watcher.mjs:344 and 373-378. The launcher's push check always uses `pipelineBase` (BASE_BRANCH), and only the PO read uses `planBase(text) || pipelineBase(proj)` (`poCheck()`). Step 6 reads both from `planBase || pipelineBase`. For a sprint plan (`Base: sprint/x`) that is on origin/sprint/x but not on origin/main, the tap answers "in the launch line" and the launcher then skips the plan. Also, step 6 does not fetch, so a stale local `origin/<base>` refuses a plan that is already pushed. Suggestion: check the push on `origin/<pipelineBase>` with the launcher's path. Check PO questions on `origin/<planBase || pipelineBase>`. When the push check fails, fetch `origin <pipelineBase>` once and check again, as `pushCheck()` does. Give the reads a short timeout (for example 10 s), because the tap waits for the answer. Update the "one read" item under Deviations to match.
- [Race] The slug scan runs inside `onConductorAsk()` after part 1 has claimed the held cards. Evidence: routes.mjs:229-236 (the claim sets `sending: now`), routes.mjs:17 (`SENDING_MS = 60000`) and server.mjs:423 (`gitRaw` has a default timeout of 60 s). `launchBlock()` reads git for each candidate slug, so 2 or 3 slow reads take longer than `SENDING_MS`. `onTick()` then treats the claim as old and sends the held run cards, and the conductor card follows. Both reach the owner. Also, one throw in `launchBlock()` reaches the outer catch (routes.mjs:249), and the conductor card is not sent. Suggestion: run the scan before part 1, or with a short git timeout. Run it only while `ctx.holdsLock()` is true and after the `open && !claimed.size` return. Put each slug in its own try / catch, so that a failed check gives no button and never stops the card.
- [Edge case / start guards] `launchBlock()` does not check a plan that is already in the launch line, a `starting` launch, or a `parked` or `proposed` status. Evidence: launch/routes.mjs:666-671 (`writeItem` writes the item again with a new `at`, so the plan goes to the back of the line), watcher.mjs:420-423 (the watcher holds parked and proposed plans and plans in the line) and conductor/routes.mjs:721-722 (`conductorLaunch()` refuses parked and proposed). A second Launch card for a plan in the line moves it to the back of the line, and a scout proposal can start from the phone. Suggestion: add refusals for "already in the launch line" (`existsSync(ctx.launchNow().itemFile(proj.name, slug))`), for `launches.get(key)?.state === 'starting'`, and for meta `status` `parked` or `proposed`. Add one test.
- [Regex] The slug regex in step 6, `/(?<![\w-])\d{8}-\d{6}-[a-z0-9-]+(?![\w.-])/g`, has no match for a slug followed by `.md` (`.plans/20261220-101010-0420-refunds.md`) or by a sentence period ("Launch 20261220-101010-0420-refunds."). Backtracking does not help, because every shorter match is followed by `[a-z0-9-]`. Conductors often write the file name. Suggestion: allow an optional `.md` and a trailing period, comma or other punctuation. Example: `/(?<![\w-])(\d{8}-\d{6}-[a-z0-9]+(?:-[a-z0-9]+)*)(?:\.md)?(?![\w-]|\.[\w])/g`. The longer file name `…-validation-round-1.md` is still safe, because the existence check in `plansDir` drops it. Add test cases for `<slug>.md` and `<slug>.`.
- [Secrets] The ask card text (project, slug, tool, description) is not said to go through `redactFull()`. Evidence: routes.mjs:27 ("Each card text is redacted (redactFull()) before it is saved or sent") and poll.mjs:27. `sendCard()` does not redact. Suggestion: in step 9, say that the text goes through `redactFull()`. The `code` field passes only when `redactFull(command) === command`.
- [Harness] The fake projects in poll.test.mjs:64-68 have no `autoRunsDir`. The run-report check of `launchBlock()` (`path.join(proj.autoRunsDir, …)`) throws a TypeError there. Suggestion: in step 11, add `autoRunsDir` (and `stateDir` if needed) to the fake `project()`. Also add fakes for `worktreeOf`, `loadWatch`, `gitRaw`, `conductorNow().sprintHold` and `sprintsNow().mergeWait`. The helpers `keys()` and `dataOf()` (poll.test.mjs:16-17) read only row 0. A Launch row comes before Status, so the tests need a helper that reads all rows.
- [Tests] routes-launch.test.mjs calls the route handler directly (`rowOf(...).handler`, line 411 onward). It does not post. The existing test at line 411 already covers the bad bodies and the PR update. Suggestion: in step 2, say "calls the handler", and add a direct `launchPlans()` case that checks the `{ code, body }` result (400, 409 held text, 200).
- [Edge case] When the owner answers at the Mac first, the Telegram ask card keeps its Allow and Deny buttons. A tap then answers "The agent no longer waits for this answer." (chat-actions.mjs:148). This is acceptable. Say it in the docs line of step 12, so that the owner knows to expect it.
- [Reply] An ask card has no `group`, so a reply to it gets the help text (poll.mjs:124). Keep it that way: do not add `group` to the ask card. Otherwise a reply goes to the conductor as raw text with no "About the plan" prefix (poll.mjs:127 adds the prefix only for `run`). One sentence in step 9 makes this explicit.

### Edge cases the plan should address

- Text plus code is longer than 4096 characters: no buttons, and the card still goes out.
- A command with bidi, zero-width or control characters: no buttons.
- A plan that is already in the launch line, or that is parked or proposed: no Launch button, and a tap refuses.
- The conductor writes the plan as `<slug>.md` or ends a sentence with the slug: the button is still found.
- A sprint plan whose Base is `sprint/x`: the push is checked on `origin/<pipelineBase>`, as the launcher checks it.
- A stale local origin ref: fetch once before the "push it first" refusal.
- Slow git during the conductor card scan: the held run cards are not sent twice, and the conductor card is not lost.
- The ask is answered at the Mac before the tap: the tap answers that the agent no longer waits.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (except the push-base deviation: see Non-blocking)
- [x] Breaking changes for changed symbols listed (consumer search done: RULE_KINDS and the kind error text appear only in rules.mjs and rules.test.mjs; `/api/launch` callers are unchanged)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (Q1 and Q2 stay open, and the steps follow A)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `/api/launch` answers kept)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in settings.json:25 and 38; no deny rule matches)
- [x] Release note step present (step 13)

```
Update the plan at .plans/20261220-182321-telegram-launch-and-allow.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Give the ask card a total length budget. In step 9, cut the description to a fixed length (for example 200 characters). In step 5 or step 9, when the text plus `code` is longer than about 3900 characters, send the card with no `code` and no buttons. Today a 3000-character command and a long description exceed Telegram's 4096 limit, the HTML send and the plain fallback both fail, and tgAsked is already saved. Add a test: a 3000-character command with a 1500-character description gives a card with no buttons and 4096 characters or fewer. (evidence: apps/dashboard/features/telegram/telegram.mjs:48, 171-176)
2. Add a character rule to the full-input checks: the command has no \p{Cc} character except \n and \t, and no \p{Cf} character (bidi or zero-width). Otherwise the phone shows a command that differs from the one Allow approves. Add "No buttons" tests with U+202E and with \r. (evidence: apps/dashboard/features/watcher/watcher-notify.mjs:199 allows only printable ASCII; plan lines 43 and 141)

SHOULD FIX:
1. In launchBlock(), check the push on origin/<pipelineBase(proj)> with the path .plans/<file>, as the launcher does. Check PO questions on origin/<planBase(text) || pipelineBase(proj)>, as poCheck() does. When the push check fails, fetch origin <pipelineBase> once and check again. Use a short gitRaw timeout. Update the matching item under Deviations. (evidence: .claude/scripts/auto-pipeline.sh:1822,1854; apps/dashboard/features/watcher/watcher.mjs:344,373-378)
2. In onConductorAsk(), run the slug scan before the held-card claim (or with a short git timeout). Run it only while holdsLock() is true and after the `open && !claimed.size` return. Put each slug check in its own try / catch, so that a failed check gives no button and never stops the conductor card. (evidence: apps/dashboard/features/telegram/routes.mjs:17,229-249; apps/dashboard/server.mjs:423)
3. Add refusals to launchBlock(): the plan is already in the launch line (launchNow().itemFile exists), a `starting` launch, and a meta status of parked or proposed. Add one test. (evidence: apps/dashboard/features/launch/routes.mjs:666-671; apps/dashboard/features/watcher/watcher.mjs:420-423; apps/dashboard/features/conductor/routes.mjs:721-722)
4. Change the slug regex so that it also finds `<slug>.md` and a slug that ends a sentence (`<slug>.`), and add tests for both. The plansDir existence check still drops the longer validation file names. (evidence: plan step 6 regex)
5. In step 9, say that the ask card text goes through redactFull(). (evidence: apps/dashboard/features/telegram/routes.mjs:27)
6. In step 11, add autoRunsDir to the fake project() of poll.test.mjs, add fakes for worktreeOf, loadWatch and gitRaw, and add a keyboard helper that reads all rows. (evidence: apps/dashboard/features/telegram/poll.test.mjs:16-17,64-68)
7. In step 2 and the Tests section, say that the test calls the /api/launch handler (rowOf(...).handler) and also calls launchPlans() directly, not "posts". (evidence: apps/dashboard/features/launch/routes-launch.test.mjs:411-432)

ADD THESE EDGE CASES:
- An ask answered at the Mac before the tap: the tap answers "The agent no longer waits for this answer." (docs line in step 12).
- An ask card carries no group, so a reply to it gets the help text and is never sent to the conductor.
- A stale local origin ref: fetch once before the "push it first" refusal.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

/Users/gorantubic/Workspace/claude-config/.plans/.validations/20261220-182321-telegram-launch-and-allow-validation-claude-2.md
