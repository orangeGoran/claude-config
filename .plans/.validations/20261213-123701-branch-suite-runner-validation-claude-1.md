**Validation round:** 1

## Plan validation: 20261213-123701-branch-suite-runner.md

**Verdict:** NEEDS REWORK

Most claims hold. These exist as the plan states: every CTX key it names (`server.mjs:508-517`), `lineNow(env, cores)` and the ticket `suite` field (`core/test-line.mjs:74`, `check-slot.mjs:615`), `envMs(name, def, max)` (`core/env.mjs:7`), `childRunner()`, `ensureWorktree()` and `updateState()` in `sprint-merge.mjs`, `fleet.tick(projects)` (`watcher.mjs:449`), `stack.installCmd`, `manifest` and `lockfiles` (`.claude/bootstrap.json:95-97`), `envFor(h, p, q, extra)` and `unregister()` (`watcher-helpers.mjs:75,147`), and the allow rules for the How to verify commands (`.claude/settings.json:25,38`). Six problems would still give broken tests, wrong results or a crashed dashboard (see Blocking issues).

### Blocking issues

- [Discrepancy / How to verify] The plan names `test/features.test.mjs` (Affected files line 98, Step 12, How to verify line 206). That file does not exist. `KNOWN_USES` lives in `apps/dashboard/test/features.test.mjs:133` (`ls` of `/test/features.test.mjs` gives "No such file"). Why it breaks: the first How to verify command passes a missing file to `node --test`, so it fails even when the work is right. Step 12 also edits a file that is not there. Fix: use `apps/dashboard/test/features.test.mjs` in all three places. The key `'features/test-line/watcher-branch-suite.test.mjs': ['watcher']` has the right form (compare `features.test.mjs:173-174`).

- [Edge case / wrong data] Step 7 says "Save `startedAt` and `tip` first". The state then holds the new tip with the result of the old run. `dueBranch()` (Step 2) gives null for `last.tip === tip` with any result except `stopped`. Example: the last run was green, the dashboard restarts during the next run (`npm run restart` runs after each dashboard merge), or the root lock is busy after the start write. The untested tip then shows as `green`, and it never runs again until the tip changes. Evidence: plan Step 7 and Step 2. Compare `sprint-merge.mjs` `oneMerge()`, which saves only `day` first, and that is safe there because the day is the retry key. Fix: at the start, write `{ tip, startedAt, result: 'stopped', reason: 'the run did not end' }` (or `result: null` plus a `running` mark that `dueBranch` treats as stopped). Read `prev` for `noteChange()` before that write. Do the start write only after `ensureSuiteTree()` returned ready, not busy.

- [Edge case / crash] Step 10 calls `try { ctx.suiteNow().suiteTick(projects); } catch …` with no `await`. But `suiteTick` reads the tips with `gitRaw` (async, Step 4), so it returns a promise. A rejection skips the `catch`. The server has no `unhandledRejection` handler (grep of `server.mjs` and `core/` finds none), so Node ends the real dashboard process. Fix: say that `suiteTick` and `runNow` never reject (one catch around the whole body that logs a fixed text with `redact`). Await `suiteTick` in `watchTick()`, and keep only the job itself not awaited. Add a unit test: a `gitRaw` that throws leaves the tick resolved.

- [Edge case / race] One job per dashboard: `suiteTick` checks `running`, then awaits `ls-remote`, then starts a job. `runNow` can start a job inside that await, so two jobs run at once. Evidence: plan Step 8 ("returns at once while a job runs" … "reads the tips and starts the first branch"). Compare the busy maps of `sprint-merge.mjs`, which are checked and set with no await between ("checked and set with no await between", the `mergeBusy` comment). Fix: check `running` again right before the start, and set it in the same synchronous step. Add a unit test: `runNow` during a slow tip read of `suiteTick` gives one job and one queued job.

- [Edge case / wrong data] The install step skips the install when the key equals `last.installKey` (Step 6). When the suite worktree was missing and Step 5 made it again (the owner or `git worktree prune` removed it), `node_modules` is gone but the key is the same. The suite then fails, and the owner gets a false red notification. Evidence: plan Step 5 and Step 6. Fix: when `ensureSuiteTree()` made a new worktree, run the install regardless of the key. Add that case to the install unit test.

