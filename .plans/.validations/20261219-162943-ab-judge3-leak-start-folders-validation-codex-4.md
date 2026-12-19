## Plan validation (codex): 20261219-162943-ab-judge3-leak-start-folders.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Scoring] The drop rule checks every *collected* failure, but collection excludes shape failures, unloaded files, skipped tests, and missing names. Those cases can still count as failures in another result. A wording verdict for B could therefore remove a test that C1 fails for a different reason, raising both scores incorrectly. The plan’s stated rule requires every failing result to be accounted for. See [plan, steps 11–12](/Users/gorantubic/Workspace/claude-config/.plans/20261219-162943-ab-judge3-leak-start-folders.md:149) and [scoreResult()](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge3.mjs:575). Track all scored failures before filtering candidates, and drop only when every failing result has a checked wording-only verdict. Add mixed wording/shape, load, skip, and missing-name tests.
- [Integration] The wording stage explicitly excludes submodule paths when extracting result trees. The parallel target plan requires submodule content in the writer and triage trees because target code depends on it. After both plans merge, a wording judge cannot inspect or verify a rule in a result’s submodule, undermining the target judgment. See [plan, step 10](/Users/gorantubic/Workspace/claude-config/.plans/20261219-162943-ab-judge3-leak-start-folders.md:148), [extractTree()](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge2.mjs:193), and [target plan](/Users/gorantubic/Workspace/claude-config/.plans/20261219-140006-ab-variants-judge3-targets.md:41). Specify how the wording stage obtains the correct result-specific submodule content after the plans merge, and test that integration.

### Non-blocking concerns

- [Reuse] Changing the triage prompt and schema does not invalidate a done triage when the merge, suite hash, and failures hash remain the same. A newly generated suite can have identical content, so an old answer can be reused without the new verdict being available. See [triageFailures()](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge3.mjs:446). Record and compare the triage prompt or schema version if the new verdict must apply on rerun.
- [Runbook] The runbook says the old writer metrics supply the model and effort, but `v3Metrics()` records the Codex model, while the effort is passed to the session arguments and is not recorded there. The original effort cannot be confirmed from those metrics alone. See [runbook](/Users/gorantubic/Workspace/claude-config/.plans/20261219-162943-ab-judge3-leak-start-folders.md:226), [v3Metrics()](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge3.mjs:199), and [codexArgs()](/Users/gorantubic/Workspace/claude-config/apps/ab-test/engines.mjs:67). Name a reliable source for the old effort or state that it requires owner confirmation.
- [Verification limit] The #290 cache and rollout facts and real model behavior were not verified in this read-only repository review. The planned owner rescan, rerun, and inspection would verify them.

### Edge cases the plan should address

- A test is wording-only on one result but has a shape failure, load failure, skipped name, or missing name on another; it must remain scored.
- A target result’s relevant rule is inside a submodule; the wording check needs evidence from the correct result revision.
- A writer regenerates an identical suite after the prompt changes; the previous triage may still satisfy its reuse keys.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261219-162943-ab-judge3-leak-start-folders.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the wording-drop rule to account for every result that scoreResult() counts as failing the kept test, including failures excluded from wording collection. Drop the test only when every failing result has a checked wording-only verdict. Add tests combining a wording failure with a shape failure, unloaded file, skipped name, and missing name in another result. (evidence: .plans/20261219-162943-ab-judge3-leak-start-folders.md:149; apps/ab-test/judge3.mjs:575)
2. Specify how the wording stage extracts the correct result-specific submodule content when the parallel target plan is merged, and add an integration test in which the evidence is inside a submodule. Do not leave those paths excluded from the wording judge’s evidence. (evidence: .plans/20261219-162943-ab-judge3-leak-start-folders.md:148; apps/ab-test/judge2.mjs:193; .plans/20261219-140006-ab-variants-judge3-targets.md:41)

SHOULD FIX:
1. Define whether a triage made with the old prompt can be reused after the wording verdict is added. If the new verdict must apply, include the prompt or schema version in the reuse check and test an identical regenerated suite. (evidence: apps/ab-test/judge3.mjs:446)
2. Correct the runbook’s claim that writer metrics provide the original Codex effort. Name a reliable source for that effort or require owner confirmation when it cannot be established. (evidence: .plans/20261219-162943-ab-judge3-leak-start-folders.md:226; apps/ab-test/judge3.mjs:199; apps/ab-test/engines.mjs:67)

ADD THESE EDGE CASES:
- One result fails only by wording while another has a shape failure, unloaded file, skipped name, or missing name.
- A target result’s relevant evidence is in a submodule at that result’s revision.
- A new writer produces the same suite hash as the old writer after the prompt changes.

Do not change anything the validation did not flag.
```