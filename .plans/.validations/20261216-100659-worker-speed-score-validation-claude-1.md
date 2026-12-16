**Validation round:** 1

## Plan validation: 20261216-100659-worker-speed-score.md

**Verdict:** APPROVE WITH CHANGES

The plan matches the code well. Every file, function, export and signature it names exists as it says. The import paths resolve. The npm test globs do not pick up `*.bench.mjs`. The test-line guard lets `node apps/test-worker/bench.mjs` run. Two things block it. First, the How to verify list has a command that has no allow rule for a headless run. Second, the worker cannot stop while a measure runs, and on a second signal it leaves the detached benchmark processes running.

### Blocking issues

- [Commands / allow rule] `node apps/test-worker/bench.mjs --runs 1` is in How to verify (plan line 218), but no allow rule matches it. `.claude/settings.json` allow has only the listed `node .claude/scripts/…`, `node --test*`, `node apps/dashboard/state-load.mjs *`, `node apps/dashboard/dash.mjs *` and `node scripts/test-cost.mjs*` node rules (lines 33–53). `RUN_EXTRA_ALLOW` in `.claude/scripts/auto-pipeline.sh:81` and the fixed rules of `write_run_settings()` (lines 389–463) have no such rule either. Step 16 (plan line 137) says "No pipeline step runs it, so it needs no allow rule", but How to verify is a pipeline step. It also goes against root `AGENTS.md` Commands: "Add it here (and to `.claude/settings.json` `permissions.allow`) in the same change that adds it". As it stands, the run stops as BLOCKED at that line. Fix (either one): (a) take the line out of How to verify, record the hand measure as an owner item in the run report's Open items, and fix step 16's reason; or (b) add an owner step "(owner, by hand)" that adds `Bash(node apps/test-worker/bench.mjs*)` to `.claude/settings.json` allow and a `.claude/bootstrap.json` `stack.extraCommands` entry with `"run": true`. Note that a headless run cannot write `.claude/`.
- [Edge case / process control] A measure blocks `ask()` and cannot be stopped. In `worker.mjs:504-508`, `stop()` only sets `stopping`, stops the job groups and destroys `pollReq`. `main()` (`worker.mjs:533-537`) waits for `worker.loop()` on the first SIGTERM/SIGINT. Under the plan, `ask()` awaits `measure()`: up to 6 runs, each up to `RUN_LIMIT_MS` = 5 min. So a service stop or Ctrl-C waits up to about 30 min. A second signal calls `process.exit` while the benchmark child runs `detached: true` (plan step 2), so its process group keeps using the CPU after the worker is gone. The plan has no stop path for a running measure and no test for one. Fix: give `measure()` and `runOnce()` a stop hook (for example `stopped: () => stopping`, or an `AbortSignal`). `stop()` stops the running benchmark group by its PID (`process.kill(-pid)`), as `stopJob()` does. `measure()` returns null at once when stopped. Add a worker test: start a measure with a fake `run` that waits, call `stop()`, and check that `loop()` resolves soon and the fake run got the stop. Use the same hook in `makeHereSpeed().stop()` for the dashboard (`close()` and a restart).

### Non-blocking concerns

