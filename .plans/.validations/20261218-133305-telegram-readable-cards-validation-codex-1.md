## Plan validation (codex): 20261218-133305-telegram-readable-cards.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Full text and security] The proposed conductor card calls `redact()`, which always cuts its result to 500 characters. The formatter can never receive the promised full message. — `apps/dashboard/core/watch.mjs:333`, `.plans/20261218-133305-telegram-readable-cards.md:99` — Provide full-length redaction while preserving the existing helper’s behavior for its other callers, and test a long message containing a secret beyond character 500.

- [Concurrent state updates] `onTick()` loads the rules and state, awaits `listPlans()`, then saves its earlier snapshot. An `onConductorAsk()` or rule update can run during that await. The proposed held-card changes can therefore be overwritten or resurrected, losing alerts or sending duplicates. — `apps/dashboard/features/telegram/routes.mjs:68`, `apps/dashboard/features/telegram/routes.mjs:87`, `.plans/20261218-133305-telegram-readable-cards.md:98` — Specify a serialized update or a fresh synchronous read-and-update after the await, preserving concurrent rule and held-card changes; test the interleaving.

- [Signature] Step 4 removes the default for the options object and the default urgency callback. Existing three-argument calls would throw during destructuring; calls that supply only `link` would fail when a run needs `urgency`. — `apps/dashboard/features/telegram/rules.mjs:103`, `apps/dashboard/features/telegram/rules.test.mjs:46`, `.plans/20261218-133305-telegram-readable-cards.md:95` — Preserve both defaults and test calls with omitted options and with only `link`.

- [Harness rule] The end-to-end step writes the settings under `<test home>/.claude`, but dashboard tests in pipeline runs must keep dashboard files outside `.claude` using `DASH_CLAUDE_DIR`. — `apps/dashboard/AGENTS.md:40`, `.plans/20261218-133305-telegram-readable-cards.md:103` — Set a throwaway `DASH_CLAUDE_DIR`, place the Telegram settings under its `pipeline-dashboard` folder, and update any helper paths needed by that test.

- [Card length and fallback] Cutting at the last line break before 3900 can discard almost the entire message when the next line is long; the plan also leaves the case with no line break or space undefined. The plain fallback is then independently cut at 4000, which can cut off a long Open URL. — `.plans/20261218-133305-telegram-readable-cards.md:92`, `.plans/20261218-133305-telegram-readable-cards.md:93`, `apps/dashboard/features/telegram/telegram.mjs:56` — Define a bounded cut that retains as much text as practical, handles unbroken text and Unicode safely, and reserves space for the complete fallback link; add boundary tests.

- [Hold eligibility] The hold checks the active rule and live conductor, but the proposed conductor callback remains disabled by `DASH_NO_NOTIFY`. With that setting, a live conductor’s message cannot cancel the hold, so the watcher alert is delayed despite there being no possible Telegram conductor card. — `apps/dashboard/features/conductor/routes.mjs:452`, `.plans/20261218-133305-telegram-readable-cards.md:97`, `.plans/20261218-133305-telegram-readable-cards.md:100` — Align hold eligibility with the callback’s actual notification conditions and test this setting.

### Non-blocking concerns

- [Existing mute defect] The plan preserves a filter that matches `run failed` but misses `run blocked`, although the guide says a muted project sends no `run-failed` message. Use the card’s `run` flag to cover both cases and add a test. — `apps/dashboard/features/telegram/routes.mjs:61`, `docs/plans-dashboard.md:845`

- [Release note] The planned `audience: internal` describes a user-visible behavior change. The changelog guide directs user-visible changes to `both`, with customer text. — `changelog.d/README.md:36`, `.plans/20261218-133305-telegram-readable-cards.md:105`

- [Documentation] The plan says every message has an Open link, but quota and idle cards have no link, and the free-text send retains its current behavior. Describe which messages have links and how short mode behaves. — `.plans/20261218-133305-telegram-readable-cards.md:96`, `.plans/20261218-133305-telegram-readable-cards.md:104`

- [Live verification] Acceptance of the generated HTML and local dashboard links by Telegram remains unverified under this review’s read-only limits. The plan’s post-merge real-card check is needed to establish it. — `.plans/20261218-133305-telegram-readable-cards.md:121`

### Edge cases the plan should address

- More than 20 held cards — define whether overflow is sent immediately and prove no card is silently discarded.
- A conductor rule is paused or removed while cards are held — define whether those cards release immediately or at their deadlines.
- A URL contains a quote or other attribute-sensitive character — escape the link for a quoted HTML attribute and test it.
- A watcher tick occurs after the deadline — document that release occurs on the next tick, which can be later than exactly ten minutes.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-133305-telegram-readable-cards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Provide full-length secret redaction for conductor cards without changing the existing helper’s behavior for other callers. Test a long message with a secret beyond character 500. (evidence: apps/dashboard/core/watch.mjs:333, .plans/20261218-133305-telegram-readable-cards.md:99)
2. Serialize rule-state updates or reload and update synchronously after onTick’s await, so conductor asks and rule changes cannot be overwritten or resurrected. Add an interleaving test. (evidence: apps/dashboard/features/telegram/routes.mjs:68, apps/dashboard/features/telegram/routes.mjs:87)
3. Preserve eventTexts’ default options object and default urgency callback. Test calls with no options and with only the link option. (evidence: apps/dashboard/features/telegram/rules.mjs:103, apps/dashboard/features/telegram/rules.test.mjs:46)
4. Set a throwaway DASH_CLAUDE_DIR for the end-to-end test and write Telegram settings under its pipeline-dashboard folder; update helper paths as needed. (evidence: apps/dashboard/AGENTS.md:40, .plans/20261218-133305-telegram-readable-cards.md:103)
5. Define a length calculation that retains as much text as practical, handles unbroken text and Unicode safely, and reserves room for the complete plain-fallback link. Add boundary tests. (evidence: .plans/20261218-133305-telegram-readable-cards.md:92, apps/dashboard/features/telegram/telegram.mjs:56)
6. Align hold eligibility with the conductor callback’s DASH_NO_NOTIFY condition, and test that watcher cards are not held when the callback cannot send. (evidence: apps/dashboard/features/conductor/routes.mjs:452, .plans/20261218-133305-telegram-readable-cards.md:97)

SHOULD FIX:
1. Filter muted run cards using their run flag so blocked and failed runs are both suppressed; add a test. (evidence: apps/dashboard/features/telegram/routes.mjs:61, docs/plans-dashboard.md:845)
2. Set the release-note audience for a user-visible change according to the changelog guide and include the required customer text. (evidence: changelog.d/README.md:36, .plans/20261218-133305-telegram-readable-cards.md:105)
3. Describe which messages have Open links and how short mode behaves, rather than saying every message has a link. (evidence: .plans/20261218-133305-telegram-readable-cards.md:96, .plans/20261218-133305-telegram-readable-cards.md:104)
4. Keep the post-merge real-card check: Telegram’s acceptance of the HTML and local link has not been verified by this review. (evidence: .plans/20261218-133305-telegram-readable-cards.md:121)

ADD THESE EDGE CASES:
- More than 20 held cards: specify overflow behavior and test that no card is silently lost.
- A conductor rule paused or removed while cards are held: specify when those cards release.
- A link containing a quote or other HTML attribute-sensitive character: escape it and test it.
- A tick after the hold deadline: document that release occurs on the next tick.

Do not change anything the validation did not flag.
```