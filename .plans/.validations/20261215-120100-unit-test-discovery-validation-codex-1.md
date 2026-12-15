## Plan validation (codex): 20261215-120100-unit-test-discovery.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Edge case] Deleting a test-shaped file outside `pipeline.unitTestFiles` will still be treated as deleting a unit test. `testsOf()` returns no tests for every deleted test-shaped path, and `scopedTests()` suppresses its `no test:` entry — `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:700`, `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:741` — this contradicts the plan’s rule that an excluded file is treated like any other changed file and can miss tests that depend on a deleted helper. Apply the unit-test predicate to both deletion branches and test an excluded deleted helper reached by an included test.

### Non-blocking concerns

- [Tests] The proposed fixture uses `scopeRepo`, which adds six filler tests and starts with an existing branch edit; the stated unfiltered count of three tests and one changed file will not follow from that fixture as written — `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:864` — specify an isolated fixture or account for its existing files and change.
- [Verification] The plan’s grep command succeeds if the term appears in any one of the three files, so it does not prove that all three were updated — `.plans/20261215-120100-unit-test-discovery.md:140` — check each file separately.

### Edge cases the plan should address

- A deleted test-shaped file excluded by the patterns that is imported by an included unit test — the dependent test should still be scoped.
- An empty or missing pattern list — confirm both retain the existing behavior.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261215-120100-unit-test-discovery.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update both deleted-test branches so a deleted test-shaped path outside pipeline.unitTestFiles is treated as an ordinary changed path: find included tests that reach it, or report it on no test. Add a test with an excluded deleted helper imported by an included unit test. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:700 and skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:741)

SHOULD FIX:
1. Specify an isolated test fixture, or account for scopeRepo's filler tests and existing branch edit, so the proposed counts are correct. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:864)
2. Check each documentation and implementation file separately for unitTestFiles; one grep over all three can succeed when only one matches. (evidence: .plans/20261215-120100-unit-test-discovery.md:140)

ADD THESE EDGE CASES:
- A deleted test-shaped file excluded by the patterns that is imported by an included unit test.
- An empty or missing pattern list retains the existing behavior.

Do not change anything the validation did not flag.
```