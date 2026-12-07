## Plan validation (codex): 20261207-210433-po-questions-sub-issues.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Duplicate side effects] Recovery permits another create when an earlier create may have succeeded but search has not indexed it. D5 acknowledges that possibility, while D4 proceeds to create after a search with no hit — [.plans/20261207-210433-po-questions-sub-issues.md:44](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:44) — a timeout followed by an early resume can create a duplicate question — require a conclusive recovery or owner action before another create after an uncertain result.
- [Recovery] The old-`gh` fallback depends on reaching `gh issue create`, but the preceding duplicate check requires `gh issue view --json subIssues`; an older CLI that lacks that JSON field can fail the read and stop before the fallback — [.plans/20261207-210433-po-questions-sub-issues.md:44](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:44), [.plans/20261207-210433-po-questions-sub-issues.md:45](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:45) — define a safe capability check and a duplicate check for the fallback path.
- [Stale events] Reused sub-issue replies can be up to an hour old, but the watcher derives events from each successful ticket read — [.plans/20261207-210433-po-questions-sub-issues.md:49](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:49), [apps/dashboard/AGENTS.md:16](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:16) — an edited or deleted answer can produce an event from stale replies, contrary to the dashboard rule — ensure event decisions use fresh replies, and test edits and deletions.
- [Failure handling] Treating every sub-issue-list HTTP 404 as an empty list conflates an unsupported endpoint with lost access or a missing resource — [.plans/20261207-210433-po-questions-sub-issues.md:49](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:49) — it can discard cached questions and advance the ticket baseline despite a failed read — distinguish a verified unsupported capability from an access or resource failure; otherwise retain the last good cache.
- [Fallback behavior] The fallback posts the sub-issue body unchanged, including “then close this issue,” on the parent ticket — [.plans/20261207-210433-po-questions-sub-issues.md:45](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:45), [.plans/20261207-210433-po-questions-sub-issues.md:122](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:122) — the instruction can lead the PO to close the parent ticket — use transport-specific reply instructions.

### Non-blocking concerns

- [Display] The proposed information comment starts with `**For information:**`; `parseQuestion()` uses the entire first non-comment line when there is no `**What:**` line — [apps/dashboard/questions.mjs:40](/Users/gorantubic/Workspace/claude-config/apps/dashboard/questions.mjs:40) — the checklist text will include the label, unlike the example. Specify the intended display and test it.
- [Verification limits] The stated GitHub CLI and REST behavior was not verified: the review’s read-only limits prohibit live service checks. The plan’s first real run is identified as the place to verify the response fields and issue link — [.plans/20261207-210433-po-questions-sub-issues.md:157](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:157).

### Edge cases the plan should address

- A create times out, search returns no result, and the issue appears only after a resume — recovery must not create a second issue.
- A previously read answer is edited or deleted without changing the issue’s `updated_at` — the watcher must not notify from an obsolete answer.
- The sub-issue endpoint returns 404 after a previously successful read — preserve the existing questions unless unsupported capability is established.
- The installed `gh` lacks `subIssues` as well as `--parent` — the fallback must remain reachable without risking a duplicate.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — live GitHub response and CLI behavior remain unverified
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
1. Prevent another create after an uncertain create result until recovery is conclusive or the owner resolves it; a search with no hit is not proof that no issue exists. Add a delayed-indexing resume test. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:44 and :45)
2. Define a safe capability check and duplicate check for the old-gh fallback when `gh issue view --json subIssues` is also unsupported, and test that path. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:44 and :45)
3. Make watcher event decisions use fresh sub-issue replies, and test edited and deleted answers when issue `updated_at` does not change. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:49; apps/dashboard/AGENTS.md:16)
4. Distinguish a verified unsupported sub-issue endpoint from a 404 caused by lost access or a missing resource; otherwise retain the last good ticket cache and baseline. Add a regression test. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:49)
5. Give fallback comments transport-specific reply instructions that do not tell the PO to close the parent ticket. Add a rendered-template check. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:45 and :122)

SHOULD FIX:
1. Specify and test whether the checklist text for an information item includes the `**For information:**` label; the existing parser retains the first non-comment line. (evidence: apps/dashboard/questions.mjs:40; .plans/20261207-210433-po-questions-sub-issues.md:42)
2. Keep the real GitHub CLI and REST checks as an explicit open verification item, since the read-only review cannot prove them. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:157)

ADD THESE EDGE CASES:
- A create times out, search returns no result, and the issue appears only after a resume.
- A previously read answer is edited or deleted without changing the issue's `updated_at`.
- The sub-issue endpoint returns 404 after a previously successful read.
- The installed `gh` lacks both `subIssues` and `--parent`.

Do not change anything the validation did not flag.
```