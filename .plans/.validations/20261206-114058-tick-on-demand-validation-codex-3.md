## Plan validation (codex): 20261206-114058-tick-on-demand.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] `queueNext` is cleared by *any* call to `queueTick()`, including a ▶ Launch call that arrives before the scheduled follow-up starts. That call can clear the flag while the follow-up remains pending, so `runTestTick()` can answer before the follow-up finishes. — `.plans/20261206-114058-tick-on-demand.md:118`; `apps/dashboard/server.mjs:5111` and `apps/dashboard/server.mjs:5120` — Track the scheduled follow-up until its own callback starts, and test an intervening queue call.

- [Test reliability] The new test suite starts busy-loop processes under `npm test`, which runs test files concurrently. Those processes can load the machine while the dashboard’s timing-sensitive server tests run. — `.plans/20261206-114058-tick-on-demand.md:158`; `package.json:7`; `apps/dashboard/AGENTS.md:7` — Redesign the load-process tests so the full suite does not add sustained CPU load alongside server tests, while retaining cleanup and interruption coverage.

### Non-blocking concerns

- [Measurement] The baseline was reported at 577 seconds, close to the proposed 600-second child timeout. A slower machine can time out before producing the baseline. — `.plans/20261206-114058-tick-on-demand.md:112` and `.plans/20261206-114058-tick-on-demand.md:115` — Allow enough time for measurement or make the limit configurable.
- [Verification] The claimed timing and load results were not verified in this read-only review. — `.plans/20261206-114058-tick-on-demand.md:13` and `.plans/20261206-114058-tick-on-demand.md:182` — The planned before-and-after runs will establish them.

### Edge cases the plan should address

- A ▶ Launch queue check starts after a follow-up is scheduled but before that follow-up’s callback runs — the tick response must wait for the pending follow-up.
- The baseline exceeds 600 seconds under load — measurement should report the result rather than terminate just before completion.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-114058-tick-on-demand.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Track a scheduled queue follow-up until its own callback starts, rather than clearing queueNext at the start of every queueTick call. Add a test where a Launch queue check intervenes before the scheduled callback, and prove the tick response waits for the follow-up. (evidence: .plans/20261206-114058-tick-on-demand.md:118; apps/dashboard/server.mjs:5111; apps/dashboard/server.mjs:5120)
2. Redesign the load-process tests so npm test does not run sustained busy loops alongside timing-sensitive dashboard server tests. Retain coverage of process cleanup and interruption. (evidence: .plans/20261206-114058-tick-on-demand.md:158; package.json:7; apps/dashboard/AGENTS.md:7)

SHOULD FIX:
1. Give measurements enough time to finish on a slower machine, or make the child timeout configurable: the recorded baseline is close to the proposed limit. (evidence: .plans/20261206-114058-tick-on-demand.md:112; .plans/20261206-114058-tick-on-demand.md:115)

ADD THESE EDGE CASES:
- A Launch check arrives after a queue follow-up is scheduled but before its callback runs; the tick response waits for that follow-up.
- The baseline takes more than 600 seconds under load.

Do not change anything the validation did not flag.
```