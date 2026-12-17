## Plan validation (codex): 20261216-235202-chat-find-text-search.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Error handling] The new route has no specified catch for unexpected search failures. The server’s outer catch returns `String(e)` to the client, which can expose an internal path or other error detail — `apps/dashboard/server.mjs:704`; plan step at `.plans/20261216-235202-chat-find-text-search.md:105` — catch failures at the route, return a fixed error message, and test that internal details are absent.
- [Project rules] The plan suppresses search timers during composition but still says an answer paints and does not prevent state-tick or error paints during composition — `.plans/20261216-235202-chat-find-text-search.md:106`; `apps/dashboard/AGENTS.md:21` — defer those paints until `compositionend` and test that the newest result is painted afterward.
- [Cache correctness] An unreadable transcript gives no records, but the plan permits caching that result whenever the before and after signatures match — `.plans/20261216-235202-chat-find-text-search.md:27`; `.plans/20261216-235202-chat-find-text-search.md:29` — a transient read failure can hide text indefinitely after access recovers without a file change. Do not retain an incomplete build; test recovery with the same signature.

### Non-blocking concerns

- [Reference discrepancy] The plan describes the fallback to `current.base` and then `current.id` as the session fallback in `projectChatsOf()`, but that code uses it to select the **first title transcript**; its activity timestamp uses the live session or `current.id` — `.plans/20261216-235202-chat-find-text-search.md:18`; `apps/dashboard/features/chat/project-chat.mjs:39` — describe the intended search fallback as a separate decision.
- [Resource limits] A rolling 400 KB text list does not bound the memory needed for one JSONL line or the UUID set — `.plans/20261216-235202-chat-find-text-search.md:28`; `.plans/20261216-235202-chat-find-text-search.md:29` — specify how unusually large records and UUID sets are handled, or state the remaining limit.

### Edge cases the plan should address

- A transcript becomes readable again without a size or mtime change — the next search must retry the incomplete build.
- A search answer or state tick arrives during input-method composition — the list must wait and paint the newest state after composition ends.
- An unexpected search exception includes a local path — the response must contain only a fixed error message.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-235202-chat-find-text-search.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Catch unexpected search failures in the new route, return a fixed error message, and test that the response does not expose internal details. The server's outer catch currently returns String(e) to the client. (evidence: apps/dashboard/server.mjs:704; .plans/20261216-235202-chat-find-text-search.md:105)
2. Defer state-tick, search-answer, and error paints while input-method composition is active; paint the newest state on compositionend and test this behavior. (evidence: apps/dashboard/AGENTS.md:21; .plans/20261216-235202-chat-find-text-search.md:106)
3. Do not retain a cache build when a transcript could not be read, even if its signature stayed unchanged. Test that a later search retries and finds the text after access recovers. (evidence: .plans/20261216-235202-chat-find-text-search.md:27; .plans/20261216-235202-chat-find-text-search.md:29)

SHOULD FIX:
1. Describe current.base followed by current.id as the intended search fallback, rather than as the general session fallback of projectChatsOf(). Its existing fallback selects the first title transcript. (evidence: .plans/20261216-235202-chat-find-text-search.md:18; apps/dashboard/features/chat/project-chat.mjs:39)
2. Specify how unusually large JSONL records and UUID sets affect memory, or state the remaining limit; the rolling text cap alone does not bound them. (evidence: .plans/20261216-235202-chat-find-text-search.md:28; .plans/20261216-235202-chat-find-text-search.md:29)

ADD THESE EDGE CASES:
- A transcript becomes readable again without a size or mtime change.
- A search answer or state tick arrives during input-method composition.
- An unexpected search exception contains a local path.

Do not change anything the validation did not flag.
```