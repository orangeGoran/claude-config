# Plan: The page gets the last state at once

- **Base**: main
- **Parent**: `.plans/20261225-203042-fast-dashboard-state-parent.md`
- **Tickets**: #514
- **Sprint**: fast-dashboard
- **Lane**: full (R1 size: 12 files, limit 4)

## Goal

The plan list, the group view (checklist) and the Groups page do not wait for a state build when the server has a recent one. The page gets the last finished build at once, and the server makes a new one in the background. The build gives other requests a turn while it runs. This is plan 1 of the parent plan. It does not make the build itself cheaper; plan 2 does that.

Example: the page asks for `/api/state?stale=1` at 10:00:05. The last build started at 10:00:00, so the server sends it in some milliseconds and starts a new build 50 ms later. The tick at 10:00:10 gets that new build. The owner clicks ⏸ Hold at 10:00:12: each request that the page sends after the answer to the click waits for a build that started after the change, so it has the hold.

## Context

- Parent plan sections: Measured, Plans item 1, Decisions.
- Root cause of the wait: `buildStateBody()` and `groupState()` in `apps/dashboard/routes/project-state.mjs` keep a build for `STATE_CACHE_MS` (1 s) and the page asks every 5 s, so almost each tick waits for a full build. `GET /api/ledger` makes a second build for its group. `refreshOnce()` in `apps/dashboard/page/js/shell/state-poll.js` calls `renderChecklist()` only after `/api/state` answered.
- Blocked event loop: `listPlans()` in `apps/dashboard/routes/project-runs.mjs` makes all archived rows in one synchronous `map`, the active rows read their plan and report files in one block, and all of them continue together when the shared `ps` read ends.
- `git` bursts: `refreshWorktrees()` in `apps/dashboard/routes/worktrees.mjs` starts two `git` processes for each worktree at the same time, and each project starts its own list.
- Decisions taken for this plan:
  - **Old answers only on request (`?stale=1`).** Only the page sends it. `dash ledger`, the conductor, `restart.mjs`, `state-load.mjs` and the tests keep fresh answers, because they decide or check on the data.
  - **A click on the page always shows in the next request after its answer.** A request that is not a GET and has an `Origin` header comes from the page, and a request that the page sends after the answer to it gets no older build. A state request that was sent before the click, or while the action still runs, can still give and paint the state without it one time, as today; `refresh()` runs one request at a time and `ckGen` drops an older ledger answer, so an older answer never paints over a newer one. A browser sends `Origin` on each such request. A script does not: `check-slot-remote.mjs` posts test offers to the dashboard, and each of them would force the page to wait again. The native Allow / Deny of the Mac app and the Telegram buttons send no `Origin` header either: their effect shows in the state after the next background build, normally one or two ticks later.
  - **An old answer is at most 2 minutes old** (`DASH_STATE_STALE_MS`, default 120000). After a longer pause the page waits for a fresh build, as today. The value 0 turns old answers off. A visible page asks every 5 s, so its answer is normally about one tick old.
  - **`DASH_STATE_CACHE_MS=0` also turns old answers off**, so each test server that sets it keeps its exact answers.
  - **One build in the background at a time.** The old answer goes out first; the build starts 50 ms later, because its first part is synchronous and would hold back a body of some megabytes.
  - **An old ledger answer parses the full state text on each request.** That is some megabytes, but much less work than a second build, and each caller gets its own copy.
  - **A plan file that moves during the build.** An active plan file that is gone when its turn comes is left out (the archived list, read later, has it). An archived file that moves back in the middle of the loop shows its slug as the title for one build, as the code does today for a file it cannot read.
  - **The first Groups page request after a restart waits for one fresh build when a PR list is there**, as today: `freshLists()` learns only there which first PR lists exist. With no PR list the last build has nothing to correct, so it can go out as an old answer.
  - **The worktree list is read every 30 s** (today 15 s), with at most 4 `git` processes of the list at a time over all projects. A new worktree shows some seconds later.
