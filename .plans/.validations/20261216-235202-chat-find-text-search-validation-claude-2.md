**Validation round:** 2

## Plan validation: 20261216-235202-chat-find-text-search.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes landed: the plan has every template section now. It has the one-record word rule, the per-session `sig`, the `projects` parameter, async reads, the uuid skip, the changelog step, made-up data and a Before launch line. The references are correct: `chatGist()`/`textOf()` (`chat-titles.mjs:11,21`), `projectChatsOf()` (`project-chat.mjs:28-51`), `hit()` (`chats-side.js:34`), `PROJECT_CHAT_NEEDS` (`project-chat.mjs:8`), the NEEDS merge (`features/chat/index.mjs:6`), `allProjects` in CTX (`server.mjs:250,517`), the global `crossSiteReason()` (`server.mjs:216-226,686-687`), the `url` handler argument (`server.mjs:703`, `/api/ledger` at `features/checklist/routes.mjs:378`), `fetch` in `peek.js:50`, `DASH_NO_SUMMARY` (`test/dashboard-helpers.mjs:215`), `raw()` for the 403 case (`test/dashboard-helpers.mjs:321`), the global `mark.qhit` style (`page/js/ship/plan-list.css:31`), the lane line (`lane-check.mjs plan` prints `full (R1 size: 11 files, limit 4)`), and the allow rule `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`). Two rules that the plan writes down give wrong output: the mark helper and the regular expressions of the word rule. Both fixes are small.

### Blocking issues

1. [Edge cases / wrong output] The rule "escape first, then add `<mark>` around each word hit" breaks the escaped text. Evidence: plan Decisions line 33 and Steps line 101; `esc()` gives entities such as `&amp;`, `&lt;`, `&quot;`, `&#39;`. Under the plan's own word-start rule, `amp` in `&amp;` starts after `&`, which is not a letter, so a search for `amp`, `lt`, `gt`, `quot` or `39` marks text inside an entity. The result is `&<mark class="qhit">amp</mark>;`, and the row shows broken text. The unit test "HTML in the snippet never becomes a tag" still passes, so the defect ships. Fix: find the hits in the raw snippet text, split it into hit and non-hit parts, escape each part, and wrap only the hit parts. Add a test: snippet `a & b`, q `amp` gives `a &amp; b` with no mark.
2. [Edge cases / crash] The plan does not escape the regular-expression characters in the search words, and does not define "start of a word" for letters outside ASCII. Evidence: plan Decisions lines 26 and 34 and Steps lines 99 and 101 build "one regular expression" from the words; a word with no letter or digit is dropped, but `fix(chat)`, `c++` and `a.b` keep their letters. Without escaping, `new RegExp('(?:^|\\W)fix(chat')` throws. On the server the route answers 500 (`server.mjs:704-705`). On the page, `markSnippet()` throws inside `renderChatSide()`, and the list paint stops. With `\b` or `\W`, `über` never matches at a word start, because JavaScript `\b` is ASCII only. Fix: escape each word (`w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')`). Write the word start as `(?<![\p{L}\p{N}])` with the `iu` flags, in `recordHit`/`snippet` and in `markSnippet`. Write the "no letter or digit" test as `/[\p{L}\p{N}]/u`. Add unit cases for `fix(chat)` and `über`.

### Non-blocking concerns

