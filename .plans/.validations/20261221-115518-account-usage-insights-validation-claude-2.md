**Validation round:** 2

## Plan validation: 20261221-115518-account-usage-insights.md

**Verdict:** APPROVE WITH CHANGES

Round 1 fixes checked: F1 (the upgrade keeps the stored usage fields), F2 (the changed asserts are listed), F3 (only the message ids of the run log are weighed), F4 (the backfill day rule), F5 (the shares add up to 1), F6 (the byte budget), F7 (the endpoint test), F8 (sessionsWarning), F9, F10, F11, F12 and F13 all landed in the plan. Nothing below raises one of them again, except for new evidence on F5 and F6.

### Blocking issues

None.

### Non-blocking concerns

- [Steps / buildability] Step 9 says "`usageFields()` returns the parse so it is done once". But `syncLedger()` does not call `usageFields()`: the sync `runRecord()` calls it (`apps/dashboard/features/insights/ledger.mjs:178`). The new `accounts` argument of `runRecord()` needs the parse *before* `runRecord()` runs, because `runAccounts()` is async (it yields with `setImmediate`) and `runRecord()` is sync (`ledger.mjs:175`). As written, the code either parses the log twice or needs a signature that the plan does not give. The rest of the order works: callers pass named fields, so an extra `accounts` key does not break the current callers (`ledger.mjs:606`, `insights.test.mjs:107-189,633`, `insights-more.test.mjs:134-342`). Suggestion: in `syncLedger()`, run `parseLog()` once, pass `parsed` to `runAccounts()`, and then give `runRecord()` an optional `parsed` (used by `usageFields(logText, projectsDir, parsed)`) next to `accounts`. State that a direct `runRecord()` call with no `accounts` and no `previous` writes no `accounts` key.
- [Share rounding] The Context rule "the largest share takes the rest (1 minus the sum of the others)" stores an unrounded float. In node, `1-0.7-0.1` is `0.20000000000000004`, so the stored share breaks "rounded to 4 decimals". Also, `0.2+0.7+0.1` is `0.9999999999999999`, so "always add up to exactly 1" is false in floating point for some summation orders (I checked this with `node -e`). A test that asserts `sum === 1`, or the step 14 test "the account values add up to the total" with `assert.equal`, can fail depending on the order. Suggestion: work in whole ten-thousandths. `q_i = Math.round(share_i * 1e4)` for the others, and the largest gets `10000 - Σq_i`. Store `q / 1e4`. The test checks `Σ Math.round(share*1e4) === 10000`, and money sums use a tolerance of 1e-9. Also give a tie rule for "largest" (equal weights: the first by account id, null last) and say what happens to a share that rounds to 0 (drop it, or keep it with 0).
- [Performance / F6 follow-up] Step 5 `sessionFiles()` mirrors `loadSessionUsage()`, which calls `existsSync()` once for each session and each folder (`.claude/scripts/run-usage.mjs:234-237`). That is fine for the few session ids of one run. But `syncSessionAccounts()` looks up every session id of the chat log. The chat log has 5,081 lines (plan Context), and `~/.claude/projects` has one folder per worktree (the plan counts 190 worktree transcripts since 20 Dec alone). Thus the first tick, and each 10-minute retry of the `missing` sessions, does (sessions × folders) synchronous stat calls in one call with no yield. This can hold the dashboard's event loop for seconds. I did not count the folders: that is the owner's private folder. Suggestion: `sessionFiles()` reads each folder once with `readdirSync()`, keeps the `*.jsonl` names that are in the wanted set, and yields between folders. Keep the "larger file wins" rule.
- [Budget / progress] Step 6 says that the cache "stops when the bytes read reach `maxBytes`, but it always reads at least one file in a call up to its next line end". Step 10 gives it `Math.max(0, maxBytes - bytes)`. While the v 2 → v 3 upgrade runs, the run loop uses the full 40 MB on most ticks (`watcher.mjs:716`, `maxBytes: 40e6`), so the cache gets 0. Two readings are possible: (a) a whole file per tick, which can be a 100+ MB transcript in one sync read, or (b) one line per tick, so the first fill stalls until the upgrade ends. Suggestion: state that a file is read in pieces up to the budget that is left, cut at the last line end, with the offset saved, and with a fixed floor per call (for example 1 MB) so that the cache always moves on. Add a test: `maxBytes: 0` still moves the offset forward.
- [Error handling] Steps 5 and 9 do not say what a transcript read error in `runAccounts()` does (a file removed between `sessionFiles()` and the read, or EACCES). In `syncLedger()`, a throw puts the run into `failed` and `out.errors` (`ledger.mjs:620-624`). `--migrate` then exits 1 (`cli.mjs:39`) and the watcher logs it (`watcher.mjs:723-727`), only because of a split. Suggestion: a session whose transcript cannot be read gives its weight to null (Unknown), and the case is a unit test.
- [UI: colour of the account] Step 15 colours the Accounts panel by row index (`insFreeHue([], index)`). But `insAccountCell(accounts, names)` in "Most expensive runs" gets no colour source, so a run's dot cannot match its panel row. Suggestion: build one `account → hue` map from the full `insAccounts()` rows in `renderInsights()`, and pass it to both `insAccountPanel()` and `insAccountCell()` (through `insTopPanel()`). Or derive the hue from the account id in a stable way. Also note that `.pcx` sets `--pc` from `--ph` (`features/plans/plan-tree.css:103`), so the hue goes in as `--ph:<hue>` on a `.pcx` element, and Unknown overrides with an inline `--pc:var(--dot)`. The `i` parts of `.insacct` each need `.pcx` with their own `--ph`, or an inline `--pc`.
- [Existing tests] `insTopPanel(list, look)` is called with two arguments in `stats-panels.test.mjs:91-96`, and its fixtures have no `accounts`. Say that `names` defaults to `{}` and that a missing or null `accounts` gives one Unknown dot, so that the existing case stays green.
- [Existing tests] The title of the case `insights-more.test.mjs:362` says "a v 1 line with the same files gets one v 2 line, the log is not read". After step 9, the log *is* read (for the split). The cost assert (`9.99`, line 382) still holds. Step 12 should rename the case and add the `accounts` assert there. The same applies to the `--migrate` upgrade assert at `insights.test.mjs:643` (v 1 → now v 3, already covered by "asserts of v 2 … say v 3").
- [Wiring] Step 10 gives `syncLedger()` the default `{ chatFile: CHAT_LEDGER, file: SESSION_ACCOUNTS }`. Thus `ledger.mjs` also imports `SESSION_ACCOUNTS`, but the Wiring row lists only `syncSessionAccounts` and `runAccounts`. Add it.
- [Observability] `sessionsWarning` is not read by the watcher (Breaking changes, last line). A cache that cannot be written (a full disk, a folder in place of the file) then fails silently on every tick, and the Unknown share grows with no sign. Suggestion: the watcher logs it once per text, as `logOnce()` does in `routes/project-state.mjs:15`.
- [Weight] Shares weigh raw tokens (input + cache write + cache read + output), but the share also splits the dollars. A cache read costs much less than an output token, and `run-usage.mjs` already has `weightOf()` (`run-usage.mjs:59`) for cost splits. Within one run the models are mostly the same, so the error is small. Say why raw tokens are good enough, or weigh with `weightOf()`.
- [Browser test data] The test dashboard of the Browser test keeps the real HOME, so `usageState()` writes the real signed-in account (id and email) into `<tmp>/claude/pipeline-dashboard/claude-accounts.json`, and `/api/insights` then serves it in `accountNames`. The panel shows only fixture accounts, so nothing shows on the page. But a captured response or log of the browser test can hold the real email. Suggestion: write the fixture names file after the start and check the panel only, or name this in the Browser test section.

