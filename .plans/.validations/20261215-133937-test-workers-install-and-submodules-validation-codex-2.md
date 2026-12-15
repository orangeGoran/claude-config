## Plan validation (codex): 20261215-133937-test-workers-install-and-submodules.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Crash recovery] Recovery removes a busy folder before calculating the next folder number. If it was the highest-numbered folder, the next job can recreate the same path while a child from the crashed worker is still writing there. The proposed test checks that the old folder disappears, but does not check that its path is never reused. — [plan:50](/Users/gorantubic/Workspace/claude-config/.plans/20261215-133937-test-workers-install-and-submodules.md:50), [plan:128](/Users/gorantubic/Workspace/claude-config/.plans/20261215-133937-test-workers-install-and-submodules.md:128) — Keep a durable, monotonic folder number or quarantine the old path, and test a surviving child across recovery.
- [Timeout handling] `runStep()` returns only an exit code, and the install and submodule steps treat exit code 0 as success. A timed-out process that handles SIGTERM and exits 0 can therefore leave a partial setup marked as successful. The reference runner returns `timedOut` separately and kills the group when a timed-out leader exits. — [plan:124](/Users/gorantubic/Workspace/claude-config/.plans/20261215-133937-test-workers-install-and-submodules.md:124), [plan:127](/Users/gorantubic/Workspace/claude-config/.plans/20261215-133937-test-workers-install-and-submodules.md:127), [branch-suite.mjs:49](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-line/branch-suite.mjs:49) — Return and check a timeout flag, preserve group cleanup after leader exit, and test a process that exits 0 on SIGTERM.
- [Crash recovery] The plan writes the busy marker **after** `git worktree add`. A crash between those operations leaves an apparently valid, unmarked worktree that recovery adds to the free list, even though the interrupted git child may still be active. — [plan:125](/Users/gorantubic/Workspace/claude-config/.plans/20261215-133937-test-workers-install-and-submodules.md:125), [plan:128](/Users/gorantubic/Workspace/claude-config/.plans/20261215-133937-test-workers-install-and-submodules.md:128) — Persist the claim before starting worktree creation and test interruption in that window.

### Non-blocking concerns

- [Verification] The real private-repository and `gh` integration cannot be verified by this read-only review or the proposed isolated tests. The plan includes an owner-run check after merge. — [plan:169](/Users/gorantubic/Workspace/claude-config/.plans/20261215-133937-test-workers-install-and-submodules.md:169), [plan:190](/Users/gorantubic/Workspace/claude-config/.plans/20261215-133937-test-workers-install-and-submodules.md:190)
- [Quoting] The helper instruction mentions quoting `ghPath` when it contains spaces, but shell metacharacters and quotes also need safe handling. — [plan:122](/Users/gorantubic/Workspace/claude-config/.plans/20261215-133937-test-workers-install-and-submodules.md:122) — Specify shell-safe quoting for every path and test a path containing a quote or metacharacter.

### Edge cases the plan should address

- A crashed worker leaves a live child writing to its old folder while a new job starts — the new job must receive a different path.
- A setup process handles SIGTERM and exits successfully while its descendants remain alive — timeout must still fail setup and drain the group.
- The worker crashes during worktree creation, before creation completes — recovery must recognize the folder as unsafe.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261215-133937-test-workers-install-and-submodules.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep folder numbers durable and monotonic across recovery, or quarantine removed busy paths, so a surviving child cannot write into a newly allocated job folder. Add a recovery test with a surviving child. (evidence: .plans/20261215-133937-test-workers-install-and-submodules.md:50, :128)
2. Make runStep report timeout separately from exit code; make each setup step fail on timeout even if the child exits 0, and kill remaining process-group members when a timed-out leader exits. Test that case. (evidence: .plans/20261215-133937-test-workers-install-and-submodules.md:124, :127; apps/dashboard/features/test-line/branch-suite.mjs:49)
3. Persist the busy claim before starting worktree creation, and test recovery from a crash during creation. (evidence: .plans/20261215-133937-test-workers-install-and-submodules.md:125, :128)

SHOULD FIX:
1. Specify shell-safe quoting of the gh executable path for spaces, quotes and shell metacharacters, and test such a path. (evidence: .plans/20261215-133937-test-workers-install-and-submodules.md:122)

ADD THESE EDGE CASES:
- A child survives a worker crash and continues writing while the next job starts.
- A timed-out setup process exits 0 on SIGTERM while descendants remain alive.
- A crash occurs during worktree creation before the worktree is complete.

Do not change anything the validation did not flag.
```