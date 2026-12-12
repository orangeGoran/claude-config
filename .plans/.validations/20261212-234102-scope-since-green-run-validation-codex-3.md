## Plan validation (codex): 20261212-234102-scope-since-green-run.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy] The planned Fix round wording leaves the existing statement that a failed run recorded no mark, so `check full` cannot exit 0. A failed Tests only run retains the earlier green mark, and the plan expressly permits reuse if the fix restores that tree — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:59`, `.plans/20261212-234102-scope-since-green-run.md:100` — update the existing statement to distinguish the two failure paths.

### Edge cases the plan should address

- A Tests only failure followed by a fix that restores every counted file to the green tree — verify that the retained mark permits `check full` to reuse the green run and that the Fix round text describes that outcome consistently.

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
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-234102-scope-since-green-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Update the Fix round edit to distinguish a failed full run, which removes the previous mark at start, from a failed Tests only run, which retains it. Remove the unconditional statement that check full cannot exit 0 after a failure. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:59; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:577; .plans/20261212-234102-scope-since-green-run.md:100)

ADD THESE EDGE CASES:
- A Tests only failure followed by a fix that restores every counted file to the green tree: check full reuses the retained green mark.

Do not change anything the validation did not flag.
```