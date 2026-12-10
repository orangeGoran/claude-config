## Plan validation (codex): 20261210-144631-dashboard-lane-chip-and-switch.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The proposed page handler starts each lane POST independently and waits only for the last promise. Rapid changes can complete out of order, so an earlier “fast” request can overwrite a later “full” choice. The launch wait can also finish while an earlier request is still in flight — `.plans/20261210-144631-dashboard-lane-chip-and-switch.md:161` — serialize changes per plan and wait for the complete sequence before launch; test delayed, reversed responses.
- [Error handling] The handler swallows rejected requests and does not check the result returned by `post()`. That function returns error responses rather than rejecting them, so launch can proceed with the previous lane after a failed save — `.plans/20261210-144631-dashboard-lane-chip-and-switch.md:161`, `apps/dashboard/page/app.js:4187` — surface save failures and prevent launch until the selected lane has been saved successfully.
- [Integration] The wait is added only to the plan-view launch handler. The existing bulk launch button posts selected plans separately, without waiting for lane changes — `apps/dashboard/page/app.js:4194`, `.plans/20261210-144631-dashboard-lane-chip-and-switch.md:161` — apply the same save barrier and failure handling to every page launch control.

### Non-blocking concerns

- [Future wiring] `routes/launch.mjs` and its test do not exist in this checkout. The predecessor plan specifies their creation, but their final signatures and wiring cannot yet be verified — `.plans/20261207-154301-dashboard-routes-launch.md:119` — retain the merged-code check and verify those claims after plan 3c lands.
- [Reference] The reference section calls the helper `fastLaunchOf(proj)`, while the implementation specifies a script path — `.plans/20261210-144631-dashboard-lane-chip-and-switch.md:93`, `.plans/20261210-144631-dashboard-lane-chip-and-switch.md:147` — make the reference consistent with `fastLaunchOf(script)`.

### Edge cases the plan should address

- Multiple rapid lane changes with responses completing out of order — the last visible choice must be the saved choice.
- A network failure or non-success lane response immediately before either launch control — the run must not silently use the previous choice.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-144631-dashboard-lane-chip-and-switch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Serialize lane changes per plan and make launch wait for the complete sequence, so an earlier request cannot overwrite the latest choice. Add a test with delayed responses completing out of order. (evidence: .plans/20261210-144631-dashboard-lane-chip-and-switch.md:161)
2. Handle both rejected requests and non-success responses from /api/lane. Show the failure and prevent launch until the selected lane is saved successfully; add tests. (evidence: .plans/20261210-144631-dashboard-lane-chip-and-switch.md:161; apps/dashboard/page/app.js:4187)
3. Apply the pending-save barrier and failure handling to the bulk launch button as well as the plan-view launch button, and test both paths. (evidence: apps/dashboard/page/app.js:4194; .plans/20261210-144631-dashboard-lane-chip-and-switch.md:161)

SHOULD FIX:
1. Recheck the launch module’s signatures and wiring after plan 3c lands; the module does not exist in the current checkout. (evidence: .plans/20261207-154301-dashboard-routes-launch.md:119)
2. Change the reference to fastLaunchOf(proj) to fastLaunchOf(script), consistent with the specified function signature. (evidence: .plans/20261210-144631-dashboard-lane-chip-and-switch.md:93; .plans/20261210-144631-dashboard-lane-chip-and-switch.md:147)

ADD THESE EDGE CASES:
- Rapid lane changes whose requests complete out of order.
- A network failure or non-success lane response immediately before either page launch control is used.

Do not change anything the validation did not flag.
```