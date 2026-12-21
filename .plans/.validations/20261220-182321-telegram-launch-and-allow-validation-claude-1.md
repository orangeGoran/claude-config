**Validation round:** 1

## Plan validation: 20261220-182321-telegram-launch-and-allow.md

**Verdict:** APPROVE WITH CHANGES

The symbols, CTX keys and signatures that the plan names exist as stated. `chatAnswer` is the only new CTX key. The default mode exists. Three gaps would give unsafe or wrong work: an ask card in short mode loses the command but keeps Allow; the Launch checks skip the sprint holds that `apps/dashboard/AGENTS.md` asks for; the test harness that the plan describes does not exist in `poll.test.mjs`. The two open questions for the owner stay open, as the briefing asks.

### Verified facts (no finding)

- `features/telegram/bot.mjs`: `CARD_KINDS` (l.20), `BUTTON_LABELS` (l.14), `HELP_TEXT` (l.16), `readBot()` (l.45, drops unknown kinds and actions), `addCard()` (l.84), `cardButtons()` (l.98), `findButton()` (l.105), `useButton()` (l.119), `strOrNull` (l.25) exist.
- `features/telegram/poll.mjs`: `fence()` (l.39), `note()` (l.41), `short()` (l.43), `resumeBlock()` (l.56), `onResume()` (l.77), `onButton()` (l.92, Resume branch with try/catch and `log('resume failed')`), `HELD` (l.11), `OLD_BUTTON` (l.8) exist. `telegramBot()` returns `{ pollTick, pollOnce, threadFor, endThread }` (l.228), so `launchBlock` must be added to that object, as step 6 says.
- `features/telegram/routes.mjs`: `sendCard()` (l.71), `onConductorAsk()` (l.219), `TELEGRAM_NEEDS` (l.11), and `redactFull` is already imported (l.5). The returned object is at l.321.
- `features/telegram/rules.mjs`: `RULE_KINDS = ['plan-done', 'quota', 'run-failed', 'idle', 'conductor-asks']` (l.5); `DEFAULT_RULES` r1..r3 (l.7-11). With no values, `checkKind()` already gives `{ kind }` (l.62), and `ruleText()` gives `r<n> <kind>` (l.84). So `asks` needs only the list entries.
- `features/launch/routes.mjs`: the `/api/launch` handler is at l.652-678. `launchPipeline(proj, items)` (l.108) takes `[{ slug, mode, stackOn }]`. `resumeRun(proj, slug, mode, before)` is at l.153. The returned object is at l.719. `writeItem()` (l.306) overwrites the item of the same project and slug.
- `pipelineModes()` in `routes/registry.mjs` l.79-95 marks the default mode with `default: true` (l.93-95). `modeOf()` in `page/js/main.js` l.110-118 falls back to `ms.find((m) => m.default) || ms[0]`, as the plan says.
- `features/chat/chat-actions.mjs`: `chatAnswer(proj, slug, b)` (l.144) is sync. It gives `{ ok: true }`, or `{ ok: false, output: 'The agent no longer waits for this answer.' }` (l.148). It is in the returned object (l.548).
- `features/chat/chat-session.mjs`: `CHAT_SESSION_NEEDS` (l.9); the `can_use_tool` branch calls `noteAsk(ch, j.request_id, j.request)` (l.250-252).
- `features/watcher/watcher-notify.mjs`: `ASK_BUTTONS = new Set(['Bash'])` (l.10). `noteAsk()` (l.185) returns early on `!canNotify()` (l.187) and keeps `rung` with `ASK_RUNG_KEPT = 20` (l.175, 192-194).
- `server.mjs` `CTX` (l.522-531) already has `ASK_BUTTONS`, `hasMasterMarker`, `parseWaitsFor`, `ownerQuestions`, `poQuestions`, `worktreeOf`, `prUpdateHeld`, `pipelineModes`, `chatNow`, `telegramNow`, `noteAsk`, `goList` and `chatMessage`. `chatAnswer` is missing, and step 10 adds it. `PR_UPDATE_BUSY` has `.output` (l.349).
- `telegram.mjs`: `CARD_TEXT_MAX = 3500` (l.48), `cardHtml()` / `cardPlain()` (l.106, 117), `botCall()` (l.138).
- `redactFull()` (`core/watch.mjs` l.361) hides `sk-…`, so the `sk-test-0000` test case works.
- The How to verify commands match `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json` l.38). None runs a test runner outside the test line.
- The `changelog.d/` step (13), the restart note under Hard rules, and the Browser test section are present.

