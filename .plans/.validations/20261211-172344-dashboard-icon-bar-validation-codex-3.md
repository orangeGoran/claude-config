## Plan validation (codex): 20261211-172344-dashboard-icon-bar.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The tour calls `showSideBar()` but does not leave the Board. The Board independently hides `aside`, so starting the tour from the Board leaves the plan-list and launch-bar targets without visible boxes — `apps/dashboard/page/js/setup/tour.js:29`, `apps/dashboard/page/js/ship/board.css:35`, `.plans/20261211-172344-dashboard-icon-bar.md:128` — make the tour leave the Board before it shows and spotlights the list, and test that path.

### Non-blocking concerns

- [Layout] The plan asks the browser test to check header alignment but gives no implementation step for changing `alignHeaderSwitch()` if needed. That function retains the last visible sidebar edge in review mode, while the new `sidehide` state can hide the sidebar independently — `apps/dashboard/page/js/shell/top-menu.js:27`, `.plans/20261211-172344-dashboard-icon-bar.md:166` — specify how alignment is recalculated when the sidebar is hidden and when Files changed opens.
- [Verification] The browser-test section says to stop the test server by PID but does not name the command. Its headless permission therefore cannot be verified from the plan — `.plans/20261211-172344-dashboard-icon-bar.md:183`, `.claude/settings.json:4`, `.claude/scripts/auto-pipeline.sh:76` — name an allowed cleanup method or document the required run permission.

### Edge cases the plan should address

- Start the tour while the Board is open — the Board’s own CSS continues to hide the tour’s sidebar targets.
- Hide the sidebar and immediately open Files changed — the header must not retain an obsolete sidebar edge.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-172344-dashboard-icon-bar.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the tour leave the Board before showing the sidebar, and add a test that starts the tour from the Board. Calling showSideBar() alone cannot override the Board's rule that hides aside. (evidence: apps/dashboard/page/js/setup/tour.js:29, apps/dashboard/page/js/ship/board.css:35, .plans/20261211-172344-dashboard-icon-bar.md:128)

SHOULD FIX:
1. Specify how alignHeaderSwitch() recalculates its edge when sidehide changes and when Files changed opens after the sidebar is hidden. (evidence: apps/dashboard/page/js/shell/top-menu.js:27, .plans/20261211-172344-dashboard-icon-bar.md:166)
2. Name the test-server PID cleanup command and ensure it has a headless allow rule, or document the required run permission. (evidence: .plans/20261211-172344-dashboard-icon-bar.md:183, .claude/settings.json:4, .claude/scripts/auto-pipeline.sh:76)

ADD THESE EDGE CASES:
- Start the tour while the Board is open and verify the sidebar and launch-bar targets are visible.
- Hide the sidebar and immediately open Files changed; verify the header does not retain an obsolete sidebar edge.

Do not change anything the validation did not flag.
```