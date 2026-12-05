## Plan validation (codex): 20261205-210714-dashboard-route-table.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Verification] The browser-test plan requires two isolated dashboards, but the pipeline’s test skill directs the run to compare against the existing dashboard on port 4899 using the profile’s permitted data. These instructions conflict, so the planned comparison cannot be followed as written during the pipeline run — [.plans/20261205-210714-dashboard-route-table.md:146](/Users/gorantubic/Workspace/claude-config/.plans/20261205-210714-dashboard-route-table.md:146), [.claude/skills/skill-3-test/SKILL.md:92](/Users/gorantubic/Workspace/claude-config/.claude/skills/skill-3-test/SKILL.md:92) — reconcile the test procedure with the pipeline workflow while retaining isolated fixture data.

### Non-blocking concerns

- [Release note] The plan selects `internal` while acknowledging that callers outside the repository were not checked. The changelog guidance says to use `both` when unsure whether an API behavior change affects a user or agent — [.plans/20261205-210714-dashboard-route-table.md:95](/Users/gorantubic/Workspace/claude-config/.plans/20261205-210714-dashboard-route-table.md:95), [changelog.d/README.md:40](/Users/gorantubic/Workspace/claude-config/changelog.d/README.md:40). Confirm the audience or use `both`.
- [Verification] The route inventory permits write routes with no safe case to remain open. A status-only case also does not establish that a moved handler preserves its response or side effects — [.plans/20261205-210714-dashboard-route-table.md:92](/Users/gorantubic/Workspace/claude-config/.plans/20261205-210714-dashboard-route-table.md:92). Add representative response and side-effect assertions where the existing fixture permits them.

### Edge cases the plan should address

- A valid plan chat and a valid conductor or lead chat on the same POST route — verify that each reaches its original handler once, with the original arguments and ownership check.
- A streaming chat-events request and a failing asynchronous handler — verify that the moved handlers retain their response and error behavior.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — new code cannot be compiled during this read-only review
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
- [x] “How to verify” commands are real and can fail
- [x] Release note step present (audience concern noted above)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261205-210714-dashboard-route-table.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Reconcile the isolated two-dashboard browser comparison with the pipeline test skill’s required comparison against the dashboard on port 4899 and its profile data rules; retain isolated fixture data and specify an executable workflow. (evidence: .plans/20261205-210714-dashboard-route-table.md:146; .claude/skills/skill-3-test/SKILL.md:92)

SHOULD FIX:
1. Confirm that no user or agent is affected by the changed API responses, or use audience `both` in the release note. (evidence: .plans/20261205-210714-dashboard-route-table.md:95; changelog.d/README.md:40)
2. Add representative response and side-effect assertions for moved routes where the existing fixture permits them, rather than relying only on status codes or leaving uncovered write routes open. (evidence: .plans/20261205-210714-dashboard-route-table.md:92)

ADD THESE EDGE CASES:
- A valid plan chat and a valid conductor or lead chat on the same POST route, checking arguments, single dispatch and ownership behavior.
- A streaming chat-events request and a failing asynchronous handler, checking preserved response and error behavior.

Do not change anything the validation did not flag.
```