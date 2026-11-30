## Plan validation (codex): 20261130-150001-conductor-sprints.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data integrity] Checkpoint state is cleaned up only after `sprintTick()` finds an active sprint. If the last sprint ends or its file is removed, the early return and the `if (st)` call skip cleanup. Reusing that name can suppress the new sprint’s checkpoint events and notifications. — `.plans/20261130-150001-conductor-sprints.md:168` — Run cleanup even when a group has no active sprint, and test ending or deleting the last sprint followed by reuse of its name.
- [Verification] The final check searches for `sprintTick(g)`, but the specified call is `sprintTick(g, st)`, so the command fails for the implementation the plan describes. — `.plans/20261130-150001-conductor-sprints.md:168`, `.plans/20261130-150001-conductor-sprints.md:259` — Update the check to match the intended call.
- [Integration] Step 5 represents unreadable or oversized files as a sprint with only an error, but then passes every such object to `sprintView()`, which expects tickets and checkpoints. The surrounding catch can consequently hide *all* sprints instead of showing the damaged file with its error. — `.plans/20261130-150001-conductor-sprints.md:164`, `.plans/20261130-150001-conductor-sprints.md:166` — Define a complete safe error shape or handle error-only entries separately, and test that a damaged file does not hide a valid sprint.

### Non-blocking concerns

- [Future base] The 3b and watcher follow-up integration cannot yet be verified against implemented code. Step 0 checks for their symbols, but their final signatures and control flow must also be checked after they merge. — `.plans/20261130-150001-conductor-sprints.md:34`, `.plans/20261130-150001-conductor-sprints.md:160` — Retain the base check and reconcile the plan with the merged implementations.
- [Tests] The route cases do not specify validation and cross-origin coverage for every new endpoint and method. — `.plans/20261130-150001-conductor-sprints.md:219` — Add the applicable success, validation, forbidden and missing-resource cases for each route.

### Edge cases the plan should address

- The last active sprint is ended or deleted, then a new sprint uses the same name — stale checkpoint IDs must not suppress its notifications.
- An unreadable or oversized sprint file exists beside a valid active sprint — the valid sprint and the damaged file’s error must both remain visible.
- Two proposals or a proposal and confirmation overlap — preserve the owner’s confirmed text and return a conflict for the losing write.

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
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-150001-conductor-sprints.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Run checkpoint-state cleanup even when a group has no active sprint. Add a test that ends or deletes the last sprint, reuses its name, and verifies that the new sprint can emit its checkpoint events and notifications. (evidence: .plans/20261130-150001-conductor-sprints.md:168)
2. Change the final sprintTick grep check to match the specified sprintTick(g, st) call. (evidence: .plans/20261130-150001-conductor-sprints.md:168 and .plans/20261130-150001-conductor-sprints.md:259)
3. Define a complete safe shape for unreadable or oversized sprint files, or handle them separately before sprintView(). Test that the damaged file's error and a valid sprint remain visible together. (evidence: .plans/20261130-150001-conductor-sprints.md:164 and .plans/20261130-150001-conductor-sprints.md:166)

SHOULD FIX:
1. After plans 3b and the watcher follow-up merge, reconcile their actual signatures and control flow with the integration steps. (evidence: .plans/20261130-150001-conductor-sprints.md:34 and .plans/20261130-150001-conductor-sprints.md:160)
2. Add applicable success, validation, forbidden and missing-resource tests for each new route and method. (evidence: .plans/20261130-150001-conductor-sprints.md:219)

ADD THESE EDGE CASES:
- End or delete the last active sprint, then reuse its name.
- Place an unreadable or oversized sprint file beside a valid active sprint.
- Overlap two proposals, or a proposal and confirmation, and verify that the confirmed text survives and the losing write reports a conflict.

Do not change anything the validation did not flag.
```