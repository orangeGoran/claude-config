# Plan: The merge-back hold, with a force option

- **Base**: main
- **Parent**: `.plans/20261213-123700-batched-full-suite-parent.md`
- **Tickets**: orangegoran/claude-config#275
- **Sprint**: pipeline-diet-3b
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Item 3 of the parent plan (owner decision 5A): `dash merge-back` does not open the merge-back PR of a repo while the full unit suite of `sprint/<name>` of that repo is red, or has not run on the tip of `sprint/<name>`. A tip with no result starts its suite run at once (no 1-hour wait). The owner can force the merge-back anyway: `dash merge-back --force` or the **Force merge-back…** button of the ended sprint in the Sprint history of the checklist. The answer, the PR body and an event say `forced`.

Example: group `acme`, ended long sprint `lang-demo`, backend `acme-api`, tip `e4f5…` of `sprint/lang-demo`.

1. The conductor runs `dash merge-back acme lang-demo`. `suite/acme-api.json` has no entry for `sprint/lang-demo`. The answer is `acme-api: held: the full suite has not run on the tip of sprint/lang-demo: it runs now`, and the dashboard starts the suite of `sprint/lang-demo` of `acme-api` at once.
2. The run ends red (2 failed files). `acme-api` gets the event `sprint-suite`, and the group's conductor reads the line `14:20 acme-api sprint lang-demo: the full suite is red on the tip of sprint/lang-demo (2 failed files) (run merge-back)`. The conductor runs merge-back again: `acme-api: held: the full suite is red on sprint/lang-demo (2 failed files: test/a.test.mjs, test/b.test.mjs)`. The conductor tells the owner.
3. The owner runs `dash merge-back --force acme lang-demo` (or presses **Force merge-back…**). The answer is `acme-api: opened #31 (sprint/lang-demo → develop) <url> (forced: the full suite is red on sprint/lang-demo (2 failed files: …))`. The PR body has the line `Forced by the owner: the full suite is red on sprint/lang-demo (…).` `acme-api` gets the event `merge-back-forced`.
4. Without force, after a fix lands on `sprint/lang-demo` (a new tip), step 1 happens again for the new tip; a green result opens the PR as today.

## Context