### Edge cases the plan should address

- A transcript that disappears between `sessionFiles()` and the read inside `runAccounts()`: Unknown, not a run error (see above).
- `maxBytes` left for the cache is 0 on many ticks in a row (the upgrade backfill): the cache still moves on.
- Equal largest shares, and a share that rounds to 0.0000: the stored order and content must be deterministic, so a second sync of the same run gives the same line.
- A session id that is in the cache with a file path, and a newer, larger copy of that session that appears in another folder later: step 6 says "a file with another path is read again", but only sessions that are not in the cache are looked up, so that case is never seen. Either drop the sentence or say when a cached session is looked up again.
- Claude Code removes old transcripts (its cleanup period). The cache keeps segments for a gone file, but a session that the first fill has not reached yet before its transcript is removed stays Unknown. Consider reading the oldest chat sessions first in the first fill.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`syncLedger`, `runRecord`, `usageFields`, `insightsRuns`, `insightsChats`, `LINE_V` = 2 at ledger.mjs:85, `RUN_FIELDS` at :427, `FAILED_RETRY_MS` at :31; `parseLog()` events with `msgId`, `sid`, `usage` at run-usage.mjs:154-162; `loadSessionUsage()` at :228; `insightsBody()` at project-state.mjs:145; `claudeAccount()`/`usageState()` at usage.mjs:127/160; `cli.mjs`; `insFreeHue` at insights-math.js:290; `insTop` at :385; `insTopPanel` in top.js:7; the insights entry at features/index.mjs:37; `'insights.mjs': ['insights']` at test/features.test.mjs:143; the `/api/insights` case at dashboard-insights.test.mjs:26; `.inspanel.w5`/`.w7` exist at insights.css:73; doc sections at plans-dashboard.md:608/1628/1644)
- [ ] Reference implementation mirrored, deviations justified (the `sessionFiles()` mirror of `loadSessionUsage()` does not scale to the chat log size; see above)
- [x] Breaking changes for changed symbols listed (consumer search done: `top-menu.js` is the only `/api/usage` account reader; the runRecord/syncLedger/insightsChats/insightsRuns callers are all in the listed tests, watcher.mjs, cli.mjs and project-state.mjs)
- [ ] Wiring & registration matches the code (`SESSION_ACCOUNTS` import of ledger.mjs missing from the table; no `export *` name clash between ledger, backfill and accounts)
- [x] Scope stays inside the goal; no open decision is taken silently (Codex is left out; plan 2 scope untouched)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the existing `/api/insights` case keeps its 403 checks and gets the new fields)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up ids and emails; see the Browser test data note)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in .claude/settings.json; the Browser test start matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in RUN_EXTRA_ALLOW; no deny rule matches; no bare test runner)
- [x] Release note step present (step 19)

