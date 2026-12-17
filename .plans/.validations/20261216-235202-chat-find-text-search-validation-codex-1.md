## Plan validation (codex): 20261216-235202-chat-find-text-search.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Cache correctness] The cache stamp is only the newest transcript mtime. A change to an older session, a removed session, or a changed session list can leave that maximum unchanged, so searches can return stale text — `.plans/20261216-235202-chat-find-text-search.md:22`; sessions are accumulated in `apps/dashboard/features/chat/chat-session.mjs:212` — use a signature of the session list and each transcript’s identity and file metadata, and test changes to older and removed sessions.

- [Search completeness] The server returns at most 50 hits across every project before the page applies the project picker. Newer hits outside the picked project can occupy all 50 slots and hide a matching chat in the selected project — `.plans/20261216-235202-chat-find-text-search.md:42`, `.plans/20261216-235202-chat-find-text-search.md:46`; the page filters by pick in `apps/dashboard/features/chat/chats-side.js:64` and `apps/dashboard/features/chat/chats-side.js:90` — apply the pick before the limit or provide pagination so the page can obtain all relevant hits.

- [Search rule] The plan says the AND rule is the same as the Chats title search, but that search currently uses a case-insensitive substring of the entire query; the plan’s reference `hitRegex()` is an OR expression for marking, not an AND test, and excludes PR links — `.plans/20261216-235202-chat-find-text-search.md:18`, `.plans/20261216-235202-chat-find-text-search.md:24`; `apps/dashboard/features/chat/chats-side.js:34`, `apps/dashboard/page/js/ship/plan-rows.js:91`, `apps/dashboard/page/js/ship/plan-rows.js:118` — specify separate per-word AND matching, punctuation-only and PR-link behavior, and marking that agrees with the chosen matching behavior. Correct the claim about title search.

- [Snippet contract] Words may match anywhere in the 400 KB cache, including separate lines or sessions, yet the contract requires one line around the first hit with the search words marked — `.plans/20261216-235202-chat-find-text-search.md:23`, `.plans/20261216-235202-chat-find-text-search.md:24`, `.plans/20261216-235202-chat-find-text-search.md:46` — define whether all words must occur on one line or how a multi-line match is represented, and test that behavior.

- [Restart and verification] The verification tells the run to restart the dashboard and inspect a specific real chat, while the worktree must leave the main-checkout service running and report the restart as an open item — `.plans/20261216-235202-chat-find-text-search.md:58`, `.plans/20261216-235202-chat-find-text-search.md:59`; `AGENTS.md:9`. `npm run restart` also has no listed headless allow rule in `.claude/settings.json:4` or `.claude/scripts/auto-pipeline.sh:82` — replace this with a reproducible test using made-up data and a test dashboard, and list the main-checkout restart after merge under Open items.

- [Endpoint tests] The route tests cover its row, response shape and short query only; they do not specify the endpoint’s access rejection and unknown-route cases — `.plans/20261216-235202-chat-find-text-search.md:52`; access checks are in `apps/dashboard/server.mjs:219` — add endpoint integration coverage for success, short or invalid input, rejected cross-origin access, and 404 for an unknown route, with the expected status codes.

- [Release note] The plan has no changelog step or `no-changelog` justification — `.plans/20261216-235202-chat-find-text-search.md:48`; `AGENTS.md:72` — add a `changelog.d/` entry.

- [Plan template] Required sections for Reference implementation, Affected files, Wiring & registration, Breaking changes, and Tests with harness constraints are absent — `.plans/20261216-235202-chat-find-text-search.md:44` through `.plans/20261216-235202-chat-find-text-search.md:56` — add them, including the route factory’s persistent cache lifetime, its dependencies, the page’s request and repaint wiring, and the test harness and teardown constraints.

### Non-blocking concerns

- [Performance] The first search can read several megabytes for each session across all projects, while the proposed cap applies to extracted text — `.plans/20261216-235202-chat-find-text-search.md:16`, `.plans/20261216-235202-chat-find-text-search.md:23` — specify bounded, non-blocking transcript processing and how concurrent searches share work, so a cold search does not stall the dashboard.

