## Plan validation (codex): 20261206-210252-dashboard-routes-github.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] Step 6 deletes `localLocks`, although the module receives it through `CTX` and other server code uses the same lock — `.plans/20261206-210252-dashboard-routes-github.md:131`, `apps/dashboard/server.mjs:5226` — deleting it leaves the `CTX` reference undefined and breaks startup. Keep the existing `localLocks` declaration in `server.mjs`.
- [Tests] Step 6 runs the route-table tests after removing the rows, but updates the test that reads those rows only in step 7 — `.plans/20261206-210252-dashboard-routes-github.md:132`, `apps/dashboard/test/dashboard.test.mjs:2218` — the specified intermediate test fails because it still extracts the deleted rows from `server.mjs`. Update that test before running it.
- [Headless permissions] The browser test requires `cp -R` and a `git worktree` command without matching run allow rules — `.plans/20261206-210252-dashboard-routes-github.md:183`, `.claude/settings.json:28`, `.claude/scripts/auto-pipeline.sh:71` — the headless run can stop as BLOCKED. Provide permitted commands and matching rules, or use an already permitted test harness.
- [Browser fixture] Copying a fixture containing linked Git worktrees with `cp -R` does not relocate their Git metadata paths — `.plans/20261206-210252-dashboard-routes-github.md:183`, `apps/dashboard/server.mjs:3125` — the copies can point back to the original fixture, so the two dashboards do not have independent worktrees and Discard can affect the wrong copy. Create the repo and linked worktrees independently in each fixture, or repair and verify all Git worktree metadata before testing.

### Non-blocking concerns

- [References] The route modules and context are not present in this checkout; they depend on plans 2 and 3a landing first — `.plans/20261206-210252-dashboard-routes-github.md:5`, `.plans/20261206-210252-dashboard-routes-github.md:116`. Their final interfaces cannot be verified until those plans merge; retain the planned integration check.

### Edge cases the plan should address

- A copied or relocated linked worktree must resolve its Git directory and common directory inside its own fixture before any Discard action.
- A missing `localLocks` context key must fail the startup check, while the existing shared lock remains available to both the server and the route module.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-210252-dashboard-routes-github.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep the existing localLocks declaration in server.mjs when deleting the local changes section, so CTX and the server continue to share the lock. (evidence: .plans/20261206-210252-dashboard-routes-github.md:131; apps/dashboard/server.mjs:5226)
2. Update the route-table source-text test before running it after the rows move, or move that test run after the test update. (evidence: .plans/20261206-210252-dashboard-routes-github.md:132; apps/dashboard/test/dashboard.test.mjs:2218)
3. Give the browser fixture setup commands matching headless allow rules, or replace them with an already permitted harness; cover both cp -R and the git worktree command. (evidence: .plans/20261206-210252-dashboard-routes-github.md:183; .claude/settings.json:28; .claude/scripts/auto-pipeline.sh:71)
4. Create each browser fixture's repository and linked worktrees independently, or repair and verify all Git worktree metadata after copying, so each dashboard operates only on its own fixture. (evidence: .plans/20261206-210252-dashboard-routes-github.md:183; apps/dashboard/server.mjs:3125)

SHOULD FIX:
1. Retain the integration check against the actual merged route-module interfaces, which cannot be verified in the current checkout. (evidence: .plans/20261206-210252-dashboard-routes-github.md:5; .plans/20261206-210252-dashboard-routes-github.md:116)

ADD THESE EDGE CASES:
- Verify that each linked worktree's Git directory and common directory are inside its own browser fixture before Discard.
- Verify that a missing localLocks context key fails startup and that the server and route module share the existing lock.

Do not change anything the validation did not flag.
```