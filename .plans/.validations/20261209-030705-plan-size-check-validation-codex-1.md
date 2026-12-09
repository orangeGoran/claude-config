## Plan validation (codex): 20261209-030705-plan-size-check.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Workflow] The plan directs an automatic split before validation, while the parent says the skill proposes a split above the bars — [.plans/20261209-030705-plan-size-check.md:94](/Users/gorantubic/Workspace/claude-config/.plans/20261209-030705-plan-size-check.md:94), [.plans/20261208-161147-pipeline-diet-3-parent.md:112](/Users/gorantubic/Workspace/claude-config/.plans/20261208-161147-pipeline-diet-3-parent.md:112) — This changes the parent’s stated behavior. Align the plan with the parent or record an owner decision that changes it.
- [Correctness] The proposed import guard calls `pathToFileURL(process.argv[1])` without checking that the argument exists — [.plans/20261209-030705-plan-size-check.md:91](/Users/gorantubic/Workspace/claude-config/.plans/20261209-030705-plan-size-check.md:91); the reference guards `process.argv[1]` first at [run-report.mjs:850](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:850) — Importing from a Node invocation without a script argument can throw, contrary to the exported-module contract. Guard the argument, import the URL helper, and test that import case.
- [Workflow] Step 5 discovers an oversized plan only after it has been drafted, but does not say what happens to that original draft or how the child replaces it for validation and presentation — [.plans/20261209-030705-plan-size-check.md:94](/Users/gorantubic/Workspace/claude-config/.plans/20261209-030705-plan-size-check.md:94), [skill-1-plan/SKILL.md:343](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md:343) — The unsplit draft can remain as a separate launchable plan, and validation can target the wrong file. Specify the original draft’s disposition and the active child path for the remaining steps.

### Non-blocking concerns

- [Verification] The plan asserts that the project has no HTTP API, but the dashboard documentation describes one — [.plans/20261209-030705-plan-size-check.md:117](/Users/gorantubic/Workspace/claude-config/.plans/20261209-030705-plan-size-check.md:117), [docs/plans-dashboard.md](/Users/gorantubic/Workspace/claude-config/docs/plans-dashboard.md) — State instead that this change adds or changes no endpoint.
- [Verification] The owner’s live ticket list and the audit counts cannot be verified under the skill’s read-only limits. A fresh authorized ticket query and a reproducible audit would verify them.

### Edge cases the plan should address

- A plan has no Affected files section, or has an empty section — distinguish an unknown count from a measured zero in the skill’s report.
- Both bars are exceeded — the unsplittable-plan explanation must accommodate `size, files`, which the command contract permits.
- The first child remains oversized — specify whether to repeat the split or record why it cannot be split further.
- The command fails after validation — specify the Step 7 report, as Step 5 already does for a failed measurement.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261209-030705-plan-size-check.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Align the pre-validation split behavior with the parent plan’s instruction to propose a split, or record the owner’s decision that changes the parent. (evidence: .plans/20261209-030705-plan-size-check.md:94; .plans/20261208-161147-pipeline-diet-3-parent.md:112)
2. Guard process.argv[1] before calling pathToFileURL, explicitly import the URL helper, and add a test that imports the module when no script argument exists. (evidence: .plans/20261209-030705-plan-size-check.md:91; skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:850)
3. Specify what happens to the original oversized draft after a split and explicitly carry the first child’s path into validation and presentation, so no duplicate launchable draft remains. (evidence: .plans/20261209-030705-plan-size-check.md:94; skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md:343)

SHOULD FIX:
1. Replace the claim that the project has no HTTP API with the fact that this change adds or changes no endpoint. (evidence: .plans/20261209-030705-plan-size-check.md:117; docs/plans-dashboard.md)

ADD THESE EDGE CASES:
- A missing or empty Affected files section and how its count is reported.
- Both size and file bars exceeded in an unsplittable plan.
- A first child that remains oversized.
- A measurement command that fails after validation.

Do not change anything the validation did not flag.
```