- [Reference behavior] `projectChatsOf()` queues title generation for eligible chats as a side effect — `apps/dashboard/features/chat/project-chat.mjs:44` — specify whether search reuses that function or enumerates chats without triggering title work.

### Edge cases the plan should address

- A transcript is missing, unreadable, malformed, truncated during a write, or appears after a previous search — one bad session should not prevent other chats from being searched, and later text must become searchable.
- A query changes, clears, or repeats while an earlier request is in flight — only results for the current query should be painted.
- A snippet contains HTML-like transcript text — render it as text before adding marks.
- The query contains only punctuation, Unicode characters, or a PR link — define matching and highlighting consistently.
- A chat is removed or a project is unregistered — discard its cached text.
- More than 50 chats match, including archived chats and chats outside the current project pick — matching rows in scope must remain discoverable.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [ ] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [ ] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-235202-chat-find-text-search.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the maximum-mtime cache stamp with a signature that detects changes to the session list and to each transcript, including older and removed sessions. Add tests for those changes. (evidence: .plans/20261216-235202-chat-find-text-search.md:22; apps/dashboard/features/chat/chat-session.mjs:212)
2. Ensure the 50-hit limit cannot hide matches in the selected project: apply project scope before limiting or provide pagination. Test more than 50 hits across projects. (evidence: .plans/20261216-235202-chat-find-text-search.md:42; .plans/20261216-235202-chat-find-text-search.md:46; apps/dashboard/features/chat/chats-side.js:90)
3. Specify per-word AND matching separately from the OR expression used for highlighting. Define punctuation-only and PR-link behavior, make highlighting agree with matching, and correct the claim that the current Chats title search uses this rule. (evidence: .plans/20261216-235202-chat-find-text-search.md:18; .plans/20261216-235202-chat-find-text-search.md:24; apps/dashboard/features/chat/chats-side.js:34; apps/dashboard/page/js/ship/plan-rows.js:91; apps/dashboard/page/js/ship/plan-rows.js:118)
4. Resolve the conflict between matching words across the whole cache and returning one line with the words marked. Define and test the behavior for words on separate lines or in separate sessions. (evidence: .plans/20261216-235202-chat-find-text-search.md:23; .plans/20261216-235202-chat-find-text-search.md:24; .plans/20261216-235202-chat-find-text-search.md:46)
5. Replace the restart and real-chat verification with reproducible verification using made-up data and a test dashboard. Put the main-checkout restart after merge in Open items; do not restart the real service from the worktree. (evidence: .plans/20261216-235202-chat-find-text-search.md:59; AGENTS.md:9; .claude/settings.json:4; .claude/scripts/auto-pipeline.sh:82)
6. Add endpoint integration tests for success, short or invalid input, cross-origin rejection and an unknown-route 404, with expected status codes. (evidence: .plans/20261216-235202-chat-find-text-search.md:52; apps/dashboard/server.mjs:219)
7. Add a changelog.d/ entry step. (evidence: .plans/20261216-235202-chat-find-text-search.md:48; AGENTS.md:72)
8. Add Reference implementation, Affected files, Wiring & registration, Breaking changes, and Tests sections. Specify cache lifetime, dependencies, page request and repaint wiring, and test harness and teardown constraints. (evidence: .plans/20261216-235202-chat-find-text-search.md:44; .plans/20261216-235202-chat-find-text-search.md:56)

SHOULD FIX:
1. Specify bounded, non-blocking transcript processing and shared work for concurrent cold searches. (evidence: .plans/20261216-235202-chat-find-text-search.md:16; .plans/20261216-235202-chat-find-text-search.md:23)
2. Specify whether search reuses projectChatsOf() and its title-queue side effect or enumerates chats without that side effect. (evidence: apps/dashboard/features/chat/project-chat.mjs:44)

ADD THESE EDGE CASES:
- Missing, unreadable, malformed, truncated, or newly appearing transcripts.
- Queries that change, clear, or repeat while an earlier request is in flight.
- HTML-like text in a snippet.
- Punctuation-only, Unicode, and PR-link queries.
- Removed chats and unregistered projects with cached text.
- More than 50 matches across projects and archived chats.

Do not change anything the validation did not flag.
```