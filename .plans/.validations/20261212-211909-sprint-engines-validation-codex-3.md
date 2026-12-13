## Plan validation (codex): 20261212-211909-sprint-engines.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data integrity] Removing the first of two Engines lines can activate the second line. The plan detects duplicate lines but specifies that the writer removes only the first and that the route refuses only *new* parse errors. After removal, the duplicate error disappears, so the remaining old value can become effective despite the request to use global settings — [.plans/20261212-211909-sprint-engines.md:117](.plans/20261212-211909-sprint-engines.md#L117), [.plans/20261212-211909-sprint-engines.md:119](.plans/20261212-211909-sprint-engines.md#L119), [apps/dashboard/features/sprints/sprints.mjs:149](apps/dashboard/features/sprints/sprints.mjs#L149) — Reject engine updates while duplicate Engines headers exist, or safely replace or remove all of them, and test the resulting effective settings.

### Non-blocking concerns

- [Integration] Grouping by engine environment can create more concurrent launcher processes. Each currently reads failure output from the same `_dashboard.log` after its own starting offset, so one launcher’s failure output can include another’s lines — [apps/dashboard/features/launch/routes.mjs:59](apps/dashboard/features/launch/routes.mjs#L59), [apps/dashboard/features/launch/routes.mjs:73](apps/dashboard/features/launch/routes.mjs#L73) — Account for attribution when the new groups run concurrently and test a failed launcher alongside another group.
- [Verification limit] The plan’s claim about the 11 open pipeline tickets was not verified: this review was limited to reading repository files. A current issue-list read would prove it — [.plans/20261212-211909-sprint-engines.md:19](.plans/20261212-211909-sprint-engines.md#L19).

### Edge cases the plan should address

- Two Engines headers followed by a request to set the last selected step to `global` — the old second header must not become the effective setting.
- Concurrent launcher groups where one fails and the other writes log output — the failure shown for a plan should belong to its own launcher.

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
Update the plan at .plans/20261212-211909-sprint-engines.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Prevent an engine update from activating a second, previously hidden Engines header. Reject updates while duplicate Engines headers exist, or safely replace or remove all of them. Add a test that sets the last selected step to global and verifies the effective settings. The proposed writer removes the first line and the route refuses only new parse errors, so removing that line can clear the duplicate error while leaving the second value active (evidence: .plans/20261212-211909-sprint-engines.md:117, .plans/20261212-211909-sprint-engines.md:119, apps/dashboard/features/sprints/sprints.mjs:149).

SHOULD FIX:
1. Address failure-output attribution when different engine environments create concurrent launcher groups, and test a failed launcher alongside another group. The launchers read from the same _dashboard.log after their own starting offsets (evidence: apps/dashboard/features/launch/routes.mjs:59, apps/dashboard/features/launch/routes.mjs:73).

ADD THESE EDGE CASES:
- Two Engines headers followed by a request to set the last selected step to global.
- Concurrent launcher groups where one fails while the other writes log output.

Do not change anything the validation did not flag.
```