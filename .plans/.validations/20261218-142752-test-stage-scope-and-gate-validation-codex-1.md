## Plan validation (codex): 20261218-142752-test-stage-scope-and-gate.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Failure parsing] The gate can accept a failed scoped run after sorting only some failing files. `failingTests()` reads from the **last** node:test failure summary and deduplicates by test name; `check-slot.mjs` can output several failed parts. The plan also accepts the run when the files it did find sort as flaky or base failures, even if another failure has no identifiable location. — `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:441`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1008`, `.plans/20261218-142752-test-stage-scope-and-gate.md:145` — This can mark a run done while a regression remains. Parse every failed part and fail closed when any failure cannot be accounted for; test multiple parts, duplicate test names and mixed identifiable and unidentified failures.

- [Signature and data shape] The plan passes the `at` values from `failingTests()` to `normalizeFailed()`, but those values include `:<line>` and `normalizeFailed()` expects a file path. — `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:437`, `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:825`, `.plans/20261218-142752-test-stage-scope-and-gate.md:145` — Normal node:test failures will not resolve to scoped files, so the gate takes the generic failure path instead of sorting them. Extract the file path before normalization and test both relative and absolute locations.

- [Existing tests and sequencing] The plan changes the default folder behavior but does not update the existing selftest that explicitly expects folder links, including its `scope full` assertion. It also runs the graph proof tests in step 4 before step 5 updates their folder-option call. — `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:1075`, `test/suite-mark-graph.test.mjs:47`, `.plans/20261218-142752-test-stage-scope-and-gate.md:133` — The prescribed checks fail. Update the old-rule assertions to request the old option, revise the default scope assertion, and apply both test edits before running their shared check. Also update plan 1’s tests that assert today’s defaults.

- [Fallback contract] The plan rewrites a failing gate’s result to `## Result: failed — tests failing`, but its chain test expects `tests failed: test/a.test.mjs`. `parseResult()` returns the result-line reason before reading the failed-file lines. — `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:231`, `.plans/20261218-142752-test-stage-scope-and-gate.md:149`, `.plans/20261218-142752-test-stage-scope-and-gate.md:233` — The specified chain test cannot pass, and the reported reason is not the one the plan promises. Choose one contract, update the parser or expectation accordingly, and verify it remains compatible with the parallel partial-fallback plan.

### Non-blocking concerns

- [Prerequisite] Plan 1 is not present in this checkout as implemented: `scripts/test-stage-cost.mjs` does not yet exist, and the template does not yet have `testWalk`. The plan correctly waits for that merge, but its eventual signatures and tests cannot yet be verified. Recheck them against the merged implementation before this plan runs. — `.plans/20261218-142752-test-stage-scope-and-gate.md:7`, `.plans/20261218-114812-test-stage-cost-measure.md:78`

### Edge cases the plan should address

- A failed part has no parseable test location while another part has a sortable failure — the gate must not pass on partial evidence.
- Two files have failing tests with the same name — both files must be considered.
- A failure location is an absolute path or a relative path with a line number — both must resolve to the scoped file.
- A chain of test support files contains a cycle — define whether it belongs in the support set and test the chosen behavior.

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
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-142752-test-stage-scope-and-gate.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the proposed use of failingTests() as the sole source of failing files with parsing that accounts for every failed part and fails closed on any unidentified failure. Add tests for multiple failed parts, duplicate test names across files, and a mixture of identifiable and unidentified failures. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:441; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1008; .plans/20261218-142752-test-stage-scope-and-gate.md:145)
2. Extract the file path from each failure location before calling normalizeFailed(); add tests for relative and absolute locations with line numbers. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:437; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:825; .plans/20261218-142752-test-stage-scope-and-gate.md:145)
3. Update the existing folder-rule selftest to request the old option and revise its default scope assertion. Update plan 1's tests that assert today's defaults. Apply the graph proof-test edits before running the shared check in step 4. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:1075; test/suite-mark-graph.test.mjs:47; .plans/20261218-142752-test-stage-scope-and-gate.md:133)
4. Reconcile the failed result line with the expected launcher fallback reason: either update parseResult() or change the chain-test expectation. Verify the chosen contract with the parallel partial-fallback plan. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:231; .plans/20261218-142752-test-stage-scope-and-gate.md:149; .plans/20261218-142752-test-stage-scope-and-gate.md:233)

SHOULD FIX:
1. Recheck plan 1's actual merged signatures and tests before implementation; its measuring script and testWalk option are not present in this checkout yet. (evidence: .plans/20261218-142752-test-stage-scope-and-gate.md:7; .plans/20261218-114812-test-stage-cost-measure.md:78)

ADD THESE EDGE CASES:
- A failed part has no parseable location while another part has a sortable failure.
- Two files have failing tests with the same name.
- Failure locations use absolute or relative paths followed by line numbers.
- A cycle of test support files must have a defined classification.

Do not change anything the validation did not flag.
```