```
Update the plan at .plans/20261221-115518-account-usage-insights.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Step 9: make the parse order buildable. syncLedger() runs parseLog() once, passes `parsed` to runAccounts(), then calls runRecord() with `accounts` and an optional `parsed` that usageFields() uses. runRecord() is sync and runAccounts() is async, so "usageFields() returns the parse" does not work. Say that a runRecord() call with no `accounts` and no `previous` writes no `accounts` key. (evidence: apps/dashboard/features/insights/ledger.mjs:175-178, :606)
2. Context share rule and step 5: compute the shares in whole ten-thousandths (others = Math.round(share*1e4), largest = 10000 minus their sum, stored as /1e4). Give a tie rule for the largest (account id order, null last) and say whether a 0 share is dropped. In the tests, check the integer sum (10000) and compare money with a tolerance. The plain "1 minus the sum" stores 0.20000000000000004, and 0.2+0.7+0.1 is 0.9999999999999999 in JS. (evidence: node -e check; plan Context "Shares keep full precision")
3. Step 5: sessionFiles() reads each folder of projectsDir once (readdirSync), keeps the <sid>.jsonl names of the wanted set, and yields between folders, in place of one existsSync per session and folder. The chat log has thousands of sessions. (evidence: .claude/scripts/run-usage.mjs:234-237)
4. Steps 6 and 10: define the budget rule exactly. A file is read in pieces up to the budget that is left, cut at the last line end, with the offset saved, and with a fixed floor per call (for example 1 MB), so the cache moves on also when the run loop used all of maxBytes. Add a test with maxBytes 0. (evidence: apps/dashboard/features/watcher/watcher.mjs:716)
5. Step 5: a transcript that cannot be read (gone after the lookup, EACCES) gives its session's weight to null (Unknown), not a throw that puts the run into failed/errors. Add a unit test. (evidence: ledger.mjs:620-624, cli.mjs:39)
6. Steps 15-16: give the panel and the Account cell one account→hue map, built once in renderInsights() from the insAccounts() rows and passed to insAccountPanel() and, through insTopPanel(), to insAccountCell(). Write the hue as --ph on a .pcx element (Unknown: inline --pc:var(--dot)). (evidence: features/plans/plan-tree.css:103, features/insights/top.js:7)
7. Step 16: insTopPanel(list, look, names = {}) and insAccountCell(undefined or null accounts) give one Unknown dot, so the existing two-argument test stays green. (evidence: features/insights/stats-panels.test.mjs:91-96)
8. Step 12: rename the case "a v 1 line with the same files gets one v 2 line, the log is not read" (the log is read now for the split) and assert `accounts` on its upgraded line. (evidence: features/insights/insights-more.test.mjs:362-382)
9. Wiring table: ledger.mjs also imports SESSION_ACCOUNTS (and CHAT_LEDGER is its own) for the default `sessions` option of step 10.
10. Step 10 / Breaking changes: the watcher logs sessionsWarning once per text (as logOnce() in routes/project-state.mjs:15), so that a broken cache does not fail silently.
11. Context: say why the split weighs raw tokens and not weightOf() of run-usage.mjs, or weigh with weightOf(). (evidence: .claude/scripts/run-usage.mjs:59)
12. Browser test: note that the test dashboard keeps the real HOME, so usageState() adds the real signed-in account to the tmp claude-accounts.json and /api/insights serves it. Keep captured responses out of the report, or set the fixture names file after the start and check only the panel.

ADD THESE EDGE CASES:
- A transcript that disappears between sessionFiles() and the read in runAccounts(): Unknown, not a run error.
- The cache budget is 0 on many ticks in a row during the v 2 → v 3 upgrade: the cache still moves on.
- Equal largest shares and a share that rounds to 0: the stored line is the same on a second sync.
- A cached session whose file moves to another folder: say when a cached session is looked up again, or drop "a file with another path" from step 6.
- Transcripts that Claude Code removes before the first cache fill reaches them: read the oldest chat sessions first.

Do not change anything the validation did not flag.
```
