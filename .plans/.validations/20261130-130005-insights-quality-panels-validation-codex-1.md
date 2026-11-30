## Plan validation (codex): 20261130-130005-insights-quality-panels.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancy] The plan says all old runs get quality fields on a watcher tick or through `--migrate`, but `syncLedger()` discovers runs only from existing `.log` files. A ledger entry whose log was removed is never considered, even if its report remains. — `apps/dashboard/insights.mjs:356`, `.plans/20261130-130005-insights-quality-panels.md:137` — The promised upgrade and documentation would be wrong for retained history. Qualify the guarantee and release note, and test a missing-log entry; if those entries must be upgraded, specify an approach consistent with the parent decision.

### Non-blocking concerns

- [Reference] Plan 3 has not yet landed in this checkout, so its final page wiring and the removal of the documented placeholder cannot be verified against implemented code. — `.plans/20261130-130005-insights-quality-panels.md:24` — Recheck those integration points after the stated dependency merges.
- [Contract] The round regex accepts `Round 0`, although the proposed run-log contract permits only integers of at least 1. — `.plans/20261130-130005-insights-quality-panels.md:63`, `.plans/20261130-130005-insights-quality-panels.md:117` — Reject zero and add a parser case.

### Edge cases the plan should address

- A retained `v: 1` ledger entry whose `.log` was deleted, with and without its report — it cannot be discovered by the proposed sync.
- A review line containing `Round 0` — it must not produce a value outside the stated contract.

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
- [ ] Docs: current state only respected
- [ ] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-130005-insights-quality-panels.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Qualify the promised automatic upgrade in the goal, steps, documentation and release note for ledger entries whose source log no longer exists, and add a test for that case. If those entries must be upgraded, specify an approach consistent with the parent decision. syncLedger discovers runs only by listing .log files, so it cannot upgrade a retained ledger entry after its log is deleted (evidence: apps/dashboard/insights.mjs:356; .plans/20261130-130005-insights-quality-panels.md:137).

SHOULD FIX:
1. Require a positive round number in the parser and test Round 0, to match the run-log contract (evidence: .plans/20261130-130005-insights-quality-panels.md:63 and :117).
2. Recheck the final plan 3 page wiring and documentation after its merge, since that implementation is not yet present in this checkout (evidence: .plans/20261130-130005-insights-quality-panels.md:24).

ADD THESE EDGE CASES:
- A retained v: 1 ledger entry with a deleted source log, both with and without its report.
- A review line containing Round 0.

Do not change anything the validation did not flag.
```