## Plan validation (codex): 20261210-152641-dotdot-folder-publish.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The planned change does not produce a usable link for `..cache` with the repository’s report server. Its report route requires the project name to start with a letter, digit, `_`, or `-`, so it returns 404 for `..cache`; `publish()` then returns `url: null`. The proposed test’s server returns 200 for every path and cannot detect this. — `apps/dashboard/server.mjs:8248`, `apps/dashboard/server.mjs:8295`, `skills/browser-usability-test/scripts/publish.mjs:20`, `.plans/20261210-152641-dotdot-folder-publish.md:65` — The stated link outcome remains broken in the normal integration. Either extend the plan to make the report server safely serve the folder and test the integration, or explicitly narrow the goal to correcting classification and record the remaining user-visible limitation.

### Non-blocking concerns

- [Test isolation] The test deletes `QA_REPORTS_PORT` after changing it, even if it had a prior value. Restore the prior value in `finally` so later tests inherit the original environment. — `.plans/20261210-152641-dotdot-folder-publish.md:65`, `skills/browser-usability-test/scripts/publish.mjs:10`.

### Edge cases the plan should address

- A `..cache` report requested through the actual report server — the mock’s unconditional 200 does not establish that the generated link works.
- An existing `QA_REPORTS_PORT` value — the test should restore it after completion or failure.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261210-152641-dotdot-folder-publish.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Resolve the mismatch between the stated link outcome and the report server: either plan a safe server change and an integration test that proves a ..cache report can be served, or explicitly narrow the goal to classification and record that the normal server still returns no link. Account for the dashboard restart rule if the server changes. The proposed unconditional-200 mock does not test the actual route. (evidence: apps/dashboard/server.mjs:8248, apps/dashboard/server.mjs:8295, skills/browser-usability-test/scripts/publish.mjs:20, .plans/20261210-152641-dotdot-folder-publish.md:65)

SHOULD FIX:
1. Preserve and restore the previous QA_REPORTS_PORT value in the test's finally block instead of always deleting it. (evidence: .plans/20261210-152641-dotdot-folder-publish.md:65, skills/browser-usability-test/scripts/publish.mjs:10)

ADD THESE EDGE CASES:
- Request a ..cache report through the actual report server, or explicitly document that this remains unsupported if the goal is narrowed.
- Start the test with QA_REPORTS_PORT already set and restore that value after completion or failure.

Do not change anything the validation did not flag.
```