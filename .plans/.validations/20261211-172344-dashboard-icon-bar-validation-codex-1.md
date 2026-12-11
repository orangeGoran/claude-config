## Plan validation (codex): 20261211-172344-dashboard-icon-bar.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The narrow-screen `#side` handler hides the list for any click inside an `.item`, including a queue checkbox. The existing row handler explicitly ignores checkbox clicks, which queue a plan rather than open it — [plan:117](/Users/gorantubic/Workspace/claude-config/.plans/20261211-172344-dashboard-icon-bar.md:117), [plans.js:457](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/js/ship/plans.js:457) — users would lose the list while selecting plans. Hide it only after a row successfully opens, and test checkbox and other row controls separately.
- [Integration] The icon bar shifts the sidebar away from the viewport’s left edge, but the divider still passes the absolute pointer `clientX` as the sidebar width — [selected-lines.js:60](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/js/files/selected-lines.js:60), [plan:120](/Users/gorantubic/Workspace/claude-config/.plans/20261211-172344-dashboard-icon-bar.md:120) — dragging the divider would add the icon bar’s width to the sidebar and save the wrong width. Calculate the width relative to the sidebar’s left edge and cover pointer dragging and persisted width.

### Non-blocking concerns

- [Verification] The plan asks the browser test to check header alignment but does not specify a change for `alignHeaderSwitch()` or its stored edge when the sidebar is hidden and Files changed opens — [top-menu.js:27](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/js/shell/top-menu.js:27), [plan:162](/Users/gorantubic/Workspace/claude-config/.plans/20261211-172344-dashboard-icon-bar.md:162). Verify both transitions, including entering Files changed with the list already hidden, and adjust the alignment if needed.
- [Verification] The Shipyard shortcut behavior requires a built app; the plan defers that check to the owner — [plan:153](/Users/gorantubic/Workspace/claude-config/.plans/20261211-172344-dashboard-icon-bar.md:153). Keep it visible as an open item. Actual AppKit shortcut behavior is not verified by this read-only review.

### Edge cases the plan should address

- On a narrow screen, queue a plan with its checkbox without opening a row or hiding the list.
- Drag the divider after adding the icon bar, reload, and confirm the saved sidebar width matches the dragged width.
- Enter and leave Files changed after hiding the list; check that the header switch fits and does not retain a stale alignment.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261211-172344-dashboard-icon-bar.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the narrow-screen hide behavior so it runs only after a sidebar row successfully opens, not when its queue checkbox or another row control is used. Add a test for the checkbox path. (evidence: .plans/20261211-172344-dashboard-icon-bar.md:117; apps/dashboard/page/js/ship/plans.js:457)
2. Update the sidebar divider drag calculation to measure the pointer relative to the sidebar's left edge after the icon bar is inserted. Add checks for dragging and the width restored after reload. (evidence: apps/dashboard/page/js/files/selected-lines.js:60; .plans/20261211-172344-dashboard-icon-bar.md:120)

SHOULD FIX:
1. Specify verification of header-switch alignment when the list is hidden before entering Files changed, and adjust the stored edge if that transition needs it. (evidence: apps/dashboard/page/js/shell/top-menu.js:27; .plans/20261211-172344-dashboard-icon-bar.md:162)
2. Keep the built Shipyard shortcut check as an explicit open item; the source-level key test cannot verify AppKit behavior. (evidence: .plans/20261211-172344-dashboard-icon-bar.md:153)

ADD THESE EDGE CASES:
- Queue a plan on a narrow screen without opening its row or hiding the list.
- Drag the divider with the icon bar present, reload, and check the restored width.
- Enter and leave Files changed after hiding the list, and check header alignment.

Do not change anything the validation did not flag.
```