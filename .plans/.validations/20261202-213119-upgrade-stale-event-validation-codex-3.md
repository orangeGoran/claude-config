## Plan validation (codex): 20261202-213119-upgrade-stale-event.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- None.

### Non-blocking concerns

- [Navigation] The notification can open the dashboard with the STALE row hidden. Step 6 uses only `?upgrade=<project>`, which has no page handler. Without `proj`, startup restores the saved project filter, and the run strip excludes other projects. — `.plans/20261202-213119-upgrade-stale-event.md:104`, `apps/dashboard/page/app.js:324`, `apps/dashboard/page/app.js:783`, `apps/dashboard/page/app.js:1092` — Add `proj=<project>` to the notification URL using the existing picker parameter, and assert it in the notification test.

### Edge cases the plan should address

- Click the stale-PR notification while another project or group is saved in the picker — the affected project's STALE row should be visible.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

Read-only review completed. Tests and browser behavior were not run; the plan's verification steps must prove runtime behavior.

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261202-213119-upgrade-stale-event.md. A validation found the issue below. Keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Add the existing proj=<project> parameter to the upgrade-stale notification URL in step 6, alongside upgrade=<project>. Update the notification test to assert the project parameter. Without proj, startup restores the saved project filter, which can hide the affected project's STALE row. No new page handler is needed. (Evidence: .plans/20261202-213119-upgrade-stale-event.md:104; apps/dashboard/page/app.js:324; apps/dashboard/page/app.js:783; apps/dashboard/page/app.js:1092.)

ADD THESE EDGE CASES:
- Click the stale-PR notification with another project or group saved in the picker; confirm that the affected project's STALE row is visible.

Do not change anything the validation did not flag.
```