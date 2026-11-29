## Plan validation (codex): 20261129-085804-keep-auto-prs-updated.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Completeness and retries] The plan selects candidates from `refreshPrList()` and drops queued entries absent from that cache, but the list contains only the newest 200 PRs and retains stale data after a failed refresh — [server.mjs:1628](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1628), [server.mjs:1654](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1654), [plan:160](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:160) — an older open PR can be missed or removed from the queue, and stale state can authorize an update. Fetch a complete, successful list of open PRs and retain queued work when the list cannot be verified; test pagination and API failure.

- [Crash recovery] The plan saves the merged PR state before it queues the follow-up work — [server.mjs:2169](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2169), [plan:162](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:162) — a crash between those saves consumes the merge event permanently, so its PR updates never run. Persist the queue and the observed PR state together before the pull or other side effects, and test recovery at that boundary.

- [Concurrency] The proposed busy check awaits `pipelineLive()` before acquiring `localLocks`, and the plan does not make pipeline launch honor that lock — [plan:143](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:143), [plan:160](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:160), [server.mjs:3632](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3632) — a chat, local action or launch can start between the check and the update, or a launch can start while the update holds the lock. Acquire the lock before asynchronous checks, make launch paths respect it, recheck activity under the lock, and test concurrent starts.

- [Version and merge correctness] The plan writes the resolved version-conflict files but stages them only among “files that changed” after the version comparison — [plan:153](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:153), [plan:155](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:155) — a resolved lockfile can remain unmerged when its chosen contents already have the target version, causing the commit to fail. Explicitly stage every resolved conflict file, verify no unmerged entries remain, and test that case.

- [Git integration] The plan reads merge inputs from `origin/<base>` and `origin/<branch>` after fetching named branches without explicitly updating those remote-tracking refs — [plan:146](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:146), [plan:150](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:150) — repositories with custom fetch refspecs can use stale or missing refs. Fetch into explicit refs or use verified fetched commit IDs throughout, and test a restricted fetch configuration.

### Non-blocking concerns

- [Verification] The plan says the real GitHub squash merge is equivalent to the test’s `--no-ff` merge, but those histories have different ancestry — [plan:190](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:190), [plan:205](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:205). Add a squash-merge chain test; the equivalence is not verified by the proposed test.

- [Recovery] A stopped update can arise from a Git error or invalid version as well as a conflict, yet every notification directs the owner to **Fix conflicts** — [plan:40](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:40), [plan:164](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:164). Give actionable guidance appropriate to each stop reason.

### Edge cases the plan should address

- A PR is closed, retargeted, or its head changes while an update is in progress — revalidate the target before pushing and handle a refusal without losing work.
- A watcher restart occurs after a push succeeds but before the queue result is saved — define the resulting event and notification behavior.
- A merge conflict is a deletion, rename, binary file, or otherwise has no readable conflict-marker file — stop safely and report the affected paths.
- The base has no version or malformed JSON while the PR has a version — distinguish missing and invalid inputs and define the stop behavior.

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
Update the plan at .plans/20261129-085804-keep-auto-prs-updated.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fetch a complete, successfully verified list of open PRs before selecting or dropping queue entries. Retain queued work on API failure, and test pagination and failed refreshes. The existing cache covers only the newest 200 PRs and retains stale data after failures (evidence: apps/dashboard/server.mjs:1628, apps/dashboard/server.mjs:1654, .plans/20261129-085804-keep-auto-prs-updated.md:160).
2. Persist the merge observation and its update queue together before the pull or other side effects. Add a recovery test for a crash at that boundary (evidence: apps/dashboard/server.mjs:2169, .plans/20261129-085804-keep-auto-prs-updated.md:162).
3. Acquire the per-plan lock before asynchronous busy checks, recheck activity under it, and make pipeline launch paths honor the lock. Test concurrent launches, chats and local actions (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:143, .plans/20261129-085804-keep-auto-prs-updated.md:160, apps/dashboard/server.mjs:3632).
4. Stage every resolved conflict file explicitly and verify that no unmerged entries remain before committing. Test a resolved lockfile whose selected contents already have the target version (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:153, .plans/20261129-085804-keep-auto-prs-updated.md:155).
5. Fetch base and branch into explicit refs or use verified fetched commit IDs throughout the update. Test a repository with a restricted fetch refspec (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:146, .plans/20261129-085804-keep-auto-prs-updated.md:150).

SHOULD FIX:
1. Add a squash-merge chain test instead of assuming the no-fast-forward merge fixture has equivalent ancestry (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:190, .plans/20261129-085804-keep-auto-prs-updated.md:205).
2. Give stop notifications guidance suited to the actual failure, including Git errors and invalid versions (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:40, .plans/20261129-085804-keep-auto-prs-updated.md:164).

ADD THESE EDGE CASES:
- The PR closes, changes base, or changes head while an update is running.
- The watcher restarts after a successful push but before saving the queue result.
- A conflict is a deletion, rename, binary file, or has no readable conflict-marker file.
- The base has no version or malformed JSON while the PR has a version.

Do not change anything the validation did not flag.
```