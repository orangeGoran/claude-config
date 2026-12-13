## Plan validation (codex): 20261213-134144-pipeline-drops-final-run.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decision] The plan specifies option A for the PR body even though the parent leaves that choice open — `.plans/20261213-123700-batched-full-suite-parent.md:30`, `.plans/20261213-134144-pipeline-drops-final-run.md:116` — implementation would decide for the owner. Record the owner’s answer before the dependent steps are implemented, and update the row, steps and tests to match it.
- [Scoped gate] The fallback continues without running any tests when scope calculation fails or the one-file command is unavailable — `.plans/20261213-134144-pipeline-drops-final-run.md:115`, `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:36` — this includes a bad base or configuration error, so a change can proceed with no scoped test coverage despite the owner’s decision that scoped gates stay. Define a safe alternative or stop state for these cases, and test it.
- [Resume and verification] Step 6 removes the `--suite-result` resume paragraph but leaves the separate recovery branch that refers to the removed Fix round — `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:55`, `.plans/20261213-134144-pipeline-drops-final-run.md:135` — the planned leftover search will still find `Fix round`, and old partial fixes need an explicit recovery policy. Specify how to retain or migrate that recovery safely and align the search and tests with it.
- [Configuration contract] The plan says no pipeline step reads `pipeline.unitPaths` and that an empty value is allowed — `.plans/20261213-134144-pipeline-drops-final-run.md:144` — but the retained `scope full` path reads those patterns — `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:514`. Document their actual continued role and test an empty configuration’s effect on the scoped gate.

### Non-blocking concerns

- [Timing] The example promises a batch run within the hour — `.plans/20261213-134144-pipeline-drops-final-run.md:20` — while the runner also waits for the test line and can stop or skip — `.plans/20261213-123701-branch-suite-runner.md:11`, `.plans/20261213-123701-branch-suite-runner.md:39`. Describe the trigger and possible delay without a deadline.
- [Counting] The proposed regular expression skips any verification row beginning with `batched`, while the written rule names only `Test (full)` — `.plans/20261213-134144-pipeline-drops-final-run.md:134`, `.plans/20261213-134144-pipeline-drops-final-run.md:143`. Restrict the code to that row or explicitly document and test the broader rule.

### Edge cases the plan should address

- A bad base, unknown submodule, excessive test selection or unavailable one-file command — each can leave a pipeline run without scoped tests.
- A resumed run with an unfinished old Fix round or an existing suite-cut handoff — the upgraded instructions must not discard unfinished work or incorrectly repeat completed phases.
- A stopped, skipped or delayed branch suite — the PR text must not imply that a test result already exists.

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
- [ ] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-134144-pipeline-drops-final-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Obtain and record the owner’s decision on the batched PR body row before implementing the dependent row, steps and tests; update them to match the answer. (evidence: .plans/20261213-123700-batched-full-suite-parent.md:30, .plans/20261213-134144-pipeline-drops-final-run.md:116)
2. Define and test a safe alternative or stop state when scope calculation fails or the one-file command is unavailable, so the run does not silently proceed without scoped test coverage. (evidence: .plans/20261213-134144-pipeline-drops-final-run.md:115, skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:36)
3. Specify safe recovery for an unfinished old Fix round, update the finish resume instructions, and align the leftover search and tests with that policy. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:55, .plans/20261213-134144-pipeline-drops-final-run.md:135)
4. Correct the pipeline.unitPaths documentation to reflect its continued use by scope full, and test the effect of an empty configuration on the scoped gate. (evidence: .plans/20261213-134144-pipeline-drops-final-run.md:144, skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:514)

SHOULD FIX:
1. Replace the within-one-hour promise with the runner’s trigger and possible delays or stopped/skipped outcomes. (evidence: .plans/20261213-134144-pipeline-drops-final-run.md:20, .plans/20261213-123701-branch-suite-runner.md:11, .plans/20261213-123701-branch-suite-runner.md:39)
2. Restrict the batched-row counting exception to Test (full), or document and test the broader rule. (evidence: .plans/20261213-134144-pipeline-drops-final-run.md:134, .plans/20261213-134144-pipeline-drops-final-run.md:143)

ADD THESE EDGE CASES:
- Bad base, unknown submodule, excessive test selection and an unavailable one-file command.
- Resume with an unfinished old Fix round or an existing suite-cut handoff.
- A stopped, skipped or delayed branch suite, with PR text that does not imply a result exists.

Do not change anything the validation did not flag.
```