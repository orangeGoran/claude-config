## Plan validation (codex): 20261212-232349-po-inbox-skill.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Answer detection] D2 treats a first-line answer as sufficient, but the dashboard reads eligible answer lines throughout a comment, checks the author, ignores markers and quoted or fenced lines, and can mark conflicting or shared-number answers unclear — [questions.mjs:60](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/checklist/questions.mjs:60), [questions.mjs:131](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/checklist/questions.mjs:131). The inbox can hide a question the dashboard still considers open or unclear, or offer an already answered question. Specify how the skill matches the reader, including trusted logins and ambiguity, and how it reports cases it cannot determine.
- [Discovery] The plan searches ticket comments only when a repo is given, although it promises to search the repos the PO can see. The information items it promises to list are ticket comments, so they are omitted in the no-repo flow — [plan:18](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:18), [plan:45](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:45), [4b plan:42](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:42). Define discovery for both transports in every supported flow, or require a repo and state that limit.
- [Recovery] D2 treats every closed sub-issue as done, but the question source marks a closed sub-issue without an answer as `unclear` — [plan:45](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:45), [4b plan:48](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:48). The PO inbox can hide a question that still blocks work. Include closed unanswered questions as needing attention and specify how to answer them.
- [Posting safety] The plan does not require the posting identity to be accepted by the dashboard, nor a fresh read before posting and closing — [plan:47](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:47), [questions.mjs:149](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/checklist/questions.mjs:149). An untrusted PO’s comment can be ignored, or another answer can arrive after the preview; closing then leaves the wrong state. Specify an eligibility check or explicit handoff when trust cannot be verified, recheck state before each write, and close only after a confirmed successful comment.
- [Retries] A failed or timed-out comment post is reported as failed without distinguishing a definite failure from an unknown result — [plan:47](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:47). A retry can post a duplicate answer, and a close can follow an unconfirmed post. Add a read-back and recovery rule for unknown outcomes and a separate close-failure recovery path.

### Non-blocking concerns

- [Verification] `grep -n "po-inbox" README.md docs/plans-dashboard.md` succeeds if either file matches, so it does not prove both documentation edits — [plan:138](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:138). Check each file separately.
- [Context] The goal promises the plan and Why text for each question, but D5 and the example list omit them — [plan:19](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:19), [plan:48](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:48). Make the displayed fields consistent.
- [Harness] The text test cannot establish that the model follows the discovery and posting rules; the plan acknowledges this limitation — [plan:119](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:119). Include the recovery and trust cases in the post-merge session check.

### Edge cases the plan should address

- A ticket has two unanswered questions with the same number, or an answer comment contains conflicting choices.
- A question or answer is authored by someone the dashboard does not trust.
- A sub-issue is closed without an answer, or the comment succeeds but the close fails.
- A write times out after GitHub accepted it, or another person answers after the preview.
- Search or comment pagination is incomplete, a read fails, or the 50-item cap is reached: report an incomplete list rather than “No open questions.”
- The same question ID appears in both transports or in multiple sub-issues; the source gives precedence to the sub-issue and then the lowest-numbered sub-issue — [4b plan:51](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:51).

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-232349-po-inbox-skill.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace D2’s first-line-only answer test with rules that match the dashboard’s eligible authors, answer-token parsing, marker exclusion, shared numbers and conflicting choices. Specify how the skill reports trust or state it cannot determine. (evidence: apps/dashboard/features/checklist/questions.mjs:60, apps/dashboard/features/checklist/questions.mjs:131)
2. Define discovery of ticket-comment questions and for-information items in every supported repo-selection flow, or require named repos and state the limit. (evidence: .plans/20261212-232349-po-inbox-skill.md:18, .plans/20261212-232349-po-inbox-skill.md:45, .plans/20261207-210433-po-questions-sub-issues.md:42)
3. Include closed sub-issues without an answer as needing attention, and specify how the PO can answer them. (evidence: .plans/20261212-232349-po-inbox-skill.md:45, .plans/20261207-210433-po-questions-sub-issues.md:48)
4. Specify how to check that the posting identity is accepted by the dashboard, or hand off when trust cannot be verified. Re-read each question before writing and close only after a confirmed successful comment. (evidence: .plans/20261212-232349-po-inbox-skill.md:47, apps/dashboard/features/checklist/questions.mjs:149)
5. Add read-back and recovery rules for a comment post with an unknown outcome and for a failed close; prevent duplicate comments and closing after an unconfirmed post. (evidence: .plans/20261212-232349-po-inbox-skill.md:47)

SHOULD FIX:
1. Verify the README and dashboard documentation separately so a match in one cannot conceal a missing edit in the other. (evidence: .plans/20261212-232349-po-inbox-skill.md:138)
2. Make the displayed context include the plan and Why text promised by the goal, or reconcile the goal and display rules. (evidence: .plans/20261212-232349-po-inbox-skill.md:19, .plans/20261212-232349-po-inbox-skill.md:48)
3. Include trust and recovery cases in the post-merge session check. (evidence: .plans/20261212-232349-po-inbox-skill.md:119)

ADD THESE EDGE CASES:
- Shared question numbers and conflicting choices in a comment.
- Untrusted question or answer authors.
- A closed unanswered sub-issue and a successful comment followed by a failed close.
- A write timeout after acceptance and a concurrent answer after preview.
- Incomplete search or comment pagination, read failures and the 50-item cap.
- Duplicate question IDs across transports or sub-issues, using the source’s precedence rules. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:51)

Do not change anything the validation did not flag.
```