## Plan validation (codex): 20261212-002636-launch-gate-answer-under-load.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Contract] The timeout branch says to return `lastGate` directly, but that object also contains `maxRuns`, `lastStartAt` and `at`; the existing GET explicitly selects six gate fields. This breaks the plan’s unchanged gate contract and its exact-key test — [routes.mjs:362](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:362), [routes.mjs:547](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:547), [plan:90](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002636-launch-gate-answer-under-load.md:90) — specify one projection used for both completed and fallback results, and test the fallback keys.
- [Correctness] The slow-log threshold expression `+process.env.DASH_GATE_SLOW_MS || 5000` turns `0` into `5000`, contrary to the required zero-threshold test. A nullish default must be applied before numeric conversion — [plan:88](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002636-launch-gate-answer-under-load.md:88) — specify an unambiguous expression and invalid-value behavior.
- [Verification] The harness says a manual load run against a test dashboard verifies real timing, but “How to verify” contains no such command or test-dashboard setup. The only planned load-tool test runs with the queue off, so it does not exercise the slow check — [plan:113](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002636-launch-gate-answer-under-load.md:113), [plan:122](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002636-launch-gate-answer-under-load.md:122), [plan:138](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002636-launch-gate-answer-under-load.md:138) — add an executable, permitted verification against an owned test dashboard with the queue on, or explicitly leave the real-load claim unverified.

### Non-blocking concerns

- [Browser test] A 1 ms timer and a calm load file do not ensure a check will still be running when the timer fires. A second open after a finished check also starts a fresh check, so the proposed “Last check” observation depends on that new check timing out — [plan:135](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002636-launch-gate-answer-under-load.md:135), [plan:136](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002636-launch-gate-answer-under-load.md:136) — use a controlled delayed check for both observations.
- [Observability] `redact()` truncates output to 500 characters, so a line containing many projects may omit the slow project or machine timing — [watch.mjs:194](/Users/gorantubic/Workspace/claude-config/apps/dashboard/core/watch.mjs:194) — define bounded output that preserves the useful slow timings.
- [Performance] The timer bounds the asynchronous gate wait, not synchronous work before or after it, and Settings also waits for registry and engines — [routes.mjs:549](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:549), [panel.js:197](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/settings/panel.js:197) — qualify the absolute three-second documentation and browser expectation.

### Edge cases the plan should address

- A shared check fails after several requests time out — assign one owner for logging the failure so one failure does not create multiple identical log lines.
- A queue or watcher check finishes while the GET check is pending — confirm the timeout response projects the latest finished result and preserves its matching timestamp.
- Invalid, negative or excessively large timing environment values — define safe defaults and avoid Node timer overflow behavior.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-002636-launch-gate-answer-under-load.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify one six-field gate projection for both completed checks and the lastGate timeout fallback, and test the fallback's exact keys. lastGate also contains maxRuns, lastStartAt and at, while the current GET selects six fields (evidence: apps/dashboard/features/launch/routes.mjs:362, apps/dashboard/features/launch/routes.mjs:547, .plans/20261212-002636-launch-gate-answer-under-load.md:90).
2. Replace the slow-threshold expression with one that applies the nullish default before numeric conversion, preserves zero, and defines invalid-value behavior (evidence: .plans/20261212-002636-launch-gate-answer-under-load.md:88).
3. Add an executable, permitted real-timing verification against an owned test dashboard with the queue on, including setup and cleanup, or explicitly mark real-load timing unverified. The planned load-tool test has the queue off and the promised manual command is absent (evidence: .plans/20261212-002636-launch-gate-answer-under-load.md:113, .plans/20261212-002636-launch-gate-answer-under-load.md:122, .plans/20261212-002636-launch-gate-answer-under-load.md:138).

SHOULD FIX:
1. Make the browser test hold a check deterministically for both the initial timeout and the last-check hint; a 1 ms timer alone does not ensure either result (evidence: .plans/20261212-002636-launch-gate-answer-under-load.md:135).
2. Define slow-log output that retains useful slow timings when redact truncates a line at 500 characters (evidence: apps/dashboard/core/watch.mjs:194).
3. Qualify the three-second documentation and browser expectation: synchronous queue work and the other Settings requests are outside the gate timer (evidence: apps/dashboard/features/launch/routes.mjs:549, apps/dashboard/features/settings/panel.js:197).

ADD THESE EDGE CASES:
- Several timed-out GETs share a check that later fails: log the failure once.
- A queue or watcher check finishes while a GET check is pending: return the latest finished gate with its matching timestamp.
- Invalid, negative and excessively large timing environment values: define safe handling.

Do not change anything the validation did not flag.
```