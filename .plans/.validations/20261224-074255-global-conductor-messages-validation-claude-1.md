**Validation round:** 1

## Plan validation: 20261224-074255-global-conductor-messages.md

**Verdict:** APPROVE WITH CHANGES

The code claims were checked against the 3a branch `auto/20261224-000105-global-conductor-chat` at `c145581e` (the commit that the plan names). All `file:line` evidence below is from that branch, unless it names the plan.

### Blocking issues

- [Edge cases / wrong recipient] R2 lets `tell` pass a message that the chat has not read yet — plan lines 46, 53 and 215 ("`tell` in the first turn sends both, in order"); `chat-actions.mjs:123` writes a message sent during a turn to `claude` at once, but `chat-session.mjs:247-248` says that it "may be answered in that turn or in a turn of its own" — Example: Ana writes "Tell acme: only the demo counts." While the chat works, she writes "Launch the export plan now." The chat has read only the first message and runs `dash tell acme`. The server also sends the second message to `acme`, with the line "This is an owner message to you: act on what concerns acme". R5 says that an order with no group goes to no conductor, and the Decisions say that a wrong start costs more than one more message. The server breaks that rule and the model cannot prevent it. — Fix: a plain `tell` passes only the messages with `during: false`. When the list also has newer messages, the answer names their starts (for example `newer: ["Launch the export…"]`), and a second form with no text (for example `dash tell <group>… --newer`) passes them, after the model saw them. Another rule is fine when it guarantees that the model saw each message before it picks the groups. Change R2, R3, the Contracts, the usage text, the intro line and the "Two messages" test.

### Non-blocking concerns

- [Contracts] `failed` can be wrong — `watcher-notify.mjs:104` appends to the queue, and `:107` then appends to `events.jsonl` with no `try`. When the second append throws, the queue has the line, but step 8 maps "False or an error" to `failed`. The chat then tells the owner "the queue cannot be written", `sent` has no mark, and a second `tell` gives the conductor the message twice. The new contract says "true when the lines are in the queue". — Say what happens for this case, for example: `addEvents()` keeps its throw, and `tell()` treats it as unknown; or the event-log error of this path is caught after a good queue write. Add one test with an `events.jsonl` path that is a folder.
- [Discrepancy] "A turn that `claude` starts by itself after a background task has an empty list, so it can pass nothing" (plan line 49) is not always true — a message that `claude` read in the turn in which it was sent stays in the list with `during: false` after that turn (plan line 47), and no turn of its own follows. A self-started turn (`chat-session.mjs:249-250` sets `busy`) can then pass it. The text is still the owner's, but the claim is wrong. — Correct the sentence, or clear the list for a self-started turn.
- [Old sessions] A chat that was live before the restart keeps its old allow rules — `startArgs()` gives `--allowedTools` only at `chatStart()` (`chat-session.mjs:404-416`), and the relay keeps the process over a restart. The changed intro reaches that session (`chat-actions.mjs:35-38`) and the hook file on disk accepts `tell`, but the process has no allow rule for it, so the owner gets a permission card. — Say this in "Old data", and put into the report's Open items: after the restart, click **New chat** in All groups (an idle chat also closes by itself after 15 minutes, `features/chat/routes.mjs:38`).
- [Verify commands] "How to verify" has no full run — the plan changes shared functions (`addEvents()`, `eventLine()`, `batchText()`) that the watcher, sprint and conductor tests use, and `conductor-conductor-delivery-b`, `conductor-conductor-routine` and `conductor-shadow` tests are not in the list. — Add `node .claude/scripts/check-slot.mjs full` as the last test row, as plan 3b does.
- [Steps] Steps 8 and 14 are each longer than 2–5 minutes: step 8 has the allow rules, two hooks, the whole `tell()` and the route; step 14 has six places in two documents. — Split them.
- [Tests] The unit tests list the pictures line of `eventLine()`, but no end-to-end test sends a message with text and a picture — `said()` gets `imgs.length` from `chatMessage()`. — Add one case that checks `images` in the queue line and `(1 pictures, not passed on)` in the batch. Also decide the singular form.
- [Contracts] `waits: "limit"` uses "`limitUntil` is in the future", but the delivery waits until `limitUntil + LIMIT_SLACK_MS` (`conductor/routes.mjs:153`). — Use the same limit, or say that the short difference is accepted.

### Edge cases the plan should address

