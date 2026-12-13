## Plan validation (codex): 20261213-134144-pipeline-drops-final-run.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The plan leaves two full-suite fallbacks in the skills. `/skill-3-test` Step 1 runs “Test (full)” when “Test (one file)” is unavailable, and the Codex implementation-review skill does the same after fixes — [skill-3-test/SKILL.md:73](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:73), [validate-implementation/SKILL.md:199](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/codex/dot-codex/skills/validate-implementation/SKILL.md:199). A pipeline run can therefore still run the full suite, contrary to the plan’s goal. Update both unattended paths and add tests for projects without a “Test (one file)” command; preserve the intended interactive behavior.

### Non-blocking concerns

- [Dependency] Plan 1b has not been written yet, so its eventual changes to scoped-test selection and the quoted skill text cannot be verified against this plan — [.plans/20261213-123700-batched-full-suite-parent.md:29](/Users/gorantubic/Workspace/claude-config/.plans/20261213-123700-batched-full-suite-parent.md:29). Revalidate after plan 1b is written and merged.

### Edge cases the plan should address

- A pipeline project has no “Test (one file)” command and the test step or Codex review applies a fix — those paths currently select the full suite before the planned scoped-gate fallback is reached.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-134144-pipeline-drops-final-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update the unattended fallback in skill-3-test Step 1 and the Codex validate-implementation skill so a missing "Test (one file)" command does not run "Test (full)" during a pipeline run. Preserve the intended interactive behavior, list both affected files, and add tests for these paths. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:73; skills/bootstrap-project/templates/modules/codex/dot-codex/skills/validate-implementation/SKILL.md:199)

SHOULD FIX:
1. Revalidate the scoped-gate instructions and quoted text after plan 1b is written and merged. (evidence: .plans/20261213-123700-batched-full-suite-parent.md:29)

ADD THESE EDGE CASES:
- A project has no "Test (one file)" command and the pipeline test step or Codex implementation review applies a fix.

Do not change anything the validation did not flag.
```