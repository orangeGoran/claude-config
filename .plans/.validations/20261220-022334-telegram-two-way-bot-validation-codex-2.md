## Plan validation (codex): 20261220-022334-telegram-two-way-bot.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Locking] The proposed `before()` rechecks the chat and owner hold, but not the watcher lock or usage hold. `resumeRun()` awaits `pipelineLive()` before invoking `before()` and starting the launcher, so either hold can change during that await. The reply path has the same lock gap: `chatMessage()` can await a closing chat before delivering the message. — `.plans/20261220-022334-telegram-two-way-bot.md:142`, `:146–147`; `apps/dashboard/features/launch/routes.mjs:153–168`; `apps/dashboard/features/chat/chat-actions.mjs:30–43` — An old lock holder can act after losing ownership, or a resume can start after a usage hold appears. Recheck the relevant conditions immediately before each side effect, and test lock loss during the internal awaits.

- [Discrepancy] The plan treats every `needs-you` outcome as a finished run that cannot resume. The dashboard also uses that outcome for runs stopped at `NEEDS DECISION`, and explicitly offers Resume for runs waiting for an answer. — `.plans/20261220-022334-telegram-two-way-bot.md:146`; `apps/dashboard/core/blocked.mjs:25–26`; `apps/dashboard/features/plans/plan-detail.js:216–219` — An older run card can refuse a legitimate resume. Distinguish a completed run from one waiting for an answer, and test both.

- [Concurrency] `sendCard()` records the card only after `sendMessage` returns, while the independent poll can process and save the offset of a tap or reply as soon as Telegram delivers it. — `.plans/20261220-022334-telegram-two-way-bot.md:143`, `:154–155`; `apps/dashboard/features/telegram/telegram.mjs:32–39` — A fast tap or reply can be permanently consumed before its card or button is known. Coordinate card publication and inbound handling, and test an update delivered while the send response is held.

- [Project rules] The new logic tests are all planned under feature folders, while the root hard rule requires a test for server or script logic in `apps/<app>/test/` or root `test/`. — `AGENTS.md:14`; `.plans/20261220-022334-telegram-two-way-bot.md:93–98` — Add appropriate coverage in a permitted test folder, accounting for the dashboard’s feature-import rule.

### Non-blocking concerns

- [Verification dependency] The readable-cards plan is a prerequisite, and its named additions are not yet present in the current checkout. Their final signatures and integration cannot be verified until that plan merges. — `.plans/20261220-022334-telegram-two-way-bot.md:7`, `:27`; `.plans/20261218-133305-telegram-readable-cards.md:100–109` — Recheck these references against the merged implementation before launch.

### Edge cases the plan should address

- A bot token or saved chat ID changes while a long poll is in flight: define whether the returned updates are discarded and how the stored offset and card records are associated with the new configuration.
- A sent card arrives on the phone before its `sendMessage` response reaches the dashboard: its first tap or reply must not be lost.
- The watcher lock or usage hold changes during `resumeRun()`’s live check, and the watcher lock changes while `chatMessage()` waits for a closing chat.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code, subject to the prerequisite merge
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-022334-telegram-two-way-bot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Recheck watcher-lock ownership and the usage hold immediately before the resume launcher starts, including inside resumeRun()'s before callback after its internal await. Fence conductor message delivery after any internal await in chatMessage(). Add tests that change the lock or hold during those awaits. (evidence: .plans/20261220-022334-telegram-two-way-bot.md:142,146-147; apps/dashboard/features/launch/routes.mjs:153-168; apps/dashboard/features/chat/chat-actions.mjs:30-43)

2. Distinguish a completed run from a needs-you run waiting for an answer; do not treat every needs-you outcome as finished. Test both cases against the dashboard's Resume behavior. (evidence: .plans/20261220-022334-telegram-two-way-bot.md:146; apps/dashboard/core/blocked.mjs:25-26; apps/dashboard/features/plans/plan-detail.js:216-219)

3. Coordinate card publication and inbound update handling so a tap or reply received before the sendMessage response cannot be consumed before its card is recorded. Add a test that holds the send response while delivering the update. (evidence: .plans/20261220-022334-telegram-two-way-bot.md:143,154-155; apps/dashboard/features/telegram/telegram.mjs:32-39)

4. Add coverage for the server logic in apps/dashboard/test/ or root test/, as the root hard rule requires. Account for the dashboard rule on imports from feature folders. (evidence: AGENTS.md:14; apps/dashboard/AGENTS.md:14; .plans/20261220-022334-telegram-two-way-bot.md:93-98)

SHOULD FIX:
1. Recheck the readable-cards functions, signatures and wiring against the actual merged prerequisite before launching this plan. (evidence: .plans/20261220-022334-telegram-two-way-bot.md:7,27; .plans/20261218-133305-telegram-readable-cards.md:100-109)

ADD THESE EDGE CASES:
- A bot token or saved chat ID changes while a long poll is in flight; define how to handle the response, offset and existing card records.
- A sent card receives a tap or reply before its sendMessage response is processed.
- The watcher lock or usage hold changes during resumeRun()'s live check, or the lock changes while chatMessage() waits for a closing chat.

Do not change anything the validation did not flag.
```