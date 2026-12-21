**Validation round:** 1

## Plan validation: 20261221-115518-account-usage-insights.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Edge cases / wrong data] The `v: 2` → `v: 3` upgrade runs the full `usageFields()` again (steps 9 and 12: "an upgrade reads the log", "`runRecord()` reuses the usage fields only when `previous.v >= 3`"). Because of that, an old run gets a new `cost`, `phases` and `minutes` computed from today's disk. — `apps/dashboard/features/insights/ledger.mjs:135-137` (`loadSubagents()` → `phaseRows()` → `applyCosts()`), `.claude/scripts/run-usage.mjs:176-184` (a missing subagent folder gives "main session only"), `.claude/scripts/run-usage.mjs:477-482` (the phase costs are shared out by token weight, and the subagent rows are part of that weight). The test at `apps/dashboard/features/insights/insights.test.mjs:633-634` proves that the subagent transcripts change `phases.test.cost`. — When the subagent transcripts of an old run are gone (Claude Code removes old transcripts, and worktree folders are cleaned up), the upgrade writes different phase costs over correct ones. The "Cost by phase" panel then shows wrong numbers for the past, and the run log is append-only, so the earlier values are lost to the page. The `v: 1` → `v: 2` upgrade kept the usage fields for this reason (`ledger.mjs:176-178`, test `insights-more.test.mjs:382` "the log (cost 1.5) was not parsed"). — Fix: on an upgrade (same `src`, `prev.v < 3`), copy the existing `USAGE_FIELDS` from `previous` as today. Read the log only to get `parseLog(logText).sessionIds`, and compute only `accounts` with `runAccounts()`. Keep the existing assert that the old cost stays (9.99), and add an assert that `accounts` is on the upgraded line.
- [Breaking changes / tests] Existing tests fail when `LINE_V` becomes 3, and the plan does not list them. Step 12 names only the "syncLedger upgrade" cases. — `insights-more.test.mjs:232,237` (`insightsRuns`: "a v: 3 line is left out"; with `LINE_V = 3` the line is kept), `insights-more.test.mjs:245-246` (the exact key list of a run; `accounts` is added to it), `insights-more.test.mjs:412-428` ("a line of a newer format is never replaced" uses `v: 3` as the newer format; after the change, a `v: 3` line with a changed log gets a new line), `insights-more.test.mjs:276,296,323,325,326` (`runRecord quality` asserts `v: 2`), `insights.test.mjs:108` and `insights.test.mjs:643` (`v: 2`), `routes-usage.test.mjs:172` (`deepEqual` of `claude.account` with no `id` key). — A run that follows the steps meets these failures with no instruction for them. A careless fix (for example, a deleted assert) would remove the "never replace a newer line" check. — Fix: in Affected files, Breaking changes and step 12, list each of these tests and what it gets. The newer-format test and the `insightsRuns` "left out" case use `v: 4`. The key list adds `accounts`. The quality and `--migrate` asserts expect `v: 3`. For `routes-usage.test.mjs:172`, say whether `id` is left out when `accountUuid` is missing, or is `null` (and update the assert).

### Non-blocking concerns