- Two or more messages during one turn, and `claude` answers them in separate turns — the first end of a turn keeps both, the second end removes both, so `tell` in the third turn refuses a message that the owner just wrote. How the real `claude` groups queued messages was not verified; a run with the real `claude` would prove it.
- A message that arrives between the `result` line and the start of the next queued turn — `ch.busy` is false then (`chat-session.mjs:305`), so `addOwnerText()` replaces the list and drops the queued message that `claude` answers next. `tell` in that turn passes the wrong message.
- The conductor is switched off between the `on` check and `addEvents()`, or the lock is lost there — `addEvents()` gives false or throws (`watcher-notify.mjs:92,100`). `failed` with "the queue cannot be written" is then not the real reason.

### What was checked and is correct

- `READ_COMMANDS`, `guardDecision()`, `WORDS_RE`, `DENY_TEXT`, `startArgs()`, `globalIntroText()`, `withIntro()`, `chatOnLine()`, `conductorAsk()`, `groupChatProj()`, `eventLine()`, `batchText()` and `routineStep()` exist and work as the plan says. `safeGroup()` (`core/groups.mjs:15`) allows the same characters as `WORDS_RE`, so each group name passes the hook.
- Wiring: all new needs are keys of `CTX` (`server.mjs:531-540`). `globalChatNow` is in both need lists (`chat-actions.mjs:13`, `chat-session.mjs:15`). `server.mjs:692` spreads the feature routes. `loadChat` is a late getter, and the plan reads it through `ctx` at request time.
- Consumers: no caller reads a result of `addEvents()`. `eventLine()` is used by `batchText()` and by `dash events` (`bin/dash.mjs:167`), and both are in the plan. The text of the refused commit is in one test (`routes-chat-actions.test.mjs:63`), which the plan changes; `global-chat-server.test.mjs:165` still matches `/commits nothing/`.
- The longest owner line (4,000 characters, two more characters per line end) stays below the cut of 20,000 characters in `chatMessage()` (`chat-actions.mjs:44`), which runs before the intro is added.
- The fake `claude` has the markers `hold`, `hold-own`, `bg-task` and `bg-done` (`conductor-helpers.mjs:86-102`). The limit 17,850 is at `conductor-pure-conductor.test.mjs:217`.
- Allow rules: `check-slot.mjs`, `changelog-validate.mjs`, the test dashboard start and the browser test runner have rules in `.claude/settings.json` or `RUN_EXTRA_ALLOW` of `auto-pipeline.sh:83`, and no deny rule matches.
- Not verified: the measured intro length of 16,815 characters (a run of `introText()` would prove it), and the behaviour of the real model (the plan's **AI output** section measures it).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no accounts and no id lookup: 401 and 404 do not apply)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

```
Update the plan at .plans/20261224-074255-global-conductor-messages.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change R2 and R3 so that `tell` never passes a message that the chat has not read. A plain `tell` passes only the messages with `during: false`. When newer messages are open, the answer names their starts, and a second form with no text (for example `dash tell <group>… --newer`) passes them. Update the Contracts, step 6 (intro), step 8 (`tell()`), step 11 (usage) and the "Two messages" test. (evidence: plan lines 46, 53, 215; apps/dashboard/features/chat/chat-actions.mjs:123; apps/dashboard/features/chat/chat-session.mjs:247)

SHOULD FIX:
1. Say what `tell()` answers when `addEvents()` wrote the queue but the append to events.jsonl throws, so that a delivered message is not reported as `failed` and not sent twice. Add a test. (evidence: apps/dashboard/features/watcher/watcher-notify.mjs:104-107)
2. Correct "a turn that claude starts by itself has an empty list", or clear the list for such a turn: a message that claude read in the turn it was sent in stays in the list. (evidence: plan lines 47-49; chat-session.mjs:249)
3. Add to "Old data" and to the report's Open items: a chat for all groups that was live before the restart has no allow rule for `tell`, so the owner clicks New chat after the restart. (evidence: chat-session.mjs:404-416)
4. Add `node .claude/scripts/check-slot.mjs full` to "How to verify". (evidence: addEvents(), eventLine() and batchText() are shared with the watcher, sprint and conductor tests)
5. Split steps 8 and 14 into steps of 2-5 minutes.
6. Add an end-to-end case with a message that has text and a picture. (evidence: plan step 9)
7. Use the same time limit for `waits: "limit"` as the delivery (`limitUntil` plus LIMIT_SLACK_MS), or say that the difference is accepted. (evidence: apps/dashboard/features/conductor/routes.mjs:153)

ADD THESE EDGE CASES:
- Two messages during one turn that claude answers in two separate turns: `tell` works in both turns.
- A message that arrives between the result line and the start of the next queued turn: the queued message stays in the list.
- The conductor goes off, or the watcher lock is lost, between the check and addEvents(): the reason in the answer is the real one.

Do not change anything the validation did not flag.
```
