## Plan validation (codex): 20261214-145138-test-workers-shipyard-view.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Project picker] The worker table lists each job’s project and suite without applying the project picker. The plan filters remote run rows, but passes the unfiltered workers answer to `workersHtml()` — `.plans/20261214-145138-test-workers-shipyard-view.md:140`, `.plans/20261214-145138-test-workers-shipyard-view.md:142`, `apps/dashboard/AGENTS.md:40` — jobs from hidden projects would remain visible in a view that lists runs. Filter the worker table’s job details by `scopeHas()` while retaining any intended machine-wide worker totals, and test a hidden project.
- [Headless verification] The Browser test requires a hand-started dashboard and `curl` worker requests, but gives no matching headless allow rules for those commands — `.plans/20261214-145138-test-workers-shipyard-view.md:180`, `.claude/settings.json:4` — the pipeline can stop as BLOCKED before the browser test. Specify executable commands and arrange matching allow rules through an authorized configuration change, or use an already allowed test harness that supplies the data.
- [Concurrent updates] The switch route writes a shared off list and then replaces the book’s set, but the plan does not serialize concurrent read-modify-write requests — `.plans/20261214-145138-test-workers-shipyard-view.md:77`, `.plans/20261214-145138-test-workers-shipyard-view.md:138` — two Settings clients can overwrite each other’s switches or leave the file and book with different values. Specify one serialized owner for the update, atomic persistence and in-memory update, and test overlapping requests and write failure.

### Non-blocking concerns

- [Unverified dependency] The coordinator feature and its API are not present in this checkout. The named plan waits for that work, but the actual signatures, response compatibility and consumer list cannot yet be verified — `.plans/20261214-145138-test-workers-shipyard-view.md:31`, `.plans/20261214-145138-test-workers-shipyard-view.md:136` — repeat those checks against the merged coordinator before implementation.
- [Test data] The test for loading an off worker describes the file as `["mini"]`, while the contract specifies an object with an `off` property — `.plans/20261214-145138-test-workers-shipyard-view.md:78`, `.plans/20261214-145138-test-workers-shipyard-view.md:156` — correct the fixture description.

### Edge cases the plan should address

- Multiple remote parts belonging to the same run with no local tickets — group them into one remote-only row.
- A partial Settings save followed by a retry — retain the successfully saved switch state so a later save does not revert it.
- A failed workers request during drawer polling — preserve the local line and suite display independently.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — coordinator implementation is not yet available
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — coordinator consumers require a post-merge check
- [ ] Wiring & registration matches the code — coordinator wiring requires a post-merge check
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run — Browser test commands lack matching rules
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261214-145138-test-workers-shipyard-view.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Apply the project picker to job details in the worker table, retain any intended machine-wide worker totals, and add a test with a hidden project's job. (evidence: .plans/20261214-145138-test-workers-shipyard-view.md:140, .plans/20261214-145138-test-workers-shipyard-view.md:142, apps/dashboard/AGENTS.md:40)
2. Specify executable Browser test setup and worker-request commands with matching headless allow rules through an authorized configuration change, or use an already allowed test harness that supplies the data. (evidence: .plans/20261214-145138-test-workers-shipyard-view.md:180, .claude/settings.json:4)
3. Serialize switch-list read-modify-write operations, keep the persisted list and book state consistent on success and write failure, and test overlapping requests. (evidence: .plans/20261214-145138-test-workers-shipyard-view.md:77, .plans/20261214-145138-test-workers-shipyard-view.md:138)

SHOULD FIX:
1. Require a post-merge check of the coordinator's actual signatures, response compatibility, wiring and consumers before implementation; these are not verifiable in the current checkout. (evidence: .plans/20261214-145138-test-workers-shipyard-view.md:31, .plans/20261214-145138-test-workers-shipyard-view.md:136)
2. Correct the switch-file test fixture to use the contracted object with an off property. (evidence: .plans/20261214-145138-test-workers-shipyard-view.md:78, .plans/20261214-145138-test-workers-shipyard-view.md:156)

ADD THESE EDGE CASES:
- Multiple remote parts of the same run with no local tickets produce one remote-only row.
- A partial Settings save followed by a retry preserves successfully saved switch state.
- A failed workers request leaves the local line and suite display usable.

Do not change anything the validation did not flag.
```