## Plan validation (codex): 20261223-234650-all-groups-page.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data shape] R2 describes comparing a waiting PR’s base branch with another PR’s `head`, but the state PR’s `head` is a commit SHA, not a branch name — `apps/dashboard/routes/gh-lists.mjs:73` and `.plans/20261223-234650-all-groups-page.md:176` — stacked dependencies will be missed, changing both wait counts and merge order. Pass the actual head branch alongside the PR, including branches named by a plan’s `Branch` line, and test with the real state shape.
- [Missing PRs] R1 reads upgrade PRs only from `upgradeChat`, but that object is null when the upgrade run has no saved session; the existing UI falls back to `bootstrapRun.pr` and links to GitHub — `apps/dashboard/features/settings/routes.mjs:207` and `apps/dashboard/features/settings/panel.js:126` — an open upgrade PR can disappear from the merge list. Include the run’s PR when no matching chat exists, define its link behavior, and test that case.
- [Incomplete data] The page’s epic rendering does not require the per-epic read error, its age, or the number of missing tickets, and the group rendering does not require a warning for `sprintError` — `.plans/20261223-234650-all-groups-page.md:202`, `apps/dashboard/features/epics/epics-text.mjs:64`, and `.plans/20261223-234554-global-conductor-parent.md:64` — stale or incomplete facts can appear complete. Show those warnings and add rendering tests.
- [Project rules] The new server-logic tests are specified under `features/epics/`, while the root rule requires server or script logic tests in `apps/<app>/test/` or root `test/` — `AGENTS.md:14` and `.plans/20261223-234650-all-groups-page.md:117` — add qualifying tests in an allowed folder and include them in verification.
- [Project rules] The Groups icon is specified as an inline SVG in `page.html` — `.plans/20261223-234650-all-groups-page.md:197` — the dashboard rule requires page icons from `page/js/icons.js` and an icon placeholder in HTML — `apps/dashboard/AGENTS.md:29`. Register the shape in `ICONS`, use the placeholder, and update the affected tests.

### Non-blocking concerns

- [Dependency] The slot-shares implementation is not present in this checkout. Its planned contract supports the integration, but the final names and signatures cannot be verified until that prerequisite merges — `.plans/20261223-143555-group-slot-shares.md:66`. Recheck them against the merged code.
- [Diagnostics] `sprintsState()` is called again after the state build, so a failure in that second call is not necessarily the same failure already logged by the state build — `apps/dashboard/routes/project-state.mjs:78` and `.plans/20261223-234650-all-groups-page.md:186`. Define a redacted diagnostic for that failure.

### Edge cases the plan should address

- One PR URL appears under two registered projects or groups — deduplication must preserve applicable saved-order constraints and give deterministic ownership.
- A saved order and multiple dependency edges form a cycle — specify a deterministic edge processing order and test that every PR remains present.
- A failed sprint read or a partially read epic retains old facts — show that the displayed information is incomplete.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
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
Update the plan at .plans/20261223-234650-all-groups-page.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Pass the actual PR head branch to the stacked-dependency logic, including a branch named by a plan’s Branch line. Add a test using the real state shape: pr.head is a commit SHA and pr.base is a branch name. (Evidence: apps/dashboard/routes/gh-lists.mjs:73, apps/dashboard/features/plans/project-plans.mjs:38, .plans/20261223-234650-all-groups-page.md:176)
2. Include an open bootstrap upgrade PR when the run has no saved chat session. Define how that row opens on GitHub and test the fallback from upgradeChat to bootstrapRun. (Evidence: apps/dashboard/features/settings/routes.mjs:207, apps/dashboard/features/settings/panel.js:126)
3. Render each epic’s read error, read age and missing-ticket count, and show a warning when a group has sprintError. Add rendering tests so partial or stale data does not look complete. (Evidence: apps/dashboard/features/epics/epics-text.mjs:64, .plans/20261223-143554-global-conductor-parent.md:64, .plans/20261223-234650-all-groups-page.md:202)
4. Add tests for the new server logic in apps/dashboard/test/ or root test/, and include those tests in How to verify. (Evidence: AGENTS.md:14, .plans/20261223-234650-all-groups-page.md:117)
5. Register the Groups icon in page/js/icons.js and use the icon placeholder in page.html instead of adding an inline SVG. Update the affected tests. (Evidence: apps/dashboard/AGENTS.md:29, .plans/20261223-234650-all-groups-page.md:197)

SHOULD FIX:
1. Recheck the slot-shares function names and signatures against the prerequisite after it merges; its implementation is not yet in this checkout. (Evidence: .plans/20261223-143555-group-slot-shares.md:66)
2. Define a redacted diagnostic for a failure in the second sprintsState() call; the earlier state build may have succeeded. (Evidence: apps/dashboard/routes/project-state.mjs:78, .plans/20261223-234650-all-groups-page.md:186)

ADD THESE EDGE CASES:
- The same PR URL appears under multiple registered projects or groups: preserve applicable saved-order constraints and define deterministic ownership.
- Saved-order and dependency edges form a cycle: define deterministic edge processing and retain every PR.
- A failed sprint read or partially read epic retains old facts: visibly mark the information incomplete.

Do not change anything the validation did not flag.
```