- [Tests] Existing assertions break when the Speed column and `speed` key are added, and the plan does not say to update them. `workers-view.test.mjs:59`, `:60` and `:72` match the full row with Parts right after Cores. `workers-view.test.mjs:66` lists the cells. Its regex `<td( class="tl-nowrap")?>` does not match a cell that has a `title`, so it would skip the new Speed cell without a failure, which hides the cell from that check. `book.test.mjs:541` deep-equals an off worker with no `speed` key. Suggestion: in steps 8 and 13, name these lines and say to update them (add `speed: null`, and the Speed cell with its title in the row regexes and the cell list).
- [Tests] The command tests that spawn the real worker are `worker.test.mjs:616`, `:643` and `:673` (`spawn(process.execPath, [WORKER, …])`). They do not call `main()`. Test 616 waits about 10 s for the first poll (line 619). With `--bench` on by default it would run the 1–2 min workload first and fail. Step 5 says "each command test that calls `main()` with real options". Reword it to "each test that spawns `worker.mjs`, and each `main()` call", so that 616, 643 and 673 get `--bench off`.
- [Tests] The `runOnce()` time-limit test checks "the child is gone (`process.kill(pid, 0)` throws)", but `runOnce()` returns only ms or null, so the test has no pid to check. Also, `node --test` starts a child process for each test file. Suggestion: the waiting fixture writes its own pid to a temp file, and the test checks that this grandchild is gone, so the test proves that the whole group was stopped.
- [Tests / harness] The existing `routes-test-workers.test.mjs` tests that use `bind: '127.0.0.1'` with the real `startWorkerPort` (lines 352 and 630) would build the real `makeHereSpeed()` with the real `measure` and a 60 s first timer. If such a test runs longer than 60 s with an empty pool, a real 1–2 min benchmark starts inside `npm test`. Suggestion: those tests pass a fake `here`, or `testWorkersRoutes()` takes a `measure` option. Also state whether `testWorkersRoutes()` calls `start()` on a given `here`.
- [Commands table] Each project row of the `AGENTS.md` Commands table has an entry in `.claude/bootstrap.json` `stack.extraCommands` (for example "Test cost per file", `bootstrap.json:149`). Step 16 adds only the `AGENTS.md` row, so a later `/bootstrap-project --upgrade` can drop or flag it. Add an "(owner, by hand)" step for the `bootstrap.json` entry, or leave the row out.
- [Edge case / view] `workersHtml()` returns `''` when the worker list is empty (`workers-view.js:66`, test `workers-view.test.mjs:51`). The This Mac line lives in that section head, so the owner never sees `This Mac: …` until a worker polls. The plan does not say whether that is intended. State it in step 12 and in the docs (with no worker the section, and the This Mac line, do not show), or draw the This Mac line also when the list is empty and `here.speed` is not null. Add a test for the chosen case.
- [Consistency] Decisions (plan line 32) say the title is `measured 3 h ago`. The Tests and Browser test say `measured 3 h 0 min ago`, which is what `seenText()` gives (`workers-view.js:16-22`). Use one form.
- [Edge case] `speedText()` with a missing `benchV` (an answer without the key) would mark every score `(old)`. Define it: no `benchV` means no `(old)`.
- [Logs] A failed run (exit not 0, for example `--test-concurrency` on the Node 18 that the dashboard allows, `docs/plans-dashboard.md:36`) gives null, and the plan logs `speed not measured (busy)`. Suggestion: a second fixed text for "no clean run because a run failed", so the owner can tell a broken workload from a busy machine.
- [Edge case] `lineTickets()` throws on a pool read error that is not ENOENT (`check-slot.mjs:648`). The worker's `quiet()` and the dashboard's `quiet` (`lineNow()`) should catch it and count it as "not quiet". The plan handles errors only for `measure` and the write.
- [Behaviour to document] While the worker measures it does not poll, so for 1–2 min (once a day, and at its first start) the drawer shows it as `not seen`, and after 60 s (`SEEN_MS`) offers are no longer queued for it. Say this in the docs paragraph **The speed score.**
- [Browser test / allow] The test dashboard command needs `DASH_PORT=` as its first word (for example `DASH_PORT=<port> HOME=<tmp> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`) to match `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`. The `curl` poll must start with `curl -s -o /dev/null -w ` to match `Bash(curl -s -o /dev/null -w *)`, and needs a `-m` limit because the poll waits 50 s. Write these exact forms into the Browser test section.
- [Estimates] "1–2 min per measure" is an estimate: the workload files do not exist yet. The hand measure records the real number. Give the step 1 workload a target size (for example 30–60 s per run on this Mac at concurrency 2), so the 6 × 5 min worst case stays far away.

### Edge cases the plan should address

- A stop (SIGTERM, Ctrl-C, `close()`, a dashboard restart) while a measure runs: the benchmark group is stopped by its PID, and nothing is left running.
- An empty worker list while this Mac has a score: does the This Mac line show?
- A pool read error in `quiet()`: counted as not quiet, and nothing throws.
- A workload run that fails (exit not 0, an old Node): a separate log text, and the next try one hour later.
- An answer with no `benchV`: no `(old)` mark.
- The real `measure` must not start inside the existing `routes-test-workers.test.mjs` tests that start a real worker port.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`parseOptions`, `makeWorker`, `ask`, `main`, `writeBudget` in `worker.mjs`; `makeBook` `seen`/`workers` in `book.mjs`; `startWorkerPort`/`capsOf`; `testWorkersRoutes`; `lineNow`/`machineCores`/`poolDir` in `core/test-line.mjs`; `lineTickets`/`DEFAULT_STALE_MS`/`budgetOf` in the check-slot template; `workersHtml`/`workerPill`/`seenText`; `drawer.js` has no `speedText`)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): consumers are right (`workers-card.js` reads only `name`, `os`, `budget`, `held`, `off`; `drawer.js`), but the existing test assertions that break are not named
- [x] Wiring & registration matches the code (`FEATURES` entry `test-workers` exists, `features/index.mjs:46`; `../../../test-worker/bench.mjs` resolves to `apps/test-worker/bench.mjs`; a precedent exists: `features/scout/routes.mjs:9` imports `../../../scout/scout.mjs`)
- [x] Scope stays inside the goal; no open decision is taken silently (placement and the plan-2 open decisions are left alone)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: no new endpoint; the new query keys and the new answer keys have success and bad-value cases
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [ ] Never stop processes by name respected: no name kill, but a running measure has no stop path (blocking 2)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: `node apps/test-worker/bench.mjs --runs 1` has none

