**Validation round:** 3

## Plan validation: 20261216-235202-chat-find-text-search.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round 2 edits landed and fit the code. A server module can import a chat page file: the repo already does this, the file is served once it is in the `page` list, and same-folder imports need no `KNOWN_USES` entry. Nothing here is blocking. Eight non-blocking points are open. The most important ones: where the identity check goes in `renderChatSide()` (the paint early return can skip it), whether `modelNow()` passes the text hits, and running `features.test.mjs`, because the new page file joins the duplicate-export scan.

### Answers to the caller's specific questions

- **One file imported by the server and the page: yes, and the repo already does it.** `features/chat/chat-actions.mjs:6` imports `./commit-offer.js` (a chat page file, `features/index.mjs:48`). `features/sprints/sprint-issue.mjs:6` imports `./sprints.js` (a sprints page file, `features/index.mjs:43`). `package.json:5` has `"type": "module"`, so Node loads a `.js` file as ESM.
- **Serving:** `featurePageRoutes()` (`routes/page.mjs:102-118`) serves only the files in an entry's `page` list at `/features/<name>/<file>`. An unlisted file gets no route (`test/features.test.mjs:46`). The plan adds `chat-words.js` to the chat `page` list (step 2, Wiring row 3), so the relative import `./chat-words.js` in `/features/chat/chats-side.js` resolves.
- **KNOWN_USES:** the import scan skips files inside the feature's own folder (`apps/dashboard/test/features.test.mjs:240`, `if (file.startsWith(folder) …) continue`). `chat-search.mjs` and `chats-side.js` both import `chat-words.js` from `features/chat/`, so no `KNOWN_USES` pair is needed. Correct as planned.
- **One new constraint the plan does not name:** each file in the `page` list is spread into one `FEATURE_PAGES.chat` object (`routes/page.mjs:82-96`). A duplicate export name across the chat page files makes the server throw at startup (`routes/page.mjs:151-152`), and `test/features.test.mjs:290` checks the real `FEATURES`. I searched for `searchWords`, `recordHit`, `snippet`, `markSnippet`, `textSearch` and `searchDeps` and found no export of these names today, so no clash now (see N5).

### Round 2 edits checked

- `chat-words.js` shared module: the wiring is correct (above). It has no DOM and no Node imports, as Decisions say.
- The line-by-line reader with the sig check: the plan uses `readline` over `createReadStream` (Node built-ins) and reads the sig before and after the build. The `readLines` seam lets tests count the reads. The session list (`a.own`, then `a.current.base`, then `a.current.id`) matches `project-chat.mjs:45`. `a.own` collects every session of a root chat, the followed copies too (`chat-session.mjs:212`).
- Cache eviction: the plan drops entries of the searched projects whose chat was not listed, and entries of unregistered projects. Entries of other registered projects stay. `allProjects` is a CTX key (`server.mjs:250`, `server.mjs:517`) and returns `stateDir` and `root` (`routes/registry.mjs:39-62`, `:101`).
- Page identity (text + pick) and its timer: `scope-menu.js:70` calls `renderChatSide()` on a pick change, so a check in `renderChatSide()` does catch pick changes. Placement is still open (N1).
- `markSnippet`: it finds hits in the raw text, then escapes each part, so the round 2 `&amp;` defect is fixed. Overlap and cut-edge cases are still open (N4).
- `routes-project-chat.test.mjs:39` holds the exact route list that step 4 updates. `:16-19` reads the NEEDS keys from the source, as Breaking changes says.
- `keys.js:25` is the second `chatsModel()` caller. It passes no `textHits`, and the default keeps it working.
- `DASH_NO_SUMMARY: '1'` is set in `test/dashboard-helpers.mjs:215`, as the Harness constraints say.
- `crossSiteReason()` applies to GET requests too (`server.mjs:216-226`, `:686-687`), so the 403 e2e case is real.
- Lane: `node .claude/scripts/lane-check.mjs plan <plan>` prints `full (R1 size: 14 files, limit 4)`, the same as the header.

### Blocking issues

None.

### Non-blocking concerns

