# Plan: The launch queue and the run actions out of server.mjs (route module `routes/launch.mjs`)

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md
- **Tickets**: orangegoran/claude-config#63
- **Sprint**: dashboard-split
- **Waits for**: claude-config plan 20261206-210252-dashboard-routes-github merged

## Goal

Plan 3c of the parent plan "Split the dashboard monolith" (item 3, "The other server areas out"). Plan 2 (`.plans/done/20261206-155243-dashboard-server-context.md`, PR #76) added the shared server context `CTX`, the folder `apps/dashboard/routes/`, the factory form `<area>Routes(ctx)`, the key list `<AREA>_NEEDS` and the startup check `contextProblems()`. Plan 3a (`.plans/20261206-160714-dashboard-routes-sprints.md`) adds `routes/sprints.mjs`, and plan 3b (`.plans/20261206-210252-dashboard-routes-github.md`) adds `routes/github.mjs`. This plan moves the launch queue and the run actions into `apps/dashboard/routes/launch.mjs`:

- the eleven rows of the parent's item 3c: the `*` rows `/api/lanes`, `/api/lanes-all`, `/api/log`, `/api/report`; the `GET` row `/api/launch-gate`; the `POST` rows `/api/launch`, `/api/launch-gate`, `/api/unqueue`, `/api/launch-generic`, `/api/clear-run`, `/api/resume`, `/api/cleanup`;
- the section `// ---------- launch queue ----------` (the queue files, the gate, the start lock, the queue check), except `planWaits()`, which reads the watcher state;
- the pipeline and generic launch functions of the section `// ---------- actions ----------` (`dashLog`, `launches`, `runLauncher`, `skipNames`, `modeFlag`, `launchPipeline`, `resumeFlag`, `launchGeneric`, `clearGenericRun`), `cleanup()` of the onboarding section, and `runLanes()` and `lanesFixPrompt()` of the registry section.

The module owns the state of the launch line (the `launches` map, the start lock, the last gate result, the queue check flags). The watcher, the per-project data of `/api/state` and the test tick call it through the module object `launch` (`launch.queueTick()`, `launch.gateNow()`, …), as the ledger and the watcher call `sprints.*` after plan 3a.

No endpoint changes its path, method, request or answer. Nothing changes for the user.

## Example, end to end

1. The owner selects plans `demo-a` and `demo-b` of project `demo` and clicks ▶ Launch. The page sends `POST /api/launch` with `{ project: 'demo', items: [{ slug: 'demo-a', mode: 'pr' }, { slug: 'demo-b', mode: 'pr' }] }`.
2. `findRoute(ROUTES, 'POST', '/api/launch')` finds the row. The row now comes from `launch.routes`, which `launchRoutes(CTX)` in `routes/launch.mjs` gave at startup.
3. The handler writes `launch-queue/demo/demo-a.json` and `launch-queue/demo/demo-b.json` under `ctx.CENTRAL` (the module's `writeItem()`), calls its own `queueTick()` and answers `{ ok: true }`: the same body as today.
4. The queue check (`queueTick()` → `startFromLine()` in the module) reads the gate with `gateNow()`, finds `demo-a` first, and starts it with `launchPipeline()`. The plan row in `/api/state` shows `launch: { state: 'queued', position: 1, … }` for `demo-b`, because `listPlans()` in `server.mjs` calls `launch.readQueue()` and `launch.queuedLaunch()`.
5. A minute later the watcher's start step for `Waits for` plans runs its gate check in the same start lock: `launch.withStartLock(() => launch.gateNow(projects) …)`. Two starts cannot run at the same time, as today.
6. A developer who forgets to put `listPlans` into `CTX` sees `Bad server context: launch needs listPlans` at startup, and the server exits with code 1.

## Context

- Parent plan sections: Goal, Decisions taken by the owner (modules first, no framework; one area at a time), Plans in order (item 3, child 3c), Answered decisions ("Plan 2: where the route modules live").
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: UI library (after the page split). The scope of the child plans 3d to 3f (written one at a time, from the parent plan).
- Old data: none. The plan moves code and changes no stored file or shape (the queue files, `launch-gate.json`, `launch-last.json`, the generic run records keep their paths and shapes).
- No open pipeline tickets: `gh issue list --label from-pipeline --state open --json number,title --limit 100` gave `[]` (2026-12-07).
- Base: `main` after PR #76 (plan 2) and PR #72 (plan 4, the page loader). Plan 3a runs now; plan 3b waits for 3a; this plan waits for 3b (the request), because all three change `CTX`, the context check and the end of `ROUTES` in `server.mjs`.

## Decisions taken for the owner

- **The module takes the whole launch-queue section and the launch functions, and owns their state; the server calls the module object `launch`.** Reason: the parent's item 3c names the sections "launch queue and actions"; plan 3a set the pattern for a section that other server code calls (`const sprints = sprintsRoutes(CTX)`, outside callers use `sprints.*`). Keeping the queue engine in `server.mjs` (the plan 3b pattern, "only the code of its rows") would leave about 300 of the section's lines in `server.mjs` (`sed -n '/^\/\/ ---------- launch queue/,/^\/\/ ---------- local changes/p' apps/dashboard/server.mjs` on `main`, 2026-12-07: lines 4581 to 4884), and the parent's goal is that one area lives in one file. The move changes no logic; the 25 `launch queue:` tests of `test/watcher.test.mjs` (`grep -c "^test('launch queue:" apps/dashboard/test/watcher.test.mjs`) prove the behaviour.
- **The module is `routes/launch.mjs` (`LAUNCH_NEEDS`, `launchRoutes(ctx)`, the module object `launch` in `server.mjs`).** Reason: every row and function is about starting a run (the line, the gate, ▶ Launch, Resume, Clean up, the generic launcher) or reading what a run wrote (its log, its report, the lanes that say what can start next).
- **`launchRoutes(ctx)` gives `{ routes, launches, launchPipeline, noteStart, loadLast, gateNow, withStartLock, itemFile, readQueue, queuedLaunch, queueTick, busy }`.** Reason: these are the names that `server.mjs` code outside the moved parts calls (`grep -n -w -E "launches|launchPipeline|noteStart|loadLast|gateNow|withStartLock|itemFile|readQueue|queuedLaunch|queueTick" apps/dashboard/server.mjs` on `main`, 2026-12-07: `listPlans()`, `prUpdateBusy()`, the watcher's start step in `watchProject()`, `startWatcher()`, `tickBusy()` and `runTestTick()`). `busy()` is new: it returns `queueing || queueAgain || queueNext > 0`, the three module flags that `tickBusy()` reads today.
- **What stays in `server.mjs`:** `planWaits()` (it reads the watcher maps `waitStatus` and `launchedNow`); the test tick (`testTicks`, `testTickChain`, `tickBusy`, `runTestTick`, the `/api/test/tick` row), because it runs the whole watcher tick; `queueOn`, `QUEUE_MS`, `PENDING_MS`, `STALE_RUN_MS`, `TEST_TICK` and `envMs` (the watcher reads them); `GAP_MS` (only the moved code reads it, but it is read from the environment with `envMs` next to `QUEUE_MS`, so it stays in the config block and goes through `CTX`); `logHistory()` and `logLine()` (they read the chat transcript parser `assistantItems`, `userItems`, `clip`, which plan 3e moves); `discover`, `saveLaunchers`, `MUTE_MAX`, `saveMute` and `cleanEntry` of the actions section (plan 3f, settings and the registry). The `/api/log` row moves and calls `ctx.logHistory`.
- **The queue constants that only the moved code reads move into the module:** `QUEUE_DIR`, `GATE_FILE`, `LAST_FILE` (built from `ctx.CENTRAL`, as `FLEET_FILE` in `routes/fleet.mjs`), `MIN_FREE_PCT`, `DEFAULT_MAX_RUNS`, `CRASH_FREE_MS`. Reason: `grep -n -w -E "QUEUE_DIR|GATE_FILE|LAST_FILE|MIN_FREE_PCT|DEFAULT_MAX_RUNS|CRASH_FREE_MS" apps/dashboard/server.mjs` (2026-12-07) shows only their declarations, the queue section and the `/api/launch-gate` row.
- **`CTX` gets new keys for the server names that the moved code reads**, and reuses the keys that plans 2, 3a and 3b already add. The new keys (each declared in `server.mjs`): `text`, `chatEnd`, `relatedEnv`, `pipelineModes`, `pipelineRunInfo`, `genericRunInfo`, `loadRuns`, `saveRuns`, `runExitFile`, `runReportFile`, `loadSummaries`, `saveSummaries`, `listPlans`, `invalidateState`, `takeLock`, `LOST_LOCK`, `queueOn`, `TEST_TICK`, `GAP_MS`, `PENDING_MS`, `PR_UPDATE_BUSY`, `logHistory`. Reused: `json`, `planPost`, `safeName`, `allProjects`, `loadJson`, `tilde`, `CENTRAL`, `ENV`, `loadMeta`, `holdsLock`, `fence` (plan 2); `STALE_RUN_MS` (plan 3a); `chats`, `pipelineLive`, `prUpdateHeld`, `worktreeOf` (plan 3b). A key that a merged plan already put into `CTX` is not added twice (step 4). The pure helpers are imported by the module itself: `runningCount`, `redact` (`../watch.mjs`), `localRepos` (`../run-rules.mjs`), `gateCheck`, `parseMemoryFree`, `queueOrder`, `itemAction`, `dropReason` (`../launch-gate.mjs`).
- **The functions declared above `CTX` that call the module (`listPlans()`, `prUpdateBusy()`, `watchProject()`, `startWatcher()`, `tickBusy()`, `runTestTick()`) read `launch` only when they run.** Reason: `const launch = launchRoutes(CTX)` is a module-level `const` near `ROUTES`; these functions run only on a request or a watcher tick (`server.listen` → `startWatcher()`), after the module is built. Plan 3a uses the same order for `sprints`.
- **The line `Waits for: … 20261206-210252-dashboard-routes-github merged` stays, against the parent's item 3 note "each waits for plan 2, not for the other child plans".** Reason: the conductor's request names it; plans 3a, 3b and 3c all change `CTX`, the context check and the end of `ROUTES`, and plan 3b already waits for 3a for the same reason.

## Drift fixed at implementation

- The launch line now follows the owner's start order (added after this plan was written): `startFromLine()` and `readQueue()` read `loadOrder()` and `startReady` of `server.mjs`, and import `byOrder()` and `firstBlocker()` from `../start-order.mjs`. Two more `CTX` keys: `loadOrder` and `startReadyNow` (a getter, because `refreshOrder()` assigns `startReady` again).
- `startFromLine()` and `queuedLaunch()` also read `parkedWorking()` (a chat parked in the background); it is in `CTX` since plan 3b.
- `writeJsonFile()` stays in `server.mjs` and goes into `CTX`: the start order (`refreshOrder()` and the `/api/start-order` row, both not moved) writes with it too.
- `testGateDelay()` (a test hook added after this plan) moves with the queue section; the watcher start step calls `launch.testGateDelay()`.
- `listPlans()` reads the last gate result (`slotWhy`, added after this plan): the module gives `lastGate()`, a getter, and `listPlans()` calls `launch.lastGate()`.
- More outside callers than the plan lists: `refreshOrder()` (`launch.readQueue()`) and the `/api/hold` row (`launch.queueTick()`).
- `launchRoutes(ctx)` gives two more keys for these callers: `lastGate` and `testGateDelay`.

## Hard rules

- **Restart after dashboard changes:** the plan changes `server.mjs` and adds a module it imports. The run works in a worktree, so it does not restart; the run report lists under Open items: "after the merge and `git pull`: run `npm run restart` (the live chats run under the chat relay and keep running)". The changelog entry says the same.
- **No npm dependencies:** the new module imports only Node built-ins and repo modules; `package.json` does not change.
- **Public repo: no private data:** code and made-up test values only (project `demo`, slugs `demo-a`, `demo-b`, temporary folders from `mkdtempSync`).
- **Global rules affect every project:** one comment line in `skills/bootstrap-project/scripts/verify.mjs` changes (the lanes JSON contract is in `apps/dashboard/routes/launch.mjs (lanesFixPrompt)` after the move); no rule, check or template output changes. No change to the root `CLAUDE.md` or the templates.
- **Never stop processes by name:** the unit tests start no process except a fake launcher script in a temporary folder, which ends by itself; `launcherAlive()` (a `pgrep -f` read, not a stop) is not called by the unit tests. The end-to-end tests use the existing `start()` / `stop()` helpers. The browser test stops its one test dashboard by its PID.
- **Tests for logic changes:** new `apps/dashboard/test/routes-launch.test.mjs`; in `apps/dashboard/test/dashboard.test.mjs` one new source-text case and the CTX case extended with `LAUNCH_NEEDS`. The 25 `launch queue:` tests and the other launch, resume, cleanup, lanes and log tests of `test/watcher.test.mjs` and `test/dashboard.test.mjs` run with no change and prove that the answers stay the same.
- **Docs: current state only:** the Server sentence and the parent plan line of `docs/roadmap.md`, the header comment of `apps/dashboard/launch-gate.mjs` (it names its caller), the parent plan's item 3c, in ASD-STE100. `apps/dashboard/AGENTS.md` does not change: its rules name `routes/` in general and `envFor()` of `test/watcher.test.mjs`.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/lanes`, `/api/lanes-all`, `/api/log`, `/api/report` | any (`*`) | Unchanged: local only (`BIND` and `LOOPBACK` check) and same-origin only (`crossSiteReason()`), both before the route lookup. `/api/lanes`, `/api/log` and `/api/report` check the project (and the slug), else 400. No rate limit (none today). |
| `/api/launch-gate` | GET | Unchanged, as above. |
| `/api/launch`, `/api/launch-gate`, `/api/unqueue` | POST | Unchanged, as above; each checks its body as today (a pipeline project and safe slugs; `maxRuns` 1 to 50; a project and a safe slug). |
| `/api/launch-generic`, `/api/clear-run`, `/api/resume`, `/api/cleanup` | POST | Unchanged, as above, and the `planPost()` check (a known project and a safe slug, else 400). |

No new endpoint.

## Contracts

None. The project has no shared contract source. The paths, methods, request bodies and answers of the eleven rows (twelve rows of `ROUTES`: `/api/launch-gate` has a GET and a POST row) do not change. Their callers (`page/app.js`: ▶ Launch, Remove from line, ⚙ Settings cap, the launcher setup, Clear, Resume, Clean up, the lanes view, the log and report tabs; `dash.mjs`, when it calls one of them) call the same paths. The queue files and the generic run records keep their paths and shapes.

## Reference implementation

- Closest existing pattern: plan 3a, `.plans/20261206-160714-dashboard-routes-sprints.md` (a section with outside callers: `routes/sprints.mjs`, the module object `sprints`, outside calls `sprints.load` and `sprints.tick`), and plan 2's merged `apps/dashboard/routes/fleet.mjs` (`FLEET_NEEDS`, `fleetRoutes(ctx)` → `{ routes, tick, … }`, module state inside the factory, `FLEET_FILE` built from `ctx.CENTRAL`). Plan 3b (`.plans/20261206-210252-dashboard-routes-github.md`) for the `CTX` key rules.
- Files read end to end: plans 3a and 3b; `apps/dashboard/routes/fleet.mjs` (head and factory shape); `apps/dashboard/router.mjs` (`contextProblems`); in `server.mjs` on `main` the sections `// ---------- actions ----------` and `// ---------- launch queue ----------`, `runLanes` and `lanesFixPrompt` of the registry section, `cleanup` of the onboarding section, the watcher constants block (`WATCH_MS` to `PENDING_MS`), the watcher's start step in `watchProject()`, `startWatcher()`, `prUpdateBusy()`, the `listPlans()` lines that read the queue, `logLine` and `logHistory`, the `// ---------- route table` section with `planPost`, `CTX`, the context check and the twelve rows; `apps/dashboard/test/routes-fleet.test.mjs` (the fake `ctx`); in `test/dashboard.test.mjs` the cases "the Scout and Fleet code lives in routes/…" and "CTX names every key that the route modules need, …".
- Mirror:
  - `routes/fleet.mjs` (`FLEET_NEEDS`, `fleetRoutes(ctx)` → `{ routes, tick, … }`) → `routes/launch.mjs` (`LAUNCH_NEEDS`, `launchRoutes(ctx)` → `{ routes, launches, …, queueTick, busy }`).
  - `const sprints = sprintsRoutes(CTX)` and the outside calls `sprints.*` (plan 3a) → `const launch = launchRoutes(CTX)` and `launch.*`.
  - `test/routes-fleet.test.mjs` (a fake `ctx` over a `mkdtempSync` folder, the `NEEDS` completeness check) → `test/routes-launch.test.mjs`.
- Deviations:
  - The module gives back a state object (`launches`, a `Map`) and not only functions — `listPlans()`, `prUpdateBusy()` and the watcher read and clear entries of it today; a function per use would change their code more.
  - One new function `busy()` that is not a moved function — `tickBusy()` reads three `let` flags of the moved section, and a module cannot give a live `let` value.

## Affected files

- `apps/dashboard/routes/launch.mjs` — new: `LAUNCH_NEEDS`, `launchRoutes(ctx)`; the moved functions, state, constants and the twelve rows.
- `apps/dashboard/server.mjs` — modified: the import of `./routes/launch.mjs`; the new `CTX` keys; `LAUNCH_NEEDS` in the context check; `const launch = launchRoutes(CTX)`; the twelve rows leave `ROUTES` (replaced by `...launch.routes`); the outside call sites use `launch.*`; the moved code and the now unused imports (`gateCheck`, `parseMemoryFree`, `queueOrder`, `itemAction`, `dropReason`, and any other that no remaining line reads) are deleted.
- `apps/dashboard/test/routes-launch.test.mjs` — new.
- `apps/dashboard/test/dashboard.test.mjs` — modified: one new source-text case; the CTX case reads `LAUNCH_NEEDS` too.
- `apps/dashboard/launch-gate.mjs` — modified: header comment only (`server.mjs reads the machine, …` → `routes/launch.mjs reads the machine, …`).
- `skills/bootstrap-project/scripts/verify.mjs` — modified: one comment only (`apps/dashboard/server.mjs (lanesFixPrompt)` → `apps/dashboard/routes/launch.mjs (lanesFixPrompt)`).
- `docs/roadmap.md` — modified: Architecture → Server names the launch module in the list of route modules; Parent plans → Split the dashboard monolith says plan 3c is built.
- `.plans/20261205-210714-dashboard-split-parent.md` — modified by this planning session (item 3c links this file and says what stays in `server.mjs`); the run changes nothing in it.
- `changelog.d/20261207-dashboard-routes-launch.yaml` — new: internal entry.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `launchRoutes()`, `LAUNCH_NEEDS` | `apps/dashboard/routes/launch.mjs` | named exports | `server.mjs` (`import { launchRoutes, LAUNCH_NEEDS } from './routes/launch.mjs';`), `test/routes-launch.test.mjs`, `test/dashboard.test.mjs` | `...launch.routes` in `ROUTES`; `contextProblems(CTX, LAUNCH_NEEDS, 'launch')` in the context check |
| `launch` (module object) | `server.mjs`, next to `const sprints = sprintsRoutes(CTX)` and `const github = githubRoutes(CTX)` | not exported | `ROUTES`, `listPlans()`, `prUpdateBusy()`, `watchProject()`, `startWatcher()`, `tickBusy()`, `runTestTick()` | none |
| The new `CTX` keys | `server.mjs` (each one's own declaration, all above `CTX`) | not exported | `routes/launch.mjs` through `ctx` | `CTX` and `LAUNCH_NEEDS` |

Load order: the declarations of the new keys are all above the route table (step 1 measures it with `grep -n -E "^const (text|chatEnd|relatedEnv|pipelineModes|pipelineRunInfo|genericRunInfo|loadRuns|saveRuns|runExitFile|runReportFile|loadSummaries|saveSummaries|listPlans|invalidateState|takeLock|LOST_LOCK|queueOn|TEST_TICK|GAP_MS|PENDING_MS|PR_UPDATE_BUSY|logHistory) " apps/dashboard/server.mjs` against `grep -n "^const CTX" apps/dashboard/server.mjs`). `startWatcher()` runs from `server.listen`, after `const launch` is set; the queue timer `setInterval(launch.queueTick, QUEUE_MS)` starts there. `scripts/docs-media.mjs` → `copyDashboard()` copies `apps/` recursively (plan 2 checked it), so the copy gets `routes/launch.mjs`.

## Breaking changes

- `server.mjs` loses the module-level names `dashLog`, `launches`, `runLauncher`, `skipNames`, `modeFlag`, `launchPipeline`, `resumeFlag`, `launchGeneric`, `clearGenericRun`, `cleanup`, `runLanes`, `lanesFixPrompt`, `QUEUE_DIR`, `GATE_FILE`, `LAST_FILE`, `MIN_FREE_PCT`, `DEFAULT_MAX_RUNS`, `CRASH_FREE_MS`, `writeJsonFile`, `itemFile`, `badQueueFiles`, `noteBadItem`, `checkItem`, `readItem`, `QUEUE_MODE`, `writeItem`, `removeItem`, `readQueue`, `loadGate`, `saveGate`, `loadLast`, `noteStart`, `machineNow`, `globalRunning`, `lastGate`, `gateNow`, `startChain`, `withStartLock`, `launcherAlive`, `queueDrop`, `lineGone`, `startFromLine`, `queueing`, `queueAgain`, `queueNext`, `queueTick`, `queuedLaunch`.
- Consumers inside `server.mjs` (`grep -n -w -E "launches|launchPipeline|noteStart|loadLast|gateNow|withStartLock|itemFile|readQueue|queuedLaunch|queueTick|queueing|queueAgain|queueNext" apps/dashboard/server.mjs`, 2026-12-07): `listPlans()` (`readQueue`, `launches`, `queuedLaunch`), `prUpdateBusy()` (`launches`), the start step in `watchProject()` (`launches`, `itemFile`, `gateNow`, `withStartLock`, `loadLast`, `noteStart`, `launchPipeline`), `startWatcher()` (`queueTick`), `tickBusy()` (the three flags), `runTestTick()` (`queueTick`): each changes to `launch.*` in step 5.
- Consumers outside (`grep -rn -l -E "runLauncher|launchGeneric|clearGenericRun|startFromLine|queueTick|writeItem|readQueue|gateNow|runLanes|lanesFixPrompt" apps docs scripts skills .claude/scripts test`, 2026-12-07): `server.mjs`; `test/bootstrap-project.test.mjs` has its own local `runLanes()` (another name, not changed); `skills/bootstrap-project/scripts/verify.mjs` names `server.mjs (lanesFixPrompt)` in a comment (step 6 changes it); `skills/bootstrap-project/references/contracts.md` names "the dashboard `runLauncher()`" with no file (still true, no change); `docs/plans-dashboard.md` names no moved function. No test reads the moved code from the `server.mjs` text (`grep -n "readFileSync(SCRIPT" apps/dashboard/test/dashboard.test.mjs` and the cases there, 2026-12-07).
- No endpoint answer changes.

## Steps

1. First open `apps/dashboard/router.mjs`, `CTX`, the context check, `ROUTES`, `routes/fleet.mjs`, `routes/sprints.mjs` and `routes/github.mjs` as plans 2, 3a and 3b merged them, and check the names this plan uses (`contextProblems`, `planPost`, the handler argument `c` with `res`, `url`, `slug`, `getProj`, `b` and `proj`, the twelve rows, `const sprints`, `const github`, the `CTX` keys of **Decisions**). Where the merged code differs from the plan files, follow the merged code and write the difference in the run report; check again, on the merged `server.mjs`, the `CTX` keys of **Decisions** and every outside caller of **Breaking changes** (`grep -n -w -E "launches|launchPipeline|noteStart|loadLast|gateNow|withStartLock|itemFile|readQueue|queuedLaunch|queueTick|queueing|queueAgain|queueNext" apps/dashboard/server.mjs`), and move every caller that the merged code has, also one that this plan does not list. Then measure: `grep -n -E "^// ---------- (actions|launch queue|local changes)" apps/dashboard/server.mjs`, and the load-order `grep` of **Wiring & registration**.
2. Create `apps/dashboard/routes/launch.mjs`. Header comment: what the module holds (the launch line of the whole computer: the queue files, the gate, the start lock and the queue check; ▶ Launch, Resume, Clean up, the generic launcher and its run record; the lanes, the run log and the run report rows), "The server gives its functions and paths in through the context (`server.mjs`, `CTX`); the watcher and `/api/state` call the module object `launch`", "Pure helpers: ../launch-gate.mjs, ../watch.mjs", "Guide: docs/plans-dashboard.md, \"Launch queue\"". Imports: the `node:fs`, `node:path`, `node:os`, `node:child_process` (`spawn`, `execFile`) and `node:crypto` (`randomBytes`) names that the moved code reads; `runningCount`, `redact` from `../watch.mjs`; `localRepos` from `../run-rules.mjs`; `gateCheck`, `parseMemoryFree`, `queueOrder`, `itemAction`, `dropReason` from `../launch-gate.mjs`. Export `LAUNCH_NEEDS` (every `ctx.` key the module reads, sorted as in **Decisions**) and `launchRoutes(ctx)` with a doc comment in ASD-STE100.
3. In `launchRoutes(ctx)`: paste the moved code of **Goal** (the actions functions, `cleanup`, `runLanes`, `lanesFixPrompt`, the queue constants with the three paths built from `ctx.CENTRAL`, the launch-queue section without `planWaits`), and change each server name to `ctx.<name>` (for example `ENV` → `ctx.ENV`, `chats` → `ctx.chats`, `listPlans` → `ctx.listPlans`, `json` → `ctx.json`). Add `const busy = () => queueing || queueAgain || queueNext > 0;`. Paste the twelve rows into `const routes = [ … ]` in their order of today, with the same handlers (`planPost` → `ctx.planPost`, `text` → `ctx.text`, `logHistory` → `ctx.logHistory`, `PR_UPDATE_BUSY` → `ctx.PR_UPDATE_BUSY`). Return `{ routes, launches, launchPipeline, noteStart, loadLast, gateNow, withStartLock, itemFile, readQueue, queuedLaunch, queueTick, busy }`.
4. In `apps/dashboard/server.mjs`: add `import { launchRoutes, LAUNCH_NEEDS } from './routes/launch.mjs';` next to the other route module imports. Add to `CTX` every key of `LAUNCH_NEEDS` that `CTX` does not hold yet (the new keys of **Decisions**, and a reused key that a merged plan did not add after all); a key is never added twice. Add `...contextProblems(CTX, LAUNCH_NEEDS, 'launch')` to `ctxErrs`. Add `const launch = launchRoutes(CTX);` after the other module objects. Replace the twelve rows in `ROUTES` with `...launch.routes` at the place of the first of them.
5. In `apps/dashboard/server.mjs`: change the outside call sites of **Breaking changes** to `launch.*`: in `listPlans()` `readQueue()`, `launches.get(…)` and `queuedLaunch(…)`; in `prUpdateBusy()` `launches.get(…)`; in the start step of `watchProject()` `launches.get(…)`, `itemFile(…)`, `withStartLock(…)`, `gateNow(…)`, `loadLast()`, `noteStart()`, `launchPipeline(…)`; in `startWatcher()` `setInterval(launch.queueTick, QUEUE_MS)`; in `tickBusy()` `launch.busy()` in place of `queueing || queueAgain || queueNext > 0`; in `runTestTick()` `await launch.queueTick()`. Then delete the moved code from `server.mjs` and the imports that no line reads now (check each with `grep -n -w <name> apps/dashboard/server.mjs`). A headless run cannot run `node --check` or `node -e` (`.claude/settings.json` allows `node --test*`, not these): the `node --test` runs of steps 7 to 9 load and check both files. Check for a server name in the module that was not changed to `ctx.`: `grep -n -w -E "ENV|chats|listPlans|json|planPost|text|chatEnd|relatedEnv|pipelineModes|pipelineRunInfo|genericRunInfo|loadRuns|saveRuns|runExitFile|runReportFile|loadSummaries|saveSummaries|invalidateState|takeLock|LOST_LOCK|queueOn|TEST_TICK|GAP_MS|PENDING_MS|PR_UPDATE_BUSY|logHistory|loadJson|tilde|CENTRAL|loadMeta|holdsLock|fence|STALE_RUN_MS|pipelineLive|prUpdateHeld|worktreeOf|safeName|allProjects" apps/dashboard/routes/launch.mjs` — every hit is `ctx.<name>`, a string, a comment, a key of an object literal or `LAUNCH_NEEDS`.
6. `apps/dashboard/launch-gate.mjs`: change the header comment `server.mjs reads the machine, the files and the plans, and gives the values here.` to `routes/launch.mjs reads the machine, the files and the plans, and gives the values here.` `skills/bootstrap-project/scripts/verify.mjs`: in the comment `// plan-lanes: … the JSON contract is in apps/dashboard/server.mjs (lanesFixPrompt)`, change the path to `apps/dashboard/routes/launch.mjs`.
7. Create `apps/dashboard/test/routes-launch.test.mjs` with the unit cases of **Tests** (a fake `ctx` as in `test/routes-fleet.test.mjs`). Run `node --test apps/dashboard/test/routes-launch.test.mjs`.
8. `apps/dashboard/test/dashboard.test.mjs`: add the source-text case of **Tests**; in "CTX names every key that the route modules need, …" import `LAUNCH_NEEDS` from `../routes/launch.mjs`, add it to the list of needed keys, and assert `server.includes("contextProblems(CTX, LAUNCH_NEEDS, 'launch')")` and that `if (ctxErrs.length)` comes before `const launch = launchRoutes(CTX);`. Run `node --test apps/dashboard/test/dashboard.test.mjs`.
9. Run `node --test apps/dashboard/test/watcher.test.mjs` (the 25 `launch queue:` cases and the launch, resume and cleanup cases): every case passes with no change.
10. `docs/roadmap.md`: in Architecture → Server, add the launch module to the list of route modules (for example "today Scout, Fleet, Sprints, GitHub and Launch", following the merged wording of 3a and 3b); in Parent plans → Split the dashboard monolith, say plan 3c (the launch queue and the run actions, `.plans/done/20261207-154301-dashboard-routes-launch.md`) is built.
11. Add the release note with `/changelog-entry`: `changelog.d/20261207-dashboard-routes-launch.yaml`, `kind: changed`, `audience: internal`, `scope: dashboard`, a `summary` and an `internal` text (`changelog-validate.mjs` needs both). The summary says that the server code of the launch queue and the run actions moved into `apps/dashboard/routes/launch.mjs`, that nothing changes for the user, and that the owner runs `npm run restart` after the merge and `git pull`. Run `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

`apps/dashboard/test/routes-launch.test.mjs` (each case makes its own fake `ctx` over its own `mkdtempSync` folder and removes the folder in a `finally`; every function key that a case must not call throws; `ctx.json` records `{ code, obj }`):

- The module imports only Node built-ins and repo modules (`node:` or `../` in each `import … from` of the source), as `test/routes-fleet.test.mjs` checks.

- `LAUNCH_NEEDS` lists every `ctx.<name>` that the module source reads (`/ctx\.([A-Za-z_]\w*)/g` over the source text), and no other: a key that the code reads and the list lacks fails. `contextProblems(fakeCtx, LAUNCH_NEEDS, 'launch')` is `[]`; without `listPlans` it is `['launch needs listPlans']`.
- `routes` holds exactly the twelve rows (method and path), and `routeProblems(routes)` is `[]`.
- `POST /api/launch-gate` with `maxRuns` `0`, `51`, `1.5` → 400 `maxRuns must be 1 to 50`; `7` → 200 `{ ok: true, maxRuns: 7 }` and `<CENTRAL>/launch-gate.json` holds `{ "maxRuns": 7 }`; then `GET /api/launch-gate` with `queueOn: () => false` and `GAP_MS: 30000` → `{ on: false, maxRuns: 7, minFreePct: 20, gapMs: 30000, gate: null, items: [] }` (the same fields as today's handler).
- `POST /api/launch` with `queueOn: () => true` and two items → 200, two files `launch-queue/demo/demo-a.json` and `demo-b.json` with `at` in batch order and the modes; `readQueue()` gives `demo-a` then `demo-b`; `queuedLaunch(readQueue(), 'demo/demo-b')` gives `position: 2`. A body with a bad slug → 400 `no valid plans`; a project with `hasPipeline: false` → 400 `not a pipeline project`; `prUpdateHeld: () => true` → 409 with `ctx.PR_UPDATE_BUSY`. (`queueTick` runs with `holdsLock: () => false` and `takeLock: () => false`, so it starts nothing.)
- `POST /api/unqueue` with `queueOn: () => false` → 409 `the launch queue is off`; with the queue on, after a `POST /api/launch` of `demo-a` in the same case → `{ ok: true, removed: true }`, and the file is gone; again → `removed: false`.
- A bad queue file (`launch-queue/demo/bad.json` with text `{`) is skipped by `readQueue()` and stays on disk.
- `POST /api/clear-run` with `genericRunInfo: () => ({ live: true })` → `{ ok: false, output: 'Run is still live — not clearing.' }`; with `live: false` → `ok: true`, and the run record of the slug is gone from `saveRuns`'s argument.
- `GET /api/lanes` for a project with `hasLanes: false` → 400 `no lane analyzer for this project`. `GET /api/lanes-all` with one of two projects without lanes → 409, `missing` names it with `ctx.tilde(root)`, and `prompt` starts with `Add a plan lane checker to this repo`.
- `GET /api/report` for a slug with no report file → the text `(no report yet)` through `ctx.text`.
- `busy()`: with `queueOn: () => true`, `holdsLock: () => true` and an empty line, two calls `const p = queueTick(); queueTick();` → after `await p`, `busy()` is `true` (the second call scheduled a follow-up check, `queueNext` is 1); then poll `busy()` every 10 ms for at most 2 s: it becomes `false` (the follow-up ran).

`apps/dashboard/test/dashboard.test.mjs`:

- New: "the launch queue and the run actions live in routes/launch.mjs: server.mjs only calls launch.*" — `server.mjs` has no `const startFromLine`, `const runLauncher`, `const launchGeneric`, `const cleanup =`, `const runLanes`, no `path: '/api/launch'`, `path: '/api/unqueue'`, `path: '/api/resume'`, `path: '/api/cleanup'`, `path: '/api/lanes'`, and holds `...launch.routes`, `launch.queueTick`, `launch.withStartLock(` and `launch.busy()`; `planWaits` and `runTestTick` stay in `server.mjs`.
- Changed: "CTX names every key that the route modules need, …" reads `LAUNCH_NEEDS` too (step 8).

### End-to-end tests

- No new end-to-end case: no endpoint changes. The existing cases are the proof that the answers and the queue behaviour stay the same: the 25 `launch queue:` tests of `test/watcher.test.mjs` (batch order, the gate, the gap, the start lock between the line and the watcher, a second server on the same HOME, a restart, a bad queue file, the fixed 500), and the launch, resume, cleanup, lanes and log cases of `test/watcher.test.mjs` and `test/dashboard.test.mjs`.
- The startup check of `CTX`: every test that starts a server starts it, so a missing key fails the whole suite.

### Harness constraints

- A unit test cannot import the real `CTX`: `server.mjs` starts listening when it is imported. The unit tests use a fake `ctx`; the end-to-end suites run the real one.
- The real gate reads the CPU load and the memory; the server tests set `DASH_LOAD_FILE` and `DASH_LAUNCH_GAP_MS: '0'` (`envFor()` in `test/watcher.test.mjs`, rule of `apps/dashboard/AGENTS.md`). The unit tests do not call `machineNow()`.
- `launcherAlive()` runs `pgrep`; only the end-to-end case "an old mark with no launcher goes back in line and starts" reaches it.

### AI output

None.

## Browser test

- Routes: `/dashboard` with the made-up project `demo`: select plans `demo-a` and `demo-b` and click ▶ Launch (both show in line as `#1` and `#2`, because the gate is closed), Remove from line on `demo-b`, open ⚙ Settings and save the run cap 4, open the log and report tabs of plan `demo-done`, and the lanes view of `demo`.
- Siblings: Resume and Clean up of the finished run `demo-done`; the generic launcher setup, a generic launch and Clear of project `demo-gen`.
- Same in every place: None. No line says that one behavior holds in several places.
- Widths: 1440 px only; no screen changes, so 390 px gives nothing new.
- Account and data: follow `~/.claude/browser-usability-test/projects/plans-dashboard/notes.md` (no accounts, no login). One test dashboard from this tree, never the owner's dashboard on 4899 (its clicks would write the real `launch-gate.json`, run a real `--cleanup` or start real runs). A headless run has no allow rule for a second checkout of `origin/main` (`git worktree add` is not allowed; `DASH_PORT=* node apps/dashboard/server.mjs*` starts only this tree's server), so the "before" side is the expected result of each step below, taken from today's handlers and the existing tests, not a second dashboard. The test dashboard has its own fixture folder with its own HOME: a registry of `demo` (a temporary git repo with `.claude/scripts/auto-pipeline.sh` that prints its arguments and exits 0 for `--cleanup`, else sleeps 2 s; `.claude/scripts/plan-lanes.mjs` that prints a fixed JSON with one lane; plan files `demo-a.md`, `demo-b.md`; a finished run report `.plans/auto-runs/demo-done.md` with its `.log` and plan `demo-done.md`) and of `demo-gen` (a generic project with the launcher `echo hi`). It starts with `DASH_PORT=<free port> QA_REPORTS_PORT=<another free port> DASH_NO_SUMMARY=1 DASH_NO_OPEN=1 DASH_WATCH_MS=60000 DASH_TEST_TICK=1 DASH_LOAD_FILE=<folder>/busy.json HOME=<folder>/home node apps/dashboard/server.mjs` (`busy.json` holds `{ "load": 99, "cores": 1, "memFree": 50 }`, so the gate stays closed and no tick runs by itself; `DASH_TEST_TICK=1` keeps the timers off). Check that both ports are free first. Before a click that writes, check that every project root of its `/api/state` is in its own folder (`apps/dashboard/AGENTS.md`). A fixture command that the headless run refuses (it has no allow rule; for example `git init` of the fixture repo) is not tried another way: write "browser test not run: <command> refused" on the Done and Open lines and in the run report. When the stop by PID is refused after the dashboard started, write its PID and port on the Open line, so the owner stops it.
- What to compare: each click against its expected result (the answers of today's handlers): after ▶ Launch both plans show in line as `#1` and `#2` with the gate's wait reason, and `GET /api/launch-gate` lists both items; after Remove from line only `demo-a` is in line (`removed: true`); the saved cap reads 4 after a reload and in `<folder>/home/.claude/pipeline-dashboard/launch-gate.json`; the log tab shows the fixture log lines and the report tab the fixture report text; the lanes view shows the one fixture lane; Clean up answers with the fake script's output (`--cleanup demo-done`); Resume answers `{ ok: true }`; the generic launch starts `echo hi` and Clear answers `Run record and log cleared.`. No error line in the page, and no 4xx or 5xx answer except the ones named. Stop the dashboard by its PID.

## How to verify

```bash
node --test apps/dashboard/test/routes-launch.test.mjs
node --test apps/dashboard/test/dashboard.test.mjs
node --test apps/dashboard/test/watcher.test.mjs
grep -n "launchRoutes(CTX)" apps/dashboard/server.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
npm test
```
