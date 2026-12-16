## Plan validation (codex): 20261216-100659-worker-speed-score.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] `makeHereSpeed()` declares a `measure` option with no default, but the production call does not pass one — `.plans/20261216-100659-worker-speed-score.md:130` and `.plans/20261216-100659-worker-speed-score.md:131` — the first eligible check calls `undefined`, so this Mac never gets a score. Default the option to the imported benchmark `measure` and test the production wiring.
- [Correctness] The clean-run rule checks the test line only before and after each run — `.plans/20261216-100659-worker-speed-score.md:31`, `.plans/20261216-100659-worker-speed-parent.md:17` — a ticket can run and finish between those checks, yet the score is accepted, contrary to the parent’s rule that a run overlapping a running ticket is dropped. Detect overlap throughout the run, or obtain the owner’s decision to change the parent rule; test a ticket that starts and ends during a run.
- [Verification permissions] The plan requires `node apps/test-worker/bench.mjs --runs 1` but says it needs no allow rule — `.plans/20261216-100659-worker-speed-score.md:137`, `.plans/20261216-100659-worker-speed-score.md:218`, `.claude/settings.json:4`, `.claude/scripts/auto-pipeline.sh:81` — no applicable checked allow rule covers that command, so the headless run blocks. Provide an authorized, runnable verification path and the required allow rule.
- [Browser test permissions] The authenticated worker `curl` has no specified command or matching checked allow rule; the launcher’s curl allowance is restricted to a different form — `.plans/20261216-100659-worker-speed-score.md:201`, `.claude/scripts/auto-pipeline.sh:81` — the browser test cannot reliably run headlessly. Specify an authorized test setup and poll command with matching permissions, without exposing the token.
- [Integration] The plan starts measurement in the `wp = start(...)` branch before the port’s asynchronous readiness succeeds — `.plans/20261216-100659-worker-speed-score.md:131`, `apps/dashboard/features/test-workers/routes.mjs:233` — a bind failure leaves the benchmark running although the worker port is off. Start it only after `wp.ready` succeeds and cover a rejected readiness promise.
- [Integration] The planned “This Mac” line is added inside `workersHtml()`, which currently returns before building the section when the worker list is empty — `.plans/20261216-100659-worker-speed-score.md:133`, `apps/dashboard/features/test-line/workers-view.js:64` — this Mac’s score is hidden until a worker appears. Change the empty-list path and test a `here` score with no workers.
- [Retry] The worker step sets `benchAfter` after an unsuccessful measurement but omits it from the condition that starts the next measurement — `.plans/20261216-100659-worker-speed-score.md:123` — following the stated condition retries before every poll instead of waiting an hour. Include the deadline in the condition and cover write failures as well as a null measurement.

### Non-blocking concerns

- [Score validation] `readScore()` does not specify bounds for `v` and `at`, although the poll contract does — `.plans/20261216-100659-worker-speed-score.md:46`, `.plans/20261216-100659-worker-speed-score.md:116` — align validation so a locally accepted score can be sent and future timestamps cannot indefinitely defer refresh.
- [Lifecycle] `stop()` clears timers but does not state what happens to an active measurement — `.plans/20261216-100659-worker-speed-score.md:130` — specify whether it is cancelled or allowed to finish, and test that shutdown cannot leave unwanted child work.

### Edge cases the plan should address

- A ticket starts and finishes entirely during a benchmark run.
- The worker port fails to bind after `start()` returns.
- This Mac has a score while the worker list is empty.
- A score write fails repeatedly, or the saved timestamp is in the future.
- The dashboard or worker stops while a measurement is active.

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
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-100659-worker-speed-score.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Default makeHereSpeed’s measure option to the imported benchmark measure, and test the production wiring. Its production call currently passes no measure. (evidence: .plans/20261216-100659-worker-speed-score.md:130 and .plans/20261216-100659-worker-speed-score.md:131)
2. Detect a running test-line ticket throughout each benchmark run, including one that starts and ends between the current checks, or obtain the owner’s decision to change the parent rule. Add a test for that overlap. (evidence: .plans/20261216-100659-worker-speed-score.md:31 and .plans/20261216-100659-worker-speed-parent.md:17)
3. Give the required benchmark verification command an authorized headless execution path and matching allow rule; correct the claim that no pipeline step runs it. (evidence: .plans/20261216-100659-worker-speed-score.md:137, .plans/20261216-100659-worker-speed-score.md:218, .claude/settings.json:4 and .claude/scripts/auto-pipeline.sh:81)
4. Specify an authorized browser-test setup and authenticated worker poll command with matching headless permissions, without exposing the token. (evidence: .plans/20261216-100659-worker-speed-score.md:201 and .claude/scripts/auto-pipeline.sh:81)
5. Start this Mac’s measurement only after the worker port’s ready promise succeeds, and test a rejected readiness promise. (evidence: .plans/20261216-100659-worker-speed-score.md:131 and apps/dashboard/features/test-workers/routes.mjs:233)
6. Change workersHtml’s empty-worker path so it can show This Mac’s score, and test a score with an empty worker list. (evidence: .plans/20261216-100659-worker-speed-score.md:133 and apps/dashboard/features/test-line/workers-view.js:64)
7. Add benchAfter to the worker’s measurement condition and specify retry behavior for write failures, with tests. (evidence: .plans/20261216-100659-worker-speed-score.md:123)

SHOULD FIX:
1. Align saved-score validation with the poll contract and define how a future timestamp affects refresh. (evidence: .plans/20261216-100659-worker-speed-score.md:46 and .plans/20261216-100659-worker-speed-score.md:116)
2. Define and test shutdown behavior while a measurement is active, including its child processes. (evidence: .plans/20261216-100659-worker-speed-score.md:130)

ADD THESE EDGE CASES:
- A ticket starts and finishes entirely during a benchmark run.
- The worker port fails to bind after start() returns.
- This Mac has a score while the worker list is empty.
- A score write fails repeatedly, or the saved timestamp is in the future.
- The dashboard or worker stops while a measurement is active.

Do not change anything the validation did not flag.
```