- Parent plan sections: Goal, Owner decisions (5A, "The job shape is ready for other PCs"), Plans item 3. Plan 1 (#273, `.plans/done/20261213-123701-branch-suite-runner.md`) is merged: the result per branch is in `~/.claude/pipeline-dashboard/suite/<project>.json` (`branchSuite()` of `apps/dashboard/features/test-line/branch-suite.mjs`).
- Decisions taken for this plan: see "Decisions taken for the owner" below.
- Open decisions this plan does not take: Plan 4 (culprit search, ticket text). A server check of who calls `force` (option B of the force question) is new scope for a later plan.
- Repo facts that shape the plan (verified in this session):
  - `branchesOf()` in `branch-suite.mjs` gives the base branch and `sprint/<name>` of each long sprint that is active, or paused with no errors. `longSprints()` of `features/sprints/routes.mjs` gives only the long sprints that are not ended. Merge-back works only on an ended sprint (`mergeBack()` refuses another status). So `runNow()` answers 404 `not a suite branch` for the branch of an ended sprint, `startQueued()` drops a waiting run whose branch is not in the ls-remote list, and `view()` shows no row for it. The plan adds a merge-back path that does not go through `branchesOf()`.
  - `checks()` of `merge-back.mjs` runs under the root lock of the repo (`underLock()`). The suite job takes the same root lock in `ensureSuiteTree()` (`underRoot()`), and a busy root lock ends the job with no result. So the suite run starts after `underLock()` gives the lock back, in `oneRepo()`, as `openPr()` does today.
  - Merge-back writes no event today. `ctx.addEvents(<project>, [...])` writes the project's events.jsonl and queues the line for the group's conductor by `proj.group` (`tell()` of `features/sprints/sprint-merge.mjs`; plan 4 uses it the same way).
  - The existing merge-back server tests (`features/sprints/watcher-merge-back.test.mjs`) run with `DASH_BRANCH_SUITE: '0'` (`envFor()` of `features/watcher/watcher-helpers.mjs`).

## Decisions taken for the owner

- **The hold applies only when the branch suites are on** (`DASH_BRANCH_SUITE` is not `0`). Reason: an owner who turned the branch suites off gets no suite result, so a hold would never end. The existing merge-back tests keep their answers.
- **`skipped` (no Test (full) command or no check-slot.mjs in the repo) and `flaky` (all failed files passed alone) count as green.** Reason: `skipped` means the repo has no suite to wait for; `flaky` is the green-again rule of plan 1 (`noteChange()`).
- **A `stopped` result, a result of another tip, or no result starts a new run.** Reason: only a finished result of the exact tip proves the tip (5A: "has not run on its tip").
- **The suite check is the last check before the PR opens** (after the conflict, plan-move and contracts-pin holds). An open, merged or closed PR, `nothing to merge` and `skipped` repos never wait for the suite. Reason: the suite is the slowest check; a repo that another hold stops would start a run that a fix makes old.
- **One repo at a time.** The walk starts the suite only for the repo it stops at. Reason: the branch suites run one job at a time with one waiting slot; the walk order already serializes the repos.
- **A run that a merge-back waits for sends one `sprint-suite` event at each end**: green, flaky, red or skipped (the line ends `(run merge-back)`, and the conductor runs merge-back again), and also `stopped`, a busy root lock at the worktree setup and a failed state write (`result: 'stopped'` with the fixed reason; the line ends `(tell the owner)`, and the conductor does not run merge-back again). Reason: without an event the walk waits until somebody runs merge-back by hand; a `stopped` line that does not ask for a new run cannot loop through the conductor. "Waits for" means a job that the merge-back started or queued, and also an automatic or ▶ Run now job of the same branch and tip that was already running or waiting: `mergeBackRun()` marks that job (`job.mergeBack = { sprint }`), so its end sends the event once.
- **The event goes to the project, through `ctx.addEvents(proj, [...])`** (as plan 4, `.plans/20261213-224917-suite-culprit-ticket.md`, does for its `suite-red` event). Reason: `addEvents()` queues the line for the group's conductor by `proj.group`, so no `groupChatProj` key is needed, and both plans add the same single key to TEST_LINE_NEEDS.
- **A dashboard restart drops a running or waiting merge-back request** (the waiting slot lives in memory; a running job is saved as `stopped` by `recover()` with no event). The docs say so, and the existing conductor rule covers it: the conductor puts each held line into its owner message, and runs merge-back again when the owner says the cause is fixed (`After a held line, run it again when the owner says the cause is fixed`, intro Sprints rule). Reason: a saved queue is a change of plan 1's runner that this plan does not need.
- **The busy, lock and leftover holds end with `try again`**, so the existing conductor rule `After a try again line, run merge-back once more; if it still says so, run it at the next event` (`features/conductor/conductor.mjs`, intro Sprints rule) covers them. No event ends them: the job that holds the line is not one that the merge-back waits for. A waiting request of the same project and branch with an older sha gets the new sha (no `busy`).
- **`mergeBackRun()` is synchronous** (no await): it reads the saved result and marks or starts a job in one turn of the event loop, so a result that `runJob()` saves meanwhile is either seen by the read or followed by the end of a job that carries the mark. A job or waiting request counts as the same only when its project and branch both match (two repos of a group have the same `sprint/<name>`).
- **A push to `sprint/<name>` after the merge-back PR opened is not checked by the hold.** The PR is opened from the branch name, as today; the walk sees `open #n` and stops. The owner merges each merge-back PR by hand, and the docs say that the hold proves only the tip that the walk read before it opened the PR, not a later push. Reason: a head guard between the verdict and the POST closes a window of seconds but not the larger window after the open; a check of an open PR is a new rule that 5A does not ask for.
- **Force skips only the suite hold.** The conflict, plan-move, open-PR and contracts-pin holds stay. A forced walk starts no suite run. Reason: 5A names only the suite; the other holds protect the base branch from a broken merge.
- **The `merge-back-forced` event goes out only when a forced repo really opened its PR past a suite hold.** Reason: a force that met no suite hold changed nothing.
- **The Test line drawer shows the branch of an ended sprint only while its merge-back run runs or waits**, with no ▶ Run now button on that row (`runNow()` answers 404 for it). Also without a good tip read, `view()` lists only the saved branches that `branchesOf()` gives, plus the running and waiting ones. Reason: the result is in the held answer; a permanent row per ended sprint would grow the drawer for ever.
- **The fake context of `branch-suite.test.mjs` moves into a shared helper file**, so the new test file does not copy it (the file is 780 lines, `wc -l`). Plan 4 makes the same file: both plans move the same list (`setup()`, `red()`, `by()`, `main()`, `readOrEmpty()` and the constants they use) and record events in the same shape, `calls.events.push({ proj: proj.name, list })`. The plan that merges second keeps the file of the first and adds only its own fakes.
- **A forced walk with no result names no run.** With force, the hold text of a `run` verdict is `the full suite has not run on the tip of sprint/<name>` (no `: it runs now`), because a forced walk starts no run.
- **Conductor (parent plan `.plans/20261213-123700-batched-full-suite-parent.md`, owner decision 5A):** who may force: A — the conductor intro says "Never pass --force: only the owner forces a merge-back", and the `merge-back-forced` event and the PR body line make each force visible — the force is the owner's option and is written in the answer and the event; a server caller check (B) is new scope for a later plan.

## Hard rules

- Restart after dashboard changes: the plan changes `apps/dashboard/features/` files. The run is in a worktree, so its report lists `npm run restart` under Open items.
- No npm dependencies: Node built-ins only; no package.json change.
- Public repo: no private data: test data is `acme`, `lang-demo`, `Ana Example`, `ana@example.test`; no paths of the owner.
- Global rules affect every project: not touched (no root CLAUDE.md, no `skills/` file).
- Never stop processes by name: the tests stop servers with `stopServer()` of `apps/dashboard/test/teardown.mjs` (by PID); the suite runner already stops its children by PID.
- Tests for logic changes: new unit tests in `apps/dashboard/features/test-line/branch-suite-merge-back.test.mjs`, `branch-suite-core.test.mjs` and `routes-sprints.test.mjs`, server tests in `watcher-merge-back.test.mjs`, event-line and intro tests in `conductor-pure-conductor.test.mjs`, a page test in `dashboard-page-sprints-b.test.mjs`.
- Docs: current state only: `docs/plans-dashboard.md` gets current-state ASD-STE100 lines, one line per paragraph.

## Contracts

The project has no shared contract source. Changed local API shapes:

- `POST /api/sprint/merge-back` body: new optional `force` (only `true` counts; any other value that is not `undefined` or `false` gives 400 `bad force`). Answer: a repo result can carry `forced` (the hold text that the force passed); the body gets `forced: true` when one repo has `forced`. A held cause can be one of the seven suite texts below.
- Suite hold texts (the `cause` of `result: 'held'`; the `forced` text of a forced repo):
  - `the full suite is red on sprint/<name> (<n> failed files: <f1>, …)` (at most 5 files named, then `and <k> more`); with no failed file: `the full suite is red on sprint/<name> (<reason>)`.
  - `the full suite has not run on the tip of sprint/<name>: it runs now` (started, or this tip runs now).
  - `the full suite has not run on the tip of sprint/<name>: it starts after the running suite` (queued).
  - `the full suite has not run on the tip of sprint/<name>: the test line is busy, try again` (another run waits).
  - `the full suite has not run on the tip of sprint/<name>: another dashboard runs the branch suites, try again` (no watcher lock).
  - `the full suite has not run on the tip of sprint/<name>: a suite of an earlier dashboard still runs, try again` (leftover).
  - `the full suite has not run on the tip of sprint/<name>` (a forced walk, `peek`, with no result of the tip).
- New events in the project's events.jsonl (queued for the group's conductor): `{ type: 'sprint-suite', project, sprint, result, failed, reason }` (`result` is `green`, `flaky`, `red`, `skipped` or `stopped`; `reason` only for `stopped`) and `{ type: 'merge-back-forced', project, sprint, number, cause }`.
- `GET /api/suite` row: new field `mergeBack` (true on the row of an ended sprint branch that a merge-back run holds; the drawer shows no ▶ Run now there).
- `dash merge-back [--force] <group> <name>`.

