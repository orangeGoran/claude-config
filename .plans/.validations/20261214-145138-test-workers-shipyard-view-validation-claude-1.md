**Validation round:** 1

## Plan validation: 20261214-145138-test-workers-shipyard-view.md

**Verdict:** APPROVE WITH CHANGES

Scope note: plan 1 (`.plans/20261213-231135-test-workers-coordinator.md`) is not merged. References to plan-1 symbols (`makeBook()`, `seen()`, `offer()`, `confirm()`, `workers()`, `testWorkersRoutes()`, `GET /api/workers`, the `testWorkers` key in `cleanEntry()`/`resolveProject()`, `TEST_WORKERS_NEEDS` with `CENTRAL`) were checked against plan 1's Contracts, Steps 6–9 and Wiring table. They match. Everything else was checked against the current tree.

### Blocking issues

- [Edge case / wrong data] A run whose parts all run on workers (the "remote-only" run) is drawn wrong or not drawn at all. — `apps/dashboard/features/test-line/drawer.js:236-239` (`lineHtml()` returns "The line is empty." when `!l.tickets?.length && !l.runs.length`, before any picker filter); `drawer.js:162-166` (`stateText()` gives `waits, needs 1 core` for any run with `running: 0`, and `r.need ?? 1` for a missing `need`); `drawer.js:253-257` (the hidden-runs line counts each run with `!r.running` as "waiting"). — Plan step 5 gives the remote-only run `running: 0, waiting: 0, cores: 0` and no `need`. Step 7 only says "before the picker filter". The result: (a) when the local line has no ticket and a part runs on `mini`, the drawer says "The line is empty." and shows no row; (b) a remote-only row that is drawn has the State `waits, needs 1 core` followed by `1 of 1 part on mini`; (c) a hidden remote-only run reads as "1 waiting". None of the tests in the Tests section covers an empty local line with a remote job. — Fix: in step 7, run `withRemote()` before the empty-line check, and show "The line is empty." only when the local line and the remote jobs are both empty. Give a remote-only run its own State text (for example only `remoteText()`, `1 of 1 part on mini`) in place of `stateText()`. Leave remote-only runs out of the "waiting" count of the hidden-runs line. Add drawer tests for: no local ticket plus one remote job (the row is drawn, no "line is empty"); the State cell of a remote-only row has no `waits, needs`; a hidden remote-only run is not counted as waiting.

- [Discrepancy] The pill rule for an off worker that still polls and holds no job contradicts the Goal example. — Plan Goal step 5: after the part ends the pill shows "`8/10` only (an off worker with no job adds no cores)". Plan step 5: a worker is "live" when it "polled in the last 2 min or holds a job". `workerPill()` gives null only "with no live worker". — An off worker keeps its long poll (plan 1 Step 10: the worker loop polls again at once, and off only skips it in `offer()`). So by the step 5 rule it stays live, and the pill would show `8/10 · workers 0/0 (1 off)`, not `8/10`. The unit test "an off worker with no job adds no cores and counts in `off`" does not say whether the result is null. Step 7 has a second unclear point: "A failed workers read keeps the old pill text", but the test expects "`8/10` alone … with a failed workers read". — Fix: write one rule and use it everywhere. Proposal: an off worker with no job does not count as live, so `workerPill()` gives null when every live worker is off and has no job. Say in step 7 that a failed workers read paints the line part only (`8/10`). Add the exact `workerPill()` expectation for "only an off worker, polling, no job" → null.

### Non-blocking concerns

- [Breaking test] Step 11 "add the worker changes to `settingsDirty()`" can break an existing assertion that the plan does not list. — `apps/dashboard/test/budget-card.test.mjs:97` asserts `/\(!!line && budgetVal !== budgetSaved\) \|\| budgetBadInput\(\);/`. A new term appended after `budgetBadInput()` breaks this regex. — Put the worker term before the budget term (`… || workersDirty() || (!!line && budgetVal !== budgetSaved) || budgetBadInput();`), or list `budget-card.test.mjs` as modified in Affected files.

- [Discrepancy] Goal step 3 shows the row `claude-config suite-main-e4f5a6b · full · 1 of 1 part on mini`. That run is remote-only (its only part went to `mini`), and step 5 gives a remote-only run `slug: null`. The plan-1 offer body (`{ id, origin, sha, suite, part, parts, args, need }`) carries no root, so the job cannot name the worktree. — Correct the example to `claude-config · full · 1 of 1 part on mini`, or add the slug to the job and say where it comes from.

- [Harness / name clash] Step 9 puts the text of `workers-view.js` into the same `new Function` body as the cut-out `drawer.js` (`dashboard-test-line.test.mjs:50-53`). A top-level `const` in `workers-view.js` with the same name as one in `drawer.js` (`attr`, `plural`, `RESULT_CLASS`, `LINE_TITLE`, …) is a SyntaxError in that harness. `featurePageProblems()` (`routes/page.mjs:64-77`) checks only export names. — Add a rule to step 5: no top-level name of `workers-view.js` is also a top-level name in `drawer.js`. Its own wait-time helper gets a new name (not `waitText`).

