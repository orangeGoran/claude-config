## Plan validation (codex): 20261212-234102-scope-since-green-run.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration shape] **Tests only** can bypass the existing protection for ignored paths that a project explicitly includes in `pipeline.unitPaths`. `covers full` checks changed `.plans/` and `changelog.d/` paths against those patterns, but the proposed `onlyTests()` uses `changedEntries()`, which excludes them. A configured path can therefore make Covers refuse to skip, then be ignored by Tests only, which can accept a zero-file run — [suite-mark.mjs:223](skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs#L223), [suite-mark.mjs:607](skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs#L607), [plan:88](.plans/20261212-234102-scope-since-green-run.md#L88) — make Tests only preserve the Covers guard for explicitly covered ignored paths, and test that case.

- [Project rules] The plan adds a changelog entry but omits the required changelog validation command — [changelog.d/AGENTS.md:7](changelog.d/AGENTS.md#L7), [plan:109](.plans/20261212-234102-scope-since-green-run.md#L109) — add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification.

### Non-blocking concerns

- [Control flow] After a Tests only failure, the old green mark remains. If the fix restores the tree to that mark, the next Final run can exit at `check full` before reaching the exclusions for Covers and Tests only. This conflicts with the plan’s promise that the next Final run is a full run — [plan:99](.plans/20261212-234102-scope-since-green-run.md#L99), [unit-suite.md:27](skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md#L27) — define whether reuse of the restored green tree is intended, and align the instructions and test with that decision.

### Edge cases the plan should address

- A project explicitly includes a changed `.plans/` or `changelog.d/` path in `pipeline.unitPaths`, with and without a changed unit test — the Final run must honor that configuration.
- A Tests only failure is fixed by restoring the tree to the recorded green mark — the next-run behavior must be explicit.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-234102-scope-since-green-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve the Covers protection for changed .plans/ and changelog.d/ paths explicitly matched by pipeline.unitPaths when deciding whether Tests only may apply. Add a test proving those paths cannot lead to a zero-file Tests only pass. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:223, skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:607, .plans/20261212-234102-scope-since-green-run.md:88)
2. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to How to verify for the new changelog entry. (evidence: changelog.d/AGENTS.md:7, .plans/20261212-234102-scope-since-green-run.md:109)

SHOULD FIX:
1. Define and test the next Final run when a Tests only failure is fixed by restoring the tree to the old green mark; align the stated full-run rule with the initial check full reuse. (evidence: .plans/20261212-234102-scope-since-green-run.md:99, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:27)

ADD THESE EDGE CASES:
- A changed .plans/ or changelog.d/ path explicitly matched by pipeline.unitPaths, both with and without a changed unit test.
- A Tests only failure followed by a fix that restores the tree to the recorded green mark.

Do not change anything the validation did not flag.
```