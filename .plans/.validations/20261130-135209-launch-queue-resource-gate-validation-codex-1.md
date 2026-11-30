## Plan validation (codex): 20261130-135209-launch-queue-resource-gate.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The queue drainer drops an item when its plan has a `launch`, but the plan also makes `listPlans()` expose that same queued item as `launch.state === 'queued'`. Every eligible queued item would therefore be dropped instead of started. — [.plans/20261130-135209-launch-queue-resource-gate.md:105](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:105), [.plans/20261130-135209-launch-queue-resource-gate.md:109](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:109) — Exclude the item’s own queued state from the conflict check and test that an eligible item starts.
- [Concurrency] Queue writes are allowed from servers without the watcher lock, while the drainer and watcher also read and rewrite the whole file. Atomic rename protects individual writes, but not concurrent read-modify-write operations: an enqueue, removal, setting, or `lastStartAt` update can be lost. The copied fixed `.tmp` name can also collide across servers. — [.plans/20261130-135209-launch-queue-resource-gate.md:103](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:103), [server.mjs:2487](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2487) — Define one serialized owner or a cross-process transaction for every queue mutation, including unique temporary files, and test concurrent servers.
- [Concurrency] The watcher and queue drainer have separate re-entry guards and can both pass the gate while awaiting `gateNow()`. The watcher’s timestamp re-read does not prevent the drainer from using an earlier open result, so both can start within the gap or exceed the cap. — [.plans/20261130-135209-launch-queue-resource-gate.md:105](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:105), [.plans/20261130-135209-launch-queue-resource-gate.md:106](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:106) — Serialize the final gate check and start across both paths, with a fresh shared state check immediately before the start; test overlapping ticks.
- [Data safety] The drainer removes an item and persists that removal before calling `launchPipeline()`. A crash or synchronous launch failure in between silently loses an accepted launch. The existing watcher instead persists a pending launch record before spawning. — [.plans/20261130-135209-launch-queue-resource-gate.md:105](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:105), [server.mjs:2884](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2884) — Specify a durable pending state and recovery policy that avoids both silent loss and duplicate starts, and test interruption around spawning.
- [Integration] `globalRunning()` counts only active plan rows, but `listPlans()` explicitly turns archived rows into `live: false`, `run: null`, and the proposed filter excludes them. A running plan moved to `.plans/done/` can therefore disappear from the count while its process is still running, allowing starts beyond the cap. — [.plans/20261130-135209-launch-queue-resource-gate.md:104](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:104), [server.mjs:623](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:623) — Count live runs independently of active plan rows, including runs whose plan was moved to done, and test that case.
- [Verification] The browser test directs the run to launch three plans on the live dashboard, which would start real work and contradicts the requirement to use made-up test data and an isolated harness. — [.plans/20261130-135209-launch-queue-resource-gate.md:161](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:161) — Compare against an isolated baseline dashboard with a throwaway HOME and fake launcher; do not launch plans on the live dashboard.

### Non-blocking concerns

- [Verification] `grep -rn "WATCH_LIMIT" apps/dashboard` exits nonzero when the desired absence is found, so it cannot be used as a normal passing verification command without explicitly checking that exit status. — [.plans/20261130-135209-launch-queue-resource-gate.md:171](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:171) — Specify how to distinguish “no matches” from a search error.
- [Verification] The real `memory_pressure` output and the browser behavior were not verified: this review permits repository reads only. The plan’s isolated implementation run must establish both. — [.plans/20261130-135209-launch-queue-resource-gate.md:148](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:148)
- [Tests] The new endpoints’ tests cover successful requests, some validation, and one cross-site rejection, but do not specify invalid project and slug cases for `/api/unqueue` or unknown routes. — [.plans/20261130-135209-launch-queue-resource-gate.md:140](/Users/gorantubic/Workspace/claude-config/.plans/20261130-135209-launch-queue-resource-gate.md:140) — Add the applicable error-path tests.

### Edge cases the plan should address

- A queued plan is removed or edited while the drainer awaits machine and project state — the final decision must use current queue and plan state.
- A queue file is missing, malformed, or contains invalid item shapes — recovery must not crash the drainer or discard valid accepted items.
- A launch is enqueued from a second dashboard while the lock holder is draining — both the new item and the start record must survive.
- A resume or generic launch begins during a gate check — the final count must account for the concurrent start.
- The server restarts between recording a pending start and observing a live run — recovery must make the outcome visible without starting it twice.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-135209-launch-queue-resource-gate.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Exclude the item’s own queued launch state from the drainer’s conflict check, and test that an eligible queued item starts. The current instructions cause the drainer to drop its own item. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:105, .plans/20261130-135209-launch-queue-resource-gate.md:109)
2. Serialize every queue read-modify-write across dashboard processes, including enqueue, removal, settings, and lastStartAt; use collision-safe temporary files and test concurrent servers. Atomic rename alone does not protect the transaction. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:103, apps/dashboard/server.mjs:2487)
3. Serialize the final gate check and start across watcher and queue paths, recheck shared state immediately before starting, and test overlapping ticks. Their separate guards otherwise allow both paths to pass an earlier gate check. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:105, .plans/20261130-135209-launch-queue-resource-gate.md:106)
4. Define a durable pending-start and recovery policy that prevents silent loss and duplicate starts when the server stops or spawning fails between queue removal and launch; test the interruption points. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:105, apps/dashboard/server.mjs:2884)
5. Count live runs even when their plan has moved to done, and test this case. Archived plan rows currently have no live or run state and the proposed count excludes them. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:104, apps/dashboard/server.mjs:623)
6. Replace the browser test’s launches on the live dashboard with an isolated baseline dashboard using a throwaway HOME and fake launcher. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:161, .plans/20261130-135209-launch-queue-resource-gate.md:162)

SHOULD FIX:
1. Specify a verification of WATCH_LIMIT removal that treats no matches as success while still detecting a search error. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:171)
2. Add applicable invalid-project, invalid-slug, and unknown-route tests for the new endpoints. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:140)

ADD THESE EDGE CASES:
- A queued plan is removed or edited while the drainer awaits machine and project state.
- The queue file is missing, malformed, or contains invalid item shapes.
- A second dashboard enqueues while the lock holder drains.
- A resume or generic launch begins during a gate check.
- The server restarts between recording a pending start and observing a live run.

Do not change anything the validation did not flag.
```