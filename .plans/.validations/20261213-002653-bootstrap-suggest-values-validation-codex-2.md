## Plan validation (codex): 20261213-002653-bootstrap-suggest-values.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The suggested `pipeline.unitPaths` includes only top-level entries tracked when the suggestion is made. A later change under a new top-level source folder or root file will not match those patterns, so the Final unit-suite run can skip a relevant change — `.plans/20261213-002653-bootstrap-suggest-values.md:102`, `.claude/scripts/suite-mark.mjs:603` — use a conservative rule that also covers future paths, and test a change in a newly added top-level source folder.
- [Integration] The runner detection rejects a command that already contains a worker-limit flag, but the plan also requires adding a shard flag to `pnpm exec jest --maxWorkers=<workers>`. That command matches the rejection rule, so the required suggestion cannot be produced — `.plans/20261213-002653-bootstrap-suggest-values.md:100`, `.plans/20261213-002653-bootstrap-suggest-values.md:137` — distinguish the managed `<workers>` mark from a fixed worker limit and preserve it when adding shards.
- [Proof and fresh setup] The proof is specified after hand merges while also requiring a baseline before `--take`; fresh setup calls `--take` before Step 2 has installed the test-line scripts. The plan does not give an executable order for obtaining the baseline and completing the proof in both flows — `.plans/20261213-002653-bootstrap-suggest-values.md:119`, `.plans/20261213-002653-bootstrap-suggest-values.md:121`, `skills/bootstrap-project/SKILL.md:39` — define the baseline, apply, merge, proof and rollback order for fresh setup and upgrade, including how fresh setup runs its baseline before the test line exists.
- [Fresh setup ownership] `--take` uses the existing `--set` write core, which writes missing rendered files. Calling it before the normal render and file-decision step can therefore write files early, including during adopt mode, before the existing per-file diff and approval process — `.plans/20261213-002653-bootstrap-suggest-values.md:112`, `.plans/20261213-002653-bootstrap-suggest-values.md:119`, `skills/bootstrap-project/scripts/render.mjs:1546`, `skills/bootstrap-project/SKILL.md:20` — defer rendered-file writes until the normal approved apply or provide an answers-only fresh-setup path.

### Non-blocking concerns

- [Verification] The measured facts about other local projects were not verified: the review is limited to repository reads. A permitted read-only inventory of those projects would be needed to confirm them.
- [Failure handling] The plan should specify what happens when the working tree or repository facts change between the displayed table and `--take`, including how rollback preserves unrelated edits — `.plans/20261213-002653-bootstrap-suggest-values.md:120`.

### Edge cases the plan should address

- A source file appears in a previously absent top-level folder after `pipeline.unitPaths` is saved — it must still trigger the unit suite.
- A command already contains the managed `<workers>` mark and needs only a shard flag — it must remain eligible without duplicating the flag.
- A fresh or adopted repo has no installed test-line script yet — the baseline and proof still need a defined order.
- Repository facts change after the owner accepts the table — the saved values and any rollback must not silently overwrite unrelated work.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-002653-bootstrap-suggest-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the suggested pipeline.unitPaths conservative for future top-level paths, and test that a newly added source folder triggers the unit suite. The current enumeration covers only tracked entries at suggestion time. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:102; .claude/scripts/suite-mark.mjs:603)
2. Distinguish an existing managed <workers> mark from a fixed worker limit, and preserve the managed flag when suggesting a shard flag. The current rejection rule conflicts with the required Jest case. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:100,137)
3. Define an executable baseline, apply, hand-merge, proof and rollback order for upgrade and fresh setup, including how a fresh repo gets a baseline before its test-line scripts exist. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:119,121; skills/bootstrap-project/SKILL.md:39)
4. Prevent fresh and adopt setup from writing rendered files through --take before the normal file-diff and approval step. Defer those writes or provide an answers-only path. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:112,119; skills/bootstrap-project/scripts/render.mjs:1546; skills/bootstrap-project/SKILL.md:20)

SHOULD FIX:
1. Define how to handle changed repository facts between the table and --take, and preserve unrelated edits during rollback. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:120)
2. Treat the inventory of other local projects as unverified unless it is confirmed by a permitted read-only inventory. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:30)

ADD THESE EDGE CASES:
- A source file is added under a new top-level folder after pipeline.unitPaths is saved.
- A test command already has the managed <workers> mark and needs only a shard flag.
- A fresh or adopted repo has no installed test-line script when the baseline is needed.
- Repository facts or unrelated files change between the displayed suggestions and --take.

Do not change anything the validation did not flag.
```