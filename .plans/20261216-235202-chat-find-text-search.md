# Plan: Search inside the chat text

- **Base**: main
- **Parent**: `.plans/20261216-235201-chat-find-parent.md`
- **Tickets**: orangegoran/claude-config#448
- **Sprint**: night-1221
- **Lane**: full (R1 size: 14 files, limit 4)

## Goal

Plan 1 of the parent plan. The search box of the Chats side view also finds a project chat by the text of its questions and answers, not only by its title. A row found by its text shows one line of the message with the hit under its small line, the words of the search marked.

Example (made-up data): the project `acme` has the archived chat `chat-20261210-101500`, title "Login page layout", whose second answer holds the line "The second plan did not start because its Waits-for line names the old slug." The owner types `did not start` in the Chats search. No title matches. 250 ms after the last key, the page asks `GET /api/chat-search?q=did%20not%20start&projects=acme`. The server finds all three words in that one answer and gives `{ hits: [{ project: 'acme', slug: 'chat-20261210-101500', snippet: 'The second plan did not start because its Waits-for line names the old slug.' }] }`. Archived opens, and the row "Login page layout" shows `acme` on its small line and the snippet on a third line, with `did`, `not` and `start` marked. A chat that has `did` in one answer and `start` in another is not a hit.

## Context