### Blocking issues

- [Security / 1B] The ask card can go out with no command but with Allow — `features/telegram/routes.mjs:81-82` (`const short = !full && c.short;` → `cardPlain/cardHtml(card, { short })` sends only the first line) — Step 9 does not pass `{ full: true }` to `sendCard()`. With `short: true` in telegram.json, the owner sees only "shop-api · 0420-refunds asks for permission" and the Allow button, not the command. Parent decision 1B says "The card shows the full command before Allow". — Fix: in step 9, send the ask card with `{ full: true }`. Add a poll test with `short: true` in telegram.json: the sent text holds the command.
- [Security / rendering] The card does not show the command unchanged — `features/telegram/telegram.mjs:89-99` (`lineHtml()` turns `**x**` into `<b>x</b>` and drops the stars, and turns `` `x` `` into `<code>`), `:82-86` (`spacedLines()` puts empty lines into a multi-line command before a line such as `Next:`), `:124-125` (`LABEL_RX` makes a leading `Word:` bold) — Step 9 makes the `code` field depend on "when a command with a backtick would break it". A command such as `ls **/a/** b` shows as `ls /a/ b` (bold). Allow then approves an input that the owner did not see. — Fix: make the `code` field required. `cardHtml()` shows `card.code` as one `<pre>` block (HTML-escaped, with no Markdown, label or spacing rules), and `cardPlain()` shows it unchanged. The cut of `cardText()` never touches it. Add `telegram.test.mjs` cases for `**`, a backtick, `<`/`&` and a multi-line command.
- [Hard rule: start path of a group plan] `launchBlock()` skips the sprint holds — `apps/dashboard/AGENTS.md`, "A plan of a long sprint names the sprint branch before it starts or ships" (a new start path of a group plan checks `sprintBaseHold`) and "A plan of a long sprint waits for the merge of the base into the sprint branch" (a new start path checks `mergeWait()` after `sprintHold()`); `features/conductor/routes.mjs:608` (`sprintBaseHold`), `:644` (`sprintHold(proj.group, text, proj.name) || sprints.mergeWait(proj.name, slug)`), `:817` (both exported through `conductorNow()`) — A Telegram Launch is always on a group plan (a conductor card). Without these checks, it can start a plan of a long sprint on the wrong base, or before the merge of the base. — Fix: in step 6, add the refusals `ctx.conductorNow().sprintHold(proj.group, text, proj.name)` (or `sprintBaseHold`) and `ctx.sprintsNow().mergeWait(proj.name, slug)`. Name them in the Tests ("a plan of a long sprint with a wrong Base line → no Launch button; the reason at the tap").
- [Tests / harness] The end-to-end harness that the plan names does not exist in `poll.test.mjs` — `features/telegram/poll.test.mjs:24-111` (`harness()` builds a fake `ctx` and calls `telegramRoutes(ctx)` directly: no test server, no `DASH_TEST_TICK`, no launch queue, no `claude`). The only fake claude with asks is in `features/watcher/watcher-helpers.mjs:40-64` (`ask <tool> <command>`). It does not record the `control_response` it gets (l.55-58 answers only control requests). — The Tests section asks for "a test server with `DASH_TEST_TICK=1`… an item file of `readQueue()`… the fake claude gets a `control_response`". That cannot run in this file as written. — Fix: split the Tests section in two. (1) `poll.test.mjs` with its fake ctx: add `launchNow().launchPlans` (records its calls and gives `{ code, body }`), `chatAnswer` (records `{ id, allow }`), `chatNow().loadChat/saveChat`, `pipelineModes`, `hasMasterMarker`, `parseWaitsFor`, `ownerQuestions`, `poQuestions`, `worktreeOf`, `prUpdateHeld`, `ASK_BUTTONS`, and test `onAsk()` and the taps there. (2) If a real server test is wanted, a new file that uses `watcher-helpers.mjs` (`envFor()`, `holdLock()`), with an extension of its fake claude that logs each received `control_response` to `FAKE_GH_DIR`, and a fake Telegram server through `DASH_TELEGRAM_API`. Put each file in Affected files and in How to verify.

### Non-blocking concerns