1. [Edge cases / wrong data] When the owner changes the project pick, the text hits of the new pick never come. Evidence: plan Steps line 101 sends a request only from the `#chatq` input listener (today `chats-side.js:311`). The request carries the picked projects (Decisions line 31), and `chatsModel()` filters by pick (`chats-side.js:91`). With the search `did not start` and the pick `acme`, the page asks only for `acme`. When the owner then picks `solo`, the `solo` hits stay missing until the owner types again. Suggestion: give `textHits` the picked-project key too. When `renderChatSide()` sees a pick that differs from the pick of the last request (and q has 3 or more characters), it schedules the request again.
2. [Edge cases / cost] "Drop the entries of chats that a search did not list" (Decisions line 27) and "search only the picked projects" (Decisions line 31) work against each other. A search with the pick `acme` drops the cache of every other project. The next search with all projects then reads every transcript of those projects again (24 GB under `~/.claude/projects`, Context line 20). Suggestion: drop only the entries of the searched projects whose chat file is gone, plus the entries of projects that `allProjects()` no longer lists.
3. [Contracts / ambiguity] `projects=unknown` gives `{ hits: [] }` in the e2e list (line 124), but the Contract (line 56) says "a missing or empty `projects` searches every registered project; an unknown name is skipped". An implementation that skips unknown names and then treats the empty list as "all" returns the `demo` hit. Suggestion: state in the Contract that only a missing or empty parameter means all projects; a parameter whose names are all unknown searches nothing.
4. [Edge cases / stale rows] The model must use the text hits only for the search text they were made for. Evidence: Decisions line 32 says "while a request runs … the list shows the title hits only". Step 4 (line 101) does not say that `modelNow()` passes `textHits.map` only when `textHits.q` is the current trimmed q. Without that gate, typing `did not starx` keeps the `did not start` rows for 250 ms plus the request time, and `di` (under 3 characters) keeps them until the next answer. Also, a timer that waits must be cancelled when the text drops under 3 characters or is cleared. Add both to step 4 and to the unit tests (line 117).
5. [Tests / harness] The plan does not say how the unit tests replace `fetch` and the timer. Evidence: Harness constraints line 131 says "a fake `fetch` and a fake timer", but Wiring line 87 uses the page's global `fetch`, and `initChatsSide()` gets no such operation (`chats-side.js:303-307`). The existing tests type 3-character texts (`chats-side.test.mjs:213-217` types `zzz` twice). After this change, those tests start the real timer, and after 250 ms the real Node `fetch` gets the relative URL `/api/chat-search?...`, which rejects. Suggestion: add optional `fetch`/`setTimeout` operations to `initChatsSide()`, with the globals as defaults (or stub `globalThis` in `fakeSide()`). Catch the error of every request (the plan says an error shows title hits only). Say which way in step 4.
6. [Breaking changes / wrong reference] The plan names the key sheet as a `chatsModel()` caller. The real second caller is `page/js/shell/keys.js:25` (the Control+Shift+A order). `key-sheet.js:39` only reads a model. Breaking changes line 93 should name `keys.js:25`. It keeps working with the `textHits` default.
7. [Edge cases / record filter] `chatsToSearch()` must keep the type filter of `projectChatsOf()` (`a.chat` is `ask` or `plan`, `project-chat.mjs:37`). The plan names only the `PROJECT_CHAT` name and `loadChat()` (Decisions line 30). A `chat-…` file with no kind exists in the e2e suite (`dashboard-project-chat.test.mjs:268-269`). Add the filter to step 2 and a unit case.
8. [Edge cases / false hits] A compaction summary is a user record with text that is not `isMeta`, so `chatRecords()` keeps it (`chat-titles.mjs:27-28` skips only `isMeta`). One such record holds a summary of the whole chat, so the rule "all words in one record" becomes "all words anywhere" for chats that were compacted. Suggestion: also skip `isCompactSummary` records, plus user text that is only a `<command-…>`/`<local-command-stdout>` wrapper, and add a unit case.
9. [Edge cases / event loop] The plan says async reads (line 29), but `readFile` of one big transcript loads the whole file, and the loop of `JSON.parse` per line is synchronous. A transcript of 100+ MB (tool output) can block the server for seconds, and the 400 KB cap applies only after the parse. Suggestion: read line by line (`readline` over `createReadStream`), and skip a line before the parse when it has no `"type":"user"` or `"type":"assistant"`. Alternatively, yield (`await setImmediate`) every N lines.
10. [Template / precision] "Newest chat first" (Decisions line 26, Contract line 56) does not name the field. Suggestion: the slug, descending, as in `projectChatsOf()` (`project-chat.mjs:50`). Also note that the page sorts the rows by created time (`chats-side.js:101-103`), so the server's "phrase first" order changes only which 50 hits are kept, not the row order.
11. [Context / precondition, still open] Plan 0 is still only in the working tree. `git status` at the start of this review shows `chat-titles.mjs` and `chat-titles.test.mjs` as untracked, and `project-chat.mjs` and `chats-side.js` as modified. Before the launch, the owner must commit and push them, or step 1 fails in the worktree (it is created from `origin/main`). This is no plan change: it is a reminder.
12. [Not verified] The claim that a fork session copies its base records with the same `uuid` (Context line 18) was not checked against a real transcript: this review reads no real chat data. A unit test with made-up fork records cannot prove it either. Proof: one fork transcript of a throwaway session on the owner's machine. If the claim is wrong, the uuid skip does no harm, but the text of a fork is counted twice before the 400 KB cap.
13. [Edge cases / input method] The `input` listener starts a timer during an input-method composition (AGENTS rule "A text box … keeps the owner's input", `apps/dashboard/AGENTS.md`). The timer should not send while `compositionstart` … `compositionend` is open, and `compositionend` sends. This is low cost to add.

