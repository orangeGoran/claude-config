## Plan validation (codex): 20261216-235202-chat-find-text-search.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Search lifecycle] The plan sends a request only on search input and checks responses only against the search text and sequence. Changing the project pick with the same query repaints the view without starting a new search, so newly selected projects can have missing results and an in-flight response for the old pick can be accepted — `.plans/20261216-235202-chat-find-text-search.md:101`, `apps/dashboard/page/js/shell/scope-menu.js:70` — include the picked project set in request identity, invalidate old results, and search again when the pick changes. Test changes during and after a request.
- [Performance] The 400 KB cap limits retained text but the plan calls for reading and parsing whole transcripts. Async file reads do not make JSON parsing asynchronous; a large transcript can still consume large temporary memory and block the server during a cold search — `.plans/20261216-235202-chat-find-text-search.md:20`, `.plans/20261216-235202-chat-find-text-search.md:29`, `apps/dashboard/features/chat/chat-titles.mjs:23` — specify bounded, incremental transcript reading and processing, including how the newest 400 KB and fork deduplication are preserved. Add a large-transcript test.
- [Rendering] Escaping the snippet before applying a regex to the resulting HTML can match inside HTML entities: for example, searching `amp` can insert markup into `&amp;`. The plan also does not specify escaping search words as regex literals — `.plans/20261216-235202-chat-find-text-search.md:33`, `.plans/20261216-235202-chat-find-text-search.md:101` — find matches in the original text, escape each unmatched and matched text segment separately, then wrap matched segments in `<mark>`. Test entities and regex metacharacters.

### Non-blocking concerns

- [Cache] Evicting every entry absent from a search also evicts chats outside the selected projects, so switching picks repeatedly rebuilds their caches. Concurrent searches with different picks also need a defined eviction owner — `.plans/20261216-235202-chat-find-text-search.md:27`, `.plans/20261216-235202-chat-find-text-search.md:31` — limit eviction to projects actually listed and prevent an older search from evicting newer work.
- [References] The plan identifies the key sheet as a caller of `chatsModel()`, but the call is in `keys.js` — `.plans/20261216-235202-chat-find-text-search.md:93`, `apps/dashboard/page/js/shell/keys.js:25` — correct the reference.
- [Test seam] The test asks for a wrapped reader option, but the specified `makeChatSearch()` signature has no such option — `.plans/20261216-235202-chat-find-text-search.md:99`, `.plans/20261216-235202-chat-find-text-search.md:115` — define the injectable reader or another observable way to prove cache reuse.
- [Browser test] The proposed comparison relies on the live dashboard’s data matching the example, which is not established by the throwaway test fixture — `.plans/20261216-235202-chat-find-text-search.md:143`, `.plans/20261216-235202-chat-find-text-search.md:144` — use the same made-up fixture for both versions, or verify the new behavior without relying on live data.

### Edge cases the plan should address

- A query changes while its debounce timer is pending, including a change to fewer than three characters — invalidate the pending timer and response immediately so old hits do not reappear.
- A transcript has records without a UUID — do not treat all missing UUIDs as the same record.
- A transcript changes or becomes readable during a cache build — do not publish an incomplete result under a signature that prevents a later rebuild.
- Search words contain HTML-sensitive characters, regex metacharacters, or non-ASCII letters — server matching and page marking must agree and preserve safe text.
- A selected group has no available project names — do not accidentally interpret an empty list as a request to search every project.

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
Update the plan at .plans/20261216-235202-chat-find-text-search.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Include the picked project set in search request identity; invalidate old hits and issue a new search when the pick changes. Test a pick change both during and after a request. (evidence: .plans/20261216-235202-chat-find-text-search.md:101; apps/dashboard/page/js/shell/scope-menu.js:70)
2. Specify bounded, incremental transcript reading and processing so a cold search does not read and parse an entire large transcript at once. Preserve the newest 400 KB and fork deduplication, and add a large-transcript test. (evidence: .plans/20261216-235202-chat-find-text-search.md:20; .plans/20261216-235202-chat-find-text-search.md:29; apps/dashboard/features/chat/chat-titles.mjs:23)
3. Match snippet text before HTML escaping, escape each text segment separately, and wrap only matched segments in mark elements. Treat search words as regex literals and test HTML entities and regex metacharacters. (evidence: .plans/20261216-235202-chat-find-text-search.md:33; .plans/20261216-235202-chat-find-text-search.md:101)

SHOULD FIX:
1. Define cache eviction for searches limited to selected projects and for overlapping searches, so one search does not evict unrelated or newer cache entries. (evidence: .plans/20261216-235202-chat-find-text-search.md:27; .plans/20261216-235202-chat-find-text-search.md:31)
2. Correct the chatsModel caller reference from the key sheet to keys.js. (evidence: .plans/20261216-235202-chat-find-text-search.md:93; apps/dashboard/page/js/shell/keys.js:25)
3. Define the wrapped reader option or another observable test seam for proving cache reuse. (evidence: .plans/20261216-235202-chat-find-text-search.md:99; .plans/20261216-235202-chat-find-text-search.md:115)
4. Make the browser comparison use the same made-up fixture for both versions, or avoid depending on live dashboard data. (evidence: .plans/20261216-235202-chat-find-text-search.md:143; .plans/20261216-235202-chat-find-text-search.md:144)

ADD THESE EDGE CASES:
- Invalidate pending timers and responses immediately when the query changes or becomes shorter than three characters.
- Keep separate transcript records that have no UUID.
- Avoid caching an incomplete build under an unchanged signature when a transcript changes or becomes readable during the build.
- Make server matching and page marking agree for HTML-sensitive characters, regex metacharacters, and non-ASCII letters.
- Do not interpret an empty list from a selected group as a request to search every project.

Do not change anything the validation did not flag.
```