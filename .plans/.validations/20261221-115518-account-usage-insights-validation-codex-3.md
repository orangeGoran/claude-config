## Plan validation (codex): 20261221-115518-account-usage-insights.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data accuracy] The plan drops an account when a rounded share is zero, but cost and token shares are rounded independently. An account can have a zero cost share and a nonzero token share; dropping it loses tokens from the Accounts panel. — `.plans/20261221-115518-account-usage-insights.md:23`, `.claude/scripts/run-usage.mjs:37` — Keep an account when either share is nonzero, and test that both columns still sum to 10,000 units.
- [Data accuracy] The cache can stop partway through a transcript, but `chatAccount()` uses the last known segment for any later turn. A switch in the unread portion therefore assigns later turns to the wrong account until the cache catches up; a backfill day can also appear to have no switch. — `.plans/20261221-115518-account-usage-insights.md:110`, `.plans/20261221-115518-account-usage-insights.md:112` — Track the covered time range and return Unknown when the turn or complete backfill day is beyond proven coverage.
- [Retry] A transcript read error becomes an Unknown share, and the resulting `v: 3` line is treated as complete. An unchanged run is then skipped, so a temporary read failure can leave it Unknown permanently even after the transcript becomes readable. — `.plans/20261221-115518-account-usage-insights.md:111`, `.plans/20261221-115518-account-usage-insights.md:115`, `apps/dashboard/features/insights/ledger.mjs:588` — Distinguish retryable read failures from genuinely missing data and retry without replacing previously known attribution.
- [Data preservation] A resumed run recomputes its entire split when its log changes. If an earlier session transcript was deleted after a good split was stored, its known attribution becomes Unknown. The same log contains all sessions of a resumed run. — `.plans/20261221-115518-account-usage-insights.md:115`, `docs/plans-dashboard.md:1652` — Preserve enough earlier attribution to combine it with new work when old transcripts are unavailable, and test a resume after transcript deletion.
- [Wiring] The specified `insAccountPanel()` takes a `looks` argument, but the specified page call supplies only rows and names. The map passed to `insTopPanel()` is therefore not passed to the Accounts panel, so the proposed shared colours are not wired and the panel may fail when it reads the missing map. — `.plans/20261221-115518-account-usage-insights.md:121`, `.plans/20261221-115518-account-usage-insights.md:122` — Construct one map and pass it to both consumers; cover the actual page rendering path.

### Non-blocking concerns

- [Verification] The browser test compares an isolated fixture dashboard with the live dashboard, although it asks for the same data in both. The live dashboard’s data is not established to match the fixture. — `.plans/20261221-115518-account-usage-insights.md:158` — Compare isolated old and new servers seeded with the same fixture.
- [Not verified] The claimed historical transcript coverage and live-switch format cannot be verified under this review’s limits. — `.plans/20261221-115518-account-usage-insights.md:16` — The planned owner check on real data can verify the observed format after a switch.

### Edge cases the plan should address

- A run log or report changes while `runAccounts()` yields — recheck the source after the asynchronous reads before appending, so a stale snapshot is not recorded as current. The existing check precedes record creation (`apps/dashboard/features/insights/ledger.mjs:605`).
- A continuously growing early transcript consumes the cache budget on every tick — ensure later sessions get a turn.
- A transcript ends with an incomplete line or a pending owner switch — do not treat later chat times as covered until the relevant timestamp has been read.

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
1. Keep an account in the run split when either its rounded cost share or token share is nonzero. Add a test where one rounds to zero and the other does not, and assert that each metric's shares sum to 10,000 units. (evidence: .plans/20261221-115518-account-usage-insights.md:23; .claude/scripts/run-usage.mjs:37)
2. Track the time range covered by each incremental session cache. Return Unknown for a turn or backfill day whose attribution is not yet fully covered, and test a switch in the unread portion. (evidence: .plans/20261221-115518-account-usage-insights.md:110; .plans/20261221-115518-account-usage-insights.md:112)
3. Distinguish temporary transcript read failures from genuinely missing data. Retry failed attribution for an unchanged run without discarding previously known attribution; add a failure-then-success test. (evidence: .plans/20261221-115518-account-usage-insights.md:111; .plans/20261221-115518-account-usage-insights.md:115; apps/dashboard/features/insights/ledger.mjs:588)
4. Preserve enough prior account attribution to combine it with new work when a run resumes after an older session transcript was deleted. Test that the earlier known attribution survives. (evidence: .plans/20261221-115518-account-usage-insights.md:115; docs/plans-dashboard.md:1652)
5. Construct one account-style map in the page and pass it to both insAccountPanel() and insTopPanel(). Test the actual page rendering path and matching colours. (evidence: .plans/20261221-115518-account-usage-insights.md:121; .plans/20261221-115518-account-usage-insights.md:122)

SHOULD FIX:
1. Compare isolated old and new dashboard servers seeded with the same fixture in the browser test. (evidence: .plans/20261221-115518-account-usage-insights.md:158)

ADD THESE EDGE CASES:
- Recheck the run log and report after asynchronous transcript reads and before appending the ledger line. (evidence: apps/dashboard/features/insights/ledger.mjs:605)
- Ensure a continuously growing transcript cannot consume every cache budget and starve later sessions. (evidence: .plans/20261221-115518-account-usage-insights.md:112)
- Keep chat times beyond an incomplete line or pending owner switch Unknown until their timeline coverage is proven. (evidence: .plans/20261221-115518-account-usage-insights.md:110)

Do not change anything the validation did not flag.
```