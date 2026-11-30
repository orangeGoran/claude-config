**Validation round:** 2

## Plan validation: 20261130-130003-po-questions.md

**Verdict:** APPROVE WITH CHANGES

Round 1 (`-validation-round-1.md`, F1 to F16) is in the plan: `allPlans` in step 6 (F1), the `questions.source` assertion in step 10 (F2), all-or-nothing reads (F3, D9), answer lines (F4, D5), the id line (F5, D6), no cut (F6), doubled backslashes (F7), per-ticket states (F8, D10), `QUESTION_POOL` (F9), one old text per file in the verify command (F10), `QUESTION_TICKETS_MAX` (F11), the open decision on private members (F13). I checked each of these against the source; they hold, with the two defects below in the new D5/D6 text.

### Blocking issues

1. [Discrepancy / wrong data] The D5 answer-line regex rejects the plan's own main example. Step 1 (plan line 137) gives `/^\s*(?:[-*]\s+)?(\d{1,3}[A-Za-z](?:\s*[,;]\s*\d{1,3}[A-Za-z])*)(?=$|[\s.:)\-])/`. For `1B, the finance team sorts by amount` (Goal step 3, step 1 examples, the first unit test at line 172): `1B` matches, the list group tries `, t` and fails (`t` is not a digit), and the lookahead then sees `,`, which is not in `[\s.:)\-]`. The match fails, so the answer gives `[]` and the Goal's row stays `open`. The id-line regex has the same lookahead, so `20261201-090000-invoice-filter-q1 B, because …` also fails. — plan line 137 (both regexes), line 37 (D5 text "followed by the end of the line, a space, `.`, `:`, `)` or `-`") — the main PO reply form ("1B, <reason>") is never read. — Add `,` and `;` to both lookaheads (`(?=$|[\s.,;:)\-])`) and to the D5 sentence; keep the unit cases `'1B, the finance team sorts by amount'`, `'1b, 2A'` and add `'<id> B, because …'`. (Codex round 2 found the same.)

2. [Wrong data] An id token skips the checks that an `n` token gets. Step 1 `ticketQuestions()` (plan line 138): an `n` token targets only questions with "a kind other than `for-information`, and `options` empty or holding the letter"; an id token "targets the question with that `id`" with no check. So `20261201-090000-invoice-filter-q1 Z` on a question with options A/B gives `answer.choice = 'Z'`, state `answered:Z`, a `po-answer` event with `choice: 'Z'` and a notification. (A `for-information` question stays `info` through the state rule, but it still gets an `answer` object.) — plan line 138; D6 line 38. — Apply the same eligibility (kind not `for-information`, letter in `options` when `options` is not empty) to an id token. A token that fails it gives no answer. Add unit cases: id line with a letter that is not an option → `open`, and id line on a `for-information` question → `info` with `answer: null`.

### Non-blocking concerns

1. [Edge case / load] `questionsFor()` copies `triageFor()` (server.mjs:2030-2035), which starts a refresh when the cache is stale. `questionsState()` calls it for up to 20 tickets per project with no `QUESTION_POOL`, from each `GET /api/ledger`. The checklist polls every 5 s ("updates every 5 s", app.js:6157). On the first view, or when the TTL ends between watcher ticks, one request can start 20 × N `gh` processes at the same time. With `DASH_WATCH_MS=0` the ledger is the only reader. — plan line 151-152 — Either make `questionsFor()` cache-only while the watcher runs (`WATCH_MS > 0`), or start at most `QUESTION_POOL` reads from one ledger request. Correctness is not affected: `answerEvents()` compares the saved states with the cache, so a refresh from the ledger only makes the data newer.

2. [Edge case / latency] D8 says a slow `gh` "holds the tick for at most about 2 minutes". That limit is per project. `watchTick()` runs `watchProject()` one project at a time (server.mjs:2851-2854), so 3 grouped projects with slow GitHub can hold the tick for about 6 minutes, and the auto-starts and the conductor delivery of every project wait. — plan line 40 — Say the limit is per project, or add a budget for the whole tick (for example, stop starting new slices after 60 s and leave the rest stale for the next tick).

3. [Page] `esc()` is `(x) => (x || '').replace(...)` (app.js:59): a number throws `TypeError`. Step 8 says "Every value through `esc()` or `escA()`", and `q.n` is a number. Existing rows wrap numbers in `String()` (app.js:6150, 6172). — plan line 157 — Write `esc(String(q.n ?? '') + q.choice)` style calls explicitly in step 8.

4. [Test harness] A second page test builds `checklistHtml()`: "the page: checklistHtml shows the conductor box…" (dashboard.test.mjs:3753-3764). Its `pick()` list has no `CK_QSTATE`, and its fixture is `questions: { items: [] }` (no `errors`, `full`, `note`). The plan names only the test at line 3781. — plan line 109, 158 — Say in step 8 that `checklistHtml()` reads `Q.errors || []` and refers to `CK_QSTATE` only inside the item rows (or add `CK_QSTATE` to that pick list too), so the conductor test still passes.

5. [Contract gap] `parseMarker()` gives `n: null` for an id with no `-q<n>` (plan line 135), and such a question is still an item. The page then shows `answered nullB` (step 8 "answered <n><choice>"), the notification says `qnull: B` (step 6), and `eventLine()` says `PO answered qnull` (step 7). — Say what each place shows when `n` is null (for example the id instead of `q<n>`), or drop items with `n: null`.

