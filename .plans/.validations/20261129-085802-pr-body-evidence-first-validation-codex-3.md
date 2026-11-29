## Plan validation (codex): 20261129-085802-pr-body-evidence-first.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Breaking changes] `/pr-feedback` does not rebuild `## Architecture` after feedback changes files, endpoints, contracts, environment values or breaking changes — `.plans/20261129-085802-pr-body-evidence-first.md:121`; `skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:92` — the skill can push new code while leaving the architecture the owner reviews stale — require Step 6 to rebuild Architecture from the updated branch and add a test for that instruction.
- [Data preservation] The board update reads the live body and then replaces it with `gh pr edit`, but an owner can tick or untick a decision between those operations — `.plans/20261129-085802-pr-body-evidence-first.md:118`; `skills/bootstrap-project/templates/modules/decision-sheet/dot-github/workflows/decision-sheet.yml:48` — the replacement can silently undo the owner’s decision and change the CI result — specify a concurrency-safe update or detect a concurrent edit and leave the board lines in the report for a manual update.

### Non-blocking concerns

- [Verification] The `Checks:` formats cover failures and skips separately, but do not say how to show both together — `.plans/20261129-085802-pr-body-evidence-first.md:117` — specify a format that names both.
- [Tests] The AI output section says no line concerns model-written text, although the skills instruct an agent to write summaries, findings and architecture — `.plans/20261129-085802-pr-body-evidence-first.md:159`; `.plans/20261129-085802-pr-body-evidence-first.md:110` — describe the limits of render tests and how the resulting body will be reviewed.
- [Dependency] The sibling plan’s sheet format is not present in the current templates; this plan waits for that sibling to merge — `.plans/20261129-085802-pr-body-evidence-first.md:5`; `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:1` — verify the merged format and its consumers before implementation.

### Edge cases the plan should address

- A feedback round adds or deletes a file or changes an endpoint — the architecture must reflect the resulting branch.
- A check fails while another is skipped — both outcomes need to remain visible.
- An owner edits a decision while the board update is in progress — the edit must not be overwritten.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — the sibling plan’s future changes cannot yet be verified in the merged code
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — feedback can leave Architecture stale
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-085802-pr-body-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require /pr-feedback Step 6 to rebuild Architecture from the updated branch after feedback, including changed files, endpoints, contracts, environment values and breaking changes. Add a test for the instruction. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:121; skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:92)
2. Make the board update preserve concurrent owner edits to the decision sheet: use a concurrency-safe update or detect a concurrent edit and leave the board lines in the report for a manual update. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:118; skills/bootstrap-project/templates/modules/decision-sheet/dot-github/workflows/decision-sheet.yml:48)

SHOULD FIX:
1. Specify a Checks line that shows both failed and skipped checks when both occur. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:117)
2. Correct the AI output section to describe the agent-written body text, render-test limits and how the resulting body will be reviewed. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:159; .plans/20261129-085802-pr-body-evidence-first.md:110)
3. Verify the merged sibling plan’s sheet format and consumers before implementation. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:5; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:1)

ADD THESE EDGE CASES:
- A feedback round adds or deletes a file or changes an endpoint.
- A check fails while another check is skipped.
- An owner edits a decision while the board update is in progress.

Do not change anything the validation did not flag.
```