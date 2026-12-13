## Plan validation (codex): 20261212-232349-po-inbox-skill.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Discovery] Repository and organization searches depend on GitHub indexing markers inside HTML comments. The fallback reads sub-issues directly only for named tickets or when a search returns nothing, so a partially successful search can silently omit questions while presenting the list as complete. The plan itself identifies this indexing uncertainty — [.plans/20261212-232349-po-inbox-skill.md:47](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:47), [.plans/20261212-232349-po-inbox-skill.md:49](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:49), [.plans/20261212-232349-po-inbox-skill.md:140](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:140) — Define a reliable complete discovery method for repo and org scopes, or always identify those results as potentially incomplete and require ticket scopes for a complete read. GitHub search behavior was not verified within this review’s read-only limits.

- [Answer interpretation] D2 treats a later answer line as enough to hide a question, but the dashboard processes comments in order, permits later answers to replace earlier ones, and can leave a question unclear when one comment contains conflicting answers. It also excludes both `po-q` and `skill-6-finish` marker comments, whereas D2 names only `po-q` — [.plans/20261212-232349-po-inbox-skill.md:50](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:50), [questions.mjs:13](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/checklist/questions.mjs:13), [questions.mjs:134](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/checklist/questions.mjs:134) — Specify the reader’s ordered state transitions and marker exclusions, including conflicting tokens across lines of one comment, so an unresolved question is not hidden.

- [Duplicate side effects] After a timed-out post, D4 treats any matching first line as proof that the attempted comment was posted. An earlier comment with that line can satisfy the check, causing the skill to close the issue without confirming the new comment or its note. A failed or incomplete read also cannot prove that a retry is safe — [.plans/20261212-232349-po-inbox-skill.md:57](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:57) — Record the pre-post comments and confirm a newly created matching comment, including author and complete body; if the read is incomplete or the outcome remains ambiguous, stop without retrying or closing.

- [Permissions] D3a checks the PO’s permission only before the first post, although one list can span several repositories. Permission in the first repository does not establish whether an answer counts in another — [.plans/20261212-232349-po-inbox-skill.md:45](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:45), [.plans/20261212-232349-po-inbox-skill.md:56](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:56) — Check and warn per repository, including an explicit unknown-permission case, before its first post.

### Non-blocking concerns

- [Verification] The planned text tests check phrases and one regex example, but cannot establish that the skill follows the discovery, trust, and retry rules. The plan acknowledges the missing live harness — [.plans/20261212-232349-po-inbox-skill.md:122](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:122), [.plans/20261212-232349-po-inbox-skill.md:140](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:140) — Add representative scenario checks for the corrected rules to the post-merge PO session.
- [Reference] The current checkout’s reader contains ticket-comment handling; the sub-issue and run-question behavior depends on the plan named in `Waits for` and its predecessors landing first — [.plans/20261212-232349-po-inbox-skill.md:8](/Users/gorantubic/Workspace/claude-config/.plans/20261212-232349-po-inbox-skill.md:8), [questions.mjs:134](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/checklist/questions.mjs:134) — Recheck those references against the merged prerequisite before implementation.

### Edge cases the plan should address

- A repo search returns some indexed questions but misses others, including a closed blocking sub-issue — a nonempty result is not proof of completeness.
- A comment contains two different answers on separate lines, or a later valid answer supersedes an earlier one — the displayed state must match the dashboard’s ordered processing.
- A post times out and comment pagination or read-back fails — the outcome is unknown, so a retry or close can duplicate or misrepresent the action.
- A PO has different permissions across repositories, or permission lookup is denied — the trust warning must apply to each affected repository.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-232349-po-inbox-skill.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define a reliable complete discovery method for repo and org scopes, or always mark those results as potentially incomplete and require ticket scopes for a complete read. A partially successful search can miss HTML-comment markers without invoking the current fallback. (evidence: .plans/20261212-232349-po-inbox-skill.md:47, :49, :140)
2. Specify the dashboard reader’s ordered answer-state transitions, including later replacements, conflicting answer tokens across lines in one comment, and exclusion of both po-q and skill-6-finish marker comments. (evidence: .plans/20261212-232349-po-inbox-skill.md:50; apps/dashboard/features/checklist/questions.mjs:13, :134)
3. Record the pre-post comments and confirm a newly created matching comment, including author and complete body, before closing. If read-back is incomplete or the outcome remains ambiguous, stop without retrying or closing. (evidence: .plans/20261212-232349-po-inbox-skill.md:57)
4. Check the PO’s permission and issue the trust warning per repository before its first post; handle an unknown or failed permission lookup explicitly. (evidence: .plans/20261212-232349-po-inbox-skill.md:45, :56)

SHOULD FIX:
1. Add representative discovery, answer-state, permission, and ambiguous-post scenarios to the post-merge PO session. (evidence: .plans/20261212-232349-po-inbox-skill.md:122, :140)
2. Require the implementer to recheck sub-issue and run-question references against the merged prerequisite before implementation. (evidence: .plans/20261212-232349-po-inbox-skill.md:8; apps/dashboard/features/checklist/questions.mjs:134)

ADD THESE EDGE CASES:
- A nonempty repo or org search misses another question.
- Conflicting answer lines and later replacement answers.
- A timed-out post followed by an incomplete or failed comment read.
- Different or unknown PO permissions across repositories.

Do not change anything the validation did not flag.
```