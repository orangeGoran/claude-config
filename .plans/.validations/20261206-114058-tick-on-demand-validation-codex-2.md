## Plan validation (codex): 20261206-114058-tick-on-demand.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The proposed idle check can miss a scheduled follow-up queue check. `queueTick()` clears both `queueing` and `queueAgain` before scheduling that check with `setTimeout` ([server.mjs:5119](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:5119)). The proposed `runTestTick()` can therefore answer or start the next request while that check is still pending ([plan:114](/Users/gorantubic/Workspace/claude-config/.plans/20261206-114058-tick-on-demand.md:114)), breaking the endpoint’s completion contract. Track the scheduled follow-up through its completion and test the pending-timer interval.
- [Test reliability] The plan replaces time-bounded polling with at most 20 immediate ticks ([plan:119](/Users/gorantubic/Workspace/claude-config/.plans/20261206-114058-tick-on-demand.md:119)). Several conditions depend on asynchronous work such as pipeline starts and PR updates ([watcher.test.mjs:3457](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/watcher.test.mjs:3457), [watcher.test.mjs:3610](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/watcher.test.mjs:3610)). Twenty quick ticks can finish before that work completes, especially under load. Retain a meaningful elapsed-time allowance for asynchronous completion while requesting ticks as needed.
- [Process cleanup] The cost script uses synchronous `spawnSync()` for each potentially ten-minute test while relying on JavaScript signal handlers to stop the busy processes ([plan:108](/Users/gorantubic/Workspace/claude-config/.plans/20261206-114058-tick-on-demand.md:108)). Those handlers cannot run while the event loop is blocked, so interruption can leave CPU load running until the child finishes. Use an asynchronous child lifecycle with cleanup on interruption and test interruption during a running test.

### Non-blocking concerns

- [Error handling] The new route awaits `runTestTick()` inside the existing handler whose catch returns `String(e)` to the client ([server.mjs:8161](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:8161)). Specify a fixed error response for failures of this route and a test for it.
- [Documentation] The proposed dashboard rule says every watcher-enabled server test must use the hook ([plan:130](/Users/gorantubic/Workspace/claude-config/.plans/20261206-114058-tick-on-demand.md:130)), while this plan explicitly leaves two existing test files on timers ([plan:174](/Users/gorantubic/Workspace/claude-config/.plans/20261206-114058-tick-on-demand.md:174)). Scope the rule to new or converted tests until the later plan completes.

### Edge cases the plan should address

- A queue follow-up is scheduled but has not started when a tick finishes.
- An asynchronous launch or PR update takes longer than 20 fast ticks.
- SIGINT or SIGTERM arrives while a measured test is still running.
- A tick fails unexpectedly; its response must not expose internal error details.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-114058-tick-on-demand.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Track a scheduled queue follow-up through completion so a tick request cannot answer or let the next tick start while that follow-up is pending. Add a test for the interval after the flags clear but before the timer callback starts. (evidence: apps/dashboard/server.mjs:5119; .plans/20261206-114058-tick-on-demand.md:114)
2. Give asynchronous launch and PR-update work a meaningful elapsed-time allowance instead of failing after 20 immediate ticks, while still requesting ticks when watcher work is needed. Add a slow-completion test. (evidence: .plans/20261206-114058-tick-on-demand.md:119; apps/dashboard/test/watcher.test.mjs:3457)
3. Replace the blocking measured-child lifecycle with one that can handle SIGINT and SIGTERM during a running test, stop the busy processes, and reap its children. Add an interruption test. (evidence: .plans/20261206-114058-tick-on-demand.md:108)

SHOULD FIX:
1. Specify a fixed error response for an unexpected tick failure and test it, rather than allowing the existing handler to return internal error text. (evidence: apps/dashboard/server.mjs:8161)
2. Scope the proposed server-test rule to new or converted tests until the later plan converts the existing timer-based files. (evidence: .plans/20261206-114058-tick-on-demand.md:130; .plans/20261206-114058-tick-on-demand.md:174)

ADD THESE EDGE CASES:
- A queue follow-up is scheduled but has not started when a tick finishes.
- An asynchronous launch or PR update takes longer than 20 fast ticks.
- SIGINT or SIGTERM arrives while a measured test is still running.
- A tick fails unexpectedly and its response does not expose internal details.

Do not change anything the validation did not flag.
```