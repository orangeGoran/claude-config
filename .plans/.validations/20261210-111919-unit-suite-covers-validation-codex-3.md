## Plan validation (codex): 20261210-111919-unit-suite-covers.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] A green `check full` exits before the proposed `covers full` check. Marks exclude `.plans/` and `changelog.d/`, so a later change only to a matching ignored path reuses the suite without checking that path — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:155`, `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:219`, `.plans/20261210-111919-unit-suite-covers.md:36` — this breaks the plan’s promise that named ignored paths count. Gate reuse on those paths too, and test the complete Final run flow after a green mark.
- [Retry] A resumed Fix round can skip the suite after a failed Final run — `.plans/20261210-111919-unit-suite-covers.md:170`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:176` — if the fix removes the last covered path, the run can proceed without proving the suite green. Persist or recover the failed-Final-run state across resumes and require a full rerun until it passes.

### Non-blocking concerns

- [Documentation] The checklist says there are seven standard suite-mark rows — `skills/bootstrap-project/references/checklist.md:78` — update the count when adding the eighth row.

### Edge cases the plan should address

- A green mark followed only by a change to a matching ignored path — the early reuse check currently bypasses coverage.
- A crash after a failed Final run and before its Fix round passes — a resumed run must retain the obligation to rerun the suite.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-111919-unit-suite-covers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the Final run reuse flow so a green check full cannot bypass a matching change under .plans/ or changelog.d/. Add a test of the complete flow after a green mark. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:155; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:219; .plans/20261210-111919-unit-suite-covers.md:36)
2. Persist or recover the failed-Final-run obligation across a crash and resume, and require a full rerun until it passes; add coverage for that recovery. (evidence: .plans/20261210-111919-unit-suite-covers.md:170; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:176)

SHOULD FIX:
1. Update the checklist’s count of standard suite-mark rows when adding the new row. (evidence: skills/bootstrap-project/references/checklist.md:78)

ADD THESE EDGE CASES:
- A green mark followed only by a change to a matching ignored path.
- A crash after a failed Final run and before its Fix round passes.

Do not change anything the validation did not flag.
```