6. [Consistency] The Goal's event example (plan line 18) has no `kind`; the Contracts (line 79), `answerEvents()` (line 141) and the docs row (line 160) have `kind`. — Add `kind: 'check-after-push'` to the Goal example.

7. [Test harness] The archived-plan end-to-end case (plan line 203) needs the plan in `.plans/done/`; `makeRepo()` writes only to `.plans/` (watcher.test.mjs:152-162). — Say that the test creates `.plans/done/` and writes the plan there.

8. [Wording] The `full` hint "More tickets have questions: only the 20 newest are read." (D7, step 8) is true for "more tickets to read", not "more tickets have questions": `full` is set from the ticket count, before any read. — Use "This group has more than 20 tickets to read per project: only the 20 newest are read." or similar.

### Edge cases the plan should address

- A body with CRLF line ends (GitHub web comments often use `\r\n`): add one unit case `'1B\r\nthanks'` for `answerTokens()` and one `**What:** x\r\n` case for `parseQuestion()`. The regexes accept it today (`\s` matches `\r`), but a test keeps it so.
- The same choice after an `unclear` or a deleted answer: `answered:B` → `unclear` (a later `1A, 1B`) → `answered:B` (a later `1B`) gives a second `po-answer` event with the same choice, because the saved state was `unclear`. Say in D10/D11 if that is wanted (a re-confirm) or compare with the last answered choice.
- An answer line inside a fenced code block (```` ``` ````) counts as an answer today. Say whether that is wanted, or drop fenced lines like the quoted ones.
- A deleted GitHub user (`user` is null): `by` becomes null. The page and `eventLine()` show an empty login; a unit case keeps `ticketQuestions()` from throwing.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all symbols exist: `ticketKey()` groups.mjs:56 returns `{ key, url }`, `triageFor()` server.mjs:2030, `triageReader()` 2040, `STALE_RUN_MS` 2317, `loadWatch()` blank 2335, step 1b 2688, `const plans = …` 2712, `const bySlug` 2713, `eventLine()` conductor.mjs:62, `CK_CHIP` app.js:6010, Questions box 6209-6212, `FAKE_GH` watcher.test.mjs:36, `setIssues`/`ghCalls` 1528/1530, the assertion at 937, the dashboard test asserts at 3831-3832, docs lines 421, 437, 463, roadmap line 31; but the D5 regex does not do what its examples say, B1)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: only `app.js` names `questions`; `dash.mjs` passes the body through)
- [x] Wiring & registration matches the code
- [x] Scope stays inside the goal; no open decision is taken silently (D1 is named in the round-1 log and in the parent's Open decisions)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the route is unchanged; its guard is tested in the triage case, watcher.test.mjs:1596)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`.claude/scripts/changelog-validate.mjs` exists; the last check has one old text per file)

```
Update the plan at .plans/20261130-130003-po-questions.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fix both regexes of answerTokens() in step 1 so that a comma or a semicolon may follow the token list: change the lookahead (?=$|[\s.:)\-]) to (?=$|[\s.,;:)\-]) in the answer-line and the id-line regex, and update the D5 sentence "followed by the end of the line, a space, ., :, ) or -" to name , and ; too. Today "1B, the finance team sorts by amount" gives [] (evidence: plan line 137, line 37).
2. In step 1 ticketQuestions() and D6, apply the same eligibility to an id token as to an n token: the question kind is not for-information, and the letter is in options when options is not empty; else the token gives no answer. Add unit cases: an id line with a letter that is not an option -> open; an id line on a for-information question -> info with answer null (evidence: plan line 138, line 38).

SHOULD FIX:
1. Make questionsFor() cache-only while the watcher runs (WATCH_MS > 0), or let one GET /api/ledger start at most QUESTION_POOL reads, so the 5 s checklist poll cannot start 20 gh processes per project at once (evidence: plan line 151-152; server.mjs:2030-2035; app.js:6157).
2. In D8, say the 2-minute limit is per project (watchTick runs projects one at a time, server.mjs:2851-2854), or add a budget for the whole tick.
3. In step 8, wrap numbers in String() before esc() (esc((1)) throws; app.js:59), for example esc(String(q.n ?? '') + q.choice).
4. In step 8, say checklistHtml() reads Q.errors || [] and Q.full, and uses CK_QSTATE only inside item rows (or add CK_QSTATE to the pick list of the conductor-box test), so "the page: checklistHtml shows the conductor box..." with questions: { items: [] } still passes (evidence: dashboard.test.mjs:3753-3764).
5. Say what the page row, the notification and eventLine() show when an item has n: null (an id with no -q<n>), or drop such items (evidence: plan lines 135, 155, 156, 157).
6. Add kind: 'check-after-push' to the po-answer event in the Goal example (evidence: plan line 18 vs line 79).
7. In the archived-plan end-to-end case, say the test makes .plans/done/ and writes the plan there; makeRepo() writes only to .plans/ (evidence: watcher.test.mjs:152-162).
8. Change the full hint to say there are more than 20 tickets to read, not "more tickets have questions" (evidence: plan lines 39, 157).

ADD THESE EDGE CASES:
- CRLF comment bodies: unit cases '1B\r\nthanks' (answerTokens) and '**What:** x\r\n' (parseQuestion).
- answered:B -> unclear -> answered:B gives a second po-answer event with the same choice; say if that is wanted.
- An answer line inside a fenced code block: say whether it counts.
- A deleted GitHub user (user null): ticketQuestions() does not throw, by is empty.

Do not change anything the validation did not flag.
```