## Reference implementation

- Closest existing pattern: the `post` hand-off of `checks()` → `openPr()` in `apps/dashboard/features/sprints/merge-back.mjs` (work that must not run under the root lock is described by `checks()` and done by `oneRepo()` after the lock); `runNow()` of `apps/dashboard/features/test-line/branch-suite.mjs` (claim a job with no await between check and start); `dueBranch()` of `branch-suite-core.mjs` (a pure rule over the saved entry); the `sprint-ended` event in `features/sprints/routes.mjs` and its `eventLine()` case in `features/conductor/conductor.mjs`; the `data-sprint-act` binding in `features/sprints/sprint-share.js`.
- Files read end to end: `apps/dashboard/features/sprints/merge-back.mjs`, `apps/dashboard/features/test-line/branch-suite.mjs`, `apps/dashboard/features/test-line/branch-suite-core.mjs`, `apps/dashboard/features/test-line/routes.mjs`; read in part: `features/sprints/routes.mjs`, `features/sprints/sprints.js` (`sprintHistoryHtml()`), `features/sprints/sprint-share.js`, `features/conductor/conductor.mjs` (`eventLine()`, intro), `bin/dash.mjs` (`mergeBackLine()`, `mergeBackCmd()`), `features/watcher/watcher-helpers.mjs` (`envFor()`, `restartMain()`), `features/sprints/watcher-merge-back.test.mjs`, `features/test-line/branch-suite.test.mjs` (`setup()`), `docs/plans-dashboard.md` (Merge-back of a long sprint).
- Mirror:
  - `dueBranch()` → `mergeBackVerdict()` (pure, in `branch-suite-core.mjs`).
  - `runNow()` → `mergeBackRun()` (in `branchSuite()`), with the same claim block.
  - `checks()` → `{ post }` → `openPr()` after the lock → the same hand-off, with the suite check in `oneRepo()` between the lock and `openPr()`.
  - `sprint-ended` event / `eventLine()` case → `sprint-suite` and `merge-back-forced` events / cases.
  - `data-sprint-act` buttons → `data-sprint-force` button.
- Deviations: `mergeBackRun()` skips the `branchesOf()` check of `runNow()` — the branch of an ended sprint is never in that list; the merge-back already read the tip from origin. The queued request carries its `sha`, so `startQueued()` uses it and does no tip read for it.

## Affected files

