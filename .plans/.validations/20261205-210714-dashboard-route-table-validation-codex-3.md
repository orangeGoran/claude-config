## Plan validation (codex): 20261205-210714-dashboard-route-table.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Testing] The browser comparison uses one throwaway HOME and project for both dashboards. Settings and chat operations can change shared state between the two observations, making a difference in behavior difficult to distinguish from a difference in starting state. The dashboards have separate per-port relay directories, but other state is shared. — `.plans/20261205-210714-dashboard-route-table.md:145`; `apps/dashboard/server.mjs:5453` — Use separate, equivalent test homes and project copies, or reset the shared state before each comparison.
- [Verification] The claim that no user, script, or agent sends the requests whose responses change cannot be proved from the repository alone. — `.plans/20261205-210714-dashboard-route-table.md:71`; `changelog.d/README.md:35` — Qualify the claim as repository callers checked, and consider the documented audience rule when writing the entry.

### Edge cases the plan should address

- Repeat the same browser action from equivalent initial state on each dashboard, including Settings Save and chat send, so the comparison can detect a regression.
- Exercise a known wildcard route with a POST body of `null`: it must retain the existing route’s behavior without entering POST body parsing.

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
- [x] “How to verify” commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261205-210714-dashboard-route-table.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Give the old and new browser-test dashboards equivalent, isolated starting state, or reset the shared state before each comparison. The current test shares one HOME and project while performing writes. (evidence: .plans/20261205-210714-dashboard-route-table.md:145; apps/dashboard/server.mjs:5453)
2. Qualify the claim that no user, script, or agent sends the requests whose responses change: repository searches cannot establish behavior of external callers. Apply the documented audience rule when writing the changelog entry. (evidence: .plans/20261205-210714-dashboard-route-table.md:71; changelog.d/README.md:35)

ADD THESE EDGE CASES:
- Repeat Settings Save and chat send from equivalent initial state on each browser-test dashboard.
- Test a POST with a JSON null body to a known wildcard route and confirm that it retains the existing route behavior without POST body parsing. (evidence: apps/dashboard/server.mjs:7680; .plans/20261205-210714-dashboard-route-table.md:89)

Do not change anything the validation did not flag.
```