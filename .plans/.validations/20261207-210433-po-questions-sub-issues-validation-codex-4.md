## Plan validation (codex): 20261207-210433-po-questions-sub-issues.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Watcher freshness] Step 4 keeps the existing `rows`-only test for `okReads` after a failed read. A failed read retains the last good rows, so a change to the trusted-login list can turn an old cached reply into a new answer event while GitHub is unavailable — [watcher.mjs:97](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher.mjs:97), [gh-lists.mjs:177](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/gh-lists.mjs:177), [plan:141](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:141). This breaks the dashboard rule that events must not come from cached values that can be old. Exclude failed reads from event processing and preserve their saved states; add a test that changes trusted logins during a failed read.
- [Input validation] The proposed sub-issue parser validates `number`, `repo` and `body`, but uses `comments`, `state`, `user`, `association`, `createdAt` and `url` without validating them — [plan:140](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:140), [plan:141](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:141). For example, a missing `comments` value skips the reply read and can replace a saved answer with `open` or `unclear`, contrary to the all-or-nothing rule. Validate the fields needed to identify and read a question, fail the whole ticket read on malformed values, and test those failures.

### Non-blocking concerns

- [Verification] Step 1 schedules a test while explicitly expecting an existing assertion to fail — [plan:138](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:138). Update the assertion with the implementation before running that scoped test.
- [External claims] The review cannot verify the stated GitHub CLI and API behavior within the skill’s read-only limits — [plan:32](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:32). The planned real GitHub check is needed to prove the response fields and parent link.

### Edge cases the plan should address

- A trusted login is added or removed while either the sub-issue list or a reply read fails — stale replies must not generate events or replace saved answer states.
- A sub-issue response has a missing or invalid comment count, state, author or repository identifier — the ticket read must fail without changing its saved state.
- A sub-issue exists in another repository and shares its issue number with one in the parent repository — test that reply reads use the correct repository.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-210433-po-questions-sub-issues.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change step 4 so failed ticket reads do not enter event processing and their saved answer states stay intact, even if trusted logins change. Add a watcher test that changes trusted logins during a failed read. The existing rows-only check accepts retained cached rows. (evidence: apps/dashboard/features/watcher/watcher.mjs:97, apps/dashboard/routes/gh-lists.mjs:177, .plans/20261207-210433-po-questions-sub-issues.md:141)
2. Validate every sub-issue field needed to identify and read its question, including comment count, state, author and repository identifier. Fail the whole ticket read on malformed values and test that saved state remains unchanged. A missing comment count otherwise skips the reply read. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:140, .plans/20261207-210433-po-questions-sub-issues.md:141)

SHOULD FIX:
1. Move the step 1 scoped test until after its existing full-item assertion is updated, so the planned check is not expected to fail. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:138)

ADD THESE EDGE CASES:
- Change trusted logins while a sub-issue list or reply read fails; no stale event or saved-state change should result.
- Return a malformed sub-issue comment count, state, author or repository identifier; keep the prior ticket state.
- Read a cross-repository sub-issue whose number also exists in the parent repository; use the sub-issue repository for its replies.

Do not change anything the validation did not flag.
```