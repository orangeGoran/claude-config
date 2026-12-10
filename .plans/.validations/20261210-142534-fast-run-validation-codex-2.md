## Plan validation (codex): 20261210-142534-fast-run.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] The fast run skips `/skill-3-test` and `/skill-4-verify` without writing their step-gate marks. Document requires the `implement`, `test` and `verify` marks before it can move the plan, so a fast run in a project with the step-gate module can stop at `FAILED: document`. Add conditional commands to write the test and verify marks after the corresponding fast checks pass, and test that path. — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md:9`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:176`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:224`
- [Resume] The fast-run resume instruction sends a report with `PR: <url>` directly to item 8, but the core explicitly directs that resume through items 7.5 and 7.6. Item 8 itself also says a resume does item 7.5 again. These conflicting instructions can create tickets and run Finish in a fast run. Make the core and item 8 explicitly honor the fast-run exception, while retaining the full-run behavior. — `.plans/20261210-142534-fast-run.md:132`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:75`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-ship-finish.md:61`
- [Integration] The plan requires a guard after a Final-run fix and before push in PR mode, but delegates the whole Ship item to `/skill-5-ship` without specifying an insertion point in that skill. The existing Ship item invokes that skill end to end, so the fast phase has no defined opportunity to run the guard between its Final run and push. Add the guard at the actual point inside Ship and specify how a failure prevents the push. — `.plans/20261210-142534-fast-run.md:130`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-ship-finish.md:5`

### Non-blocking concerns

- [Tests] The proposed launcher tests primarily inspect text and helper functions. They do not prove that the real launch and resume paths select the intended lane and session options. Add behavioral coverage with the existing launcher harness where feasible; the first real run remains useful for validating model-driven phase behavior. — `.plans/20261210-142534-fast-run.md:161`; `.plans/20261210-142534-fast-run.md:174`

### Edge cases the plan should address

- A fast run with the step-gate module enabled in each mode, including resume after the checks pass.
- A resume after a fast PR has opened, including a cross-repo finding, must not create a ticket or run Finish.
- A Final-run fix that causes the guard to fail in PR mode must stop before any push.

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
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-142534-fast-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add conditional step-gate commands that write the test and verify marks after the corresponding fast checks pass, and test the fast path with the module enabled. Document requires those marks, while the skipped test and verify skills normally write them. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md:9; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:176; skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:224)
2. Update the core resume instructions and Ship item 8 to honor the fast-run exception: a resume after the PR opens must not run items 7.5 or 7.6. Preserve the existing behavior for full runs. (evidence: .plans/20261210-142534-fast-run.md:132; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:75; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-ship-finish.md:61)
3. Specify and implement the guard insertion point inside Ship after a Final-run fix and before push, including how guard failure stops the push. Delegating the whole Ship item does not give the fast phase an opportunity to insert that check. (evidence: .plans/20261210-142534-fast-run.md:130; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-ship-finish.md:5)

SHOULD FIX:
1. Add behavioral launcher coverage for lane selection and launch/resume session options where the existing harness permits it, in addition to text and helper assertions. (evidence: .plans/20261210-142534-fast-run.md:161; .plans/20261210-142534-fast-run.md:174)

ADD THESE EDGE CASES:
- A fast run with the step-gate module enabled in each mode, including resume after checks pass.
- A resume after a fast PR opens with a cross-repo finding: no ticket and no Finish.
- A PR-mode Final-run fix that fails the guard: no push.

Do not change anything the validation did not flag.
```