- `apps/dashboard/features/test-line/branch-suite-core.mjs` — modified: new pure `mergeBackVerdict()` and `suiteHoldText()`.
- `apps/dashboard/features/test-line/branch-suite-core.test.mjs` — modified: tests of the two new functions.
- `apps/dashboard/features/test-line/branch-suite.mjs` — modified: new `mergeBackRun()` and `holdText` in `branchSuite()`; `startQueued()` uses a queued sha; `runJob()` sends the `sprint-suite` event for a job that a merge-back waits for (also on stopped and on a busy root lock); `view()` adds the row of a running or waiting merge-back branch and filters the fallback rows.
- `apps/dashboard/features/test-line/routes.mjs` — modified: TEST_LINE_NEEDS gets addEvents; doc comment of GET /api/suite (the mergeBack row field).
- `apps/dashboard/features/test-line/routes-test-line.test.mjs` — modified: its fake context gets addEvents, and the key list of its needs test gets addEvents.
- `apps/dashboard/features/test-line/drawer.js` — modified: no Run now button on a row with mergeBack.
- `apps/dashboard/features/test-line/dashboard-test-line.test.mjs` — modified: a mergeBack row has no Run now button.
- `apps/dashboard/features/test-line/branch-suite-helpers.mjs` — new: the fake context setup(), red(), by(), main(), readOrEmpty() and their constants, moved out of branch-suite.test.mjs, with an addEvents fake.
- `apps/dashboard/features/test-line/branch-suite.test.mjs` — modified: imports the moved helpers from the helper file.
- `apps/dashboard/features/test-line/branch-suite-merge-back.test.mjs` — new: unit tests of `mergeBackRun()`, the queued sha, the event and the view row.
- `apps/dashboard/features/sprints/merge-back.mjs` — modified: the `force` body field, the tip in the post hand-off of `checks()`, the suite check, start and hold text in `oneRepo()`, the forced line in the PR body, the `forced` answer fields and the `merge-back-forced` event.
- `apps/dashboard/features/sprints/routes.mjs` — modified: SPRINTS_NEEDS gets suiteNow.
- `apps/dashboard/features/sprints/routes-sprints.test.mjs` — modified: backCtx() gets a fake suiteNow; unit cases of the hold, the force and the 400.
- `apps/dashboard/features/sprints/watcher-merge-back.test.mjs` — modified: server tests of the hold, the start, the force and the 400.
- `apps/dashboard/features/watcher/watcher-helpers.mjs` — modified: restartMain() takes an extra env.
- `apps/dashboard/bin/dash.mjs` — modified: `merge-back [--force]`, the `forced` text in `mergeBackLine()`, the usage lines.
- `apps/dashboard/features/conductor/conductor.mjs` — modified: two eventLine() cases; one intro sentence.
- `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs` — modified: event-line cases and intro strings.
- `apps/dashboard/features/sprints/sprints.js` — modified: the Force merge-back button of an ended long sprint in sprintHistoryHtml(); new pure `mergeBackText()`.
- `apps/dashboard/features/sprints/sprint-share.js` — modified: imports mergeBackText from sprints.js and binds the button.
- `apps/dashboard/features/sprints/dashboard-page-sprints-b.test.mjs` — modified: the button (through sprintPage(), which already gives sprintHistoryHtml) and mergeBackText() (imported directly from features/sprints/sprints.js: that module imports only icons.js and touches no document at its top).
- `docs/plans-dashboard.md` — modified: Merge-back of a long sprint, the dash merge-back row, the conductor Sprints line, Branch suites.
- `changelog.d/20261213-merge-back-suite-hold.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `mergeBackVerdict`, `suiteHoldText` | `features/test-line/branch-suite-core.mjs` | named exports | `features/test-line/branch-suite.mjs` (import line of branch-suite-core.mjs) | none |
| `mergeBackRun`, `holdText` | `branchSuite()` in `features/test-line/branch-suite.mjs` | the object that `branchSuite()` gives (`{ suiteTick, runNow, view, idle, mergeBackRun, holdText }`) | `features/sprints/merge-back.mjs` through `ctx.suiteNow()` (no import: CTX key `suiteNow` of `server.mjs` gives `features['test-line'].suite`) | `SPRINTS_NEEDS` of `features/sprints/routes.mjs` gets `'suiteNow'` (the key exists in CTX today) |
| `addEvents` for the suite | CTX of `server.mjs` (already there: SPRINTS_NEEDS lists it) | — | `branchSuite()` | `TEST_LINE_NEEDS` of `features/test-line/routes.mjs` (plan 4 adds the same key) |
| `setup`, `red`, `by`, `main`, `readOrEmpty` test helpers | `features/test-line/branch-suite-helpers.mjs` | named exports | `branch-suite.test.mjs`, `branch-suite-merge-back.test.mjs` | none (a helper file has no `.test.mjs` suffix, so `npm test` does not run it alone) |
| `mergeBackText` | `features/sprints/sprints.js` | named export (the export list at the end of the file) | `features/sprints/sprint-share.js` (`import { mergeBackText } from './sprints.js'`) | none (same feature) |

No new route, feature entry or KNOWN_USES pair: merge-back reaches the suite only through the context.

## Breaking changes

- `POST /api/sprint/merge-back`: a repo that opened its PR before can now answer `held` with a suite text. Consumers: `bin/dash.mjs` `mergeBackLine()` (prints `held: <cause>`, no change needed), the conductor (its rule handles held lines; the plan adds the `sprint-suite` rule), `features/sprints/watcher-merge-back.test.mjs` (runs with `DASH_BRANCH_SUITE: '0'`, so its answers do not change). A new body field `force` is optional.
- `branchSuite()` gives two more functions; `testLineRoutes()` passes `suite` through unchanged. Fakes of the suite in `features/test-line/routes-test-line.test.mjs` and `dashboard-test-line.test.mjs` do not call `mergeBackRun()`.
- TEST_LINE_NEEDS grows by `addEvents` (in CTX). `routes-test-line.test.mjs` checks `contextProblems(f.ctx, TEST_LINE_NEEDS, 'test-line')` against its fake context and lists the keys: both get `addEvents` in this change (step 7).
- SPRINTS_NEEDS grows by `suiteNow` (in CTX). The `fakeCtx()` of `routes-sprints.test.mjs` turns each missing SPRINTS_NEEDS key into a function that throws, so its merge-back cases that open a PR would throw: `backCtx()` gets a fake `suiteNow` in this change (step 8).
- `GET /api/suite` rows get the field `mergeBack`; the only consumer is `features/test-line/drawer.js` (step 6).

## Steps

1. Move the shared test context: create `apps/dashboard/features/test-line/branch-suite-helpers.mjs` with `setup()`, `red()`, `by()`, `main()`, `readOrEmpty()`, `it`, `until`, `gate`, `T0`, `MIN`, `A`, `B`, `C`, a new `D = 'd'.repeat(40)`, `GREEN_OUT`, `FILES`, `BOOT`, `ok`, `bad` and the `DIRS` cleanup (an `after()` hook in the helper), cut from `branch-suite.test.mjs`; make `branch-suite.test.mjs` import them. Add `addEvents: (proj, list) => calls.events.push({ proj: proj.name, list })` to the fake ctx, an option `addEvents` that replaces it (a test of a throwing addEvents), and `events: []` to `calls`. When plan 4 merged first, the file exists: keep it and add only what is missing. Run `node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite.test.mjs`: it passes as before.
2. In `branch-suite-core.mjs`, add `mergeBackVerdict(entry, tip)` with a doc comment: gives `{ pass: true }` when `entry.tip === tip` and `entry.result` is `green`, `flaky` or `skipped`; `{ red: true, failed, reason }` when `entry.tip === tip` and `result` is `red`; else `{ run: true }` (no entry, another tip, `stopped`, unknown). Add `suiteHoldText(branch, v)`: `v` is `{ red, failed, reason }` or `{ wait: 'runs' | 'queued' | 'busy' | 'lock' | 'leftover' | 'none' }`; it gives the seven hold texts of the Contracts section (`none` is the forced walk with no result) (at most 5 files named, then `and <k> more`). Add the tests to `branch-suite-core.test.mjs`.
3. In `branchSuite()` of `branch-suite.mjs`, add the synchronous `mergeBackRun(project, branch, tip, { sprint, peek })` (no await in it) with a doc comment, next to `runNow()`. "This branch" below means `project` and `branch` both match: when `ctx.ENV.DASH_BRANCH_SUITE === '0'` give `{ off: true }`; no pipeline project → `{ off: true }`; read `loadState(project).branches[branch]` and give `mergeBackVerdict()` unless it says `run`. For `run` with `peek` → `{ wait: 'none' }`, with no start and no queue. For `run` without `peek`: this branch runs with `job.sha === tip`, or with `job.sha` still null (a waiting request that `startQueued()` is reading the tip of) → set `job.mergeBack = { sprint }`, `{ wait: 'runs' }` (a result of another sha only makes the next merge-back start the right run); queued for this branch → set `queued.sha = tip`, `queued.mergeBack = { sprint }`, `{ wait: 'queued' }` (an older sha is replaced); `!ctx.holdsLock()` → `{ wait: 'lock' }`; no job and a leftover of an earlier dashboard (the loop of `runNow()`) → `{ wait: 'leftover' }`; no job → `start({ project, branch, sha: tip, why: 'merge-back', mergeBack: { sprint } })` and `{ wait: 'runs' }`; no queued request → `queued = { project, branch, sha: tip, mergeBack: { sprint } }` and `{ wait: 'queued' }`; else `{ wait: 'busy' }`. Add `mergeBackRun` and `holdText` (`suiteHoldText` of `branch-suite-core.mjs`) to the returned object and to the doc comment of `branchSuite()`.
4. In `startQueued()`, make the job with `sha: q.sha ?? null` and `mergeBack: q.mergeBack` at once (before any await), and do no tip read when `q.sha` is set; a request with no sha keeps today's tip read.
5. In `runJob()`, send the `sprint-suite` event of a job that a merge-back waits for exactly once, at every end, from one `finally` around the body after `projOf()`: when `job.mergeBack` is set (read in the `finally`, so a mark that `mergeBackRun()` set while the job ran counts), call `ctx.addEvents(proj, [{ type: 'sprint-suite', project, sprint: job.mergeBack.sprint, result, failed, ...(result === 'stopped' ? { reason } : {}) }])` in a try/catch that logs with `log()`. `result` and `failed` come from the saved entry when the final write worked (`wrote`); every other end sends `result: 'stopped'` with a fixed reason: the busy root lock at the worktree setup (`tree.busy`, today a return with no result) → `a git step of <project> held the root lock`; a failed claim write (the `updateState()` of `running` gives false) → `cannot save the suite state`; a failed final write → `cannot save the suite result`. A project that left the registry (`projOf()` gives null) has no events file: the job logs only (the walk does not find that repo either).
6. In `view()`: without a good tip read, list only the saved branches that `branchesOf(p)` gives (no more rows of every saved branch). Then add a row for the job's branch and the queued branch of each pipeline project when that branch is not listed (same fields; `running` or `queued` true). `mergeBack: true` only on a row whose job or waiting request carries `mergeBack`. In `features/test-line/drawer.js` (`suiteHtml()`), draw no ▶ Run now button on a row with `mergeBack`, and add that case to the drawer test of `dashboard-test-line.test.mjs` (the test that counts one ▶ Run now per shown row).
7. In `features/test-line/routes.mjs`, add `'addEvents'` to TEST_LINE_NEEDS and name the `mergeBack` row field in the doc comment of `GET /api/suite`. In `routes-test-line.test.mjs`, add an `addEvents` fake to its full context and `addEvents` to the key list of its needs test. Add the tests of steps 3–6 in the new `branch-suite-merge-back.test.mjs` (see Tests). Run both with the "Test (one file)" row.
8. In `features/sprints/routes.mjs`, add `'suiteNow'` to SPRINTS_NEEDS. In `routes-sprints.test.mjs`, `backCtx()` takes the new option `suite` (destructured before it passes `...rest` to `branchCtx()`), keeps its own array `suiteCalls` (the `calls` of `branchCtx()` is the git call list) and returns it, and gives the context a fake `suiteNow` that gives `{ mergeBackRun: (...a) => { suiteCalls.push(a); return answer; }, holdText: (b, v) => 'suite hold on ' + b + ': ' + (v.wait || 'red') }` (`answer` the `suite` option, `{ off: true }` by default; a fake text, so the test imports nothing of `features/test-line/` and `KNOWN_USES` of `apps/dashboard/test/features.test.mjs` does not change), so its existing cases keep their answers. Add the unit cases of the Tests section there.
9. In `mergeBack()` of `merge-back.mjs`: read `b.force`; `undefined` or `false` → no force, `true` → force, else 400 `bad force` (before any git or gh call). Pass `force` down through `walk()` to `oneRepo()` in `w` (`w` already has `name` and `branch`). Update the doc comment of `mergeBack()` (body `{ group, name, force? }`, answer field `forced`).
10. In `checks()`, after the contracts pin loop, keep building the PR body as today, but give it back with the tip: `{ post: { body, after: pr.after, plans, tip: tip.out } }`. In `oneRepo()`, after `underLock()` and before `openPr()` (so no suite work runs under the root lock): call `v = ctx.suiteNow().mergeBackRun(it.project, w.branch, r.post.tip, { sprint: w.name, peek: w.force })`. `v.off` or `v.pass` → `openPr()` as today. Else `text = ctx.suiteNow().holdText(w.branch, v)`. Without force → `res('held', { cause: text, plans: r.post.plans })`. With force → `openPr()` with the line `Forced by the owner: <text>.` added before the last body line, and only an `opened` result gets `forced: text` (a `failed` open gets none; a forced walk starts no run: `peek` gives `red` or `{ wait: 'none' }`, never a start). Merge-back reaches both only through `ctx.suiteNow()`, so `features/sprints/` imports no `features/test-line/` file and `KNOWN_USES` of `apps/dashboard/test/features.test.mjs` does not change.
11. In `mergeBack()`, after the walk: set `forced: true` on the body when a repo has `forced`, and for each repo with `forced` and `result: 'opened'` call `ctx.addEvents(projects.find((p) => p.name === r.project), [{ type: 'merge-back-forced', project: r.project, sprint: name, number: r.number, cause: r.forced }])` in a try/catch (`projects` is the list that `mergeBack()` already has; the answer gets no project object).
12. In `bin/dash.mjs`: `mergeBackCmd()` accepts `--force` as the first word after `merge-back` (`merge-back --force <group> <name>`), sends `force: true`; `mergeBackLine()` appends ` (forced: <forced>)` when `r.forced` is set; update the usage lines (the comment at the top and the usage text).
13. In `features/conductor/conductor.mjs`: add the `eventLine()` cases `sprint-suite` and `merge-back-forced`. `sprint-suite` gives `<p> sprint <s>: the full suite is <result> on the tip of sprint/<s>` then, for `red`, ` (<n> failed files)`, then ` (run merge-back)`; for `stopped` it gives `<p> sprint <s>: the full suite of sprint/<s> stopped: <reason> (tell the owner)`. `merge-back-forced` gives `<p> sprint <s>: merge-back PR #<n> forced by the owner past: <cause>`. In the intro Sprints rule, after `After a try again line, …`, add: `At a sprint suite event that says run merge-back, run it again; at one that says tell the owner, tell the owner. Never pass --force: only the owner forces a merge-back.` Add the cases and strings to `conductor-pure-conductor.test.mjs`; keep the intro under the 15750 budget (measured 15275 today with `node --input-type=module -e` over `introText()` with the 30 test projects) and add the plan to the budget comment (plan 4 also adds an intro sentence: the plan that merges second measures the intro again and raises the budget in the comment and the assert only when both do not fit).
14. In `features/sprints/sprints.js`: in `sprintHistoryHtml()`, an ended sprint with `kind === 'long'` gets `<button class="mini" data-sprint-force="<name>" title="Open the next merge-back PR even when the full suite of sprint/<name> is red or has not run.">Force merge-back…</button>` after ✎ Edit; add the pure `mergeBackText(d)` (one line per repo: `<project>: <result>[ #n][: cause][ (forced)]`, then `done: every repo is merged` when `d.done`; `d.output` when there is no `repos`) and add it to the export list at the end of the file. In `sprint-share.js`, add `import { mergeBackText } from './sprints.js';` and bind `[data-sprint-force]` as `[data-sprint-act]` is bound (stop the summary toggle, `confirm('Force the merge-back of sprint <name>? The next PR opens even when the full suite of sprint/<name> is red or has not run.')`, `ctx.post('/api/sprint/merge-back', { group, name, force: true })`, `alert(mergeBackText(r))`, the same error alert form). Update the doc comment of the bind function.
15. In `features/watcher/watcher-helpers.mjs`, let `restartMain(extra = {})` start the server with `{ ...mainEnv(), ...extra }`. Add the server tests of the Tests section to `watcher-merge-back.test.mjs`.
16. In `docs/plans-dashboard.md`: in "Merge-back of a long sprint", add the suite hold bullet (the seven texts, the start at once, green/flaky/skipped pass, off with `DASH_BRANCH_SUITE=0`, the hold proves only the tip at the PR open, a dashboard restart drops a running or waiting merge-back run), the force paragraph (`--force`, the button, only the suite hold, the PR body line, the `merge-back-forced` event, the conductor never forces), and the `sprint-suite` event (its `run merge-back` and `tell the owner` forms); update the `dash merge-back` row of the command table (`[--force]`, `(forced: …)`); in the conductor Sprints line add the sprint suite rule; in the Branch suites part of "Test line", one line on merge-back runs (ended sprint branch, no 1-hour wait, row only while it runs or waits, no ▶ Run now on that row).
17. Run `/changelog-entry` to write `changelog.d/20261213-merge-back-suite-hold.yaml`; `node .claude/scripts/changelog-validate.mjs --base origin/main` prints `PASS`.

