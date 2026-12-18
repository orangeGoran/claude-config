## Plan validation (codex): 20261218-135732-ab-judge-v3-acceptance-tests.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Scoring] A merge-time load failure can be retained as an `a-defect` named `<load>`, but a variant that loads the file successfully will produce the real test names, not `<load>`. The missing-name rule then fails the variant too — [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:41](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:41), [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:46](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:46) — Define how to score a confirmed load defect when another result loads the file, and test that case.

- [Scoring] An unjudged result file is excluded from `pass + fail`, yet the success rule requires only that `quality3` exist. A timeout can therefore improve a variant’s rate by removing tests from its denominator; an unjudged base run is also classified as `new` rather than unknown — [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:74](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:74), [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:147](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:147), [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:148](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:148) — Define an unknown base classification and exclude incomplete or zero-denominator v3 comparisons from the success rule, with tests.

- [Isolation] The refusal covers `runVariants()` but leaves `run-b` able to start another implementer after the suites exist. Its deny list restricts Read, Glob and Grep, while Bash can still read outside the clone; the refusal is also checked before the sandbox lock, leaving a race with `judge3` — [apps/ab-test/side-b.mjs:51](/Users/gorantubic/Workspace/claude-config/apps/ab-test/side-b.mjs:51), [apps/ab-test/side-b.mjs:131](/Users/gorantubic/Workspace/claude-config/apps/ab-test/side-b.mjs:131), [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:149](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:149) — Guard all implementer entry points under the sandbox lock and test both a later `run-b` and the lock race.

- [Isolation] Writer and triage sessions record a leak scan, but the plan does not say that a suspected leak invalidates their suite or the resulting comparison. A writer that reads an implementation can still supply tests used for the score — [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:48](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:48), [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:145](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:145) — Define a blocking or invalid-result outcome for suspected leaks and test it for both providers and stages.

- [Reruns and data integrity] A later `judge3 --variants B` can replace A’s score and `kept.json` while leaving C1–C4’s old `quality3` values in place. Regenerating a suite or an interrupted rerun can likewise leave scores from different kept sets comparable in the report — [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:47](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:47), [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:51](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:51), [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:148](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:148) — Bind each score to the suite and kept-set identity and publish or invalidate scores consistently, including subset and interrupted reruns.

- [Consumer] `writeSideA()` rewrites A’s metrics and preserves selected quality fields. The preceding plan adds preservation of `quality2`, but this plan does not add `quality3`, so rerunning `side-a` erases A’s v3 result — [apps/ab-test/side-a.mjs:396](/Users/gorantubic/Workspace/claude-config/apps/ab-test/side-a.mjs:396), [.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:54](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:54) — Preserve `quality3` and add a regression test.

- [Wiring] `judge3.mjs` is to call `judgeFolder()`, but the prerequisite plan does not list that helper as an export, and this plan neither exports nor registers it as an import — [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:90](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:90), [.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:132](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:132) — Add the export, import and wiring, including the adaptation from its `code/` output to the writer’s `base/`.

- [Verification command] The hand-run smoke command is inside “How to verify” but has no headless allow rule, and the plan explicitly adds no such rule — [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:128](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:128), [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:199](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:199), [.claude/settings.json:4](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:4) — Move the explicitly post-merge, owner-run smoke command to the runbook outside “How to verify,” or provide an applicable allow rule if it is intended to run headlessly.

### Non-blocking concerns

- [Test expectation] The isolation test requires that no hidden test path exist in `base/`, but a changed hidden test can have an older version at the same path in the base tree — [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:161](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:161), [.plans/20261216-113912-pipeline-ab-test-parent.md:20](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113912-pipeline-ab-test-parent.md:20) — Check that the merge version is absent while permitting the base version.

- [Cost] The cost contract lists the successful writer and triage stages but does not state whether failed and retried stages are included — [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:49](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:49), [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:51](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:51) — Specify and test how retries contribute to the reported judge cost.

- [Prerequisites] The judge v2 files and interfaces are specified by an unmerged plan, so their final implementation and signatures cannot yet be verified — [.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:26](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:26) — Recheck them against the merged prerequisite before implementation.

### Edge cases the plan should address

- A generated test filename already exists in a base, merge or result tree — the fixed prefix alone does not prove a collision is impossible; copying and then removing it can change what is tested.
- A writer marks every requirement untestable, or triage drops every test — a null rate must not satisfy the acceptance term.
- A cached triage is reused after the merge failure set changes while the suite hash stays the same — its indexed answers may no longer correspond to the current failures.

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
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-135732-ab-judge-v3-acceptance-tests.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how a confirmed merge-time <load> defect is scored when a variant loads the file and emits real test names; add a test showing that the fixed variant can pass. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:41 and :46)
2. Treat an unjudged base run as unknown rather than automatically new, and prevent incomplete or zero-denominator v3 comparisons from passing the success rule. Add tests for timeouts and unjudged files. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:74, :147 and :148)
3. Guard every implementer entry point, including run-b, against starting after v3 tests exist. Make the check under the sandbox lock and test a later run-b and the race with judge3. (evidence: apps/ab-test/side-b.mjs:51 and :131; .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:149)
4. Make a suspected writer or triage leak block or invalidate the affected v3 comparison, and test both providers and stages. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:48 and :145)
5. Bind quality3 scores to the suite and kept-set identity, and publish or invalidate scores consistently across subset reruns, regenerated suites and interrupted reruns. Add tests that prevent comparison of stale scores. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:47, :51 and :148)
6. Preserve quality3 when writeSideA rewrites A's metrics, and add a regression test. (evidence: apps/ab-test/side-a.mjs:396; .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:54)
7. Add the export and import of judgeFolder to the steps and wiring, and specify how its code/ output becomes the writer's base/. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:90; .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:132 and :175)
8. Move the explicitly post-merge, owner-run smoke command out of How to verify into the runbook, or add an applicable headless allow rule if the pipeline must run it. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:128 and :199; .claude/settings.json:4)

SHOULD FIX:
1. Change the isolation test to allow a base version of a changed hidden test path while proving that the merge version is absent. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:161; .plans/20261216-113912-pipeline-ab-test-parent.md:20)
2. Specify and test whether failed and retried stages contribute to judge v3 cost. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:49 and :51)
3. Recheck the proposed judge v2 interfaces against the merged prerequisite before implementation. (evidence: .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:26)

ADD THESE EDGE CASES:
- A generated test filename already exists in the base, merge or a result tree.
- Every requirement is untestable, or triage drops every test.
- The merge failure set changes while the suite hash stays the same, making cached triage indexes stale.

Do not change anything the validation did not flag.
```