- Parent plan sections: Goal, Plans item 1, Owner decisions.
- Before launch: plan 0 of the parent (model titles: `apps/dashboard/features/chat/chat-titles.mjs`, the `aiTitle` and `asked` fields in `project-chat.mjs` and `chats-side.js`) must be committed and pushed to `main`. On 2026-12-16 it is in the owner's main checkout only (not on `origin/main`); this plan edits `chat-titles.mjs` in step 1.
- The chat list: `projectChatsOf()` in `apps/dashboard/features/chat/project-chat.mjs` gives each project chat and also puts chats with no `aiTitle` into the title queue (a side effect). `chatsModel()` in `apps/dashboard/features/chat/chats-side.js` filters the rows with `hit()` (`chats-side.js:34`: one case-insensitive substring of the whole search text, not per word). The search box is `#chatq`.
- The transcripts: a chat's sessions are `a.own` of its chat file (`<stateDir>/ask/<slug>.json`, oldest first). An old chat file has no `own`. Decision of this plan: the search then reads `a.current.base` and then `a.current.id` when it is another session (both, base first, no session twice), in the order that `projectChatsOf()` uses to pick the transcript of the first title (`project-chat.mjs:45`). Each session is `<transcriptDirFor(proj.root)>/<id>.jsonl`. A transcript record usually has a `uuid` (a record with none is handled in Decisions); a fork can copy the records of its base, so the same `uuid` can show in two sessions.
- The text of a record: `chatGist()` in `chat-titles.mjs` reads user and assistant text blocks and skips meta records, tool calls, tool results and thinking (`textOf()`).
- Counts (2026-12-16): 131 project chat files (`ls ~/.claude/pipeline-dashboard/state/*/ask/chat-*.json`), 24 GB in `~/.claude/projects` (`du -sh ~/.claude/projects`). The text part per chat was not measured.
- Decisions taken for this plan: see Decisions taken for the owner.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **A hit needs every word of the search in one message (one transcript record), case-insensitive, each word at the start of a word.** A record that holds the whole search text as one phrase ranks before the others; then the chat with the newest `lastActive` (the newest transcript mtime) first. Reason: with every word anywhere in a long chat, common words (`did`, `not`) match nearly every chat (validation round 1); a word start keeps `not` from matching `cannot`. Words are the search text split on spaces; a word with no letter or digit is dropped; a search with no word left gives no hits. Each word goes into the pattern as a literal (its special characters escaped), and a word start is `(?<![\p{L}\p{N}])` with the flags `iu`, so `fix(chat)` gives no error and `über` matches. The phrase is the kept words joined by one space; a record holds the phrase when its text, with each run of white space made one space, holds it at a word start (so `did  not start` and `did not start` rank the same, and a dropped word such as `--` does not count). `chatWords(q)` builds the word patterns and the phrase pattern once per search and gives `{ words, phrase, res, phraseRe }`; `chatRecordHit(text, w)` takes that object, so no pattern is built per message. The rank decides only which 50 hits the server gives; the page keeps its own row order (newest created first).
- **A text cache per chat, in the server memory.** Key `<project>/<slug>`, value `{ sig, records }`, where `records` is the list of message texts (newest last) and `sig` is the session list with the size and mtime of each transcript (`<id>:<size>:<mtimeMs>` joined). A search builds an entry again only when its `sig` changed: a new session, a removed session, or a write to any session. A session file that does not exist is `<id>:missing` in the `sig`, so a chat with a deleted session keeps its entry. After a search, the entries of the projects that it searched whose chat it did not list (a removed chat) are dropped; at each search, the entries of a project that is not registered any more are dropped. Entries of other registered projects stay. Reason: a pick change must not throw away the cache of the other projects (validation round 2). Reason: about 130 chats fit in memory; no files to clean up; the mtime of one file is not enough (validation round 1).
- **Only the text of questions and answers; a compaction summary record (`isCompactSummary: true`) is skipped; a record whose `uuid` was seen in an earlier session of the chat replaces the earlier copy: the earlier copy leaves the list (when it is still in it) and the record goes to the newest place (a record with no `uuid` is never merged); at most 400 000 characters of text per chat (the newest text wins).** Reason: tool output is most of the transcript size; a compaction summary holds the words of the whole chat in one record (`grep -rl isCompactSummary ~/.claude/projects/<repo dir>` finds such records); a fork can repeat its base. Not verified: that a fork keeps the `uuid` of its base records; when it does not, its repeated text counts twice, inside the 400 000-character cap.
- **The cache is built line by line: `readline` over `createReadStream` (`node:fs`, `node:readline`), one transcript at a time, and a rolling list that keeps only the newest 400 000 characters of text while it reads.** A transcript is never read into memory whole. Two searches at the same time share one build only when the `sig` is the same; a search that reads another `sig` starts its own build, and an entry is kept only under the `sig` it was built from. The default line reader listens for the stream `error` event and ends with that error, which counts as a read failure of that transcript (the search goes on with the other transcripts; the server never stops on it). A transcript that is missing or cannot be read gives no records; a line that is not JSON (a write in progress) is skipped. The build reads the `sig` before and after it reads the transcripts; when they differ, or when a transcript of the chat that exists could not be opened or read (any error but a missing file), it gives its records to this search but does not keep them, so the next search builds again (also when the `sig` did not change, for example a file that is readable again). Memory: the kept text is at most 400 000 characters per chat (at most about 52 M characters, about 105 MB at 2 bytes per character, for 131 chats: 400 000 × the 131 chat files counted in Context, not measured on real text); readline holds one line at a time, so one very long line is held whole while it is read, and a line over 1 MB is skipped after it is read; the `uuid` Set of one build holds only the ids of that chat and is dropped after the build. Reason: a cold first search must not block the server or hold a large transcript in memory (validation round 2). A search builds the pattern of each word once, and waits one event loop turn (`setImmediate`) after each chat, so a search over all cached text does not block other requests.
- **The search reads the chat files itself (the `ask` folder of each project, the `PROJECT_CHAT` names, `loadChat()`, and only `ask` and `plan` chats, as `projectChatsOf()` does), not `projectChatsOf()`.** Reason: a search must not start title work.
- **The page sends the projects of the pick; the server searches only those projects, then gives at most 50 hits.** Reason: the limit must not hide a hit of the picked project behind hits of other projects (validation round 1). Archived chats count.
- **The page asks the server only when the trimmed search text has 3 or more characters, 250 ms after the last key, and not while an input method builds a word (`compositionstart` to `compositionend`). The identity of a search is the search text and the picked project names. `renderChatSide()` checks the identity after its Chats view check and before its "HTML did not change" early return (`chats-side.js:237-242`), and starts the 250 ms timer when the identity differs from the identity of the shown text hits and of the waiting timer or request, so a pick change searches again. Each request has a number; an answer whose number is not the newest is dropped. Text hits show only for their own identity. When the text gets shorter than 3 characters or is cleared, the waiting timer stops and the text hits clear at once. A pick with no project sends no request. While a request runs, or after an error, the list shows the title hits only, with no new message (the existing "No chat matches." shows when there is no title row, as today). A paint of `#chatlist` never touches `#chatq` (they are siblings), so a state tick or an answer may paint the list while an input method builds a word; only the request waits for `compositionend`.** Reason: few requests while the owner types; no stale rows; a pick change must search the new projects (validation round 2).
- **The snippet is one line of the record: the line that holds the first hit of the longest word, cut to 160 characters around that hit at a space, with `…` at a cut end; when the 160-character window has no space at a cut end (a long URL, a hash, text with no spaces), it cuts there hard: the 160-character limit wins. `markChatSnippet(snippet, q)` finds the word hits in the raw snippet text with the same word-start rule as `chatRecordHit()`, merges hits that overlap (`no` and `not`), then escapes each part (hit and non-hit) by itself and wraps only the hits in `<mark class="qhit">`.** Reason: `markHits()` of `page/js/ship/plan-rows.js` walks live DOM nodes, and `rowHtml()` builds a string that tests read in Node; a mark added after the escape can land inside `&amp;` (validation round 2).
- **The word rule is one pure module, `features/chat/chat-words.js`, that the server (`chat-search.mjs`) and the page (`chats-side.js`) both import: `chatWords()`, `chatRecordHit()`, `chatSnippet()` and `markChatSnippet()`.** It is a page file of the chat feature entry (the `page` list in `features/index.mjs`), so the page loads it at `/features/chat/chat-words.js`; it uses no DOM and no Node module. The server already imports chat page files this way (`chat-actions.mjs:6` imports `./commit-offer.js`). All chat page files share one `FEATURE_PAGES.chat` object, and a repeated export name stops the server at startup (`routes/page.mjs:151-152`), so the exports have chat names (below). Reason: the server match and the page marks must agree. It is not `hitRegex()` of `plan-rows.js`: that rule matches any part of a word and ignores dashes inside words, which is right for plan file names but too wide for long chat text. No regular expression with the `g` flag is kept between calls.
- **Only project chats (the rows of 💬 Chats and Archived); the side view only, not the ⌘K palette.** Reason: smaller change; plan, conductor and lead chats are not in the owner's need.

