## Plan validation (codex): 20261219-162943-ab-judge3-leak-start-folders.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Leak classification] The proposed sibling-folder rule can clear a real escape. The Codex session starts at the temp-tree root, where `../tests/a` addresses a folder outside that tree; the same text also resolves inside the tree from both proposed start folders. The planned check therefore cannot tell those cases apart, despite saying it catches every real escape. — `apps/ab-test/judge3.mjs:245`, `apps/ab-test/metrics.mjs:546`, `.plans/20261219-162943-ab-judge3-leak-start-folders.md:32` — Use reliable per-call working-folder evidence where available, and retain an uncertain hit when it is unavailable; test a call actually starting at the root.

- [Data integrity] `refreshV3Leak()` treats a missing stage metrics file as clean, while the existing rescan loop skips stages with missing metrics, engine or log. It can therefore replace a previously suspected leak with `false` without evidence that the contributing stage is clean. — `.plans/20261219-162943-ab-judge3-leak-start-folders.md:99`, `apps/ab-test/rescan.mjs:48`, `apps/ab-test/ab.mjs:353` — Preserve the existing flag or refuse the refresh when a required contributing stage cannot be verified; explicitly distinguish an absent, unneeded triage from missing evidence.

- [Integration shape] The refresh reads any current `<suite>-triage/metrics.json`, but `triageFailures()` can return without a triage session when there are no failures, leaving an older triage folder in place. `judge3()` uses the triage result from that run, not simply the folder on disk. A stale triage leak can thus be copied into an unrelated kept result. — `apps/ab-test/judge3.mjs:434`, `apps/ab-test/judge3.mjs:446`, `apps/ab-test/judge3.mjs:794` — Record or otherwise prove which triage contributed to the kept result before refreshing it, and preserve the flag when that provenance is unavailable.

- [Parallel-plan integration] The parallel target plan makes a suspected requirements-session leak contribute to **both** suite flags. This plan’s refresh computes each flag from only the writer and triage, so after both plans merge it can clear a real requirements leak in `kept.json` and matching `quality3` results. — `.plans/20261219-140006-ab-variants-judge3-targets.md:33`, `.plans/20261219-140006-ab-variants-judge3-targets.md:181`, `.plans/20261219-162943-ab-judge3-leak-start-folders.md:99` — Reconcile the plans in either merge order, include the requirements leak in the refresh rule, and test the combined behavior.

- [Concurrency] Each stage rescan releases the sandbox lock before the next stage, and the proposed refresh takes a separate lock afterwards. A `judge3` run can change the stage files or kept result between those operations, so the refresh can combine measurements from different runs. — `apps/ab-test/rescan.mjs:41`, `apps/ab-test/rescan.mjs:58`, `.plans/20261219-162943-ab-judge3-leak-start-folders.md:99` — Make the stage measurements and copied-flag refresh operate on one consistent locked snapshot, or verify their identities under the refresh lock and refuse a changed snapshot.

### Non-blocking concerns

- [Affected consumers] The breaking-changes section omits the existing `stageNeedles()` consumers in `runReview()` and `runRecheck()`. — `apps/ab-test/variants.mjs:389`, `apps/ab-test/variants.mjs:732` — List them and retain regression coverage for their behavior.
- [Evidence] The ticket #290 rollout and cache contents were not verified in this read-only repository review. A permitted inspection of those artifacts by the owner would verify the reported working folders and expected old results. — `.plans/20261219-162943-ab-judge3-leak-start-folders.md:16`

### Edge cases the plan should address

- A command starts at the temp root and reads `../code/...` or `../tests/...` — its text is indistinguishable from an allowed sibling read without working-folder evidence.
- A contributing stage has a missing or malformed metrics file or a missing log — the refresh must not infer a clean result.
- A previous triage folder remains after a later judge run needs no triage — it must not alter that run’s flags.
- A requirements-stage leak exists on a target ticket — both suite flags must remain suspected after rescan.
- `judge3` or another rescan runs between stage measurement and refresh — copied flags must come from one consistent result.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile, except for planned additions
- [x] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail, and each pipeline command has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261219-162943-ab-judge3-leak-start-folders.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Revise the sibling-folder clearing rule so a root-started command that escapes to ../code/... or ../tests/... is not silently cleared. Use reliable per-call working-folder evidence where available and retain uncertain hits when it is unavailable; add a root-start regression test. (evidence: apps/ab-test/judge3.mjs:245, apps/ab-test/metrics.mjs:546, .plans/20261219-162943-ab-judge3-leak-start-folders.md:32)
2. Do not treat missing or unverified contributing stage metrics as clean. Preserve the existing flag or refuse the refresh when a required stage cannot be verified, and distinguish an unneeded triage from missing evidence. Add tests for missing or malformed metrics and missing logs. (evidence: .plans/20261219-162943-ab-judge3-leak-start-folders.md:99, apps/ab-test/rescan.mjs:48, apps/ab-test/ab.mjs:353)
3. Make the refresh use only the triage that contributed to the kept result. Record or prove its provenance, and preserve the flag when that provenance is unavailable. Test an old triage folder left behind when a later judge run has no failures. (evidence: apps/ab-test/judge3.mjs:434, apps/ab-test/judge3.mjs:446, apps/ab-test/judge3.mjs:794)
4. Reconcile this plan with the parallel target plan in either merge order: include the requirements-session leak in both suite flags and add a combined rescan test. (evidence: .plans/20261219-140006-ab-variants-judge3-targets.md:33, .plans/20261219-140006-ab-variants-judge3-targets.md:181, .plans/20261219-162943-ab-judge3-leak-start-folders.md:99)
5. Make the stage measurements and copied-flag refresh use one consistent locked snapshot, or verify the source identities under the refresh lock and refuse a changed snapshot. Add a concurrency test. (evidence: apps/ab-test/rescan.mjs:41, apps/ab-test/rescan.mjs:58, .plans/20261219-162943-ab-judge3-leak-start-folders.md:99)

SHOULD FIX:
1. List runReview() and runRecheck() as existing stageNeedles() consumers and retain regression coverage for them. (evidence: apps/ab-test/variants.mjs:389, apps/ab-test/variants.mjs:732)
2. Mark the ticket #290 rollout and cache observations as needing owner verification if they cannot be checked within the review limits. (evidence: .plans/20261219-162943-ab-judge3-leak-start-folders.md:16)

ADD THESE EDGE CASES:
- A root-started command reads ../code/... or ../tests/... outside the temp tree.
- A contributing stage has missing or malformed metrics or a missing log.
- An older triage folder remains after a later judge run needs no triage.
- A target ticket has a suspected requirements-session leak.
- Judge3 or another rescan changes the result between stage measurement and refresh.

Do not change anything the validation did not flag.
```