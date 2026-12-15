# Plan: a branch suite that a free test worker can take starts beside a suite that waits for local cores

- **Base**: main
- **Parent**: .plans/20261213-231135-test-workers-parent.md
- **Tickets**: orangeGoran/claude-config#319
- **Sprint**: test-workers
- **Waits for**: claude-config PR #318 merged
- **Waits for**: claude-config plan 20261213-224917-suite-culprit-ticket merged
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

A due branch suite of a project with test workers (`testWorkers: true`) starts when a test worker is free, also while the suite of another project waits for the cores of this Mac. Then its part can spill to the worker. The rule "one local full suite at a time" stays for the projects that can only run on this Mac. This serves the parent's goal: test runs that would wait in this Mac's test line run on the other computers.

Example (made-up names; the real case is in #319): the branch suite of `acme-web` `develop` (no test workers) waits in the test line with 11 tickets ahead, 12 of 12 cores in use. The suite of `acme-api` `main` (`testWorkers: true`) is due, and the Mac worker `mini-test` (budget 6) has no job. Today nothing starts. After this plan the next watcher tick starts `acme-api` `main`: its `check-slot.mjs full` part waits in the line, offers itself to the dashboard, and runs on `mini-test`. The `acme-web` suite keeps its place in the line.

## Context

- Parent plan sections: Goal, Owner decisions ("Spillover for every run", 1A, 3A), Plans (this is plan 8). The trigger rule comes from `.plans/20261213-123700-batched-full-suite-parent.md`, decision 2A ("the test line has no full or end-to-end suite running or waiting").
- Root cause (read in `apps/dashboard/features/test-line/branch-suite.mjs`): `branchSuite()` keeps one `job` and one `queued` Run now request for all projects. `suiteTick()` returns while `job` is set, and while `lineBusy()` is true (any `full` or `e2e` ticket, waiting or running, of any project). A suite spills to a worker only inside `check-slot.mjs`, after its part waits in the line (`.claude/scripts/check-slot.mjs` header, "Test workers"). So a suite that never starts never spills. The `acme-web` job holds the one `job` slot for hours while it waits for cores, and its `full` ticket makes `lineBusy()` true, so both rules block the `acme-api` suite. (A part that runs on a worker is not in the line: `withdraw()` of `check-slot.mjs` deletes its ticket, so a remote run does not make `lineBusy()` true.)
- Decisions taken for this plan (the conductor's owner instruction: "decide the shape yourself; keep one local full suite at a time"):
  - **One job slot per project, and one waiting ▶ Run now request per project.** Reason: two projects do not share a worktree, state file or root lock, so their jobs can run at the same time; one job per project keeps the per-project state file with one `running` entry.
  - **Two kinds of start.** A *local* start keeps today's rule: no other local job runs, and (for the tick) `lineBusy()` is false. A *spill* start needs: the project has `testWorkers === true`, a free worker exists now (below), and no other spill job runs. A spill start ignores `lineBusy()` and the local job. Reason: the worker's cores are not this Mac's cores; the Mac keeps one local full suite at a time.
  - **A free worker** is a worker of the worker book (`book.workers()`) with `polling` true, or `seen` less than 60 s ago, with `held === 0` (no reserved, waiting or running job), and with `os` `darwin` or empty. Reason: a part of a suite with no shards needs all the cores of the worker (`book.offer()` holds min(need, budget)), so only an empty worker can take it; 60 s is the "seen" rule of plan 5 (#311), because the offer comes minutes after the start (setup, install) and a worker between two polls is not polling for a moment. Only a Mac counts, because a full part of a repo with a Mac-only test file goes only to a Mac (plan 3, #297), and claude-config has such files; a later plan can count Linux workers per project.
  - **At most one spill job at a time.** Reason: there is one worker today; two spill jobs would both wait for the same worker, and the second would wait in the local line. A later plan can count free workers.
  - **A spill job that does not get the worker stays in the local line.** When the worker is taken between the start and the offer, the part waits in the line like any run (the line keeps the core budget). Then two suites can wait in the line at the same time; this is accepted: the line still runs at most the budget of cores.
  - **The decision 2A trigger rule changes** to: "the test line has no full or end-to-end suite running or waiting, or the suite can go to a free test worker". Step 12 writes this into the batched-full-suite parent.
  - **Restart recovery stays global.** A leftover of an earlier dashboard with a live child still blocks every new job and ▶ Run now, as today. Reason: rare, and safe. A saved `running` entry of a project that has a job in `jobs` (this dashboard's own job) is never a leftover: every leftover check (`recover()`, `runNow()`, `mergeBackRun()`, `startWaiting()`) skips such a project. Reason: today the checks run only with no job in memory; with several jobs, the own job of another project would look like a leftover.
  - **One start guard for every start path.** `canStart(proj, tick)` (synchronous, no await) gives a kind or null: `holdsLock()` is true, no live leftover (the rule above), the project has no job, and `startKind()` gives a kind. The tick, `startWaiting()` (also from a job's `finally`), `runNow()` and `mergeBackRun()` all use it. Reason: a queued request must not start after the dashboard lost the watcher lock or while a leftover lives.
  - **The branch suite reads the workers through a new CTX key `workersNow`** (`() => features['test-workers']?.book`), because code of one feature does not import another feature (`apps/dashboard/AGENTS.md`). A server with no test-workers feature or no book gives no free worker.
  - **An older waiting request keeps its place.** A new ▶ Run now or merge-back request of a project whose request for another branch waits does not start before it, also when a slot is free; it gets the answers of today (409 for ▶ Run now, `{ wait: 'busy' }` for a merge-back). Reason: the existing `runNow()` checks the waiting request before it accepts another one.
  - **Known side effects (accepted):** a `local` job of a testWorkers project can still spill from the line; then the local slot stays taken while this Mac's cores are idle, until the job ends (safe, only slower). The tick now also reads tips while jobs run; the tip cache (`DASH_SUITE_LOOK_MS`) keeps this to one `ls-remote` per project every 5 minutes.
- Open decisions this plan does not take (listed in the parent's Open decisions): more than one spill job at a time; Linux workers for projects with no Mac-only file.

### Overlaps

- **#275 (PR #318, merge-back hold) and #276 (`.plans/20261213-224917-suite-culprit-ticket.md`, running).** Both change `branch-suite.mjs` around the one `job` and `queued` slot: #275 adds `mergeBackRun()` (it reads and sets `job` and `queued`, and `queued.sha`), #276 adds the `report` job and `catchUp()` (it claims the `job` slot). Both move the test harness into `branch-suite-helpers.mjs`. This plan waits for both (the two `Waits for` lines), so it changes the slot code once, after them, and adapts `mergeBackRun()`, `catchUp()` and the report job to the per-project slot (steps 6 and 8).
- **#296 (uncommitted changes), #311 (offer queue), #316 (lost first job).** They change `check-slot.mjs`, `check-slot-remote.mjs`, `book.mjs` and the worker. This plan changes none of those files: it only reads `book.workers()`. With #311 a part with no free worker waits in the dashboard queue, so a spill job whose worker got taken can still go to the worker later.
- **#297 (Linux PC).** It adds `os` checks to the book. This plan reads `os` from `book.workers()` and counts only Mac workers (decision above).
- **#314 (install and submodules).** After it, a project with an install step (for example a pnpm project) can turn `testWorkers` on and then gets spill starts too. No change here.
- **#298 (Shipyard view, `.plans/20261214-145138-test-workers-shipyard-view.md`).** It adds a per-worker off switch in its own file. This plan does not read that file: a switched-off worker can count as free, then the offer gets no worker and the part waits in the local line (safe). When #298 merged first and `book.workers()` gives an off mark, `freeWorkers()` also skips such a worker.

## Hard rules

- Restart after dashboard changes: the change is in `apps/dashboard/features/test-line/` and `server.mjs`; the run is in a worktree, so its report lists `npm run restart` under Open items.
- No npm dependencies: only Node built-ins; no new import outside the repo.
- Public repo: no private data: tests use made-up projects (`acme-web`, `acme-api`) and workers (`mini-test`); the doc example uses `acme-web`. The plan itself uses only made-up names; the real case is only linked (#319).
- Global rules affect every project: not touched (no root CLAUDE.md or `skills/` change).
- Never stop processes by name: not touched; the tests use fake runners and stop servers with `stopServer()`.
- Tests for logic changes: new cases in `apps/dashboard/features/test-line/branch-suite.test.mjs` and `routes-test-line.test.mjs`, and one server case in `watcher-branch-suite.test.mjs`.
- Docs: current state only: `docs/plans-dashboard.md` "Branch suites" describes the new rule in the present tense.

## Contracts

- `GET /api/suite` rows: unchanged fields; `running` and `queued` can now be true on rows of several projects at once.
- `POST /api/suite/run`: same codes (200 running, 200 queued, 202 started, 202 queued, 404, 409, 502). The 409 `another run waits` now means: another request of the same project waits.
- New CTX key `workersNow` (server context), read by the test-line feature.

## Reference implementation

- Closest existing pattern: the one-slot job model of `branchSuite()` in `apps/dashboard/features/test-line/branch-suite.mjs` (`startJob()`, `startQueued()`, `suiteTick()`, `runNow()`, `idle()`); the lazy CTX getters of `server.mjs` (`suiteNow: () => features['test-line'].suite`, `sprintsNow: () => features.sprints`).
- Files read end to end: `apps/dashboard/features/test-line/branch-suite.mjs`; read in part: `apps/dashboard/features/test-line/routes.mjs` (TEST_LINE_NEEDS, `testLineRoutes()`), `apps/dashboard/features/test-workers/book.mjs` (`makeBook()` doc, `offer()`, `workers()`), `apps/dashboard/features/test-workers/routes.mjs` (`testWorkersRoutes()` returns `book`), `apps/dashboard/features/index.mjs` (FEATURES order), `apps/dashboard/features/test-line/branch-suite.test.mjs` (`setup()`, the tick tests), `apps/dashboard/features/test-line/routes-test-line.test.mjs` (the needs tests), `docs/plans-dashboard.md` ("Branch suites"), PR #318 file list, `.plans/20261213-224917-suite-culprit-ticket.md` (steps 3–9, 13).
- Mirror:
  - `job` (one object) → `jobs` (a Map project → job); `queued` → `waiting` (a Map project → request); `current` → `currents` (a Set of promises).
  - `startJob(j, body)` → the same function with the per-project maps; its `finally` starts each waiting request that may start now (`startWaiting()`), in the order of `ctx.allProjects()`.
  - `suiteNow: () => features['test-line'].suite` → `workersNow: () => features['test-workers']?.book`.
- Deviations: the job gets a `kind` field (`local`, `spill` or `report`), because the start rule must count local and spill jobs apart.

## Affected files

- `apps/dashboard/features/test-line/branch-suite.mjs` — modified: per-project job and waiting maps, the local and spill start rules, freeWorker(), the adapted mergeBackRun(), catchUp() and report job, idle() over all jobs, view() per project
- `apps/dashboard/features/test-line/branch-suite-core.mjs` — modified: new pure startKind() and freeWorkers()
- `apps/dashboard/features/test-line/branch-suite-core.test.mjs` — modified: tests of startKind() and freeWorkers()
- `apps/dashboard/features/test-line/routes.mjs` — modified: workersNow in TEST_LINE_NEEDS and in the doc comment
- `apps/dashboard/features/test-line/branch-suite-helpers.mjs` — modified: a workersNow fake, testWorkers per project and a second project option in setup()
- `apps/dashboard/features/test-line/branch-suite.test.mjs` — modified: the per-project and spill cases; the one-job case keeps its meaning for local jobs
- `apps/dashboard/features/test-line/branch-suite-merge-back.test.mjs` — modified: one merge-back case with the per-project slot (file made by #275)
- `apps/dashboard/features/test-line/branch-suite-culprit.test.mjs` — run only: its cases must pass with the per-project slot (file made by #276)
- `apps/dashboard/features/test-line/routes-test-line.test.mjs` — modified: workersNow in the full context and in the needs key list
- `apps/dashboard/features/test-line/watcher-branch-suite.test.mjs` — modified: one server case with a fake worker poll
- `apps/dashboard/server.mjs` — modified: the CTX key workersNow
- `docs/plans-dashboard.md` — modified: "Branch suites": When, ▶ Run now, the spill start
- `.plans/20261213-123700-batched-full-suite-parent.md` — modified: decision 2A gets the spill exception
- `.plans/20261213-231135-test-workers-parent.md` — modified: plan 8 is built (status line only, by the run's done step)
- `changelog.d/20261215-branch-suite-spill-slot.yaml` — new: the release note

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `workersNow` CTX key | `apps/dashboard/server.mjs` (CTX object, next to `suiteNow`) | the CTX object | `branchSuite(ctx)` reads `ctx.workersNow()` | `TEST_LINE_NEEDS` of `features/test-line/routes.mjs` (the server does not start when a needed key is missing) |
| `startKind`, `freeWorkers` | `features/test-line/branch-suite-core.mjs` | named exports | `branch-suite.mjs` (its import line of `branch-suite-core.mjs`), `branch-suite-core.test.mjs` | none |

The `test-workers` entry comes after `test-line` in FEATURES (`features/index.mjs`), so `workersNow` must be lazy: it reads `features['test-workers']` at call time, not at build time.

## Breaking changes

- `branchSuite()` internals only. Consumers of its returned object: `features/test-line/routes.mjs` (`view()`, `runNow()`), the watcher through `ctx.suiteNow()` (`suiteTick()`), and after #275 `features/sprints/merge-back.mjs` (`mergeBackRun()`, `holdText()`). The returned functions keep their names, arguments and answer shapes.
- `TEST_LINE_NEEDS` gets one key: every test that builds a full test-line context adds a `workersNow` fake (`routes-test-line.test.mjs`, `branch-suite-helpers.mjs`).

## Steps

1. In `apps/dashboard/features/test-line/branch-suite-core.mjs`, add `freeWorkers(list, now)` with a doc comment: from the `book.workers()` list (`[{ name, budget, os, polling, held, seen }]`), give the names of the workers with (`polling` true or `now − seen < 60000`), `held === 0` and `os` `darwin` or empty; a list that is not an array gives `[]`. Add `startKind({ testWorkers, free, localBusy, lineBusy, spillBusy, tick })` with a doc comment: gives `'local'` when no local job runs (`!localBusy`) and (`!tick` or `!lineBusy`); else `'spill'` when `testWorkers === true`, `free > 0` and `!spillBusy`; else `null`. (A spill-capable project takes the local start first when it is free, so a free Mac core is used before the worker; the part can still spill from the line.) Add the tests to `branch-suite-core.test.mjs`.
2. In `apps/dashboard/server.mjs`, add `workersNow: () => features['test-workers']?.book ?? null` to the CTX object next to `suiteNow`. In `apps/dashboard/features/test-line/routes.mjs`, add `'workersNow'` to `TEST_LINE_NEEDS` and name it in the doc comment of `testLineRoutes()`. In `routes-test-line.test.mjs`, add a `workersNow: () => null` fake to its full context and `'workersNow'` to the key list of the needs test.
3. In `branchSuite()` of `apps/dashboard/features/test-line/branch-suite.mjs`, replace `job` with `jobs` (Map project → `{ project, branch, sha, why, kind }`), `queued` with `waiting` (Map project → request) and `current` with `currents` (Set). Add `freeNow()`: `freeWorkers(ctx.workersNow()?.workers?.() ?? [], now()).length`, inside a try (a throw gives 0). Add `kindFor(proj, tick)`: `startKind()` with `testWorkers: proj.testWorkers`, `free: freeNow()`, `localBusy` (a job of kind `local` exists), `lineBusy: tick ? lineBusy() : false`, `spillBusy` (a job of kind `spill` exists), `tick`. Add `leftoverLive()`: true when a pipeline project with no entry in `jobs` has a saved `running` with `leftoverAlive()` or `setupFresh()` (the loop of `runNow()` today, with the skip of the own jobs). Add `canStart(proj, tick)` (synchronous): null when `!ctx.holdsLock()`, `leftoverLive()`, or `jobs.has(proj.name)`; else `kindFor(proj, tick)`. `startJob(j, body)` sets `jobs.set(j.project, j)` and adds the promise to `currents`; its `finally` deletes them (only when they are still its own) and calls `startWaiting()`. `startWaiting()` walks `waiting` in the order of `ctx.allProjects()`: for each project, `canStart(proj, false)`; a kind → delete the request, set `j.kind`, and start it as `startQueued()` does today (a fresh tip read; a request with a `sha` from #275 keeps it); null → the request stays. `idle()` waits while `currents` has a promise. Update the doc comment of `branchSuite()` (the job model and the example of the Goal with made-up names).
4. In the same file, `recover()`: its `if (job) return true` becomes "this project has an entry in `jobs` → skip this project" (its saved `running` is the own job's). It keeps its global block for a live leftover.
5. In the same file, `suiteTick()`: the order is `recover()`, `catchUp()` (from #276), then `startWaiting()` (before the `off()` check, so a ▶ Run now request also starts on a tick with `DASH_BRANCH_SUITE=0`), then the `off()` check. Drop the early `lineBusy()` return and the global `job` checks. Then for each pipeline project with no job, in order: read its due branch as today; `canStart(p, true)`; null → next project; a kind → claim with no await between (call `canStart(p, true)` again right before the claim) and `start({ …, kind })`. One tick can start one local and one spill job. When `catchUp()` started a report job, the tick returns before `startWaiting()` (step 6); the next tick runs it.
6. In the same file, the report job and `catchUp()` of #276: #276 marks the report job with `why: 'report'`; it also gets `kind: 'report'`, which counts as neither local nor spill. It claims only its project's slot (`jobs`), and `catchUp()` checks only that project's slot. #276's rule "one report job per tick, then the tick returns" stays: a tick that starts a report job starts no suite.
7. In the same file, `runNow(project, branch)`: keep the checks before the synchronous block. In the block: this project's job runs this branch → 200 running; this project's request waits for this branch → 200 queued; a request of this project for another branch waits → 409 `another run waits: try again when it starts` (the older request keeps its place, also when a slot is free); `leftoverLive()` and the project has no job → 409 `a suite of an earlier dashboard still runs`; `canStart(proj, false)` gives a kind → start (202 started); else `waiting.set(project, { project, branch })` (202 queued). A report job of #276 counts as a job of another branch (as its plan says).
8. In the same file, `mergeBackRun()` of #275: the same order with the project's job and request (`jobs.get(project)`, `waiting.get(project)`). A job of kind `report` is not "this branch runs" (today #275 answers `{ wait: 'runs' }` for a same-branch job with `sha == null`, and the #276 report job has `sha: null`, so the merge-back would wait on a job that runs no suite): the request queues in `waiting`. A waiting request of another branch → `{ wait: 'busy' }` before any start (the older request keeps its place). Its leftover loop becomes `leftoverLive()`; it starts only when `canStart(proj, false)` gives a kind; else it queues (`{ wait: 'queued' }`), or gives `{ wait: 'lock' }` or `{ wait: 'leftover' }` as today. Before this step, read the merged `mergeBackRun()`, `catchUp()`, the report job, `view()` and `branch-suite-helpers.mjs` on `main` again: this plan was written before #275 and #276 merged. When their shape differs from steps 6–9 in a way that changes a rule of this plan (not only a name), stop and write the difference under Open items of the run report; a name difference follows the merged code.
9. In the same file, `view()`: `running` is true when `jobs.get(p.name)` runs this branch (not a report job) or the saved `running` names it; `queued` when `waiting.get(p.name)` names it. #275's extra rows (the branch of the job or the waiting request when it is not in the tip list) and its `mergeBack` field read `jobs.get(p.name)` and `waiting.get(p.name)`, and skip a report job. Read the line count of `branch-suite.mjs` with the Read tool; over about 800 lines → move the slot code (`jobs`, `waiting`, `currents`, `startJob()`, `startQueued()`, `startWaiting()`, `kindFor()`, `canStart()`, `leftoverLive()`) into a new `features/test-line/suite-slots.mjs` that exports `suiteSlots({ ctx, now, log, lineBusy, leftoverAlive, setupFresh, loadState, projOf, tipsOf, runJob })` and gives those functions and maps; `startQueued()` lives inside it, so there is no closure loop (same feature; `suite-slots.mjs` does not import `branch-suite.mjs`, so there is no import cycle), and list that file in the report.
10. In `apps/dashboard/features/test-line/branch-suite-helpers.mjs` (made by #275/#276), add to `setup()`: an option `workers` (a list for the fake `workersNow()` book, default `[]`; an option that makes `workers()` throw), an option `testWorkers` (a Set of project names that get `testWorkers: true`), and keep the `projects` option. Add the unit tests of the Tests section to `branch-suite.test.mjs`. Run `branch-suite.test.mjs`, `branch-suite-merge-back.test.mjs` and `branch-suite-culprit.test.mjs` with the "Test (one file)" row.
11. In `apps/dashboard/features/test-line/watcher-branch-suite.test.mjs`, add the server case of the Tests section.
12. In `docs/plans-dashboard.md` "Branch suites": replace "It runs one branch at a time." with the per-project rule; in **When**, write the two kinds of start and the free-worker rule, and that a spill job that does not get the worker waits in the local line like any run; in **▶ Run now**, "one waiting place per project". In `.plans/20261213-123700-batched-full-suite-parent.md`, add to decision 2A: "Exception (plan 8 of the test-workers parent, #319): a suite of a project with test workers starts when a Mac test worker is free, also while a local suite waits; one local suite at a time stays."
13. Add the release note with `/changelog-entry` (`changelog.d/20261215-branch-suite-spill-slot.yaml`).

## Tests

### Unit tests

`branch-suite-core.test.mjs`:
- `freeWorkers()`: a polling worker with budget 6, held 0, os darwin is free; held 6 is not free; held 1 is not free; not polling but seen 30 s ago is free; seen 61 s ago and not polling is not free; os `linux` is not free; empty os is free; a non-array gives `[]`.
- `startKind()`: no local job and an empty line → `local`; tick with a busy line and testWorkers true, one free worker, no spill job → `spill`; the same with testWorkers false → `null`; free 0 → `null`; a spill job already runs → `null`; a ▶ Run now (`tick: false`) with a busy line and no local job → `local`.

`branch-suite.test.mjs` (fake runner; projects `acme-web` without test workers and `acme-api` with `testWorkers: true`):
- **The #319 case:** first start `acme-web` (a tick with `workers: []`; its full run waits on a gated answer) and add its child PID to `t.alive`. Then write a `full` ticket of state `wait` into the pool and make the fake book give worker `mini-test` (budget 6, held 0, polling, darwin). Call `t.s.suiteTick()` and wait with `until()` (not `t.tick()`: it awaits `idle()` and hangs on the gated job). The `acme-api` full run starts (2 `full` runner calls, the second in the `acme-api` worktree), and the saved `running` of `acme-web` is still the job's entry, not `stopped` (proves the `recover()` skip of step 4). Without the feature (one global slot) nothing would start.
- **A spill job does not take the local slot:** an `acme-api` spill job runs (gated; the line is empty, as its part is with the worker) and `acme-web` is due → one tick starts `acme-web` as `local`.
- The same with no free worker (held 6, or os `linux`, or seen 2 minutes ago and not polling): the tick starts nothing for `acme-api`.
- The same with `acme-api` without `testWorkers`: nothing starts (one local suite at a time).
- A spill job of `acme-api` runs (gated) and `acme-other` (also testWorkers) is due: nothing starts (one spill job).
- The existing case "a full or e2e suite in the test line holds the job" keeps passing for a project without test workers.
- The existing case "one job at a time" keeps passing for two branches of one project.
- ▶ Run now: `acme-web` runs locally; ▶ Run now of `acme-api` with a free worker → 202 started; with no free worker → 202 queued, and when the `acme-web` job ends the waiting `acme-api` run starts. A second ▶ Run now of another `acme-api` branch while one waits → 409. **The older request keeps its place:** an `acme-api` request for `main` waits, a worker becomes free before the next tick, and ▶ Run now of `acme-api` `sprint/lang-demo` → 409, and the next tick starts `main`.
- `view()`: rows of both projects have `running: true` at the same time.
- `idle()` resolves only after both jobs end.
- A `workersNow()` that throws gives no spill start and the tick does not reject.
- **Own job is no leftover:** `acme-web` runs (gated) and its PID is in `t.alive`; ▶ Run now of `acme-api` with a free worker → 202 started (not 409). The same while the `acme-web` job is still in phase `setup` (a gated git call, fresh `startedAt`) → 202 started.
- **A real leftover still blocks:** a saved `running` of `acme-other` with a live PID and no job in this dashboard → the tick starts nothing, and ▶ Run now of `acme-api` → 409 `a suite of an earlier dashboard still runs`.
- **Lock loss:** an `acme-api` request waits; the `acme-web` job ends after `setLock(false)` → the request stays (`view()` row `queued: true`, no `acme-api` runner call).
- **Leftover at a job end:** an `acme-api` request waits; a live leftover of `acme-other` appears; the `acme-web` job ends → the request stays.
- **Waiting request with the suite off:** with `DASH_BRANCH_SUITE=0`, a waiting `acme-api` request starts on the next tick after the `acme-web` job ends (and no due branch starts).
- **Report job (#276):** a report job of `acme-web` runs; a due `acme-api` branch with a free worker does not start in the same tick (one report job per tick), and starts on the next tick.

`branch-suite-merge-back.test.mjs` (#275): the existing cases pass with the per-project slot. New cases: a merge-back run of `acme-api` while `acme-web` runs locally (its child PID in `t.alive`) and a worker is free → `{ wait: 'runs' }` and a second `full` runner call; a merge-back of `acme-web` `main` while a report job of `acme-web` `main` runs → `{ wait: 'queued' }`, and the suite runs after the report job; a merge-back of `acme-api` while a request of another `acme-api` branch waits → `{ wait: 'busy' }`.

`branch-suite-culprit.test.mjs` (#276): the existing cases pass unchanged.

`routes-test-line.test.mjs`: the needs test names `workersNow`; a context without it gives `test-line needs workersNow`.

### End-to-end tests

The project has no HTTP end-to-end suite ("Test (end to end)" is not available). `watcher-branch-suite.test.mjs` (a real test server with `DASH_BRANCH_SUITE=1`, `DASH_TEST_TICK=1` and its own `CHECK_SLOT_DIR` folder): two registered made-up repos, both made by a `suiteWorld()` variant whose `.claude/bootstrap.json` has no `commands.test` (so a started run ends `skipped` at once and makes no offer to the worker); one gets `testWorkers: true`. Before `tickServer()`, the test writes `<tmp>/<prefix>-home/.claude/pipeline-dashboard/workers.json` (`CENTRAL` is `<HOME>/.claude/pipeline-dashboard`; the test-workers feature reads the file once at start) with `bind: '127.0.0.1'`, a port from `freePort()` and a 64-hex made-up token (`bindOk()` accepts loopback, as `routes-test-workers.test.mjs` does), and passes `CHECK_SLOT_DIR` in the extra env. A waiting `full` ticket of the test process in that pool folder makes the line busy. First one asked tick with no poll: nothing starts. Then a fake worker poll (`GET /worker/next?name=mini-test&budget=6&os=darwin` with `Authorization: Bearer <token>`, held open with an `AbortController`) makes a free worker, and one more asked tick runs; the test waits with `until()` until `GET /api/suite` shows the testWorkers repo's `main` with result `skipped`, and then checks that the other repo's `main` has no result. The `finally` aborts the poll, removes the fake ticket, unregisters both repos and stops the server with `stopServer()`.

### Harness constraints

- The server test cannot run a real suite on a worker: its repos have no Test (full) command, so a started run ends `skipped`; the spill itself is covered by the check-slot and book tests of plan 1. This test proves only that the job starts while the line is busy.

### AI output

None.

## Browser test

None — no page change: the drawer table already shows `running` and `queued` per row.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite-core.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite-merge-back.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite-culprit.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/routes-test-line.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/watcher-branch-suite.test.mjs
grep -n "workersNow" apps/dashboard/server.mjs
grep -n "workersNow" apps/dashboard/features/test-line/routes.mjs
node .claude/scripts/check-slot.mjs full
```