## Hard rules

- Restart after dashboard changes: the change is in `apps/dashboard/features/chat/`; a pipeline run in a worktree does not restart, so `npm run restart` after the merge is under Open items.
- No npm dependencies: Node built-ins only (`node:fs`, `node:readline`, `node:path`); `chat-words.js` uses none.
- Public repo: no private data: test transcripts and examples use made-up text; the Goal example uses the project `acme`, and the end-to-end tests use `demo`, the project of the test harness.
- Global rules affect every project: not touched.
- Never stop processes by name: the server tests use `dashboard-helpers.mjs` (`setup()`, `cleanup()`), which stop the test server by its PID.
- Tests for logic changes: new `apps/dashboard/features/chat/chat-search.test.mjs` and `chat-words.test.mjs`; new cases in `chat-titles.test.mjs`, `chats-side.test.mjs`, `routes-project-chat.test.mjs` and `dashboard-project-chat.test.mjs`.
- Docs: current state only: the Chats side view paragraph of `docs/plans-dashboard.md`, one line per paragraph.
- Contracts: no shared contract source; the new endpoint shape is in Contracts below.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/chat-search?q=<text>&projects=<name>,<name>` | GET | the dashboard page only: the global check `crossSiteReason()` of `server.mjs` refuses another host and a cross-site request with 403, as for every `/api/` row; read only; no rate limit (the page sends at most one request per 250 ms) |

## Contracts

`GET /api/chat-search?q=<text>&projects=<names>` → 200 `{ hits: [{ project, slug, snippet }] }`, phrase hits first, then newest chat first, at most 50 hits. `projects` is a comma list of registered project names: a missing `projects` parameter searches every registered project; an empty value, or a list with only unknown names, gives no hits; an unknown name in a list is skipped. A trimmed `q` with fewer than 3 characters, or with no word left, gives 200 `{ hits: [] }`. `snippet` is plain text, at most 160 characters plus the `…` marks. Consumer: `chats-side.js` only.

## Reference implementation

- Closest existing pattern: the title search of the Chats side view (`chatsModel()` in `chats-side.js`) and the GET routes with query values (`/api/ledger` in `features/checklist/routes.mjs`, the `url` handler argument); the page GET with `fetch` and `encodeURIComponent` in `features/checklist/peek.js` (`/api/plan?project=…`); the transcript reader `chatGist()` in `chat-titles.mjs`.
- Files read end to end: `apps/dashboard/features/chat/chat-titles.mjs`, `apps/dashboard/features/chat/project-chat.mjs`, `apps/dashboard/features/chat/chats-side.js` (model, rows, render), `apps/dashboard/features/chat/routes-project-chat.test.mjs`.
- Mirror: `chatGist()` → `recordText()` (one record at a time, for the line-by-line reader); `projectChatsOf()` chat listing → `chatsToSearch()` in `chat-search.mjs` (no title queue); `hit()` in `chatsModel()` → the text hit option of `chatsModel()`; the `/api/ledger` row → the `/api/chat-search` row.
- Deviations: an own word rule (`chat-words.js`) instead of `hitRegex()` — see Decisions; an own string mark helper instead of `markHits()` — it needs no DOM and escapes each part.

## Affected files

- `apps/dashboard/features/chat/chat-titles.mjs` — modified: export textOf and a new recordText
- `apps/dashboard/features/chat/chat-words.js` — new: chatWords, chatRecordHit, chatSnippet and markChatSnippet, shared by the server and the page
- `apps/dashboard/features/chat/chat-words.test.mjs` — new: the word rule and mark cases
- `apps/dashboard/features/index.mjs` — modified: chat-words.js in the page list of the chat entry
- `apps/dashboard/features/chat/chat-search.mjs` — new: the chat list, the cache and search
- `apps/dashboard/features/chat/project-chat.mjs` — modified: the GET route row and the allProjects need
- `apps/dashboard/features/chat/chats-side.js` — modified: the request, the text hits option of chatsModel, the snippet line with marks
- `apps/dashboard/features/chat/chats-side.css` — modified: the snippet line style
- `apps/dashboard/features/chat/chat-titles.test.mjs` — modified: recordText cases
- `apps/dashboard/features/chat/chat-search.test.mjs` — new: the search cases
- `apps/dashboard/features/chat/chats-side.test.mjs` — modified: text hit rows, stale answers, marks
- `apps/dashboard/features/chat/routes-project-chat.test.mjs` — modified: the route list and the needs
- `apps/dashboard/features/chat/dashboard-project-chat.test.mjs` — modified: the endpoint end-to-end cases
- `docs/plans-dashboard.md` — modified: the Chats side view search paragraph
- `changelog.d/20261217-chat-text-search.yaml` — new: the release note

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `makeChatSearch()` | `features/chat/chat-search.mjs` | `makeChatSearch` | `features/chat/project-chat.mjs` | none (made once in projectChatRoutes, so the cache lives as long as the server) |
| `GET /api/chat-search` | `features/chat/project-chat.mjs` | the `routes` list of projectChatRoutes | `features/chat/index.mjs` spreads the project routes | the `routes` list; `allProjects` added to PROJECT_CHAT_NEEDS (the chat feature NEEDS of `features/chat/index.mjs` take it from there; `allProjects` is in CTX of `server.mjs`) |
| `chat-words.js` | `features/chat/chat-words.js` | `chatWords`, `chatRecordHit`, `chatSnippet`, `markChatSnippet` | `features/chat/chat-search.mjs` (server, relative import) and `features/chat/chats-side.js` (page, relative import) | the `page` list of the chat entry in `features/index.mjs` (served at `/features/chat/chat-words.js`) |
| `recordText()`, `textOf()` | `features/chat/chat-titles.mjs` | named exports | `features/chat/chat-search.mjs` | none |
| the text hit request | `features/chat/chats-side.js` | none (module code) | the `#chatq` input listener of initChatsSide | none (uses the page's `fetch`, as `peek.js`) |