- [Accuracy of the example] Example step 3 and the Q2 example ("The run of the plan starts. Its chat asks…", "a run of `shop-api` asks 12 Bash commands") describe a pipeline run asking for permission. A pipeline run is headless: `claude -p … --permission-mode acceptEdits` (`.claude/scripts/auto-pipeline.sh:1436-1437`), with no `--permission-prompt-tool stdio`. Only the dashboard's chat sessions get `can_use_tool` (`features/chat/chat-session.mjs:144, 389`). — Rewrite step 3 as "the owner's plan chat of 0420-refunds asks…", and the Q2 example as a busy plan chat. The owner decides Q2 on this example.
- [Breaking tests not listed] `features/telegram/rules.test.mjs:220` asserts the exact default lines (`r1`, `r2`, `r3`). The new `r4 asks` breaks it. `rules.test.mjs:207` and `:329`, and `poll.test.mjs:111`, assert that every `TELEGRAM_NEEDS` key is in their fake ctx. The ten new keys break all three. — Name these updates in steps 3 and 9.
- [Missing affected files] `apps/dashboard/bin/dash.mjs:76` (the `notify` usage text lists the kinds; add `asks`). The rules table of `docs/plans-dashboard.md` (l.862 area: one row per `dash notify add <kind>`; add an `asks` row). `features/conductor/conductor.mjs:475` lists the kinds in the conductor intro. Say if it stays as it is: a change there changes the intro hash.
- [Bash input not shown] `chatAnswer()` approves `req.input` in full (`chat-actions.mjs:160, 168-169`). A Bash input can also hold `run_in_background`, `timeout` and `dangerouslyDisableSandbox`, and the card shows only `command`. `noteAsk()` has the same gap. — Give the buttons only when the input keys are a subset of `command`, `description` and `timeout`, or show the other keys on the card.
- [Usage hold] `launchBlock()` does not read `ctx.launchNow()?.quotaHoldNow?.()`, which `resumeBlock()` does (`poll.mjs:68-69`). With the queue off (`queueOn()` false when `QUEUE_MS` is 0, `server.mjs:340`), `launchPlans()` starts at once, outside the gate. — Add the quota refusal, as `resumeBlock()` has it.
- [Ask card store] Step 4 makes `addCard()` drop `ask` cards with the notes first. An ask card has live buttons, so a dropped ask card makes Allow answer "too old". — Drop ask cards after the notes, or only after their wait ended.
- [onAsk sync part] Step 9 should say that there is no `await` before the `tgAsked` save, as in `noteAsk()`. Then the same id from a replay cannot send two cards. It should also say that `onAsk` is an async function with its own try/catch: the `try {} catch {}` of step 10 does not catch a rejected promise.
- [Button row] Up to 3 `Launch <slug>` buttons and `Status` in one row (`cardButtons()` gives one row, `bot.mjs:100`) get cut on a 390 px phone. — Consider one row per Launch button.
- [Launch line wording] When `queueOn()` is false, `launchPlans()` gives 200 with no queue item. Then "Launch: in the launch line" is not true. — Pick the text from the queue state, or say "Launch: started".

### Edge cases the plan should address

