## Plan validation (codex): 20261212-222204-po-review-handoff.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Duplicate side effects] The recovery rule assumes `requested_reviewers` proves that a request was never sent. A reviewer can complete or dismiss a review, leaving no pending request; after a lost POST response, lock loss before saving, or a broken record file, the next tick can request that reviewer again. Treating a broken file as empty also discards final handoff records. — `.plans/20261212-222204-po-review-handoff.md:39`, `.plans/20261212-222204-po-review-handoff.md:76`, `.plans/20261212-222204-po-review-handoff.md:131` — This breaks the one-request-per-PR rule and can send duplicate notifications. Stop on an unreadable record and specify a durable, conservative recovery policy for an ambiguous POST, with tests for a completed review and a lost response.

- [Error handling] Step 5 does not define the failure or malformed-response path for the PR read before calling `reviewersFor()`. The existing `ctx.gh()` returns `{ ok: false, output }` on failure and `{ ok: true, out }` on success. — `.plans/20261212-222204-po-review-handoff.md:131`, `apps/dashboard/routes/gh-lists.mjs:16` — A failed or invalid read can throw into the outer catch without saving an error, retry time, or conductor event, so the promised attention state is absent. Specify parsing and validation of `out`, and record and retry read failures without posting.

### Non-blocking concerns

- [References] The reference implementation is not yet present: the predecessor plans to create `sprint-issue.mjs`, `issue-sync.mjs`, and `fake-gh.mjs`. Their final exports and integration cannot be verified until 3h-1 merges. — `.plans/20261212-222204-po-review-handoff.md:28`, `.plans/20261212-210942-sprint-tracking-issue.md:84` — Revalidate those interfaces against the merged predecessor before implementation.
- [Integration shape] `po-review.mjs` imports `safeText` from `sprint-issue.mjs`, while the latter is instructed to import `reviewSection` from `po-review.mjs`. — `.plans/20261212-222204-po-review-handoff.md:122`, `.plans/20261212-222204-po-review-handoff.md:134` — Avoid the circular module dependency, for example by placing shared text handling in a leaf module.
- [Owner decisions] The parent records these choices as decided but also still labels the same three questions open. — `.plans/20261129-172836-conductor-parent.md:56` — Resolve the contradictory parent wording so the decision record is clear.

### Edge cases the plan should address

- A review is completed between a successful POST and recovery from a lost response: the pending-reviewer list no longer proves whether a notification was sent.
- The PR read fails, returns invalid JSON, or lacks the expected author or reviewer fields: retain a visible error and do not send a request.
- A record is unreadable after previous successful handoffs: preserve evidence and avoid issuing new requests until recovery.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-222204-po-review-handoff.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the assumption that pending requested_reviewers proves a request was never sent. Stop on an unreadable record and specify a durable, conservative recovery policy for an ambiguous POST, including tests for a completed review and a lost response. Preserve the one-request-per-PR rule. (evidence: .plans/20261212-222204-po-review-handoff.md:39, .plans/20261212-222204-po-review-handoff.md:76, .plans/20261212-222204-po-review-handoff.md:131)
2. Specify how to parse and validate the PR read response, and save a visible error, retry time and event for failed or malformed reads without posting. Add tests for these cases. (evidence: .plans/20261212-222204-po-review-handoff.md:131, apps/dashboard/routes/gh-lists.mjs:16)

SHOULD FIX:
1. Revalidate the predecessor's exports and integration against its merged implementation before implementing this plan. (evidence: .plans/20261212-222204-po-review-handoff.md:28, .plans/20261212-210942-sprint-tracking-issue.md:84)
2. Avoid the circular dependency between po-review.mjs and sprint-issue.mjs, for example with a shared leaf module. (evidence: .plans/20261212-222204-po-review-handoff.md:122, .plans/20261212-222204-po-review-handoff.md:134)
3. Resolve the parent plan's contradictory wording that both records the three PO handoff decisions as decided and calls them open. (evidence: .plans/20261129-172836-conductor-parent.md:56)

ADD THESE EDGE CASES:
- A review completes between a successful request and recovery from a lost response.
- The PR read fails, returns invalid JSON, or lacks its expected fields.
- A record becomes unreadable after previous successful handoffs.

Do not change anything the validation did not flag.
```