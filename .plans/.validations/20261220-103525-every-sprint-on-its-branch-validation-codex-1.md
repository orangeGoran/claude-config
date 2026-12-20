## Plan validation (codex): 20261220-103525-every-sprint-on-its-branch.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] Confirm accepts any existing `sprint/<name>` branch as a successful retry. A failed Confirm can leave branches behind, a proposed sprint can then be discarded and proposed again, and the dashboard never deletes sprint branches. A later proposal can therefore start on unrelated or stale work — `apps/dashboard/features/sprints/sprint-branch.mjs:103`, `apps/dashboard/features/sprints/routes.mjs:579`, `docs/plans-dashboard.md:1542` — define how Confirm distinguishes branches made for this proposal from pre-existing branches, refuse or explicitly resolve ambiguous branches, and test discard and reproposal without deleting or moving existing work.
- [State transitions] The plan writes `Kind: branch` when a proposal is created, but leaves End unchanged. The status route permits ending a proposed sprint and emits a long-sprint end event; the conductor then starts merge-back even though Confirm may never have made the branches. A no-Kind proposal has a related inconsistency: its event uses the proposed `long` value, but after End it parses as `short` — `.plans/20261220-103525-every-sprint-on-its-branch.md:101`, `.plans/20261220-103525-every-sprint-on-its-branch.md:106`, `apps/dashboard/features/sprints/routes.mjs:428`, `apps/dashboard/features/conductor/conductor.mjs:464` — define and test End of an unconfirmed proposal, including one left after a partial branch failure, so it does not initiate a misleading merge-back.
- [Breaking changes] Making `sprintStatus` async changes every direct `setStatus()` call to return a Promise, including Pause, Resume, End and refusals. The plan names only some existing tests for conversion; the no-watcher-lock test and other direct calls still inspect the return synchronously — `apps/dashboard/features/sprints/routes-sprints.test.mjs:853`, `apps/dashboard/features/sprints/routes-sprints.test.mjs:885`, `apps/dashboard/features/sprints/routes-sprints.test.mjs:910` — update every direct caller and its assertions, and supply branch-capable context where Confirm now needs it.
- [Error handling] The new async Confirm path can throw during branch setup or the subsequent file write. The server’s outer catch returns `String(e)` to the client, potentially exposing internal paths or other error details; the plan specifies only expected branch-result errors — `apps/dashboard/server.mjs:706`, `apps/dashboard/features/conductor/conductor.mjs:754`, `.plans/20261220-103525-every-sprint-on-its-branch.md:106` — catch unexpected Confirm failures at a named route boundary, return a fixed safe error, redact any logged detail, preserve retry behavior, and test a thrown failure after a partial branch operation.
- [Verification] Both final `grep` commands have their success condition reversed: a match exits 0 and no match exits 1. The first also uses basic `grep`, where `|` is literal, so it does not test the stated alternatives — `.plans/20261220-103525-every-sprint-on-its-branch.md:173`, `apps/dashboard/features/conductor/conductor.mjs:450` — replace them with permitted checks that exit nonzero when the prohibited text remains and zero when it is absent.

### Non-blocking concerns

- [Parent plan] The child does not have a `Parent` header, and the parent still records the earlier per-sprint Kind decision as current — `.plans/20261220-103525-every-sprint-on-its-branch.md:3`, `.plans/20261129-172836-conductor-parent.md:24` — add the parent link and reconcile the parent’s recorded decision with the newer owner decision.
- [Documentation] The planned documentation edits do not explicitly cover the existing instruction that the conductor runs `sprint-branch` after Confirm or the description of hand-made long sprint files — `docs/plans-dashboard.md:1450`, `docs/plans-dashboard.md:1452` — include these passages in the current-state update.
- [File size] The route module is already near the dashboard’s approximately 800-line limit, and the plan adds logic there without naming a split or report item — `apps/dashboard/features/sprints/routes.mjs:1`, `apps/dashboard/AGENTS.md:15` — plan a split if the change crosses the limit, or record it as an open item.
- [Unverified live data] The stated counts and kinds of existing sprint files are not verified by this review. A read of those files within the owner’s session would establish the migration inventory — `.plans/20261220-103525-every-sprint-on-its-branch.md:24`.

### Edge cases the plan should address

- Two Confirm requests, or Confirm concurrent with Discard or an edit — ensure only one status event is emitted and explain how any branches left by the losing operation are identified on retry.
- A deadline or checkpoint passes while the multi-repo Git operation runs — decide whether activation must recheck the times before writing the status.
- The dialog is closed with Esc while its request is pending — ensure the eventual result remains visible and a reopened dialog cannot cause an ambiguous second operation.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-103525-every-sprint-on-its-branch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how Confirm distinguishes branches made for the same proposal from unrelated pre-existing branches. Refuse or explicitly resolve ambiguous branches without deleting or moving existing work. Add tests for a partial failure followed by Discard and reproposal with the same name. (evidence: apps/dashboard/features/sprints/sprint-branch.mjs:103, apps/dashboard/features/sprints/routes.mjs:579, docs/plans-dashboard.md:1542)
2. Define and test End of an unconfirmed proposal, including one after a partial branch failure. Prevent a misleading long-sprint end event and merge-back when Confirm did not complete; cover both an explicit branch Kind and no Kind line. (evidence: .plans/20261220-103525-every-sprint-on-its-branch.md:101, apps/dashboard/features/sprints/routes.mjs:428, apps/dashboard/features/conductor/conductor.mjs:464)
3. Update every direct setStatus() caller and assertion for the async return, including Pause, Resume, End, refusals and the no-watcher-lock test. Supply branch-capable context for tests that Confirm. (evidence: apps/dashboard/features/sprints/routes-sprints.test.mjs:853, apps/dashboard/features/sprints/routes-sprints.test.mjs:885, apps/dashboard/features/sprints/routes-sprints.test.mjs:910)
4. Specify a catch boundary for unexpected Confirm failures that returns a fixed safe error, redacts logged details, and preserves retry behavior. Test a thrown failure after a partial branch operation. (evidence: apps/dashboard/server.mjs:706, apps/dashboard/features/conductor/conductor.mjs:754, .plans/20261220-103525-every-sprint-on-its-branch.md:106)
5. Replace the two grep verification lines with permitted checks that exit nonzero when prohibited text remains and zero when it is absent. Correct the first pattern so it checks the intended text. (evidence: .plans/20261220-103525-every-sprint-on-its-branch.md:173, apps/dashboard/features/conductor/conductor.mjs:450)

SHOULD FIX:
1. Add the Parent header and reconcile the parent plan’s earlier Kind decision with the newer owner decision. (evidence: .plans/20261220-103525-every-sprint-on-its-branch.md:3, .plans/20261129-172836-conductor-parent.md:24)
2. Include the stale instructions about running sprint-branch after Confirm and hand-made long sprint files in the documentation update. (evidence: docs/plans-dashboard.md:1450, docs/plans-dashboard.md:1452)
3. Plan a route-module split if the change takes it beyond the approximately 800-line limit, or name the split as a report open item. (evidence: apps/dashboard/features/sprints/routes.mjs:1, apps/dashboard/AGENTS.md:15)

ADD THESE EDGE CASES:
- Concurrent Confirm requests, or Confirm concurrent with Discard or an edit: one status event and identifiable retry branches.
- A deadline or checkpoint passing while branch creation runs.
- Esc closing the dialog while a request is pending, followed by its result or another attempt.

Do not change anything the validation did not flag.
```