- [Tests / cannot pass] The end-to-end test (Tests, End-to-end) makes a new commit on the bare repo's `main` and expects "one tick → `red`". But Step 4 reads the tips at most once every 5 min (`LOOK_MS`), so the second tick still sees the old tip, and the test fails. Fix: read `LOOK_MS` with `envMs('DASH_SUITE_LOOK_MS', 300000, …)` and set it to `0` in the test, or let the test use `POST /api/suite/run`, which reads the tip with no wait (Step 8). Add the env row to the docs if you add the value.

- [Wiring / wrong scope check] `runNow` and `POST /api/suite/run` check `ownsWatcher()`. That is true also when no live process holds the lock (`watcher.mjs:512-516`: `s.gone || s.stale`), for example in a dashboard with `DASH_WATCH_MS=0`. But `updateState()` writes only with `holdsLock()` (Step 3, a mirror of `sprint-merge.mjs` `updateState`). Such a dashboard starts a 2-hour suite and then drops its result. Fix: check `ctx.holdsLock()` in `runNow`, as `sprintMergeNow` does (`features/sprints/routes.mjs:728`: "this dashboard does not run the watcher"), and keep 409 for false.

- [Page / feature hidden] Step 11 draws the Branch suites table "after the line table in `renderTestLine()`". But `renderTestLine()` returns early when the line is empty (`drawer.js:61-65`, "The line is empty.") and when `/api/test-line` fails (`drawer.js:56`). The line is empty most of the time, so the owner would almost never see the branch rows (Goal, example step 5). Fix: draw the Branch suites section on every path, including the empty-line path and the error path. Add a page test case with an empty line and one red branch.

### Non-blocking concerns