## Tests

### Unit tests

- `branch-suite-core.test.mjs` — `mergeBackVerdict()`: green, flaky and skipped of the tip pass; red of the tip gives `red` with the files and the reason; red of another tip, stopped of the tip, no entry and a non-object entry give `run`. `suiteHoldText()`: each of the seven texts; 7 failed files name 5 and `and 2 more`; a red with no failed file names the reason; `{ wait: 'none' }` has no `it runs now`.
- `branch-suite-merge-back.test.mjs` (fake context of the helper, fake runner):
  - No entry, no job: `mergeBackRun('acme-web', 'sprint/old-demo', C, { sprint: 'old-demo' })` gives `{ wait: 'runs' }` and starts a run of `sprint/old-demo` at C, also though `sprint/old-demo` is not in `longSprints()` and its last run (another tip) started 5 minutes ago (no 1-hour wait). A second call while it runs gives `runs` and starts nothing more.
  - With a job of another branch: the call gives `queued`; when the job ends, the queued run starts at C with no ls-remote call for it (the git log of the fake has no ls-remote after the job); a second request of the same branch with the newer sha D gives `queued` and the run starts at D; a request of a third branch gives `busy`.
  - Two projects with the same branch (`projects: ['acme-api', 'acme-web']`): a job of `acme-api` `sprint/old-demo` at C runs; `mergeBackRun('acme-web', 'sprint/old-demo', C, …)` does not mark it (gives `queued`, and the `acme-api` job carries no `mergeBack`).
  - A waiting owner request (no sha) that `startQueued()` is reading the tip of is marked; its end sends one event.
  - `holdsLock()` false gives `lock` and starts nothing; `DASH_BRANCH_SUITE: '0'` gives `off`; `{ peek: true }` with no result gives `{ wait: 'none' }` and starts and queues nothing (the runner log stays empty, the state has no `running`).
  - A saved red entry at C gives `red` with its files; a saved green, flaky or skipped entry at C gives `pass`.
  - The events: a merge-back run that ends red sends one `sprint-suite` event for `acme-web` with `result: 'red'`, `failed: 1`; one that ends `stopped` sends one with `result: 'stopped'` and its reason; a busy root lock at the worktree setup (the fake `dashPushNow` says push) sends one with `result: 'stopped'`; a failed claim write and a failed final write (the state folder made read-only, or a state file path that is a folder) each send one with `result: 'stopped'` and their reason; a `due` run of `main` sends none; a `due` run of a branch at C that `mergeBackRun()` marked while it ran sends exactly one; a throwing `addEvents` keeps the saved result and logs.
  - The view: while the merge-back run of `sprint/old-demo` runs, `view()` has its row with `running: true` and `mergeBack: true`; after it ends, no row of `sprint/old-demo`, also when the tip read failed before any good read (the fallback lists only `branchesOf()` branches).
