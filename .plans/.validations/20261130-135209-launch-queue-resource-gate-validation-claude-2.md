**Validation round:** 2

## Plan validation: 20261130-135209-launch-queue-resource-gate.md

**Verdict:** APPROVE WITH CHANGES

The round-1 rewrite (D7 one file per item, D8 start lock with a no-await re-check, D9 launch then remove, archived live runs, temp-HOME browser test, harness fixes) is correct against the code in most places. Checked: `fence()`/`holdsLock()`/`takeLock()` (server.mjs:2439-2486), `listPlans()` `launch:` line (server.mjs:611) and archived rows (server.mjs:646), `pipelineLive()` (server.mjs:485), `runLauncher()` `starting`/`failed` handling (server.mjs:826-854), `launchPipeline()` (server.mjs:862), `watchProject()` step 6 (server.mjs:2859-2891), `watchTick()`/`startWatcher()` (server.mjs:2918-2984), the POST block and the `if (!proj || !safeName(b.slug))` line (server.mjs:4773-4864), `crossSiteReason` on every request (server.mjs:4610), `planStep()` (groups.mjs:114-127), `runningCount()`/`canAutoLaunch()` (watch.mjs), the page symbols (app.js:355-390, 1090-1137, 3501-3520, 3998-4010, 5103, 5671, 5734), the watcher test harness (watcher.test.mjs:89-183, 401-416, 700-718, 784-844, 1533-1564), `memory_pressure -Q` output format, changelog README fields. The `withStartLock` chain `startChain = startChain.then(fn, fn)` is sound: a rejected `fn` (LOST_LOCK) reaches the awaiting caller, and the next `fn` still runs; no path calls `withStartLock` from inside itself, so it cannot deadlock. Four issues remain blocking.

### Blocking issues

- [Edge case / regression of F15] The no-await re-check `loadLast() <= gate.checkedAt` (plan step 6, line 115; step 8, line 117) never passes after the clock goes back. — plan lines 111, 115, 117 — Step 2 makes `gateCheck()` treat a `lastStartAt` after `now` as 0 (the round-1 F15 fix), but the re-check compares the raw `launch-last.json` value with `checkedAt`. After a clock set-back, `loadLast()` stays above every new `checkedAt` until the clock passes the old value. Both the queue and every `Waits for` auto-start then stop with no reason shown. Also, `gate.checkedAt` is not in the return shape of `gateNow()` (step 5 lists only `running`, `load`, `cores`, `memFree`). — Make `gateNow()` return `lastStartAt` (the value it read) and `checkedAt`, and make the re-check `loadLast() === gate.lastStartAt` (a start during the awaits changes the file). Use the same check in step 8.

- [Scope / conflict with plan 100001] Step 8 removes `startedNow` and `manualNew` (plan line 117), and step 0 says to apply step 8 to the step-6 text that plan 100001 leaves (plan line 109). Plan 100001 uses both as lane holders: its D4 and step (d) build `holders` from `[...startedNow]` and "the slugs of the `manualNew` launches" (`.plans/20261130-100001-watcher-lane-followups.md`:38, :143). — When 100001 merges first, step 8 as written deletes those holders. A queue start (it sets `launches` to `starting` through `runLauncher()`, server.mjs:832) between the step-2 snapshot (server.mjs:2804) and step 6 is then not a lane holder, so two plans that edit the same files can start. — Rewrite step 8: remove only the count use of `running`, `startedNow` and `manualNew` (the `WATCH_LIMIT` comparisons at server.mjs:2863 and 2883). When 100001 is merged, keep `startedNow` and the `manualNew` slug list as lane holders. Say this in step 0 and in Breaking changes.

- [Breaking changes] The consumer search for `WATCH_LIMIT` / "the 4-run limit" is not complete. — `.plans/20261130-150001-conductor-sprints.md`:14, :51 (D11 keeps "the 4-run limit (`WATCH_LIMIT`)"), :161 (its step 0 greps `WATCH_LIMIT` and stops with `BLOCKED — base: <symbol> missing` when it is gone); `.plans/20261127-233245-hands-off-pipeline-parent.md`:118 (the `--update` follow-up needs "room under `WATCH_LIMIT`"). — When this plan merges first, plan 150001 stops at its base check. Plan 150001 and the hands-off parent then describe a guard that does not exist. — Add both to Breaking changes. Either update their text in step 19 (150001: "the launch gate (`gateNow()`)" instead of `WATCH_LIMIT`, and drop `WATCH_LIMIT` from its step-0 grep list; hands-off parent: "room under the launch gate"), or state that their owner must update them before launch.

