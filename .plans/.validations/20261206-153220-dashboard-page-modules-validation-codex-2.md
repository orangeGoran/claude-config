## Plan validation (codex): 20261206-153220-dashboard-page-modules.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- None.

### Non-blocking concerns

- [Verification] The browser comparison asks for identical Insights panels and period texts between the live dashboard and a test dashboard with made-up data. Those datasets can differ, so the comparison may fail for reasons unrelated to the change — `.plans/20261206-153220-dashboard-page-modules.md:172` and `.plans/20261206-153220-dashboard-page-modules.md:173` — compare layout and behavior using equivalent made-up data, or specify which data-dependent differences are expected.
- [Integration] The route table is not present in the current checkout. Its final row and handler signatures cannot be verified until the prerequisite plan merges — `.plans/20261206-153220-dashboard-page-modules.md:98` and `.plans/20261206-153220-dashboard-page-modules.md:112` — retain the instruction to inspect the merged implementation and check the new rows against it before implementation.
- [Owner decision] The choice between separate module requests and joining modules remains open. The plan correctly says to obtain the owner’s answer before pushing it to `main`, where its `Waits for` line could start it automatically — `.plans/20261206-153220-dashboard-page-modules.md:33`.

### Edge cases the plan should address

- Different data in the live and test dashboards — data-dependent panel values and empty states need an explicit comparison rule.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — the route table and router are pending the prerequisite merge.
- [ ] Reference implementation mirrored, deviations justified — final route-table integration remains unverified.
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code — final route-table integration remains unverified.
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
Update the plan at .plans/20261206-153220-dashboard-page-modules.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Make the browser comparison account for different datasets: use equivalent made-up data, or identify which data-dependent panel values and empty states can differ. (evidence: .plans/20261206-153220-dashboard-page-modules.md:172 and .plans/20261206-153220-dashboard-page-modules.md:173)
2. Keep the instruction to inspect the merged route table and verify the row and handler signatures before implementation; the route table is not yet present in the current checkout. (evidence: .plans/20261206-153220-dashboard-page-modules.md:98 and .plans/20261206-153220-dashboard-page-modules.md:112)
3. Obtain and record the owner’s answer on separate requests versus joined modules before pushing the plan to main. (evidence: .plans/20261206-153220-dashboard-page-modules.md:33)

ADD THESE EDGE CASES:
- The live dashboard and the test dashboard have different data, so panel values and empty states can differ even when the module change works.

Do not change anything the validation did not flag.
```