- [Estimates vs measurements] The Deviations line says "The upgrade stays inside the 20 runs and 40 MB per tick". This is not true: `bytes` counts only the log size (`ledger.mjs:603`). The main transcripts that `runAccounts()` reads, and the transcripts of `syncSessionAccounts()` (its own 50 MB), are not counted. — `ledger.mjs:591,603`; `features/watcher/watcher.mjs:715-716` (`limit: 20, maxBytes: 40e6`). — Suggestion: add the transcript bytes that `runAccounts()` reads to `bytes`. Also give the event loop a turn (`setImmediate`) between the session files in `syncSessionAccounts()`, as `syncLedger()` does before each log (`ledger.mjs:600-602`). Or correct the sentence.
- [Wiring] When step 10 adds `session-accounts` to `out.errors`, two consumers change. `--migrate` exits with 1 (`features/insights/cli.mjs:39`). The watcher logs the error again on every tick, because `ledgerLogged` keeps only the paths that are in `ledgerFailed` (`features/watcher/watcher.mjs:723-730`). — Suggestion: give the error in its own field (for example `out.sessionError`), log it once in the watcher, and do not change the exit code of `--migrate`.
- [Reference implementation] The closest pattern for "read the main transcript `<projectsDir>/*/<sid>.jsonl` and count each message id once" is `loadSessionUsage()` (`.claude/scripts/run-usage.mjs:228-252`, highest output wins) or `sessionMessages()` (`features/insights/backfill.mjs:34`, last tokens win). It is not `loadSubagents()`. Also, `loadSubagents()` reads every matching folder and de-duplicates by file name. It does not take "the first match" (`run-usage.mjs:183-189`). — Suggestion: name `loadSessionUsage()` as the mirror, and say which "per id" rule you take and why.
- [File size] `ledger.mjs` has 754 lines (`wc -l`). Steps 9–11 add the `sessions` option, the try block, the doc changes and the `accountOf` parameter, which brings the file close to the 800-line rule of `apps/dashboard/AGENTS.md:18`. — Suggestion: put all new logic in `accounts.mjs`. If the file goes over about 800 lines, name the split under Open items.
- [Docs in code] Step 9 updates only the head comment. The doc comments of `runRecord()` ("`v: 2`", `ledger.mjs:167`), `insightsRuns()` ("`v` 1 or 2", `ledger.mjs:432-436`) and `syncLedger()` ("`v` below 2 … above 2", `ledger.mjs:535-538`) also name the version and the "log is not read" rule. — Suggestion: list them in step 9.
- [Breaking changes wording] "`insightsRuns()` drops `v: 2` lines today" is wrong: today `LINE_V` is 2, so it keeps them (`ledger.mjs:85,441`). The change is needed only after `LINE_V` becomes 3. — Suggestion: reword.
- [Tests for logic changes] Step 13 (`insightsBody()` with `accountOf`, `accountNames`, and the new cache key) has no test. `features/insights/dashboard-insights.test.mjs:120-126` already starts a server and reads `chats`. — Suggestion: add one case. Write a made-up `session-accounts.json` and `claude-accounts.json` in the test's claude folder, then assert `chats[0].account` and `accountNames`. Without such a case, a wrong path (for example `CENTRAL` against `claudeDir()`) or a missing key passes every unit test.
- [Performance] `syncSessionAccounts()` runs `sessionFiles()` again on every tick for each chat session that has no transcript ("a session with no file stays out of the cache"). Old backfilled sessions, or sessions whose transcripts were removed, stay missing for ever, so each tick lists all folders of `~/.claude/projects` and runs `existsSync` for each missing session. — Suggestion: keep the missing sessions in the cache with a retry time (for example 1 hour), as `syncLedger()` does with `failed` (`ledger.mjs:31,561`).
- [Public repo] Context only (not validated here): the parent plan `.plans/20261221-115517-account-usage-parent.md:10` names the first 8 characters of the owner's real account ids. The child plan correctly uses only made-up ids. Consider replacing them in the parent before it is pushed to the public repo.
- [Not verified] The facts about the transcripts (the `session-owner` lines with no `timestamp`, and that every chat usage line has `session`) were not re-checked. The files are the owner's private data. A count with `grep -c '"type":"session-owner"'` on one transcript, and a `node` read that counts the lines with no `session`, would prove them. It is also not verified that headless `claude -p` pipeline sessions write `session-owner` lines. If they do not, every run counts as Unknown, so the first real run after the merge must show a non-null `accounts`.

### Edge cases the plan should address