- [Tests / harness] The "A batch goes in line and starts one by one" test (plan line 150) races with the queue timer. — watcher.test.mjs:82 (`PIPE_SCRIPT` only logs its arguments and exits), :21 (`TICK = 300`), :124-125 (`until` polls every 150 ms); watch.mjs `runningCount()` counts only `live`, `starting` or a fresh `running` report. — When the fake launcher exits, `runLauncher()` deletes the `starting` entry (server.mjs:847). Then `one` and `two` count as 0 runs, so `three` starts at the next queue check, about 300 ms after `two`. The test writes the `RUNNING` reports only after it sees `two` in `argsOf`, so it fails often or passes only by timing. Writing the reports before the launch does not work either: the drop rule (`p.run`, step 6) would then remove the items. — In this test, use a script variant that writes `## Status: RUNNING` to `.plans/auto-runs/<slug>.md` for each plan argument (like `RELATED_SCRIPT`, watcher.test.mjs:1526). Then each start is counted at once, and `three` holds with `runs 2/2` with no timing race.

### Non-blocking concerns

- [Discrepancy] D9 (plan line 27) names the `pgrep -f "claude -p /skill-auto-pipeline $plan_base"` check as the launcher's guard against a second start. That check is only in the `--resume` path (`.claude/scripts/auto-pipeline.sh`:609). A fresh launch is skipped by the worktree and branch checks (auto-pipeline.sh:712-716, `SKIP: … already exists`). The conclusion still holds; fix the citation.
- [Edge case] Only the head item is checked (step 6). A head item that is kept but cannot start now (for example `launches` says `starting` from a resume) blocks every item behind it until that state clears. Suggest: walk the items in order and start the first one that passes the sync checks.
- [Edge case] A plan in line whose chat is busy or asks for permission is started, and `runLauncher()` calls `chatEnd()` (server.mjs:831). The watcher waits for a busy chat (`canAutoLaunch()`, `chatting`/`chatWaits`). Suggest: keep the item (do not drop it) while `ch.busy || ch.waits.size`, as step 6 of the watcher does (server.mjs:2868).
- [Tests] "Re-launch after didn't start" (plan line 154) cannot fail on the "hides" part: with a calm gate, the plan starts before `/api/state` shows `queued`. A `failed` entry does not match the drop rule, so the start happens with or without the fix. Close the gate (high load) for the second launch, assert `launch.state === 'queued'`, then open it.
- [Tests] "A second server adds while the holder starts" (plan line 157): "the second server's output has no launch of it" cannot fail, because `runLauncher()` logs nothing. Assert that the item file is gone and that `argsOf` has one line.
- [Tests] "Restart keeps the line" (plan line 158) restarts the shared main server: say that it reassigns `server = await startServer(mainEnv())`, as watcher.test.mjs:709-710 does, or the `after()` hook stops a dead child.
- [Input] `writeItem()` stores `b.items[i].mode` as given (any JSON). `modeFlag()` falls back for an unknown id (server.mjs:858-861), but the file can hold an object. Store `safeName(mode) ? mode : null`.
- [Input] `QUEUE_MS` and `GAP_MS` parse like `WATCH_MS` (`+env`): a bad value gives NaN, and the queue goes off or the gap never holds, with no warning. Parse them like `STATE_CACHE_MS` (server.mjs:2403-2407). A bad `DASH_LOAD_FILE` (not JSON) needs a defined result (for example "gate closed, reason `load file unreadable`").
- [Edge case] `os.cpus().length` can be 0 on some systems; then `load >= cores` holds always. Use `Math.max(1, …)`.
- [Docs] The `--help` text of server.mjs lists the environment variables (server.mjs:84-110). Add `DASH_QUEUE_MS`, `DASH_LAUNCH_GAP_MS` and `DASH_LOAD_FILE` there too (step 18 covers only `docs/plans-dashboard.md`).
- [Dashboard rule] `apps/dashboard/AGENTS.md`: every view follows the project picker. `position` counts all projects, so a picker with one project can show "in line #5" for its only queued plan. That is correct (the line is global), but the docs (step 18) should say that the number counts the plans of all projects.
- [Contracts] The type of `at` in `launch-queue/<project>/<slug>.json` is not given ("`at` is a date", step 3). Say ms number or ISO text, and use the same in `queueOrder()` and its unit test.

### Edge cases the plan should address

