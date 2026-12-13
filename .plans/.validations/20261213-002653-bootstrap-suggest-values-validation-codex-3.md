## Plan validation (codex): 20261213-002653-bootstrap-suggest-values.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The suggested `pipeline.unitPaths` excludes every folder that currently contains only Markdown, including future files in that folder. A later code or fixture file under such a folder would not match, so the Final unit run could skip a relevant change. The same risk applies to the unconditional folder and root Markdown exclusions when tests consume those files. — `.plans/20261213-002653-bootstrap-suggest-values.md:111`; `.claude/scripts/suite-mark.mjs:603` — Keep paths covered unless their exclusion is proven safe for future files, and add tests for code and test inputs added later under excluded paths.
- [Proof sequence] A fresh setup takes `pipeline.shards.full` before its one-piece proof, but the test-line command reads the shard count directly from `bootstrap.json`. The supposed one-piece run therefore runs four parts, so the comparison cannot establish that sharding preserves the count or improves time. — `.plans/20261213-002653-bootstrap-suggest-values.md:130`; `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:165` — Use the staged sequence for fresh setups too: prove one piece before saving the shard count, then run the parts proof.
- [Proof sequence] The upgrade proof assumes there is no shard value, but an existing `pipeline.shards.full > 1` is expressly left unchanged. If a command or another value is suggested in such a project, “Test (full)” runs in parts instead of the specified one-piece baseline. — `.plans/20261213-002653-bootstrap-suggest-values.md:113`; `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:802` — Define a safe baseline and restoration procedure for existing shard values, including failure and interruption handling.
- [Proof validity] The one-piece full, scoped and end-to-end proofs are each started in the background without an ordering requirement. They can overlap the timed full run and affect its duration; checks immediately before and after cannot establish that the machine was free throughout it. A misleading comparison can permanently save `1` or retain four shards. — `.plans/20261213-002653-bootstrap-suggest-values.md:132`; `.plans/20261213-002653-bootstrap-suggest-values-parent.md:24` — Run other proofs outside both timed full runs and define how to handle competing work during a measurement.

### Non-blocking concerns

- [Not verified] The plan’s measurements of other local repositories cannot be verified within the review’s read-only scope. No implementation step depends on those measurements. — `.plans/20261213-002653-bootstrap-suggest-values.md:34` — Keep them identified as context, not as acceptance evidence.

### Edge cases the plan should address

- A Markdown-only folder later gains a source file or test fixture — the saved path pattern must still trigger the unit suite.
- A project already has a shard count greater than one when another suggestion is proved — the baseline and original value must be preserved.
- Another test or build starts during a timed run — the result must not be treated as a reliable speed comparison.
- A proof is interrupted after a temporary shard change — the next session must be able to restore the previous value.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-002653-bootstrap-suggest-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the unit-path suggestion safe for files added later and for test inputs in currently excluded paths. Add tests for source and fixture files added under a formerly Markdown-only folder. The Final suite uses these patterns to decide whether to skip. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:111; .claude/scripts/suite-mark.mjs:603)
2. Change the fresh-setup proof to run and record a one-piece baseline before saving the suggested shard count, then prove the parts. The test-line command reads the saved shard count at runtime. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:130; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:165)
3. Specify how to obtain a one-piece baseline when a project already has pipeline.shards.full greater than one, and how to restore the original value after success, failure, or interruption. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:113; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:802)
4. Schedule scoped and end-to-end proofs outside the timed full-suite runs, and define how competing work during a timed run affects the speed decision. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:132; .plans/20261213-002653-bootstrap-suggest-values-parent.md:24)

SHOULD FIX:
1. Keep the measurements of other local repositories identified as context rather than acceptance evidence; they were not independently verified in this review. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:34)

ADD THESE EDGE CASES:
- A source file or test fixture is added later under a folder that was Markdown-only when the suggestion was saved.
- A project already has a shard count greater than one when another value is proved.
- Another test or build starts during a timed run.
- A proof is interrupted after a temporary shard change.

Do not change anything the validation did not flag.
```