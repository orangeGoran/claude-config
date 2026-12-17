## Plan validation (codex): 20261217-125906-this-mac-in-worker-order.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Duplicate execution] The ahead-offer walk treats a `queued` response as a reason to run the part locally without cancelling the queue entry. An older dashboard ignores `ahead` and can return 202; its queued job can later be reserved and run while the local copy is running. The client maps 202 to `queued`, and the current book retains queued jobs until they are matched or cancelled. — [check-slot-remote.mjs:359](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:359), [book.mjs:420](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/book.mjs:420) — Cancel or otherwise resolve a queued ahead offer before local fallback, and test compatibility with an older coordinator.

- [Duplicate execution] On a pool error after a confirmed ahead job, step 11 cancels the job and immediately runs the part locally. `cancelJob()` ignores the response and network failures, while a confirmed job may already have been handed to a worker. Thus a failed cancellation can leave both copies running. — [check-slot-remote.mjs:398](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:398), [book.mjs:465](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/book.mjs:465) — Define a fallback that does not start a local copy until the remote outcome is known, or fail the run when cancellation cannot be established; test a cancellation failure after confirmation.

### Non-blocking concerns

- [Verification] The plan’s statement about current open pipeline issues was not verified: this review is limited to repository reads. A current issue-list read would establish whether that context remains accurate. — [plan:29](/Users/gorantubic/Workspace/claude-config/.plans/20261217-125906-this-mac-in-worker-order.md:29)

### Edge cases the plan should address

- An older coordinator returns 202 for an ahead offer and later matches the queued job.
- Cancellation fails or times out after a confirmed job has been handed to a worker.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261217-125906-this-mac-in-worker-order.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Handle a queued response to an ahead offer before running the part locally. An older coordinator can ignore the ahead key and retain a queued job that later runs; add a compatibility test. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:359; apps/dashboard/features/test-workers/book.mjs:420)
2. Change the pool-error fallback after a confirmed ahead job so it cannot start a local copy while the remote job may still run. Resolve the remote outcome before fallback or fail the run when cancellation cannot be established, and test cancellation failure after confirmation. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:398; apps/dashboard/features/test-workers/book.mjs:465)

SHOULD FIX:
1. Recheck the statement about open from-pipeline issues before relying on it; the read-only plan review could not verify current issue state. (evidence: .plans/20261217-125906-this-mac-in-worker-order.md:29)

ADD THESE EDGE CASES:
- An older coordinator returns 202 for an ahead offer and later matches the queued job.
- Cancellation fails or times out after a confirmed job has been handed to a worker.

Do not change anything the validation did not flag.
```