- A read chunk that ends just after a `session-owner` line of a new account, with no line with a time stamp after it yet. The cache keeps only `current`, and `sessionTimeline(text, from)` gets only the carried account. So the next call cannot tell that a switch is pending, and the new segment is lost. Keep a `pending` state (or the account of the last segment) in the cache entry, and add a test that splits the switch across two calls.
- A transcript that got shorter or was replaced (size < `offset`): read it again from 0 (the rule of `liveRunUsage()`, `ledger.mjs:335`).
- A session whose cached `file` is gone: keep its `segs`, and do not search for it again on each tick.
- `runAccounts()` with `projectsDir` that does not exist (the existing `runRecord` tests pass `'/nonexistent'`, `insights-more.test.mjs:260`): it must give `[{ account: null, share: 1 }]` and not throw.
- A run where every transcript has tokens, but no `session-owner` line (a session from before 6 Nov): `[{ account: null, share: 1 }]`, not an empty list.
- The rounding to 4 decimals: the shares must still add up to 1 (put the rest on the largest share), or the Accounts total differs from the Spend tile by a few cents.
- `syncLedger()` with `dryRun`: the session cache must not be written (step 10 says so; add a test assert).
- A run whose report changes after its transcripts were removed (the cleanup): the `reuse` path must copy `accounts` from `previous`. Check that `USAGE_FIELDS` includes `accounts` (step 9 says so; add a test).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist. The `insightsRuns()` "drops v: 2 today" wording and the `loadSubagents()` "first match" claim are wrong)
- [ ] Reference implementation mirrored, deviations justified (the upgrade deviation changes stored usage data; `loadSessionUsage()` is not named)
- [ ] Breaking changes for changed symbols listed (consumer search done; the test consumers and the `cli.mjs`/watcher handling of `out.errors` are missing)
- [x] Wiring & registration matches the code (`insights.mjs` `export *`, `KNOWN_USES` `'insights.mjs': ['insights']` covers it, the `page` list in `features/index.mjs:37`, `core/` imports no feature)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; only new fields on `GET /api/insights` and `GET /api/usage`)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (in the child plan)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (`insightsBody()` wiring has no test)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in `.claude/settings.json`; the Browser test server matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW`)
- [x] Release note step present (step 19)

```
Update the plan at .plans/20261221-115518-account-usage-insights.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the v: 2 -> v: 3 upgrade so it keeps the stored usage fields. When prev.src has the same log size and mtime and prev.v < 3, copy USAGE_FIELDS (results, cost, costSource, tokens, phases, minutes) from previous. Read the log only for parseLog(logText).sessionIds, and compute only `accounts` with runAccounts(). A full usageFields() re-parse gives new phase costs when the subagent transcripts are gone. Update steps 9 and 12, the Deviations line and the upgrade test: the old cost (9.99) stays, and `accounts` is added. (evidence: apps/dashboard/features/insights/ledger.mjs:135-137,176-178; .claude/scripts/run-usage.mjs:176-184,477-482; apps/dashboard/features/insights/insights.test.mjs:633-634; insights-more.test.mjs:382)
2. List every existing test that LINE_V = 3 and the new `accounts`/`id` fields break, and say what each gets. The insightsRuns test: its "v: 3 is left out" line becomes v: 4, and its key list adds `accounts`. "A line of a newer format is never replaced" uses v: 4. The runRecord quality asserts and the --migrate assert expect v: 3. The routes-usage account deepEqual: say whether `id` is left out or null when accountUuid is missing. Add them to Affected files, Breaking changes and step 12. (evidence: insights-more.test.mjs:232,237,245-246,276,296,323,325,326,412-428; insights.test.mjs:108,643; apps/dashboard/test/routes-usage.test.mjs:172)

SHOULD FIX:
1. Correct the claim that the upgrade stays inside 40 MB per tick. Count the transcript bytes of runAccounts() in `bytes`, and yield (setImmediate) between the session files in syncSessionAccounts(). (evidence: ledger.mjs:600-603; features/watcher/watcher.mjs:715-716)
2. Do not put the session-cache error into out.errors. That makes --migrate exit 1 and makes the watcher log the error on every tick. Use a separate field and log it once. (evidence: features/insights/cli.mjs:39; features/watcher/watcher.mjs:723-730)
3. Name loadSessionUsage() (run-usage.mjs:228-252) or sessionMessages() (backfill.mjs:34) as the mirror for the main transcript read, and state the per-message-id rule. Correct the "first match wins, as loadSubagents()" claim (run-usage.mjs:183-189).
4. In step 9, also update the doc comments of runRecord(), insightsRuns() and syncLedger() that name v: 2 (ledger.mjs:167,432-436,535-538).
5. Correct the Breaking changes line "insightsRuns() drops v: 2 lines today": today it keeps them (ledger.mjs:85,441).
6. Add a test for step 13 in features/insights/dashboard-insights.test.mjs: made-up session-accounts.json and claude-accounts.json give chats[].account and accountNames in GET /api/insights.
7. Keep the chat sessions with no transcript in the session cache with a retry time, so sessionFiles() does not list ~/.claude/projects again on every tick.
8. Keep ledger.mjs (754 lines now) under about 800 lines: put the new logic in accounts.mjs, or name the split under Open items (apps/dashboard/AGENTS.md:18).

ADD THESE EDGE CASES:
- A read chunk that ends right after a session-owner line of a new account: keep a pending state in the cache entry so the switch is not lost on the next call; add a test that splits the switch across two calls.
- A transcript that got shorter than the cached offset: read it again from 0.
- A cached session whose transcript file is gone: keep its segs.
- runAccounts() with a projectsDir that does not exist: [{ account: null, share: 1 }], no throw.
- A run whose transcripts have tokens but no session-owner line: [{ account: null, share: 1 }].
- The shares rounded to 4 decimals still add up to 1.
- syncLedger() with dryRun writes no session cache (test assert).
- A run whose report changes after its transcripts were removed keeps `accounts` through the reuse path (test).

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
