## Plan validation (codex): 20261220-022334-telegram-two-way-bot.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Project rules] The Telegram Resume path calls `resumeRun()` without the required hold checks or a `before()` callback. `resumeRun()` itself checks a live run and PR update, but does not check the owner hold, usage hold, PO questions, or sprint holds. A Telegram tap can therefore start work while a required hold is active — [plan:142](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:142), [dashboard rules:53](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:53), [dashboard rules:60](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:60), [resumeRun:153](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:153). Specify the applicable checks and recheck changing holds inside `before()`; reconcile the shared dashboard behavior with the owner’s decision that the buttons use the same holds.

- [Lock ownership] The poll checks the watcher lock after `getUpdates`, then awaits each handler and several Telegram calls without fencing subsequent actions. If ownership changes during an await, the old process can save offsets, consume buttons, or resume a run after the new owner has started polling. The resume lock is process-local, so it does not prevent a cross-process duplicate — [plan:139](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:139), [plan:142](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:142), [watcher fencing:24](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher-notify.mjs:24), [resume lock:144](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:144). Specify fencing at each state change and action after an await, including the handoff of in-flight sends, and test a lock transfer during button handling and a batch of updates.

- [Integration shape] Plan 1 keeps quota and idle notifications as strings and normalizes them into cards. This plan passes every item directly to `sendCard()`, whose rendering expects a card object. Those existing notifications will lose their text or fail — [prerequisite plan:105](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:105), [plan:148](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:148). Preserve the string-to-card normalization and test both quota and idle sends.

- [Signatures and wiring] The specified `getUpdates` call to `botCall` omits the required `cfg` first argument and does not forward `fetchFn`. In addition, `pollOnce()` uses `c` without specifying where it is assigned. A literal implementation cannot make the requested API call or reliably use the fake fetch — [plan:129](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:129), [plan:131](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:131), [plan:139](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:139). Give each helper its complete call signature, forward the injected transport, and bind one checked configuration in `pollOnce()`.

- [Secrets] Status cards send `ledgerText()` directly, although ledger output includes free-form hold reasons and checkpoint text. The new note and error paths also do not consistently specify sanitization before sending or logging. These paths can expose a secret or URL query that the existing redactor is intended to remove — [plan:143](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:143), [plan:145](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:145), [ledger output:139](/Users/gorantubic/Workspace/claude-config/apps/dashboard/bin/dash.mjs:139), [redaction:361](/Users/gorantubic/Workspace/claude-config/apps/dashboard/core/watch.mjs:361). Specify sanitization for every new outbound text and fixed, secret-free error logs; test secrets and URL queries in status and failure text.

- [Error handling] `pollTick()` starts an unawaited async loop, but its prescribed outer `try` cannot catch a later rejection. Offset writes occur outside the per-update catch, and the shared JSON writer can throw. A storage error can therefore produce an unhandled rejection and stop the bot or dashboard — [plan:139](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:139), [plan:140](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:140), [JSON writer:386](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:386). Give the background loop and unawaited card sends explicit rejection handling, safe logging, and a retry or recovery policy; test a failed store write.

- [Test harness] The end-to-end step passes the array from `relaySocks()` to `killRelay()`, which accepts one socket path. The existing test iterates over the array. Following the plan can leave the test relay running or fail teardown — [plan:166](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:166), [helpers:353](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/conductor/conductor-helpers.mjs:353), [existing teardown:45](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/conductor/conductor-conductor-settings.test.mjs:45). Iterate over the returned sockets and await each `killRelay()`.

### Non-blocking concerns

- [Prerequisite] The card implementation is not present in this checkout; its interfaces were checked against the prerequisite plan, not merged code — [plan:27](/Users/gorantubic/Workspace/claude-config/.plans/20261220-022334-telegram-two-way-bot.md:27). Recheck the integration after that plan merges.

### Edge cases the plan should address

- A lock transfer while processing the second update in a batch or while `setButtons()` is pending — the old owner must not perform a later action.
- A failed bot-state write or card-record write — the bot must not silently replay an action or leave an unhandled rejection.
- A quota or idle string sent through the new card path — existing notifications must retain their text.
- A status line containing a fake token or URL query — outbound text must be sanitized.
- The process crashes after saving an offset but before handling the update — the chosen at-most-once policy loses that update; make this operational consequence visible to the owner.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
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

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-022334-telegram-two-way-bot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add the applicable owner, usage, PO-question and sprint hold checks to Telegram Resume, rechecking changing holds inside resumeRun()'s before callback. Reconcile any shared dashboard behavior change with the owner's same-holds decision, and test each refusal and the race. (evidence: apps/dashboard/AGENTS.md:53, apps/dashboard/AGENTS.md:60, apps/dashboard/features/launch/routes.mjs:153, apps/dashboard/features/conductor/ask-po.mjs:378)
2. Fence every bot state change and action after an await, including in-flight sends and each update in a batch, so an old watcher owner cannot act or overwrite state after a lock transfer. Test transfer during button handling and a batch. (evidence: .plans/20261220-022334-telegram-two-way-bot.md:139, .plans/20261220-022334-telegram-two-way-bot.md:142, apps/dashboard/features/watcher/watcher-notify.mjs:24, apps/dashboard/features/launch/routes.mjs:144)
3. Preserve plan 1's conversion of quota and idle strings into card objects before sendCard() renders them; test both existing notification paths. (evidence: .plans/20261218-133305-telegram-readable-cards.md:105, .plans/20261220-022334-telegram-two-way-bot.md:148)
4. Give botCall() calls their cfg argument, forward fetchFn through the API helpers, and bind the checked configuration as c in pollOnce(); test the injected transport. (evidence: .plans/20261220-022334-telegram-two-way-bot.md:129, .plans/20261220-022334-telegram-two-way-bot.md:131, .plans/20261220-022334-telegram-two-way-bot.md:139)
5. Sanitize all new outbound status, note and failure text, and use fixed secret-free error logs. Test a fake token and a URL query in status and failure text. (evidence: .plans/20261220-022334-telegram-two-way-bot.md:143, .plans/20261220-022334-telegram-two-way-bot.md:145, apps/dashboard/bin/dash.mjs:139, apps/dashboard/core/watch.mjs:361)
6. Add explicit rejection handling, safe logging and a recovery policy for the background poll loop and unawaited card sends; test a bot-state write failure. (evidence: .plans/20261220-022334-telegram-two-way-bot.md:139, .plans/20261220-022334-telegram-two-way-bot.md:140, apps/dashboard/server.mjs:386)
7. Change the end-to-end teardown to iterate over relaySocks() and await killRelay() for each socket. (evidence: .plans/20261220-022334-telegram-two-way-bot.md:166, apps/dashboard/features/conductor/conductor-helpers.mjs:353, apps/dashboard/features/conductor/conductor-conductor-settings.test.mjs:45)

SHOULD FIX:
1. Recheck the card interfaces and integration after the prerequisite plan merges; they are not yet present in this checkout. (evidence: .plans/20261220-022334-telegram-two-way-bot.md:27)

ADD THESE EDGE CASES:
- Lock transfer during the second update in a batch or while setButtons() is pending.
- Bot-state or card-record write failure, without replay or an unhandled rejection.
- Quota and idle strings through the new card path.
- A fake token or URL query in a status line.
- A crash after saving an offset but before handling the update; explain the at-most-once delivery consequence.

Do not change anything the validation did not flag.
```