## Plan validation (codex): 20261205-210714-dashboard-route-table.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- None.

### Non-blocking concerns

- [Verification] The browser test requires “no 404 in the server log,” but the dashboard’s 404 response does not log the request — `apps/dashboard/server.mjs:8160`; `.plans/20261205-210714-dashboard-route-table.md:145` — Inspect browser network responses instead.
- [Coverage] A path found by `grep` is not necessarily an HTTP call or proof that the relevant method and behavior are tested. The inventory also permits untested side-effecting routes to remain open — `.plans/20261205-210714-dashboard-route-table.md:92`; `apps/dashboard/test/dashboard.test.mjs:2329` — Inspect each match and record the method and assertion. Add safe coverage for any uncovered side-effecting route where feasible.
- [Changelog] The plan assumes no external user or agent sends the affected requests, but the cited searches cover only selected callers — `.plans/20261205-210714-dashboard-route-table.md:70`; `changelog.d/README.md:44` — Treat that assumption as unverified and choose the audience under the changelog guidance if external use cannot be ruled out.

### Edge cases the plan should address

- An unknown POST with a JSON `null` body — the current body parsing reaches `b.project` and returns 500; the proposed lookup returns 404 before reading the body. Document this consequence of the intended 404 change and test it.
- Reversed wildcard and method-specific row order — the table validator should reject the overlap regardless of which row comes first.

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

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261205-210714-dashboard-route-table.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Check browser network responses for unexpected 404s instead of relying on the server log, which does not log the default 404 response. (evidence: apps/dashboard/server.mjs:8160; .plans/20261205-210714-dashboard-route-table.md:145)
2. Inspect route inventory matches to confirm an HTTP call, method and assertion; add safe coverage for uncovered side-effecting routes where feasible. A path match can appear only in a comment. (evidence: .plans/20261205-210714-dashboard-route-table.md:92; apps/dashboard/test/dashboard.test.mjs:2329)
3. Mark external use of the changed responses as unverified and choose the changelog audience under the project guidance if external use cannot be ruled out. (evidence: .plans/20261205-210714-dashboard-route-table.md:70; changelog.d/README.md:44)

ADD THESE EDGE CASES:
- Document and test that an unknown POST with a JSON null body changes from 500 to 404 because route lookup now occurs before body parsing. (evidence: apps/dashboard/server.mjs:7884; .plans/20261205-210714-dashboard-route-table.md:89)
- Test that routeProblems rejects a wildcard and method-specific row for the same path in either order. (evidence: .plans/20261205-210714-dashboard-route-table.md:80)

Do not change anything the validation did not flag.
```