- [Follow the existing pattern] `longSprints(group, cache)` already exists, is in CTX, and is used by `watcher-conditions.mjs:215` and `contracts-jump/routes.mjs:99` (`features/sprints/routes.mjs:132-134`, `server.mjs:511`). It includes proposed sprints and sprints with errors (`active: false`), so it cannot tell paused from proposed. That makes a new helper reasonable, but the plan does not mention `longSprints` or say why it adds `longBranches`. `features/sprints/routes.mjs` has 776 lines (`wc -l`), so the addition takes it close to the ~800 limit. Suggestion: name `longSprints` and the reason for the new helper, and pass the watcher `cache`.
- [Breaking changes] `apps/dashboard/test/routes-watcher.test.mjs:14-19` checks that `WATCHER_NEEDS` equals every `ctx.<key>` read in `watcher.mjs`. It still passes when `suiteNow` goes into both, but the Breaking changes section does not list it.
- [Testability] `testLineRoutes(ctx)` builds `branchSuite(ctx, {})` inside itself (Step 9). The route test "a good body → 202 and `runNow` was called" then cannot see the call. Suggestion: `testLineRoutes(ctx, { suite } = {})`, or a fake runner through the ctx. Also, `branchesOf` must call `ctx.sprintsNow()` lazily: `features` is assigned only after `featureRoutes()` returns (`server.mjs:530`), so a call during the build throws.
- [Page test harness] The drawer test fakes one `fetch` that gives the same answer for every URL (`dashboard-test-line.test.mjs:62-63`). With a second fetch (`/api/suite`), the harness must answer by URL. Say this in the Tests section.
- [Test servers] Several test servers run the real watcher timer with `DASH_TEST_TICK: ''`, for example `watcher-tick.test.mjs:73` (`tk-qoff`, a pipeline project). There the step is on by default and reads `ls-remote` of test repos. Suggestion: put `DASH_BRANCH_SUITE: '0'` into `envFor()` of `watcher-helpers.mjs` (a test turns it on through `extra`), and keep the default-off rule as a second guard.
- [Teardown] `stopServer()` does not stop detached children (`test/teardown.mjs:29-31`), and the suite child is detached (Step 3). The end-to-end test must wait until `GET /api/suite` shows `running: false` before `stop()`, or it leaves a live `check-slot` child that writes into a folder it then removes. Use `tickServer()` (`watcher-helpers.mjs:728`) for an own HOME, and remove folders with `RM_RETRY`.
- [Tests can pass for the wrong reason] "A second server with `DASH_TEST_TICK=1` and no `DASH_BRANCH_SUITE` → no run after a tick": the job is not awaited by the tick, so a read right after the tick shows no result even when the step is on. With the same HOME as the first server, it also does not hold the watcher lock. Fix: own HOME (`tickServer`), then `quiet()` and a check that `<worktrees>/suite-main` does not exist (the "did not happen" rule of `apps/dashboard/AGENTS.md`).
- [Restart] After `npm run restart`, the detached suite child keeps running with no timeout killer. Its result is lost, and its `full` ticket holds the line. Suggestion: save the child PID in the state, as `noteChild()` in `sprint-merge.mjs` does. On the first tick, a live PID counts as running, and a dead one counts as `stopped`. Whether launchd stops the detached group on a restart is not verified here.
- [Parser] `failedFiles` uses `^test at …` with no leading space. Nested tests in the node spec summary can be indented, and the path can be absolute (the worktree path then shows in the notification). Suggestion: `^\s*test at`, and make the path relative to `wt`. The real Node 24 reporter output was not checked in this review (running a test runner is outside the review limits). `suiteCounts` reads only the last `ℹ` block, so a sharded full run (`[check-slot] shard i/n` lines) counts one shard.
- [Flaky check] `check-slot.mjs one` runs `stack.commands.testScoped` (`check-slot.mjs:160-161`). When it is empty, check-slot exits with an error, and the flaky check would give `red`. Suggestion: on that case, give `red` with the reason "no scoped test command", or skip the flaky check.
- [Worktree list] A detached `suite-*` worktree is not filtered by `refreshWorktrees()` (`routes/worktrees.mjs:84-87` filters only `auto/*`, plan run folders and the PR update dir). So each pipeline project gets a `wt.suite-main` item in the dashboard. Say whether that is wanted, or filter it.
- [Worktree reuse] A run that the 2 h timeout killed can leave `index.lock` in the suite worktree. Every later `checkout -f` then gives `stopped`. `runScript()` names that case (`sprint-merge.mjs`, the "left index.lock" text). Mirror it.
- [Install] `gitIn` has a 120 s timeout (`routes/worktrees.mjs:125-129`). `submodule update --init --recursive` of a big repo can take longer. `INSTALL_PREWARM_CMD` of `auto-pipeline.sh:74` is not mirrored. Say why, or mirror it.
- [Contract gaps] `POST /api/suite/run` has no code for a project with no pipeline (404?) or for the step being off (`DASH_BRANCH_SUITE=0`). Step 9's needs list leaves out `canNotify`, which the Wiring table lists.
- [File size] `routes-sprints.test.mjs` has 1143 lines (`wc -l`). The plan adds to it without a split or an open item (the ~800 line rule of `apps/dashboard/AGENTS.md`).
- [UI] `#testLineBtn` is inside the ⋯ menu (`dashboard-test-line.test.mjs:107`), so its red mark shows only when the menu is open. Suggestion: also mark the ⋯ button.

### Edge cases the plan should address

- The dashboard restarts during a run — the tip must not count as tested, and the orphan child must be found again.
- `runNow` during a slow tip read of `suiteTick` — one job only, no double start.
- The suite worktree was removed and made again — the install runs although the key is the same.
- The test line is empty — the Branch suites section still draws.
- Two ticks within 5 min after a new commit in the end-to-end test — the tip read must be shortened for the test.
- A dashboard with the watcher off that answers `ownsWatcher()` true — no run whose result cannot be saved.
- `testScoped` empty in a project — the flaky check does not turn a failure into a wrong `red` reason.
- A left `index.lock` in the suite worktree after a timeout kill.
- A test server that runs the real watcher timer (`DASH_TEST_TICK: ''`) with pipeline projects.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (`test/features.test.mjs` is wrong)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) (`routes-watcher.test.mjs` is missing)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (409 is there; the end-to-end test cannot pass as written)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (allow rules exist; the first command names a missing file)

