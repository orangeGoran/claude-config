## Plan validation (codex): 20261206-160714-dashboard-routes-sprints.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Tests] The context test passes the `fakeCtx` function to `contextProblems`, but the planned helper returns the context object and plan 2 specifies that a non-object context is rejected — `.plans/20261206-160714-dashboard-routes-sprints.md:124`, `.plans/20261206-160714-dashboard-routes-sprints.md:126`, `.plans/20261206-155243-dashboard-server-context.md:106` — The test cannot produce the expected `[]` as written — Call `fakeCtx()` and remove `conductorSoon` from a separate returned object.

### Non-blocking concerns

- [References] The parent says eight sprint rows, while the child lists seven and the current handler has one GET and six POST rows — `.plans/20261205-210714-dashboard-split-parent.md:31`, `apps/dashboard/server.mjs:7801`, `apps/dashboard/server.mjs:8051` — Correct the parent’s count.
- [Verification] The route table, context checker, and Fleet module do not exist in this checkout because plans 1 and 2 have not landed. Their final wiring and signatures are not verified; compare them with the merged code before implementation as step 1 requires — `.plans/20261206-160714-dashboard-routes-sprints.md:104`.

### Edge cases the plan should address

- A valid GET whose state build fails — Assert the fixed 500 response and that it contains no internal error text; the current handler catches that failure at `apps/dashboard/server.mjs:7806`.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-160714-dashboard-routes-sprints.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the context completeness test to pass fakeCtx(), not the fakeCtx function, and remove conductorSoon from a separate returned context object. (evidence: .plans/20261206-160714-dashboard-routes-sprints.md:124, .plans/20261206-160714-dashboard-routes-sprints.md:126, .plans/20261206-155243-dashboard-server-context.md:106)

SHOULD FIX:
1. Correct the parent plan’s sprint route count from eight to seven. (evidence: .plans/20261205-210714-dashboard-split-parent.md:31, apps/dashboard/server.mjs:7801, apps/dashboard/server.mjs:8051)

ADD THESE EDGE CASES:
- For a valid GET /api/sprint request, make the state build fail and assert the fixed 500 response contains no internal error text. (evidence: apps/dashboard/server.mjs:7806)

Do not change anything the validation did not flag.
```