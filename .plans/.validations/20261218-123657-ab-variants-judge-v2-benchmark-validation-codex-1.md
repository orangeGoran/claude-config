## Plan validation (codex): 20261218-123657-ab-variants-judge-v2-benchmark.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Hidden tests] Judge v2 runs tests on a result copy but never specifies copying the merged PR’s hidden files into it. The existing judge calls `writeHidden()` before `runHidden()`; `runHidden()` only executes files already in the copy. The proposed flow would run old or missing tests and produce invalid scores. Add the hidden-file copy, including support files, before each variant’s hidden run, and test it with a hidden test that differs from the result’s version. Evidence: [plan:153](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:153), [judge.mjs:83](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge.mjs:83), [judge.mjs:482](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge.mjs:482).

- [Blind judging] A plain archive of A’s merge commit contains the merged hidden tests, and `BLIND_EXCLUDES` removes only `.plans` and `changelog.d`. Thus A’s judge folder can contain hidden test files and an identifying patch, contrary to the proposed blind-folder guarantee. Define and test how hidden paths and identifying material are excluded from both the archive and patch while retaining the code needed for review. Evidence: [plan:44](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:44), [metrics.mjs:149](/Users/gorantubic/Workspace/claude-config/apps/ab-test/metrics.mjs:149), [parent plan:20](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113912-pipeline-ab-test-parent.md:20).

- [Scoring] The success rule requires “A and all 6 variant results,” but the experiment has five variants: B and C1–C4. A literal implementation cannot count a ticket. It also specifies no minimum counted-ticket threshold or treatment of missing token measurements, empty requirement lists, unjudged files, or a zero hidden-test denominator before declaring a winner. Specify the six actual results, require sufficient complete evidence for a verdict, and test incomplete and empty cases. Evidence: [plan:34](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:34), [plan:47](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:47), [report.mjs:15](/Users/gorantubic/Workspace/claude-config/apps/ab-test/report.mjs:15).

- [Answer validation] `checkShape()` checks required keys and enum values, but the plan does not require each judge answer to cover every requirement exactly once, or each recheck and confirmation to cover the applicable findings exactly once. Shape-valid empty, duplicate, or unrelated IDs can therefore yield incomplete coverage or silently omit defects. Define cross-answer ID and cardinality validation, fail incomplete stages, and add tests. Evidence: [plan:43](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:43), [plan:145](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:145), [plan:153](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:153).

- [Owner decision] The plan records the Codex login strategy as an open owner question but directs implementation of option A. The project rules say not to guess an owner decision. Keep dependent implementation and runs pending the answer, or record the owner’s actual decision before implementing it. Evidence: [plan:56](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:56), [AGENTS.md:54](/Users/gorantubic/Workspace/claude-config/AGENTS.md:54).

- [Runbook] The parent requires the owner to see a cost estimate before any benchmark run. The runbook starts the smoke run without that step; historical A and B costs do not estimate the new review, fix, recheck, and judge sessions. Add an estimate and its presentation before the first run. Evidence: [parent plan:55](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113912-pipeline-ab-test-parent.md:55), [plan:164](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:164).

### Non-blocking concerns

- [Reference implementation] The proposed AGENTS.md-loading note checks the prompt returned by `rollouts()`, but that helper deliberately skips messages beginning with the AGENTS.md prefix. Specify a separate inspection or adjust the helper with an appropriate test. Evidence: [plan:147](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:147), [side-a.mjs:106](/Users/gorantubic/Workspace/claude-config/apps/ab-test/side-a.mjs:106).

- [Verification limits] The real CLI flags and cross-directory session forks remain unverified under this read-only review. The planned smoke run would verify them before the other tickets run. Evidence: [plan:190](/Users/gorantubic/Workspace/claude-config/.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:190).

### Edge cases the plan should address

- A rerun selects a newer B or Codex snapshot after reviews, fixes, or rechecks were marked done — cached stages must be tied to their inputs so results are not mixed.
- A hidden test file fails to load or its control run is unjudged — it must remain unjudged rather than improve a variant’s pass rate.
- Two parallel fixers share a snapshot and one modifies it — checks should detect staged or committed changes as well as an uncommitted dirty tree.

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
Update the plan at .plans/20261218-123657-ab-variants-judge-v2-benchmark.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Copy the merged hidden test files and their support files into each result’s judge copy before running them. Add a test where the merged hidden test differs from the result’s version. (Evidence: plan:153; apps/ab-test/judge.mjs:83,482)
2. Define and test how A’s hidden paths and identifying material are excluded from both the blind archive and patch while preserving code needed for review. A plain merge-commit archive includes hidden tests, and BLIND_EXCLUDES removes only .plans and changelog.d. (Evidence: plan:44; apps/ab-test/metrics.mjs:149; .plans/20261216-113912-pipeline-ab-test-parent.md:20)
3. Correct the counted-results rule to A, B and C1–C4. Specify sufficient complete evidence before declaring a winner, including the minimum counted tickets and the handling of missing tokens, empty requirements, unjudged files and zero hidden-test denominators. Add tests. (Evidence: plan:34,47; apps/ab-test/report.mjs:15)
4. Require judge answers to cover every requirement exactly once and recheck and confirmation answers to cover every applicable finding exactly once. Reject missing, duplicate and unknown IDs; add tests. (Evidence: plan:43,145,153)
5. Do not implement the Codex login strategy while it remains an unanswered owner decision. Keep dependent work pending or record the owner’s actual decision. (Evidence: plan:56; AGENTS.md:54)
6. Add a cost estimate for the new benchmark stages and ensure the owner sees it before the smoke run. (Evidence: .plans/20261216-113912-pipeline-ab-test-parent.md:55; plan:164)

SHOULD FIX:
1. Replace or adjust the AGENTS.md-loading check: rollouts() filters out the AGENTS.md-prefixed message before returning its prompt. Add a test. (Evidence: plan:147; apps/ab-test/side-a.mjs:106)

ADD THESE EDGE CASES:
- A newer snapshot is selected after dependent stages were marked done; do not reuse results for different inputs.
- A hidden file fails to load or its control is unjudged; do not count it as a pass.
- A parallel fixer modifies, stages or commits changes in the shared snapshot; detect the change.

Do not change anything the validation did not flag.
```