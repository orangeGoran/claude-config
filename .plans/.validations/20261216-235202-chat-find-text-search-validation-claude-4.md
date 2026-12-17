**Validation round:** 4

## Plan validation: 20261216-235202-chat-find-text-search.md

**Verdict:** APPROVE WITH CHANGES

The round 3 edits are in the plan, and each one agrees with the code. I found no blocking issue. Five non-blocking points remain. Three are internal contradictions: one is in the "pattern built once" statement, one is in the read-failure rule for a missing transcript, and one is about the test project name. The other two are gaps in the reader and the snippet.

Round 3 edits checked against the code:
- Route error catch (step 4): `redact` is already destructured in projectChatRoutes (`project-chat.mjs:12`), and the outer catch sends `String(e)` (`server.mjs:704-705`). A route unit test can make the search throw through the `base(PROJECT_CHAT_NEEDS, {...})` overrides (`routes-project-chat.test.mjs:20,33`). Landed.
- Identity check placement: `chats-side.js:237` (view check), `:241-242` (html and the early return). The plan places the check between them, and the test at plan line 123 proves it. Landed.
- modelNow passes text hits: `chats-side.js:151` (modelNow) and `:262-267` (revealChatRow). `drawChatsBtn()` calls `modelNow('')` (`:162`). With an empty needle every row passes `hit()` (`:34`), so the text hits add no rows and the counts do not change. Landed.
- Renamed exports: `chatWords`, `chatRecordHit`, `chatSnippet` and `markChatSnippet` appear the same way in Decisions (lines 33-34), Affected files (68), Wiring (89), Step 2 (103) and Tests (117-120). No old name is left. None of the new export names (also `textSearch`, `searchDeps`, `textOf`, `recordText`) is exported by another file in `apps/dashboard` (grep). The duplicate-export stop is real: `featurePageProblems()` (`routes/page.mjs:64-77`) throws at `routes/page.mjs:151-152`. Landed.
- Overlap merge: the test `no not` on `not now` (line 120) is correct under the word-start rule: `no`/`not` at 0 merge to [0,3), and `no` at 4 gives [4,6). Landed.
- Lane line "R1 size: 14 files": 15 Affected files minus `changelog.d/**`, which never counts (`lane-check.mjs:75-77`). Correct.
- Allow rule: `Bash(node .claude/scripts/check-slot.mjs *)` is in `.claude/settings.json:38`. All 7 How-to-verify lines go through the test line. `apps/dashboard/test/features.test.mjs` exists.

### Blocking issues

None.

### Non-blocking concerns

1. [Internal contradiction] "A search builds the pattern of each word once" (Decisions, plan line 29) does not fit the signature `chatRecordHit(text, words)` (lines 34, 103), where `words` are the plain strings that `chatWords()` gives. The search calls `chatRecordHit` once per record (many thousands per search), so as written it builds the escaped `iu` regexes again on each call. Suggestion: add one more export, for example `chatWordRegexes(words)` (non-`g` regexes, plus the phrase regex), and pass its result to `chatRecordHit` and `chatSnippet`. Or say that `chatRecordHit` takes the built patterns. Add the name to Wiring and to the duplicate-export list.

2. [Edge case / cache rule] A missing transcript is never cached, so a chat that has one deleted session is read again on every search. Decisions (line 29) say "A transcript that is missing or cannot be read gives no records", and also "when a transcript of the chat could not be opened or read, it gives its records to this search but does not keep them". A missing file (ENOENT) "could not be opened", so it falls under the second rule. All the other sessions of that chat, which can hold large tool output, are then read line by line on each search (one search per 250 ms of typing). Not verified: whether Claude Code removes old transcripts (`cleanupPeriodDays`) on this machine. The 24 GB count suggests that it does not. Suggestion: a missing file (ENOENT) is a stable state. It goes into `sig` as `<id>:missing`, and the entry is kept. Only another open or read error (EACCES, EISDIR, a stream error) means "not kept". Add a test: a chat with one missing session and one present session reads the present one once over two searches.

3. [Edge case / robustness] The default `readLines` (`readline` over `createReadStream`) is never tested. Tests line 121 uses a fake `readLines` for every case, and the end-to-end test (line 127) has only a readable transcript. If the stream's `error` event (ENOENT, EISDIR) has no listener, or the `for await` loop does not get the error, the server process can crash on an unhandled `error` event. That stops the real dashboard. Not verified: how readline's async iterator passes input-stream errors in the Node version the service runs. Suggestion: in step 3, put the error handling in words (a listener on the stream, or a `try` around the loop that turns the error into "not readable"). Add one `chat-search.test.mjs` case with the default `readLines` over a missing file and over a folder named `x.jsonl`: no throw, no hit, and the process stays up.