- [Edge case] An off worker that never polled has `os: null, budget: null` (step 2). The drawer's Cores cell (`held/budget`) and the card's `held/budget` would show `0/null`. — Show `–` for a null budget or OS. Add it to the `workersHtml()` and `workersCardHtml()` tests.

- [Edge case] Feature off or old server: `getJson()` (`drawer.js:54-56`) gives the JSON of any status, so a 404 from `GET /api/workers` gives `{ error: 'not found' }`, not null. — Say in step 5 that `workersHtml()`/`workerPill()`/`withRemote()` treat an answer without `Array.isArray(w.workers)` as failed, and test the `{ error }` answer. In `openSettings()`, use the `r.ok ? r.json() : null` form, as the other reads at `features/settings/panel.js:200-204` do.

- [Browser test / allow rule] The fake worker and the offer are `curl` calls. The only curl allow rule is `Bash(curl -s -o /dev/null -w *)` (`.claude/scripts/auto-pipeline.sh:81`). The test dashboard rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` matches only when `DASH_PORT=` comes first, before `HOME=`/`CHECK_SLOT_DIR=`. — Write the commands in those forms: `DASH_PORT=<port> HOME=<tmp> CHECK_SLOT_DIR=<tmp> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`, and `curl -s -o /dev/null -w '%{http_code}' …` for each worker or offer call, with the long poll in the background.

- [Browser test setup] Some setup is missing. Per plan 1, an offer reaches only a worker with a live long poll (plan 1 Step 6), and a running job with no beat for 30 s becomes `lost`. The project match also needs a real git origin for `acme-web` (plan 1 Step 8, `git remote get-url origin`). `pc` shows in the Settings card only after it has polled or is off (Contracts list rule), so it cannot be turned off in the card before its first poll. — Add to the Browser test: a temp repo `acme-web` with origin `https://github.com/example/acme-web.git`; the background poll is live while the offer and confirm go out; a beat every 10 s while the screenshots are taken; a `pc` poll before its switch.

- [Tests] Missing cases. Switch idempotency: `{"name":"mini","on":false}` twice gives one entry in the file. The 500 answer on a write error (for example a read-only temp `CENTRAL`). A reserved job that is not yet confirmed when its worker turns off still reaches the worker after `confirm()`: Contracts covers only `waiting`. A re-render of the Settings form (a project color change calls `render()`, `panel.js:292`) keeps the worker box state. The panel wiring test checks that `settingsDirty` reads the worker changes.

- [Tests] The 403 check for `POST /api/workers/switch` can be added with the existing `raw()` helper of the shared test dashboard, as `dashboard-test-line.test.mjs:32-33` does for `/api/test-budget`. The shared dashboard builds every `FEATURES` entry with a throwaway HOME, so the route is there and `CENTRAL` is temporary. That is a cheap answer to Harness constraint 2.

- [Edge case] `withRemote()` must not change `l.runs` in place. `renderTestLine()` passes the same `l` to `paintPill()`, whose title reads `r.place` (`drawer.js:216`). Say "gives a new list" in step 5.

- [Parallel plans] `.plans/20261214-145213-test-workers-uncommitted-changes.md` also waits for plan 1. It changes the same `book.mjs` (`seen()`, `offer()`), `routes.mjs` and their tests. Neither plan names the other, so expect a merge conflict in `offer()` (off skip vs patch caps filter). This is no blocker (shared files may run in parallel and use `/merge-parent`), but one line in Context would help the second run.

- [Docs] `docs/roadmap.md:44` says "plans 2 to 4 are not written yet", but plan 4 (this plan) is now written. Step 13 updates the line only when the run ends. Optional: update the roadmap line now, together with the parent plan edit.

- [Icons] The plan adds no emoji to the page, and the 🧪/⚙ marks appear only in the plan text. That is OK. The Settings card at 390 px touch has no CSS step (`.pcard` checkbox labels, `min-height:44px` under `pointer: coarse`, as `.tl-runnow` at `test-line.css:21`). Consider adding that to step 8.

### Edge cases the plan should address

