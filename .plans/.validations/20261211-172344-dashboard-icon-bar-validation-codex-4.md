## Plan validation (codex): 20261211-172344-dashboard-icon-bar.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Integration] The plan relies on the existing header alignment observer without addressing its cached edge when the list is hidden and Files changed opens before the observer runs. `alignHeaderSwitch()` preserves its previous edge while `body.review` is set, and its update is driven by an asynchronous `ResizeObserver` — [top-menu.js:27](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/js/shell/top-menu.js:27), [top-menu.js:78](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/js/shell/top-menu.js:78), [plan:181](/Users/gorantubic/Workspace/claude-config/.plans/20261211-172344-dashboard-icon-bar.md:181) — a rapid hide followed by Files changed can retain the old list edge, contrary to the planned behavior. Specify how the sidebar visibility change updates or clears the cached edge synchronously, and test that sequence.

### Non-blocking concerns

- [Verification] The browser and native-menu behavior cannot be verified by this read-only review. The planned browser test and the owner’s Shipyard check after the build are needed to prove them.

### Edge cases the plan should address

- Hide the list and open Files changed before the resize observer callback runs; the header must fit its content and remain correct after returning to Plan.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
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
1. Specify how a sidebar visibility change synchronously updates or clears the header alignment’s cached edge before Files changed can preserve it. Add a test for hiding the list and immediately opening Files changed before the resize observer runs. (evidence: apps/dashboard/page/js/shell/top-menu.js:27, apps/dashboard/page/js/shell/top-menu.js:78, .plans/20261211-172344-dashboard-icon-bar.md:181)

SHOULD FIX:
1. Keep the browser test and the owner’s built Shipyard menu check as the verification for behavior that a read-only review cannot prove. (evidence: .plans/20261211-172344-dashboard-icon-bar.md:158)

ADD THESE EDGE CASES:
- Hide the list and open Files changed before the resize observer callback runs; the header must fit its content and remain correct after returning to Plan.

Do not change anything the validation did not flag.
```