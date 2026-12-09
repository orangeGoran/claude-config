## Plan validation (codex): 20261209-030705-plan-size-check.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The new Step 5 creates a parent plan, but the existing Step 7 staging command includes only the child plan and its validation files. It also does not direct the skill to link the parent from the project’s parent-plan document. The child can therefore be pushed with a missing parent reference, and the remaining work can be lost from the plan index — `.plans/20261209-030705-plan-size-check.md:99`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md:22`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md:370`, `AGENTS.md:46` — Update the split flow and staging instructions to carry the parent plan and its required link.
- [Integration] A second split rewrites the same child and creates another parent without specifying how to preserve the first parent’s child list or relationship to the new parent. The resulting hierarchy can orphan the work identified by the first split — `.plans/20261209-030705-plan-size-check.md:41`, `.plans/20261209-030705-plan-size-check.md:99`, `AGENTS.md:46` — Define the second split’s parent and child relationships and test the resulting hierarchy.

### Non-blocking concerns

- [Verification] The plan’s harness explicitly cannot prove that a model follows the split instructions; its first real planning run is deferred until after upgrade — `.plans/20261209-030705-plan-size-check.md:122` — Record the outcome of that first run, including the parent-plan and staging checks.
- [Not verified] The claim about the current open pipeline tickets requires an authenticated GitHub read, which the review limits prohibit — `.plans/20261209-030705-plan-size-check.md:27` — Recheck it during the plan’s authorized run if it remains relevant.

### Edge cases the plan should address

- A draft already belongs to an existing parent plan when it exceeds a bar — preserve the existing parent’s ordered work and update its reference to the split.
- A second split occurs after the first parent has been written — retain every remaining part and make each parent-child link unambiguous.
- A split adds a parent plan and a parent-document link — include both in the copy-paste staging command.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-030705-plan-size-check.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update the split flow to link the new parent from the project’s parent-plan document and update Step 7’s staging command to include the new parent and that link, as well as the child and its validation files. Add checks for these outputs. (evidence: .plans/20261209-030705-plan-size-check.md:99; skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md:22; skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md:370; AGENTS.md:46)
2. Define how a second split preserves the first parent’s ordered child list and links the new parent and child without orphaning work. Add a test of the resulting hierarchy. (evidence: .plans/20261209-030705-plan-size-check.md:41; .plans/20261209-030705-plan-size-check.md:99; AGENTS.md:46)

SHOULD FIX:
1. Record the outcome of the first real planning run after upgrade, including its parent-plan and staging checks. (evidence: .plans/20261209-030705-plan-size-check.md:122)
2. Recheck the open-pipeline-ticket claim during the authorized run if it remains relevant; the read-only validation could not verify it. (evidence: .plans/20261209-030705-plan-size-check.md:27)

ADD THESE EDGE CASES:
- An oversized draft already belongs to an existing parent plan.
- A second split follows creation of the first parent.
- A split adds a parent plan and a parent-document link that both need staging.

Do not change anything the validation did not flag.
```