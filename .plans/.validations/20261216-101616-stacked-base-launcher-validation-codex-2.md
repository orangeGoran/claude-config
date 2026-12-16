## Plan validation (codex): 20261216-101616-stacked-base-launcher.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Compatibility] The proposed `report_base_problem()` reads the report itself and accepts only a valid Base value or stacked pair, but does not preserve the existing fallback for an old report with no Base line. Replacing the current checks as directed would make resume and `--chat-rules` reject those reports. — `.plans/20261216-101616-stacked-base-launcher.md:90`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1452` — Preserve the distinction between a missing Base line, which defaults to `$BASE_BRANCH`, and an empty Base line, which fails; add tests for both paths.

### Non-blocking concerns

- [Consistency] The planned `plan-lanes.mjs` validation omits S1’s own-branch check, although the launcher and dashboard apply it. A malformed report can therefore select its Final base in lane calculations while the other readers reject it. — `.plans/20261216-101616-stacked-base-launcher.md:95`, `skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:348` — Apply the own-branch check using the report slug and test it.

### Edge cases the plan should address

- An old report with no Base line versus a report with an explicitly empty Base line — they have different existing resume behavior.
- A stacked report whose Base names its own `auto/<slug>` branch — all report readers should reject the pair consistently.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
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
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-101616-stacked-base-launcher.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve the existing fallback to $BASE_BRANCH when a report has no Base line in report_base_problem(), while continuing to reject an explicitly empty Base line. Add resume and --chat-rules tests for both cases. (evidence: .plans/20261216-101616-stacked-base-launcher.md:90; skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1452)

SHOULD FIX:
1. Make plan-lanes.mjs reject a stacked report Base that names the report's own auto/<slug> branch, and test that case. (evidence: .plans/20261216-101616-stacked-base-launcher.md:95; skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:348)

ADD THESE EDGE CASES:
- An old report with no Base line versus a report with an explicitly empty Base line.
- A stacked report whose Base names its own auto/<slug> branch.

Do not change anything the validation did not flag.
```