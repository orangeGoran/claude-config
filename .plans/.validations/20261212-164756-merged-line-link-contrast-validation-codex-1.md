## Plan validation (codex): 20261212-164756-merged-line-link-contrast.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Release note] The plan specifies `audience: internal` for a visible dashboard change — `.plans/20261212-164756-merged-line-link-contrast.md:70`; `changelog.d/README.md:45` — the changelog rules reserve `internal` for changes that affect no user and prescribe `both` for most screen changes. Use `audience: both` and include the required `customer.en` text.

### Non-blocking concerns

- [Verification] The `grep` check can pass before the change because `#005cc5` already appears as `--gitM` — `.plans/20261212-164756-merged-line-link-contrast.md:108`; `apps/dashboard/page/js/shell/base.css:17`. Match the light-theme `--link` declaration specifically.
- [Evidence] The open-PR overlap and painted-page contrast claims were not verified in this read-only review — `.plans/20261212-164756-merged-line-link-contrast.md:14`; `.plans/20261212-164756-merged-line-link-contrast.md:20`. Current PR inspection and the planned browser/axe check would establish them.

### Edge cases the plan should address

- A missing or changed `.mergedline` mix declaration — the test should fail clearly if it cannot extract the percentage, rather than silently skip the contrast check.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [ ] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-164756-merged-line-link-contrast.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the release-note audience to both and require customer.en text for the visible dashboard change. The changelog rules reserve internal for changes that affect no user and prescribe both for most screen changes. (evidence: .plans/20261212-164756-merged-line-link-contrast.md:70; changelog.d/README.md:45)

SHOULD FIX:
1. Make the grep verification match the light-theme --link declaration specifically; #005cc5 already exists as --gitM before implementation. (evidence: .plans/20261212-164756-merged-line-link-contrast.md:108; apps/dashboard/page/js/shell/base.css:17)

ADD THESE EDGE CASES:
- Fail clearly when the .mergedline mix declaration or its percentage cannot be extracted. (evidence: .plans/20261212-164756-merged-line-link-contrast.md:69; apps/dashboard/features/plans/plan-tree.css:18)

Do not change anything the validation did not flag.
```