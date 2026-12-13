# Plan: the branch suite runner in the dashboard

- **Base**: main
- **Parent**: `.plans/20261213-123700-batched-full-suite-parent.md`
- **Lane**: full (off: pipeline.fastLane is not set)
- **Tickets**: orangegoran/claude-config#273
- **Sprint**: pipeline-diet-3b

## Goal

The dashboard runs the full unit suite of each pipeline project on the tip of each branch that plans merge into: the base branch (`main`) and `sprint/<name>` of each active or paused long sprint that has a branch on origin. It runs a branch when its tip changed since its last run, 1 hour or more passed since that run started, and no full or end-to-end suite is in the test line. It runs the failed test files alone once (the flaky check), saves one result per branch, sends one notification when a branch turns red and one when it turns green again, and shows each branch in the 🧪 Test line drawer with a ▶ Run now button.

This is plan 1 of the parent plan: the part the owner can try first. The pipeline does not change here (plan 2 drops its Final run).

Example (made-up repo `acme-web`, base `main`, long sprint `lang-demo`):

1. At 10:00 the batch run of `acme-web` `main` at `a1b2c3d` is green (`2107 tests, 2098 pass, 0 fail, 9 skipped`).
2. At 10:20 a PR merges into `main`; the tip is now `e4f5a6b`.
3. At 11:01 the watcher tick reads the tips: `main` changed and its last run started 61 minutes ago; `sprint/lang-demo` did not change. The test line has no `full` ticket. The runner checks out `e4f5a6b` in its suite worktree of `main`, runs the install step (only when the manifest or a lock file changed, or the worktree is new), and starts `node .claude/scripts/check-slot.mjs full` there.
4. The run ends with `1 fail` in `test/panel-narrow.test.mjs:35`. The runner runs `node .claude/scripts/check-slot.mjs one test/panel-narrow.test.mjs`; it fails again. The branch is `red`.
5. The Mac notification says `acme-web · suite red` / `main` / `1 fail: test/panel-narrow.test.mjs:35`. The 🧪 Test line button gets a red mark; the drawer row says `main · red · e4f5a6b · 11:15 · test/panel-narrow.test.mjs:35`.
6. At 11:40 the fix merges (tip `c7d8e9f`). The owner clicks ▶ Run now on the `main` row, so the run starts at once (with no click, the next tick after 12:01 runs it). It is green, and one notification says `suite green again`.

## Context

