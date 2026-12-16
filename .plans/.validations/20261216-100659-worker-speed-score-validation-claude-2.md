**Validation round:** 2

## Plan validation: 20261216-100659-worker-speed-score.md

**Verdict:** APPROVE WITH CHANGES

Note: during this review `main` moved from `c24b525b` to `1c283dcd` (PR #339, the #314 plan "test-workers-install-and-submodules", merged and pulled). The findings below are against the current files. That merge changed `apps/test-worker/worker.mjs` (now about 960 lines, `--gh-login`, warm folders), `apps/test-worker/test/worker.test.mjs`, and added `apps/test-worker/test/worker-helpers.mjs` and `apps/test-worker/test/warm-folders.test.mjs`.

Round 1 fixes checked and found in place: the allow rules of the Browser test commands (`Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` and `Bash(curl -s -o /dev/null -w *)` in `RUN_EXTRA_ALLOW`, `.claude/scripts/auto-pipeline.sh:81`), the `check-slot.mjs` rows of How to verify (`.claude/settings.json:38`), the stop through `AbortSignal`, the default `measure` of `makeHereSpeed()`, `quiet()` read once a second, `here` built in the success callback of `wp.ready.then` (`routes.mjs:234-245`), the This Mac line with no worker, `benchAfter`, the named view and book test updates, the fake `here`, and the `bootstrap.json` owner step. The findings below are new, or are places where a round 1 fix did not reach every section.

### Blocking issues

- [Tests / breaking change] A spawned worker in `warm-folders.test.mjs` gets no `--bench off`. — `apps/test-worker/test/warm-folders.test.mjs:628` spawns `[WORKER, '--url', c.url, …, '--gh-login']` and then waits `until(() => c.calls.done.length >= 1, 30000)` (line 631). — With the new default `--bench on` and no `speed.json` in its fresh home, this worker runs the real 1–2 min workload before its first poll. The 30 s wait then times out and the test fails, and a real workload runs inside `npm test` (against the Harness constraints). Step 5 names only the three command tests of `worker.test.mjs` (lines 542, 569, 599). Affected files does not list `warm-folders.test.mjs`. — Fix: add `apps/test-worker/test/warm-folders.test.mjs` to Affected files and to step 5 (pass `--bench off` to the spawned worker at line 628; the `main()` call at line 590 returns 2 before `makeWorker()` and needs nothing). Add `node .claude/scripts/check-slot.mjs one apps/test-worker/test/warm-folders.test.mjs` to How to verify. Also make step 5 general: "every `spawn(process.execPath, [WORKER, …])` in `apps/test-worker/test/`".
- [Tests / Harness] A real test dashboard with a worker port can start the real workload inside `npm test`. — `apps/dashboard/features/test-line/watcher-branch-suite.test.mjs:104` writes `workers.json` with `bind: '127.0.0.1'` into a throwaway HOME and starts a real `server.mjs` (line 108, `tickServer`). That server stays alive until the file's `after()` (`features/watcher/watcher-helpers.mjs:244-246`), and its ticket is removed in the `finally` (line 133). — After step 10 this server builds the real `makeHereSpeed()`. There is no `test-speed.json`, and the pool is quiet once the ticket is gone, so if the server lives more than `firstMs` (60 s, likely on a loaded machine), it starts the real workload. `stopServer()` does not stop detached children (`apps/dashboard/test/teardown.mjs:64-67`), so that workload also outlives the test. Decision line 30 says "every test dashboard (no `workers.json`) stays free of the workload", but this test dashboard has a `workers.json`. Affected files does not list this test. — Fix: in that test, write a fresh `test-speed.json` (`{"v":1,"ms":35000,"runs":[35000,35000,35000],"at":Date.now()}`) into `central` next to `workers.json`. Name this in Affected files and in a step, and change the Harness constraints line to "every test with a real or fake worker port that resolves `ready` gets a fake `here` or a fresh score file".
- [Discrepancy / Decisions] A dashboard restart does not stop a running measure. — Decision line 32 says "a stop (SIGTERM, Control-C, a dashboard restart) must not … leave the workload running", and that `makeHereSpeed().stop()` handles it. But `here.stop()` is called only from `close()` of `testWorkersRoutes()`, and the routes doc says "`close()` … Only tests call it" (`apps/dashboard/features/test-workers/routes.mjs:204`). `server.mjs` and `core/` have no `process.on('SIGTERM'…)` (grep: no match). — On `npm run restart` during a measure, the dashboard process ends, and the workload group (`detached: true`, its own process group, so launchd does not stop it with the job) runs on until its current run ends. The `limitMs` timer died with the parent, so nothing bounds it. The plan states a guarantee that the code does not give. — Fix: choose one and write it into Decisions, step 9 and the docs step 14. (a) `makeHereSpeed()` writes the group PID and its start time (`startOf()`) to `<CENTRAL>/test-speed.run`, and at build it stops a left live group by that PID when the start time is the same (the `takeLock()` / `dropRemote()` pattern), plus a test. Or (b) the decision says that a dashboard restart leaves at most the current run (about 20–40 s), which then ends by itself. Drop the claim that a restart stops it.

### Non-blocking concerns

- [Discrepancy] An existing routes test breaks and is not named. — `apps/dashboard/features/test-workers/routes-test-workers.test.mjs:548` deep-equals `r.obj.workers` of an off name that never polled, with no `speed` key. After step 7 this item has `speed: null`. — Step 8 names only `book.test.mjs:541`. Add this line to step 11 (`speed: null` in that deep-equal).
- [Consistency of round 1 fix F16] The first worker test still uses the old `measure` result shape. — Tests → Worker, plan line 161: "a fake `measure` that gives `{ v: 1, ms: 40000, runs: [...], at }`". The contract of step 2 is `{ ok: true, score: {...} }` or `{ ok: false, why }`. — Write the fake as `{ ok: true, score: { v: 1, ms: 40000, runs: [...], at } }`.
- [Stale context] #314 is merged. — `.plans/done/20261215-133937-test-workers-install-and-submodules.md` exists, and `git log` shows `56c783bd Merge pull request #339`. Context line 20 still calls it an "open plan" whose merge order needs `/merge-parent`. Reference implementation ("Files read end to end: … `apps/test-worker/worker.mjs`") points at the older 560-line file. — Update line 20 to: merged; step 4 builds on the current `parseOptions()` (the `--gh-login` flag form at `worker.mjs:119`), on `makeWorker()` with `ghPath` and `folders` (`worker.mjs:329-334`), and on `main()` passing `folders` (`worker.mjs:934`). The fake coordinator of the worker tests now lives in `apps/test-worker/test/worker-helpers.mjs:135` (`calls.next` holds the poll query).
- [Implementation trap] `measure = measure` is a TDZ error. — Step 4 (`makeWorker()` option `measure`, default `measure` of `bench.mjs`) and step 9 (`makeHereSpeed({ measure = measure of bench.mjs })`): a destructuring default that has the same name as the import throws `ReferenceError: Cannot access 'measure' before initialization`. — Say "import it as `benchMeasure`" (or a similar name) in both steps.
- [Order] Where `here?.stop()` goes in `close()`. — `routes.mjs:346-351`: `close()` awaits `started`, and `here` is built inside that callback. A `here?.stop()` before `await started` misses a `here` that the callback builds later. — Say "after `await started`".
- [UI] The This Mac line shows on a dashboard that never measures. — Step 10 always gives `here` (`{ speed: null, measuring: false }` with no worker port), and step 12 shows the line whenever `w.here` is an object. A dashboard with no worker port but with an off name in `test-workers-off.json` (`book.workers()` lists it, `book.mjs:471-472`) then shows `This Mac: not measured yet` forever. Decision line 30 says that such a dashboard never measures. — Give `here: null` when `port` is null (or `here` was not built), keep the "no `here` → no line" rule of the view, and add a routes test case.
- [Measure quality] A dropped run keeps running. — Step 2: "one false read drops the run", but the run is not stopped. On this Mac the workload (concurrency 2) then competes for up to about 40 s with the real test that made `quiet()` false. — Abort that run (the same group stop as for `limitMs`) on the first false read, and assert in the bench test that the fake `run` saw its signal abort.
- [Flaky test] The `runOnce()` limit and abort cases are timed too tightly. — Tests → Bench, line 158: the fixture writes its pid, and `limitMs: 300` or an abort after 300 ms follows. Under `npm test` load the `node --test` runner plus its child often take more than 300 ms to start, so the pid file may not exist yet and the "pid is gone" check has nothing to read. — Abort only after the pid file exists (poll for it, up to 5 s), and use a `limitMs` such as 2000 for the limit case.
- [Test that cannot check its claim] Here-speed test, line 186: "no workload process left". — `makeHereSpeed()` exposes no PID, so the test has no process to look for. — Either expose the group PID in a test hook (`state().pid` or a `run` wrapper option), or drop that clause and keep "`measuring` false within 2 s, no score file".
- [Step wording] Step 11 says "every existing test … that starts a real worker port". The tests with `bind` and a `fakeStart` that resolves (`routes-test-workers.test.mjs:132`, `:190`) also reach the success callback and build the real `here`. Their `close()` clears it, and the timers use `unref()`, so this is safe today. — Say "every test whose `workers.json` has a `bind` and whose `ready` resolves" so that the intent is clear.
- [Commands row] The new AGENTS.md row (step 16) has no backticks, but the other rows have them (`| Test cost per file (one at a time) | \`node scripts/test-cost.mjs\` (options: …) |`). The root rule "Add it here (and to `.claude/settings.json` `permissions.allow`)" asks for an allow rule. — Write the command in backticks. Add an owner-by-hand step for `Bash(node apps/test-worker/bench.mjs*)` in `.claude/settings.json`, or say why a hand-run row with `"run": false` needs none.
- [Browser test] The pill line `, speed 40 s` shows only for a live worker: polled in the last 2 min (`workers-view.js:95-96`). The row goes to `not seen` after 60 s. — Say: check the pill and the row within 60 s of the curl poll, or send the poll again before each width.
- [Pill line order] `workerPill()` ends an off worker's line with `, off` (`workers-view.js:102`). Step 12 and Tests → View say the line "ends with `, speed 40 s`". — Name the order for an off worker with a score (for example `…, seen 3 s ago, speed 40 s, off`).
- [Size] `apps/test-worker/worker.mjs` is about 960 lines after #339. The 800-line rule is only in `apps/dashboard/AGENTS.md`, so this is no breach. But the measure code could go into `bench.mjs` (a `makeWorkerBench()` helper) to keep the worker file from growing. This is optional.

### Edge cases the plan should address

- A dashboard restart or a `SIGKILL` of a test dashboard during a measure. The detached workload group outlives the parent (see blocking item 3).
- A worker of another test file that spawns `worker.mjs` (warm folders, `--gh-login`). Every spawned worker in a test needs `--bench off`.
- No worker port, but off names in the switch file. The This Mac line must not claim a measure that never comes.
- A `quiet()` false read in the middle of a run. Stop the run at once, so it does not slow the real test that just started.
- `speedAt` in the future in a poll. `speedOf()` accepts it (contract: whole ≥ 0), but `readScore()` refuses `at` more than 60 s ahead. The drawer would then show `measured 0 s ago` for a worker whose clock is ahead. Use one rule in both places, or name the difference.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (Context line 20 and the Reference implementation are stale after #339; `warm-folders.test.mjs` is missing)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `routes-test-workers.test.mjs:548` and `warm-folders.test.mjs:628` are not listed
- [x] Wiring & registration matches the code (declared, exported, imported, registered): `lineNow` and `machineCores` are exported by `core/test-line.mjs:18,74`; `lineTickets` and `DEFAULT_STALE_MS` by the check-slot template (`:646`, `:165`); `test/features.test.mjs` checks only imports into features, so `here-speed.mjs` → `apps/test-worker/bench.mjs` is allowed
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the poll's bad `speed` and the `GET /api/workers` fields are covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up token of zeros, example names)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (group stop by PID)
- [ ] Tests for logic changes respected (the tests exist; two existing tests break or start the real workload; two new tests are flaky or cannot check their claim)
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, settings.json:38 and auto-pipeline.sh:81; no deny rule matches; no bare test runner)

```
Update the plan at .plans/20261216-100659-worker-speed-score.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add apps/test-worker/test/warm-folders.test.mjs to Affected files and step 5: pass --bench off to the spawned worker at line 628 (its 30 s wait for the first done fails while the real workload runs). Reword step 5 to "every spawn(process.execPath, [WORKER, …]) in apps/test-worker/test/". Add "node .claude/scripts/check-slot.mjs one apps/test-worker/test/warm-folders.test.mjs" to How to verify. (evidence: apps/test-worker/test/warm-folders.test.mjs:628-631)
2. Add apps/dashboard/features/test-line/watcher-branch-suite.test.mjs to Affected files and a step: write a fresh test-speed.json into its central folder next to workers.json, so its real test dashboard with a worker port never starts the real workload. Fix decision line 30 and the Harness constraints line to match. (evidence: watcher-branch-suite.test.mjs:104-108; watcher-helpers.mjs:244-246; teardown.mjs:64-67)
3. Fix decision line 32: a dashboard restart does not call close() (routes.mjs:204 "Only tests call it"; server.mjs has no SIGTERM handler), so makeHereSpeed().stop() never runs and the detached workload group outlives the dashboard. Either add a run file with the group PID and its start time that makeHereSpeed() checks at build and stops by PID (with a test), or state the real bound (the current run ends by itself) and drop the restart claim. Update step 9 and docs step 14. (evidence: apps/dashboard/features/test-workers/routes.mjs:204, 346-351)

SHOULD FIX:
1. Step 11: add speed: null to the deep-equal of the off worker in routes-test-workers.test.mjs. (evidence: routes-test-workers.test.mjs:548)
2. Tests → Worker, first case: write the fake measure result as { ok: true, score: { v: 1, ms: 40000, runs: [...], at } }. (evidence: plan line 161 vs step 2)
3. Context line 20 and the Reference implementation: #314 is merged (PR #339). Base step 4 on the current parseOptions() (--gh-login flag form), on makeWorker() with ghPath and folders, and on main() passing folders. The fake coordinator is in worker-helpers.mjs. (evidence: worker.mjs:119, 329-334, 934; worker-helpers.mjs:135)
4. Steps 4 and 9: import measure of bench.mjs under another name (for example benchMeasure); `measure = measure` as a destructuring default throws a TDZ ReferenceError.
5. Step 10: call here?.stop() after `await started` in close(). (evidence: routes.mjs:346-351)
6. Step 10: give here: null when no worker port runs, so the This Mac line does not show "not measured yet" on a dashboard that never measures; add a routes test. (evidence: book.mjs:471-472)
7. Step 2: abort the running workload on the first false quiet() read; assert it in the bench test.
8. Tests → Bench: abort or limit the pid fixture only after its pid file exists (poll up to 5 s); use limitMs 2000 for the limit case.
9. Tests → Here speed, last case: expose the group PID through a test hook, or drop "no workload process left".
10. Step 11: say "every test whose workers.json has a bind and whose ready resolves" (also fakeStart tests). (evidence: routes-test-workers.test.mjs:132, 190)
11. Step 16: put the command in backticks as the other rows do; add an owner-by-hand allow rule Bash(node apps/test-worker/bench.mjs*) or say why none is needed.
12. Browser test: check the pill and the row within 60 s of the curl poll, or poll again before each width. (evidence: workers-view.js:78, 95-96)
13. Step 12: name the order of ", speed 40 s" and ", off" in a pill line of an off worker. (evidence: workers-view.js:102)

ADD THESE EDGE CASES:
- A dashboard restart or a SIGKILL of a test dashboard during a measure.
- Every spawned worker.mjs in any test file needs --bench off.
- No worker port but off names in the switch file: no This Mac line.
- A false quiet() read in the middle of a run stops the run at once.
- speedAt in the future: one rule in speedOf() and readScore(), or name the difference.

Do not change anything the validation did not flag.
```
