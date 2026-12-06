## Plan validation (codex): 20261206-114058-tick-on-demand.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] Waiting for `watching` or `queueing` does not serialize the entire requested watcher-and-queue operation. After `watchTick()` clears `watching`, another request can enter while the first request awaits `queueTick()`, so the proposed two-request test does not guarantee one complete tick per request or response order. — `.plans/20261206-114058-tick-on-demand.md:110`, `apps/dashboard/server.mjs:4582`, `apps/dashboard/server.mjs:5109` — Use a shared promise chain or mutex around the complete operation, and test overlapping requests through both phases.
- [Integration] Skipping the two intervals in `startWatcher()` leaves other automatic queue checks active: `startFromLine()` schedules a gap retry, `queueTick()` schedules a deferred check, and the launch route calls `queueTick()` directly. — `.plans/20261206-114058-tick-on-demand.md:109`, `apps/dashboard/server.mjs:5055`, `apps/dashboard/server.mjs:5120`, `apps/dashboard/server.mjs:7908` — The hook cannot guarantee that queue work occurs only on request, and an answer can precede a deferred check. Define and implement how each trigger behaves under the hook, while preserving normal launch behavior, and test those paths.
- [Test harness] The proposed `settle()` returns `fn()` when truthy without awaiting it, while the existing `until()` awaits conditions and catches transient errors. Async conditions return a truthy promise immediately, including when it resolves false or rejects. — `.plans/20261206-114058-tick-on-demand.md:114`, `apps/dashboard/test/watcher.test.mjs:153` — Await each condition, preserve the existing retry behavior for transient errors, and test async false, success and rejection cases.
- [Project rules] The load check requires two concurrent runs of a server test file, but the dashboard rules require server test files to run one at a time. — `.plans/20261206-114058-tick-on-demand.md:146`, `apps/dashboard/AGENTS.md:7` — Remove or revise this check so it complies with the rule, or obtain an owner decision to change the rule.
- [Measurement] The script treats readable counts with `fail: 0` as success but does not require the child process to exit successfully or handle spawn errors, signals and truncated output. A failed or interrupted runner can therefore be reported as successful if its output contains readable counts. — `.plans/20261206-114058-tick-on-demand.md:103` — Include the child status, signal and spawn error in `ok` and the exit decision; specify output-buffer handling and add failure tests.

### Non-blocking concerns

- [Verification] The two `git grep` commands establish only that some matches exist; they do not prove every intended file documents the hook or every watcher-dependent wait was converted. — `.plans/20261206-114058-tick-on-demand.md:168` — Add targeted review or checks for those claims.
- [Documentation] The proposed environment row shows only `ran: true`, although the contract also permits `false`. — `.plans/20261206-114058-tick-on-demand.md:117` — Describe both outcomes.

### Edge cases the plan should address

- Multiple requests arrive while a queue check is already running — each response must correspond to its own completed operation.
- A queue gap retry or launch request occurs under the hook — define whether it runs automatically and when its work is complete.
- The watcher is disabled or the queue is disabled — verify the route’s 404 and queue behavior explicitly.
- A timed test process fails to start, exits on a signal, or produces output larger than the capture limit — the measurement must fail visibly.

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
Update the plan at .plans/20261206-114058-tick-on-demand.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Serialize each complete requested watcher-and-queue operation with a shared promise chain or mutex, and test overlapping requests through both phases. Waiting on the individual flags leaves a gap between phases. (evidence: .plans/20261206-114058-tick-on-demand.md:110; apps/dashboard/server.mjs:4582; apps/dashboard/server.mjs:5109)
2. Define and implement test-hook behavior for the gap retry, deferred queue check and direct launch-route queue check; ensure the response represents completed work and preserve normal launch behavior. Add tests for these triggers. (evidence: .plans/20261206-114058-tick-on-demand.md:109; apps/dashboard/server.mjs:5055; apps/dashboard/server.mjs:5120; apps/dashboard/server.mjs:7908)
3. Make settle await async conditions and preserve retries for transient errors; test async false, success and rejection cases. (evidence: .plans/20261206-114058-tick-on-demand.md:114; apps/dashboard/test/watcher.test.mjs:153)
4. Remove or revise the concurrent server-test load check to comply with the one-at-a-time rule, or obtain an owner decision to change that rule. (evidence: .plans/20261206-114058-tick-on-demand.md:146; apps/dashboard/AGENTS.md:7)
5. Make the cost script account for child exit status, signals, spawn errors and output-buffer limits when determining success; add failure tests. (evidence: .plans/20261206-114058-tick-on-demand.md:103)

SHOULD FIX:
1. Add targeted verification that all intended documentation is present and watcher-dependent waits are converted; the proposed grep commands only establish that some matches exist. (evidence: .plans/20261206-114058-tick-on-demand.md:168)
2. Document both ran outcomes in the environment row. (evidence: .plans/20261206-114058-tick-on-demand.md:117)

ADD THESE EDGE CASES:
- Multiple tick requests while a queue check is running.
- A gap retry or launch request while the test hook is active.
- The watcher disabled and the queue disabled.
- A timed child that fails to start, exits on a signal, or exceeds its output buffer.

Do not change anything the validation did not flag.
```