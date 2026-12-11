## Plan validation (codex): 20261211-172344-dashboard-icon-bar.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Layout] The Board will move ahead of the icon bar. The plan inserts the bar into `.wrap` without assigning it an order, while the existing Board rule assigns `order:-1` to `section#board` — [board.css](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/js/ship/board.css:36), [plan:125](/Users/gorantubic/Workspace/claude-config/.plans/20261211-172344-dashboard-icon-bar.md:125) — the icon bar will no longer be at the left edge in the Board view. Specify compatible flex ordering and add a Board layout check.
- [Project rules] The changelog step selects `audience: internal` for a visible screen and shortcut change — [plan:137](/Users/gorantubic/Workspace/claude-config/.plans/20261211-172344-dashboard-icon-bar.md:137), [changelog README](/Users/gorantubic/Workspace/claude-config/changelog.d/README.md:39) — that audience is for changes that affect no user; changed screens normally use `both`. Select the appropriate audience and require its customer text. Include the required changelog validation command in verification, as required by [changelog.d/AGENTS.md](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:8).

### Non-blocking concerns

- [Verification] The browser-test setup specifies a free port and made-up data, but does not state the required ownership check before clicking. Add a check that every project root in the test dashboard’s `/api/state` belongs to the test folder — [apps/dashboard/AGENTS.md](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:16), [plan:183](/Users/gorantubic/Workspace/claude-config/.plans/20261211-172344-dashboard-icon-bar.md:183).
- [Verification] Shipyard shortcut behavior remains unverified until the owner builds and checks the app. The plan correctly records this as an open item — [plan:158](/Users/gorantubic/Workspace/claude-config/.plans/20261211-172344-dashboard-icon-bar.md:158).

### Edge cases the plan should address

- Board open with a plan beside it — confirm the icon bar stays at the left edge and both Board and plan remain usable.
- A test dashboard port held by a stale server — prove the server’s project roots belong to the test before interacting with it.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [ ] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-172344-dashboard-icon-bar.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify flex ordering that keeps the icon bar at the left edge when the Board is open, including when a plan is beside it, and add a browser layout check. The existing Board rule uses order:-1 and would put the Board before the new bar. (evidence: apps/dashboard/page/js/ship/board.css:36; .plans/20261211-172344-dashboard-icon-bar.md:125)
2. Choose the appropriate changelog audience for the visible screen and shortcut change, require customer text when using both, and add the required changelog validation command to verification. (evidence: .plans/20261211-172344-dashboard-icon-bar.md:137; changelog.d/README.md:39; changelog.d/AGENTS.md:8)

SHOULD FIX:
1. Require the browser test to verify that every project root returned by its test dashboard’s /api/state belongs to the test folder before it clicks. (evidence: apps/dashboard/AGENTS.md:16; .plans/20261211-172344-dashboard-icon-bar.md:183)

ADD THESE EDGE CASES:
- Board open with a plan beside it: the icon bar stays at the left edge and both areas remain usable.
- A stale server already holds the chosen test port: verify server ownership before interaction.

Do not change anything the validation did not flag.
```