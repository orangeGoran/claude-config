## Plan validation (codex): 20261218-123657-ab-variants-judge-v2-benchmark.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Judge wiring] Step 18 applies `makeResultCopy()` to every result, including A, but that helper clones `runs/<runName>/tree`. Side A writes only `runs/a-1/metrics.json`; it has no run tree. The first A judgment would fail before producing the benchmark — `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:162`, `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:178`, `apps/ab-test/side-a.mjs:387` — Use the merge control copy for A’s hidden result and the main repository’s base and merge commits for its blind diff; test A without an `a-1/tree`.

- [Security] The fix pass calls `commitResult()` without capturing and restoring the fix tree’s Git command files. A fixer can alter `.git/config` or `.git/info/attributes`, causing the harness’s subsequent Git commands to execute the fixer’s configured commands — `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:174`, `apps/ab-test/sandbox.mjs:400`, `apps/ab-test/sandbox.mjs:414` — Capture `gitCmdFiles()` before each fix session and restore them before **any** post-session Git operation on that tree, including the result commit; test a modified Git configuration.

- [Process lifecycle] The shared runner mirrors `runCodex()` and waits for its process group, but the new implementation and fix sessions can leave background processes after a successful exit. The existing B runner explicitly stops those processes before committing; the planned runner does not specify that cleanup. A leftover process can hang the stage or change the tree after the result is captured — `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:161`, `apps/ab-test/side-b.mjs:218` — Stop and reap the group on normal exit as well as on quota, timeout and signal stops, and test a successful session that leaves a child running.

- [Review isolation] `makeResultCopy()` restores stripped agent configuration for tests, but the plan also uses that copy as the Claude review and recheck working tree. This restores `CLAUDE.md` files that B deliberately removes before starting Claude, so reviewers can automatically receive repository instructions that the planned isolated review says it excludes — `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:162`, `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:171`, `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:175`, `apps/ab-test/sandbox.mjs:55` — Use separate copy modes: restore test configuration for test runs, but keep agent configuration stripped for model sessions; cover both modes in tests.

- [Hidden-test scoring] Step 18 applies control results only to failing files. A variant file that passes while the corresponding control file is unjudged remains counted, contrary to the plan’s rule that an unjudged control makes the file unjudged. Further, `runHidden()` returns TAP text for this project, whereas `applyControl()` expects a parsed `item.result`; calling it directly on those items does not provide the required shape — `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:47`, `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:178`, `apps/ab-test/judge.mjs:128`, `apps/ab-test/judge.mjs:274` — Parse and pair every runnable result with its control before applying the control rule, including passing files; test both passing and failing files against an unjudged control.

- [Retry accounting] The plan removes failed or stopped review and recheck folders before retrying, while requiring the report to list their token usage as lost tries. Removing those folders also removes their metrics, so the report cannot produce the promised accounting — `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:42`, `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:171`, `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:180` — Preserve each attempt’s metrics in numbered attempt folders or an append-only record before cleanup, and test a failed attempt followed by a successful retry.

- [Success rule] The rule can declare a variant successful with a 90% new-test pass rate even when A passes 100%, and it does not compare the existing-test regression rate at all. That permits a winner with worse measured behavior despite the parent’s equal-or-better-quality requirement — `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:49`, `.plans/20261216-113912-pipeline-ab-test-parent.md:43` — Define a comparison against A for both measured new behavior and existing regression results, with explicit handling for missing denominators, and test a variant that regresses while its requirement score remains equal.

### Non-blocking concerns

- [Dual-review answer] With no comparable pairs, or no ticket on which the second reviewer adds value, the conditions in the proposed answer can be vacuously true and produce an unsupported recommendation — `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:49` — Define an insufficient-evidence result and handle zero added-value tickets explicitly.

- [Verification limits] The actual CLI flags, login-link behavior and cross-directory session resume were not verified in this read-only review. The plan reserves those checks for the hand-run smoke ticket — `.plans/20261218-123657-ab-variants-judge-v2-benchmark.md:215` — Keep that smoke check as a prerequisite to the remaining benchmark runs.

### Edge cases the plan should address

- A passing variant test file whose merge-control run is unjudged — it must not increase the measured pass rate.
- A successful model process that leaves a background child — the child must be stopped before the result is committed.
- A failed review or recheck followed by a successful retry — both attempts’ usage must remain available for the report.
- No comparable dual-review pairs, and comparable pairs with no observed benefit — neither case establishes that dual review is needed only for complex changes.
- A variant with equal requirement coverage but worse hidden regression results than A — it must not be presented as equal or better quality.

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
1. Use the merge control copy for A’s hidden result and the main repository’s base and merge commits for its blind diff. Do not call makeResultCopy() for A; test A with no runs/a-1/tree. (evidence: .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:162, .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:178, apps/ab-test/side-a.mjs:387)
2. Capture gitCmdFiles() before each fix session and restore those files before any post-session Git operation on the fix tree, including commitResult(). Add a test with a modified Git configuration. (evidence: .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:174, apps/ab-test/sandbox.mjs:400, apps/ab-test/sandbox.mjs:414)
3. Make runSession() stop and reap the process group after a normal session exit as well as on stops. Test a successful session that leaves a background child. (evidence: .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:161, apps/ab-test/side-b.mjs:218)
4. Use separate copy modes: restore stripped test configuration for test runs, but keep agent configuration stripped in Claude review and recheck working trees. Test both modes. (evidence: .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:162, .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:171, .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:175, apps/ab-test/sandbox.mjs:55)
5. Parse TAP results into the shape applyControl() requires, pair every runnable variant file with its control, and mark the variant file unjudged when its control is unjudged even if the variant passed. Test passing and failing files against an unjudged control. (evidence: .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:47, .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:178, apps/ab-test/judge.mjs:128, apps/ab-test/judge.mjs:274)
6. Preserve failed and stopped attempt metrics before cleaning up review and recheck folders, so the report can list lost tries. Test a failed attempt followed by a successful retry. (evidence: .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:42, .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:171, .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:180)
7. Define how the success rule compares each variant with A on both new behavior and existing regression results, including missing denominators. Prevent a variant with worse measured behavior from passing solely because it reaches 90% and has equal requirement coverage; add a regression fixture. (evidence: .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:49, .plans/20261216-113912-pipeline-ab-test-parent.md:43)

SHOULD FIX:
1. Define an insufficient-evidence result for no comparable dual-review pairs, and explicitly handle comparable pairs with no observed added value. (evidence: .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:49)
2. Keep the hand-run smoke check as a prerequisite to the remaining benchmark runs: the actual CLI flags, login-link behavior and cross-directory session resume were not verified in the read-only review. (evidence: .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:215)

ADD THESE EDGE CASES:
- A passing variant test file with an unjudged merge-control run.
- A successful model process that leaves a background child.
- A failed review or recheck followed by a successful retry.
- No comparable dual-review pairs, and comparable pairs with no observed benefit.
- Equal requirement coverage with worse hidden regression results than A.

Do not change anything the validation did not flag.
```