- Open pipeline tickets: none of the open `from-pipeline` tickets has this cause (read with `gh issue list --label from-pipeline --state open` on 2026-12-25). Some report tests that fail under load (for example #505); this plan does not claim to fix them.
- Old data: none. The plan stores no data.
- Open decisions this plan does not take: None.

## Hard rules

- **Restart after dashboard changes.** The change touches the server and the page. The run report lists `after merge: npm run restart` under Open items.
- **No npm dependencies.** Only Node built-ins (`setImmediate`, `performance`).
- **Public repo: no private data.** Tests use made-up names (`acme`, `demo-group`). The plans name no client project.
- **Global rules affect every project.** Not touched: no change in the root `CLAUDE.md` or in `skills/`.
- **Never stop processes by name.** Tests stop their server with the helpers of `apps/dashboard/test/`.
- **Tests for logic changes.** See Tests.
- **Docs: current state only.** `docs/plans-dashboard.md`, `docs/roadmap.md` and `apps/dashboard/AGENTS.md` describe only the new state.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/state?stale=1` | GET | as today: local clients only, no other sites (`crossSiteReason()`), no rate limit |
| `/api/ledger?group=<group>&stale=1` | GET | the same |
| `/api/all-groups?stale=1` | GET | the same |

## Contracts

None. The three answers keep their shape. The optional query value `stale=1` is new. Its consumers are the three page files below.

## Reference implementation

- Closest existing pattern: the shared build in `apps/dashboard/routes/project-state.mjs` (`buildStateBody()`, `groupState()`, `stateGen`).
- Files read end to end: `apps/dashboard/routes/project-state.mjs`, `apps/dashboard/routes/worktrees.mjs`, `apps/dashboard/test/routes-project-state.test.mjs`, `apps/dashboard/test/routes-worktrees.test.mjs`, `apps/dashboard/test/dashboard-state.test.mjs`, `apps/dashboard/bin/state-load.mjs`, `apps/dashboard/features/epics/routes-all-groups.test.mjs`
- Mirror: `buildStateBody()` → `staleStateBody()`; `invalidateState()` → `needFreshState()`; the `setImmediate` turn in `apps/dashboard/features/chat/chat-search.mjs` → `timeSlices()`; `DASH_GATE_SLOW_MS` with `envMs()` → `DASH_STATE_STALE_MS`
- Deviations: the turn is taken by time (20 ms), not by a row count — a row costs from some microseconds to some milliseconds, so a count does not bound the blocked time.

## Affected files

- `apps/dashboard/core/pace.mjs` — new: timeSlices and limiter
- `apps/dashboard/core/router.mjs` — modified: staleOk
- `apps/dashboard/routes/project-state.mjs` — modified: the last build, staleStateBody, needFreshState, groupState with stale
- `apps/dashboard/routes/project-runs.mjs` — modified: turns in listPlans
- `apps/dashboard/routes/worktrees.mjs` — modified: the limit and the 30 s
- `apps/dashboard/server.mjs` — modified: the env value, CTX, the state row, the request rule, the help text
- `apps/dashboard/features/checklist/routes.mjs` — modified: ledgerState passes stale on
- `apps/dashboard/features/epics/routes.mjs` — modified: all groups with stale, the first PR lists
- `apps/dashboard/page/js/shell/state-poll.js` — modified: the request
- `apps/dashboard/features/checklist/panel.js` — modified: the request
- `apps/dashboard/features/epics/groups-page.js` — modified: the request
- `apps/dashboard/bin/state-load.mjs` — modified: the flag --stale
- `apps/dashboard/test/pace.test.mjs` — new
- `apps/dashboard/test/router.test.mjs` — modified
- `apps/dashboard/test/routes-project-state.test.mjs` — modified
- `apps/dashboard/test/routes-project-runs.test.mjs` — modified
- `apps/dashboard/test/routes-worktrees.test.mjs` — modified
- `apps/dashboard/test/dashboard-state.test.mjs` — modified
- `apps/dashboard/test/dashboard-page-layout.test.mjs` — modified: the state request of the page
- `apps/dashboard/features/checklist/routes-ledger.test.mjs` — modified
- `apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs` — modified
- `apps/dashboard/features/epics/routes-all-groups.test.mjs` — modified
- `apps/dashboard/features/epics/routes-epics.test.mjs` — modified
- `apps/dashboard/features/epics/groups-page.test.mjs` — modified
- `apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs` — modified: a comment
- `apps/dashboard/AGENTS.md` — modified: the rule of the shared build
- `docs/plans-dashboard.md` — modified: the two env rows, the ledger and the Groups page
- `docs/roadmap.md` — modified: the Page line and the parent plan line
- `changelog.d/20261225-page-gets-last-state.yaml` — new

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `timeSlices`, `limiter` | `apps/dashboard/core/pace.mjs` | named exports | `routes/project-runs.mjs`, `routes/worktrees.mjs` | none |
| `staleOk` | `apps/dashboard/core/router.mjs` | named export | `server.mjs`, `features/checklist/routes.mjs`, `features/epics/routes.mjs` | none |
| `STATE_STALE_MS` | `server.mjs` | `CTX` | `routes/project-state.mjs` | `CTX`, `PROJECT_STATE_NEEDS` |
| `staleStateBody`, `needFreshState` | `routes/project-state.mjs` | the object that `projectStateRoutes()` returns | `server.mjs`, `features/epics/routes.mjs` | the wrapper lines beside `invalidateState` in `server.mjs`, `CTX`, `EPICS_NEEDS` |

## Breaking changes

- `groupState(group)` gets an optional second argument. `GET /api/sprint` in `features/sprints/routes.mjs` calls it with one argument and stays fresh.
- `ledgerState(group)` gets an optional second argument. Its callers with one argument stay fresh.
- `EPICS_NEEDS` changes: `needFreshState` and `staleStateBody` come in, and `invalidateState` goes out (its only use there is `freshLists()`). `after-merge`, `launch`, `pause-all`, `stop-run` and the two action rows of `server.mjs` keep `invalidateState()`: a click on the page also gets `needFreshState()` from the request handler, and work without a click must not make the page wait. The fake contexts of `routes-epics.test.mjs` and `routes-all-groups.test.mjs` follow.
- `listPlans()` keeps its result and gets an optional second argument that only `fullState()` gives. It can now give the event loop free between two rows. Its callers all await it. An active plan file that moves away during the build no longer fails the whole build.

## Steps

1. Add `apps/dashboard/core/pace.mjs` with doc comments and two exports. `timeSlices(ms, now = () => performance.now())` gives an async function `turn()` for one sequential loop: it returns at once while less than `ms` passed since the slice started, else it waits for a `setImmediate` and starts the next slice. Its doc comment says that many callers at the same time do not work: all of them pass the check before the first one does its work. `limiter(n)` gives `run(fn)`: it runs at most `n` async functions at a time, starts the others in their order (with no timer, so a free place adds only microtasks), gives the result or the error of `fn`, and frees the place also after an error.
2. Add `apps/dashboard/test/pace.test.mjs` with the cases of Tests.
3. In `apps/dashboard/core/router.mjs` add `staleOk(url)`: true when the query of `url` has `stale=1`. Add its test to `apps/dashboard/test/router.test.mjs`.
4. In `apps/dashboard/routes/project-state.mjs` add `STATE_STALE_MS` to `PROJECT_STATE_NEEDS`, and keep the last finished build `lastState` as `{ n, gen, at, body }` (`gen` and `at` from the start of the build). `buildStateBody()` sets it at its end only when its `n` is higher than the kept one, and marks its own build as done.
5. In the same file add `freshFrom` and `needFreshState()`, which raises `stateGen` and sets `freshFrom` to it.
6. In the same file add a helper that gives `lastState` when it can go out as an old answer, else null: `STATE_CACHE_MS` is more than 0, `lastState` exists, its `gen` is `freshFrom` or higher, and it is less than `STATE_STALE_MS` old. Add `refreshSoon()`: it does nothing when a timer waits, when a build runs, or when `lastState` has the gen of now and is less than `STATE_CACHE_MS` old; else it sets an `unref()` timer of 50 ms. The timer checks the same conditions again when it fires (a fresh request can have started a build in between, also one that is older than `STATE_CACHE_MS` now) and only then calls `buildStateBody()`, and logs a failed build with `redact()` and the existing `logOnce()`.
7. In the same file add `staleStateBody()`: the usable last build with a call of `refreshSoon()`, else `buildStateBody()`. Give `groupState(group, { stale = false } = {})` the same rule: with `stale` and a usable last build it calls `refreshSoon()` and gives the projects of `group` from the parsed `lastState.body`; else it works as today. Return `staleStateBody` and `needFreshState`. Update the doc comments of `buildStateBody()` and `groupState()`.
8. In `apps/dashboard/server.mjs` add `STATE_STALE_MS = envMs('DASH_STATE_STALE_MS', 120000, 600000)` below `STATE_CACHE_MS`, the two wrapper lines, and the three `CTX` keys.
9. In `apps/dashboard/server.mjs` let the `/api/state` row call `staleStateBody()` when `staleOk(url)`, else `buildStateBody()`. In the request handler, call `needFreshState()` in place of `invalidateState()`, before and after the route, when the request is not a GET and has an `origin` header; without that header `invalidateState()` stays. Update the comment there. Add `DASH_STATE_STALE_MS` to the help text.
10. In `apps/dashboard/features/checklist/routes.mjs` give `ledgerState(group, { stale = false } = {})` the option, pass it to `groupState()`, and let the `/api/ledger` row set it from `staleOk(url)`.
11. In `apps/dashboard/features/epics/routes.mjs` let `answer()` pass `url` to its body, let `allGroupsBody(url)` use `staleStateBody()` when `staleOk(url)`, and let `freshLists()` call `needFreshState()`, so a build with no pull requests is never an old answer after a restart; update its doc comment. Update `EPICS_NEEDS` and the two fake contexts in `routes-epics.test.mjs` and `routes-all-groups.test.mjs` (the handler call there gets a `url`).
12. Change the three page requests: `/api/state?stale=1` in `state-poll.js`, `&stale=1` on the ledger request in `panel.js`, and `/api/all-groups?stale=1` in `groups-page.js`. Update the URL check in `groups-page.test.mjs`, and add one to `dashboard-page-checklist.test.mjs` and one to `dashboard-page-layout.test.mjs` (for `state-poll.js`).
13. In `apps/dashboard/routes/project-runs.mjs` make one `timeSlices(20)` per `listPlans()` call and build the active rows in two loops with one shared process read between them.
    - Split `pipelineLive()`: a synchronous `liveIn(lines, proj, slug)` holds its checks, and `pipelineLive()` is `liveIn(await processLines(), proj, slug)`, with the same result for its other callers.
    - First loop, `await turn()` before each file: the work before the live check (`planFacts()`, `branches`, `pipelineRunInfo()` or `genericRunInfo()`). A file that `planFacts()` cannot read and that is gone is skipped, and one that still exists throws as today.
    - Then, for a project with a pipeline and at least one active plan, one `await processLines()`. Make one copy of the launch entries for the rows (for each project kind): the `starting` entries from before the first loop, and over them all entries from directly after the process read. So a launcher that exits while the reports or the processes are read still shows as `starting` in this build, and a failed launch shows as failed. A launch that starts after the first copy and exits before the second one shows in the next build; the launch gate does not lose it, because its callers compare `lastStartAt` before a start.
    - Second loop, `await turn()` before each row, in the same order: for a pipeline project `liveIn()` with these lines and the token count of a live run (a project with no pipeline has `live` from `genericRunInfo()`), then `reportAt`, `markBlocked()` and the row object. The row and `markBlocked()` read this copy, not `launch.launches`: a launcher that exits while a row waits must not give a row with no run and no launch (the launch gate counts these rows) or a false "lost session".
14. In the same file turn the archived `map` into a `for` loop with `await turn()` before each row, which pushes the same row object. Keep the number of the pass (`const pass = ++projectPlans.indexPass`) and set `projectPlans.planBranches[proj.root]` only when no later pass of the same project has set it, so an older call that ends last does not put an old branch map back. Give `listPlans(proj, branches = {})` this map as an optional second argument that it fills, and let `fullState()` in `routes/project-state.mjs` pass its own object and filter the worktrees with it, not with the shared map: each build then agrees with its own rows. That was the last use of `projectPlansNow` in that file, so remove it there and from `PROJECT_STATE_NEEDS` (it stays in `CTX` for `routes/project-runs.mjs`). Change the fake `listPlans` of `routes-project-state.test.mjs` where a case needs a branch.
15. In `apps/dashboard/routes/worktrees.mjs` set `WT_TTL` to 30000 and make one `limiter(4)` per `worktreesRoutes()` call. `git worktree list` takes one place and gives it back before the worktrees start; then each worktree takes one place and runs its `log` and then its `status` in it. No call holds a place while it waits for another one. Correct the comment "it is cached for 15 s" in `apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs`; its waits stay, because its first read of the list comes after the new worktree is made.
16. In `apps/dashboard/bin/state-load.mjs` add the flag `--stale` to `load`: the state loops then ask for `/api/state?stale=1`. The result lines keep the name `/api/state`. Update the usage text.
17. Add the server and unit tests of Tests to the listed test files.
18. Update the docs: the `DASH_STATE_CACHE_MS` row and a new `DASH_STATE_STALE_MS` row, `stale=1` in the `GET /api/ledger` text and in the **Route** item of the Groups page, all in `docs/plans-dashboard.md`; the shared build sentence of the **Page** line in `docs/roadmap.md`, and "plan 1 is built" in its line of this parent plan.
19. In `apps/dashboard/AGENTS.md` change the rule about `buildStateBody()` and the first PR list to `needFreshState()`, and add one rule: an old state answer is only for the page (`staleOk(url)`), and a caller that decides on the state reads the fresh one.
20. Add `changelog.d/20261225-page-gets-last-state.yaml` with `/changelog-entry` (kind `performance`).

## Tests

### Unit tests

- `pace.test.mjs`, `timeSlices` with a made-up clock: no wait inside the slice; after 20 ms the caller waits for a `setImmediate`; a loop of three items of 25 ms gives the event loop free between each two items.
- `pace.test.mjs`, `limiter(2)`: five tasks never run more than two at a time, start in order, and give their results; a task that throws gives its error and frees its place.
- `router.test.mjs`, `staleOk`: true for `stale=1`; false for no value, `stale=0` and `stale=`.
- `routes-project-state.test.mjs`, with a fake context that counts the builds:
  - An old answer: after the cache time, `staleStateBody()` gives the first `n` at once while the next build is held open; after that build ends, the next call gives the new `n`.
  - Ten calls during one held build start no second build.
  - A plain `buildStateBody()` call between the old answer and the 50 ms timer, held open for longer than `STATE_CACHE_MS`: the timer starts no second build.
  - `invalidateState()` keeps the old answer; `needFreshState()` does not: the call waits for a build that started after it.
  - A build that started before `needFreshState()` and ends after it does not go out as an old answer.
  - A last build older than `STATE_STALE_MS`, `STATE_STALE_MS: 0` and `STATE_CACHE_MS: 0` each give a fresh build.
  - A failed background build keeps the old answer and logs one line with the fake key hidden.
  - `groupState('demo-group', { stale: true })` gives only the two projects of the group and starts no group build; without `stale` it builds.
- `routes-project-runs.test.mjs`: 20 archived plans whose `planSessions()` each use 5 ms of real work. A `setImmediate` counter goes up between the first and the last row. The same for 20 active plans, three times: with slow work before the live check (a slow `pipelineRunInfo()`; for a project with no pipeline a slow `parseReport()`, with a `runs.json` entry and a report file for each plan, or it never runs), in the live check (a slow `chat.chats.has()`) and after it. The rows and their order are the same as before, and the active rows cause one `ps` read.
- `routes-project-runs.test.mjs`: a launch entry that is removed while its row waits for its turn still shows in the row, and a resumed run whose launcher exits then does not show as a lost session; an active file that is deleted during the loop is left out and the other rows come; of two calls for one project, the older one ends last and the shared branch map of the newer one stays.
- `routes-project-runs.test.mjs`: a launcher whose entry goes away during the process read (a held fake `ps`) gives a row with `launch.state` `starting`; one that fails then gives `failed`.
- `routes-project-state.test.mjs`: two overlapping builds whose plans name different branches and that end in the reverse order: each answer filters its worktrees with the branches of its own rows, so no worktree shows two times.
- `routes-worktrees.test.mjs`: three projects with 10 worktrees each, refreshed at the same time, and a fake `gitRaw` that counts all calls: at most 4 run at a time, and each list has its 10 worktrees in the order of `git worktree list`.
- `routes-ledger.test.mjs`: `&stale=1` calls `groupState()` with `stale: true`, and a request without it with `stale: false`.
- `routes-all-groups.test.mjs`: with `stale=1` the route reads `staleStateBody()`, without it `buildStateBody()`; the first PR list calls `needFreshState()` one time.
- `groups-page.test.mjs`, `dashboard-page-checklist.test.mjs` and `dashboard-page-layout.test.mjs`: the page asks for the Groups page, the ledger and the state with `stale=1`.

### End-to-end tests

- `dashboard-state.test.mjs`, a real server with a slow fake `ps` (0.5 s) and `DASH_STATE_CACHE_MS=50`, in the pattern of the test "one build for requests that come together":
  - After a first build, a new plan file and a pause of 100 ms, `/api/state?stale=1` gives the first build number, without the new plan. A plain `/api/state` gives the new plan.
  - A `POST /api/meta` with an `Origin` header of the server, then `/api/state?stale=1`: the answer has the new status.
  - A plain `/api/state` for the build number, then at once a `POST /api/meta` with no `Origin` header and `/api/state?stale=1`: the answer has that build number, and later answers get the new status.
  - `/api/state?stale=1` with `Sec-Fetch-Site: cross-site` gives 403.
- `state-load.mjs load <port> 1 1 --stale --max-state-ms=60000 --max-usage-ms=60000` against a small HTTP server in the test that records each URL: it exits 0 and its state requests are `/api/state?stale=1`; without the flag they are `/api/state`. Start the script with `execFile` and await it, not with the synchronous `run()` helper, or the server in the same process cannot answer. `--stale=1` is the usage (exit 2).

### Harness constraints

The shared test servers set `DASH_STATE_CACHE_MS=0`, which turns old answers off, so the end-to-end cases start their own server. The background timer is `unref()`: a unit test that waits for it holds the process with its own timer, or uses the mock timers of `node:test`. A time under real load cannot be a test assertion; the owner measures it after the merge (How to verify).

### AI output

None.

## Browser test

- Routes: `/` (plan list), the group checklist (a click on a group in the side bar), `/groups`
- Siblings: the conductor dock, which paints from the same ledger answer
- Same in every place: None
- Widths: 1440 px and 390 px with touch, for the three screens. The layout does not change.
- Account and data: no sign-in. A test dashboard on a free port with a throwaway `DASH_CLAUDE_DIR`, one group with two made-up projects, and a slow fake `ps` (3 s), so that a build is visibly slow. The test script writes the fake `ps` with `writeFileSync(file, text, { mode: 0o755 })`, because a headless run has no allow rule for `chmod`. `DASH_PORT` is the first variable of the start command (the form of its allow rule). Before the first click or post, the script checks that each project root in `/api/state` is inside the test folder.
- What to compare: with the slow `ps`, open the group after the first build. The checklist shows without a wait of 3 s. Click ⏸ Hold on a plan: the hold shows after the next build and does not go away again at a later tick. Add a plan file on disk: it shows after about two ticks with no reload.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/pace.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/router.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/routes-project-state.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/routes-project-runs.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/routes-worktrees.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-state.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-page-layout.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/checklist/routes-ledger.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/checklist/dashboard-ledger.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/gate-live.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/epics/routes-all-groups.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/epics/routes-epics.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/epics/groups-page.test.mjs
```

After the merge, by the owner in the main checkout: `npm run restart`, open the page one time, then `node apps/dashboard/state-load.mjs load 4899 3 60 --stale --max-state-ms=60000 --max-usage-ms=60000`. It must print `OK` (all requests answered, with samples), and the median of `/api/state` must be below 300 ms. The maximum can be much higher than the median while other work of the server holds the event loop; plans 2 and 3 of the parent plan remove that work.
