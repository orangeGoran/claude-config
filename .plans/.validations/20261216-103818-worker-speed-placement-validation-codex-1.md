## Plan validation (codex): 20261216-103818-worker-speed-placement.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Tests] The kept-runtime test advances 140 seconds without specifying worker beats or wrapper reads, and then advances the queued job 120 seconds without reads. The book loses running jobs after 30 seconds without a beat or 60 seconds without a wrapper read, and drops queued entries after 60 seconds without a read — [.plans/20261216-103818-worker-speed-placement.md:119](/Users/gorantubic/Workspace/claude-config/.plans/20261216-103818-worker-speed-placement.md:119), [book.mjs:269](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/book.mjs:269), [book.mjs:280](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/book.mjs:280) — the test cannot reach the stated result. Specify periodic beats and job reads throughout the relevant intervals.
- [Correctness] The plan defines the runtime from the **first** hand, but `hand()` overwrites `j.handedAt` on every hand, including a retry — [.plans/20261216-103818-worker-speed-placement.md:33](/Users/gorantubic/Workspace/claude-config/.plans/20261216-103818-worker-speed-placement.md:33), [book.mjs:200](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/book.mjs:200) — a retried job records a shorter runtime than the plan requires, which can release later work too early. Preserve a separate first-hand timestamp, account for stalls consistently, and test a retry.
- [Correctness] `Math.round()` can round the required slow-worker wait down — [.plans/20261216-103818-worker-speed-placement.md:32](/Users/gorantubic/Workspace/claude-config/.plans/20261216-103818-worker-speed-placement.md:32), [.plans/20261216-103818-worker-speed-placement.md:96](/Users/gorantubic/Workspace/claude-config/.plans/20261216-103818-worker-speed-placement.md:96) — a worker can receive a part before the stated minimum wait. Compare against the unrounded value or round up, and test a fractional boundary.

### Non-blocking concerns

- [Dependency] Plan 1 has not landed in this checkout, so its score fields and route wiring cannot yet be verified against implementation — [.plans/20261216-103818-worker-speed-placement.md:23](/Users/gorantubic/Workspace/claude-config/.plans/20261216-103818-worker-speed-placement.md:23). Recheck them against the merged code before implementation.
- [Verification] The changelog rules require `changelog-validate.mjs` to print `PASS`, but the plan’s verification commands omit it — [changelog.d/AGENTS.md:7](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:7), [.plans/20261216-103818-worker-speed-placement.md:150](/Users/gorantubic/Workspace/claude-config/.plans/20261216-103818-worker-speed-placement.md:150). Add the prescribed check.

### Edge cases the plan should address

- A job handed twice after a missed receipt, then completed — the saved runtime must follow the chosen first-hand rule.
- A required wait with a fractional millisecond — reservation must not happen before the minimum.
- Long-running and long-queued test cases — keep the worker and queue entry alive while advancing the fake clock.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — plan 1’s future implementation remains unverified
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code — dependent wiring awaits plan 1
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected — the long-duration case needs its keep-alive operations
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-103818-worker-speed-placement.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify periodic worker beats and wrapper job reads during the 140-second runtime test, and periodic queued-job reads during the 120-second wait, so the existing expiry rules do not end the jobs before the assertions. (evidence: .plans/20261216-103818-worker-speed-placement.md:119; apps/dashboard/features/test-workers/book.mjs:269,280)
2. Preserve a separate first-hand timestamp for runtime history, account for dashboard stalls consistently, and add a retry test. The existing hand() overwrites handedAt on each hand. (evidence: .plans/20261216-103818-worker-speed-placement.md:33; apps/dashboard/features/test-workers/book.mjs:200)
3. Compare the slow-worker wait without rounding down, or round it up, and test a fractional boundary so the worker cannot be reserved before the required minimum. (evidence: .plans/20261216-103818-worker-speed-placement.md:32,96)

SHOULD FIX:
1. Add the prescribed changelog validation command to verification. (evidence: changelog.d/AGENTS.md:7; .plans/20261216-103818-worker-speed-placement.md:150)
2. Recheck the score fields and route wiring against plan 1's merged implementation before implementing this plan. (evidence: .plans/20261216-103818-worker-speed-placement.md:23)

ADD THESE EDGE CASES:
- A job is handed twice after a missed receipt and then completes.
- A slow-worker threshold falls between whole milliseconds.
- Long-running and long-queued tests keep their jobs alive while the fake clock advances.

Do not change anything the validation did not flag.
```