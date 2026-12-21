**Validation round:** 4

## Plan validation: 20261221-115518-account-usage-insights.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round 3 edits (covered rule and `chatAccount(entry, line)`, readAt order, `retry: true` and the deferral, the sameSrc re-check after the await, the beforeWrite identity rule, the unit rule, the looks map wiring in page.js, `.insacct` / `.pcx`, the new watcher and --migrate tests, the Browser test comparison). The round 3 fixes landed and agree with each other across Context, Steps, Tests and Affected files. Findings that rounds 1 to 3 fixed or rejected with a reason (resume limit F5/r3, soft per-tick budget F4/r2, private transcript facts F16/r1) are not raised again. No finding is blocking. The items below are small real defects or tests that cannot fail as written.

### Blocking issues

None.

### Non-blocking concerns

- [Screens] The dots of the Account cell have no colour source. Step 15 says `insAccountCell()` draws "one `.insdot` per account" with its look style, but `.insdot` paints `background:var(--pc)` (`apps/dashboard/features/insights/insights.css:60`), and `--pc` is set only on `.pcx` (`apps/dashboard/features/plans/plan-tree.css:103-104`). A look of `--ph:<hue>` on a dot that has no `pcx` class gives a dot with no colour. Only the Unknown look (`--pc:var(--dot)`, inline) works. This is the same defect as round 3 F8, fixed only for the split bar parts. The existing cells use `class="pcx insdot"` (`top.js:13`, `chat-kinds.js:20`). The step 17 test "same style in the panel and in the cell" compares only the style text, so it does not catch this. Fix: in step 15, write that each dot is `<span class="pcx insdot" style="<look>">`, and make the step 17 test check the `pcx` class on the cell dots too.
- [Edge case / budget] A run whose transcript read keeps failing (`retry: true`) runs again on every tick, with no backoff. Step 9 counts it as `deferred` and does not put it in `failed`, so `sameSrc(failed.get(key)?.src, src)` (`ledger.mjs:589`) never skips it. If the error lasts (EACCES, EISDIR), each tick reads its log and transcripts again. That counts against the 40 MB check that runs before each run (`ledger.mjs:591`). A large log can then take the budget on every tick, so the runs after it in sort order (new runs too) wait for a long time. Also, a new run with this error gets no line at all while the error lasts. Fix: put a `retry` run into `failed` with `{ src, at: now, log }` but not into `out.errors`, so it gets the existing 10-minute retry (`FAILED_RETRY_MS`, `ledger.mjs:31,561`), and say this in step 9. Optional: after one failed retry, write the line with that session as Unknown.
- [Tests] The new "changes during the transcript reads" case (step 12) can pass without the feature. The existing case `syncLedger: a log that changes while it is read gives changing and no line` (`insights-more.test.mjs:106-124`) changes the log inside the `readFile` hook. The existing check at `ledger.mjs:605`, which runs before `runAccounts()`, already catches that change. Fix: say that the test changes the log during `runAccounts()`, for example from a `setImmediate` that the log `readFile` hook schedules (it runs at the yield before the first transcript), and give the run a transcript. Then the test fails when the check stays before the await.
- [Tests] The new watcher case and the new --migrate case (step 10) may never trigger a save. Step 6 does not say when `syncSessionAccounts()` writes the cache. An implementer who writes only on a change (natural: every rewrite changes the stamp in the insights cache key of step 13) sees no write and no warning when the test HOME has no chat line with a session. Fix: in step 6, say "it saves only when the cache changed". In both tests, write one chat line with a made-up `session` into the test HOME's `insights-chats.jsonl` (a session with no transcript goes into `missing`, so the cache changes and a save happens).
- [Tests] The new "a `beforeWrite` that throws during the session cache save stops the call" case (step 12) can pass through the existing run-append path (`ledger.mjs:609`). Fix: give the call no run to write, so the cache save is the only `beforeWrite` call, and assert that the cache file did not change.
- [Tests / harness] Step 17 says a case of "the run panels of Insights" in `dashboard-insights.test.mjs` "draws `renderInsights()`". That case only matches source text (`dashboard-insights.test.mjs:471-506`), and no test calls `renderInsights()` today. The call needs `initInsightsPage(ctx)` with a fake `byId` element, `globalThis.document`, `CSS.escape`, and the filters ctx (`projScope`, `state`, `projLook`, `plans`). Fix: either describe that harness in Harness constraints, or replace it with a text check that `renderInsights` passes the same `accLooks` to `insAccountPanel(` and `insTopPanel(`, together with the existing unit check that the panel and the cell give the same style.
- [Edge case] The covered rule can leave the last turn of an idle session Unknown for good. The chat line's `at` is `Date.now()` when the server gets the result (`features/chat/chat-session.mjs:304`), which is after the last transcript write of that turn. A sync that reads the whole file between those two moments sets `covered` before `at`. If the session gets no more turns, the file does not grow, and step 6 does not say that an unchanged file moves `covered`. Fix: when a session's file has the same size as its `offset` and the chat log has a turn of that session after `covered`, set `covered` to the time of that stat (this writes the cache once per such case, not on every tick).
- [Performance] `sessionFiles()` lists about 880 folders (about 0.5 s, step 5 / Reference implementation) synchronously on each call. `runAccounts()` calls it once per run, and the upgrade runs up to 20 runs per tick (`watcher.mjs:716`). The 10-minute lookup of `missing` sessions also repeats for good for every chat session whose transcript Claude Code deleted. Fix: build the folder index once per `syncLedger()` call and pass it to every `runAccounts()` and to `syncSessionAccounts()`. Optional: stop the lookup of a session whose last chat line is older than the 30-day transcript keep time.
- [Consistency] The backfill time of the covered rule: Context says "a backfill day whose end is after `covered`", but step 4 says "a time after `entry.covered` → null" without saying which time a backfill line uses (`at` is the first message of the day, `backfill.mjs:121-128`). Fix: in step 4, write "for a backfill line, the end of its local day".
- [Consistency] `covered` for a part read is "the time stamp of the last line read", but the last line read can have no `timestamp` (a `session-owner` line). Write "the last time stamp read". Also name the stored type of `covered` and `readAt` (ms or ISO), because `chatAccount()` compares it with `Date.parse(line.at)`.
- [Browser test] The test HOME's `.claude.json` must hold `planDisplayName: 'Max'`. Without it, `usageState()` saves `acct-demo-1` with `plan: null` (`routes/usage.mjs:131` plus step 3) over the made-up `claude-accounts.json` entry, and the panel shows `ana@example.test`, not `ana@example.test (Max)` as the comparison expects.
- [Screens] An account that is in a top run's `accounts` but has no row in `accRows` (for example, 0 `share` units in the $ view) gets `--pc:var(--dot)`, the same grey as Unknown. This is cosmetic; you can accept it or give such accounts a hue after the rows.