- `routes-sprints.test.mjs` (fake `suiteNow` through the `suite` option of `backCtx()`): an answer `{ red: true, failed: [...] }` gives `held` with the fake text and no PR POST; `{ wait: 'runs' }` gives `held`; `{ off: true }` and `{ pass: true }` open the PR; force with `{ red: true }` opens the PR, the POST body has `Forced by the owner:`, the repo has `forced`, the body has `forced: true`, `calls.events` has one `merge-back-forced`, and the `mergeBackRun` call had `peek: true`; `force: 'yes'` gives 400 `bad force` with no git or gh call.
- `routes-test-line.test.mjs` — the full context passes `contextProblems()` with `addEvents` in TEST_LINE_NEEDS.
- `dashboard-test-line.test.mjs` — a row with `mergeBack: true` has no ▶ Run now button; the other rows keep one each.
- `conductor-pure-conductor.test.mjs` — the event lines (red with the count before `(run merge-back)`, green; stopped with its reason and `(tell the owner)`; forced with PR and cause); the intro has `At a sprint suite event that says run merge-back` and `Never pass --force`; the length budget holds.
- `dashboard-page-sprints-b.test.mjs` — `sprintHistoryHtml()` of an ended long sprint has the `data-sprint-force` button; a short ended sprint has none; `mergeBackText()` of an answer with a forced opened repo, a held repo and `done`, and of a refused answer with only `output`.

