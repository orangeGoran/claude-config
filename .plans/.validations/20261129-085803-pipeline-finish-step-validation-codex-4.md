## Plan validation (codex): 20261129-085803-pipeline-finish-step.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Recovery] A resume after a partial Part 1 edit jumps to testing and committing when every changed path has an edit line. It does not establish which findings were completely fixed or continue the remaining findings. A crash during an edit can therefore commit a partial fix and mark the part done — [.plans/20261129-085803-pipeline-finish-step.md:148](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085803-pipeline-finish-step.md:148), [.plans/20261129-085803-pipeline-finish-step.md:153](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085803-pipeline-finish-step.md:153) — Record per-finding progress and define how a resume verifies or safely continues each incomplete fix before committing.
- [Recovery] Part 2 skips a `D<n>` line once it has an issue URL, while board registration happens after that URL is recorded. A crash after issue creation but before board registration leaves the issue off the board permanently — [.plans/20261129-085803-pipeline-finish-step.md:149](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085803-pipeline-finish-step.md:149), [.plans/20261129-085803-pipeline-finish-step.md:190](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085803-pipeline-finish-step.md:190) — Track issue creation and board registration separately; resume the unfinished board action without creating another issue.
- [Recovery] Part 3 records its completion only after the merge, checks, browser test and evidence posts. A crash after the merge but before that line makes the next merge appear up to date, so the merged-tree browser test and new evidence can be skipped — [.plans/20261129-085803-pipeline-finish-step.md:165](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085803-pipeline-finish-step.md:165), [.plans/20261129-085803-pipeline-finish-step.md:167](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085803-pipeline-finish-step.md:167) — Persist the merge result before the test and resume each unfinished action from that result.
- [Permissions] The duplicate-comment recovery read requires `gh issue view` even in projects without tickets, but the current renderer grants that command only when tickets are configured. The proposed overlay adds comment, edit and project-item writes, but no corresponding read — [render.mjs:460](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/scripts/render.mjs:460), [.plans/20261129-085803-pipeline-finish-step.md:187](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085803-pipeline-finish-step.md:187), [.plans/20261129-085803-pipeline-finish-step.md:193](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085803-pipeline-finish-step.md:193) — Add and test the read permission for the no-tickets configuration.
- [Safety] The missing-policy fallback says every action goes to the PR body, but the preceding decision-policy plan requires items with no policy to become **Needs you** items. The fallback could present an unapproved action as completed — [.plans/20261129-085803-pipeline-finish-step.md:148](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085803-pipeline-finish-step.md:148), [.plans/20261129-085801-hands-off-decision-policy.md:213](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:213) — Align the fallback with the sheet’s safe default and do not perform policy actions without a policy.

### Non-blocking concerns

- [Verification] The planned tests primarily inspect rendered text. The recovery and GitHub side-effect behavior cannot be verified by those assertions alone — [.plans/20261129-085803-pipeline-finish-step.md:203](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085803-pipeline-finish-step.md:203). Add explicit scenarios to the manual first-run verification, including interruption and resume.
- [Dependencies] Item 7.5 and the policy and body formats are specified by plans that have not yet landed in this checkout. Their eventual implementation and the proposed wiring cannot be fully verified until those plans merge — [.plans/20261129-085803-pipeline-finish-step.md:29](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085803-pipeline-finish-step.md:29). Recheck the merged implementations before applying this plan.

### Edge cases the plan should address

- A crash during an individual fix, after issue creation, and immediately after a merge — each must resume without losing work or repeating a side effect.
- A project with decision-sheet enabled but tickets disabled encounters an existing backend issue — recovery needs permission to read its comments.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-085803-pipeline-finish-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Record per-finding Part 1 progress and define how a resume verifies or safely continues an interrupted fix before testing and committing; do not treat every recorded edit as a completed fix. (evidence: .plans/20261129-085803-pipeline-finish-step.md:148 and :153)
2. Track issue creation and board registration separately, and resume unfinished board registration without creating a second issue. (evidence: .plans/20261129-085803-pipeline-finish-step.md:149 and :190)
3. Persist the merge result before the merged-tree browser test and evidence posts, and resume each unfinished action using that result. (evidence: .plans/20261129-085803-pipeline-finish-step.md:165 and :167)
4. Add and test permission for the gh issue view recovery read when tickets are disabled but a duplicate backend issue can receive a comment. (evidence: skills/bootstrap-project/scripts/render.mjs:460; .plans/20261129-085803-pipeline-finish-step.md:187 and :193)
5. Align the missing-policy fallback with the decision sheet's Needs you safe default and prevent policy actions without a policy. (evidence: .plans/20261129-085803-pipeline-finish-step.md:148; .plans/20261129-085801-hands-off-decision-policy.md:213)

SHOULD FIX:
1. Add explicit interruption and resume scenarios to the first-run verification because the planned tests inspect rendered skill text. (evidence: .plans/20261129-085803-pipeline-finish-step.md:203)
2. Recheck the merged prerequisite implementations and their wiring before implementation. (evidence: .plans/20261129-085803-pipeline-finish-step.md:29)

ADD THESE EDGE CASES:
- A crash during an individual fix, after issue creation, and immediately after a merge.
- A decision-sheet project without tickets encounters an existing backend issue and must read its comments before posting.

Do not change anything the validation did not flag.
```