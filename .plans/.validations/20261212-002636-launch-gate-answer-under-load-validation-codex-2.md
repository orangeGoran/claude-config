## Plan validation (codex): 20261212-002636-launch-gate-answer-under-load.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The proposed timer cannot guarantee an answer within the stated bound when synchronous work blocks the event loop. `gateForGet()` starts `gateNow()` before the race timer, and `listPlans()` performs synchronous reads before and between awaits; the handler also reads the queue synchronously after the race. A timer cannot run during those operations. — [plan:102](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002636-launch-gate-answer-under-load.md:102), [project-runs.mjs:155](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/project-runs.mjs:155), [routes.mjs:549](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:549) — The implementation may still exceed the goal under disk or event-loop load. Define and implement a bound that accounts for synchronous work, or explicitly narrow the goal and document what remains unbounded; add a test appropriate to that contract.
- [Error handling] Step 5 removes the handler’s error log to avoid logging a shared check failure twice, but the same handler also calls `readQueue()` and `loadGate()`. Their failures would then return 500 without the existing diagnostic. — [plan:103](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002636-launch-gate-answer-under-load.md:103), [routes.mjs:549](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:549) — Keep one owner for logging shared-check failures and retain logging for other handler failures; test both paths.
- [Project rules] The verification commands run individual files but do not require the full `npm test` suite for the server and script logic changes. — [plan:158](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002636-launch-gate-answer-under-load.md:158), [AGENTS.md](/Users/gorantubic/Workspace/claude-config/AGENTS.md) — Add the prescribed full-test command, `node .claude/scripts/check-slot.mjs full`, to verification.

### Non-blocking concerns

- [Browser test] The claim that a zero-duration timer *always* wins against a child-process check is not guaranteed by the event-loop scheduling described in the plan. — [plan:155](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002636-launch-gate-answer-under-load.md:155) — Use a deterministic held check or state the observation as conditional.
- [Verification] The real timing under load remains unverified until the post-merge measurement; the planned automated load test runs with the queue off. — [plan:132](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002636-launch-gate-answer-under-load.md:132) — Retain the post-merge measurement as an open item.

### Edge cases the plan should address

- A check fails after its GET has timed out while another queue or watcher check completes — confirm the fallback timestamp and logging remain correct.
- `readQueue()` or `loadGate()` fails after a successful or timed-out check — preserve a diagnostic and the existing 500 response.
- Synchronous filesystem work delays the event loop beyond the answer limit — establish the actual response-time contract and test its boundaries.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-002636-launch-gate-answer-under-load.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define and implement an answer-time contract that accounts for synchronous work, or explicitly narrow the goal and document what remains unbounded. Add a test appropriate to that contract: gateNow starts before the race timer, listPlans performs synchronous reads, and the handler reads the queue after the race (evidence: .plans/20261212-002636-launch-gate-answer-under-load.md:102, apps/dashboard/routes/project-runs.mjs:155, apps/dashboard/features/launch/routes.mjs:549).
2. Keep shared-check failures logged once while retaining diagnostic logging for failures from readQueue and loadGate; test both paths (evidence: .plans/20261212-002636-launch-gate-answer-under-load.md:103, apps/dashboard/features/launch/routes.mjs:549).
3. Add the prescribed full-suite command, node .claude/scripts/check-slot.mjs full, to verification for the server and script logic changes (evidence: .plans/20261212-002636-launch-gate-answer-under-load.md:158, AGENTS.md).

SHOULD FIX:
1. Replace the claim that a zero-duration timer always wins against the child-process check with a deterministic held check or a conditional observation (evidence: .plans/20261212-002636-launch-gate-answer-under-load.md:155).
2. Keep the live post-merge load measurement as an open item because the automated load test has the queue off (evidence: .plans/20261212-002636-launch-gate-answer-under-load.md:132).

ADD THESE EDGE CASES:
- A timed-out check fails while another queue or watcher check completes; verify the fallback timestamp and logging.
- readQueue or loadGate fails after a successful or timed-out check; preserve the diagnostic and 500 response.
- Synchronous filesystem work delays the event loop beyond the answer limit; test the stated contract.

Do not change anything the validation did not flag.
```