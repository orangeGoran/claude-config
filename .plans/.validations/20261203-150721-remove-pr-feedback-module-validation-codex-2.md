## Plan validation (codex): 20261203-150721-remove-pr-feedback-module.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Parent completion] Step 22 marks the hands-off parent done even though the plan says its real-project outcomes will not be checked — [.plans/20261127-233245-hands-off-pipeline-parent.md:222](/Users/gorantubic/Workspace/claude-config/.plans/20261127-233245-hands-off-pipeline-parent.md:222) — removing the last listed open item does not establish that the parent’s “Done when” conditions are met. Keep the parent open until those outcomes have evidence, or record the owner’s decision to waive them.
- [Broken references] Moving the parent leaves active plans pointing to its old path — [.plans/20261123-100855-orchestrator-parent.md:111](/Users/gorantubic/Workspace/claude-config/.plans/20261123-100855-orchestrator-parent.md:111), [.plans/20261130-130003-po-questions.md:26](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130003-po-questions.md:26) — if the move proceeds, update the active references and the child plan’s own parent header.

### Non-blocking concerns

- [Verification] The claim that all six registered projects have the module enabled is **not verified** in this review. The plan reports a prior private-file check; confirming it would require reading those projects’ bootstrap files.
- [Scope] The plan says the project has no HTTP API, but the dashboard documents one — [docs/plans-dashboard.md:387](/Users/gorantubic/Workspace/claude-config/docs/plans-dashboard.md:387). The proposed change adds no endpoint, so this does not require endpoint tests; correct the explanation.

### Edge cases the plan should address

- A later answer changes a decision already recorded under the same question title — the proposed “add only when none exists” rule would retain the earlier answer when the sheet is rebuilt. Define how to replace or update the existing decision.
- Interactive retirement of a symlinked path — the unattended run checks for symlinks, but the interactive deletion instruction does not specify the same guard.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261203-150721-remove-pr-feedback-module.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep the hands-off parent open until its real-project “Done when” outcomes have evidence, or record an owner decision that waives those outcomes before marking it done. Removing its last listed open item alone does not establish completion. (evidence: .plans/20261127-233245-hands-off-pipeline-parent.md:222)
2. If the parent move remains, update active references to its old path, including the orchestrator parent, the PO-questions plan, and this child plan’s parent header. (evidence: .plans/20261123-100855-orchestrator-parent.md:111; .plans/20261130-130003-po-questions.md:26; .plans/20261203-150721-remove-pr-feedback-module.md:4)

SHOULD FIX:
1. Correct the end-to-end test explanation: the dashboard has an HTTP API, although this change adds no endpoint. (evidence: docs/plans-dashboard.md:387)
2. Qualify the six-project module claim as prior evidence that needs confirmation during the fleet wave. (evidence: .plans/20261203-150721-remove-pr-feedback-module.md:40)

ADD THESE EDGE CASES:
- Define how a later owner answer replaces an earlier recorded answer for the same question title, so a sheet rebuild uses the current decision. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:93)
- Define a symlink guard for interactive retirement, consistent with the unattended upgrade’s guard. (evidence: skills/bootstrap-project/scripts/upgrade-run.mjs:772; skills/bootstrap-project/SKILL.md:48)

Do not change anything the validation did not flag.
```