1. [Edge case / wiring] The plan does not say where the identity check goes in `renderChatSide()`. — `features/chat/chats-side.js:237` returns when the view is not Chats, and `:242` returns when the HTML is unchanged (`html === lastHtml || ctx.selectionIn(list)`). — If the check goes after `:242`, typing `did not sta` → `did not start` with no title hit gives the same HTML, so no search starts. A selection in the list also blocks it. — Say that the identity check (start, keep or stop the timer; clear the hits) runs after the view check at `:237` and before the HTML compare at `:242`. Add a unit case: two key presses that do not change the title rows still start the timer.
2. [Wiring / ambiguity] Step 5 does not say whether `modelNow()` passes the text hits. — `chats-side.js:151` (`modelNow`), `:262-267` (`revealChatRow()` clears the search box when `modelNow(q)` lacks the row). Breaking changes says `modelNow()` "keeps working with the default". — If `modelNow()` does not pass `textSearch.hits` for the current identity, ⇧⌘E on a chat that shows only by a text hit clears the owner's search. If `renderChatSide()` builds its own model, the two disagree. — Say that `modelNow(q)` passes `textHits` when the identity matches (else an empty Map). Add a `revealChatRow` case that keeps a search whose row shows by its text hit.
3. [Performance, not verified] A warm search runs the regexes over every cached record with no await, on each request. — Decisions bullet 2 (up to 400 KB per chat, about 131 chats: `ls …/ask/chat-*.json`). — In the worst case that is about 52 M characters (about 105 MB of UTF-16 in memory), scanned with `iu` lookbehind regexes once per word. This can block the event loop for hundreds of ms per search. The plan says "The text part per chat was not measured". — Build each word's RegExp once per search, not once per record. Yield (`await new Promise(setImmediate)`) between chats, or state the measured time. Name the worst-case memory in Decisions.
4. [Edge case] `markSnippet` behavior on overlapping hits and at a cut edge is not specified. — Decisions bullet "The snippet is one line …"; Tests `markSnippet`. — (a) With q `no not`, the hits of `no` and `not` overlap at "not", and two `<mark>` ranges can nest or split a word. (b) A snippet cut inside a word (`…not` from `cannot`) puts `…` before `not`, so `(?<![\p{L}\p{N}])` marks a hit that the server rule does not count. — Merge overlapping ranges before wrapping. Either start the cut at a word boundary or accept (b) and say so. Add both cases to `chat-words.test.mjs`.
5. [Constraint not named] All chat page files share one export namespace, and a duplicate name stops the server at startup. — `routes/page.mjs:64-77`, `:151-152`; `test/features.test.mjs:283-291`. — `snippet` is a generic name in `FEATURE_PAGES.chat`. A later chat page file that exports `snippet` breaks startup. — Name the rule in Hard rules or Wiring. Consider a specific name (`chatSnippet`).
6. [Verify] "How to verify" does not run the feature-list test, although step 2 changes `FEATURES`. — `apps/dashboard/test/features.test.mjs:290` (duplicate exports over the real list), `:293-299` (generated imports). — Add `node .claude/scripts/check-slot.mjs one apps/dashboard/test/features.test.mjs`. It has the same allow rule (`.claude/settings.json:38`).
7. [Tests] Unit test isolation for the module state. — `apps/dashboard/AGENTS.md:30` ("each test that reads or writes it resets its fields first"); `chats-side.test.mjs:145-166` (`fakeSide()` reuses the one module). — `textSearch` (`id`, `seq`, `timer`, `hits`) persists across tests. A stale identity from one test can keep a later test from starting its timer. — Say that `fakeSide()`, or each new test, resets `textSearch` and sets `searchDeps` fakes first.
8. [Tests / e2e] Step 7 does not say that the made-up chat file and transcript are removed. — The existing pattern is in `dashboard-project-chat.test.mjs:266-276` (a write, then `rmSync` in `finally`). — The shared test server lists the `demo` chats for every later test in the file. — Write the file with a `chat-2020…` slug and `chat: 'ask'`, and remove it (and the transcript) in a `finally`.

Also, a small point (not numbered): Decisions say "with no message" while a request runs. Today `listHtml()` writes "No chat matches." when no title row matches (`chats-side.js:226`). Say whether that text stays while the request runs.

### Edge cases the plan should address

- Two key presses with the same title rows (unchanged HTML) must still start or restart the timer (N1).
- ⇧⌘E on a chat that shows only by its text hit (N2).
- A search with repeated spaces (`did  not`): say whether the phrase rank compares the words joined by one space or the raw text.
- Overlapping word hits and a hit at a cut edge of the snippet (N4).
- The cost of a warm search over all cached text (N3).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `chatsModel` in `keys.js:25`; `PROJECT_CHAT_NEEDS` in `chat/index.mjs:6`; route list in `routes-project-chat.test.mjs:39`)
- [x] Wiring & registration matches the code (page list served by `featurePageRoutes()`; same-folder imports need no `KNOWN_USES`; `allProjects` in CTX)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (404 n/a with reason; 403 via cross-site)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `.claude/settings.json:38`; no deny rule matches)

```
Update the plan at .plans/20261216-235202-chat-find-text-search.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 5 and Decisions, say that the identity check of renderChatSide() (start, keep or stop the timer; clear the hits) runs after the Chats-view check and before the "html === lastHtml || selectionIn" return. Add a unit case: two key presses that do not change the title rows still start the timer. (evidence: apps/dashboard/features/chat/chats-side.js:237, :242)
2. Say that modelNow(q) passes textHits (the hits of the current identity, else an empty Map), so revealChatRow() keeps a search whose row shows only by a text hit. Add that revealChatRow case. (evidence: apps/dashboard/features/chat/chats-side.js:151, :262-267)
3. In Decisions, give the worst-case memory of the cache (400 KB x ~131 chats). Say that a search builds each word's RegExp once and yields between chats (or state a measured search time). (evidence: plan Decisions bullet 2; Context "The text part per chat was not measured")
4. Specify that markSnippet merges overlapping hit ranges. Say how a cut inside a word at a snippet edge is handled. Add both cases to chat-words.test.mjs. (evidence: plan Decisions "The snippet is one line …"; Tests markSnippet)
5. Name the rule that all chat page files share one export namespace and that a duplicate stops the server. Consider a specific name for the snippet export (for example chatSnippet). (evidence: apps/dashboard/routes/page.mjs:64-77, :151-152)
6. Add "node .claude/scripts/check-slot.mjs one apps/dashboard/test/features.test.mjs" to How to verify. (evidence: apps/dashboard/test/features.test.mjs:290, :293-299)
7. Say that the chats-side tests reset textSearch and set searchDeps fakes before each new case. (evidence: apps/dashboard/AGENTS.md:30; apps/dashboard/features/chat/chats-side.test.mjs:145-166)
8. In step 7, remove the made-up chat file and transcript in a finally, as the existing archived-chat test does. (evidence: apps/dashboard/features/chat/dashboard-project-chat.test.mjs:266-276)

ADD THESE EDGE CASES:
- Two key presses with unchanged title rows still start the timer.
- ⇧⌘E on a chat shown only by its text hit keeps the search.
- A search with repeated spaces: say how the phrase rank treats it.
- Overlapping word hits and a hit at a cut edge of the snippet.
- Whether "No chat matches." shows while a text request runs.

Do not change anything the validation did not flag.
```
