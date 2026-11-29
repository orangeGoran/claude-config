## Plan validation (codex): 20261129-085803-pipeline-finish-step.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Recovery] A resumed finish run stops on any uncommitted file before checking whether a merge is in progress. The referenced ship step deliberately leaves hard conflicts unresolved for a later run, so the finish step cannot resume that state — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:110`, `.plans/20261129-085803-pipeline-finish-step.md:126` — check `MERGE_HEAD` first and resume the existing merge using the ship preflight rules.
- [Duplicate side effects] The recovery rules cover issue creation and PO comments, but not a comment posted to an existing matching issue or the new evidence comments. A crash after either post and before the part completes can post the same comment again — `.plans/20261129-085803-pipeline-finish-step.md:127`, `.plans/20261129-085803-pipeline-finish-step.md:145`, `.plans/20261129-085803-pipeline-finish-step.md:163` — add durable per-comment markers and recovery reads, and stop on an inconclusive read rather than posting again.
- [Permissions] The duplicate-match path can comment even when tickets are disabled, but the existing `gh issue comment` run permission is added only when `hasTickets` is true. The plan adds no corresponding overlay permission — `skills/bootstrap-project/scripts/render.mjs:460`, `.plans/20261129-085803-pipeline-finish-step.md:163`, `.plans/20261129-085803-pipeline-finish-step.md:169` — provide the permission in the “to PR” overlay for that path and test the tickets-disabled configuration.
- [Routing] The first plan ticket can be `owner/repo#number`, but the PO comment, assignee command and recovery record specify only a number and omit the repository. They can address the wrong issue in the current repository — `docs/plans-dashboard.md:385`, `.plans/20261129-085803-pipeline-finish-step.md:138` — preserve the full ticket repository and use it for every write and recovery read.
- [Parent contract] When the backend policy value is empty, the plan falls back to the diet 2 routing rules, whereas the parent says an empty policy value falls back to writing the action in the PR body — `.plans/20261127-233245-hands-off-pipeline-parent.md:91`, `.plans/20261129-085803-pipeline-finish-step.md:162` — define the empty-value fallback in accordance with the parent and prevent an unintended issue write.
- [Reference integration] Part 3 follows ship Step 3, which can create a follow-up commit when checks modify tracked files, but the pipeline authorization permits only the fix and merge commits. The checks also define a distinct stop when they modify an unchanged tree, which the plan’s stop-state description omits — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:137`, `.plans/20261129-085803-pipeline-finish-step.md:143`, `.plans/20261129-085803-pipeline-finish-step.md:157` — specify the authorization and stop behavior for all Step 3 outcomes.
- [Recovery] PO recovery treats “no matching comment” as permission to post without defining what happens when the comments read fails or is incomplete. That can duplicate a successful post after a crash — `.plans/20261129-085803-pipeline-finish-step.md:52`, `.plans/20261129-085803-pipeline-finish-step.md:138` — require a successful, complete read before concluding the marker is absent; otherwise record a recoverable failure.
- [Data safety] Part 4 reconstructs the entire live PR body and explicitly preserves only the defects block. The reference replaces only the decision-sheet block to keep other owner edits; rebuilding the whole body can discard them — `skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:117`, `.plans/20261129-085803-pipeline-finish-step.md:149` — define bounded replacement of generated blocks and preservation of other live body content.

### Non-blocking concerns

- [References] The named plan `.plans/20261129-085801-hands-off-decision-policy.md` is absent in this checkout. Its fields and sheet behavior cannot yet be verified; verify the merged dependency before implementation — `.plans/20261129-085803-pipeline-finish-step.md:31`.
- [Reference description] The plan says it adds no reviewer run, but `/test-review --fix --focus` dispatches a reviewer agent. Clarify the intended distinction from the capped code-review loop — `skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:26`, `.plans/20261129-085803-pipeline-finish-step.md:130`.
- [Verification] The proposed tests primarily assert rendered text, so they do not establish that the recovery and write sequences behave correctly. The plan acknowledges this harness limit; add coverage for the revised failure paths where feasible — `.plans/20261129-085803-pipeline-finish-step.md:201`.

### Edge cases the plan should address

- A crash after a comment succeeds but before its URL is recorded, including a failed or incomplete recovery read.
- A resumed merge with unresolved conflicts and a check that modifies tracked files.
- A first ticket in another repository, and a project with tickets disabled but an existing backend issue match.
- Missing backend policy values and owner edits outside generated PR-body blocks.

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
1. Check MERGE_HEAD before the clean-worktree guard and resume an existing conflicted merge using the ship preflight rules. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:110; .plans/20261129-085803-pipeline-finish-step.md:126)
2. Add durable per-comment markers and recovery reads for comments on existing matching issues and post-merge evidence comments. On an inconclusive read, stop or record a recoverable failure instead of posting again. (evidence: .plans/20261129-085803-pipeline-finish-step.md:127; .plans/20261129-085803-pipeline-finish-step.md:145; .plans/20261129-085803-pipeline-finish-step.md:163)
3. Add the necessary to-PR overlay permission for duplicate-match comments when tickets are disabled, and test that configuration. (evidence: skills/bootstrap-project/scripts/render.mjs:460; .plans/20261129-085803-pipeline-finish-step.md:163; .plans/20261129-085803-pipeline-finish-step.md:169)
4. Preserve the repository of the first plan ticket and use it in PO comment, assignee and recovery operations. (evidence: docs/plans-dashboard.md:385; .plans/20261129-085803-pipeline-finish-step.md:138)
5. Make empty backend policy values fall back to the PR body as the parent specifies, rather than routing an unintended issue through diet 2. (evidence: .plans/20261127-233245-hands-off-pipeline-parent.md:91; .plans/20261129-085803-pipeline-finish-step.md:162)
6. Specify authorization for the check-generated follow-up commit and the stop behavior when a check changes an unchanged tree. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:137; .plans/20261129-085803-pipeline-finish-step.md:143; .plans/20261129-085803-pipeline-finish-step.md:157)
7. Require a successful, complete PO-comment recovery read before treating the marker as absent; record a recoverable failure when the read fails or is incomplete. (evidence: .plans/20261129-085803-pipeline-finish-step.md:52; .plans/20261129-085803-pipeline-finish-step.md:138)
8. Replace bounded generated blocks in the live PR body and preserve owner content outside them. (evidence: skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:117; .plans/20261129-085803-pipeline-finish-step.md:149)

SHOULD FIX:
1. Verify the policy fields and sheet behavior against the merged dependency before implementation; the named plan is absent in this checkout. (evidence: .plans/20261129-085803-pipeline-finish-step.md:31)
2. Clarify that test-review dispatches a reviewer agent while the capped code-review loop is unchanged. (evidence: skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:26; .plans/20261129-085803-pipeline-finish-step.md:130)
3. Add feasible coverage for the revised recovery and failure paths beyond rendered-text assertions. (evidence: .plans/20261129-085803-pipeline-finish-step.md:201)

ADD THESE EDGE CASES:
- A crash after a comment succeeds but before its URL is recorded, including a failed or incomplete recovery read.
- A resumed merge with unresolved conflicts and a check that modifies tracked files.
- A first ticket in another repository, and tickets disabled with an existing backend issue match.
- Missing backend policy values and owner edits outside generated PR-body blocks.

Do not change anything the validation did not flag.
```