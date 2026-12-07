## Plan validation (codex): 20261207-204621-fleet-new-wave-wait.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] `pending` is accepted when only the hash matches. If this dashboard loses the watcher lock and another dashboard starts a later wait for the same hash, the old in-memory `lastWait` can still be returned as current data, including stale project names, counts and start time. The wait text says the other dashboard owns the watcher, but the API contract still exposes the stale `pending` object — [.plans/20261207-204621-fleet-new-wave-wait.md:113](/Users/gorantubic/Workspace/claude-config/.plans/20261207-204621-fleet-new-wave-wait.md:113), [apps/dashboard/routes/fleet.mjs:119](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/fleet.mjs:119), [apps/dashboard/server.mjs:4099](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4099) — require current watcher ownership and match the wait’s `since` to `f.seen.at` before returning `pending`; add a test for ownership transfer and a repeated hash.
- [Project rules] The verification section runs individual test files but does not run the full suite. Server and script logic tests must be run with `npm test` — [.plans/20261207-204621-fleet-new-wave-wait.md:153](/Users/gorantubic/Workspace/claude-config/.plans/20261207-204621-fleet-new-wave-wait.md:153), [AGENTS.md:14](/Users/gorantubic/Workspace/claude-config/AGENTS.md:14) — add the documented full-test command, `node .claude/scripts/check-slot.mjs full`, which runs `npm test` in a check slot.

### Non-blocking concerns

- [Test reliability] The first-tick test assumes every cached check began strictly before `f.seen.at`; both times have millisecond resolution, and a check whose `checkFrom` equals `since` qualifies as fresh — [.plans/20261207-204621-fleet-new-wave-wait.md:116](/Users/gorantubic/Workspace/claude-config/.plans/20261207-204621-fleet-new-wave-wait.md:116), [apps/dashboard/server.mjs:1298](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1298). Make the test establish the time ordering explicitly.

### Edge cases the plan should address

- Watcher ownership changes while the same hash is pending — the former owner’s memory must not be reported as the current wait.
- A status check and the recorded `seen` time share a millisecond — the test must not assume the check is necessarily older.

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
Update the plan at .plans/20261207-204621-fleet-new-wave-wait.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Return pending only while this dashboard owns the current watcher wait and lastWait.since matches f.seen.at; add a test for ownership transfer and a later wait for the same hash. Matching the hash alone can expose stale in-memory wait data. (evidence: .plans/20261207-204621-fleet-new-wave-wait.md:113, apps/dashboard/routes/fleet.mjs:119, apps/dashboard/server.mjs:4099)
2. Add the documented full-test command, node .claude/scripts/check-slot.mjs full, to verification so the logic tests run with npm test. (evidence: .plans/20261207-204621-fleet-new-wave-wait.md:153, AGENTS.md:14)

SHOULD FIX:
1. Make the first-tick test establish that cached checks started before seen.at, rather than relying on millisecond timestamps being different. (evidence: .plans/20261207-204621-fleet-new-wave-wait.md:116, apps/dashboard/server.mjs:1298)

ADD THESE EDGE CASES:
- Watcher ownership changes while the same hash is pending.
- A status check and seen.at have the same millisecond timestamp.

Do not change anything the validation did not flag.
```