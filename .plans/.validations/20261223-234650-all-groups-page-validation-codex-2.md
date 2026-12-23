## Plan validation (codex): 20261223-234650-all-groups-page.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Project rules] The plan adds an inline SVG for the Groups icon, but the dashboard requires new icon shapes in `ICONS` and `{{ico:<name>}}` in `page.html` — `.plans/20261223-234650-all-groups-page.md:202`, `apps/dashboard/AGENTS.md:29` — following the step breaks the icon rule — add the shape to `page/js/icons.js`, use the HTML marker, and update the affected files and tests.
- [Project picker] The plan filters the displayed running plans by project but keeps each group’s unfiltered `used` count and sums those counts in the heading — `.plans/20261223-234650-all-groups-page.md:209`, `.plans/20261223-234650-all-groups-page.md:211`, `apps/dashboard/AGENTS.md:45` — selecting one project can show a run count that includes hidden projects, contrary to the picker rule — define scoped counts for the page while keeping the API’s group-wide slot facts, and test a group with two projects.
- [Headless verification] The browser test requires running a new Node setup script, but gives no command or matching headless allow rule — `.plans/20261223-234650-all-groups-page.md:268`, `.claude/scripts/auto-pipeline.sh:83`, `.claude/scripts/auto-pipeline.sh:570` — the run can stop as BLOCKED before the browser test — specify an executable setup and teardown workflow using commands allowed by the run, or arrange the required allow rules through an authorized owner-by-hand step. Also specify the PID-based stop command and verify its permission.
- [Tests for logic changes] The new server logic tests are placed under `features/epics/`, while the root hard rule requires tests for server or script logic in `apps/dashboard/test/` or root `test/` — `.plans/20261223-234650-all-groups-page.md:121`, `AGENTS.md:14` — the plan does not satisfy that rule — add coverage in an allowed test folder and include it in verification, while retaining feature tests where useful.

### Non-blocking concerns

- [Refresh] The plan stops requests while the document is hidden but does not state how polling resumes when the tab becomes visible — `.plans/20261223-234650-all-groups-page.md:213` — specify a visibility-change wake-up and test it, including an outstanding request.
- [Time values] `ago()` takes milliseconds, but an epic’s movement time is an ISO string — `apps/dashboard/features/epics/epics-text.mjs:13`, `apps/dashboard/features/epics/epics.mjs:118` — specify parsing the movement timestamp before calling `ago()`, and test the rendered age.
- [Dependency] The slot-shares implementation is not present in the current checkout. Its proposed API and files were checked against its plan, but their final signatures cannot be verified until that plan merges — `.plans/20261223-143555-group-slot-shares.md:114`, `.plans/20261223-143555-group-slot-shares.md:143`.

### Edge cases the plan should address

- A project pick selects one of two projects in the same group — the displayed run count must follow the pick.
- The browser tab is hidden when a refresh is due, then shown again — the page must resume updating.
- An epic movement has a valid ISO timestamp — its age must render as a number, not `NaN`.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261223-234650-all-groups-page.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the inline Groups SVG with a new ICONS entry and a {{ico:<name>}} marker in page.html. Update the affected files and tests. (evidence: .plans/20261223-234650-all-groups-page.md:202; apps/dashboard/AGENTS.md:29)
2. Define project-scoped displayed run counts and heading totals while retaining group-wide slot facts in the API. Test a group with two projects and one project selected. (evidence: .plans/20261223-234650-all-groups-page.md:209; .plans/20261223-234650-all-groups-page.md:211; apps/dashboard/AGENTS.md:45)
3. Specify an executable browser-test setup and PID-based teardown with commands that have headless allow rules, or arrange the required rules through an authorized owner-by-hand step. (evidence: .plans/20261223-234650-all-groups-page.md:268; .claude/scripts/auto-pipeline.sh:83; .claude/scripts/auto-pipeline.sh:570)
4. Add coverage for the new server logic in apps/dashboard/test/ or root test/, and include it in verification. Feature-local tests may remain as additional coverage. (evidence: .plans/20261223-234650-all-groups-page.md:121; AGENTS.md:14)

SHOULD FIX:
1. Specify how polling resumes on visibilitychange, including when a request is already in flight, and test it. (evidence: .plans/20261223-234650-all-groups-page.md:213)
2. Parse an epic movement's ISO timestamp to milliseconds before passing it to ago(), and test the rendered age. (evidence: apps/dashboard/features/epics/epics-text.mjs:13; apps/dashboard/features/epics/epics.mjs:118)
3. Recheck the slot-shares files and signatures after the prerequisite plan merges. (evidence: .plans/20261223-143555-group-slot-shares.md:114; .plans/20261223-143555-group-slot-shares.md:143)

ADD THESE EDGE CASES:
- A project pick selects one of two projects in the same group.
- The tab becomes visible after a refresh was due while hidden.
- An epic movement has a valid ISO timestamp.

Do not change anything the validation did not flag.
```