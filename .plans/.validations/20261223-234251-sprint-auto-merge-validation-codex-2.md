## Plan validation (codex): 20261223-234251-sprint-auto-merge.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Merge guard] The branch merge call is conditioned on a commit and destination branch, but not on the PR remaining ready, approved, green, open, or based on that branch after the second read. A PR can change while the request is in flight, and the planned call can still merge the previously checked commit. The current PR merge path at least supplies a head-match condition. The behavior of GitHub branch rules for this call was not verified within this read-only review. — `.plans/20261223-234251-sprint-auto-merge.md:155`; `apps/dashboard/features/pr/routes.mjs:410` — Define a merge mechanism that enforces the required PR conditions at the action, or hold for the owner when those conditions cannot be enforced. Verify branch-rule behavior before relying on it.
- [Security] The plan acts on PR body text and decision-sheet markers without checking the PR author’s association. Checking that the head is in the project repo does not establish who wrote the PR body. Project rules require an author-association check before acting on GitHub text or markers. — `.plans/20261223-234251-sprint-auto-merge.md:144`; `apps/dashboard/AGENTS.md:54`; `apps/dashboard/routes/gh-lists.mjs:69` — Read and validate the PR author’s association against `MEMBER_ASSOCIATIONS`; hold when it is absent or untrusted, and test that case.
- [Question freshness] A ticket read only has to be newer than the run report. The watcher normally refreshes question data every five ticks, so an open question added after that cached read can be missed when the merge runs. — `.plans/20261223-234251-sprint-auto-merge.md:143`; `apps/dashboard/features/watcher/watcher.mjs:12`; `apps/dashboard/routes/gh-lists.mjs:269` — Require a successful fresh read of every relevant ticket and its question replies immediately before the final merge decision, then rerun the question hold. Hold on incomplete or failed reads.
- [Retry and owner intent] On any failed `gh pr ready` answer, the plan removes `readied`. A timeout can follow a successful ready action; if the owner then changes the PR back to draft before the next read, the dashboard sees no marker and marks it ready again. — `.plans/20261223-234251-sprint-auto-merge.md:154`; `apps/dashboard/features/sprints/po-review-sync.mjs:147` — Preserve an explicit uncertain outcome for ambiguous failures and do not automatically repeat the ready action until its outcome is safely resolved. Test a lost answer followed by an owner re-draft.
- [State cleanup] The plan removes records for PRs that appear no longer open before checking `prsKnown()`. A failed read retains the previous PR list, so an unknown or stale list can discard the `readied` or `merged` marker that prevents repeated actions. — `.plans/20261223-234251-sprint-auto-merge.md:151`; `.plans/20261223-234251-sprint-auto-merge.md:152`; `apps/dashboard/routes/gh-lists.mjs:80` — Check list freshness before pruning, retain records when the state is unknown, and require a conclusive closed or merged state. Test failed and stale lists.
- [Sprint lifecycle] The cleanup that removes an ended sprint’s setting runs only inside `if (st)`. When the last active sprint ends and no issue needs closing, the watcher need not build `st`, so the setting can remain indefinitely. — `.plans/20261223-234251-sprint-auto-merge.md:151`; `.plans/20261223-234251-sprint-auto-merge.md:159`; `apps/dashboard/features/sprints/routes.mjs:682`; `apps/dashboard/features/watcher/watcher.mjs:751` — Run setting cleanup independently of plan state, including when `st` is null, and test ending the only live sprint.
- [Final state check] The final sprint reread checks only that the sprint is active and has a branch. If its file gains errors during the PR reads, it can still pass that final check even though the candidate rule rejects sprints with errors. — `.plans/20261223-234251-sprint-auto-merge.md:141`; `.plans/20261223-234251-sprint-auto-merge.md:155`; `apps/dashboard/features/sprints/routes.mjs:138` — Recheck the complete sprint eligibility, including file errors and the project base, immediately before the action; test a file error introduced during the read.

### Non-blocking concerns

