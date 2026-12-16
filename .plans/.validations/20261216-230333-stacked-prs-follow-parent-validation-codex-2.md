## Plan validation (codex): 20261216-230333-stacked-prs-follow-parent.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Crash recovery] The plan rewrites the report before saving the queued PR update and `done` keys. If the watcher stops after the rewrite but before the save, C7 will no longer find that report because it scans only reports whose Base is the parent branch. The child remains on the final base without the required update merge or a recovery event — [.plans/20261216-230333-stacked-prs-follow-parent.md:50](/Users/gorantubic/Workspace/claude-config/.plans/20261216-230333-stacked-prs-follow-parent.md:50), [.plans/20261216-230333-stacked-prs-follow-parent.md:51](/Users/gorantubic/Workspace/claude-config/.plans/20261216-230333-stacked-prs-follow-parent.md:51) — persist enough recovery state before rewriting the report to resume and queue the update after every interruption; test each boundary.

- [Concurrency] C6 waits for a live run, chat, or PR update hold before rewriting a report, but C7’s already-moved recovery path rewrites the same report without those checks. GitHub can move a PR while its run or chat is active, so recovery can change the report while another process uses or writes it — [.plans/20261216-230333-stacked-prs-follow-parent.md:50](/Users/gorantubic/Workspace/claude-config/.plans/20261216-230333-stacked-prs-follow-parent.md:50), [.plans/20261216-230333-stacked-prs-follow-parent.md:51](/Users/gorantubic/Workspace/claude-config/.plans/20261216-230333-stacked-prs-follow-parent.md:51) — apply the same busy and hold checks to recovery and test an already-moved PR with a live run.

- [Parent-plan contract] The parent requires the new stack events to reach Telegram, but the child explicitly notes that Telegram sends only configured event types and adds no Telegram wiring or tests — [.plans/20261216-101615-stacked-plans-parent.md:35](/Users/gorantubic/Workspace/claude-config/.plans/20261216-101615-stacked-plans-parent.md:35), [.plans/20261216-230333-stacked-prs-follow-parent.md:30](/Users/gorantubic/Workspace/claude-config/.plans/20261216-230333-stacked-prs-follow-parent.md:30) — add the required event delivery and tests, or obtain an owner decision to change the parent requirement.

### Non-blocking concerns

- [Unverified behavior] The real GitHub base PATCH, automatic move or close on branch deletion, and `updated_at` behavior remain unverified by the fake GitHub harness. The plan correctly lists an owner’s real-PR trial as an open item — [.plans/20261216-230333-stacked-prs-follow-parent.md:185](/Users/gorantubic/Workspace/claude-config/.plans/20261216-230333-stacked-prs-follow-parent.md:185).

### Edge cases the plan should address

- A crash after the report rewrite but before the queue save — the recovery scan must still find and complete the update.
- An already-moved child whose run or chat is active — recovery must wait before changing its report.
- Telegram enabled for a project receiving either new stack event — delivery must follow the parent plan’s requirement.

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
Update the plan at .plans/20261216-230333-stacked-prs-follow-parent.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Persist enough recovery state before rewriting a moved child’s report to guarantee that a crash between the rewrite and queue save still queues the final-base update and completes the event path. Add tests for interruption at each boundary. (evidence: .plans/20261216-230333-stacked-prs-follow-parent.md:50 and :51)
2. Apply the same busy and hold checks to the already-moved recovery path before it rewrites a report. Add a test with an active run or chat. (evidence: .plans/20261216-230333-stacked-prs-follow-parent.md:50 and :51)
3. Add Telegram delivery and tests for the new stack events, as required by the parent plan, or obtain an owner decision to change that requirement. (evidence: .plans/20261216-101615-stacked-plans-parent.md:35 and .plans/20261216-230333-stacked-prs-follow-parent.md:30)

SHOULD FIX:
1. Keep the real GitHub behavior explicitly unverified until the planned owner trial supplies evidence. (evidence: .plans/20261216-230333-stacked-prs-follow-parent.md:185)

ADD THESE EDGE CASES:
- A crash after the report rewrite but before the queue save.
- An already-moved child whose run or chat is active.
- Telegram enabled when either new stack event is emitted.

Do not change anything the validation did not flag.
```