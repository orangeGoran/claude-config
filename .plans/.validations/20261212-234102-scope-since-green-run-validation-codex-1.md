## Plan validation (codex): 20261212-234102-scope-since-green-run.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Verification] The final `git grep` command has no headless allow rule. The shared settings allow several specific Git commands, but not `git grep`; the launcher’s additional rules do not add it either — `.plans/20261212-234102-scope-since-green-run.md:146`, `.claude/settings.json:7`, `.claude/scripts/auto-pipeline.sh:81` — the run can stop at verification. Replace it with an allowed check that can fail, or add an applicable allow rule.
- [Edge case] `onlyTests()` accepts every deleted test-shaped path, including deleted end-to-end tests — `.plans/20261212-234102-scope-since-green-run.md:84`, `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:342` — an end-to-end deletion can incorrectly qualify for the tests-only Final run. Apply the unit-test classification to deleted paths too, and test both named and configured end-to-end paths.
- [Integration] The new Tests only branch does not say what to do when “Test (one file)” is unavailable — `.plans/20261212-234102-scope-since-green-run.md:92`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:21` — a project with a full-suite command but no single-file command could mark the Final run as passed without running the selected tests. Fall through to the full run when selected files are nonempty and the single-file command is unavailable.
- [Failure handling] A tests-only failure goes to the Fix round but leaves the earlier green mark intact; the proposed branch remains eligible on the next Final run — `.plans/20261212-234102-scope-since-green-run.md:92`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:51` — it can bypass the existing requirement to run the full suite after a failed Final run. Explicitly disable Tests only after such a failure, including after resume, and test that control flow.

### Non-blocking concerns

- None.

### Edge cases the plan should address

- A deleted end-to-end test matched by `pipeline.e2ePaths` — it must not qualify as a deleted unit test.
- A tests-only failure followed by a fix and resume — the next Final run must retain the failure policy.
- A nonempty scoped list when “Test (one file)” is unavailable — the full suite must be the fallback.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-234102-scope-since-green-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the final git grep verification with an allowed check that can fail, or add an applicable headless allow rule. (evidence: .plans/20261212-234102-scope-since-green-run.md:146, .claude/settings.json:7, .claude/scripts/auto-pipeline.sh:81)
2. Classify deleted paths as unit tests using the same end-to-end exclusions as existing unit tests; add tests for deleted named and configured end-to-end paths. (evidence: .plans/20261212-234102-scope-since-green-run.md:84, skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:342)
3. Make the Tests only branch fall through to the full run when it selects files and “Test (one file)” is unavailable; add a test of that fallback. (evidence: .plans/20261212-234102-scope-since-green-run.md:92, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:21)
4. Disable Tests only after a tests-only Final run fails, including after resume, so the Fix round runs the full suite; add a test of that control flow. (evidence: .plans/20261212-234102-scope-since-green-run.md:92, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:51)

SHOULD FIX:
None.

ADD THESE EDGE CASES:
- A deleted end-to-end test matched by pipeline.e2ePaths.
- A tests-only failure followed by a fix and resume.
- A nonempty scoped list when “Test (one file)” is unavailable.

Do not change anything the validation did not flag.
```