- [Ready action] The final setting, pause, sprint and lock checks are specified for the merge but not for `gh pr ready`. Recheck them before marking a draft ready, so a change made during the PR read takes effect before that side effect. — `.plans/20261223-234251-sprint-auto-merge.md:153`
- [External behavior] The claim that a branch merge causes GitHub to mark the PR merged is not verified by repository code. The planned fake cannot establish it. Verify it in an isolated GitHub test before enabling the feature for a real sprint, including the case where the PR head or base changes. — `.plans/20261223-234251-sprint-auto-merge.md:220`

### Edge cases the plan should address

- A setting switches off or Pause all starts while a draft PR is being read.
- A PR head, base, draft state, review or check changes after the last PR read but before the merge is applied.
- A question is added after the cached ticket read.
- A ready request succeeds but its response is lost, followed by the owner putting the PR back in draft.
- The final active sprint ends while no other sprint requires a state build.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261223-234251-sprint-auto-merge.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define a merge mechanism that enforces the required PR conditions when the action is applied, or holds for the owner when they cannot be enforced. Verify the branch-rule behavior of the proposed API before relying on it. The planned branch merge is not conditional on the PR still being ready, green, approved, open and based on the sprint branch after the last read. (evidence: .plans/20261223-234251-sprint-auto-merge.md:155; apps/dashboard/features/pr/routes.mjs:410)
2. Read and validate the PR author’s association against MEMBER_ASSOCIATIONS before acting on its body or decision-sheet markers. Hold on missing or untrusted association and add a test. (evidence: .plans/20261223-234251-sprint-auto-merge.md:144; apps/dashboard/AGENTS.md:54; apps/dashboard/routes/gh-lists.mjs:69)
3. Require a successful fresh read of every relevant ticket and its question replies immediately before the final merge decision, then rerun the question hold. Hold on incomplete or failed reads; a cache newer than the report can still miss a later question. (evidence: .plans/20261223-234251-sprint-auto-merge.md:143; apps/dashboard/features/watcher/watcher.mjs:12; apps/dashboard/routes/gh-lists.mjs:269)
4. Preserve an explicit uncertain outcome after an ambiguous gh pr ready failure. Do not automatically repeat the action until its outcome is safely resolved. Test a lost answer followed by the owner putting the PR back in draft. (evidence: .plans/20261223-234251-sprint-auto-merge.md:154; apps/dashboard/features/sprints/po-review-sync.mjs:147)
5. Check PR-list freshness before pruning records, retain records when state is unknown, and prune only on a conclusive closed or merged state. Test failed and stale lists. (evidence: .plans/20261223-234251-sprint-auto-merge.md:151; .plans/20261223-234251-sprint-auto-merge.md:152; apps/dashboard/routes/gh-lists.mjs:80)
6. Run ended-sprint setting cleanup even when st is null. Test ending the only live sprint, when no issue needs closing. (evidence: .plans/20261223-234251-sprint-auto-merge.md:151; .plans/20261223-234251-sprint-auto-merge.md:159; apps/dashboard/features/sprints/routes.mjs:682; apps/dashboard/features/watcher/watcher.mjs:751)
7. Recheck complete sprint eligibility, including file errors and the project base, immediately before the merge action. Test a sprint file gaining an error during the PR read. (evidence: .plans/20261223-234251-sprint-auto-merge.md:141; .plans/20261223-234251-sprint-auto-merge.md:155; apps/dashboard/features/sprints/routes.mjs:138)

SHOULD FIX:
1. Recheck the setting, Pause all, sprint eligibility and watcher lock immediately before gh pr ready, and test a change during the PR read. (evidence: .plans/20261223-234251-sprint-auto-merge.md:153)
2. Verify in an isolated GitHub test whether the branch merge marks the PR merged, including changed-head and changed-base cases, before enabling the feature for a real sprint. (evidence: .plans/20261223-234251-sprint-auto-merge.md:220)

ADD THESE EDGE CASES:
- The setting switches off or Pause all starts while a draft PR is being read.
- The PR head, base, draft state, review or check changes after the last read but before the merge is applied.
- A question is added after the cached ticket read.
- A ready request succeeds but its response is lost, followed by an owner re-draft.
- The last active sprint ends while no other sprint requires a state build.

Do not change anything the validation did not flag.
```