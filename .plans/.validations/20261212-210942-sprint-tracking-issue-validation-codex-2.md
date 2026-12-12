## Plan validation (codex): 20261212-210942-sprint-tracking-issue.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Idempotency] A lost record can cause a duplicate issue. The create path saves a new `creating` time before searching, and `searchStart()` prefers that time over the sprint’s confirmation time. If the original issue was last updated more than ten minutes earlier, the search excludes it and can create another issue — [.plans/20261212-210942-sprint-tracking-issue.md:122](/Users/gorantubic/Workspace/claude-config/.plans/20261212-210942-sprint-tracking-issue.md:122), [.plans/20261212-210942-sprint-tracking-issue.md:137](/Users/gorantubic/Workspace/claude-config/.plans/20261212-210942-sprint-tracking-issue.md:137) — Preserve a search bound that covers the original confirmation when recovering a missing record, and test recovery after more than ten minutes.
- [Integration] The known-data check requires **all** results of `ticketsToRead()`, but the watcher reads only the first `QUESTION_TICKETS_MAX` and prunes the other cache entries. A group over that limit can never create, update or close its sprint issue — [.plans/20261212-210942-sprint-tracking-issue.md:136](/Users/gorantubic/Workspace/claude-config/.plans/20261212-210942-sprint-tracking-issue.md:136), [watcher.mjs:82](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher.mjs:82), [watcher.mjs:386](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher.mjs:386), [gh-lists.mjs:201](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/gh-lists.mjs:201) — Align the check with the question source’s bounded reads and define how the issue reports incomplete coverage, or extend the source and watcher consistently.
- [Data loss] Running the issue sync before checkpoint cleanup does not preserve checkpoint times when the final sync is deferred or fails. The unchanged checkpoint step deletes ended-sprint state on that tick; a later successful retry then renders without those saved times — [.plans/20261212-210942-sprint-tracking-issue.md:136](/Users/gorantubic/Workspace/claude-config/.plans/20261212-210942-sprint-tracking-issue.md:136), [routes.mjs:503](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/routes.mjs:503), [routes.mjs:514](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/routes.mjs:514) — Preserve the checkpoint data until the final body and close succeed, and test both unknown-data and failed-PATCH retries.

### Non-blocking concerns

- [Verification] The fake does not verify the real GitHub REST request or response shapes; the plan explicitly leaves that proof to a manual check after merge — [.plans/20261212-210942-sprint-tracking-issue.md:203](/Users/gorantubic/Workspace/claude-config/.plans/20261212-210942-sprint-tracking-issue.md:203) — Keep that limitation visible in the run report.

### Edge cases the plan should address

- A record is lost more than ten minutes after issue creation — the recovery search must still find the existing issue.
- A project has more question tickets than the watcher’s read limit — the sync must have a defined, observable outcome.
- The first final-body attempt cannot run or its PATCH fails — checkpoint history must survive until a successful retry.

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
Update the plan at .plans/20261212-210942-sprint-tracking-issue.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve a search bound that covers the original sprint confirmation when a record is missing. Saving a new pending creating time before the search currently makes searchStart prefer a recent bound, so an older existing issue can be missed and duplicated. Add a recovery test with an issue last updated more than ten minutes earlier. (evidence: .plans/20261212-210942-sprint-tracking-issue.md:122, .plans/20261212-210942-sprint-tracking-issue.md:137)
2. Align the known-question-data check with the question source and watcher’s QUESTION_TICKETS_MAX limit, and define how incomplete question coverage is shown; alternatively extend the source and watcher consistently. The current check requires entries the watcher does not read and prunes, so an over-limit group cannot sync. Add a test. (evidence: .plans/20261212-210942-sprint-tracking-issue.md:136, apps/dashboard/features/watcher/watcher.mjs:82, apps/dashboard/features/watcher/watcher.mjs:386, apps/dashboard/routes/gh-lists.mjs:201)
3. Preserve ended-sprint checkpoint data until the final issue body and close succeed. The checkpoint step currently deletes that data even when the issue sync is deferred or fails. Add tests for an unknown-data tick and a failed PATCH followed by a successful retry. (evidence: .plans/20261212-210942-sprint-tracking-issue.md:136, apps/dashboard/features/sprints/routes.mjs:503, apps/dashboard/features/sprints/routes.mjs:514)

SHOULD FIX:
1. Keep the limitation that the fake does not verify real GitHub REST request and response shapes visible in the run report. (evidence: .plans/20261212-210942-sprint-tracking-issue.md:203)

ADD THESE EDGE CASES:
- A record is lost more than ten minutes after issue creation.
- A project has more question tickets than the watcher’s read limit.
- The first final-body attempt is deferred or its PATCH fails, then a later retry succeeds.

Do not change anything the validation did not flag.
```