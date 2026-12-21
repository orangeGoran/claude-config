**Validation round:** 3

## Plan validation: 20261221-115518-account-usage-insights.md

**Verdict:** APPROVE WITH CHANGES

Round 2 edits checked against the code: the parse order (step 9) compiles against `runRecord()`/`usageFields()` (ledger.mjs:132, 175) and `parseLog()` does not get mutated by `usageFields()` (`applySessionUsage()` runs only in run-usage.mjs `main()`, line 702-703), so one parse can feed both. `weightOf` is exported (run-usage.mjs:59). The `beforeWrite` fence matches the watcher (watcher.mjs:718 `beforeWrite: fence`, :732 rethrows `LOST_LOCK`). The Browser test command matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW` (auto-pipeline.sh:83), no deny rule matches, and `DASH_USAGE_URL` exists (routes/usage.mjs). `insFreeHue(used, k)` exists (insights-math.js:290), `--dot` exists (page/js/shell/base.css:8, :15). The `insTopPanel()` defaults keep stats-panels.test.mjs:96 working. Rounds 1 and 2 findings are not raised again.

### Blocking issues
- [Tests for logic changes] The two new output paths of `sessionsWarning` get no test: the watcher log-once (step 10, `watcher.mjs`) and the `cli.mjs` line. The Tests section, Hard rules line 33 and "How to verify" list no watcher or CLI case. — plan lines 33, 67-68, 116, 127-137, 163-174; the repo already tests the same pattern: `apps/dashboard/features/watcher/watcher-insights.test.mjs:32` ("the watcher logs a run it cannot read once") and the `--migrate` CLI case `apps/dashboard/features/insights/insights.test.mjs:596` — The hard rule "a change to server or script logic gets a test" is broken; a log-once that logs every tick (or never) would pass every listed test. — Add a case to `watcher-insights.test.mjs` (a session cache path that cannot be written, e.g. a folder named `session-accounts.json` in the test HOME's `pipeline-dashboard/`: two ticks, the warning line shows exactly once) and a case to the `--migrate` test of `insights.test.mjs` (the warning line is printed, the exit code stays 0). Add `watcher-insights.test.mjs` to Affected files, Hard rules and "How to verify".

### Non-blocking concerns
- [Inconsistency] Step 15 defines `insAccountPanel(rows, names, looks)`, but step 16 calls it with two arguments (`insAccountPanel(insAccounts(...), insState.insData.accountNames || {})`), so the panel dots get no look, and step 17's "same style in the panel and in the cell" test only passes if the test passes the map itself. — plan lines 121-123 — In step 16 compute `const accRows = insAccounts(rs, cs, insState.insMetric), accLooks = insAccountLooks(accRows)` once and pass `accLooks` to both `insAccountPanel()` and `insTopPanel()`.
- [Inconsistency] "Most expensive runs" is drawn in every view, also the Plans view (page.js:126 is outside the `plansView` ternary of lines 111-125), but the Accounts rows (and so the looks map) exist only in the $ and Tokens views. In the Plans view the cell gets `looks = {}` and every dot falls back to `.pcx` hue 210. — features/insights/page.js:111-126 — Say what the Plans view passes (e.g. `insAccountLooks(insAccounts(rs, cs, 'usd'))`), or that the Account column shows only in the $ and Tokens views.
- [Colours] `.insacct` "one `i` per account with `background:var(--pc)`": `--pc` is computed from `--ph` only on a `.pcx` element (`features/plans/plan-tree.css:103-104`); an `i` with only `style="--ph:205"` has no `--pc` and draws nothing. — plan line 122 — Give each `i` of the split bar the class `pcx` and its look style (as the dots do: `class="pcx insdot"`, top.js:13).
- [Share rule] The "0 units → left out" rule (Context line 23) is stated per entry, but an entry carries two splits. An account with only cache-read-heavy messages can get 0 `share` units (weight 0.1 per cache read) and more than 0 `tokenShare` units (weight 1). Leaving it out drops tokens and the `tokenShare` units no longer add up to 10000. — plan lines 22-23, run-usage.mjs:37 (`cacheRead: 0.1`, `output: 5`) — Say: each split is rounded on its own; an entry is left out only when both units are 0; an entry can have `share: 0`. Add this case to step 7.
- [Test fragility] "the stored shares add up to exactly 1" (step 7) and "three accounts with stored shares that add up to 1" / "the account values add up to the total" (step 14) are float sums. The three-equal case happens to give 1, but other splits do not (round 2 log F3: `0.2+0.7+0.1` is `0.9999999999999999`). — plan lines 113, 120 — Assert the units (`Math.round(share * 10000)` sum is 10000) and compare money totals with a tolerance (or in cents).
- [Wording] Step 6 has the signature twice (the round 2 edit left the old one): "`syncSessionAccounts({ chatFile, file, projectsDir, maxBytes, now = Date.now(), dryRun = false })`: `syncSessionAccounts({ ..., beforeWrite = () => {} })`:". — plan line 112 — Keep only the second one.
- [Lock and error mechanism] Step 10 says "after the run loop" and "an error of `beforeWrite()` goes up unchanged; any other error goes into `sessionsWarning`", but not where and how. The call must be inside the `try` that holds the ledger lock (ledger.mjs:560-630, before `return out`), and the catch needs a marker like the existing `upErr` (ledger.mjs:609, 621) to tell the fence error from a write error. — plan line 116 — State both: call before `return out` inside the lock; wrap `beforeWrite` so its error is kept and rethrown by identity. Also say that a write error removes the temp file too, not only a `beforeWrite()` error.
- [Existing test] `insights.test.mjs:643` asserts `readLedger(ledger).get('demo-web/one-run').v, 2` after a v 1 upgrade through the CLI. Step 12 says "the asserts of v: 2 of a new line say v: 3"; this is an upgraded line, not a new one. — insights.test.mjs:643 — Name this assert in step 12 (it becomes `3`).
- [Browser test] "the KPI tiles and the other panels show the same numbers as before for the same data" compares the real app on :4899 (real data) with a test dashboard (made-up data); the data is not the same. — plan line 159 — Compare with a second test dashboard of the main checkout on the same `<tmp>` data, or compare against numbers computed from the made-up files.
- [Per-tick cost] `syncSessionAccounts()` reads the whole chat log (5,081 lines, measured) and stats every cached session file on each watcher tick; neither counts against the budget. — plan line 112 — Consider skipping the chat log read when its size and mtime are unchanged, and the stat of a session whose last chat line is older than its cached file mtime. Not a correctness issue.
- [Log-once detail] Step 10 does not say whether the "last logged" text resets when a tick has no warning, so the same failure that comes back after a good tick is logged again or not. — plan line 116 — Mirror `ledgerLogged` (watcher.mjs:728-730): reset when the warning is gone.

### Edge cases the plan should address
- An account with `share` 0 units and `tokenShare` above 0 (cache-read-only messages) — the leave-out rule loses tokens.
- A run in "Most expensive runs" whose account has no row in the Accounts panel (a run with `cost: null` in the $ view gives value 0, so no row and no look).
- A sessions warning that clears and comes back — logged again or not.
- A write error (not a fence error) of the session cache — the temp file is removed.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `insightsChats(`, `insTopPanel(`, `runRecord(`, `syncLedger(`, `readLedger(` in apps/, scripts/, .claude/scripts/)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the existing `/api/insights` access checks stay, dashboard-insights.test.mjs:129-133)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (watcher log-once and CLI line have no test)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)` in .claude/settings.json; Browser test command matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in RUN_EXTRA_ALLOW)
- [x] Release note step present (step 19)

```
Update the plan at .plans/20261221-115518-account-usage-insights.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add tests for the two new outputs of sessionsWarning: a case in apps/dashboard/features/watcher/watcher-insights.test.mjs (a session cache path that cannot be written, for example a folder named session-accounts.json in the test HOME's pipeline-dashboard/; two ticks; the "watcher: insights: session accounts:" line shows exactly once), and a case in the --migrate test of apps/dashboard/features/insights/insights.test.mjs (the warning line is printed, the exit code stays 0). Add watcher-insights.test.mjs to Affected files, Hard rules (Tests for logic changes), Tests and How to verify. (evidence: watcher-insights.test.mjs:32, insights.test.mjs:596, plan lines 33, 67-68, 116)

SHOULD FIX:
1. In step 16, compute the Accounts rows and insAccountLooks(rows) once and pass the looks to both insAccountPanel(rows, names, looks) and insTopPanel(); the step 16 call has only two arguments today. (evidence: plan lines 121-122)
2. Say what "Most expensive runs" gets in the Plans view (it is drawn in every view; the Accounts rows exist only in $ and Tokens), for example insAccountLooks(insAccounts(rs, cs, 'usd')), or show the Account column only in $ and Tokens. (evidence: features/insights/page.js:111-126)
3. In step 16, give each i of the .insacct split bar the class pcx and its look style; --pc is computed only on .pcx. (evidence: features/plans/plan-tree.css:103-104, top.js:13)
4. In Context (shares), round share and tokenShare each on its own; leave an entry out only when both are 0 units; an entry can have share 0. Add the case to step 7. (evidence: run-usage.mjs:37 cacheRead weight 0.1)
5. Change the float asserts "add up to exactly 1" (step 7) and "add up to 1" / "add up to the total" (step 14) to unit sums (10000) and a tolerance or cents. (evidence: round 2 log F3)
6. Remove the first, older syncSessionAccounts signature in step 6. (evidence: plan line 112)
7. In step 10, say the syncSessionAccounts call runs inside the ledger lock's try, before return out, and that the fence error is told apart by identity (as upErr does); in step 6, say a write error also removes the temp file. (evidence: ledger.mjs:560-630, 609, 621)
8. In step 12, name insights.test.mjs:643 (the CLI v 1 upgrade asserts v 2; it becomes 3).
9. In the Browser test, compare the old and new code on the same made-up data (a second test dashboard of the main checkout), not the real app on :4899. (evidence: plan line 159)
10. In step 10, say the watcher resets the last logged warning when a tick has none, as ledgerLogged does. (evidence: watcher.mjs:728-730)

ADD THESE EDGE CASES:
- An account with 0 share units and more than 0 tokenShare units.
- A top run whose account has no row in the Accounts panel (cost null in the $ view): its dot colour.
- A sessions warning that clears and comes back.
- A write error of the session cache (not a fence error): the temp file is removed, the cache file is unchanged.

Do not change anything the validation did not flag.
```