### Edge cases the plan should address

- A search word with regex characters (`fix(chat)`, `c++`) and a non-ASCII word (`über`): see blocking 2.
- A search for `amp`/`lt`/`quot`: see blocking 1.
- A pick change with the same search text: see non-blocking 1.
- A text that drops under 3 characters while a timer waits, or while a request runs: see non-blocking 4.
- A chat file with no `chat` kind, and a compaction summary record: see non-blocking 7 and 8.
- The `projects` parameter with only unknown names: see non-blocking 3.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (except the key-sheet caller, non-blocking 6)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `keys.js:25` is not named
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (404 not applicable, as stated; no auth or tenant)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; one ambiguity, non-blocking 3)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38`)

```
Update the plan at .plans/20261216-235202-chat-find-text-search.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the mark rule: find the word hits in the raw snippet, split it into hit and non-hit parts, escape each part, and wrap only the hit parts in <mark class="qhit">. Do not mark after escaping. Add a unit test: snippet "a & b" with q "amp" gives "a &amp; b" with no mark. (evidence: plan lines 33 and 101; esc() gives &amp; and the word-start rule matches "amp" after "&")
2. State that each search word is regex-escaped before it goes into a RegExp, on the server (recordHit, snippet) and on the page (markSnippet). Write the word start as (?<![\p{L}\p{N}]) with the "iu" flags, and the "no letter or digit" test as /[\p{L}\p{N}]/u. Add unit cases for "fix(chat)" (no throw, a hit) and "über" (a hit at a word start). (evidence: plan lines 26, 34, 99, 101; server.mjs:704-705 answers 500 on a throw; renderChatSide in chats-side.js:234-253 has no try)

SHOULD FIX:
1. Send the text search again when the project pick changes and the search text has 3 or more characters (keep the pick of the last request in textHits). (evidence: chats-side.js:311 has only the input listener; chats-side.js:91 filters by pick)
2. Drop cache entries only for the searched projects whose chat file is gone, and for projects that allProjects() no longer lists. Do not drop the entries of projects outside the pick. (evidence: plan lines 27 and 31)
3. In Contracts, say that only a missing or empty "projects" means all projects; a list whose names are all unknown searches nothing. (evidence: plan lines 56 and 124)
4. In step 4, say that modelNow() passes the text hits only when textHits.q equals the current trimmed search text, and that a timer that waits is cancelled when the text drops under 3 characters or is cleared. Add both to the unit tests. (evidence: plan lines 32, 101, 117)
5. Name how the unit tests replace fetch and the timer: optional fetch/setTimeout operations of initChatsSide() with the globals as defaults, or a stub in fakeSide(). Say that every request catches its error. (evidence: chats-side.test.mjs:213-217 types "zzz"; chats-side.js:303-307)
6. In Breaking changes, name page/js/shell/keys.js:25 as the second chatsModel() caller, not key-sheet.js. (evidence: keys.js:25, key-sheet.js:39)
7. In step 2, keep the type filter of projectChatsOf(): only chat files whose "chat" is "ask" or "plan". Add a unit case. (evidence: project-chat.mjs:37; dashboard-project-chat.test.mjs:268-269)
8. In chatRecords(), skip isCompactSummary user records, and add a unit case. (evidence: chat-titles.mjs:27-28 skips only isMeta)
9. Read each transcript line by line (readline over createReadStream), or yield every N lines, and skip lines with no user or assistant type before JSON.parse. (evidence: plan line 29; Context line 20, 24 GB of transcripts)
10. Name the field of "newest chat first" (the slug, descending, as project-chat.mjs:50). Note that the page sorts the rows by created time (chats-side.js:101-103). (evidence: plan lines 26 and 56)
11. Do not send a request while an input-method composition is open; send at compositionend. (evidence: apps/dashboard/AGENTS.md, the text box rule)

ADD THESE EDGE CASES:
- A search word with regex characters ("fix(chat)", "c++") and a non-ASCII word ("über")
- A search for "amp", "lt" or "quot" (entities in the escaped snippet)
- A pick change with the same search text
- A text that drops under 3 characters while a timer waits or a request runs
- A chat file with no "chat" kind; a compaction summary record
- A "projects" parameter with only unknown names

Do not change anything the validation did not flag.
```
