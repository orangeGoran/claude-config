## Plan validation (codex): 20261210-111919-unit-suite-covers.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Failure handling] The new coverage skip also applies when the Final run is repeated after a failure. If the fix removes or reverts the covered change, `covers full` can return 0 and skip the rerun, leaving the observed failure unresolved. The existing Fix round requires another Final run and treats a continued failure as a stop — [plan:109](/Users/gorantubic/Workspace/claude-config/.plans/20261210-111919-unit-suite-covers.md:109), [skill-auto-pipeline/SKILL.md:176](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:176). Require an actual rerun after a failed Final run, regardless of the coverage result, and test that path.
- [Failure handling] The coverage check precedes consumption of a failed Suite cut result. If the base ref or coverage answer changes before the resumed session, `covers full` can return 0 and skip before the existing failed result is handled — [plan:109](/Users/gorantubic/Workspace/claude-config/.plans/20261210-111919-unit-suite-covers.md:109), [skill-auto-pipeline/SKILL.md:157](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:157). Consume an applicable failed suite result before permitting a coverage skip, while keeping the coverage check before a new Suite cut.

### Non-blocking concerns

- [Reporting] The example and harness expect `covers full exit 0 — skipped — <output>`, while step 5 says the Timeline line ends with `— skipped` — [plan:14](/Users/gorantubic/Workspace/claude-config/.plans/20261210-111919-unit-suite-covers.md:14), [plan:109](/Users/gorantubic/Workspace/claude-config/.plans/20261210-111919-unit-suite-covers.md:109). Choose one format and use it throughout.

### Edge cases the plan should address

- A failed Final run whose fix removes the last matching changed path — the failure must not become a skip.
- A failed between-session suite result when the base ref or coverage configuration changes before resume — the recorded failure must still be handled.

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
1. Require an actual Final run after a failed Final run, even if a fix removes the last path matching pipeline.unitPaths. Add a test for this behavior. The proposed coverage skip currently applies to the retry, while the existing Fix round requires another Final run (evidence: .plans/20261210-111919-unit-suite-covers.md:109; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:176).
2. Handle an applicable failed Suite cut result before allowing a coverage skip, while retaining the coverage check before a new Suite cut. Add a test for a base ref or coverage answer changing before resume (evidence: .plans/20261210-111919-unit-suite-covers.md:109; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:157).

SHOULD FIX:
1. Use one Timeline format for the coverage skip in the example, implementation step, tests and harness constraints (evidence: .plans/20261210-111919-unit-suite-covers.md:14; .plans/20261210-111919-unit-suite-covers.md:109; .plans/20261210-111919-unit-suite-covers.md:155).

ADD THESE EDGE CASES:
- A failed Final run whose fix removes the last matching changed path.
- A failed between-session suite result when the base ref or coverage configuration changes before resume.

Do not change anything the validation did not flag.
```