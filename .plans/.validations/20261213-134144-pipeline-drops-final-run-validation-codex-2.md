## Plan validation (codex): 20261213-134144-pipeline-drops-final-run.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decision] The plan asks whether the PR row should include the last batch result but instructs implementation and tests to use option A before the owner decides — [.plans/20261213-123700-batched-full-suite-parent.md:36](/Users/gorantubic/Workspace/claude-config/.plans/20261213-123700-batched-full-suite-parent.md:36), [.plans/20261213-134144-pipeline-drops-final-run.md:121](/Users/gorantubic/Workspace/claude-config/.plans/20261213-134144-pipeline-drops-final-run.md:121) — the implementation would take an explicitly open owner decision — make the dependent steps conditional on the answer and continue only with independent work until it is recorded.

- [Tests] The expected skipped-check order contradicts the parser’s insertion order — [.plans/20261213-134144-pipeline-drops-final-run.md:149](/Users/gorantubic/Workspace/claude-config/.plans/20261213-134144-pipeline-drops-final-run.md:149), [run-report.mjs:592](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:592) — Verification rows are inserted before machine checks, so the proposed second test returns `Test (one file), Codex`, not `Codex, Test (one file)` and would fail — correct the expected order.

- [Verification] The required search for no remaining `Final run` in references conflicts with the instruction to leave the launcher contract unchanged — [.plans/20261213-134144-pipeline-drops-final-run.md:150](/Users/gorantubic/Workspace/claude-config/.plans/20261213-134144-pipeline-drops-final-run.md:150), [contracts.md:71](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/references/contracts.md:71) — the retained launcher paragraph itself describes the suite cut; its current wording and other reference matches must be assessed against the search rather than requiring an unconditional zero-match result — scope the search to obsolete skill instructions and explicitly allow the retained launcher contract.

### Non-blocking concerns

- [Contract] The documented `finish part 1: batched — <reason>` format is less specific than the two actual formats prescribed for the scoped gate — [.plans/20261213-134144-pipeline-drops-final-run.md:120](/Users/gorantubic/Workspace/claude-config/.plans/20261213-134144-pipeline-drops-final-run.md:120), [.plans/20261213-134144-pipeline-drops-final-run.md:150](/Users/gorantubic/Workspace/claude-config/.plans/20261213-134144-pipeline-drops-final-run.md:150) — document both exact forms so readers can recognize the emitted lines.

### Edge cases the plan should address

- A scoped gate finds changed paths with no corresponding tests, or cannot select tests: the batch runs only after merge and may be delayed, stopped or skipped. Make the PR evidence clear that those changes have no pre-merge unit-suite coverage.
- An empty or unavailable full-suite command: retain its unavailable reason rather than implying that a batch result exists.
- A resumed run from before the template upgrade: verify the old worktree and launcher retain compatible suite-cut behavior through plan 2b.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-134144-pipeline-drops-final-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the PR-row implementation and tests conditional on the owner's answer, and keep only independent steps actionable until that answer is recorded. The parent leaves this decision open, while step 1 prescribes option A. (evidence: .plans/20261213-123700-batched-full-suite-parent.md:36; .plans/20261213-134144-pipeline-drops-final-run.md:121)
2. Correct the second checksLine test's expected skipped-check order to "Test (one file), Codex": Verification rows enter the map before machine checks. (evidence: .plans/20261213-134144-pipeline-drops-final-run.md:149; skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:592)
3. Scope the leftover-text search to obsolete skill instructions and explicitly allow the launcher contract retained for plan 2b; reconcile all reference matches with that scope. (evidence: .plans/20261213-134144-pipeline-drops-final-run.md:150; skills/bootstrap-project/references/contracts.md:71)

SHOULD FIX:
1. Document both exact finish-part-1 batched Timeline formats rather than only the generic <reason> form. (evidence: .plans/20261213-134144-pipeline-drops-final-run.md:120; .plans/20261213-134144-pipeline-drops-final-run.md:150)

ADD THESE EDGE CASES:
- Make PR evidence clear when changed paths have no selected pre-merge tests and the later batch can be delayed, stopped or skipped.
- Preserve the unavailable reason when the full-suite command is empty or unavailable.
- Verify that a run resumed from before the template upgrade retains compatible worktree skills and launcher suite-cut behavior through plan 2b.

Do not change anything the validation did not flag.
```