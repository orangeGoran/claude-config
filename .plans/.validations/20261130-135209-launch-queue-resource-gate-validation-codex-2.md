## Plan validation (codex): 20261130-135209-launch-queue-resource-gate.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The gate can miss a resume or generic launch that starts during its asynchronous check. Step 8 removes the existing `manualNew` recheck and relies on `launch-last.json`, but the plan says resume and generic launches start directly and does not make them update that file — [plan:21](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:21), [plan:117](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:117), [server.mjs:2877](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2877). The gate can consequently start another run above the cap. Specify a shared cross-server accounting and final recheck for starts during the gate’s awaits, with a concurrent-start test.

- [Recovery] The claimed duplicate-start protection does not cover the interval before a spawned launcher creates its worktree. `runLauncher()` spawns a detached child and records `starting` only in memory; the cited `pgrep` check is in the resume path, while a normal launch checks for an existing worktree or branch later — [server.mjs:826](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:826), [auto-pipeline.sh:609](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:609), [auto-pipeline.sh:711](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:711). After a server crash, a replacement can start the retained item while the first child is still in preflight. Define durable, cross-process ownership or reconciliation for the launch and test the crash window.

- [Concurrency] Checking only whether an item file exists does not establish that it is the same item read before the awaits. Another server can remove and re-add that project and slug; the holder can then launch the old mode and delete the new request — [plan:25](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:25), [plan:115](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:115). Give each enqueue a generation or identity and condition both launch and removal on that identity, with a remove-and-requeue race test.

### Non-blocking concerns

- [Documentation] The planned parent-plan edits leave other statements that the limit remains four per project — [orchestrator parent:91](/Users/gorantubic/Workspace/claude-config/.plans/20261123-100855-orchestrator-parent.md:91), [conductor parent:29](/Users/gorantubic/Workspace/claude-config/.plans/20261129-172836-conductor-parent.md:29). Update those current-behavior statements as well.
- [Verification] The plan’s crash-window harness constraint says the two surrounding tests cover recovery, but they do not exercise a detached launcher still in preflight — [plan:163](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:163). Provide a controllable fake launcher for that interval.

### Edge cases the plan should address

- A queue item is removed and re-added with a different mode while the holder is checking resources.
- A resume or generic launch begins on another dashboard during a gate check.
- The lock holder exits after spawning the launcher but before the launcher creates a worktree or report.
- A start fails after the gap timestamp is saved but before the launcher is spawned; define whether the item remains retryable and how the delay is presented.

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
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-135209-launch-queue-resource-gate.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify shared cross-server accounting and a final recheck for resume and generic starts that occur during a gate check. Add a concurrent-start test; these starts bypass the queue and do not update launch-last.json, while the plan removes manualNew. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:21, .plans/20261130-135209-launch-queue-resource-gate.md:117, apps/dashboard/server.mjs:2877)
2. Define durable cross-process ownership or reconciliation for a queued launch across a server crash, and test a crash while the detached launcher is still in preflight. The cited pgrep guard is in the resume path; normal launch checks for a worktree or branch later. (evidence: apps/dashboard/server.mjs:826, .claude/scripts/auto-pipeline.sh:609, .claude/scripts/auto-pipeline.sh:711)
3. Give each enqueue an identity or generation, and make launch and removal conditional on the same identity. Add a test that removes and re-adds the same slug with a different mode during the gate's awaits. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:25, .plans/20261130-135209-launch-queue-resource-gate.md:115)

SHOULD FIX:
1. Update the remaining current-behavior statements that say the limit is four runs per project in both parent plans. (evidence: .plans/20261123-100855-orchestrator-parent.md:91, .plans/20261129-172836-conductor-parent.md:29)
2. Replace the asserted crash-window coverage with a controllable fake launcher that can remain in preflight across a server restart. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:163)

ADD THESE EDGE CASES:
- Remove and re-add a queue item with a different mode during a resource check.
- Start a resume or generic launcher from another dashboard during a resource check.
- Stop the lock holder after spawning the launcher but before a worktree or report exists.
- Fail after saving the gap timestamp but before spawning the launcher; specify retry and displayed delay behavior.

Do not change anything the validation did not flag.
```