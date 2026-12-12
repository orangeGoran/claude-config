## Plan validation (codex): 20261212-142534-merged-card-narrow-window.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Project rules] The browser test starts the old dashboard on fixed port 4899, although dashboard rules require a free port for every test dashboard. A stale service can occupy that port, so the comparison may reach the wrong dashboard or fail to start — [plan:123](/Users/gorantubic/Workspace/claude-config/.plans/20261212-142534-merged-card-narrow-window.md:123), [apps/dashboard/AGENTS.md:26](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:26) — Start the old dashboard on a second free port and compare against that port, retaining the project-root check and PID-based teardown.

### Non-blocking concerns

- None.

### Edge cases the plan should address

- A stale process occupies the port selected for the old dashboard — use a second free port so the comparison targets the intended test instance.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-142534-merged-card-narrow-window.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Start the old test dashboard on a second free port instead of fixed port 4899, and use that port for the comparison. Retain the project-root check before clicks or posts and stop the dashboard by PID. (evidence: .plans/20261212-142534-merged-card-narrow-window.md:123; apps/dashboard/AGENTS.md:26)

SHOULD FIX:
None.

ADD THESE EDGE CASES:
- A stale process occupies a previously used port; the comparison must reach the intended old test dashboard.

Do not change anything the validation did not flag.
```