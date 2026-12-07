## Plan validation (codex): 20261207-212429-quota-guard.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Watcher state] A successful partial API response removes an omitted held window, but `quotaWatch()` keeps the saved hold when that window is missing. For example, a saved `five_hour` hold remains recorded after the new account returns only a low `seven_day` reading; a later `five_hour` hold is then treated as unchanged and sends no event or notification. This conflicts with the plan’s crossing behavior. — [.plans/20261207-212429-quota-guard.md:126](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:126), [.plans/20261207-212429-quota-guard.md:133](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:133), [server.mjs:4794](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4794) — Define how a successful authoritative response clears or replaces watcher state when the held window is omitted, without treating an API failure as a reopen; test the subsequent crossing.

### Non-blocking concerns

- [Timing] The plan promises a refresh within 50 seconds after a subscription switch, but `USAGE_API_MS` is a minimum interval between calls, not a timer. The default watcher runs every 60 seconds, and a fresh call also depends on a gate check or page request. — [.plans/20261207-212429-quota-guard.md:19](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:19), [server.mjs:4774](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4774), [server.mjs:4184](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4184) — Correct the timing claim or specify a mechanism that guarantees it.

### Edge cases the plan should address

- A successful partial response omits the held window, followed by a fresh high reading for that same window — the later crossing must produce the intended event and notification.
- An API failure or missing login after a hold — distinguish it from a successful response that omits a window.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-212429-quota-guard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how quotaWatch clears or replaces its saved hold when a successful authoritative usage API response omits the held window, while preserving the saved state on an API failure. Add a test proving a subsequent high reading of that same window produces a new hold event and notification. The current missing-window rule can retain the old hold indefinitely and suppress the later crossing. (evidence: .plans/20261207-212429-quota-guard.md:126, .plans/20261207-212429-quota-guard.md:133, apps/dashboard/server.mjs:4794)

SHOULD FIX:
1. Correct the claim that a subscription switch is detected within 50 seconds, or specify a mechanism that guarantees that timing. USAGE_API_MS limits call frequency; it does not schedule a call, and the default watcher interval is 60 seconds. (evidence: .plans/20261207-212429-quota-guard.md:19, apps/dashboard/server.mjs:4774, apps/dashboard/server.mjs:4184)

ADD THESE EDGE CASES:
- A successful partial response omits the held window, followed by a fresh high reading for that same window.
- An API failure or missing login after a hold, distinguished from a successful response that omits a window.

Do not change anything the validation did not flag.
```