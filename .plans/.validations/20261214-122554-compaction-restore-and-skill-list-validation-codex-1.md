## Plan validation (codex): 20261214-122554-compaction-restore-and-skill-list.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The plan selects the new restore text whenever an open step exists, without checking the current phase. A run can enter Test or Verify with skipped Implement steps, so it can receive an Implement-step instruction and be told not to reread the plan in another phase — `.plans/20261214-122554-compaction-restore-and-skill-list.md:86`, `.plans/20261214-122554-compaction-restore-and-skill-list.md:89`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:100` — Add a reliable Implement-phase guard and test later phases with an open or skipped step.
- [Correctness] `openStep()` uses `facts.steps`, but `readReport()` truncates that list to 60 entries. A completed step beyond the limit can be reported as open and repeated — `.plans/20261214-122554-compaction-restore-and-skill-list.md:86`, `skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:117` — Derive completion from the complete newest-per-step data, or fall back safely when it is truncated; test more than 60 entries and overlapping ranges.
- [Context loss] The new plan parts are added to the existing budgets without accounting for JSON escaping in the fixed prefix. `postJson()` then cuts the end of the output, potentially removing the section index or handoff without a relevant recovery instruction; `fit()` also clips individual header lines without its omission note — `.plans/20261214-122554-compaction-restore-and-skill-list.md:87`, `skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:139`, `skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:310` — Budget the complete serialized output, preserve or explicitly signal omitted ranges, and test escape-heavy text and long individual lines.
- [Verification] The planned assertion that all named pipeline skills stay on is not true for every existing settings case: the current loop deliberately disables a user-level `skill-3-test` when the selected repo has no matching folder — `.plans/20261214-122554-compaction-restore-and-skill-list.md:94`, `test/bootstrap-project.test.mjs:482` — Define the fixture and scope of the assertion, preserve the existing no-worktree behavior or explicitly change it, and test the actual run worktree.

### Non-blocking concerns

- [Evidence] The stated savings and Claude Code’s treatment of the listed overrides are not verified by this read-only review. The plan identifies a later run measurement; retain that limitation and compare the actual skill list as well as token counts — `.plans/20261214-122554-compaction-restore-and-skill-list.md:125`.
- [Reference] `planParts()` is specified to return `{ header, step, index }`, while the next step requires a `numbers` list from it — `.plans/20261214-122554-compaction-restore-and-skill-list.md:85` — Specify the return shape and call order consistently.

### Edge cases the plan should address

- A missing or budget-truncated `Hard rules` index entry — the new instruction otherwise names a range the session cannot locate.
- A cut step and a section index with many entries — the session needs an explicit instruction to read the omitted step or index ranges.
- A skipped step whose owner decision is later answered — the existing continue rule permits revisiting it, but the proposed selection treats every skipped step as handled.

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
Update the plan at .plans/20261214-122554-compaction-restore-and-skill-list.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add a reliable Implement-phase guard before selecting PLAN_RULE and plan parts. Test Test and Verify sessions with an open or skipped Implement step; retain the old rule outside Implement. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:86, .plans/20261214-122554-compaction-restore-and-skill-list.md:89, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:100)
2. Select the next step using complete newest-per-step report data, or safely fall back when the data is truncated. Add tests for more than 60 Step entries and overlapping ranges. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:86, skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:117)
3. Budget the complete serialized hook output, including JSON escapes, so required plan ranges and handoff information survive or have explicit recovery instructions. Cover escape-heavy text and long individual lines in tests. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:87, skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:139, skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:310)
4. Specify the fixture and scope for the assertion that pipeline skills stay on. Preserve the existing no-worktree behavior or explicitly change it, and test the actual run worktree. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:94, test/bootstrap-project.test.mjs:482)

SHOULD FIX:
1. Retain the measurement limitation and compare the actual skill list as well as token counts after an upgrade. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:125)
2. Make planParts() return shape and the source of the step numbers consistent. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:85)

ADD THESE EDGE CASES:
- A missing or budget-truncated Hard rules index entry.
- A cut step and a section index with many entries, with explicit recovery instructions.
- A skipped step whose owner decision is later answered.

Do not change anything the validation did not flag.
```