### End-to-end tests

The dashboard is a local HTTP API; the server tests are its end-to-end tests. In `watcher-merge-back.test.mjs` (the test restarts the main server with `restartMain({ DASH_BRANCH_SUITE: '' })` — the hold is on, the automatic suite runs stay off because of `DASH_TEST_TICK=1` — and ends with `restartMain()` in a `finally`; not `tickServer()`, because the merge-back needs the dashboard that owns the conductors and the fake gh of the main HOME):

- Hold, then start: one backend repo, ended long sprint `demo`, a suite state file `~/.claude/pipeline-dashboard/suite/<repo>.json` (under the test HOME) with a `red` entry for `sprint/demo` at the tip and `failed: [{ file: 'test/a.test.mjs', line: 3 }]` → the answer is `held` with `the full suite is red on sprint/demo (1 failed files: test/a.test.mjs)`, and no PR POST in the fake gh log.
- Not run: the same repo with a `green` entry at an old sha → `held … it runs now`; the run ends `skipped` (the test repo has no `.claude/bootstrap.json` stack); the test waits with `until()` (no tick needed: the job is not a watcher step) until the repo's events have one `sprint-suite` event with `result: 'skipped'`; a second POST opens the PR (`opened #n`).
- Force: the red state of case 1 and `{ force: true }` → `opened`, the repo result has `forced` with the red text, the body has `forced: true`, the PR POST body has `Forced by the owner: the full suite is red on sprint/demo`, the repo's events have one `merge-back-forced` event with the PR number. No suite run started: the `sprint/demo` entry is unchanged (the same `result: 'red'` and `startedAt`), no suite worktree of `sprint/demo` exists, and the events have no `sprint-suite` event.
- `{ force: 'yes' }` → 400 `bad force`, with no git or gh call. `dash merge-back --force <group> demo` prints `(forced: …)` on the opened line.
- A conflict with `force: true` still answers `held: the merge has conflicts in …`.

