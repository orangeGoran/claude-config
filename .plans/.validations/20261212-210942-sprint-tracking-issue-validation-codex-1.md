## Plan validation (codex): 20261212-210942-sprint-tracking-issue.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] A paused sprint does not cause the watcher to build the state required by `sync()`. The proposed `needsState()` checks `activeSprints()` or an ended issue, but `activeSprints()` selects only active sprints — [.plans/20261212-210942-sprint-tracking-issue.md:133](/Users/gorantubic/Workspace/claude-config/.plans/20261212-210942-sprint-tracking-issue.md:133), [routes.mjs:103](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/routes.mjs:103), [watcher.mjs:413](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher.mjs:413). When no other group needs state, a paused sprint cannot create or update its issue. Include valid paused sprints in the state trigger and test a paused-only group.
- [Idempotency] Searching only the newest 100 issue results cannot guarantee reuse after a lost record or create response — [.plans/20261212-210942-sprint-tracking-issue.md:129](/Users/gorantubic/Workspace/claude-config/.plans/20261212-210942-sprint-tracking-issue.md:129). If the marked issue falls outside that page, a retry creates a duplicate. Specify a complete bounded search that refuses creation when the search is incomplete, and test that case.
- [Data preservation] A missing or malformed `sprint-issue.json` is treated as an empty record — [.plans/20261212-210942-sprint-tracking-issue.md:125](/Users/gorantubic/Workspace/claude-config/.plans/20261212-210942-sprint-tracking-issue.md:125). After a first-ticket repo change, recovery searches the newly selected repo rather than the original one, so it can create a second issue. Preserve or recover the original repo identity, and distinguish an unreadable or corrupt record from a safely absent one.
- [Locking] The plan fences the local save but does not require a lock check immediately before each GitHub write — [.plans/20261212-210942-sprint-tracking-issue.md:125](/Users/gorantubic/Workspace/claude-config/.plans/20261212-210942-sprint-tracking-issue.md:125), [watcher.mjs:351](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher.mjs:351). The lock can be lost during a preceding asynchronous read, allowing an old watcher to write after a new holder starts. Specify fencing before each POST and PATCH and test lock loss during the read.

### Non-blocking concerns

- [Consistency] The reference section gives `sprintIssueSync(ctx, { load, file })`, while the implementation step uses `{ dir, savedOf, marksOf }` — [.plans/20261212-210942-sprint-tracking-issue.md:64](/Users/gorantubic/Workspace/claude-config/.plans/20261212-210942-sprint-tracking-issue.md:64), [.plans/20261212-210942-sprint-tracking-issue.md:124](/Users/gorantubic/Workspace/claude-config/.plans/20261212-210942-sprint-tracking-issue.md:124). Make the reference match the intended signature.
- [Verification] The fake does not verify GitHub’s actual request and response behavior; the plan leaves that check to the owner after merge — [.plans/20261212-210942-sprint-tracking-issue.md:177](/Users/gorantubic/Workspace/claude-config/.plans/20261212-210942-sprint-tracking-issue.md:177). Real GitHub behavior is not verified by this read-only review; the planned manual check would establish it.

### Edge cases the plan should address

- A paused sprint is the only sprint requiring synchronization.
- The marked issue is older than the first page, or the search cannot prove it is complete.
- The issue record is corrupt or missing after the first ticket’s repo changes.
- The watcher loses its lock between a GitHub read and a write.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-210942-sprint-tracking-issue.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Include valid paused sprints in the watcher’s state trigger and add a paused-only group test. activeSprints() selects only active sprints, while sync runs only when state was built. (evidence: .plans/20261212-210942-sprint-tracking-issue.md:133; apps/dashboard/features/sprints/routes.mjs:103; apps/dashboard/features/watcher/watcher.mjs:413)
2. Replace the first-page-only recovery search with a search that can establish absence, and refuse creation when the search is incomplete. Add a test with the marked issue outside the first page. (evidence: .plans/20261212-210942-sprint-tracking-issue.md:129)
3. Preserve or recover the original issue repo after a record is lost or corrupt, including when the first ticket’s repo changes; distinguish corrupt or unreadable records from safely absent records. Add recovery tests. (evidence: .plans/20261212-210942-sprint-tracking-issue.md:125; .plans/20261212-210942-sprint-tracking-issue.md:129)
4. Fence immediately before every GitHub POST and PATCH, and test lock loss during the preceding asynchronous read. (evidence: .plans/20261212-210942-sprint-tracking-issue.md:125; apps/dashboard/features/watcher/watcher.mjs:351)

SHOULD FIX:
1. Make the reference implementation’s sprintIssueSync signature match the implementation step. (evidence: .plans/20261212-210942-sprint-tracking-issue.md:64; .plans/20261212-210942-sprint-tracking-issue.md:124)
2. Keep the real GitHub request and response check explicit as a manual verification limitation. (evidence: .plans/20261212-210942-sprint-tracking-issue.md:177)

ADD THESE EDGE CASES:
- A paused sprint is the only sprint requiring synchronization.
- The marked issue is outside the first page, or the search is incomplete.
- The record is corrupt or missing after the first ticket’s repo changes.
- The watcher loses its lock between a GitHub read and a write.

Do not change anything the validation did not flag.
```