## Plan validation (codex): 20261129-085801-hands-off-decision-policy.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Failure handling] The new sheet-failure stop applies only to item 5.4, the “No change” branch. A sheet that fails after changing a file still goes through the test gate, which writes `decision sheet: done`; the after-commit path also writes `done` without checking for failure. Either path can ship without a valid sheet, defeating the stated gate. — [.plans/20261129-085801-hands-off-decision-policy.md:309](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:309), [skill-auto-pipeline/SKILL.md:148](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:148) — Define failure handling for every sheet invocation, including changed-tree and after-commit paths, and prevent a failed sheet from producing a `done` entry.

- [Data safety] `/pr-feedback` is instructed to add the owner’s answer to the plan during Step 5 and put that edit in the same commit as the fix, but Step 3 has already made that commit. The plan gives no later staging or commit step for the plan edit, so the answer can remain uncommitted and be lost from the PR or leave the worktree dirty. — [.plans/20261129-085801-hands-off-decision-policy.md:308](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:308), [pr-feedback/SKILL.md:97](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:97) — Record the answer before the feedback commit, or explicitly commit it before pushing; cover the rebuild and resume behavior.

- [Policy precedence] The first-match table puts `decided in the plan` before `ticket against plan`. A ticket that contradicts an explicit plan decision therefore matches the plan row first and becomes a ticked note, although the owner’s stated policy requires the contradiction to remain unticked. — [.plans/20261129-085801-hands-off-decision-policy.md:22](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:22), [.plans/20261129-085801-hands-off-decision-policy.md:186](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:186) — Give ticket contradictions precedence over a plan decision and add a case where the ticket contradicts an explicitly stated choice.

### Non-blocking concerns

- [Verification] The plan depends on three earlier plans merging before implementation. Their final merged text and integration cannot yet be verified from the current checkout; check the actual merged templates and tests when this plan starts. — [.plans/20261129-085801-hands-off-decision-policy.md:24](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:24)

### Edge cases the plan should address

- A sheet fails after making a fix, or fails during a resume after the plan commit: neither case should permit shipping without a valid sheet.
- An owner answers an unticked policy item, then the feedback run stops before pushing: the recorded answer must survive a resume.
- A ticket contradicts an explicit plan decision: the contradiction must remain a Needs you item.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-085801-hands-off-decision-policy.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Extend the decision-sheet failure gate to every invocation, including a failure after the sheet changes files and the after-commit resume path. Do not write a “decision sheet: done” entry or ship until a valid sheet exists. Add verification for both paths. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:309; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:148)
2. Record an owner’s answer to an unticked policy item before the feedback fix is committed, or explicitly commit the plan edit before pushing. Specify how the answer survives a stopped run and is used on rebuild. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:308; skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:97)
3. Give a ticket contradiction precedence over “decided in the plan,” including when the plan explicitly states the conflicting choice. Keep it unticked as Needs you and add a verification case. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:22; .plans/20261129-085801-hands-off-decision-policy.md:186)

SHOULD FIX:
1. Check the final merged versions of the prerequisite plans’ templates and tests when implementation starts, and map any changes that affect this plan. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:24)

ADD THESE EDGE CASES:
- A sheet fails after changing a file or during the after-commit resume.
- A feedback run stops after an owner answers an unticked policy item but before pushing.
- A ticket contradicts an explicit plan decision.

Do not change anything the validation did not flag.
```