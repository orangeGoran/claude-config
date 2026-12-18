## Plan validation (codex): 20261218-133305-telegram-readable-cards.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Delivery] The plan removes a group’s held run cards before it knows whether the conductor card reached Telegram. `sendTelegram()` can return false for an HTTP error or network failure, while the current `send()` does not await its result — [plan:105](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:105), [telegram.mjs:51](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/telegram/telegram.mjs:51), [routes.mjs:30](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/telegram/routes.mjs:30) — a failed conductor send also discards the watcher safety net. Specify how confirmed failure preserves or releases held cards, including concurrent sends and an ambiguous timeout, and test that behavior.
- [Length] The plain fallback appends the full link after a 3,900-character text and bypasses the existing 4,000-character cut — [plan:98](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:98), [plan:99](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:99), [telegram.mjs:56](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/telegram/telegram.mjs:56) — a link longer than the remaining budget can make the fallback exceed the plan’s stated 4,096-character limit, so an HTML refusal can lose the message too. Bound the complete fallback, define what happens when the link alone exceeds the budget, and test both cases.
- [Tests] The plan updates two existing route assertions, but the PR and quota assertions also expect unformatted titles — [plan:108](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:108), [rules.test.mjs:222](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/telegram/rules.test.mjs:222) — both fail when their titles start with `<b>`. Update those assertions for HTML, while retaining the plain-text assertion for the explicit `send` action.

### Non-blocking concerns

- [Presentation] PR texts already contain the PR URL, and the proposed card adds the same URL as an Open link — [rules.mjs:118](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/telegram/rules.mjs:118), [plan:101](/Users/gorantubic/Workspace/claude-config/.plans/20261218-133305-telegram-readable-cards.md:101). Keep `texts` unchanged for compatibility, but consider removing the duplicated URL from the card’s displayed text.

### Edge cases the plan should address

- A conductor send receives HTTP 400 and its plain fallback also fails, or the request times out after Telegram may have accepted it.
- A plain fallback has a long link, including a link that alone exceeds the available message budget.
- A PR card contains both the original URL line and the Open link.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-133305-telegram-readable-cards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify how a failed conductor-card send preserves or releases the group’s held run cards, including concurrent sends and an ambiguous timeout. Add tests for an HTTP refusal, a failed plain fallback, and a timeout. The planned send currently discards the hold before delivery is known. (evidence: .plans/20261218-133305-telegram-readable-cards.md:105; apps/dashboard/features/telegram/telegram.mjs:51; apps/dashboard/features/telegram/routes.mjs:30)
2. Bound the complete plain fallback, including its link, to Telegram’s message limit. Define the behavior when the link alone exceeds the budget and add tests for both a long link and an oversized link. (evidence: .plans/20261218-133305-telegram-readable-cards.md:98; .plans/20261218-133305-telegram-readable-cards.md:99; apps/dashboard/features/telegram/telegram.mjs:56)
3. Update the existing PR and quota route-test assertions for their HTML titles, while retaining the plain-text assertion for the explicit send action. (evidence: .plans/20261218-133305-telegram-readable-cards.md:108; apps/dashboard/features/telegram/rules.test.mjs:222)

SHOULD FIX:
1. Avoid displaying the PR URL twice in a card while keeping eventTexts().texts unchanged for compatibility. (evidence: apps/dashboard/features/telegram/rules.mjs:118; .plans/20261218-133305-telegram-readable-cards.md:101)

ADD THESE EDGE CASES:
- A conductor send receives HTTP 400 and its plain fallback also fails, or the request times out after Telegram may have accepted it.
- A plain fallback has a long link, including a link that alone exceeds the available message budget.
- A PR card contains both the original URL line and the Open link.

Do not change anything the validation did not flag.
```