- A plan that is already in the launch line (`readQueue()` has it) or that `launches` marks `starting` — a tap writes the item again with the default mode (`writeItem()` l.306-310 overwrites `mode`), and that changes a mode that the owner picked. Refuse with "already in the launch line".
- A plan file that is not on `origin/<base>` yet (the conductor says READY before `dash push`) — the launcher skips it (the `pushWaits` rule in `apps/dashboard/AGENTS.md`), but the tap says "in the launch line". Check it, or say so in the answer.
- An ask answered in the dashboard first — the card keeps live buttons until a tap gives "no longer waits". This is acceptable and tested ("Gone"). Removing the buttons when the wait ends is optional.
- A slug in the conductor text that is a prefix of a longer file name (`…-refunds-validation-claude-1.md`) — the regex matches the long name. The plansDir check filters it, so add a test case for it.
- A permission ask in a project with no group, and a muted project — this is covered by `mutedNow()`. Add one test for the muted case.
- Two dashboards: an ask in a chat of the dashboard that does not hold the lock gives no card. It is documented; add one test with `holdsLock` false.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — the test assertions in rules.test.mjs l.220/207/329 and poll.test.mjs l.111 are not listed
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (Q1, Q2 left open for the owner)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — no new endpoint; the harness description is wrong (blocking 4)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261220-182321-telegram-launch-and-allow.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 9, send the ask card with sendCard(c, card, { full: true }), so short mode never sends Allow without the command. Add a poll test with short: true in telegram.json: the sent text holds the command. (evidence: apps/dashboard/features/telegram/routes.mjs:81-82)
2. In step 9, make the code field required, not conditional. cardHtml() shows card.code as one HTML-escaped <pre> block (no ** bold, no backtick code, no label bold, no extra empty lines), cardPlain() shows it unchanged, and the CARD_TEXT_MAX cut never touches it. Add telegram.test.mjs cases for a command with **, a backtick, < and &, and a multi-line command. (evidence: apps/dashboard/features/telegram/telegram.mjs:82-99, 124-125)
3. In step 6, add to launchBlock() the sprint refusals that every start path of a group plan needs: ctx.conductorNow().sprintHold(proj.group, text, proj.name) (or sprintBaseHold), then ctx.sprintsNow().mergeWait(proj.name, slug). Add a test: a plan with a wrong Base line for a long sprint gets no Launch button and is refused at the tap. (evidence: apps/dashboard/AGENTS.md "A plan of a long sprint ..." rules; apps/dashboard/features/conductor/routes.mjs:608, 644, 817)
4. Rewrite the Tests section to match the real harness. poll.test.mjs builds a fake ctx and calls telegramRoutes(ctx): it has no test server, launch queue or fake claude. Test onAsk(), the Launch tap and the Allow / Deny taps there, with fake launchNow().launchPlans, chatAnswer, chatNow().loadChat/saveChat, pipelineModes, hasMasterMarker, parseWaitsFor, ownerQuestions, poQuestions, worktreeOf, prUpdateHeld and ASK_BUTTONS in the fake ctx. If you also want a server test, name a new file that uses features/watcher/watcher-helpers.mjs (envFor, holdLock), extend its fake claude to log each control_response it receives, and add that file to Affected files and How to verify. (evidence: apps/dashboard/features/telegram/poll.test.mjs:24-111; apps/dashboard/features/watcher/watcher-helpers.mjs:40-64)

SHOULD FIX:
1. Rewrite example step 3 and the Q2 example: a pipeline run is headless (claude -p, no stdio permission prompt) and never asks. The ask card is for the owner's plan chat in the dashboard. (evidence: .claude/scripts/auto-pipeline.sh:1436-1437; apps/dashboard/features/chat/chat-session.mjs:144, 389)
2. Name the test updates that the change forces: the default rule lines in rules.test.mjs:220 (add r4 asks), and the fake ctx of rules.test.mjs:207, :329 and poll.test.mjs:111 (every new TELEGRAM_NEEDS key). (evidence: apps/dashboard/features/telegram/rules.test.mjs:207, 220, 329)
3. Add these to Affected files: apps/dashboard/bin/dash.mjs:76 (the notify usage lists asks) and an `asks` row in the dash notify rules table of docs/plans-dashboard.md. Say whether the conductor intro kind list (features/conductor/conductor.mjs:475) changes.
4. Give the Allow / Deny buttons only when the Bash input keys are a subset of command, description and timeout, or show the other keys (run_in_background, dangerouslyDisableSandbox) on the card: chatAnswer() approves req.input in full. (evidence: apps/dashboard/features/chat/chat-actions.mjs:160-170)
5. In launchBlock(), add the usage-hold refusal ctx.launchNow()?.quotaHoldNow?.(), as resumeBlock() has it. (evidence: apps/dashboard/features/telegram/poll.mjs:68-69)
6. In step 4, drop ask cards after the notes, not with them: an ask card has live buttons. (evidence: apps/dashboard/features/telegram/bot.mjs:84-92)
7. In step 9, say there is no await before the tgAsked save, and that onAsk is an async function with its own try/catch: the try/catch of step 10 does not catch a rejected promise.
8. Make the tap answer true when the queue is off (launchPlans gives 200 with no queue item): for example "Launch: started". Consider one keyboard row per Launch button.

ADD THESE EDGE CASES:
- A plan that is already in the launch line or starting: refuse, so the tap does not overwrite the mode that the owner picked (writeItem overwrites mode).
- A plan file that is not on origin/<base> yet: the launcher skips it; check it or say so in the tap answer.
- A conductor text with a longer file name (…-refunds-validation-claude-1.md) next to the slug: the plansDir check filters it; test it.
- A muted project, and a dashboard that does not hold the lock: no ask card (one test each).

Do not change anything the validation did not flag.
```
