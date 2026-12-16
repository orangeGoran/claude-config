## Plan validation (codex): 20261216-230333-stacked-prs-follow-parent.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The plan permits the PATCH when the child report’s Final base differs from the parent’s base, leaving the report unchanged afterward. That can move a sprint child to the wrong branch and carry the parent’s code there — [.plans/20261216-230333-stacked-prs-follow-parent.md:42](.plans/20261216-230333-stacked-prs-follow-parent.md#L42), [.plans/20261216-101615-stacked-plans-parent.md:32](.plans/20261216-101615-stacked-plans-parent.md#L32) — check the final base before moving; retain the entry and surface a failure when it differs.
- [Recovery] The already-moved path rewrites the report but does not specify queuing the final-base PR update. This also affects a crash after a successful PATCH but before the queue is saved — [.plans/20261216-230333-stacked-prs-follow-parent.md:41](.plans/20261216-230333-stacked-prs-follow-parent.md#L41), [.plans/20261216-230333-stacked-prs-follow-parent.md:42](.plans/20261216-230333-stacked-prs-follow-parent.md#L42) — verify the child is open on the expected final base and queue its update idempotently in both cases.
- [Multiple children] The closed-parent queue has one entry per parent branch, but C8 deletes that entry for each child before posting the comment. A crash after the first child loses the remaining children’s work — [.plans/20261216-230333-stacked-prs-follow-parent.md:39](.plans/20261216-230333-stacked-prs-follow-parent.md#L39), [.plans/20261216-230333-stacked-prs-follow-parent.md:43](.plans/20261216-230333-stacked-prs-follow-parent.md#L43) — persist progress per child and remove the parent entry only after all children are accounted for.
- [Fork isolation] `headMoves()` accepts any open PR with an `auto/` head, without checking its head repository. A fork PR with the same branch name can therefore queue updates of the project’s own stacked PRs — [.plans/20261216-230333-stacked-prs-follow-parent.md:37](.plans/20261216-230333-stacked-prs-follow-parent.md#L37), [apps/dashboard/AGENTS.md](apps/dashboard/AGENTS.md) — require a fresh same-repository check before queuing a parent-head update and test a matching fork branch.
- [Concurrent changes] The child list is filtered by its current base, but the plan does not require a fresh child read immediately before PATCH. An owner can move or close the child after the list read, and the watcher can overwrite that decision — [apps/dashboard/routes/gh-lists.mjs:51](apps/dashboard/routes/gh-lists.mjs#L51), [.plans/20261216-230333-stacked-prs-follow-parent.md:41](.plans/20261216-230333-stacked-prs-follow-parent.md#L41) — recheck the child’s state, base, head and repository immediately before the action, and define the remaining race and its recovery.
- [Verification command] `grep -n "stack-moved" docs/plans-dashboard.md` has an allow rule, but is not a command in the project’s Commands table or manifest — [.plans/20261216-230333-stacked-prs-follow-parent.md:175](.plans/20261216-230333-stacked-prs-follow-parent.md#L175), [AGENTS.md:137](AGENTS.md#L137) — replace it with an authorized verification command or add a project command through the prescribed configuration.

### Non-blocking concerns

- [Documentation] The hard-rules section says there is no change to `skills/`, while the affected files and steps change its contracts reference — [.plans/20261216-230333-stacked-prs-follow-parent.md:52](.plans/20261216-230333-stacked-prs-follow-parent.md#L52), [.plans/20261216-230333-stacked-prs-follow-parent.md:91](.plans/20261216-230333-stacked-prs-follow-parent.md#L91) — correct the statement.
- [Release note] The changelog rules require `changelog-validate.mjs --base origin/main`, but the plan does not include that check — [changelog.d/AGENTS.md](changelog.d/AGENTS.md) — add it to verification.
- [Reference consistency] C7 describes `movedReport(text, base)`, while step 2 specifies three arguments — [.plans/20261216-230333-stacked-prs-follow-parent.md:42](.plans/20261216-230333-stacked-prs-follow-parent.md#L42), [.plans/20261216-230333-stacked-prs-follow-parent.md:115](.plans/20261216-230333-stacked-prs-follow-parent.md#L115) — use the same signature throughout.
- [External behavior] The real GitHub PATCH and automatic base-move behavior remain unverified within this read-only review. The planned owner trial is needed to establish them.

### Edge cases the plan should address

- A parent has two or more children and the watcher stops between their comments or moves.
- The watcher stops after GitHub accepts PATCH but before the report or update queue is saved.
- The owner changes a child’s base or closes it while the watcher is processing its earlier list result.
- A fork PR uses the same `auto/` branch name as a project branch.
- A child’s final base differs from the parent’s current base.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-230333-stacked-prs-follow-parent.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Check the child report’s final base before PATCH. Do not move a child when it differs from the parent’s base; retain the work and surface a failure. Add a test. (evidence: .plans/20261216-230333-stacked-prs-follow-parent.md:42; .plans/20261216-101615-stacked-plans-parent.md:32)
2. For an already-moved child, including recovery after a crash following PATCH, verify that it is open on the expected final base and queue the final-base update idempotently. Add a recovery test. (evidence: .plans/20261216-230333-stacked-prs-follow-parent.md:41)
3. Persist closed-parent progress per child and remove the parent queue entry only after all children are accounted for. Test a crash between two children. (evidence: .plans/20261216-230333-stacked-prs-follow-parent.md:39; .plans/20261216-230333-stacked-prs-follow-parent.md:43)
4. Require a fresh same-repository check before a parent-head change queues updates, and test a fork PR with the same auto/ branch name. (evidence: .plans/20261216-230333-stacked-prs-follow-parent.md:37; apps/dashboard/AGENTS.md)
5. Recheck the child’s open state, base, head and repository immediately before PATCH; define recovery for a concurrent owner change and test it. (evidence: apps/dashboard/routes/gh-lists.mjs:51; .plans/20261216-230333-stacked-prs-follow-parent.md:41)
6. Replace the unregistered grep verification command with an authorized project command, or add a project command through the prescribed configuration. (evidence: .plans/20261216-230333-stacked-prs-follow-parent.md:175; AGENTS.md:137)

SHOULD FIX:
1. Correct the hard-rules statement that says skills/ is unchanged. (evidence: .plans/20261216-230333-stacked-prs-follow-parent.md:52; .plans/20261216-230333-stacked-prs-follow-parent.md:91)
2. Add the required changelog validation command. (evidence: changelog.d/AGENTS.md)
3. Make the movedReport signature consistent throughout the plan. (evidence: .plans/20261216-230333-stacked-prs-follow-parent.md:42; .plans/20261216-230333-stacked-prs-follow-parent.md:115)

ADD THESE EDGE CASES:
- Multiple children with a watcher crash between their actions.
- A crash after a successful PATCH and before the report or update queue is saved.
- An owner moving or closing the child during processing.
- A fork PR with the same auto/ branch name.
- A child final base that differs from the parent’s base.

Do not change anything the validation did not flag.
```