```
Update the plan at .plans/20261213-123701-branch-suite-runner.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace test/features.test.mjs with apps/dashboard/test/features.test.mjs in Affected files, Step 12 and the first How to verify command (evidence: apps/dashboard/test/features.test.mjs:133; /test/features.test.mjs does not exist).
2. Change the start write of runJob: write { tip, startedAt, result: 'stopped', reason: 'the run did not end' } only after ensureSuiteTree() is ready (not busy), and read prev for noteChange() before it, so a restart or a busy lock never marks an untested tip with the old result (evidence: plan Step 7 and the dueBranch rule of Step 2).
3. Make suiteTick and runNow never reject (one catch that logs a fixed redacted text), await suiteTick in watchTick() and keep only the job not awaited; add a unit test with a throwing gitRaw (evidence: watcher.mjs:449 pattern; no unhandledRejection handler in server.mjs).
4. Check and set the running job again right before the start with no await between, so runNow during a tip read of suiteTick cannot start a second job; add a unit test for that race (evidence: plan Step 8; the mergeBusy rule of sprint-merge.mjs).
5. Run the install when ensureSuiteTree() made a new worktree, whatever installKey says; add the case to the install unit test (evidence: plan Steps 5 and 6).
6. Make the end-to-end red case possible: read LOOK_MS with envMs('DASH_SUITE_LOOK_MS', 300000, …) and set it to 0 in the test (plus a docs env row), or use POST /api/suite/run for the second run (evidence: plan Step 4 and the End-to-end test).
7. Check ctx.holdsLock() (not ownsWatcher()) in runNow and POST /api/suite/run, as sprintMergeNow does, so a dashboard that cannot save the result never starts a run (evidence: features/sprints/routes.mjs:728; watcher.mjs:512-516).
8. Draw the Branch suites section on every path of renderTestLine(), including the empty line and the error answer, and add a page test with an empty line and one red branch (evidence: features/test-line/drawer.js:56 and 61-65).

SHOULD FIX:
1. Name the existing longSprints(group, cache) and say why longBranches is new (it cannot tell paused from proposed); pass the watcher cache (evidence: features/sprints/routes.mjs:132-134).
2. List apps/dashboard/test/routes-watcher.test.mjs under Breaking changes (evidence: routes-watcher.test.mjs:14-19).
3. Let testLineRoutes take an injected suite (testLineRoutes(ctx, { suite } = {})) so the route test can see runNow; call ctx.sprintsNow() lazily (evidence: server.mjs:530).
4. Say that the drawer test's fake fetch answers by URL (evidence: dashboard-test-line.test.mjs:62-63).
5. Add DASH_BRANCH_SUITE: '0' to envFor() of watcher-helpers.mjs, so servers with DASH_TEST_TICK '' stay off (evidence: watcher-tick.test.mjs:73).
6. In the end-to-end test, use tickServer() for an own HOME, wait for running: false before stop() (detached children survive stopServer), check "no run" with quiet() and the missing suite-main folder, and remove folders with RM_RETRY (evidence: test/teardown.mjs:29-31; watcher-helpers.mjs:728).
7. Save the suite child PID in the state (as noteChild() in sprint-merge.mjs) so a restart finds a live run or marks a dead one stopped.
8. Use ^\s*test at in failedFiles, make the paths relative to the worktree, and say how suiteCounts handles shards.
9. Handle an empty stack.commands.testScoped in the flaky check (evidence: check-slot.mjs:160-161).
10. Say whether wt.suite-* items show in the dashboard worktree list, or filter them in refreshWorktrees() (evidence: routes/worktrees.mjs:84-87).
11. Give a fixed reason for a left index.lock in the suite worktree, as runScript() does in sprint-merge.mjs.
12. Name the codes of POST /api/suite/run for a project with no pipeline and for the step off; add canNotify to the Step 9 needs list or drop it from the Wiring table.
13. Split routes-sprints.test.mjs (1143 lines) or name the split as an open item.

ADD THESE EDGE CASES:
- A dashboard restart during a run.
- runNow during a slow tip read of suiteTick.
- A suite worktree that was removed and made again (install).
- An empty test line with a red branch in the drawer.
- A dashboard with the watcher off that answers ownsWatcher() true.
- An empty testScoped command in the flaky check.
- A left index.lock after a timeout kill.
- A test server with the real watcher timer and pipeline projects.

Do not change anything the validation did not flag.
```
