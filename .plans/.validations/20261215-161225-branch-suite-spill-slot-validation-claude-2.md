**Validation round:** 2

## Plan validation: 20261215-161225-branch-suite-spill-slot.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-1 fixes hold up. `canStart()` / `leftoverLive()` are sound on all four start paths (tick, `startWaiting()`, `runNow()`, `mergeBackRun()`), the references are correct, and the server test can be built (loopback worker port, token, held poll, own pool). Nothing blocks. What is left: one cross-plan gap (a #276 report job looks like "this branch runs" to #275's `mergeBackRun()`), two test gaps (the tick path's "own job is no leftover" rule is never proven, and no test shows that a spill job does not block a local start), and an order detail in the server test (`workers.json` must exist before the server starts).

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / cross-plan] A #276 report job matches #275's "this branch runs" check in `mergeBackRun()`. — #275 on `origin/auto/20261213-224917-merge-back-suite-hold`, `branch-suite.mjs` `mergeBackRun()`: `if (same(job) && (job.sha === tip || job.sha == null)) { job.mergeBack = mark; return { wait: 'runs' }; }`. The report job of `.plans/20261213-224917-suite-culprit-ticket.md:183` is `{ project, branch, sha: null, why: 'report' }`. So a merge-back during a report job of the same branch marks the report job and answers `runs`. The report job body is `reportJob()`, not `runJob()`, so `tellMergeBack()` never runs, no suite runs, and the merge-back waits until its next walk. #276 does not know about #275 (no "merge" or "#275" in its plan). Step 7 already says that runNow treats a report job as a job of another branch. Step 8 does not say this for `mergeBackRun()`. — In step 8, add: `jobs.get(project)` of kind `report` is not "this branch runs" (the request queues in `waiting`). Add one test to `branch-suite-merge-back.test.mjs`.
- [Tests] The tick path's "own job is no leftover" rule (step 4, `recover()` skips a project that has a job) is never proven. — The fake runner of `branch-suite-helpers.mjs` (`run`: `onSpawn(++pid)`) does not add the PID to `alive`. So in the #319 case (Tests, first bullet), the gated `acme-web` job's saved `running` has a dead PID in phase `full`. If the skip is missing, `recover()` (`branch-suite.mjs:470-486` on main) does not block. It saves `stopped` over the live own job's `running` and the test still passes. The "Own job is no leftover" bullet covers only ▶ Run now. — In the #319 case, add the `acme-web` child PID to `t.alive` and assert: (a) the `acme-api` run starts, and (b) the saved `running` of `acme-web` is still the job's entry, not `stopped`. Do the same in the new merge-back case of step 10. That case goes through `leftoverLive()` with a dead PID, so it cannot see a missing skip either.
- [Tests] No test shows that a spill job does not count as a local job. — Step 1's `startKind()` counts `localBusy` and `spillBusy` apart, but every planned case starts the local job first. — Add: an `acme-api` spill job runs (gated; its part is with the worker, so the line is empty), and `acme-web` is due → one tick starts `acme-web` as `local`. This would fail if `localBusy` counted every job.
- [Tests / server test] `workers.json` must be written before the server starts. — `testWorkersRoutes()` reads `<CENTRAL>/workers.json` once at build (`features/test-workers/routes.mjs:120`). `tickServer()` (`features/watcher/watcher-helpers.mjs:728-736`) makes the HOME and starts the server in the same call, and makes only `<home>/.claude`. `CENTRAL` is `<HOME>/.claude/pipeline-dashboard` (`server.mjs:64`). — In the End-to-end tests section, write: make `<tmp>/<prefix>-home/.claude/pipeline-dashboard/workers.json` (`bind: '127.0.0.1'`, a `port` from `freePort()`, and a 64-hex test token, or read the token back after the start) before `tickServer()`, and pass `CHECK_SLOT_DIR` in its `extra` env. Also say that the poll sends `Authorization: Bearer <token>` (`worker-port.mjs:12-18`) and that the check uses `until()` after the asked tick (the job does not end inside the tick).
- [Tests / server test] The server test checks only the positive case. — With the poll and the busy line, only the testWorkers repo starts. A version of the code that ignores `free` passes it too. — Optional: one tick before the poll opens, then assert that nothing starts. Then open the poll and tick again.
- [Tests] In the #319 unit case, the order of starts is open. — When both projects are due and the worker is free on the first tick, the same tick starts `acme-web` (local) and `acme-api` (spill). That is correct, but it is not the #319 case. — Start `acme-web` first (▶ Run now, or a tick with `workers: []`), then write the waiting `full` ticket and make the fake worker free, then tick. Use `t.s.suiteTick()` plus `until()`, not `t.tick()`: `t.tick()` awaits `s.idle()` and hangs on the gated job.
- [Discrepancy] Step 9 does not name #275's extra `view()` rows. — #275's `view()` has `for (const x of [job, queued]) if (x && x.project === p.name && !names.includes(x.branch)) names.push(x.branch);` and the `mergeBack` field (from `mine(job, b)` / `mine(queued, b)`). Step 8's "read the merged code first" covers it only in a general way. — In step 9, name both: use `jobs.get(p.name)` and `waiting.get(p.name)`, and skip a report job for the extra row and for `mergeBack`.
- [Reference] The `suite-slots.mjs` shape in step 9 has a closure loop. — The slot functions need `startQueued`, and `startQueued` needs `startJob` from the slots (`branch-suite.mjs:454-463`). `startJob` also needs `log`. — Pass `runJob`, `tipsOf`, `projOf` and `log` into `suiteSlots()` and keep `startQueued` inside it, or pass a late-bound `(q) => startQueued(q)`.
- [Ambiguity] Step 5 says the tick runs `recover()`, `catchUp()`, then `startWaiting()`. #276 step 8 says that a tick that starts a report job "returns". — Say whether `startWaiting()` still runs after a report-job start. It is safe either way: the report job holds only its own project's slot.
- [Design note] A `local`-kind job of a testWorkers project can still spill from the line. Then `localBusy` stays true while this Mac's cores are idle, until the job ends. This is safe and only slower; it is worth one line in Context or the docs.
- [Context] "Open decisions this plan does not take: more than one spill job at a time …" points to the parent's "Open decisions". That list (`.plans/20261213-231135-test-workers-parent.md:41-47`) does not name it. — Either add it to the parent's open decisions in step 12, or say "(new open decision)".

