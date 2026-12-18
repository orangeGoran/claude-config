## Plan validation (codex): 20261218-140958-test-stage-base-failures-partial-fallback.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Fallback evidence] `openWork()` accepts a result block without checking why the launcher fell back or whether the block is complete. A plausible block can remain after a timeout, nonzero Codex exit, or failed `finish`; a `done` block with no Summary or Lint can also pass the proposed checks. The launcher handles those failures separately, and the existing parser requires Summary and Lint — [plan:31](/Users/gorantubic/Workspace/claude-config/.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:31), [auto-pipeline.sh:1224](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1224), [codex-step.mjs:238](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:238) — Claude could skip the full gate without usable evidence — require an eligible launcher fallback and a complete result, and test the rejected cases.

- [Tree state] The plan invalidates Codex evidence only when the Claude session changes a non-unit-test file. A unit test file can be a helper imported by other tests, so changing it can invalidate passed results for those consumers. The launcher’s post-edit lint also runs after Codex and can rewrite files before the fallback session — [plan:113](/Users/gorantubic/Workspace/claude-config/.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:113), [suite-mark.mjs:720](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:720), [auto-pipeline.sh:1207](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1207) — establish which tree the scoped run tested and rerun the affected scope when later changes invalidate it, including changed test helpers.

- [Failure classification] The existing sorter treats a failing base run with no parsed test names as a base failure even when the branch has named failures: `baseNames.size` prevents the comparison, then the code emits `- base failure:`. The plan expands this path to more files and treats the result as non-blocking — [codex-step.mjs:499](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:499), [codex-step.mjs:504](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:504), [plan:112](/Users/gorantubic/Workspace/claude-config/.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:112) — a base setup or runner error can hide a branch regression — require evidence of the same failure before classifying it as a base failure, and test missing or different failure details.

- [Gate integration] The proposed exception for sorted failures conflicts with the existing evidence gate’s requirement for zero failures and its fresh-run rule. The plan changes the scoped-gate paragraph but does not reconcile the subsequent checks or define how each caller records the exception — [plan:116](/Users/gorantubic/Workspace/claude-config/.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:116), [skill-3-test/SKILL.md:174](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:174), [unit-suite.md:10](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:10) — sessions can either stop on accepted failures or report a gate inconsistently — define the effective verdict and reporting for the Test and regression-gate callers, while preserving the original counts.

- [Parent-plan contract] The child excludes direct importers from “in the change” and decides that Claude may trust Codex’s passed runs, while the named parent includes direct importers and still lists trust as an open owner decision — [plan:28](/Users/gorantubic/Workspace/claude-config/.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:28), [parent plan:37](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114812-test-stage-cost-parent.md:37), [parent plan:53](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114812-test-stage-cost-parent.md:53) — reconcile the parent with the cited owner request, or keep the dependent work open until the owner decides.

### Non-blocking concerns

- [Diff detection] The proposed `git diff --name-only origin/<base>...HEAD` plus untracked files omits tracked, uncommitted changes. The existing change calculation includes committed, uncommitted, and untracked paths — [plan:112](/Users/gorantubic/Workspace/claude-config/.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:112), [suite-mark.mjs:415](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:415) — use the same definition for the skill’s pre-sort decision.

### Edge cases the plan should address

- A timeout, nonzero Codex exit, or incomplete result leaves a plausible result file — it must not activate partial fallback.
- Post-Codex lint changes the tree, or Claude changes a unit-test helper imported by another test — prior passed evidence may no longer cover the tree.
- The base run fails before producing test names, or reports a different failure — it does not prove the branch failure exists on base.
- A scoped gate contains both accepted base/flaky failures and a new regression — preserve the raw counts and fail for the regression.
- A tracked test file has uncommitted changes — include it when determining whether the change touched it.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-140958-test-stage-base-failures-partial-fallback.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require both an eligible launcher fallback reason and a complete result before partial fallback. Reject timeout, nonzero Codex exit, finish errors, and incomplete done blocks even when a plausible result file exists. Add tests for these cases. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1224; skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:238)
2. Establish that Codex’s scoped evidence applies to the current tree. Invalidate or recompute affected coverage after post-Codex lint changes and after a changed unit-test helper affects other tests; add tests for both. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1207; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:720)
3. Make the sorter require evidence of the same failure on the branch and base before emitting a base-failure line. Keep missing or different failure details as an unresolved failure, and test these cases. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:499; skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:504)
4. Reconcile the accepted base/flaky failure exception with the evidence gate’s zero-failure and fresh-run checks. Specify the effective verdict and where raw counts and open items go for Test and regression-gate callers. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:174; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:10)
5. Reconcile the named parent’s direct-importer scope and open trust decision with the owner request cited in the child. Record the owner’s decisions in the parent, or leave dependent work open until the owner decides. (evidence: .plans/20261218-114812-test-stage-cost-parent.md:37; .plans/20261218-114812-test-stage-cost-parent.md:53; .plans/20261218-140958-test-stage-base-failures-partial-fallback.md:28)

SHOULD FIX:
1. Use the existing change definition for the skill’s pre-sort decision, including tracked uncommitted files as well as committed and untracked files. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:415; .plans/20261218-140958-test-stage-base-failures-partial-fallback.md:112)

ADD THESE EDGE CASES:
- A timeout, nonzero Codex exit, or incomplete result leaves a plausible result file.
- Post-Codex lint changes the tree, or Claude changes a unit-test helper imported by another test.
- The base run fails before producing test names, or reports a different failure.
- A scoped gate contains both accepted base/flaky failures and a new regression.
- A tracked test file has uncommitted changes.

Do not change anything the validation did not flag.
```