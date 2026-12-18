## Plan validation (codex): 20261218-114812-test-stage-cost-measure.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The measurement script creates a linked worktree and runs repository-wide `git worktree prune`, although the parent requires a read-only measuring script — [.plans/20261218-114812-test-stage-cost-parent.md:28](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114812-test-stage-cost-parent.md:28), [.plans/20261218-114812-test-stage-cost-measure.md:89](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114812-test-stage-cost-measure.md:89) — pruning can affect worktree records beyond the temporary measurement tree. Use an isolated copy or another approach that leaves the source repository unchanged, and test that property.
- [Incorrect classification] `sortLines()` labels every failed file outside the diff as “only scoped,” but `sortFailures()` also emits failed lines for other outcomes, including a failed base check and a failure on the branch that does not occur on the base — [.plans/20261218-114812-test-stage-cost-measure.md:86](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114812-test-stage-cost-measure.md:86), [.claude/scripts/codex-step.mjs:495](/Users/gorantubic/Workspace/claude-config/.claude/scripts/codex-step.mjs:495) — the report can misstate the cause of failures. Classify the recorded reason as well as diff membership, and retain a separate category for other outcomes.
- [Scope accuracy] The plan consumes `changeOf()` as a change list without handling its `unknown` paths — [.plans/20261218-114812-test-stage-cost-measure.md:89](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114812-test-stage-cost-measure.md:89), [suite-mark.mjs:420](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:420), [suite-mark.mjs:757](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:757) — an unknown submodule can be omitted from the calculation while the script reports a valid scope. Return `n/a` with the reason, as the scoped gate does, and add a fixture.
- [Headless verification] The six-run command is in **How to verify** but has no matching headless allow rule — [.plans/20261218-114812-test-stage-cost-measure.md:145](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114812-test-stage-cost-measure.md:145), [.claude/settings.json:33](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:33), [.claude/scripts/auto-pipeline.sh:82](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:82) — the plan correctly calls it a post-merge hand run, but the validation workflow requires every command in that section to have a headless allow rule. Move it to a clearly separate post-merge handoff section, or provide the required rule through the project’s authorized configuration process.

### Non-blocking concerns

- [Tests] The test cases do not directly exercise `claudeTestCost()`, although session selection, preflight inclusion and cost allocation are central to the goal — [.plans/20261218-114812-test-stage-cost-measure.md:87](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114812-test-stage-cost-measure.md:87), [run-usage.mjs:467](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs:467). Add a fixture with Test and non-Test sessions, a resumed session and unavailable cost data.
- [Presentation] The reference allocates Claude row costs by token weight, so they are estimates — [run-usage.mjs:462](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs:462). Label the reported Test-stage USD as estimated.
- [Reference discrepancy] The planned Codex start uses the report’s launch time, whereas the dashboard’s run start can also use an earlier first log time — [.plans/20261218-114812-test-stage-cost-measure.md:28](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114812-test-stage-cost-measure.md:28), [docs/plans-dashboard.md:1587](/Users/gorantubic/Workspace/claude-config/docs/plans-dashboard.md:1587). Describe this as a deliberate difference and test a missing or later launch time.

### Edge cases the plan should address

- A rollout has no token-count event or a wait has no following model turn — distinguish unavailable measurement from zero.
- Several waits precede one token-count event — define how the input-token increase is attributed without counting it more than once.
- A report, log, transcript or PR reference is missing — preserve partial results and prevent totals from presenting incomplete data as complete.
- A changed test is deleted — distinguish it from a test present in the measured head when reporting the safety count.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-114812-test-stage-cost-measure.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the linked-worktree and repository-wide prune approach with an isolated measurement approach that leaves the source repository unchanged. Add a test proving that property. The parent requires a read-only script. (evidence: .plans/20261218-114812-test-stage-cost-parent.md:28; .plans/20261218-114812-test-stage-cost-measure.md:89)
2. Classify sort lines using their recorded reason as well as diff membership. Keep other failure outcomes separate from “only scoped,” and test those outcomes. (evidence: .plans/20261218-114812-test-stage-cost-measure.md:86; .claude/scripts/codex-step.mjs:495)
3. Handle the unknown paths returned by changeOf(): report the scope as unavailable with the reason instead of calculating from an incomplete change, and add a fixture. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:420; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:757)
4. Move the six-run command out of How to verify into a clearly separate post-merge handoff section, or arrange the required headless allow rule through the authorized project configuration process. (evidence: .plans/20261218-114812-test-stage-cost-measure.md:145; .claude/settings.json:33; .claude/scripts/auto-pipeline.sh:82)

SHOULD FIX:
1. Add direct claudeTestCost() coverage for Test and non-Test sessions, a resumed session and unavailable cost data. (evidence: .plans/20261218-114812-test-stage-cost-measure.md:87; skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs:467)
2. Label Claude Test-stage USD as an estimate because the reference allocates row costs by token weight. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs:462)
3. State that using the report launch time differs from the dashboard’s earlier-of-launch-and-log start rule, and test a missing or later launch time. (evidence: .plans/20261218-114812-test-stage-cost-measure.md:28; docs/plans-dashboard.md:1587)

ADD THESE EDGE CASES:
- A rollout has no token-count event, or a wait has no following model turn.
- Several waits precede one token-count event; do not count the same input-token increase more than once.
- A report, log, transcript or PR reference is missing; make partial results and totals explicit.
- A changed test was deleted and is absent from the measured head.

Do not change anything the validation did not flag.
```