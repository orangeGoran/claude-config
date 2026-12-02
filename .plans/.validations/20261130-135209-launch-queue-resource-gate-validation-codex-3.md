## Plan validation (codex): 20261130-135209-launch-queue-resource-gate.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The proposed ID check and subsequent write or delete are separate filesystem operations. Another server can remove and re-add the item between them, so the starter can overwrite or delete the replacement despite the ID check. The same race affects recovery writes. — `.plans/20261130-135209-launch-queue-resource-gate.md:117`, `.plans/20261130-135209-launch-queue-resource-gate.md:119` — Use cross-process synchronization or an atomic claim protocol that also covers enqueue and unqueue; add a deterministic race test.
- [Concurrency] `loadLast()` followed by `noteStart()` does not exclude a resume or generic launch in another server between the check and the write. Two starts can therefore pass the gap concurrently; millisecond timestamps can also be equal or written out of order. — `.plans/20261130-135209-launch-queue-resource-gate.md:25`, `.plans/20261130-135209-launch-queue-resource-gate.md:26`, `.plans/20261130-135209-launch-queue-resource-gate.md:119` — Coordinate all start paths across processes with an atomic protocol, and test the interleaving.
- [Integration] The queue checks `ch.busy` and permission waits, but the existing watcher also treats background chat tasks as busy through `ch.bg.size`. `runLauncher()` ends the chat. — `.plans/20261130-135209-launch-queue-resource-gate.md:119`, `apps/dashboard/server.mjs:620`, `apps/dashboard/server.mjs:831` — Include background tasks in the queue guard and test that the chat is not ended.
- [Integration] The final queue re-check verifies only the item ID, local `launches` map and plan file. During the preceding awaits, the plan can become parked, gain a run or worktree, or its chat can become busy. The existing watcher re-checks status, report and worktree before starting. — `.plans/20261130-135209-launch-queue-resource-gate.md:119`, `apps/dashboard/server.mjs:2867` — Re-check all start eligibility and chat guards at the final claim, with tests for changes during the awaits.
- [Recovery] The plan removes the queue item immediately after `launchPipeline()` returns, but the launcher reports skips and failures asynchronously in its exit handler. A crash after deletion and before a durable run or worktree exists loses the queued request; a synchronous return does not prove preflight succeeded. — `.plans/20261130-135209-launch-queue-resource-gate.md:27`, `apps/dashboard/server.mjs:837` — Retain a durable claimed item until launch success or a durable failure is known, and define and test recovery at each boundary.
- [Wiring] Step 8 asks code inside an async callback passed to `withStartLock()` to stop the enclosing loop. A `break` or `continue` cannot cross a function boundary. — `.plans/20261130-135209-launch-queue-resource-gate.md:121`, `apps/dashboard/server.mjs:2862` — Return an explicit result from the callback and act on it in the enclosing loop.
- [Integration] A queued plan is represented by a non-null `launch`, so `canAutoLaunch()` rejects it. The plan says watcher and queue checks compete, but a queued plan whose `Waits for` conditions become true cannot be started by the watcher while that queued state is visible. — `.plans/20261130-135209-launch-queue-resource-gate.md:29`, `apps/dashboard/watch.mjs:113` — Define the intended ownership of a plan eligible through both paths and update the guard and tests accordingly.
- [Tests] The new endpoint tests omit the required not-found coverage and do not establish the behavior for unsupported methods or paths. — `.plans/20261130-135209-launch-queue-resource-gate.md:158`, `.plans/20261130-135209-launch-queue-resource-gate.md:159` — Specify applicable 404 and method behavior and add server tests for each new endpoint.

### Non-blocking concerns

- [Verification] The live behavior and actual output of `memory_pressure -Q` were not verified because this review is read-only. The plan’s verification command can establish the expected output on the target Mac. — `.plans/20261130-135209-launch-queue-resource-gate.md:204`
- [References] The prescribed Git file listing produced environment warnings, although it returned the applicable tracked rule files. Untracked ignored rule files were not established by that command. — `apps/dashboard/AGENTS.md:1`

### Edge cases the plan should address

- A second server removes and re-adds an item while the lock holder claims or deletes it.
- A resume or generic launch starts between the gate’s last-start check and its own start.
- A plan’s status, worktree, report or chat activity changes during a gate check.
- The launcher exits or the dashboard crashes at each point between claiming an item and establishing a durable run.
- A queued plan also becomes eligible for a watcher auto-start.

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
Update the plan at .plans/20261130-135209-launch-queue-resource-gate.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the separate ID check and filesystem write/delete with cross-process synchronization or an atomic claim protocol covering enqueue, unqueue, start and recovery. Add a deterministic remove-and-re-add race test. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:117, .plans/20261130-135209-launch-queue-resource-gate.md:119)
2. Coordinate all start paths across processes so a resume or generic start cannot race between the last-start check and a gated start. Do not rely on millisecond timestamp equality or last-writer-wins ordering. Test the interleaving. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:25, .plans/20261130-135209-launch-queue-resource-gate.md:26, .plans/20261130-135209-launch-queue-resource-gate.md:119)
3. Include background chat tasks in the queue's busy guard and test that launching does not end such a chat. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:119, apps/dashboard/server.mjs:620, apps/dashboard/server.mjs:831)
4. Re-check status, run, worktree and chat eligibility at the final claim after asynchronous checks. Add tests for changes during those awaits. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:119, apps/dashboard/server.mjs:2867)
5. Retain a durable claim until launch success or a durable failure is known; define and test recovery across crashes and asynchronous launcher failures. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:27, apps/dashboard/server.mjs:837)
6. Return an explicit result from the start-lock callback and use it to control the enclosing watcher loop; loop control cannot cross the callback boundary. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:121, apps/dashboard/server.mjs:2862)
7. Define which path owns a queued plan that also becomes eligible for watcher auto-start, then update the guard and tests to match. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:29, apps/dashboard/watch.mjs:113)
8. Specify applicable not-found and unsupported-method behavior for the new endpoints and add server tests. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:158, .plans/20261130-135209-launch-queue-resource-gate.md:159)

SHOULD FIX:
1. Preserve the target-Mac verification of the real memory_pressure output; it was not verified during the read-only review. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:204)

ADD THESE EDGE CASES:
- A second server removes and re-adds an item while the lock holder claims or deletes it.
- A resume or generic launch starts between the gate's last-start check and its own start.
- A plan's status, worktree, report or chat activity changes during a gate check.
- The launcher exits or the dashboard crashes between claiming an item and establishing a durable run.
- A queued plan also becomes eligible for a watcher auto-start.

Do not change anything the validation did not flag.
```