- Clock set back after a start — the queue and all auto-starts stop until the clock passes the old `launch-last.json` value (blocking item 1).
- A queue start between the watcher's step-2 snapshot and step 6 — it must stay a lane holder when plan 100001 is merged (blocking item 2).
- The head item cannot start now but must not be dropped — the other items wait behind it.
- A plan in line whose chat is working or asks for permission — today the watcher waits, but the queue would end the chat.
- `os.cpus()` empty, a bad `DASH_QUEUE_MS`/`DASH_LAUNCH_GAP_MS`, a bad `DASH_LOAD_FILE`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the D9 pgrep citation, non-blocking)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): plan 150001 and the hands-off parent are missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently: step 8 removes code that plan 100001 needs
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local-only server, no tenants; 400 and 403 cases present)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the batch test is racy, and two assertions cannot fail
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source yet)
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-135209-launch-queue-resource-gate.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the re-check `loadLast() <= gate.checkedAt` in step 6 and step 8 with `loadLast() === gate.lastStartAt`, and make gateNow() (step 5) return `lastStartAt` (the value it read) and `checkedAt`. The current check blocks every start for ever after a clock set-back, against the F15 fix in step 2. (evidence: plan lines 111, 114, 115, 117)
2. Rewrite step 8 and step 0: remove only the WATCH_LIMIT count use of `running`, `startedNow` and `manualNew` (server.mjs:2863, 2883). When plan 100001 is merged, keep `startedNow` and the `manualNew` slug list as lane holders, because 100001 D4 and step (d) build `holders` from them. State this in Breaking changes. (evidence: .plans/20261130-100001-watcher-lane-followups.md:38, :143; plan lines 109, 117)
3. Add to Breaking changes: .plans/20261130-150001-conductor-sprints.md (lines 14, 51 name the 4-run limit / WATCH_LIMIT, and its step 0 at line 161 greps WATCH_LIMIT and stops BLOCKED when it is gone) and .plans/20261127-233245-hands-off-pipeline-parent.md:118 ("room under WATCH_LIMIT"). Either update their text in step 19 (the launch gate instead of WATCH_LIMIT; drop WATCH_LIMIT from 150001's step-0 grep list), or say that their owner must update them before launch.
4. Fix the "A batch goes in line and starts one by one" test: use a script variant that writes `## Status: RUNNING` to .plans/auto-runs/<slug>.md for each plan argument (pattern: RELATED_SCRIPT, watcher.test.mjs:1526). With the plain PIPE_SCRIPT, the launcher exits at once, `one` and `two` count as 0 runs, and `three` starts about 300 ms later, before the test writes the reports. (evidence: watcher.test.mjs:82, :21; server.mjs:847; plan line 150)

SHOULD FIX:
1. Fix the D9 citation: the pgrep check is only in the --resume path (auto-pipeline.sh:609); a fresh launch is skipped by the worktree/branch checks (auto-pipeline.sh:712-716). (evidence: plan line 27)
2. In startFromLine(), walk the items in order and start the first one that passes the checks, so an item that cannot start now does not block the line. (evidence: plan line 115)
3. Keep (do not start, do not drop) an item whose plan chat is busy or waits for permission, as the watcher does (server.mjs:2868); runLauncher() ends the chat (server.mjs:831).
4. "Re-launch after didn't start": close the gate for the second launch and assert launch.state === 'queued', then open it; as written it cannot fail. (evidence: plan line 154)
5. "A second server adds while the holder starts": replace "the second server's output has no launch of it" with "the item file is gone and argsOf has one line"; runLauncher() logs nothing. (evidence: plan line 157)
6. "Restart keeps the line": reassign `server = await startServer(mainEnv())`, as watcher.test.mjs:709-710 does. (evidence: plan line 158)
7. writeItem(): store `mode` only when safeName(mode), else null. (evidence: plan line 113)
8. Parse DASH_QUEUE_MS and DASH_LAUNCH_GAP_MS like DASH_STATE_CACHE_MS (server.mjs:2403-2407); define the result of an unreadable DASH_LOAD_FILE; use Math.max(1, os.cpus().length).
9. Add DASH_QUEUE_MS, DASH_LAUNCH_GAP_MS and DASH_LOAD_FILE to the --help text in server.mjs (lines 84-110).
10. In the docs (step 18), say that "in line #n" counts the plans of all projects (apps/dashboard/AGENTS.md project-picker rule).
11. Give the type of `at` in the queue item file (ms number or ISO text) in Contracts, step 3 and the queueOrder unit test.

ADD THESE EDGE CASES:
- Clock set back after a start: the queue and auto-starts keep working.
- A queue start between the watcher's step-2 snapshot and step 6 stays a lane holder when plan 100001 is merged.
- The head item cannot start now: the next item can still start.
- A plan in line whose chat works or asks for permission waits and is not dropped.
- os.cpus() empty; a bad DASH_QUEUE_MS / DASH_LAUNCH_GAP_MS; a DASH_LOAD_FILE that is not JSON.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none (`memory_pressure -Q` was run once, read-only, to confirm its output format).