### Edge cases the plan should address

- A merge-back during a report job of the same branch (above): it must queue, not answer `runs`.
- A saved `running` that the final write could not clear (#275's "failed final write" test) for a project with no job: the next tick's `recover()` saves `stopped`. This is the same as today; one test line would confirm that the per-project skip does not change it.
- A tick that runs while two jobs run: the tip reads now run on ticks during a job (today the tick returns at once). The cache (`DASH_SUITE_LOOK_MS`) limits this to one `ls-remote` per project every 5 minutes. Say this in Context, so a reviewer does not see it as a regression.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`branchSuite()`, `startJob()`, `startQueued()`, `recover()`, `lineBusy()`, `runNow()`, `view()`, `idle()` at `branch-suite.mjs:93-578`; `book.workers()` shape at `book.mjs:51,207-213`; `features['test-workers']` = `{ routes, book, close, started }` through `featureRoutes()` at `features/index.mjs:53-55`; FEATURES order at `features/index.mjs:44-45`; `suiteNow` at `server.mjs:525`; `testWorkers` on the project at `routes/registry.mjs:50`; "It runs one branch at a time." at `docs/plans-dashboard.md:237`; decision 2A at `.plans/20261213-123700-batched-full-suite-parent.md:18`; the `plan <slug> merged` Waits-for form at `core/watch.mjs:7`)
- [x] Reference implementation mirrored, deviations justified (the `kind` field)
- [x] Breaking changes for changed symbols listed (consumer search done: `watcher.mjs:483`, `routes.mjs`, #275 `merge-back.mjs`; `TEST_LINE_NEEDS` only in `routes-test-line.test.mjs` and the helpers)
- [x] Wiring & registration matches the code (lazy CTX getter; `TEST_LINE_NEEDS`; core exports)
- [x] Scope stays inside the goal; no open decision is taken silently (the 2A change is recorded in both parents)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the existing `/api/suite/run` codes keep their tests; the gaps above are in the internal rules)
- [x] Restart after dashboard changes respected (Hard rules: listed under Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up names only)
- [x] Global rules affect every project respected (not touched)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in `.claude/settings.json` allow; no deny rule matches; no bare test runner)

