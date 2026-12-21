## Plan validation (codex): 20261221-115518-account-usage-insights.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Cache refresh] The plan looks up transcript paths only for sessions absent from the cache, but also says a cached session should be re-read when its path changes. That branch cannot detect a transcript moved to another project folder, so later turns can remain attributed from stale segments indefinitely — `.plans/20261221-115518-account-usage-insights.md:108`; `.claude/scripts/run-usage.mjs:231` — periodically rediscover paths for cached sessions, including missing files, and test a move to another folder.
- [Budget and progress] `runAccounts()` must read every session transcript and accepts a budget, but the plan does not say what happens when those transcripts exceed it. The watcher’s 40 MB budget is checked before each run, while one run can contain multiple sessions; counting bytes afterward cannot enforce a per-tick bound. Persisting a partial split as `v: 3` would also prevent an unchanged run from being retried — `.plans/20261221-115518-account-usage-insights.md:107`, `.plans/20261221-115518-account-usage-insights.md:111`; `apps/dashboard/features/insights/ledger.mjs:587`, `apps/dashboard/features/watcher/watcher.mjs:715` — define bounded, resumable processing that does not finalize an incomplete split, including progress for a transcript larger than the budget, and test it across ticks.
- [Watcher ownership] The new session-cache write runs after asynchronous reads without the watcher’s `beforeWrite` fence. The existing watcher supplies that fence to prevent writes after it loses ownership; the proposed catch would also turn a fence error into a warning if added inside it — `.plans/20261221-115518-account-usage-insights.md:108`, `.plans/20261221-115518-account-usage-insights.md:112`; `apps/dashboard/features/watcher/watcher.mjs:715`, `apps/dashboard/features/insights/ledger.mjs:608` — fence immediately before the cache rename, propagate loss of ownership, and test that a lost fence leaves the cache unchanged.

### Non-blocking concerns

- [Accuracy] The proposed account shares allocate both dollars and tokens by main-session log token weight. The existing parser says log output counts are initial rather than final, and result totals can include work that is not represented by main-session events. The panel’s wording does not identify the allocation as an estimate — `.plans/20261221-115518-account-usage-insights.md:22`; `.claude/scripts/run-usage.mjs:220`, `.claude/scripts/run-usage.mjs:142` — describe the estimate and its limits in the panel and guide.
- [Regression coverage] Step 12 replaces the existing `v: 1` upgrade fixture with `v: 2`, although `v: 1` lines remain supported and need their quality fields populated from the report — `.plans/20261221-115518-account-usage-insights.md:114`; `apps/dashboard/features/insights/insights-more.test.mjs:351` — retain a direct `v: 1` to `v: 3` upgrade case as well.
- [Verification limit] The claimed historical `session-owner` coverage and the format after a real account switch are **not verified** by this reading-only review. The parent says the switch format has not yet been observed — `.plans/20261221-115517-account-usage-parent.md:7` — the planned owner check on real data is needed to verify those claims.

### Edge cases the plan should address

- A transcript moves or a larger duplicate appears after its session was cached — the selected path and later account switches must refresh.
- The watcher loses ownership during a transcript read — no session cache should be committed by the old holder.
- One run spans several transcripts whose combined size exceeds the tick budget, or one transcript exceeds it alone — processing must eventually finish without publishing a partial split.
- A session first receives a `session-owner` line after earlier timestamped activity — assigning the first known account from the session start can attribute earlier unknown usage to it.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261221-115518-account-usage-insights.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make session-cache refresh rediscover paths for cached sessions, including missing files, and test a transcript moved to another project folder and a newly larger duplicate. The current lookup excludes cached sessions, so it cannot detect the planned path change (evidence: .plans/20261221-115518-account-usage-insights.md:108; .claude/scripts/run-usage.mjs:231).
2. Define bounded, resumable run-account processing across ticks. Do not write a completed v: 3 split until all relevant transcripts have been processed, and guarantee progress when one transcript exceeds the budget. Add multi-session and oversized-transcript tests (evidence: .plans/20261221-115518-account-usage-insights.md:107; .plans/20261221-115518-account-usage-insights.md:111; apps/dashboard/features/insights/ledger.mjs:587; apps/dashboard/features/watcher/watcher.mjs:715).
3. Call the watcher’s beforeWrite fence immediately before committing the session cache, propagate loss of ownership instead of converting it to sessionsWarning, and test that a lost fence leaves the cache unchanged (evidence: .plans/20261221-115518-account-usage-insights.md:108; .plans/20261221-115518-account-usage-insights.md:112; apps/dashboard/features/watcher/watcher.mjs:715; apps/dashboard/features/insights/ledger.mjs:608).

SHOULD FIX:
1. Describe run-account dollars and tokens as estimates in the panel and guide, including that main-session log weights do not necessarily represent final output or all result usage (evidence: .plans/20261221-115518-account-usage-insights.md:22; .claude/scripts/run-usage.mjs:142; .claude/scripts/run-usage.mjs:220).
2. Retain a direct v: 1 to v: 3 upgrade test that checks report-derived quality fields, alongside the new v: 2 upgrade test (evidence: .plans/20261221-115518-account-usage-insights.md:114; apps/dashboard/features/insights/insights-more.test.mjs:351).

ADD THESE EDGE CASES:
- A transcript moves or a larger duplicate appears after its session was cached.
- The watcher loses ownership during a transcript read.
- One run spans transcripts whose combined size exceeds the tick budget, or one transcript exceeds the budget alone.
- The first session-owner line follows earlier timestamped activity; do not silently attribute the earlier unknown usage to that account.

Do not change anything the validation did not flag.
```