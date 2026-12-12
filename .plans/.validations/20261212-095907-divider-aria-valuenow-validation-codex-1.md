## Plan validation (codex): 20261212-095907-divider-aria-valuenow.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The planned `.tsplit` observer updates the value when `#ptree` changes size, but does not update it when the window width changes while the tree keeps a fixed pixel width. The denominator changes without a tree resize, leaving `aria-valuenow` stale. — [.plans/20261212-095907-divider-aria-valuenow.md:91](/Users/gorantubic/Workspace/claude-config/.plans/20261212-095907-divider-aria-valuenow.md:91), [dividers.js:39](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/dividers.js:39) — Update the tree value on window resize too, and test that case.
- [Test isolation] The browser test directs the run to exercise the old app at the fixed port `4899`, without establishing that it is an isolated test dashboard. The requested views require interaction, which can affect the real dashboard or a stale server. — [.plans/20261212-095907-divider-aria-valuenow.md:141](/Users/gorantubic/Workspace/claude-config/.plans/20261212-095907-divider-aria-valuenow.md:141), [apps/dashboard/AGENTS.md:30](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:30) — Run the baseline and changed versions as separate test dashboards on free ports, and verify their project roots before interaction.

### Non-blocking concerns

- [Verification] `grep -c` succeeds when any one line contains `aria-valuenow`; it does not prove that all three page dividers have the attributes. The planned unit test does check each divider. — [.plans/20261212-095907-divider-aria-valuenow.md:151](/Users/gorantubic/Workspace/claude-config/.plans/20261212-095907-divider-aria-valuenow.md:151) — Remove the redundant grep or replace it with a check that proves the intended condition.

### Edge cases the plan should address

- A saved, fixed-width file list when only the viewport width changes — its percentage must update even if `ResizeObserver` does not report a pane-size change.
- Repeated Files changed redraws — confirm that the observer follows the replacement tree and does not retain obsolete observed trees.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-095907-divider-aria-valuenow.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update the .tsplit value on window resize even when #ptree keeps a fixed pixel width, and add a test for that case. Its percentage uses window width as the denominator, but the planned tree ResizeObserver alone does not detect a viewport-only change. (evidence: .plans/20261212-095907-divider-aria-valuenow.md:91; apps/dashboard/features/pr/dividers.js:39)
2. Replace the fixed-port old-app browser comparison with separate isolated baseline and changed test dashboards on free ports. Before interacting with either, verify that every project root in its /api/state belongs to its own test folder. (evidence: .plans/20261212-095907-divider-aria-valuenow.md:141; apps/dashboard/AGENTS.md:30)

SHOULD FIX:
1. Remove the redundant grep -c verification or replace it with a check that proves all three page dividers have the required attributes. A match on one line makes grep succeed. (evidence: .plans/20261212-095907-divider-aria-valuenow.md:151)

ADD THESE EDGE CASES:
- A saved, fixed-width file list when only the viewport width changes.
- Repeated Files changed redraws: confirm that observation follows the replacement tree and obsolete trees are not retained.

Do not change anything the validation did not flag.
```