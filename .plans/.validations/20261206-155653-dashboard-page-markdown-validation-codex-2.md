## Plan validation (codex): 20261206-155653-dashboard-page-markdown.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Project rules] The browser-test procedure starts test dashboards and calls for interacting with them, but does not require checking that their `/api/state` project roots belong to the test fixture before clicking — [apps/dashboard/AGENTS.md:9](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:9), [plan:171](/Users/gorantubic/Workspace/claude-config/.plans/20261206-155653-dashboard-page-markdown.md:171) — a port collision could direct interactions to another dashboard. Add the required ownership check for each test dashboard before any click or POST.
- [Project rules] The plan exports `inline`, `md`, and `mdLive` while requiring their source to stay unchanged; those functions do not have public-function doc comments — [apps/dashboard/page/app.js:397](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:397), [apps/dashboard/page/app.js:461](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:461), [apps/dashboard/page/app.js:518](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:518), [AGENTS.md:31](/Users/gorantubic/Workspace/claude-config/AGENTS.md:31) — the new public functions would miss a required code rule. Add ASD-STE100 doc comments to the exported functions.

### Non-blocking concerns

- [Verification] The prerequisite module loader and its tests are not present in this checkout; their behavior could only be checked against plan 4, not the merged implementation — [plan:7](/Users/gorantubic/Workspace/claude-config/.plans/20261206-155653-dashboard-page-markdown.md:7). Recheck the wiring and tests against the merged prerequisite before implementation.
- [Verification] `grep -c` succeeds for any positive count, including duplicate import lines — [plan:186](/Users/gorantubic/Workspace/claude-config/.plans/20261206-155653-dashboard-page-markdown.md:186). If exactly one import is intended, use a check that asserts the count is one.

### Edge cases the plan should address

- A test dashboard fails to bind because its chosen port is already in use — verify fixture ownership before interacting, so the browser test stops instead of acting on the existing server.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — prerequisite files are not yet present
- [ ] Reference implementation mirrored, deviations justified — pending the merged prerequisite
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code — pending the merged prerequisite
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-155653-dashboard-page-markdown.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Before any browser-test click or POST, require checking each test dashboard’s /api/state and confirming every project root belongs to that test’s fixture; stop if the check fails. (evidence: apps/dashboard/AGENTS.md:9; .plans/20261206-155653-dashboard-page-markdown.md:171)
2. Add ASD-STE100 doc comments for the newly exported inline(), md(), and mdLive() functions, and allow those additions to the otherwise unchanged renderer text. (evidence: AGENTS.md:31; apps/dashboard/page/app.js:397; apps/dashboard/page/app.js:461; apps/dashboard/page/app.js:518)

SHOULD FIX:
1. Require rechecking the module wiring and tests against the merged plan 4 implementation before implementation starts. (evidence: .plans/20261206-155653-dashboard-page-markdown.md:7)
2. If exactly one markdown import is intended, replace the grep count check with an assertion that fails for a count other than one. (evidence: .plans/20261206-155653-dashboard-page-markdown.md:186)

ADD THESE EDGE CASES:
- A test dashboard cannot bind because its chosen port is already in use; verify fixture ownership before interacting and stop if it does not match.

Do not change anything the validation did not flag.
```