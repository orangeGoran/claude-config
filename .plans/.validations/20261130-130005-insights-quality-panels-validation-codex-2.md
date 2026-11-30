## Plan validation (codex): 20261130-130005-insights-quality-panels.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The proposed sync treats a future-version line as unchanged only while its source files match. If a `v: 3` run’s report or log changes, it appends a `v: 2` line and makes that the latest record, discarding fields that the newer writer may have stored — `.plans/20261130-130005-insights-quality-panels.md:122`, `apps/dashboard/insights.mjs:140`, `apps/dashboard/insights.mjs:366` — preserve unsupported newer versions and test both unchanged and changed sources.
- [Release note] The plan specifies `audience: internal` for three new visible panels — `.plans/20261130-130005-insights-quality-panels.md:141`, `changelog.d/README.md:38` — the changelog guidance reserves `internal` for changes that affect no user and calls for `both` for a new screen or behavior. Use `audience: both` and add the required customer text.

### Non-blocking concerns

- [Verification] The three `grep` commands in How to verify are not listed as project commands in `AGENTS.md` or `package.json` — `.plans/20261130-130005-insights-quality-panels.md:209`, `AGENTS.md:99` — replace them with permitted checks or add the commands through the project’s prescribed process.
- [Dependency] The picker filtering, panel placement and related markup depend on plan 3, which is still planned in this checkout — `.plans/20261130-100004-insights-more-panels.md:1`, `.plans/20261130-130005-insights-quality-panels.md:118` — their final integration cannot be verified until that plan merges; retain the pre-edit check and reconcile the implementation against the merged code.
- [Browser test] The comparison uses the live dashboard on port 4899 and a throwaway HOME on port 4911, but asks the other panels to show the same numbers — `.plans/20261130-130005-insights-quality-panels.md:200` — define comparable isolated fixtures for both versions or compare only behavior that does not depend on their different data.

### Edge cases the plan should address

- A `v: 3` record whose report changes, log changes, or both change — an older writer must not replace the newest record with a `v: 2` record.
- A dashboard that cannot be restarted under the relay rule — the migration instructions must leave the upgrade pending until the new reader is running.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — plan 3’s final implementation is not yet available
- [ ] Reference implementation mirrored, deviations justified — final plan 3 integration remains unverified
- [ ] Breaking changes for changed symbols listed (consumer search done) — newer-version overwrite is missing
- [ ] Wiring & registration matches the code — pending plan 3 merge
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail — `grep` commands are not listed project commands
- [ ] Release note step present (or `no-changelog` justified) — the specified audience conflicts with the changelog guidance

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-130005-insights-quality-panels.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve run-log records with a version newer than LINE_V during sync, including when their log or report changes. Add tests for unchanged and changed sources so an older writer cannot append a v: 2 record over a newer record. (evidence: .plans/20261130-130005-insights-quality-panels.md:122; apps/dashboard/insights.mjs:140; apps/dashboard/insights.mjs:366)
2. Change the release note to audience: both and require customer text for the three visible panels. (evidence: .plans/20261130-130005-insights-quality-panels.md:141; changelog.d/README.md:38)

SHOULD FIX:
1. Replace the unlisted grep verification commands with permitted checks or add the commands through the project’s prescribed process. (evidence: .plans/20261130-130005-insights-quality-panels.md:209; AGENTS.md:99)
2. Retain the pre-edit check of plan 3’s merged implementation and reconcile the picker filtering and panel wiring against it. (evidence: .plans/20261130-100004-insights-more-panels.md:1; .plans/20261130-130005-insights-quality-panels.md:118)
3. Define comparable isolated data for the old and new dashboards in the browser comparison, or limit the comparison to behavior independent of their different data. (evidence: .plans/20261130-130005-insights-quality-panels.md:200)

ADD THESE EDGE CASES:
- A v: 3 record whose report changes, log changes, or both change: an older writer must preserve it.
- A dashboard that cannot be restarted under the relay rule: leave migration pending until the new reader is running.

Do not change anything the validation did not flag.
```