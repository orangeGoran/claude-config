## Plan validation (codex): 20261207-093511-unit-suite-reruns.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Failure handling] The flaky rule accepts any identified untouched failed files without proving that they account for **every** failure in the full run. A run can report one identifiable failed file alongside a crash or another failure without a file name; a passing rerun would then record the entire suite as green. The existing test skill requires reading every failure and checking the exit code and counts — `.plans/20261207-093511-unit-suite-reruns.md:168`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:169` — Require complete, reconciled failure evidence before a flaky rerun can turn a failed full run green; otherwise keep it failed. Add mixed and unidentified-failure cases.

- [Integration shape] The plan treats a test as untouched when its text does not name the changed file, even though it acknowledges that tests can reach changed code indirectly. Such a test can fail because of the change, pass on retry, and be recorded as a green full suite; the final run therefore does not necessarily catch the missed dependency before push — `.plans/20261207-093511-unit-suite-reruns.md:62`, `.plans/20261207-093511-unit-suite-reruns.md:66`, `.plans/20261207-093511-unit-suite-reruns.md:67`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:68` — Specify a fail-safe way to establish that a failed file is unaffected before accepting its retry, or leave the suite failed when that cannot be established. Add an indirect-dependency case.

- [Checks] The plan says the shared Final run can wrap the end-to-end command by changing the suite to `e2e`, but that procedure hardcodes `check full`, `start full`, `record full`, and the unit-only flaky rule — `.plans/20261207-093511-unit-suite-reruns.md:165`, `.plans/20261207-093511-unit-suite-reruns.md:168`, `.plans/20261207-093511-unit-suite-reruns.md:169` — Preserve the existing end-to-end mark and failure behavior explicitly, including `check e2e`, `start e2e`, and `record e2e`; do not apply the unit flaky rule to it. Add a rendered-text check for this wiring.

### Non-blocking concerns

- [Conflicting instructions] The existing pipeline Test phase says it runs one full evidence suite, while the plan changes the invoked test skill to use the scoped gate but does not update those phase descriptions — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:112`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:116`; `.plans/20261207-093511-unit-suite-reruns.md:170` — Update both descriptions and their assertions so the instructions agree.

- [Verification] The two `grep -c` checks fail when the text is absent, but pass when it appears more than once; they do not prove the single-section or single-rule intent — `.plans/20261207-093511-unit-suite-reruns.md:257` — Make the existing automated assertions check the intended count.

### Edge cases the plan should address

- A failed run reports an untouched test file and also exits with an unassigned error or crash — a passing retry must not hide the other failure.
- A changed shared module breaks a test through an intermediate module — the filename match does not establish that the failure is unrelated.
- An end-to-end verification command fails after the unit suite has a green mark — the end-to-end failure must not reuse or overwrite the unit mark.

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
Update the plan at .plans/20261207-093511-unit-suite-reruns.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require complete, reconciled evidence that every failure in a failed full run belongs to the eligible files before their passing reruns can make the suite green. Keep the suite failed when a crash or failure cannot be assigned to a file. Add tests for mixed and unidentified failures. (evidence: .plans/20261207-093511-unit-suite-reruns.md:168; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:169)
2. Specify a fail-safe way to establish that a failed test is unaffected by the change before accepting its retry, or keep the suite failed when that cannot be established. Add an indirect-dependency case; the filename match alone cannot establish this. (evidence: .plans/20261207-093511-unit-suite-reruns.md:62, .plans/20261207-093511-unit-suite-reruns.md:66, .plans/20261207-093511-unit-suite-reruns.md:67; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:68)
3. Preserve the existing end-to-end mark and failure behavior explicitly when replacing the regression-gate reference: use check, start and record for suite e2e and do not apply the unit flaky rule. Add a rendered-text check for that wiring. (evidence: .plans/20261207-093511-unit-suite-reruns.md:165, .plans/20261207-093511-unit-suite-reruns.md:168, .plans/20261207-093511-unit-suite-reruns.md:169)

SHOULD FIX:
1. Update both pipeline Test-phase descriptions and their assertions so they describe the scoped evidence gate rather than a full evidence run. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:112, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:116; .plans/20261207-093511-unit-suite-reruns.md:170)
2. Make automated assertions verify the intended single occurrence of the new section and merge rule; grep -c alone also passes for duplicates. (evidence: .plans/20261207-093511-unit-suite-reruns.md:257)

ADD THESE EDGE CASES:
- An untouched failed file appears alongside an unassigned error or crash in the same full run.
- A changed shared module affects a failed test through an intermediate module.
- An end-to-end command fails while the unit suite has a green mark.

Do not change anything the validation did not flag.
```