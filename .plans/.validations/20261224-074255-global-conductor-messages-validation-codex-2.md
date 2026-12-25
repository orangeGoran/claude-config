## Plan validation (codex): 20261224-074255-global-conductor-messages.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Message ownership] Kept messages remain eligible across every subsequent turn until the owner writes to an idle chat. The plan clears them for a background task only when `ch.bg.size > 0` at a result; `bgTrack()` can remove a completed task before that result. A later automatic turn can therefore run `tell` with a stale owner message, contrary to the promise that only the owner’s message for that turn is eligible. The ten-second gap does not establish which message a later turn consumed. — `.plans/20261224-074255-global-conductor-messages.md:44`, `.plans/20261224-074255-global-conductor-messages.md:157`, `apps/dashboard/features/chat/routes.mjs:161`, `apps/dashboard/features/chat/chat-session.mjs:241` — Define a fail-closed way to bind eligibility to a turn, including task completion before the result, and test that a later automatic turn cannot forward a retained message.
- [Error handling] The plan catches errors around `addEvents()`, but does not specify a catch for the entire new handler. The server’s outer handler returns `String(e)` in a 500 response, so an unexpected exception can expose internal details. The proposed `bad group: <name>` response also allows an invalid supplied string, potentially including a URL query, to be echoed. — `.plans/20261224-074255-global-conductor-messages.md:89`, `.plans/20261224-074255-global-conductor-messages.md:179`, `apps/dashboard/server.mjs:714` — Specify a fixed, sanitized response at the new route’s error boundary, reject invalid group names without echoing them, and test both paths.
- [Endpoint tests] The end-to-end cases cover success, 400 and 403 but do not cover a 404 for the new endpoint or explain that unknown groups deliberately return 400. The validation skill requires 404 coverage for each new endpoint. — `.plans/20261224-074255-global-conductor-messages.md:216`, `.plans/20261224-074255-global-conductor-messages.md:230`, `.codex/skills/validate-plan/SKILL.md:55` — Add a route-level 404 test and state that an unknown group is a 400 by contract.

### Non-blocking concerns

- [Verification] The plan was written against commit `c145581e` of the prerequisite branch, which is not yet the current main checkout. Its integration names and behavior must be rechecked after that prerequisite merges. — `.plans/20261224-074255-global-conductor-messages.md:7`, `.plans/20261224-074255-global-conductor-messages.md:29` — Retain step 1 and resolve any substantive differences before implementation.
- [AI output] The real-model checks can leave a failed behavioral case in Open items after three attempts. That limits the evidence for the routing instructions, particularly when untrusted command output is present. — `.plans/20261224-074255-global-conductor-messages.md:259` — Report each remaining failure explicitly and its impact on the feature.

### Edge cases the plan should address

- A background task completes before the current turn’s result, then an automatic turn starts while a previously kept owner message remains open.
- Several kept messages have already been handled, followed by an unrelated automatic turn with no new owner message.
- An invalid group string contains a URL and query, or an unexpected route exception contains a filesystem path.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile, subject to the prerequisite merge
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code, subject to the prerequisite merge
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
Update the plan at .plans/20261224-074255-global-conductor-messages.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define a fail-closed way to bind each eligible owner message to the turn that can forward it. Cover a background task that completes before the result and a later automatic turn; do not rely on the ten-second gap as proof of which message the turn consumed. Add tests proving stale retained messages cannot be forwarded by an unrelated automatic turn. (evidence: .plans/20261224-074255-global-conductor-messages.md:44, .plans/20261224-074255-global-conductor-messages.md:157, apps/dashboard/features/chat/routes.mjs:161, apps/dashboard/features/chat/chat-session.mjs:241)
2. Add an error boundary for the entire new tell handler that returns a fixed sanitized error instead of allowing an exception to reach the server’s String(e) response. Reject invalid group strings without echoing URL queries or other arbitrary input, and add tests for both cases. (evidence: .plans/20261224-074255-global-conductor-messages.md:89, .plans/20261224-074255-global-conductor-messages.md:179, apps/dashboard/server.mjs:714)
3. Add a route-level 404 test for the new endpoint and state that an unknown group deliberately returns 400. (evidence: .plans/20261224-074255-global-conductor-messages.md:216, .plans/20261224-074255-global-conductor-messages.md:230, .codex/skills/validate-plan/SKILL.md:55)

SHOULD FIX:
1. Retain the prerequisite integration check and resolve substantive differences after part 3a merges. (evidence: .plans/20261224-074255-global-conductor-messages.md:7, .plans/20261224-074255-global-conductor-messages.md:29)
2. Require the report to identify each real-model behavioral case that still fails after the retry limit and explain its impact. (evidence: .plans/20261224-074255-global-conductor-messages.md:259)

ADD THESE EDGE CASES:
- A background task completes before the current turn’s result, then an automatic turn starts while a previously kept owner message remains open.
- Several kept messages have already been handled, followed by an unrelated automatic turn with no new owner message.
- An invalid group string contains a URL and query, or an unexpected route exception contains a filesystem path.

Do not change anything the validation did not flag.
```