## Breaking changes

- `PROJECT_CHAT_NEEDS` gets `allProjects`: the test "PROJECT_CHAT_NEEDS names every context key" in `routes-project-chat.test.mjs` reads the keys from the source, so it stays green; `features/chat/index.mjs` joins the needs, and CTX has the key.
- The route list of projectChatRoutes gets a 4th row: the exact list in the test "project chat route rows have the expected methods and paths" changes in the same step.
- `chatsModel()` gets a new option `textHits` (default an empty Map); its callers `modelNow()` in `chats-side.js` and `goNextAsk()` in `page/js/shell/keys.js` keep working with the default; `page/js/shell/key-sheet.js` only reads a model. A row gets the new fields `snippet` and `textHit`.
- None outside the chat feature.

## Steps

1. **Export the text rule.** In `chat-titles.mjs`, export `textOf()` and add `recordText(record, seen)`: the trimmed text of one parsed user or assistant record (same skips as `chatGist()`, plus `isCompactSummary`), or '' for a skipped record; it skips a record whose `uuid` is in the Set `seen` and adds the `uuid` when there is one. Add the cases to `chat-titles.test.mjs`.
2. **The word rule.** New `chat-words.js` with `chatWords(q)` (split, drop words with no letter or digit, build the patterns once; `words` is `[]` for a trimmed `q` under 3 characters), `chatRecordHit(text, w)` (w from `chatWords()`; every word at a word start; gives 2 for the phrase, 1 for all words, 0 for none), `chatSnippet(text, words)` (the rule of Decisions) and `markChatSnippet(snippet, q)` (hits in the raw text by `chatWords(q)`, overlaps merged, each part escaped, hits wrapped). Add it to the `page` list of the chat entry in `features/index.mjs`. Add `chat-words.test.mjs`.
3. **The search module.** New `chat-search.mjs`: `makeChatSearch({ chatNow, transcriptDirFor, allProjects, readLines })` with `search(q, projectNames)`: list the chats of the projects (Decisions), build or reuse each cache entry (sig before and after, `readLines(file)` gives the lines of one transcript as an async iterator, by default `readline` over `createReadStream` with an `error` listener (Decisions); the rolling 400 000-character list; one shared build), rank, cut at 50, drop entries as Decisions says. `readLines` is the test seam that counts the reads. Add `chat-search.test.mjs`.
4. **The route.** In `project-chat.mjs`, make one search object in projectChatRoutes and add the row `{ method: 'GET', path: '/api/chat-search', handler }` that reads `q` and `projects` from `url.searchParams` and answers with `json(res, 200, { hits })`; a thrown error is caught in the handler, logged with `redact()`, and answered with 500 `{ error: 'The chat search failed.' }` (the outer catch of `server.mjs:704-705` would send `String(e)`, which can hold a path). Add `allProjects` to PROJECT_CHAT_NEEDS. Update the route list test and add a handler case in `routes-project-chat.test.mjs`.
5. **The page.** In `chats-side.js`: an exported `textSearch` object (`{ id, seq, timer, hits }`, `hits` a Map of key → snippet) and an exported `searchDeps` object (`{ fetch, setTimeout, clearTimeout }`, the page's own functions by default) that tests replace. `renderChatSide()` reads the identity (trimmed text + picked project names, from `scopeHas()` over `ctx.state`) and acts as Decisions says (start, stop or keep the timer; clear the hits). The timer sends `searchDeps.fetch('/api/chat-search?q=' + encodeURIComponent(q) + '&projects=' + encodeURIComponent(names.join(',')))`; an answer whose number is not the newest is dropped; then it paints. The `#chatq` box gets `compositionstart` and `compositionend` listeners (no timer while a word is built; `compositionend` paints). `chatsModel()` takes `textHits` (the Map of the shown identity), and `modelNow()` passes it, so `revealChatRow()` (⇧⌘E) keeps a search that shows the row only by its text: a project chat that fails the title filter but has a text hit is a row with `textHit: true` and `snippet`. `rowHtml()` writes a third line `<span class="cssnip">` with `markChatSnippet()`. Add the cases to `chats-side.test.mjs`; the existing tests that type in `#chatq` set `searchDeps` to fakes first, and each test that reads or writes `textSearch` resets its fields first (`apps/dashboard/AGENTS.md`, shared page state).
6. **The style.** In `chats-side.css`, `.cssnip`: one line, the small text color, ellipsis at the end.
7. **End-to-end.** In `dashboard-project-chat.test.mjs`, write a made-up chat file and transcript under the test HOME, check the endpoint cases of Tests, and remove both in a `finally` (as the archived-chat test does).
8. **Docs.** `docs/plans-dashboard.md`, the Chats side view search paragraph: the search also finds the words of one question or answer, and the row shows that line.
9. **Release note.** Add `changelog.d/20261217-chat-text-search.yaml` with `/changelog-entry`; `node .claude/scripts/changelog-validate.mjs --base origin/main` must print `PASS`.

## Tests

### Unit tests

- `recordText`: user and assistant texts; meta, tool calls, tool results, thinking and `isCompactSummary` records give ''; a `uuid` in `seen` gives ''; two records with no `uuid` both give their text.
- `chatWords`: `did not start` gives 3 words and the phrase `did not start`; `did  not -- start` gives the same words and phrase; `ab` and `  a ` give `[]`; `--- !!` gives `[]`; `fix(chat)` gives one word and no error.
- `chatRecordHit`: all words in one record → 1; the exact phrase → 2, also with two spaces or a line break between its words in the record; `not` does not hit `cannot`; case does not count; `über` hits `Über`; `fix(chat)` hits the literal text `fix(chat)`.
- `chatSnippet`: the line with the hit of the longest word; a cut with `…` at both ends at 160 characters, at a space; a 300-character URL with the hit in it is cut hard to 160 characters; a short line whole.
- `markChatSnippet`: `<b>did</b> not start` with q `did start` gives escaped text with two marks and no tag; `a & b amp` with q `amp` marks only the word `amp`, and `&amp;` stays whole; a q with `.*` marks nothing that is not the literal text; q `no not` on `not now` gives one mark over `not` and one over the `no` of `now` (overlaps merged, no nested mark); `cannot` gets no mark for `not`.
- `makeChatSearch` with a throwaway transcript folder (a fake `readLines` counts the reads): a chat with the words in two different records is not a hit; a phrase hit ranks before a newer word hit; an archived chat is found; a chat of a project not in `projectNames` is not searched; 60 hits give 50; a write to an older session, a new session and a removed session each rebuild the entry (`sig`); a same `sig` reads no file again; a `sig` that changes during the build is not kept (the next search reads again); a transcript that cannot be read is not kept, and a later search with the same `sig` finds its text once it is readable; a line over 1 MB is skipped; an older copy of a record that left the 400 000-character list is in the list again when a later session (a fork) holds the same `uuid`; a session file that is missing gives `<id>:missing`, and the entry is kept (a second search reads nothing); a search with another `sig` while a build runs does its own build and keeps only its own `sig`; the default reader over a missing file and over a folder named `x.jsonl` gives no records and no crash; a 5 MB transcript keeps only the newest 400 000 characters and is read through `readLines`, not whole; a search of project A keeps the entries of project B; a project that is not registered drops its entries; `projects` empty or only unknown names gives no hits; a missing transcript gives no hit and no error; a fork session with the same `uuid` records counts its text once; the 400 000-character cap keeps the newest text; two searches at the same time with the same `sig` share one build; a chat file that is removed drops its cache entry; a chat with no `own` reads `current.base` and then `current.id` when it is another session.
- `chatsModel` with `textHits` (through `modelNow()` too: ⇧⌘E on a row shown only by its text keeps the search): a text hit adds a row with `snippet` and `textHit`; a title hit keeps its normal row; an archived text hit goes to Archived; the project pick still filters.
- The request (fake `searchDeps`): the timer starts only for 3 or more trimmed characters; a change to 2 characters or a clear stops the waiting timer and clears the hits at once; an older answer changes nothing; a pick change with the same text starts a new search, also while a request runs, and the answer of the old pick is dropped; no timer while an input method builds a word; a pick with no project sends no request; a clear, a change to 2 characters or an empty pick while a request runs makes its late answer change nothing; the request URL holds the text and the picked names; typing that leaves the title rows the same still starts the search (the identity check comes before the early return).

### End-to-end tests

- `GET /api/chat-search?q=did%20not%20start&projects=demo` with a made-up chat and transcript → 200 and one hit with the snippet.
- `GET /api/chat-search?q=ab` → 200 `{ hits: [] }`; no `q` → 200 `{ hits: [] }`.
- `GET /api/chat-search?q=did%20not%20start&projects=unknown` → 200 `{ hits: [] }`; `projects=` (empty) → 200 `{ hits: [] }`; no `projects` parameter → the hit of the made-up chat.
- `GET /api/chat-search?q=fix(chat)` → 200 (no 500).
- A search error (a route unit test in `routes-project-chat.test.mjs` whose `allProjects` override throws `new Error('/tmp/example/x.jsonl')`) → 500 `{ error: 'The chat search failed.' }`, and the answer does not hold the path.
- The same request with `Sec-Fetch-Site: cross-site` → 403 (the global check).
- 404 does not apply: the route has no id in its path; an unknown project name gives an empty list (above).

### Harness constraints

- The end-to-end tests run a real server with a throwaway HOME (`dashboard-helpers.mjs`), so the transcript folder comes from `transcriptDirFor()` of that HOME; the test writes the made-up transcript there. The title queue of plan 0 is off in the test server (`DASH_NO_SUMMARY` in `dashboard-helpers.mjs`).
- The 250 ms timer and the stale-answer drop are checked in the unit tests of `chats-side.js` with a fake `fetch` and a fake timer, not end to end.

### AI output

None — no line is about text an AI model writes.

## Browser test

- Routes: `/` with the Chats side view open (the chat icon of the activity bar).
- Siblings: the ⌘K palette chat search (not changed; check that it still finds by title).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch.
- Account and data: a test dashboard by the "Run a test dashboard by hand" row of `AGENTS.md`, on a free port (not the fixed 4911) and, before any click, a check that every project root in its `/api/state` is in the test folder (`apps/dashboard/AGENTS.md`, "A test dashboard proves it is its own before it writes"), with a throwaway HOME that holds one made-up project chat (chat file and transcript, as the end-to-end test writes them). When the run has no allow rule for that command, the owner does this check by hand after the merge (Open items).
- What to compare: on the test dashboard with the made-up chat, the search by a word of its title shows the row with no snippet line (the old behavior stays); the search `did not start`, which is only in an answer, shows the row with the snippet line and three marks; a change of the project pick to a project with no chat hides the row; the snippet line does not wrap at 390 px. No live dashboard data is used.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/chat-words.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/chat-search.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/chat-titles.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/chats-side.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/routes-project-chat.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/dashboard-project-chat.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/features.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
```

## Open items

- After the merge: `npm run restart` in the main checkout.
- The browser test, by the owner, when the run cannot start a test dashboard.