### Edge cases the plan should address

- A transcript that keeps failing with a non-ENOENT error: it should back off like a failed run, not be read again on every tick (see above).
- The last turn of a session that ends between a whole-file read and the server's result time (see above).
- The readAt test must put the growing session first in the natural order (sort by id or insertion), or the test passes without the readAt order.
- A new session that was found in this call has no `readAt`: say that it counts as the oldest, so it is read in the same call.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`ledger.mjs` 754 lines, `LINE_V` 2 at line 85, `RUN_FIELDS`, `sameSrc`, `upErr`, `weightOf`, `parseLog` events with `msgId`/`sid`/`usage`, `insFreeHue`, `.w5`, `KNOWN_USES` `'insights.mjs': ['insights']`, insights entry `page` list)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `insTopPanel`, `insightsChats`, `insightsRuns`, `claudeAccount`, `syncLedger`)
- [x] Wiring & registration matches the code (no name clash in the `export *` of `apps/dashboard/insights.mjs`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 per endpoint (no new endpoint; the `/api/insights` case already has the 403 checks)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (present, but four listed cases can pass without the feature as written; see Non-blocking)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)` in `.claude/settings.json`; the Browser test server start matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW`; no deny rule matches)
- [x] Release note step present (step 19)

```
Update the plan at .plans/20261221-115518-account-usage-insights.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 15, make each dot of insAccountCell() `<span class="pcx insdot" style="<look>">`: .insdot paints var(--pc), and only .pcx sets --pc. In step 17, check the pcx class on the cell dots too. (evidence: apps/dashboard/features/insights/insights.css:60, apps/dashboard/features/plans/plan-tree.css:103, apps/dashboard/features/insights/top.js:13)
2. In step 9, put a run whose runAccounts() gives retry: true into `failed` ({ src, at: now, log }) but not into out.errors, so it gets the 10-minute retry and does not take the byte budget on every tick. Add the case to the step 12 test. (evidence: apps/dashboard/features/insights/ledger.mjs:589,591,561)
3. In step 12, make the "log changes during the transcript reads" case change the log during runAccounts() (for example a setImmediate that the log readFile hook schedules; the run has a transcript), so it fails when the sameSrc check stays before the await. (evidence: apps/dashboard/features/insights/insights-more.test.mjs:106-124, ledger.mjs:605)
4. In step 6, say that syncSessionAccounts() saves only when the cache changed. In the step 10 watcher case and --migrate case, write one chat line with a made-up session into the test HOME's insights-chats.jsonl, so a save happens. (evidence: apps/dashboard/features/watcher/watcher-insights.test.mjs, apps/dashboard/features/insights/insights.test.mjs:596-616)
5. In step 12, run the "beforeWrite throws during the session cache save" case with no run to write, and assert that the cache file did not change. (evidence: apps/dashboard/features/insights/ledger.mjs:609)
6. In step 17, either describe the harness that calls renderInsights() (initInsightsPage with a fake byId element, globalThis.document, CSS.escape, the filters ctx) in Harness constraints, or replace the case with a source check that the same accLooks goes to insAccountPanel( and insTopPanel(. (evidence: apps/dashboard/features/insights/dashboard-insights.test.mjs:471-506, apps/dashboard/features/insights/page.js:17-58)
7. In step 6, when a session file has the same size as its offset and the chat log has a turn of that session after `covered`, set `covered` to the time of that stat, so the last turn of an idle session does not stay Unknown. (evidence: apps/dashboard/features/chat/chat-session.mjs:304)
8. Build the sessionFiles() folder index once per syncLedger() call and pass it to each runAccounts() and to syncSessionAccounts() (about 0.5 s per listing, up to 20 runs per tick). (evidence: apps/dashboard/features/watcher/watcher.mjs:716)
9. In step 4, say that a backfill line uses the end of its local day for the covered check. Write "the last time stamp read" for a part read. Name the stored type of covered and readAt. (evidence: apps/dashboard/features/insights/backfill.mjs:121-128)
10. In the Browser test, give the test HOME's .claude.json `planDisplayName: 'Max'`, or usageState() saves acct-demo-1 with no plan and the label loses "(Max)". (evidence: apps/dashboard/routes/usage.mjs:131)

ADD THESE EDGE CASES:
- A transcript that keeps failing with a non-ENOENT error backs off like a failed run.
- The readAt test puts the growing session first in the natural order.
- A newly found session (no readAt) counts as the oldest and is read in the same call.

Do not change anything the validation did not flag.
```
