## Plan validation (codex): 20261221-115518-account-usage-insights.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] Step 16 declares `names` in `renderInsights()`, which already declares `names` for the project chips — `.plans/20261221-115518-account-usage-insights.md:124`, `apps/dashboard/features/insights/page.js:53` — following the step literally gives a duplicate lexical declaration and prevents the page module from loading. Use a distinct name such as `accountNames` and pass it to the account panels.

- [Data correctness] The cache can mark a transcript covered through the time of a full read even when the last line is an unresolved `session-owner` switch. `chatAccount()` then consults only the completed segments and can attribute a later turn to the previous account — `.plans/20261221-115518-account-usage-insights.md:20`, `.plans/20261221-115518-account-usage-insights.md:112`, `.plans/20261221-115518-account-usage-insights.md:114` — keep the unresolved interval Unknown until a timestamp resolves the switch, and test that case.

- [Data correctness] The backfill rule in step 4 checks the line’s `at` time against `covered`, but a backfill line represents a whole local day. The context requires the **end** of that day to be covered — `.plans/20261221-115518-account-usage-insights.md:20`, `.plans/20261221-115518-account-usage-insights.md:112`, `apps/dashboard/features/insights/backfill.mjs:118` — otherwise an unread switch later that day can assign the day’s tokens to the wrong account. Specify and test the day-end coverage check, including a daylight-saving boundary.

- [Retry and progress] A run with an unreadable transcript is deferred and retried on every call, while the existing loop processes logs in sorted order and checks the byte budget before each run — `.plans/20261221-115518-account-usage-insights.md:117`, `apps/dashboard/features/insights/ledger.mjs:578`, `apps/dashboard/features/insights/ledger.mjs:590` — a large repeatedly failing run can consume the budget every tick and indefinitely prevent later runs from being added or upgraded. Add a bounded retry delay or fair scheduling that preserves retries and lets later runs progress, with a test covering a run larger than the budget.

### Non-blocking concerns

- [Verification] The claims about real transcript formats, historic chat coverage, and account switches were not verified: the review is limited to repository reads. The planned owner check on real data would help verify them after merge — `.plans/20261221-115518-account-usage-insights.md:16`, `.plans/20261221-115518-account-usage-insights.md:162`.
- [Cache refresh] Clarify how `covered` advances when a transcript remains unchanged after its last read. A completed chat turn can arrive after that read, and the specified incremental path reads only files that grew — `.plans/20261221-115518-account-usage-insights.md:20`, `.plans/20261221-115518-account-usage-insights.md:114`. Add a test for a later turn with an unchanged, fully read transcript.

### Edge cases the plan should address

- A transcript ends with an unresolved account switch, then receives the timestamp in a later refresh.
- A backfill day is only partly covered, including a local day with a daylight-saving transition.
- A failed run exceeds the tick budget while later runs need processing.
- A fully read transcript does not grow before the chat result is logged.
- A transcript is temporarily absent during a run upgrade and later appears: the proposed v3 line otherwise retains its Unknown split until the run log changes.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
1. Rename the account-name variable in renderInsights() and update its uses so it does not redeclare the existing project-chip names variable. (evidence: .plans/20261221-115518-account-usage-insights.md:124; apps/dashboard/features/insights/page.js:53)
2. Keep the interval after an unresolved session-owner switch Unknown until a later timestamp resolves the switch. Add a test where the transcript ends with the switch and a later refresh supplies the timestamp. (evidence: .plans/20261221-115518-account-usage-insights.md:20, :112, :114)
3. Make chatAccount() require coverage through the end of the local day before attributing a backfill line. Add tests for partial-day coverage and a daylight-saving transition. (evidence: .plans/20261221-115518-account-usage-insights.md:20, :112; apps/dashboard/features/insights/backfill.mjs:118)
4. Give unreadable-transcript retries a bounded delay or fair scheduling so a repeatedly failing run cannot consume every tick's byte budget and starve later runs. Add a test with a failing run larger than the budget followed by an eligible run. (evidence: .plans/20261221-115518-account-usage-insights.md:117; apps/dashboard/features/insights/ledger.mjs:578, :590)

SHOULD FIX:
1. Specify how coverage advances when a fully read transcript stays unchanged and a chat result arrives later; add a test for that sequence. (evidence: .plans/20261221-115518-account-usage-insights.md:20, :114)
2. Retain the owner check for real transcript formats and account switches, because those claims were not verified during this read-only review. (evidence: .plans/20261221-115518-account-usage-insights.md:16, :162)

ADD THESE EDGE CASES:
- An unresolved switch at the end of a transcript is resolved in a later refresh.
- A backfill day is only partly covered, including a daylight-saving transition.
- An unreadable run exceeds the tick budget while later runs need processing.
- A fully read transcript remains unchanged before its chat result is logged.
- A transcript is temporarily absent during a run upgrade and later appears; specify whether and how the Unknown split is corrected.

Do not change anything the validation did not flag.
```