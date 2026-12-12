## Plan validation (codex): 20261212-103554-monaco-canceled-crossorigin.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Fixture] The third file in the PR reproduction has the wrong path: the plan names `apps/dashboard/features/insights/dashboard-insights.test.mjs`, while PR #207’s plan names `apps/dashboard/test/dashboard-insights.test.mjs` — `.plans/20261212-103554-monaco-canceled-crossorigin.md:78`, `.plans/done/20261211-172344-dashboard-icon-bar.md:90` — the browser flow cannot open the specified file. Correct the path and verify it against the PR’s file list.
- [Error handling] The guard accepts any matching error whose stack *contains* the Monaco base, even when the error originated elsewhere and Monaco appears only in a lower frame — `.plans/20261212-103554-monaco-canceled-crossorigin.md:85`, `apps/dashboard/features/pr/monaco.js:7` — this can suppress an unrelated error, contrary to the goal that every other error remains visible. Match the originating frame established by reproduction, and test a non-Monaco top frame with a Monaco lower frame.
- [Verification] The plan runs the scoped test directly, bypassing the required machine-wide test line — `.plans/20261212-103554-monaco-canceled-crossorigin.md:89`, `.plans/20261212-103554-monaco-canceled-crossorigin.md:128`, `AGENTS.md:91` — replace both invocations with `node .claude/scripts/check-slot.mjs one apps/dashboard/test/chat-pr-checklist-modules.test.mjs`, started and waited for as the project rules require.

### Non-blocking concerns

- [Reproduction] The PR list reads only the newest 200 PRs; PR #207 can fall outside that window as the repository grows — `apps/dashboard/routes/gh-lists.mjs:30` — distinguish that case from an authentication or network failure in the blocked report.
- [External claims] The CDN loader behavior, CORS response, PR file list, and browser error behavior were not verified in this read-only review. The planned browser reproduction and inspection of the actual CDN responses can establish them.

### Edge cases the plan should address

- A matching `Canceled` error with a non-Monaco originating frame and a Monaco frame later in its stack — it must remain visible.
- PR #207 absent from the newest 200 PRs — the fixture cannot attach it even when GitHub is reachable.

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
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-103554-monaco-canceled-crossorigin.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Correct the third PR reproduction file path and verify it against PR #207’s file list. The plan names apps/dashboard/features/insights/dashboard-insights.test.mjs, while the PR’s plan names apps/dashboard/test/dashboard-insights.test.mjs. (evidence: .plans/20261212-103554-monaco-canceled-crossorigin.md:78; .plans/done/20261211-172344-dashboard-icon-bar.md:90)
2. Match the originating Monaco stack frame established by reproduction, rather than any occurrence of the Monaco base in the stack. Add a test proving that a matching Canceled error with a non-Monaco top frame and a Monaco lower frame remains visible. (evidence: .plans/20261212-103554-monaco-canceled-crossorigin.md:85; apps/dashboard/features/pr/monaco.js:7)
3. Replace both direct scoped test invocations with node .claude/scripts/check-slot.mjs one apps/dashboard/test/chat-pr-checklist-modules.test.mjs, started in the background and waited for as required. (evidence: .plans/20261212-103554-monaco-canceled-crossorigin.md:89; .plans/20261212-103554-monaco-canceled-crossorigin.md:128; AGENTS.md:91)

SHOULD FIX:
1. Distinguish PR #207 falling outside the newest 200 PRs from an authentication or network failure in the blocked reproduction report. (evidence: apps/dashboard/routes/gh-lists.mjs:30)

ADD THESE EDGE CASES:
- A matching Canceled error with a non-Monaco originating frame and a Monaco frame later in its stack remains visible.
- PR #207 is absent from the newest 200 PRs, so the fixture cannot attach it despite GitHub being reachable.

Do not change anything the validation did not flag.
```