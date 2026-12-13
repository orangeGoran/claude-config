## Plan validation (codex): 20261213-123701-branch-suite-runner.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decision] The plan removes the one-hour wait after a red branch changes, although the parent’s trigger requires both a changed tip and at least one hour since the last run — `.plans/20261213-123701-branch-suite-runner.md:27`, `.plans/20261213-123700-batched-full-suite-parent.md:15` — This changes an owner decision. Ask the owner or retain the parent’s trigger.
- [Data safety] The suite worktree name is neither collision-free nor reserved: replacing `/` with `-` can map two branches to one path, and `worktreeOf()` can return an existing plan or legacy worktree. Checking only the Git common directory does not establish ownership before `checkout -f` — `.plans/20261213-123701-branch-suite-runner.md:126`, `.plans/20261213-123701-branch-suite-runner.md:134`, `apps/dashboard/routes/project-runs.mjs:41` — A run can overwrite another worktree’s checkout. Use collision-resistant names and verify explicit suite-worktree ownership before changing an existing tree.
- [Failure classification] The proposed Node parser treats every `test at <file>:<line>:<col>` location as a test file, but that location can be a source file. The existing suite-mark code normalizes and checks paths against repository unit-test files — `.plans/20261213-123701-branch-suite-runner.md:128`, `.claude/scripts/suite-mark.mjs:551` — A passing rerun of an unrelated source path can mark a failing suite flaky. Resolve failures to actual test files, validate them, and keep the result red when they cannot be resolved.
- [Process lifecycle] Killing only the suite runner’s process group does not guarantee that the test processes stop: `check-slot.mjs` starts its test shell in a separate detached process group and has its own signal and drain handling — `.plans/20261213-123701-branch-suite-runner.md:132`, `.claude/scripts/check-slot.mjs:816` — A timeout or dashboard shutdown can leave tests running or overlap a retry. Specify graceful wrapper termination, escalation and recovery, with tests for descendant processes and tickets.
- [Incomplete run-now contract] A different active job queues a request in a single slot, but the API defines neither a queued response nor what happens when another request arrives; it also promises `started: true` — `.plans/20261213-123701-branch-suite-runner.md:59`, `.plans/20261213-123701-branch-suite-runner.md:137` — Requests can be lost or reported as started when they are only queued. Define bounded queue, deduplication, full-queue and response semantics and test concurrent requests.
- [Endpoint tests] The end-to-end test covers the watcher’s successful path but omits the new endpoints’ validation, access-denial and not-found cases — `.plans/20261213-123701-branch-suite-runner.md:171`, `.plans/20261213-123701-branch-suite-runner.md:181` — The required endpoint access behavior is not proved through the server. Add applicable success, bad-input, denied-origin and unknown-resource cases for both routes.

### Non-blocking concerns

- [Output] `suiteCounts()` only recognizes `ℹ` summaries; the repository also handles TAP `# tests` summaries — `.plans/20261213-123701-branch-suite-runner.md:129`, `test/test-cost.test.mjs:19` — Support the output formats expected from the configured commands, including sharded output.
- [Notifications] The plan sends another red notification when the failed-file list changes, while the parent describes one notification when a branch turns red or green again — `.plans/20261213-123701-branch-suite-runner.md:131`, `.plans/20261213-123700-batched-full-suite-parent.md:26` — Align the behavior with the parent or clarify it with the owner.

### Edge cases the plan should address

- A stopped run whose tip changes before the hour passes: the stated immediate retry and the specified `dueBranch()` order disagree.
- A dashboard restart or watcher-lock transfer during a run: reconcile the saved in-progress state and any surviving child before starting another job.
- A removed and recreated suite worktree with an unchanged install key: do not skip installation when its installed files are absent.
- A full run with several failed files where only some pass individually: preserve the files that remain failing.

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
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-123701-branch-suite-runner.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Retain the parent’s one-hour trigger after a red branch changes, or ask the owner to approve the exception. (evidence: .plans/20261213-123701-branch-suite-runner.md:27; .plans/20261213-123700-batched-full-suite-parent.md:15)
2. Use collision-resistant suite-worktree names and verify explicit suite-worktree ownership before changing an existing checkout; a matching Git common directory alone is insufficient. (evidence: .plans/20261213-123701-branch-suite-runner.md:126; .plans/20261213-123701-branch-suite-runner.md:134; apps/dashboard/routes/project-runs.mjs:41)
3. Resolve failure locations to verified repository test files before rerunning them, and retain red when resolution fails. (evidence: .plans/20261213-123701-branch-suite-runner.md:128; .claude/scripts/suite-mark.mjs:551)
4. Specify termination and recovery of the check-slot wrapper, its detached test groups and tickets on timeout, shutdown and lock transfer; test those cases. (evidence: .plans/20261213-123701-branch-suite-runner.md:132; .claude/scripts/check-slot.mjs:816)
5. Define queued, duplicate and full-queue behavior and corresponding API responses for concurrent Run now requests; test them. (evidence: .plans/20261213-123701-branch-suite-runner.md:59; .plans/20261213-123701-branch-suite-runner.md:137)
6. Add server-level success, bad-input, denied-origin and unknown-resource tests applicable to both new endpoints. (evidence: .plans/20261213-123701-branch-suite-runner.md:171; .plans/20261213-123701-branch-suite-runner.md:181)

SHOULD FIX:
1. Handle expected TAP and sharded test summaries when calculating counts. (evidence: .plans/20261213-123701-branch-suite-runner.md:129; test/test-cost.test.mjs:19)
2. Align repeat red notifications with the parent’s transition-only description, or clarify the behavior with the owner. (evidence: .plans/20261213-123701-branch-suite-runner.md:131; .plans/20261213-123700-batched-full-suite-parent.md:26)

ADD THESE EDGE CASES:
- A stopped run whose tip changes before the hour passes.
- Dashboard restart or watcher-lock transfer during a run.
- A recreated worktree with an unchanged install key but no installed files.
- Several failed files where only some pass on rerun.

Do not change anything the validation did not flag.
```