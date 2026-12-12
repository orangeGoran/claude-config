## Plan validation (codex): 20261212-011209-long-sprint-branches.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Signatures] The branch-creation step requires distinguishing `git ls-remote` exit code 2 from other failures, but `gitIn()` returns only `{ ok, out, err }` and discards the exit code — [plan:116](/Users/gorantubic/Workspace/claude-config/.plans/20261212-011209-long-sprint-branches.md:116), [worktrees.mjs:125](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/worktrees.mjs:125) — the proposed handler cannot reliably distinguish a missing branch from a remote error. Specify a Git helper that exposes the exit code and its wiring and tests.
- [Concurrency] The remote existence check and ordinary push are separate operations. Another client can create the branch after the check; if its commit is an ancestor of the proposed SHA, the ordinary push can advance that branch — [plan:116](/Users/gorantubic/Workspace/claude-config/.plans/20261212-011209-long-sprint-branches.md:116) — this breaks the promise that an existing branch is untouched. Require an atomic create-only push, handle a concurrent creation as an existing branch or a fixed failure, and test that race.
- [Documentation] The planned documentation edits do not remove the existing statement that all sprints run on the base branch — [plan:125](/Users/gorantubic/Workspace/claude-config/.plans/20261212-011209-long-sprint-branches.md:125), [plans-dashboard.md](/Users/gorantubic/Workspace/claude-config/docs/plans-dashboard.md) — the shipped documentation would contradict the new behavior and the current-state-only rule. Replace that statement as part of the Sprints edit.

### Non-blocking concerns

- [Verification] The plan depends on 3d-1, which has not yet merged — [plan:26](/Users/gorantubic/Workspace/claude-config/.plans/20261212-011209-long-sprint-branches.md:26). Recheck the Base parser and launch integration against its merged implementation before this plan runs.

### Edge cases the plan should address

- A remote branch is created between the existence check and the push — the request must not advance it.
- A remote lookup fails for a reason other than a missing branch — it must not be treated as permission to create one.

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
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-011209-long-sprint-branches.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify a Git helper that exposes the exit code, its wiring and tests, so the branch handler can distinguish a missing remote branch from a remote failure. The existing gitIn() returns only ok, out and err. (evidence: apps/dashboard/routes/worktrees.mjs:125; .plans/20261212-011209-long-sprint-branches.md:116)
2. Require an atomic create-only remote branch push, define the result when another client creates the branch concurrently, and add a race test proving that the existing branch is never advanced. (evidence: .plans/20261212-011209-long-sprint-branches.md:116)
3. Replace the existing “Sprints run on the base branch only” statement when updating the Sprints documentation. (evidence: docs/plans-dashboard.md; .plans/20261212-011209-long-sprint-branches.md:125)

SHOULD FIX:
1. Recheck the Base parser and launch integration against the merged 3d-1 implementation before this plan runs. (evidence: .plans/20261212-011209-long-sprint-branches.md:26)

ADD THESE EDGE CASES:
- A remote branch is created between the existence check and the push.
- The remote lookup fails for a reason other than a missing branch.

Do not change anything the validation did not flag.
```