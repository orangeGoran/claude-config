## Plan validation (codex): 20261221-115518-account-usage-insights.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data attribution] The run split reads every assistant message in each session transcript, including messages outside the pipeline run. Plan chats can continue a run session, and their usage is counted separately — `docs/plans-dashboard.md:1633`, `docs/plans-dashboard.md:1637`; plan steps 5 and 9 — a later account switch in the chat can change the allocation of the earlier run. Restrict the split to messages belonging to the captured run, and test a continued session. Define how a run with only some transcripts available assigns its unobserved usage.
- [Data preservation] The v2-to-v3 upgrade reparses all usage fields when the log is unchanged — `apps/dashboard/features/insights/ledger.mjs:132`, `apps/dashboard/features/insights/ledger.mjs:175`; `docs/plans-dashboard.md:1655` — missing subagent transcripts can change previously saved phase costs during a format-only upgrade. Preserve the existing v2 usage fields when the log is unchanged, and calculate only the new account split. Test an upgrade after subagent transcripts are removed.
- [Historical data] Backfilled chat records represent a **session and day**, not one turn: `at` is the first message time, while `tokens` sums the whole day — `apps/dashboard/features/insights/backfill.mjs:86`, `apps/dashboard/features/insights/backfill.mjs:116` — looking up one account at `at` assigns all of a switched day to one account. Specify a way to split recoverable backfill by account without double-counting, and an honest Unknown fallback when the source is unavailable. Test both.
- [Arithmetic] The plan independently rounds every run share to four decimals while requiring shares to total one — `.plans/20261221-115518-account-usage-insights.md:20`, `.plans/20261221-115518-account-usage-insights.md:98` — three equal shares become `0.9999`, so account totals differ from the run total. Define residual handling or retain unrounded shares, and test three or more accounts.
- [Performance] The claimed 40 MB per-tick limit does not cover the planned transcript reads. The existing budget counts run-log bytes, while the new cache refresh has a separate default of 50 MB and run splitting also reads transcripts — `apps/dashboard/features/insights/ledger.mjs:590`, `apps/dashboard/features/insights/ledger.mjs:603`; `.plans/20261221-115518-account-usage-insights.md:99` — a tick can do substantially more synchronous work than the plan claims. Define a shared or otherwise bounded budget, event-loop yielding and forward progress for large transcripts, and test deferral and resumption.
- [Tests and compatibility] Existing tests assert that v3 lines are excluded and that the run response has no `accounts` field; another asserts the old exact Claude account object — `apps/dashboard/features/insights/insights-more.test.mjs:237`, `apps/dashboard/features/insights/insights-more.test.mjs:245`, `apps/dashboard/test/routes-usage.test.mjs:172` — the planned contract changes make those assertions fail. Update those assertions and fixtures, including an account without an ID, while retaining coverage for unsupported future ledger versions.
- [Integration test] The plan says the existing endpoint test is sufficient, but it does not test the new cache and name-file wiring — `.plans/20261221-115518-account-usage-insights.md:127`, `apps/dashboard/routes/project-state.mjs:145` — unit tests of the helpers cannot prove that `/api/insights` returns the fields or invalidates its cached body when either file changes. Extend the existing endpoint test with those cases.

### Non-blocking concerns

- [Verification limit] The stated counts and format of the owner’s historical files, and the behavior of a real live account switch, were not verified: the review rules prohibit reading those private files or conducting a live test. The owner’s proposed post-merge check can verify the switch behavior.
- [Rendering] Explicitly retain the reference panel’s escaping for account labels and tooltip attributes, including names read from account metadata — `apps/dashboard/features/insights/chat-kinds.js:1`, `apps/dashboard/features/insights/chat-kinds.js:20`.

### Edge cases the plan should address

- A `session-owner` line arrives in one cache read and its next timestamped line arrives in a later read; retain enough pending state to place the switch correctly.
- A transcript is truncated, replaced, temporarily unreadable, or appears after an earlier lookup; avoid permanently stale attribution.
- A single incomplete line exceeds the remaining byte budget; ensure a later refresh can make progress.
- A run has some missing transcripts, or messages without usable IDs or usage; do not silently assign the unobserved part to the known accounts.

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
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261221-115518-account-usage-insights.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Restrict the run account split to messages belonging to the captured pipeline run, excluding later plan-chat messages in the same transcript. Define attribution when only some run transcripts are available, and test a continued session and partial transcript loss. (evidence: docs/plans-dashboard.md:1633, docs/plans-dashboard.md:1637, .plans/20261221-115518-account-usage-insights.md:98)
2. Preserve the previous v2 usage fields when an unchanged log is upgraded; compute the account split separately. Test the upgrade after subagent transcripts have been removed. (evidence: apps/dashboard/features/insights/ledger.mjs:132, apps/dashboard/features/insights/ledger.mjs:175, docs/plans-dashboard.md:1655)
3. Handle backfilled chat lines as session-day aggregates: specify how to split recoverable usage by account without double-counting and how to mark unrecoverable usage Unknown. Test a switch within a backfilled day and unavailable source transcripts. (evidence: apps/dashboard/features/insights/backfill.mjs:86, apps/dashboard/features/insights/backfill.mjs:116)
4. Make run shares sum to one despite rounding, and test three or more accounts and preservation of the overall totals. (evidence: .plans/20261221-115518-account-usage-insights.md:20, .plans/20261221-115518-account-usage-insights.md:98)
5. Bound transcript reads and cache refresh work as well as run-log reads, specify event-loop yielding and forward progress for large transcripts, and test deferral and resumption. Correct the claim that the existing 40 MB log budget already covers these reads. (evidence: apps/dashboard/features/insights/ledger.mjs:590, apps/dashboard/features/insights/ledger.mjs:603, .plans/20261221-115518-account-usage-insights.md:99)
6. Update the existing exact-shape and version-filter tests for the new contracts, including an account without an ID, while retaining a test for unsupported future ledger versions. (evidence: apps/dashboard/features/insights/insights-more.test.mjs:237, apps/dashboard/features/insights/insights-more.test.mjs:245, apps/dashboard/test/routes-usage.test.mjs:172)
7. Extend the existing /api/insights endpoint test to verify the new fields and cached-body invalidation when the session cache or account names file changes. (evidence: .plans/20261221-115518-account-usage-insights.md:127, apps/dashboard/routes/project-state.mjs:145)

SHOULD FIX:
1. Specify HTML and attribute escaping for account labels and tooltip values, following the reference panel. (evidence: apps/dashboard/features/insights/chat-kinds.js:1, apps/dashboard/features/insights/chat-kinds.js:20)
2. State that the historical-file counts and real live-switch behavior were not independently verified in this read-only review; retain the owner’s post-merge check. (evidence: .plans/20261221-115518-account-usage-insights.md:16, .plans/20261221-115518-account-usage-insights.md:131)

ADD THESE EDGE CASES:
- A session-owner line and its next timestamped line arrive in separate cache reads.
- A transcript is truncated, replaced, temporarily unreadable, or appears after an earlier lookup.
- An incomplete line exceeds the remaining byte budget, and a later refresh must still progress.
- A run has missing transcripts or messages without usable IDs or usage; do not silently attribute the unobserved part to known accounts.

Do not change anything the validation did not flag.
```