4. [Edge case / contract] The snippet "cut to 160 characters around that hit at a space (never inside a word)" (line 33) does not say what happens when the 160-character window has no space: a long URL, a hash, a base64 line, or CJK text with no spaces. Cutting only at a space then breaks the contract "at most 160 characters plus the `…` marks" (Contracts, line 56). Suggestion: when the window has no space, cut at 160 characters. Add a `chatSnippet` test with a line of 400 characters and no space. Note that a hard cut can then start the snippet inside a word, and `markChatSnippet` then misses a hit at the cut. Say that this is accepted.

5. [Internal contradiction / test data] Hard rules (line 41) say "test transcripts and examples use made-up text and the project `acme`". The end-to-end tests (lines 127-129) use `projects=demo`, which is the project of the test harness (`dashboard-project-chat.test.mjs:192`). Suggestion: change the hard-rule line to "the examples use `acme`; the end-to-end tests use the harness project `demo`".

6. [Ambiguity] For an old chat file with no `own`, Context (line 18) says "reads `a.current.base`, then `a.current.id`". This can mean the first one that exists (one session, as at `project-chat.mjs:45`) or both sessions in that order. When `current.id` differs from `base` (a fork or copy, see `chat-session.mjs:201-209`), the first reading skips the newest text. Suggestion: say "both, base first, with no repeat when they are the same". The `uuid` skip then removes the copied base records. The test "a chat with no `own` reads `current.base`" should also check `current.id`.

7. [Clarity] The 400 KB cap does not name its unit. Decisions (line 29) say "400 KB of text" and also "about 52 M characters", and the test (line 121) says "keeps only the newest 400 KB". Suggestion: say "400 000 characters (string length)". Then the cap, the memory statement and the test use one unit. V8 can hold non-Latin-1 text at 2 bytes per character, so the worst case in memory is about 105 MB, not 52 MB. Say this in the memory statement.

### Edge cases the plan should address

- A chat that has one deleted session and one present session: the entry is kept, and two searches read the present session only once (finding 2).
- The default reader over a missing file and over a folder: no crash and no unhandled `error` event (finding 3).
- A snippet line of 400 characters with no space (finding 4).
- An old chat file where `current.id` differs from `current.base` (finding 6).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `chatsModel(` in `page/js/shell/keys.js:25`, `key-sheet.js` reads only)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (404 not applicable, reason given)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261216-235202-chat-find-text-search.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Make "the pattern of each word is built once" true: add an export (for example chatWordRegexes(words)) that builds the non-g word regexes and the phrase regex once, and let chatRecordHit and chatSnippet take its result. Add the name to Decisions, Affected files, Wiring, Step 2 and Tests. (evidence: plan lines 29, 34, 103)
2. Treat a missing transcript (ENOENT) as a stable state: put it into sig as <id>:missing and keep the entry. Only another open or read error means "not kept". Add a test where a chat with one missing and one present session reads the present one once over two searches. (evidence: plan line 29)
3. In step 3, say how the default readLines handles a stream error (an error listener or a try around the for-await loop, which turns the error into "not readable"). Add a chat-search.test.mjs case with the default readLines over a missing file and over a folder named x.jsonl: no throw, no hit. (evidence: plan lines 104, 121)
4. Say what chatSnippet does when the 160-character window has no space: cut at 160 characters. Add a test with a 400-character line with no space. (evidence: plan lines 33, 56)
5. Change the Hard rules line so the end-to-end tests may use the harness project demo; acme stays for the examples. (evidence: plan lines 41, 127-129; dashboard-project-chat.test.mjs:192)
6. For an old chat file with no own, say that the search reads both current.base and current.id (base first, no repeat when they are the same), and test current.id too. (evidence: plan line 18; project-chat.mjs:45; chat-session.mjs:201-209)
7. Give the 400 KB cap one unit (400 000 characters, string length) in Decisions and Tests, and state the worst case in memory as about 105 MB (2 bytes per character). (evidence: plan lines 29, 121)

ADD THESE EDGE CASES:
- A chat with one deleted session and one present session: the entry is kept, and two searches read the present session once.
- The default reader over a missing file and over a folder: no crash.
- A snippet line of 400 characters with no space.
- An old chat file where current.id differs from current.base.

Do not change anything the validation did not flag.
```
