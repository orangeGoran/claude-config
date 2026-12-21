## Plan validation (codex): 20261220-182321-telegram-launch-and-allow.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The plan grants Allow and Deny based on the input command’s length and redaction result, but does not require the rendered card to show that command unchanged. `sendCard()` uses short mode unless `full` is set, and `cardText()` can truncate the text; the Markdown renderer also interprets backticks and bold markers — `apps/dashboard/features/telegram/routes.mjs:81`, `apps/dashboard/features/telegram/telegram.mjs:59`, `apps/dashboard/features/telegram/telegram.mjs:88` — an owner could approve a command that is hidden or changed on the card. Require full mode for actionable ask cards and verify the actual HTML **and plain fallback** show the complete command unchanged before adding buttons. Test short mode, long titles, multiline commands, backticks, markup characters and the plain fallback.

- [Project rules] The new Launch path omits required start guards: the long-sprint base and merge holds, the usage hold when the queue is off, and the failed-start retry check. It also checks PO questions only from the local plan, while the watcher checks the origin copy — `apps/dashboard/AGENTS.md:54`, `apps/dashboard/AGENTS.md:55`, `apps/dashboard/AGENTS.md:56`, `apps/dashboard/AGENTS.md:57`, `apps/dashboard/AGENTS.md:59`, `apps/dashboard/features/watcher/watcher.mjs:341`, `apps/dashboard/features/launch/routes.mjs:660` — a tap can start a plan that project rules require to stay held. Add the applicable checks and wiring, recheck them at the tap, and test each refusal.

- [Wiring] Step 7 declares `onLaunch(c, p, button)` but uses `card.msg` without receiving a `card` — `.plans/20261220-182321-telegram-launch-and-allow.md:130`; the existing Resume handler receives the card explicitly at `apps/dashboard/features/telegram/poll.mjs:77` — after the launch action, the note can fail with a reference error. Pass the card explicitly and test the note and its reply target.

- [Scope] The proposed ask filter excludes group and lead chats but does not exclude project and planning chats. Those use ordinary projects and are identified by `PROJECT_CHAT` — `apps/dashboard/features/chat/chat-session.mjs:176`, `apps/dashboard/features/chat/project-chat.mjs:17` — so their commands can be sent to Telegram despite the plan’s plan-chat-only scope. Exclude those chat slugs and test both project and planning chats.

- [Tests and compatibility] Step 3 requires `ruleLine()` to return `r4 asks`, but the existing contract appends ` · by you`; adding the default rule also changes existing rule IDs and assertions — `apps/dashboard/features/telegram/rules.mjs:79`, `apps/dashboard/features/telegram/rules.test.mjs:220` — the prescribed assertion and existing suite will fail, or the implementation will break the established line format. Preserve the owner suffix and update affected default-rule and subsequent-ID expectations.

### Non-blocking concerns

- [Accuracy] A successful Launch does not always put a plan in the launch line: when the queue is off, `/api/launch` starts it directly — `apps/dashboard/features/launch/routes.mjs:660`. Make the toast and documentation reflect both cases.
- [Verification] The browser-test section checks the drawer with a fake Telegram API, but the harness constraints say the phone card will be checked by hand. The stated browser test cannot establish the phone rendering — `.plans/20261220-182321-telegram-launch-and-allow.md:162`, `.plans/20261220-182321-telegram-launch-and-allow.md:168`. Specify the separate phone check or state that it remains unverified.
- [References] `HELP_TEXT` is declared in `bot.mjs`, rather than `poll.mjs` as step 8 suggests — `apps/dashboard/features/telegram/bot.mjs:16`. Update the affected-files and step references.

### Edge cases the plan should address

- A request ID is missing, invalid or longer than 200 characters — the card must not offer buttons that cannot resolve to a stored request.
- Two projects in the same group contain the same named slug — the button must identify the intended project unambiguously.
- The queue starts an item immediately during the Launch test — use a controlled closed gate when asserting that the item remains queued.
- The watcher lock or Telegram setup changes during a send or tap — verify that no later action or store write crosses the existing fence.
- A command is redacted, contains formatting characters, or is near the card size limit — assert what Telegram receives in both HTML and plain text, not just the input to the renderer.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-182321-telegram-launch-and-allow.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require actionable ask cards to use full mode and add buttons only when both the actual HTML and plain fallback display the complete command unchanged. Add tests for short mode, long titles, multiline commands, backticks, markup characters and the plain fallback. (evidence: apps/dashboard/features/telegram/routes.mjs:81; apps/dashboard/features/telegram/telegram.mjs:59; apps/dashboard/features/telegram/telegram.mjs:88)
2. Add the required Launch checks and wiring for long-sprint base and merge holds, usage hold when the queue is off, failed-start retry, and PO questions in the origin copy. Recheck the applicable holds at the tap and test each refusal. (evidence: apps/dashboard/AGENTS.md:54; apps/dashboard/AGENTS.md:55; apps/dashboard/AGENTS.md:56; apps/dashboard/AGENTS.md:57; apps/dashboard/AGENTS.md:59; apps/dashboard/features/watcher/watcher.mjs:341; apps/dashboard/features/launch/routes.mjs:660)
3. Pass the card explicitly to onLaunch so its note can use the card message ID, and test the note and reply target. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:130; apps/dashboard/features/telegram/poll.mjs:77)
4. Exclude project and planning chats from onAsk, not only group and lead chats, and test both exclusions. (evidence: apps/dashboard/features/chat/chat-session.mjs:176; apps/dashboard/features/chat/project-chat.mjs:17)
5. Preserve the ruleLine owner suffix in the asks expectation, and update existing default-rule and subsequent-ID test expectations for the added rule. (evidence: apps/dashboard/features/telegram/rules.mjs:79; apps/dashboard/features/telegram/rules.test.mjs:220)

SHOULD FIX:
1. Make the Launch toast and documentation account for the queue-off path, which starts directly. (evidence: apps/dashboard/features/launch/routes.mjs:660)
2. Specify how the Telegram card is checked on a phone, or state that its phone rendering remains unverified; the browser test uses a fake API and checks the drawer. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:162; .plans/20261220-182321-telegram-launch-and-allow.md:168)
3. Correct the HELP_TEXT declaration reference and affected-files entry to bot.mjs. (evidence: apps/dashboard/features/telegram/bot.mjs:16)

ADD THESE EDGE CASES:
- Missing, invalid and over-200-character request IDs must not produce buttons that cannot resolve.
- The same named slug in two projects of one group must not produce an ambiguous Launch action.
- Hold the launch gate closed when a test asserts that an item remains queued.
- Change the watcher lock or Telegram setup during a send or tap and check the existing fence.
- Test redacted, formatted and near-limit commands against the HTML and plain text actually sent.

Do not change anything the validation did not flag.
```