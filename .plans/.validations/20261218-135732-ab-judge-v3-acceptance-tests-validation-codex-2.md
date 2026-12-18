## Plan validation (codex): 20261218-135732-ab-judge-v3-acceptance-tests.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The suite cleanup removes files by the `ab-v3-*.test.mjs` prefix **before** checking for collisions. A pre-existing file with that prefix can therefore be deleted instead of causing the promised collision refusal — [plan:164](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:164), [plan:40](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:40) — Track files actually installed by the harness, or recreate the copies safely, and refuse collisions before removing anything not proven to be harness-owned.
- [Path safety] The writer’s `folder` is accepted if it exists under `base/` and matches `TEST_PATH`, but that expression matches a `test/` segment anywhere; it does not reject `..`, absolute paths, or symlink escapes — [plan:163](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:163), [sandbox.mjs:32](/Users/gorantubic/Workspace/claude-config/apps/ab-test/sandbox.mjs:32) — A writer answer can direct suite writes or cleanup outside the intended folders. Require normalized relative paths and verify real-path containment for the base, stage and copy destinations.
- [Scoring] The name-guess check depends on the failure’s error line and a failing kept test name. In the existing real missing-export TAP fixture, the missing name is in comments, the error line is only `test failed`, and the file fails before any test name is available — [plan:48](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:48), [judge.test.mjs:15](/Users/gorantubic/Workspace/claude-config/apps/ab-test/test/judge.test.mjs:15), [judge.test.mjs:137](/Users/gorantubic/Workspace/claude-config/apps/ab-test/test/judge.test.mjs:137) — The plan’s own missing-export example can still penalize a correct variant for a guessed name. Preserve and inspect the diagnostic comments, and define how a file-level load failure affects its kept tests.
- [Scoring] The proposed parser collects names from `ok` lines, and the score treats those names as passes, without a rule for TAP `SKIP` or `TODO` directives — [judge v2 plan:159](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:159), [plan:49](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:49) — A test that did not execute can count as a pass and inflate the acceptance rate. Define a non-passing outcome for skipped and todo tests and cover it with TAP fixtures.

### Non-blocking concerns

- [Triage] A load failure is sent to triage with only its error line, which can be the uninformative `test failed`; the useful diagnostic is in TAP comments — [plan:42](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:42), [judge.test.mjs:21](/Users/gorantubic/Workspace/claude-config/apps/ab-test/test/judge.test.mjs:21) — Include the relevant diagnostic comments in `failures.json` so triage can assess the failure.

### Edge cases the plan should address

- A generated folder contains `..`, is absolute, or traverses a symlink outside the allowed tree.
- A copy already contains an unrelated file with the generated prefix, including after an interrupted run.
- A result fails to load a suite because of a guessed static import; the missing name appears only in TAP comments.
- A kept test is skipped or marked todo on one result.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — judge v2 interfaces are proposed by an unmerged prerequisite and require verification after it lands.
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the proposed prerequisite interfaces
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-135732-ab-judge-v3-acceptance-tests.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace prefix-only suite cleanup with a mechanism that removes only files proven to be installed by the harness, or safely recreates copies. Check for collisions before removing any unrelated file, and test a pre-existing generated-prefix file and an interrupted run. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:40 and :164)
2. Validate writer folder paths as normalized relative paths, reject traversal and absolute paths, and enforce real-path containment for base, stage and copy destinations, including symlink escapes. Add tests for each case. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:163; apps/ab-test/sandbox.mjs:32)
3. Preserve and inspect TAP diagnostic comments in the name-guess check, and define how a file-level load failure maps to the kept tests. Add a test using the real missing-export TAP shape, where the name is in comments and the error line is “test failed”. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:48; apps/ab-test/test/judge.test.mjs:15 and :137)
4. Define skipped and todo TAP tests as non-passing outcomes for acceptance scoring, and add TAP fixture tests so they cannot inflate rates. (evidence: .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:159; .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:49)

SHOULD FIX:
1. Include relevant TAP diagnostic comments in the failures sent to triage, especially for file-load failures. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:42; apps/ab-test/test/judge.test.mjs:21)

ADD THESE EDGE CASES:
- A generated folder contains `..`, is absolute, or traverses a symlink outside the allowed tree.
- A copy already contains an unrelated file with the generated prefix, including after an interrupted run.
- A result fails to load a suite because of a guessed static import; the missing name appears only in TAP comments.
- A kept test is skipped or marked todo on one result.

Do not change anything the validation did not flag.
```