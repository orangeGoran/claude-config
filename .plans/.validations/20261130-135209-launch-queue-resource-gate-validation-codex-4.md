## Plan validation (codex): 20261130-135209-launch-queue-resource-gate.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The watcher checks `canAutoLaunch()` against its earlier plan snapshot, then awaits the gate and `pipelineLive()`. A request can put that plan in line during either await; the final watcher check reads `launches`, but the queued item lives on disk and is not added to that map. The watcher can therefore start a plan owned by the line, contrary to D10. — `.plans/20261130-135209-launch-queue-resource-gate.md:124`, `apps/dashboard/server.mjs:2863` — Re-read the queue item in the watcher’s final synchronous block and skip it if present; add a test that enqueues during the watcher’s awaits.
- [Concurrency] Queue updates are read-modify-write operations despite D7’s claim. A second server can remove and re-add an item after the lock holder reads it but before the holder marks, retries or deletes it; the old operation can overwrite or remove the new item. Checking an ID before a separate filesystem write or delete is not atomic across processes. — `.plans/20261130-135209-launch-queue-resource-gate.md:120`, `.plans/20261130-135209-launch-queue-resource-gate.md:122` — Serialize conflicting queue mutations across servers or use a design with atomic ownership and conditional removal; test the interleavings.
- [Run counting] `globalRunning()` sees `starting` only through the current server’s in-memory `launches` map. A resume started by another server can still be in preflight with no live pipeline process or report after the 30-second gap, so the lock holder can count it as zero and exceed the cap. Archived generic runs are also omitted. — `.plans/20261130-135209-launch-queue-resource-gate.md:121`, `apps/dashboard/server.mjs:595`, `apps/dashboard/server.mjs:626`, `apps/dashboard/server.mjs:824` — Define shared, recoverable tracking for starts in preflight and count live archived generic runs; cover both with server tests.
- [Recovery] A marked item is retried after ten minutes without proof that its detached launcher has stopped. The launcher performs preflight before creating its worktree, and its existence checks precede `git worktree add`; two launchers can pass those checks concurrently. The plan’s assertion that the worktree and branch checks prevent duplicate starts is therefore not established. — `.plans/20261130-135209-launch-queue-resource-gate.md:27`, `.claude/scripts/auto-pipeline.sh:693`, `.claude/scripts/auto-pipeline.sh:711` — Track and verify launcher ownership across restart, or add an atomic per-plan claim that survives preflight; test recovery while preflight remains active.
- [Error handling] The new routes perform filesystem and resource reads that can throw, but the plan does not address the existing outer handler, which returns `String(e)` to the client. Filesystem errors can expose internal paths or other internal details. — `apps/dashboard/server.mjs:4911`, `.plans/20261130-135209-launch-queue-resource-gate.md:130` — Specify safe response mapping for failures in the new routes, with redacted server logging and tests that verify the response does not echo internal errors.

### Non-blocking concerns

- [Verification] `memory_pressure -Q` and the expected output are not verified by this reading-only review. The plan permits non-macOS hosts and a failed command, but its verification section requires the command and line unconditionally. — `.plans/20261130-135209-launch-queue-resource-gate.md:23`, `.plans/20261130-135209-launch-queue-resource-gate.md:207` — Make the platform-dependent check explicit and state how its output is verified.
- [UI] The run strip filters only `starting` plans, while the plan updates the board and attention list but does not name this consumer. An in-line plan may therefore disappear from the strip. — `apps/dashboard/page/app.js:657`, `.plans/20261130-135209-launch-queue-resource-gate.md:131` — Decide and specify whether in-line plans belong in the strip.

### Edge cases the plan should address

- A queue item is added while the watcher is awaiting its gate or live-process check.
- Two servers update, remove and re-add the same item during mark, retry and deletion.
- A detached launcher remains in preflight longer than ten minutes after its server exits.
- A resume starts on another server and remains in preflight beyond the gap.
- An archived generic plan still has a live run.
- A queue-file write or resource read fails without exposing its internal error to the client.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-135209-launch-queue-resource-gate.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Re-read the queue item in the watcher's final synchronous block and skip a plan that was enqueued during its awaits. Add a test for that interleaving. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:124; apps/dashboard/server.mjs:2863)
2. Serialize conflicting queue mutations across servers, or use atomic ownership and conditional removal so mark, retry and delete cannot overwrite or remove a re-added item. Add tests for those interleavings. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:120; .plans/20261130-135209-launch-queue-resource-gate.md:122)
3. Define shared, recoverable tracking for starts in preflight across servers, and count live archived generic runs. Add server tests for both. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:121; apps/dashboard/server.mjs:595; apps/dashboard/server.mjs:626; apps/dashboard/server.mjs:824)
4. Prevent recovery from retrying a marked item while its detached launcher is still in preflight. Track launcher ownership across restart or use an atomic per-plan claim that survives preflight, and test that case. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:27; .claude/scripts/auto-pipeline.sh:693; .claude/scripts/auto-pipeline.sh:711)
5. Specify safe response mapping for failures in the new routes, with redacted server logging and tests that verify responses do not echo internal errors. (evidence: apps/dashboard/server.mjs:4911; .plans/20261130-135209-launch-queue-resource-gate.md:130)

SHOULD FIX:
1. Make the memory_pressure verification platform-dependent and state how its output is checked. Its command and output were not verified in the reading-only review. (evidence: .plans/20261130-135209-launch-queue-resource-gate.md:23; .plans/20261130-135209-launch-queue-resource-gate.md:207)
2. Decide and specify whether in-line plans belong in the run strip, which currently filters only starting plans. (evidence: apps/dashboard/page/app.js:657; .plans/20261130-135209-launch-queue-resource-gate.md:131)

ADD THESE EDGE CASES:
- A queue item is added while the watcher awaits its gate or live-process check.
- Two servers update, remove and re-add the same item during mark, retry and deletion.
- A detached launcher remains in preflight longer than ten minutes after its server exits.
- A resume starts on another server and remains in preflight beyond the gap.
- An archived generic plan still has a live run.
- A queue-file write or resource read fails without exposing its internal error to the client.

Do not change anything the validation did not flag.
```