## Plan validation (codex): 20261130-100001-watcher-lane-followups.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] D18 drops a blocker solely because its branch has a merged PR, without checking the PR’s base or whether the branch has newer work. The PR cache contains both `base` and `head`, while lane analysis includes committed and uncommitted work after the merge. A PR merged into another base, or a live branch with later edits, can therefore stop holding files that the next run will not inherit — [server.mjs:1884](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1884), [plan-lanes.mjs:412](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:412) — require evidence that the relevant work is on the candidate’s launch base before dropping the blocker, and test both cases.
- [Error handling] The plan expects a failing checker’s stderr to become the hold reason, but `runLanes()` discards stderr and returns only `String(err)`. The specified `lanes broke` end-to-end assertion cannot be relied on, and useful diagnostic output can be lost — [server.mjs:264](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:264), [plan:180](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:180) — update `runLanes()` to capture and redact stderr, with a safe fallback, and cover that behavior in a test.
- [Edge cases] D19 handles a holder with no entry, but does not specify what happens when the holder’s entry exists without a valid `hardFiles` array. The proposed overlap calculation cannot safely establish that such a holder is free and may throw, aborting the watcher tick — [plan:128](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:128), [plan:130](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:130) — hold on malformed holder footprints and test the case.

### Non-blocking concerns

- [Test discrepancy] The unit-test list says a holder with no entry is not in `by`, then requires that same holder to produce a hold with `by` containing it — [plan:159](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:159), [plan:164](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:164) — make the test expectations consistent with D19.
- [Deduplication] The hold reason is built from blocker order, but D7 says a change in the *set* of blockers triggers notification. A reordered checker result can change the reason and repeat a notification — [plan:30](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:30), [plan:131](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:131) — sort blockers before constructing the reason and test reordered input.
- [Unverified reference] `apps/dashboard/conductor.mjs` is a prerequisite from another branch, not part of the current checkout. Its final `eventLine()` integration and tests must be rechecked after that prerequisite lands.

### Edge cases the plan should address

- A merged PR targets a different base, or its branch has work added after the merge — the candidate may not contain the blocker’s changes.
- A holder has a lane entry but missing or malformed `hardFiles` — an unknown footprint must not be treated as free.
- The same blockers arrive in a different order — this should not create another hold notification.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261130-100001-watcher-lane-followups.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change D18 so a merged PR releases a blocker only when the relevant work is proven to be on the candidate’s launch base; account for a PR merged into another base and work added to the branch after merge. Add tests for both cases. (evidence: apps/dashboard/server.mjs:1884; skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:412)
2. Update runLanes() to capture and redact checker stderr with a safe fallback, and test that a failing checker produces the intended short hold reason. Its current callback discards stderr. (evidence: apps/dashboard/server.mjs:264; .plans/20261130-100001-watcher-lane-followups.md:180)
3. Treat a holder entry with missing or malformed hardFiles as an unknown footprint that holds the candidate, and add a test. (evidence: .plans/20261130-100001-watcher-lane-followups.md:128; .plans/20261130-100001-watcher-lane-followups.md:130)

SHOULD FIX:
1. Make the unit-test expectation for a holder with no lane entry consistent with D19: it produces a hold whose by list includes that holder. (evidence: .plans/20261130-100001-watcher-lane-followups.md:159; .plans/20261130-100001-watcher-lane-followups.md:164)
2. Sort blockers before constructing the hold reason, and test that reordered input does not trigger a second notification. (evidence: .plans/20261130-100001-watcher-lane-followups.md:30; .plans/20261130-100001-watcher-lane-followups.md:131)
3. Recheck conductor.mjs and eventLine() against the prerequisite branch after it lands; that integration could not be verified in the current checkout.

ADD THESE EDGE CASES:
- A blocker’s PR merged into a different base, or its branch has newer work.
- A holder has an entry but its hardFiles field is missing or malformed.
- The checker returns the same blockers in a different order.

Do not change anything the validation did not flag.
```