Copy-paste block for the plan author:

```
Update the plan at .plans/20261216-100659-worker-speed-score.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove `node apps/test-worker/bench.mjs --runs 1` from How to verify (no allow rule matches it in .claude/settings.json allow, RUN_EXTRA_ALLOW of .claude/scripts/auto-pipeline.sh:81 or write_run_settings(), so the run stops as BLOCKED). Instead, list the hand measure as an owner item under the run report's Open items, or add an "(owner, by hand)" step that adds `Bash(node apps/test-worker/bench.mjs*)` to .claude/settings.json allow and a .claude/bootstrap.json stack.extraCommands entry with "run": true. Fix the reason in step 16 ("No pipeline step runs it") to match. (evidence: plan line 218, plan line 137, .claude/settings.json:33-53, AGENTS.md Commands paragraph "Add it here (and to .claude/settings.json permissions.allow)")
2. Give measure() and runOnce() a stop hook (`stopped()` or an AbortSignal). The worker's stop() stops a running benchmark group by its PID (process.kill(-pid)), and measure() then returns null at once. makeHereSpeed().stop() does the same. Add a worker test: a fake run that waits, stop() → loop() resolves soon and the run got the stop. Today stop() only sets `stopping` and destroys pollReq, so a measure (up to 6 × 5 min) blocks the shutdown, and a second signal exits while the detached benchmark group keeps running. (evidence: apps/test-worker/worker.mjs:504-508, :533-537; plan step 2 `detached`, step 4)

SHOULD FIX:
1. In steps 8 and 13, name the existing assertions to update for the new `speed` key and Speed column: workers-view.test.mjs:59, :60, :66 (its regex skips a <td> with a title, so update it to include the Speed cell) and :72; book.test.mjs:541 (add `speed: null`). (evidence: those lines)
2. Reword step 5: pass `--bench off` to each test that spawns worker.mjs (worker.test.mjs:616, :643, :673) as well as to each main() call. (evidence: apps/test-worker/test/worker.test.mjs:616-619)
3. In the runOnce() limit test, let the waiting fixture write its own pid, and check that this grandchild is gone (runOnce returns no pid). (evidence: plan Tests → bench, last item)
4. Keep the real benchmark out of the existing routes tests that start a real worker port: pass a fake `here` (or a `measure` option) there, and state whether testWorkersRoutes() calls start() on a given `here`. (evidence: routes-test-workers.test.mjs:352, :630)
5. Add an "(owner, by hand)" step for the .claude/bootstrap.json stack.extraCommands entry of the new Commands row, or leave the row out. (evidence: .claude/bootstrap.json:149 for the "Test cost per file" row)
6. Decide and state whether the This Mac line shows when the worker list is empty (workersHtml returns '' then), with a test and a docs line. (evidence: apps/dashboard/features/test-line/workers-view.js:66)
7. Use one title form: `measured 3 h 0 min ago` (what seenText gives) in the Decisions too. (evidence: plan line 32 vs plan lines 182, 206)
8. Define speedText() with no benchV: no "(old)" mark.
9. Log a failed workload run with its own fixed text, not "busy". (evidence: docs/plans-dashboard.md:36 allows Node 18, which has no --test-concurrency)
10. Make quiet() (worker and dashboard) catch a pool read error and count it as not quiet. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:648)
11. In the docs paragraph "The speed score.", say that a worker does not poll while it measures, so the drawer shows it as "not seen" for that time.
12. Write the Browser test commands in forms that match the allow rules: `DASH_PORT=<port> HOME=<tmp> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`, and `curl -s -o /dev/null -w '%{http_code}' -m 5 -H 'authorization: Bearer <token>' '<url>'`.
13. Give the workload in step 1 a target size (for example 30–60 s per run on this Mac at concurrency 2).

ADD THESE EDGE CASES:
- A stop (SIGTERM, Ctrl-C, close(), a dashboard restart) while a measure runs: the benchmark group is stopped by its PID.
- An empty worker list while this Mac has a score.
- A pool read error in quiet().
- A workload run that fails (exit not 0).
- An answer with no benchV.
- The real measure must not start inside the existing routes tests that start a real worker port.

Do not change anything the validation did not flag.
```
