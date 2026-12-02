## Plan validation (codex): 20261202-214358-conductor-board-columns.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Cache correctness] The cache key contains only the group and column, although the board setting can change. A read immediately after changing or clearing the board can return the previous board’s columns or tickets; an in-flight read can also repopulate stale data. — `.plans/20261202-214358-conductor-board-columns.md:40`, `.plans/20261202-214358-conductor-board-columns.md:109` — Key or invalidate the cache by board identity, handle in-flight changes, and test switching and clearing the board.
- [Integration] The plan calls for `groupProjects(group)` with one argument, but the existing function requires `stateProjects` and calls `.filter()` on it. — `apps/dashboard/server.mjs:1607`, `.plans/20261202-214358-conductor-board-columns.md:109` — Obtain and pass the project collection in the form expected by the merged base, and check its result before using the first project.
- [Overlap correctness] The plan does not specify how to adapt `sprintOverlaps(name, tickets, others)` or preserve its uncertain matches for bare ticket references. The 3c contract says those matches are “may be,” while the board contract represents every match as definite. — `.plans/20261130-150001-conductor-sprints.md:60`, `.plans/20261202-214358-conductor-board-columns.md:42` — Specify the arguments, adaptation of `loadSprints()` results, and how uncertain matches reach the CLI and owner; test a bare-reference match.
- [Error handling] The existing CLI prints the HTTP status before the error, but the new plan’s error output and end-to-end assertions omit it. Following the existing shared `call()` makes those assertions fail. — `apps/dashboard/dash.mjs:39`, `.plans/20261202-214358-conductor-board-columns.md:111` — Align the contract and tests with the shared CLI behavior, or explicitly specify and justify a change to it.

### Non-blocking concerns

- [Reference] The parent plan has no 3c-2 entry to mark built, despite the proposed edit. — `.plans/20261129-172836-conductor-parent.md:32`, `.plans/20261202-214358-conductor-board-columns.md:113` — Specify how to add or update the entry after the prerequisite merges.
- [Verification] The sprint implementation and 3b interfaces are not present in this checkout, so their final signatures and wiring are not verified. The prerequisite’s merge and a review of its actual implementation would prove them. — `.plans/20261202-214358-conductor-board-columns.md:5`, `.plans/20261130-150001-conductor-sprints.md:167`

### Edge cases the plan should address

- A sprint is proposed, confirmed, or ended during the board cache lifetime — cached `alsoIn` data can be stale even when the board has not changed.
- The owner cancels the board prompt — cancellation must not clear the saved board.
- More than 200 returned project items include skipped item types — define whether the limit and `full` warning count all returned items or only eligible issues.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261202-214358-conductor-board-columns.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Key or invalidate the board cache by board identity, prevent an old in-flight read from restoring stale results, and test switching and clearing the board. (evidence: .plans/20261202-214358-conductor-board-columns.md:40, .plans/20261202-214358-conductor-board-columns.md:109)
2. Specify how readBoard obtains and passes the project collection required by groupProjects, and handle an absent first project. Recheck the signature against the merged prerequisite. (evidence: apps/dashboard/server.mjs:1607, .plans/20261202-214358-conductor-board-columns.md:109)
3. Specify the arguments to sprintOverlaps, the adaptation of loadSprints results, and how uncertain bare-reference matches reach the CLI and owner. Add a test for a bare-reference match. (evidence: .plans/20261130-150001-conductor-sprints.md:60, .plans/20261202-214358-conductor-board-columns.md:42)
4. Align the new CLI error contract and tests with the status prefix produced by the shared call function, or explicitly specify and justify changing that behavior. (evidence: apps/dashboard/dash.mjs:39, .plans/20261202-214358-conductor-board-columns.md:111)

SHOULD FIX:
1. Specify how to add or update the 3c-2 parent-plan entry, which is absent in the current parent. (evidence: .plans/20261129-172836-conductor-parent.md:32, .plans/20261202-214358-conductor-board-columns.md:113)
2. Check the actual sprint and 3b interfaces after the prerequisite merges before relying on their planned signatures. (evidence: .plans/20261202-214358-conductor-board-columns.md:5, .plans/20261130-150001-conductor-sprints.md:167)

ADD THESE EDGE CASES:
- A sprint is proposed, confirmed, or ended during the board cache lifetime: keep overlap information current.
- The owner cancels the board prompt: retain the saved setting.
- More than 200 returned project items include skipped item types: define the limit and full-warning semantics.

Do not change anything the validation did not flag.
```