- The local line is empty and one part runs on a worker. Without a fix, the drawer says "The line is empty." while `mini` runs a part.
- An off worker keeps polling with no job. The pill must give one defined answer.
- `GET /api/workers` answers 404 `{ error }` (feature removed, or old server during a restart). The drawer, pill and card must treat it as a failed read.
- The same switch POST twice (idempotency), and a write error (500).
- A worker turns off between `offer()` (reserved) and `confirm()`.
- An off name that never polled (`budget: null`, `os: null`) in the drawer and the card.
- The Settings form re-renders (color, remove, add) while worker boxes have unsaved changes.
- Pid reuse: a remote job of an old wrapper pid joins a new local run with the same pid. Low risk, because jobs end in 10 min, but a check of `project` equality in `withRemote()` would stop it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (drawer.js 260 lines, `lineHtml`/`suiteHtml`/`paintPill`/`pollPill`/`renderTestLine`, `lineRuns()`, `budgetCardHtml`/`budgetChange`/`saveBudget`, `openSettings()`, `data-upd`, `_hasPipeline`, `featurePageProblems()`, `DRAWER_CODE`, `stopServer()`, 5 s / 10 s timers; plan-1 symbols per plan 1's text)
- [x] Reference implementation mirrored, deviations justified (workers-view.js split justified)
- [x] Breaking changes for changed symbols listed (consumer search done; `GET /api/workers` has no consumer on main; see the `budget-card.test.mjs:97` regex note)
- [x] Wiring & registration matches the code (the `page` list adds `workers-view.js` so `/features/test-line/workers-view.js` is served, `featurePageRoutes()` at `routes/page.mjs:102-118`; the switch row goes through `featureRoutes()`/`routeProblems()`, `server.mjs:676-680`; `page/js/` files are served without a list)
- [x] Scope stays inside the goal; no open decision is taken silently (Mac-only mark, uncommitted runs and the worker service are left open)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (403 of the switch only by reference; 404/500/idempotency missing)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the answer shape is fixed in Contracts)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38` and `RUN_EXTRA_ALLOW`; every named test file exists or is created by the plan; npm test covers `apps/dashboard/features/*/*.test.mjs`)

```
Update the plan at .plans/20261214-145138-test-workers-shipyard-view.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how a remote-only run is drawn. In step 7, run withRemote() before the "The line is empty." check of lineHtml(), and show that line only when the local line and the remote jobs are both empty. Give a remote-only row its own State text (remoteText() only, no "waits, needs 1 core" from stateText()). Do not count remote-only runs as "waiting" in the hidden-runs line. Add drawer tests: no local ticket plus one remote job draws the row; the State cell of a remote-only row has no "waits, needs"; a hidden remote-only run is not counted as waiting. (evidence: apps/dashboard/features/test-line/drawer.js:236-239, 162-166, 253-257)
2. Make the pill rule agree with Goal step 5. An off worker keeps polling, so under the step 5 "live" rule the pill would show "workers 0/0 (1 off)", not "8/10". Choose one rule (proposal: an off worker with no job is not live, so workerPill() gives null), write it in step 5, and add the unit test "only an off, polling worker with no job -> null". In step 7, replace "keeps the old pill text" with "paints the line part only (8/10)". (evidence: plan Goal step 5 vs step 5; plan 1 Step 10, the worker polls again at once)

SHOULD FIX:
1. Put the worker term of settingsDirty() before "(!!line && budgetVal !== budgetSaved)", or list apps/dashboard/test/budget-card.test.mjs as modified: its regex requires "budgetBadInput();" at the end. (evidence: apps/dashboard/test/budget-card.test.mjs:97)
2. Correct Goal step 3: a remote-only run has slug null (the plan-1 offer has no root), so its row reads "claude-config · full · 1 of 1 part on mini". (evidence: plan step 5 withRemote shape; plan 1 Contracts offer body)
3. In step 5, require that no top-level name of workers-view.js is also a top-level name of drawer.js (attr, plural, waitText, ...), because DRAWER_CODE puts both texts into one function body. (evidence: apps/dashboard/features/test-line/dashboard-test-line.test.mjs:50-53)
4. Show "–" for a null budget or OS (an off worker that never polled) in workersHtml() and workersCardHtml(), and test it. (evidence: plan step 2)
5. Treat a GET /api/workers answer without an array "workers" (for example 404 { error }) as a failed read in the drawer, the pill and the card. Use the r.ok form in openSettings(). (evidence: drawer.js:54-56; features/settings/panel.js:200-204)
6. In the Browser test, write the test dashboard command with DASH_PORT= first, and each curl as "curl -s -o /dev/null -w '%{http_code}' ...", so they match the run allow rules. (evidence: .claude/scripts/auto-pipeline.sh:81)
7. In the Browser test, add the missing setup: a temp git repo acme-web with origin https://github.com/example/acme-web.git; the background long poll is live during the offer and the confirm; a beat every 10 s while the screenshots are taken (else the job becomes lost in 30 s); a poll of pc before its switch. (evidence: plan 1 Steps 6 and 8)
8. Add tests: the same switch POST twice gives one entry; a write error gives 500 { error: 'test workers error' }; a reserved, not yet confirmed job of a worker that turns off still reaches it after confirm(); a Settings re-render keeps the unsaved worker boxes; the panel wiring test checks that settingsDirty reads the worker changes; a 403 cross-site check of POST /api/workers/switch with raw() in the shared server test. (evidence: dashboard-test-line.test.mjs:32-33; panel.js:292)

ADD THESE EDGE CASES:
- The local line is empty and a part runs on a worker.
- GET /api/workers answers 404 { error } during a restart or with the feature removed.
- A worker turns off between offer() (reserved) and confirm().
- withRemote() gives a new list and does not change l.runs (paintPill reads r.place).
- The parallel plan .plans/20261214-145213-test-workers-uncommitted-changes.md changes the same book.mjs offer()/seen() and routes.mjs: name it in Context.

Do not change anything the validation did not flag.
```