```
Update the plan at .plans/20261215-161225-branch-suite-spill-slot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In step 8, state that a job of kind 'report' in jobs.get(project) is not "this branch runs" for mergeBackRun(): the request queues in waiting (today #275 answers { wait: 'runs' } for a same-branch job with sha == null, and the #276 report job has sha: null, so the merge-back would wait on a job that runs no suite). Add one case to branch-suite-merge-back.test.mjs. (evidence: #275 branch-suite.mjs mergeBackRun() "same(job) && (job.sha === tip || job.sha == null)"; .plans/20261213-224917-suite-culprit-ticket.md:183)
2. In the #319 unit case and in the new merge-back case, add the acme-web child PID to t.alive, and assert that the acme-api run starts and that the saved running of acme-web is not overwritten with stopped. This proves the "own job is no leftover" skip of recover() and leftoverLive() on the tick and merge-back paths. (evidence: branch-suite-helpers.mjs fake run "onSpawn(++pid)" adds no PID to alive; branch-suite.mjs:470-486)
3. Add a unit case: an acme-api spill job runs (gated, empty line) and acme-web is due → one tick starts acme-web as local. (evidence: step 1 startKind() localBusy/spillBusy; no planned case covers it)
4. In the End-to-end tests section, write workers.json at <tmp>/<prefix>-home/.claude/pipeline-dashboard/workers.json (bind 127.0.0.1, a port from freePort(), a 64-hex test token) before tickServer(), pass CHECK_SLOT_DIR in its extra env, send the poll with "Authorization: Bearer <token>", and wait for the result with until() after the asked tick. (evidence: features/test-workers/routes.mjs:120; features/watcher/watcher-helpers.mjs:728-736; server.mjs:64; features/test-workers/worker-port.mjs:12-18)
5. In the #319 unit case, start acme-web first (▶ Run now or a tick with workers: []), then write the waiting full ticket and make the fake worker free, then call t.s.suiteTick() and until() (t.tick() awaits idle() and hangs on the gated job). (evidence: branch-suite-helpers.mjs tick = suiteTick + idle)
6. In step 9, name #275's extra view() rows ([job, queued] branches not in names) and the mergeBack field: use jobs.get(p.name) and waiting.get(p.name), and skip a report job. (evidence: #275 branch-suite.mjs view())
7. In step 9, give suite-slots.mjs a shape with no closure loop: pass runJob, tipsOf, projOf and log, and keep startQueued inside it (or pass a late-bound startQueued). (evidence: branch-suite.mjs:441-463)
8. In step 5, say whether startWaiting() runs after catchUp() started a report job. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:183)
9. Fix the Context line "Open decisions this plan does not take": "more than one spill job at a time" is not in the parent's Open decisions; add it there in step 12 or mark it as new. (evidence: .plans/20261213-231135-test-workers-parent.md:41-47)

ADD THESE EDGE CASES:
- A merge-back during a report job of the same branch queues, it does not answer runs.
- A saved running that the final write could not clear, for a project with no job, is saved as stopped by the next tick (unchanged with the per-project skip).
- Ticks now read tips while jobs run (once per DASH_SUITE_LOOK_MS per project): state this in Context.
- Optional server-test negative step: no poll → a tick starts nothing; then the poll opens → the testWorkers repo starts.

Do not change anything the validation did not flag.
```
