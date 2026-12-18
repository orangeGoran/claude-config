## Plan validation (codex): 20261218-142752-test-stage-scope-and-gate.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Failure sorting] The gate cannot produce the promised base-failure results if this plan merges before plan 3+4. `flakyFiles()` marks every scoped test as touched, and `sortFailures()` returns `in the change` before running it alone. The sibling plan changes that behavior, so the two plans are not independent as claimed — `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:858`, `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:493`, `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:107` — make the dependency explicit or include compatible sorting behavior, and test either merge order.
- [Failure parsing] Splitting output by shard does not ensure every failing file is found: `failingTests()` deduplicates by test name within a shard. Two files with the same failing test name can collapse to one; if that file sorts as a base failure, the other failure can be missed — `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:441`, `.plans/20261218-142752-test-stage-scope-and-gate.md:160` — preserve each failure’s location or fail closed, and test duplicate names in the **same** shard.
- [Partial fallback] An unplaced failure becomes `- failed: scoped run part …`, but the sibling plan treats every `- failed:` value as a test file eligible for partial fallback. Claude can then try to run a descriptive shard label as a path while trusting the rest of the run — `.plans/20261218-142752-test-stage-scope-and-gate.md:161`, `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:108` — make unplaced failures force a full fallback, or change the shared contract so partial fallback refuses them; test the combined flow.
- [Gate completeness] The proposed gate accepts exit 0 without checking that the runner actually ran every requested file. The existing scoped-gate contract requires comparing the file list or count and running files individually when fewer ran — `.plans/20261218-142752-test-stage-scope-and-gate.md:159`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:22` — retain that check or fail closed when completeness cannot be established, with a test for a runner that exits 0 after omitting a file.
- [Timeout] The proposed limit applies only to the initial `check-slot` call. Scope calculation and the standalone branch/base reruns in `sortFailures()` have no timeout, so the gate can still hang while holding the pipeline or test-line ticket. The specified numeric guard also accepts `0`, which disables the `spawnSync` timeout — `.plans/20261218-142752-test-stage-scope-and-gate.md:155`, `.plans/20261218-142752-test-stage-scope-and-gate.md:157`, `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:465` — enforce a positive deadline across the complete gate, including cleanup and escalation if a child does not exit, and test hangs during scope and sorting.
- [Tree integrity] The launcher runs its protected-path and lint checks before the proposed gate. Tests run by the gate can change the worktree after those checks, and `finish` can accept the resulting tree without checking it — `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1189`, `.plans/20261218-142752-test-stage-scope-and-gate.md:168` — check the tree after the gate, fail closed on protected changes, and handle other mutations so the accepted test evidence applies to the final tree.

### Non-blocking concerns

- [Stale context] The plan calls the partial-fallback decision open, but the parent records the owner’s decision that Claude trusts the passed Codex runs — `.plans/20261218-142752-test-stage-scope-and-gate.md:29`, `.plans/20261218-114812-test-stage-cost-parent.md:33` — update the context to reflect that decision.
- [Unverified dependency] Plan 1’s `testWalk` and `scopeVariants()` are absent from this checkout. The named plan waits for plan 1 and checks for them before implementation, but their final signatures and the six-PR measurements cannot be verified from the current code — `.plans/20261218-142752-test-stage-scope-and-gate.md:7`, `.plans/20261218-142752-test-stage-scope-and-gate.md:140` — recheck them after plan 1 merges.

### Edge cases the plan should address

- Two failures with the same name in one shard, including one unplaced failure.
- A successful runner that silently omits a requested test file.
- A scope command or a sort rerun that hangs, and a child that does not exit after SIGTERM.
- A gate test that changes a protected file or changes the tree after scope selection.
- An unplaced shard failure after the partial-fallback plan has merged.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-142752-test-stage-scope-and-gate.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the dependency on plan 3+4's sorting behavior explicit, or provide compatible behavior in this plan. Add tests for both merge orders: the current sorter marks every scoped test as touched and cannot produce the promised base-failure result. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:858; skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:493; .plans/20261218-140958-test-stage-base-failures-partial-fallback.md:107)
2. Preserve each failing test location within a shard, or fail closed when it cannot be preserved. Test two files with the same failing test name in the same shard. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:441; .plans/20261218-142752-test-stage-scope-and-gate.md:160)
3. Make an unplaced shard failure force a full fallback, or update the shared partial-fallback contract so it refuses descriptive shard labels. Test the combined flow with plan 3+4. (evidence: .plans/20261218-142752-test-stage-scope-and-gate.md:161; .plans/20261218-140958-test-stage-base-failures-partial-fallback.md:108)
4. Verify that every requested scoped file ran before accepting exit 0; rerun omitted files individually or fail closed when completeness cannot be established. Add a test for an exit-0 runner that omits a file. (evidence: .plans/20261218-142752-test-stage-scope-and-gate.md:159; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:22)
5. Enforce a positive deadline across scope calculation, the scoped run and all sort reruns, including cleanup and escalation when a child does not exit. Test hangs during scope and sorting and reject a zero timeout. (evidence: .plans/20261218-142752-test-stage-scope-and-gate.md:155; .plans/20261218-142752-test-stage-scope-and-gate.md:157; skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:465)
6. Check the worktree after the gate. Fail closed on protected changes and handle other mutations so accepted test evidence applies to the final tree. Add tests for both cases. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1189; .plans/20261218-142752-test-stage-scope-and-gate.md:168)

SHOULD FIX:
1. Update the context to say that the owner decided Claude may trust passed Codex runs after a fallback. (evidence: .plans/20261218-142752-test-stage-scope-and-gate.md:29; .plans/20261218-114812-test-stage-cost-parent.md:33)
2. Recheck plan 1's final option signatures and measurement results after it merges; they cannot be verified in the present checkout. (evidence: .plans/20261218-142752-test-stage-scope-and-gate.md:7; .plans/20261218-142752-test-stage-scope-and-gate.md:140)

ADD THESE EDGE CASES:
- Two failures with the same name in one shard, including one unplaced failure.
- A successful runner that silently omits a requested file.
- A hanging scope command or sort rerun, and a child that does not exit after SIGTERM.
- A gate test that changes a protected file or changes the tree after scope selection.
- An unplaced shard failure after the partial-fallback plan has merged.

Do not change anything the validation did not flag.
```