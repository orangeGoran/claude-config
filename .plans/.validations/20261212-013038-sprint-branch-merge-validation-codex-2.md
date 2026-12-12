## Plan validation (codex): 20261212-013038-sprint-branch-merge.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Result handling] Step 3 classifies every result other than a conflict as `stopped`, including `pushed` and `up-to-date` — [.plans/20261212-013038-sprint-branch-merge.md:211](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:211) — successful merges would produce stop events and never clear the saved problem. Preserve both success results and test them.
- [Concurrency and data safety] The plan permits two dashboards to run the script in the same worktree after a watcher-lock swap and assumes a Git lock protects it — [.plans/20261212-013038-sprint-branch-merge.md:83](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:83), [merge-parent.mjs:267](/Users/gorantubic/Workspace/claude-config/skills/merge-parent/merge-parent.mjs:267) — Git locks individual operations, while either server can see `MERGE_HEAD` and abort the other server’s merge. Add cross-process ownership of the entire worktree operation, including cleanup, and test lock transfer.
- [Timeout and cleanup] The timeout kills the Node child, but the script runs Git and other commands in separate child processes — [.plans/20261212-013038-sprint-branch-merge.md:207](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:207), [merge-parent.mjs:23](/Users/gorantubic/Workspace/claude-config/skills/merge-parent/merge-parent.mjs:23) — a descendant can keep changing the worktree or pushing while the server aborts the merge or starts another run. Ensure the whole process tree has stopped before cleanup and releasing ownership; cover a timeout during a Git operation.
- [Scheduling] A successful result is stored per repo, but the `differs` decision compares it with a last merge try that is also stored per repo — [.plans/20261212-013038-sprint-branch-merge.md:120](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:120), [.plans/20261212-013038-sprint-branch-merge.md:228](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:228) — a later plan or a changed base blob can inherit an earlier success and be held indefinitely without the merge it needs. Associate the attempt and result with the observed plan and base/sprint revisions, and retry when those observations change.
- [Watcher integration] `mergeTick` clears *every* wait entry, but it is called once per group after project checks — [.plans/20261212-013038-sprint-branch-merge.md:231](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:231), [watcher.mjs:419](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher.mjs:419) — displayed hold reasons can be erased after they are computed, and one group can erase another’s reasons. Refresh the map once at the correct point in the tick, or replace entries by group after its checks; test multiple groups and the resulting page state.
- [Git rules] The proposed background status check does not specify `--no-optional-locks` — [.plans/20261212-013038-sprint-branch-merge.md:206](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:206), [apps/dashboard/AGENTS.md:33](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:33) — it can take the index lock while the owner works in the sprint worktree. Require the no-optional-locks form and verify the actual Git wrapper used.

### Non-blocking concerns

- [Verification] The plan’s 3d-1 and 3d-2 interfaces are not yet present in the current tree. The plan calls for matching them after those dependencies merge, but their final signatures and integration cannot yet be verified — [.plans/20261212-013038-sprint-branch-merge.md:31](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:31). Recheck them against the merged code before implementation.

### Edge cases the plan should address

- A merge reports success, then a different plan is added or an existing plan changes on the base branch.
- The watcher lock changes hands while the first dashboard is inside Git, including while it is cleaning up after a timeout.
- Two groups have waiting plans in the same tick; both hold reasons must remain visible.
- An abort fails: preserve exclusive ownership until the worktree’s state is known, and report that it is not clean.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-013038-sprint-branch-merge.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve `pushed` and `up-to-date` as successful script results in step 3, clear noted problems on success, and test both results. The current result rule turns both into `stopped` (evidence: .plans/20261212-013038-sprint-branch-merge.md:211).
2. Add cross-process exclusive ownership for the entire sprint-worktree operation, including cleanup, and test a watcher-lock transfer. Git's individual operation locks cannot prevent another dashboard from aborting an active merge (evidence: .plans/20261212-013038-sprint-branch-merge.md:83; skills/merge-parent/merge-parent.mjs:267).
3. Ensure the script and all its descendants have stopped before cleanup and before releasing worktree ownership; test a timeout during a Git operation (evidence: .plans/20261212-013038-sprint-branch-merge.md:207; skills/merge-parent/merge-parent.mjs:23).
4. Associate each plan merge attempt and its successful result with the observed plan and base/sprint revisions. A new plan or changed revision must trigger a new attempt rather than inherit a stale per-repo success (evidence: .plans/20261212-013038-sprint-branch-merge.md:120; .plans/20261212-013038-sprint-branch-merge.md:228).
5. Refresh the wait-reason map at the correct tick boundary, or replace it by group after checks, so later group ticks do not erase computed reasons. Add a multiple-group test that checks the displayed reasons (evidence: .plans/20261212-013038-sprint-branch-merge.md:231; apps/dashboard/features/watcher/watcher.mjs:419).
6. Require the background status check to run with `--no-optional-locks`, and verify that the chosen Git wrapper applies it (evidence: .plans/20261212-013038-sprint-branch-merge.md:206; apps/dashboard/AGENTS.md:33).

SHOULD FIX:
1. Recheck the 3d-1 and 3d-2 interfaces against their merged implementations before implementation; their final signatures cannot yet be verified in the current tree (evidence: .plans/20261212-013038-sprint-branch-merge.md:31).

ADD THESE EDGE CASES:
- A successful merge is followed by a new plan or a changed plan blob on the base branch.
- The watcher lock changes hands while Git or timeout cleanup is still running.
- Two groups have waiting plans in the same tick and both reasons remain visible.
- An abort fails: keep exclusive ownership until the worktree state is known and report that it is not clean.

Do not change anything the validation did not flag.
```