### Harness constraints

- The server tests cannot run a real project suite: the test repos have no Test (full) command, so a started run ends `skipped`. The red, green and flaky paths of a real run are covered by the unit tests with the fake runner (`branch-suite-merge-back.test.mjs`) and by the plan 1 tests.
- The server tests cannot press the page button: `mergeBackText()` and the button HTML are unit-tested; the browser test checks the click.

### AI output

None.

## Browser test

- Routes: `/` → ☑ Checklist of a test group with an ended long sprint, the Sprint history fold; 🧪 Test line drawer.
- Siblings: the ✎ Edit button in the same history summary (the new button must not toggle the fold, like Edit); the Confirm / End buttons of `sprintBoxHtml()`.
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, for the Sprint history fold.
- Account and data: a test dashboard (`DASH_PORT=<free port> HOME=<throwaway dir> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`: it starts with `DASH_PORT=`, so the run rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` of `.claude/scripts/auto-pipeline.sh` matches), group `acme` with one pipeline repo and an ended long sprint `lang-demo` written with the sprint file helpers; stop it by its PID.
- What to compare: on http://127.0.0.1:4899 (old) the history row of `lang-demo` has only ✎ Edit; on the new code it has **Force merge-back…**; Cancel in the confirm sends nothing; OK shows the alert with one line per repo; the fold does not open or close on the click; the button is at least 44 px high at 390 px with touch only if the other `mini` buttons of the row are (same class, no new style).

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite-core.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite-merge-back.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/watcher-merge-back.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/dashboard-page-sprints-b.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/routes-sprints.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/routes-test-line.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/dashboard-test-line.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/features.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
```