- Parent plan sections: Goal, Owner decisions (1A, 2A, 3A without the culprit search and the ticket, plan 1 question 1 = B, the job shape), Plans → item 1.
- Decisions taken for this plan: 1A — the batch per branch; 2A — the trigger (a changed tip and 1 hour since the last run, for every result); 3A — the flaky check and the report (the culprit search and the ticket are plan 4); plan 1 question 1, B — every pipeline project, no switch per project (owner, 2026-12-13).
- Decisions taken by the planner (safe engineering choices, each one line):
  - A `stopped` run (install failed, worktree problem, dashboard restart) is due again after 1 hour also at the same tip. Reason: a problem of the machine can go away; the 1-hour rule of 2A stays.
  - The tips are read at most once every `DASH_SUITE_LOOK_MS` (default 5 minutes) per project, with `git ls-remote`. ▶ Run now reads the tip at once. Reason: 6 projects with 1–5 sprints would read GitHub every minute.
  - One batch job at a time per dashboard, plus one waiting ▶ Run now request; only the dashboard that holds the watcher lock (`holdsLock()`) runs jobs. Reason: the test line runs one suite at a time anyway; a second batch ticket would block the Final runs of the pipelines.
  - The suite worktree is `<worktrees>/suite-<branch with / as ->-<first 8 hex of sha1(branch)>` (`suite-main-<hash>`, `suite-sprint-lang-demo-<hash>`) on a detached HEAD. It never commits or pushes. The runner changes an existing folder only when the project's state file names it as the suite worktree of that branch. Reason: the sprint worktree belongs to the daily merge, the main checkout holds the owner's edits, and the hash keeps two branch names from giving one folder.
  - The sprint branches: the entries of `ctx.longSprints(group, cache)` (it exists: the long sprints that are not ended, `[{ name, branch, active }]`, where `active` is false for a proposed and for a paused sprint) whose sprint in `ctx.sprintsLoad(group)` (it exists: `[{ name, sprint }]`) has the status `active` or `paused` and no errors. A branch that origin does not have gets no row. Reason: the parent plan says active or paused; no new sprints code.
  - A failed tip read makes the tips of that project unknown: no automatic start for it until a read succeeds (the drawer keeps the last tips for display), and ▶ Run now answers 502. Reason: `apps/dashboard/AGENTS.md`, "A watcher event never comes from a cached value that can be old".
  - The notification state is saved per branch (`noted`: `red` or `green`); a `stopped` or `skipped` result does not change it. Reason: `red → stopped → green` must send `suite green again`, and `red → stopped → red` must send nothing.
  - A run that is not a test result is `stopped`, not `red`: a timeout, or an exit code other than 0 and 1 (2 = usage or no command, 126 or 127 = no start, 128 and above = a signal). Only exit 1 is a test failure. Reason: the same rule as the Suite result rule of `.claude/skills/skill-auto-pipeline/unit-suite.md`.
  - The suite child gets the dashboard environment without `NODE_TEST_CONTEXT` (as `skills/bootstrap-project/scripts/collect-run.mjs` deletes it). Reason: a dashboard that runs under `node --test` would make the project's `node --test` report to the outer runner.
  - The timeouts count the wait in the test line: the full run gets 4 h, the flaky check 1 h. Reason: `check-slot.mjs` waits in the line inside the same process.
  - The runner runs `stack.commands.test` through `check-slot.mjs full` of the suite worktree, as the pipeline does. An empty `stack.commands.test` or no `.claude/scripts/check-slot.mjs` gives the result `skipped` with the reason, and no run.
  - The failed files: `test at <file>:<line>:<col>` lines (node test, spec reporter), `location: '<file>:<line>:<col>'` lines (node test, TAP: Node 20 and 22 print TAP when the output goes to a file) and ` FAIL <file>` / `× <file>` lines (Vitest, Jest), each one checked with `normalizeFailed(root, name, testFiles, allFiles)` of the template `suite-mark.mjs` (`allFiles` = `git ls-files` of the worktree, `testFiles` = those that match `TEST_FILE_RE`; with `allFiles`, a helper file that is a repo file is dropped and never matched by its end to a test file). A location that is not a test file is dropped. No test file left → `red` with the reason `no failed test file found in the output`, and no flaky check. An empty `stack.commands.testScoped` → `red` with the reason `no Test (one file) command: no flaky check`.
  - A Mac notification only (through `notifyMac(proj, …)`, so a muted project sends nothing), once per change to red and once per change back to green; no conductor event. Reason: 3A says never act by itself, and the parent plan says one notification per turn; plan 4 decides the conductor event.
  - Test servers: the step is off with `DASH_BRANCH_SUITE=0`, and off by default when `DASH_TEST_TICK=1` (a test turns it on with `DASH_BRANCH_SUITE=1`). `envFor()` of `watcher-helpers.mjs` and of `conductor-helpers.mjs` set `DASH_BRANCH_SUITE: '0'` (a caller's `extra` can set `1`). Reason: the watcher tests register made-up pipeline projects, and some run the real watcher timer.
  - The red mark is the class `tl-red` on `#hdmenuBtn` (the ⋯ button of the page header) and on `#testLineBtn` inside the menu; only the branches of projects that are not muted (`scopeMuted()` false) set it, as the alerts do. Reason: `#testLineBtn` is inside the `#hdmenu` popover, so alone it shows nothing while the menu is closed. The Scout drawer already marks `#hdmenuBtn` with the class `flag` (a `::after` dot, `features/scout/drawer.js`); `tl-red` is a separate class with a red outline (`box-shadow`), not a `::after` dot, so both marks show together and neither feature clears the other's class.
  - Known limit: Shipyard hides `#hdmenuBtn` (`.nativemenu #hdmenuBtn { display:none; }`), so in the Mac app the red mark shows only on `#testLineBtn` when the drawer list is open; the Mac notification is the signal there.
  - The `suite-*` worktrees show in the dashboard's worktree list, as the `sprint-*` worktrees of the daily merge do today. Reason: the same pattern; a filter is not part of this plan.
- Open decisions this plan does not take: the PR body line of plan 2; the ticket and the conductor event of plan 4.
- Known risk (owner chose B): a project whose `stack.commands.test` is an end-to-end command can be red when its services do not run. The drawer row shows the reason; the owner fixes the project's command.
- Old data: none. The plan adds new state files; no old shape exists.

## Hard rules

- **Restart after dashboard changes.** The plan changes `server.mjs`, `features/` and the page. The run report lists `npm run restart` under Open items (a pipeline run in a worktree does not restart).
- **No npm dependencies.** Only Node built-ins (`node:child_process`, `node:fs`, `node:path`, `node:crypto`). No package.
- **Public repo: no private data.** Tests and docs use made-up repos (`acme-web`, `demo-api`, sprint `lang-demo`). The state and output files live in `~/.claude/pipeline-dashboard/suite/`, outside the repo.
- **Global rules affect every project.** Not touched: no change to the root `CLAUDE.md` or `skills/`.
- **Never stop processes by name.** On its timeout the runner sends SIGTERM to the PID of the `check-slot.mjs` process (its own handler drains its detached test groups: `SIGNALS` and `drainGroup()` in `check-slot.mjs`), then after 30 s SIGKILL to that process group, by PID. Tests stop their servers with `stop()` of `features/watcher/watcher-helpers.mjs`.
- **Tests for logic changes.** New unit tests in `apps/dashboard/features/test-line/branch-suite.test.mjs`, route tests in `routes-test-line.test.mjs`, a server test in `watcher-branch-suite.test.mjs`, a page test in `dashboard-test-line.test.mjs`.
- **Docs: current state only.** `docs/plans-dashboard.md` gets a "Branch suites" part under "Test line" and three env rows, in ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/suite` | GET | the same as every dashboard route: loopback only, same-origin requests only (`crossSiteReason()` in `server.mjs` refuses with 403); no rate limit (it reads JSON files) |
| `/api/suite/run` | POST | the same check; only the dashboard that holds the watcher lock (`holdsLock()`) runs it, another one gives 409; no rate limit (one running job and one waiting request at most; a repeat of the same branch is reused) |

## Contracts

- New: `GET /api/suite` → `{ branches: [{ project, branch, result, tip, startedAt, endedAt, counts, failed, flaky, reason, running, queued, due }] }`. `result` is `green`, `flaky`, `red`, `stopped`, `skipped` or `null` (no run yet). `counts` is `{ tests, pass, fail, skipped }` or null. `failed` is `[{ file, line }]` (the files that failed again alone). `flaky` is a list of files (failed in the suite, passed alone). `running` and `queued` are booleans.
- New: `POST /api/suite/run` with `{ "project": "<name>", "branch": "<branch>" }`:
  - 202 `{ ok: true, started: true }` — no job ran; the job starts now.
  - 202 `{ ok: true, queued: true }` — another branch runs; this request waits and starts after it.
  - 200 `{ ok: true, running: true }` — this branch runs already; 200 `{ ok: true, queued: true }` — this branch waits already.
  - 409 `{ ok: false, error: 'another run waits: try again when it starts' }` — another branch waits already (one waiting place).
  - 409 `{ ok: false, error: 'another dashboard runs the watcher' }` — this dashboard does not hold the watcher lock.
  - 502 `{ ok: false, error: 'cannot read origin of <project>' }` — the fresh tip read failed.
  - 409 `{ ok: false, error: 'a suite of an earlier dashboard still runs' }` — a saved `running` job has a live PID that this dashboard did not start.
  - 400 `{ ok: false, error: 'project and branch are needed' }` — a bad body; 404 `{ ok: false, error: 'not a suite branch of <project>' }` — an unknown project or a branch that is not a run branch of it, or that origin does not have.
- New state file per project: `~/.claude/pipeline-dashboard/suite/<project>.json` → `{ v: 1, running: { branch, sha, phase, pid, startedAt } | null, branches: { "<branch>": { tip, startedAt, endedAt, result, counts, failed, flaky, reason, out, worktree, installKey, noted } } }`. `phase` is `setup`, `install`, `full` or `flaky`; `pid` is the PID of the child of that phase (null between children). `worktree` is written before the folder is made (the claim). `tip` and `result` change only when a job ends. `noted` is `red`, `green` or absent.
- New job shape (internal, for later workers): `{ project, branch, sha, why }` (`why`: `due`, `owner`).
- Consumers: only the page drawer and the tests in this plan.

## Reference implementation

- Closest existing pattern: the daily merge of the base into a sprint branch, `apps/dashboard/features/sprints/sprint-merge.mjs`, wired in `apps/dashboard/features/sprints/routes.mjs` (`sprintMerge(ctx, { load: sprintsOnce })`) and called from the watcher step; its unit test `apps/dashboard/features/sprints/sprint-merge.test.mjs` (fake context, fake git, fake runner). The route module and drawer pattern: `apps/dashboard/features/test-line/routes.mjs` and `apps/dashboard/features/test-line/drawer.js`. The failed-file check: `normalizeFailed()` and `TEST_FILE_RE` of `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` (the dashboard already imports the template `check-slot.mjs` in `core/test-line.mjs`).
- Files read end to end: `features/sprints/sprint-merge.mjs`, `features/test-line/routes.mjs`, `features/test-line/drawer.js`, `core/test-line.mjs` (exports), `features/index.mjs`, `features/watcher/watcher.mjs` (`watchTick()`, `ownsWatcher()`), `.claude/scripts/auto-pipeline.sh` (`run_suite_between()`, the worktree install block), `features/sprints/sprint-merge.test.mjs` (harness), `features/test-line/routes-test-line.test.mjs` (harness).
- Mirror:
  - `sprintMerge(ctx, { load, run })` → `branchSuite(ctx, { run, now })` in `features/test-line/branch-suite.mjs`
  - `childRunner(env)` → `suiteRunner(env)` (detached spawn; output to a file; on the timeout SIGTERM to the PID, then SIGKILL to the group after 30 s; resolves `{ code, timedOut }` on `close`)
  - `mergeTick(group, cache)` → `suiteTick(projects)`
  - `mergeBusy` (checked and set with no await between) → one `job` slot and one `queued` slot
  - `updateState(group, fn)` (write chain, temp file and rename, `fence()`, only with `holdsLock()`) → `updateState(project, fn)`
  - `ensureWorktree()` (root lock of dash push, `worktree prune`, `worktree add`, the `index.lock` check of `runScript()`) → `ensureSuiteTree()` with `git worktree add --detach`
  - `tell(group, events)` → `tell(proj, change, branch, result)` with `notifyMac(proj, …)`
  - `mergeDue()` (pure, in `sprints.mjs`) → `dueBranch()` (pure, in `features/test-line/branch-suite-core.mjs`)
  - `testLineRoutes(ctx)` gives `{ routes }` → `testLineRoutes(ctx, { suite } = {})` gives `{ routes, suite }` (a test passes a fake `suite`)
- Deviations:
  - The state is per project in `CENTRAL/suite/`, not per group in the ledger folder — a project with no group has branch suites too.
  - The suite output goes to a file, not nowhere — the drawer and the owner read the failure.
  - Detached worktree, no push — the run only reads the branch.
  - SIGTERM before SIGKILL on the timeout — `check-slot.mjs` must drain its own detached test groups and give back its tickets.

## Affected files

- `apps/dashboard/features/test-line/branch-suite-core.mjs` — new: the pure helpers: worktree name, due rule, failed files, counts, install key, notification change
- `apps/dashboard/features/test-line/branch-suite.mjs` — new: the runner: tips, worktree, install, suite run, flaky check, state, restart recovery, notifications, tick, run now, view
- `apps/dashboard/features/test-line/branch-suite.test.mjs` — new: unit tests with a fake context and a fake runner, and the real child cases
- `apps/dashboard/features/test-line/watcher-branch-suite.test.mjs` — new: a test server with a made-up git repo: the watcher tick runs the suite, the two routes, and the step is off by default with the test tick
- `apps/dashboard/features/test-line/routes.mjs` — modified: more needs, builds or takes the runner, the two routes, gives suite
- `apps/dashboard/features/test-line/routes-test-line.test.mjs` — modified: the needs and the two routes with a fake suite
- `apps/dashboard/features/test-line/drawer.js` — modified: the Branch suites section on every path, ▶ Run now, the red mark on the drawer button
- `apps/dashboard/features/test-line/test-line.css` — modified: the row and mark styles
- `apps/dashboard/features/test-line/dashboard-test-line.test.mjs` — modified: the section, the button, the mark, a fetch fake that answers by URL
- `apps/dashboard/features/watcher/watcher.mjs` — modified: suiteNow in WATCHER_NEEDS and one awaited call in watchTick
- `apps/dashboard/features/watcher/watcher-helpers.mjs` — modified: DASH_BRANCH_SUITE 0 in envFor
- `apps/dashboard/features/conductor/conductor-helpers.mjs` — modified: DASH_BRANCH_SUITE 0 in envFor
- `apps/dashboard/server.mjs` — modified: one CTX key suiteNow
- `apps/dashboard/test/features.test.mjs` — modified: one KNOWN_USES pair for the new watcher test file
- `docs/plans-dashboard.md` — modified: the Branch suites part and the three env rows
- `docs/roadmap.md` — modified: the parent plan line
- `changelog.d/20261213-branch-suite-runner.yaml` — new: the release note

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| pure helpers (suiteTreeName, dueBranch, failedFiles, suiteCounts, installKey, noteChange) | `features/test-line/branch-suite-core.mjs` | named exports | `features/test-line/branch-suite.mjs`, `branch-suite.test.mjs` | none |
| `normalizeFailed`, `TEST_FILE_RE` | `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` | named exports (exist) | `features/test-line/branch-suite-core.mjs` (relative import, as `core/test-line.mjs` imports the template `check-slot.mjs`) | none |
| `branchSuite(ctx, opts)` | `features/test-line/branch-suite.mjs` | named export | `features/test-line/routes.mjs` | built once in `testLineRoutes(ctx)` unless a test passes `suite`; given as `suite` |
| `GET /api/suite`, `POST /api/suite/run` | `features/test-line/routes.mjs` | the routes list of `testLineRoutes()` | `server.mjs` through `FEATURES` (the `test-line` entry of `features/index.mjs` exists) | the `routes` of the feature |
| the ctx keys of the runner | `server.mjs` `CTX` (all exist today: holdsLock, fence, pipelineBase, worktreeOf, gitIn, gitRaw, dashPushNow, longSprints, sprintsLoad, loadJson, notifyMac, CENTRAL, pidAlive) | `CTX` | `features/test-line/routes.mjs` | `TEST_LINE_NEEDS` (the server does not start when a key is missing) |
| `suiteNow` | `server.mjs` `CTX`: `suiteNow: () => features['test-line'].suite` | `CTX` | `features/watcher/watcher.mjs` | `WATCHER_NEEDS` |
| the Branch suites section | `features/test-line/drawer.js` | (inside `renderTestLine()` and `initTestLine()`) | the page through `FEATURE_PAGES` (the drawer is in the `test-line` entry) | none |

The runner reads `ctx.longSprints`, `ctx.sprintsLoad` and `ctx.dashPushNow` only inside its functions, never while `testLineRoutes(ctx)` runs: `features` is set only after `featureRoutes(FEATURES, CTX)` returns in `server.mjs`.

## Breaking changes

- `testLineRoutes(ctx)` gives `{ routes, suite }` in place of `{ routes }`, and takes an optional second argument. Consumers: `featureRoutes()` of `features/index.mjs` (keeps the whole object), `routes-test-line.test.mjs` (reads `routes`). Both still work.
- `TEST_LINE_NEEDS` gets more keys. Consumer: `routes-test-line.test.mjs` (its fake context gets the new keys).
- `WATCHER_NEEDS` gets `suiteNow`. Consumers: the server CTX (gets the key in the same change); `apps/dashboard/test/routes-watcher.test.mjs` (checks `WATCHER_NEEDS` against the ctx reads of the watcher; the new read and the new need agree, so it passes); the watcher test harnesses start the real server.
- `envFor()` of `watcher-helpers.mjs` and `conductor-helpers.mjs` gets `DASH_BRANCH_SUITE: '0'` before `...extra`. Consumers: every server test that uses them; the step is off there, as it is with `DASH_TEST_TICK=1` today.
- None else.

## Steps

1. Create `apps/dashboard/features/test-line/branch-suite-core.mjs` with pure functions and doc comments:
   - `suiteTreeName(branch)` → `suite-` + the branch with each `/` as `-` + `-` + the first 8 hex characters of the sha1 of the branch (`node:crypto`).
   - `dueBranch(last, tip, now, waitMs)` → `null` or `due`: no tip → null; no last run → `due`; `now − last.startedAt < waitMs` → null; `tip !== last.tip` → `due`; `last.result === 'stopped'` → `due`; else null.
   - `failedFiles(text, root, testFiles, allFiles)` → `[{ file, line }]`, each file once: the names of the `^test at (.+):(\d+):\d+$` lines, of the `^\s*location: '(.+):(\d+):\d+'$` lines and of the `^\s*(FAIL|×|✗)\s+(\S+)` lines, each through `normalizeFailed(root, name, testFiles, allFiles)`; a null result is dropped.
   - `suiteCounts(text)` → `{ tests, pass, fail, skipped }`: the sum of every `ℹ tests|pass|fail|skipped <n>` line and every `# tests|pass|fail|skipped <n>` line (a sharded run prints one block per part); no such line → null.
   - `installKey(blobs)` → the sha1 of the joined blob ids.
   - `noteChange(noted, result)` → `red` when `result === 'red'` and `noted !== 'red'`; `green` when `result` is `green` or `flaky` and `noted === 'red'`; else null (`stopped` and `skipped` always give null). The caller saves `noted` = `red` or `green` after a change to it, and `green` for a first green result.
2. Create `apps/dashboard/features/test-line/branch-suite.mjs` with `suiteRunner(env)`: `run(cmd, args, cwd, outFile, timeoutMs, onSpawn)` spawns detached with stdout and stderr to the output file (append), calls `onSpawn(pid)`, and on the timeout sends SIGTERM to the PID, then SIGKILL to `-pid` after 30 s; it resolves `{ code, timedOut }` on `close` and never rejects (an option `graceMs`, default 30000, lets a test shorten the 30 s). Then `branchSuite(ctx, { run = suiteRunner(<ctx.ENV with GIT_TERMINAL_PROMPT '0' and without NODE_TEST_CONTEXT>), now = Date.now })` with the state helpers `stateFile(project)` = `path.join(ctx.CENTRAL, 'suite', project + '.json')`, `loadState(project)` (a bad or missing file gives `{ v: 1, running: null, branches: {} }`) and `updateState(project, fn)` mirrored from `sprint-merge.mjs`.
3. In `branch-suite.mjs`, add `branchesOf(proj, cache)` → `[ctx.pipelineBase(proj), ...sprint branches]`, where the sprint branches are the `branch` of each `ctx.longSprints(proj.group, cache)` entry with `active: true`, plus each entry with `active: false` whose sprint in `ctx.sprintsLoad(proj.group)` has the status `paused` and no errors (no group → none). `ctx.sprintsLoad` reads every sprint file and has no tick cache, so `branchesOf` calls it only when `longSprints` has an entry with `active: false`, and only when `tipsOf` reads (not on each tick). Add `tipsOf(proj, force)`: one `ctx.gitRaw(proj.root, ['ls-remote', 'origin', ...branches.map((b) => 'refs/heads/' + b)])` per project, at most once every `envMs('DASH_SUITE_LOOK_MS', 300000, 86400000)` unless `force`; it gives `{ ok: true, tips: { <branch>: sha } }` for the branches origin has. A failed read gives `{ ok: false, tips: <the last good map, for display only> }` and the next tick reads again (no 5-min wait after a failure).
4. In `branch-suite.mjs`, add `ensureSuiteTree(proj, branch, sha, last)` → `{ wt, made }` or a `stopped` result: `wt = ctx.worktreeOf(proj, suiteTreeName(branch))`. A missing folder: first write `worktree: wt` into the branch entry (the claim; a crash after it leaves a folder that the next run may use), then, under the root lock of dash push (`dashPushNow().busyOf/busySet`, checked and set with no await between; a busy lock → `{ busy: true }`, no job this tick), `gitIn(root, ['worktree', 'prune'])`, `gitIn(root, ['fetch', '-q', 'origin', '+refs/heads/<b>:refs/remotes/origin/<b>'])`, `gitIn(root, ['worktree', 'add', '--detach', wt, sha])`, and `made: true`. An existing folder is used only when `last.worktree === wt`, its git common dir is the project's (as `ensureWorktree()` checks) and `gitRaw(wt, ['symbolic-ref', '-q', 'HEAD'])` fails (a detached HEAD); else `stopped` with `<wt> is not the suite worktree of <branch>`. A claimed folder that is not a worktree (a crash during `worktree add`) → `gitIn(root, ['worktree', 'prune'])` under the root lock, then `stopped` with `<wt> is left from a stopped setup: remove it` when the folder is still there. A left `index.lock` (the check of `runScript()`) → `stopped`. An existing worktree with tracked changes (`gitRaw(wt, ['status', '--porcelain', '--untracked-files=no'])` not empty) → `stopped` with `<wt> has changes: commit or drop them`, and no checkout (untracked files are left: tests write them, and `checkout -f` does not remove them). For an existing worktree, the fetch runs in the worktree (`gitIn(wt, ['fetch', '-q', 'origin', '+refs/heads/<b>:refs/remotes/origin/<b>'])`, never in the main checkout without the root lock), then `gitIn(wt, ['checkout', '-q', '-f', '--detach', sha])`. When `.gitmodules` exists in `wt`, run `git submodule update --init --recursive` through the runner (20 min timeout, into the output file), not through `gitIn` (its timeout is short).
5. In `branch-suite.mjs`, add `installIn(wt, made, last, out)`: read `wt/.claude/bootstrap.json` (`stack.installCmd`, `stack.manifest`, `stack.lockfiles`); no command or no manifest file → `{ key: null }`; else the key of the blob ids (`gitRaw(wt, ['rev-parse', 'HEAD:<file>'])` per file); when `made` is false and the key equals `last.installKey` → no install; else run the command (split on spaces, as `auto-pipeline.sh` does) through the runner, 20 min timeout, into `out`. A failure gives `stopped` with `install failed: see <out>`.
6. In `branch-suite.mjs`, add `runJob(job)` (`job = { project, branch, sha, why }`), which never rejects (a catch saves `stopped`). Its first write, before any git command or child, is `running: { branch, sha, phase: 'setup', pid: null, startedAt }`; each child (submodules, install, full, flaky) sets `phase` and, through `onSpawn`, its `pid`, and sets `pid: null` when it ends. `onSpawn` first writes the child PID synchronously into the lock file `<wt>.suite-lock` (`writeFileSync` of a temp file and `renameSync`, as `noteChild()` of `sprint-merge.mjs` does), in the same synchronous turn as the `spawn()` call, and only then queues the state write; the lock file is removed when the child closes. Restart recovery reads a live PID from the state or from that lock file. A busy root lock in `ensureSuiteTree` writes `running: null` back and ends with no result (the old entry stays). It reads `prev` (the saved branch entry), runs `ensureSuiteTree` and `installIn`. It skips with `skipped` when `stack.commands.test` is empty or `wt/.claude/scripts/check-slot.mjs` is missing; else it runs `node .claude/scripts/check-slot.mjs full` in `wt` (timeout 4 h, the test line wait included; output `CENTRAL/suite/<project>-<suiteTreeName>.out`; at the claim, before the first child, `runJob` empties this file and deletes the `…-flaky-*.out` files of the branch, so the setup, install and suite output of this run only are in it, and no output of an earlier run is read). Exit 0 → `green` with `suiteCounts`. A timeout, or an exit code other than 0 and 1 → `stopped` with `the suite timed out` or `the suite ended with exit <code>: see <out>`. Exit 1 → `failedFiles(output, wt, testFiles, allFiles)` (`allFiles` = `gitRaw(wt, ['ls-files'])`, `testFiles` = those that match `TEST_FILE_RE`): none → `red` with the reason; empty `stack.commands.testScoped` → `red` with its reason; else each failed file runs alone, one after the other: `node .claude/scripts/check-slot.mjs one <file>` (timeout 1 h each; its own output file `…-flaky-<n>.out`). Each file is classified from its own exit code: exit 0 → the file goes to `flaky`; any other exit code or a timeout → the file goes to `failed` (with its line from the full run). Any file in `failed` → `red` (the reason names a file whose check ended with an exit code other than 1, `the flaky check of <file> ended with exit <code>`); all files in `flaky` → `flaky`. At the end one `updateState` writes the branch entry (`tip: sha` for `green`, `flaky`, `red` and `skipped`; a `stopped` result keeps the old `tip`, so the untested tip stays due; `startedAt`, `endedAt`, `result`, `counts`, `failed`, `flaky`, `reason`, `out`, `worktree: wt`, `installKey`, `noted`) and `running: null`, with `change = noteChange(prev.noted, result)`. After that write, `tell(proj, change, branch, next)` runs in its own try/catch (an error is logged with `redact()` and changes no state): `notifyMac(proj, { title: (proj.short || proj.name) + ' · suite ' + change, subtitle: branch, message })` (red: `<n> fail: <file>:<line>`, the first 2 files; green: `suite green again`).
7. In `branch-suite.mjs`, add `suiteTick(projects, cache)` (async, never rejects) and `runNow(project, branch)`. Off when `ctx.ENV.DASH_BRANCH_SUITE` is `0`, or when `ctx.ENV.DASH_TEST_TICK` is `1` and `DASH_BRANCH_SUITE` is not `1`. `suiteTick` returns without `holdsLock()`, while `job` is set, or when `lineNow(ctx.ENV, machineCores())` has a ticket with suite `full` or `e2e`. Restart recovery (any phase, all projects, before any start): a saved `running` with no `job` in memory and a live PID (the saved `pid`, or the PID in `<wt>.suite-lock`; `ctx.pidAlive`) → no new job this tick (a leftover child of an earlier dashboard still works in the worktree); with phase `setup`, no live PID and `startedAt` less than 5 minutes ago → no new job this tick (a git child of `gitIn` — fetch, `worktree add`, checkout — can still run; `gitIn` children are not tracked by PID, and 5 minutes is longer than their timeout); else with no live PID in either place → write that branch as `stopped` with `the run ended without a result (dashboard restart)` and `running: null` (`noted` and `tip` stay, so no notification repeats and the tip is due again after 1 hour). Then for the pipeline projects (`hasPipeline`) in order, read the tips (a project whose read gives `ok: false` gets no start) and take the first branch whose `dueBranch()` gives `due`; right before the start, check `job` again and set `job` with no await between (the claim), then start `runJob` (not awaited by the tick); when it ends, clear `job` and start the `queued` request, if any: it reads the tip again with `tipsOf(proj, true)` and drops the request with a log line when the read fails or the branch is gone. `runNow` checks the body branch with `branchesOf` (404), `tipsOf(proj, true)` (502 when the read fails, 404 when origin has no such branch), `holdsLock()` (409), a saved `running` with a live PID and no `job` (409, the leftover text), and only after its last await decides in one synchronous block (no await between the check and the set of `job` or `queued`, so two requests that ran their tip reads at the same time get consistent answers) the codes of Contracts: no `job` → claim and start; `job` of the same branch → `running`; `queued` of the same branch → `queued`; an empty `queued` → set it (`queued`); else 409. The wait time is `envMs('DASH_SUITE_MS', 3600000, 7 * 86400000)` of `core/env.mjs`. Give `{ suiteTick, runNow, view }`, where `view(projects)` builds the `branches` list of `GET /api/suite` from the state files and the last tips (`due` from `dueBranch()`, `running`, `queued`).
8. In `apps/dashboard/features/test-line/routes.mjs`, add `holdsLock`, `fence`, `pipelineBase`, `worktreeOf`, `gitIn`, `gitRaw`, `dashPushNow`, `longSprints`, `sprintsLoad`, `loadJson`, `notifyMac`, `CENTRAL` and `pidAlive` to `TEST_LINE_NEEDS`; change the signature to `testLineRoutes(ctx, { suite = branchSuite(ctx, {}) } = {})`; add the rows `GET /api/suite` (200 `{ branches: suite.view(ctx.allProjects()) }`, 500 `{ error: 'suite error' }` on an error) and `POST /api/suite/run` (the codes of Contracts from `suite.runNow()`); return `{ routes, suite }`. Update the doc comment.
9. In `apps/dashboard/server.mjs`, add `suiteNow: () => features['test-line'].suite` to `CTX`. In `apps/dashboard/features/watcher/watcher.mjs`, add `suiteNow` to `WATCHER_NEEDS` and, in `watchTick()` right after the `fleet.tick(projects)` line, `try { await ctx.suiteNow().suiteTick(projects, cache); } catch (e) { if (e === LOST_LOCK) throw e; console.log('watcher: suite: ' + redact(e.message || e)); }`.
10. In `apps/dashboard/features/watcher/watcher-helpers.mjs` and `apps/dashboard/features/conductor/conductor-helpers.mjs`, add `DASH_BRANCH_SUITE: '0'` to the object of `envFor()`, before `...extra`.
11. In `apps/dashboard/features/test-line/drawer.js`, move the drawing into a helper so that every path of `renderTestLine()` (the error answer, the empty line, the table) ends with the "Branch suites" section from `GET /api/suite`: a table (Project, Branch, Result, Tip (7 characters), When, Failed or reason, a `▶ Run now` button with `data-project` and `data-branch`), only for the projects that `scopeHas()` holds; a failed `/api/suite` answer shows one line `Branch suites: the dashboard did not answer.`. Bind the buttons with `addEventListener` (POST `/api/suite/run`, show the error text of a 409 answer, then draw again). In `initTestLine()`, read `GET /api/suite` once at start and every 60 s, and set the class `tl-red` and the title `suite red: <project> <branch>, …` on `#hdmenuBtn` (the ⋯ button, always shown) and on `#testLineBtn` while a branch of a project that is not muted (`scopeMuted(project, ctx.state)` is false) is `red`; take the old titles back when none is. `drawer.js` imports `scopeMuted` from `../../page/js/shell/scope.js` (as `features/launch/launch-bar.js` imports `scopeHas`), so `page/js/main.js` does not change. The mark logic is one function `paintSuiteMark(branches)` placed below the `LINE_TITLE` line of `drawer.js` (the page test harness cuts the file from that line). Add `.tl-suite`, `.tl-red` and the result colors to `apps/dashboard/features/test-line/test-line.css` with the existing theme tokens; ▶ Run now is at least 44 px high under `(pointer: coarse)`.
12. Write the tests of the Tests section in `branch-suite.test.mjs`, `routes-test-line.test.mjs`, `dashboard-test-line.test.mjs` and `watcher-branch-suite.test.mjs`; add `'features/test-line/watcher-branch-suite.test.mjs': ['watcher']` to `KNOWN_USES` in `apps/dashboard/test/features.test.mjs` (the file imports `features/watcher/watcher-helpers.mjs`).
13. In `docs/plans-dashboard.md`, under `## Test line`, add the bullet list "Branch suites" (what runs, when, where, the results, the drawer rows, ▶ Run now, the notification, the two routes) with the example of the Goal, and add the env rows `DASH_BRANCH_SUITE`, `DASH_SUITE_MS` and `DASH_SUITE_LOOK_MS` to the env table next to `DASH_WATCH_MS`, and the same three values to the `--help` text of `apps/dashboard/server.mjs` (next to `DASH_WATCH_MS=<n>`). In `docs/roadmap.md`, add one parent plan line: "**Batched full suite**" with the link to `.plans/20261213-123700-batched-full-suite-parent.md`, the goal in one sentence, and "four plans; plan 1 (`.plans/20261213-123701-branch-suite-runner.md`) is written; plans 2 to 4 are not written yet".
14. Add the release note with `/changelog-entry` as `changelog.d/20261213-branch-suite-runner.yaml`.

## Tests

### Unit tests

In `apps/dashboard/features/test-line/branch-suite.test.mjs` (fake context over a temp folder, fake git answers, fake runner that records each call and writes a made-up output; mirror of `sprint-merge.test.mjs`):

- `suiteTreeName`: `main` and `sprint/lang-demo` give `suite-main-<8 hex>` and `suite-sprint-lang-demo-<8 hex>`; `sprint/a-b` and `sprint-a/b` give two different names.
- `dueBranch`: no last run → `due`; same tip, green, after 2 h → null; tip changed after 30 min (green) → null; tip changed after 61 min → `due`; tip changed after 2 min, red → null; same tip, stopped, after 61 min → `due`; same tip, stopped, after 30 min → null; no tip → null.
- `failedFiles`: a node output with two `test at` lines of one test file and one of another gives two entries with lines; a `test at` line of a helper file that is not in the test files is dropped; a Vitest output with ` FAIL  src/a.test.ts` gives that file; a TAP output with `location: '<root>/test/b.test.mjs:7:3'` gives `test/b.test.mjs` line 7; with the lists given to the function as `testFiles = ['pkg/test/helper.mjs']` and `allFiles = ['pkg/test/helper.mjs', 'test/helper.mjs']`, the name `test/helper.mjs` gives nothing (not `pkg/test/helper.mjs`), because `allFiles` has it; a green output gives `[]`.
- `suiteCounts`: one `ℹ` block gives its numbers; two blocks (two parts) give the sums; `# tests` TAP lines give their numbers; a text with none gives null.
- `noteChange(noted, result)`: noted green, red → `red`; noted red, red → null; noted red, flaky → `green`; noted red, green → `green`; noted green, green → null; none, red → `red`; any noted, stopped or skipped → null.
- notification sequences through `runJob`: red → stopped → green sends `red` then `suite green again`; red → stopped → red sends one `red` only (`noted` stays `red` across `stopped`).
- tick, due branch: a project with base `main` and a long sprint branch `sprint/lang-demo`, `main` tip changed 61 min after a green run → one job for `main` only; the runner gets `node .claude/scripts/check-slot.mjs full` in the suite worktree of `main`; the state has the new tip, `green`, the counts and `running: null`.
- tick, line busy: a ticket file with `suite: 'full'` in the throwaway `CHECK_SLOT_DIR` → no job. A ticket with `suite: 'one'` → the job starts.
- tick, one at a time: two due branches → the first tick starts one job; a tick while it runs starts nothing; the next tick after it ends starts the second.
- tick and runNow race: `runNow` during the `ls-remote` await of a tick → only one job starts (the claim).
- tick, no lock: `holdsLock()` false → no job and no state write.
- tick, off: `DASH_BRANCH_SUITE=0` → no job; `DASH_TEST_TICK=1` alone → no job; with `DASH_BRANCH_SUITE=1` → a job.
- tick never rejects: a `gitRaw` that throws → `suiteTick` resolves, no job, no state write.
- tips: two ticks within `DASH_SUITE_LOOK_MS` read `ls-remote` once; a failed `ls-remote` → no start for that project, and the next tick reads again; `view()` still shows the last tips; `runNow` reads at once.
- branches: a group with an active long sprint, a paused long sprint, a proposed long sprint and a short sprint → `main` and the two `sprint/` branches of the active and the paused sprint only; a long sprint file with errors gives no branch; with no `active: false` entry, `sprintsLoad` is not called; two ticks with no tip read call it at most once.
- concurrent runNow: two requests for the same branch whose tip reads end in the same turn → one 202 `started` and one 200 `running`; two requests for two branches while a third runs → one 202 `queued` and one 409; three requests for three branches with no job → one `started`, one `queued`, one 409.
- spawn window: a saved `running` with `pid: null` and a live PID in `<wt>.suite-lock` → no new job (the restart came between the spawn and the state write); the lock file is written before `onSpawn` returns.
- worktree changes: an existing claimed worktree with a changed tracked file → `stopped` with the changes reason, no `checkout`; with only untracked files → the checkout runs.
- restart recovery, each phase: a saved `running` with phase `setup`, `install`, `full` or `flaky` and a live PID → no new job and `runNow` gives 409 with the leftover text; with a gone PID (for phase `setup`: and `startedAt` 5 minutes ago or more, see "setup recovery") → that branch is `stopped` with the restart reason, `running: null`, `tip` and `noted` unchanged, and the next tick after 1 h runs it again at the same tip.
- start write: the first state write of `runJob` has `running` with phase `setup` before any git call; a busy root lock → `running: null` again and the old entry stays; a run that throws after the start → `stopped`, the old `tip` stays (the untested tip is due later).
- exit codes: a full run with exit 2, or a timeout → `stopped` with its reason, no flaky check, no notification; a flaky check of one file that times out → that file in `failed`, `red`, with its reason.
- flaky check per file: two failed files `a` and `b` → two `one` calls, one per file (never one call with both); `a` exits 0 and `b` exits 1 → `flaky: [a]`, `failed: [b]`; both exit 0 → `flaky`; a `one` call whose output has no failure marker but exits 1 → that file in `failed`.
- output per run: a red run, then a green run of the same branch → the green result has the counts of the second output only, and no `…-flaky-*.out` of the first run is left.
- setup recovery: a saved `running` with phase `setup`, no live PID and `startedAt` 1 minute ago → no new job; 6 minutes ago → `stopped` with the restart reason.
- notify error: a `notifyMac` that throws after the final write → the saved result stays `red` (not `stopped`), and the error is logged.
- environment: the env that the runner gets has no `NODE_TEST_CONTEXT` when `ctx.ENV` has one.
- queued request: the branch is gone from origin when the first job ends → the request is dropped and no job starts; a tip read that fails at that moment → dropped too.
- flaky check: the full run exits 1 with `test at test/a.test.mjs:12:1`; the `one` run exits 0 → `flaky: ['test/a.test.mjs']`, no notification. The `one` run exits 1 with that file → `red`, `failed: [{ file: 'test/a.test.mjs', line: 12 }]`, one notification with `1 fail: test/a.test.mjs:12`. Two failed files where only `b` fails again → `failed` has `b`, `flaky` has `a`.
- no failed test file: exit 1 with no marker → `red` with `no failed test file found in the output`, no `one` run; an empty `testScoped` → `red` with its reason, no `one` run.
- notifications: green → red → red → one notification; red → green → `suite green again`; `notifyMac` gets `proj` (the mute rule lives there).
- install: `installCmd: 'pnpm install'` and `manifest: 'package.json'` → the runner gets `pnpm install` before the suite; a second run with the same blob ids in the same worktree → no install; another blob id → install; a worktree that was made again (`made: true`) with the same key → install; an install exit 1 → `stopped`, no suite run.
- skipped: an empty `stack.commands.test` → `skipped` with the reason, no runner call; no `check-slot.mjs` in the worktree → `skipped`.
- worktree: a missing folder → `worktree add --detach <wt> <sha>` under the root lock (`busySet` true, then false); a busy root lock → no job this tick; an existing folder that the state names, detached → `checkout -q -f --detach <sha>`; an existing folder that the state does not name, or with a branch HEAD, or of another repo → `stopped`, no checkout; a left `index.lock` → `stopped`.
- runNow: each code of Contracts: unknown project 404; a branch that origin does not have 404; a failed tip read 502; no watcher lock 409; started 202; the same branch running 200 `running`; another branch running → 202 `queued`, and it starts after the first job ends; the same branch queued 200 `queued`; a third branch while one waits → 409.
- real child, timeout: `suiteRunner()` on a temp script that traps SIGTERM, writes `term` to a file and exits → with a 200 ms timeout, `timedOut: true`, the file says `term`, and the PID is gone; a script that ignores SIGTERM is gone after the SIGKILL (the test sets the 30 s grace through an option of `suiteRunner`, for example 300 ms).
- real child, exit: `node -e "process.exit(3)"` → `{ code: 3, timedOut: false }`.

In `apps/dashboard/features/test-line/routes-test-line.test.mjs` (a fake `suite` passed as the second argument):

- the needs test lists the new keys (a context without `CENTRAL` names it).
- `GET /api/suite` gives the `branches` of `suite.view()`; a `view()` that throws gives 500.
- `POST /api/suite/run` passes `project` and `branch` to `suite.runNow()` and answers its code and body; a bad body gives 400 with no `runNow` call.

In `apps/dashboard/features/test-line/dashboard-test-line.test.mjs` (page; the `fetch` fake answers by URL): the drawer draws the Branch suites table with a red row and a `▶ Run now` button also when the line is empty and when `/api/test-line` fails; a click posts `{ project, branch }`; a 409 answer shows its error text; `#hdmenuBtn` and `#testLineBtn` get `tl-red` and the `suite red: …` title while a branch is red, and lose the class and get their old titles back when none is; a red branch of a muted project sets no mark; `#hdmenuBtn` with the Scout `flag` class keeps `flag` when `tl-red` is set and cleared.

### End-to-end tests

- `apps/dashboard/features/test-line/watcher-branch-suite.test.mjs`: servers from `tickServer()` of `features/watcher/watcher-helpers.mjs` (own HOME, `DASH_TEST_TICK=1`) with `extra` = `DASH_BRANCH_SUITE: '1'`, `DASH_SUITE_MS: '0'`, `DASH_SUITE_LOOK_MS: '0'`. One made-up pipeline project whose origin is a local bare repo. The files are committed and pushed to the bare repo's `main` (the suite worktree is checked out from origin, so an uncommitted file is not there): `.claude/scripts/check-slot.mjs` (a copy of the template), `.claude/bootstrap.json` with `stack.commands.test` = `node test/run.mjs` and `stack.commands.testScoped` = `node test/run.mjs <file>`, a test file `test/a.test.mjs`, and `test/run.mjs`, which reads a flag file `test/mode.txt` (committed): `pass` prints the `ℹ` lines and exits 0; `fail` prints `test at test/a.test.mjs:3:1` and exits 1, also for the one-file call (so the flaky check fails again).
  - One asked tick → wait with `until()` until `GET /api/suite` shows `main` `green` with the tip of the bare repo and `running: false`; the suite worktree folder exists.
  - A commit that sets `test/mode.txt` to `fail`, pushed to the bare repo, one tick → `red` with `test/a.test.mjs`, line 3.
  - `POST /api/suite/run`: bad body → 400; unknown project → 404; unknown branch → 404; the `main` branch → 202 `started`, then the result; a request with the header `Sec-Fetch-Site: cross-site` → 403 for `POST /api/suite/run` and `GET /api/suite`.
  - A second server from `tickServer()` with `extra` = `{}` (so `DASH_BRANCH_SUITE` is `0`) and its own made-up project (its own root and bare origin, never run before, so it is due): one tick, then `quiet()`, then `GET /api/suite` shows no run and `running: false`, and no suite worktree exists.
  - Each test waits until no job runs before it ends, removes its project (`unregister()`) and leaves the servers to the harness cleanup of `extraServers`.
  - Note: `envFor(h, p, q, extra)` takes the HOME, the port, the QA port and the extra env.

### Harness constraints

- The Mac notification: test servers set `DASH_NO_NOTIFY=1`, so the end-to-end test cannot see it. The unit tests check the `notifyMac` calls with a fake context.
- The real `pnpm install` and a real GitHub origin: not in tests. The unit tests use a fake runner for the install; the end-to-end test uses a local bare repo as origin.
- The 1-hour wait and the 5-minute tip read: the end-to-end test sets `DASH_SUITE_MS=0` and `DASH_SUITE_LOOK_MS=0`; the unit tests give `now`.
- A suite child that outlives a dashboard restart under launchd: not in tests; the unit test of the restart recovery uses a fake `pidAlive`.

### AI output

None — no line is about text an AI model writes.

## Browser test

- Routes: `/` → ⋯ → 🧪 Test line (the drawer in the side pane).
- Siblings: the Fleet drawer and the Scout drawer (other side pane drawers with tables), to check that the section does not break the side pane layout.
- Same in every place: None — no line says the same behavior holds in several places.
- Widths: 1440 px and 390 px with touch.
- Account and data: make a throwaway HOME `<tmp>/home` and the made-up project `acme-web` with a local bare origin, as in the end-to-end test (the same committed files, `test/mode.txt` = `fail` for a red row). Register it by writing `<tmp>/home/.claude/pipeline-projects.json` = `{ "projects": [{ "name": "acme-web", "root": "<tmp>/acme-web" }] }`. Start the test dashboard from the repo root with `DASH_PORT=4911 HOME=<tmp>/home CHECK_SLOT_DIR=<tmp>/check-slots DASH_NO_OPEN=1 DASH_NO_SUMMARY=1 DASH_BRANCH_SUITE=1 DASH_SUITE_MS=0 DASH_SUITE_LOOK_MS=0 node apps/dashboard/server.mjs` (it starts with `DASH_PORT=`, so the run's allow rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` of `RUN_EXTRA_ALLOW` in `.claude/scripts/auto-pipeline.sh` matches it; `CHECK_SLOT_DIR` keeps its suite out of the machine's test line; the "Run a test dashboard by hand" row of `AGENTS.md`, with a free port if 4911 is taken: a stale test dashboard can hold it). Before the first click or post, check that every project root of its `GET /api/state` is in `<tmp>` (`apps/dashboard/AGENTS.md`, "A test dashboard proves it is its own before it writes") and link `<tmp>/home/Library/Keychains` only if a chat is needed (it is not). Stop it by its PID.
- What to compare: the old app on `http://127.0.0.1:4899` has no Branch suites section. The new code shows the section with the `main` row, the result, the tip and ▶ Run now, also when the line is empty; a click on ▶ Run now shows `running` and then the result; a red row marks the 🧪 Test line button. At 390 px the table scrolls inside the pane and ▶ Run now is at least 44 px high.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite.test.mjs apps/dashboard/features/test-line/routes-test-line.test.mjs apps/dashboard/features/test-line/dashboard-test-line.test.mjs apps/dashboard/test/features.test.mjs apps/dashboard/test/routes-watcher.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/watcher-branch-suite.test.mjs
grep -n "suiteNow" apps/dashboard/server.mjs
grep -n "suiteNow" apps/dashboard/features/watcher/watcher.mjs
grep -n "DASH_BRANCH_SUITE" apps/dashboard/features/watcher/watcher-helpers.mjs
grep -n "DASH_BRANCH_SUITE" apps/dashboard/features/conductor/conductor-helpers.mjs
grep -n "Branch suites" docs/plans-dashboard.md
grep -n "batched-full-suite-parent" docs/roadmap.md
```
