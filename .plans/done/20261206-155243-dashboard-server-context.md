# Plan: The shared server context, and the Scout and Fleet areas out of server.mjs

- **Base**: main
- **Parent**: .plans/20261205-210714-dashboard-split-parent.md
- **Tickets**: orangegoran/claude-config#61
- **Sprint**: dashboard-split
- **Waits for**: claude-config plan 20261205-210714-dashboard-route-table merged

## Goal

Plan 2 of the parent plan "Split the dashboard monolith". After plan 1 (`.plans/20261205-210714-dashboard-route-table.md`), every endpoint of `apps/dashboard/server.mjs` is one row of `ROUTES`, but the handlers and their functions are still in `server.mjs`. This plan adds the shared server context (`CTX`): one object that `server.mjs` builds once and gives to a route module, in the same way `CONDUCTOR_IO` gives file access to `conductor.mjs`. Then the Scout area and the Fleet area move, with their rows, their functions and their module state, into `apps/dashboard/routes/scout.mjs` and `apps/dashboard/routes/fleet.mjs`. `server.mjs` only builds `CTX`, calls the two factories and puts their rows into `ROUTES`.

No endpoint changes its path, method, request or answer. Nothing changes for the user.

## Example, end to end

1. The owner opens the 🔭 Scout drawer. The page sends `GET /api/scout`.
2. `findRoute(ROUTES, 'GET', '/api/scout')` (plan 1) finds the row `{ method: 'GET', path: '/api/scout', handler }`. The row now comes from `scout.routes`, which `scoutRoutes(CTX)` in `routes/scout.mjs` gave at startup.
3. The handler calls `status()` in `routes/scout.mjs`. It reads `~/.claude/scout.json` through `CTX.HOME`, `CTX.loadJson` and `CTX.projByName`, and answers with `CTX.json(res, 200, …)`: the same body as today.
4. A developer who forgets to put `chatMessage` into `CTX` sees `Bad server context: scout needs chatMessage` at startup, and the server exits with code 1 (the same way as a bad route table in plan 1). The error does not wait for the first click on Confirm.

## Context

- Parent plan sections: Goal, Decisions taken by the owner (modules first, no framework; one area at a time), Plans in order (item 2), Open decisions ("Plan 2: where the route modules live").
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: UI library (after the page split, plans 5 to 10). The areas of plan 3.

## Decisions taken for the owner

- **The route modules live in a new folder `apps/dashboard/routes/`** (parent open decision "Plan 2: where the route modules live"). Reason: `apps/dashboard/fleet.mjs` already exists (the pure wave helpers), so a flat route module for Fleet needs a second name such as `fleet-routes.mjs`; one folder keeps the area name as the file name, and it separates modules that do IO from the pure helper modules next to `server.mjs`.
- **A route module is a factory: `export function <area>Routes(ctx)` gives `{ routes, …functions }`, and it exports `<AREA>_NEEDS`, the list of context keys it reads.** Reason: the module state (`scoutChild`, `lastTemplates`, `selfMemo`, `fleetBadLogged`) lives in the factory closure, one copy per server; `server.mjs` checks the keys at startup (`contextProblems()`), so a missing key stops the server at once, not at the first request.
- **A route module imports Node built-ins (`node:fs`, `node:path`, `node:child_process`) and the pure helper modules itself; it takes from `CTX` only what lives in `server.mjs`** (server functions, server state, paths and `ENV`). Reason: `CONDUCTOR_IO` exists because `conductor.mjs` must stay pure for its tests; a route module does IO by nature, and the paths in `CTX` already let a unit test point it at a temporary folder.
- **Scout and Fleet in one plan, as the parent says.** Reason: both are mostly a move of code that the existing end-to-end tests already cover (`dashboard.test.mjs` Scout and Fleet tests, `watcher.test.mjs` fleet wave tests); the context work is small.

## Hard rules

- **Restart after dashboard changes:** the plan changes `server.mjs` and adds modules it imports. The run works in a worktree, so it does not restart; the run report lists under Open items: "after the merge and `git pull`: run `pgrep -fl chat-relay.mjs`; run `npm run restart` only when it shows that the live chats run under the relay". The changelog entry says the same.
- **No npm dependencies:** the new modules import only Node built-ins and repo modules; `package.json` does not change.
- **Public repo: no private data:** code and made-up test values only (project `demo`, profile `demo-scout`, temporary folders from `mkdtempSync`).
- **Global rules affect every project:** not touched; no change to the root `CLAUDE.md`, `skills/` or the bootstrap templates.
- **Never stop processes by name:** the unit tests start no process (`scoutRun()` is tested only on its refusal path, which spawns nothing). The end-to-end tests use the existing `start()` / `stop()` helpers. The browser test stops its two test dashboards by their PID.
- **Tests for logic changes:** new `apps/dashboard/test/routes-scout.test.mjs` and `apps/dashboard/test/routes-fleet.test.mjs`; new `contextProblems()` cases in `apps/dashboard/test/router.test.mjs` (created by plan 1); one new source-text case in `apps/dashboard/test/dashboard.test.mjs`. The existing Scout and Fleet tests of `dashboard.test.mjs` and `watcher.test.mjs` run with no change and prove that the answers stay the same.
- **Docs: current state only:** one rule in `apps/dashboard/AGENTS.md` and its `templatesState()` example path, the header comment of `apps/dashboard/fleet.mjs`, and the Server line and the parent plan line of `docs/roadmap.md`, in ASD-STE100.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/scout`, `/api/fleet` | GET | Unchanged: local only (`BIND` and `LOOPBACK` check) and same-origin only (`crossSiteReason()`), both before the route lookup. No rate limit (none today). |
| `/api/scout/run`, `/api/scout/unmute`, `/api/fleet` | POST | Unchanged, as above. |
| `/api/scout/confirm`, `/api/scout/dismiss` | POST | Unchanged, as above, and the `planPost()` check (a known project and a safe slug, else 400). |

No new endpoint.

## Contracts

None. The project has no shared contract source. The paths, methods, request bodies and answers of the seven Scout and Fleet rows do not change. The page (`page/app.js`: `openScout()`, `renderScout()`, `renderFleet()`), `dash.mjs` and Shipyard call the same paths.

## Reference implementation

- Closest existing pattern: a module that `server.mjs` imports and gives its IO to: `apps/dashboard/conductor.mjs` with `CONDUCTOR_IO` (`server.mjs`, the object above `LEDGER_MAX`), used as `noteRecover(CONDUCTOR_IO, f)`, `readLines(CONDUCTOR_IO, f)`, `writeIfUnchanged(CONDUCTOR_IO, …)`. And plan 1's router: `ROUTES`, `findRoute()`, `routeProblems()` and the startup check `Bad route table:` with `process.exit(1)`.
- Files read end to end: the Scout section of `server.mjs` (from `// --- the 🔭 Scout drawer` to `scoutRun`), the scout proposal section (`scoutConfirmPrompt` to `scoutDismiss`), the fleet section (from `// ---------- fleet waves ----------` to the end of `fleetView`), `CONDUCTOR_IO`, `json`, `body`, `safeName`, the request handler; the head of `conductor.mjs`, `sprints.mjs` and `fleet.mjs`; the plan 1 file; the Scout and Fleet tests of `test/dashboard.test.mjs`; `copyDashboard()` of `scripts/docs-media.mjs`.
- Mirror:
  - `CONDUCTOR_IO` (one object of server functions, built once in `server.mjs`) → `CTX` in `server.mjs`.
  - `routeProblems()` + the startup check of plan 1 → `contextProblems()` in `router.mjs` + the same startup check for `CTX`.
  - the `/api/scout…` and `/api/fleet` rows of plan 1's `ROUTES` → `scout.routes` and `fleet.routes`, spread into `ROUTES`.
  - `test/plan-tree.test.mjs` (`node:test`, `node:assert/strict`, one file per module) → `test/routes-scout.test.mjs`, `test/routes-fleet.test.mjs`.
- Deviations:
  - The route modules import Node built-ins (`conductor.mjs` and `sprints.mjs` have no imports) — they do IO by nature; the paths come from `CTX`, so a test points them at a temporary folder.
  - The test files are named `routes-<area>.test.mjs`, not `test/routes/<area>.test.mjs` — `npm test` runs `apps/*/test/*.test.mjs` and does not look into sub-folders.

## Affected files

- `apps/dashboard/router.mjs` — modified: new `contextProblems(ctx, needs, area)`.
- `apps/dashboard/routes/scout.mjs` — new: `SCOUT_NEEDS`, `scoutRoutes(ctx)`; the Scout functions and the proposal functions move here.
- `apps/dashboard/routes/fleet.mjs` — new: `FLEET_NEEDS`, `fleetRoutes(ctx)`; the fleet wave functions move here.
- `apps/dashboard/server.mjs` — modified: imports from `./routes/scout.mjs` and `./routes/fleet.mjs`; `CTX`; the context check; the seven Scout and Fleet rows leave `ROUTES` (replaced by `...scout.routes, ...fleet.routes`); the watcher calls `fleet.tick(projects)`; the moved code and the now unused imports are deleted.
- `apps/dashboard/fleet.mjs` — modified: header comment only (`server.mjs, section "fleet waves"` → `routes/fleet.mjs`).
- `apps/dashboard/test/router.test.mjs` — modified: `contextProblems()` cases.
- `apps/dashboard/test/routes-scout.test.mjs` — new.
- `apps/dashboard/test/routes-fleet.test.mjs` — new.
- `apps/dashboard/test/dashboard.test.mjs` — modified: one new source-text case, and the `notifyMac(` guard of the mute test also reads `routes/*.mjs` (below).
- `apps/dashboard/AGENTS.md` — modified: one new rule; plan 1's rule "A new endpoint is one row of `ROUTES`" names route modules and gets a new example; the example of "A background git check takes no lock" becomes `templatesState()` in `routes/fleet.mjs`.
- `docs/roadmap.md` — modified: Architecture → Server names `CTX` and `apps/dashboard/routes/`; Parent plans → Split the dashboard monolith says plan 2 is built.
- `changelog.d/20261206-dashboard-server-context.yaml` — new: internal entry.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `contextProblems()` | `apps/dashboard/router.mjs` | named export | `server.mjs` (added to the plan 1 import `{ findRoute, routeProblems }`), `test/router.test.mjs` | none |
| `scoutRoutes()`, `SCOUT_NEEDS` | `apps/dashboard/routes/scout.mjs` | named exports | `server.mjs` (`import { scoutRoutes, SCOUT_NEEDS } from './routes/scout.mjs';`), `test/routes-scout.test.mjs` | `...scout.routes` in `ROUTES`; `SCOUT_NEEDS` in the context check |
| `fleetRoutes()`, `FLEET_NEEDS` | `apps/dashboard/routes/fleet.mjs` | named exports | `server.mjs` (`import { fleetRoutes, FLEET_NEEDS } from './routes/fleet.mjs';`), `test/routes-fleet.test.mjs` | `...fleet.routes` in `ROUTES`; `FLEET_NEEDS` in the context check; `fleet.tick(projects)` in `watchTick` (today `fleetTick(projects)`) |
| `CTX` | `server.mjs`, below the plan 1 wrappers (`planPost`, `chatPost`, `chatGet`), above `ROUTES` | not exported | `scoutRoutes(CTX)`, `fleetRoutes(CTX)` | the context check |

Load order: `CTX`, `scout` and `fleet` are module-level `const`s near `ROUTES`, below every function they name (`chatMessage`, `archivePlan`, `bootstrapUpgrade`, … are all declared above the request handler). `watchTick` calls `fleet.tick` only after `server.listen` → `startWatcher()` → `setTimeout(…, 2000)`, so `fleet` is set by then. `scripts/docs-media.mjs` → `copyDashboard()` copies `apps/` recursively and skips only `apps/<app>/test` and `node_modules`, so the copy gets `routes/`.

## Breaking changes

- `server.mjs` loses the module-level names `scoutStatus`, `scoutUnmute`, `scoutRun`, `scoutRunning`, `scoutInstalled`, `awsProfiles`, `logTail`, `scoutChild`, `SCOUT_*`, `scoutConfirmPrompt`, `scoutProposal`, `scoutConfirm`, `scoutDismiss`, `FLEET_*`, `lastTemplates`, `selfMemo`, `fleetSelf`, `fleetBadLogged`, `isoNow`, `blankFleet`, `loadFleet`, `writeFleet`, `saveFleet`, `templatesState`, `fleetTick`, `fleetAction`, `fleetView`. Consumers (`grep -rln -E "scoutStatus|scoutRun|scoutUnmute|fleetView|fleetAction|templatesState|fleetTick|SCOUT_|FLEET_|lastTemplates|awsProfiles|logTail|scoutConfirm|scoutDismiss" apps test scripts docs skills .claude/scripts`, 2026-12-06): no test reads these names out of the `server.mjs` source (`pageBlock(server, …)` reads only `/api/insights`, `PR_JQ`, `refreshPrList` and `taskLines`); `apps/dashboard/AGENTS.md` names `templatesState()` in `server.mjs` (updated in step 10); `SCOUT_NO_NOTIFY`, `FLEET_HASH_FILE`, `FLEET_UPGRADE_LOG` in the tests are environment names of the scout and of a fake script, not server names; `apps/scout/` and `page/app.js` have their own names (`SCOUT_TITLE`, `FLEET_TITLE`).
- `ownsWatcher()` stays in `server.mjs`: `ownsConductors()` uses it.
- No endpoint answer changes.

## Steps

1. First open `apps/dashboard/router.mjs` and `ROUTES` in `server.mjs` as plan 1 merged them, and check the names this plan uses (`findRoute`, `routeProblems`, `planPost`, the handler argument `c`, the seven Scout and Fleet rows). Where the merged code differs from the plan 1 file, follow the merged code and write the difference in the run report. Then, in `apps/dashboard/router.mjs`, add `export function contextProblems(ctx, needs, area)` with a doc comment in ASD-STE100: gives one text `<area> needs <key>` for each key of `needs` whose value in `ctx` is `undefined` (a key with `null`, `0` or `''` is present), in the order of `needs`, each missing key once (a key that `needs` names twice gives one text); `[]` when all are present; one text `<area> has no context` when `ctx` is not an object. Add its cases (**Tests → Unit tests**) to `apps/dashboard/test/router.test.mjs`. Run `node --test apps/dashboard/test/router.test.mjs`.
2. Create `apps/dashboard/routes/scout.mjs`. Header comment: what the module holds (the 🔭 Scout drawer and the scout proposals), "The server gives its functions and paths in through the context (`server.mjs`, `CTX`)", "Guide: docs/scout.md". Imports: the `node:fs` functions the moved code calls (`readFileSync`, `writeFileSync`, `existsSync`, `mkdirSync`, `openSync`, `closeSync`, `readSync`, `statSync`), `path` from `node:path`, `spawn` from `node:child_process`, `plistScript` from `../restart.mjs`, `NOTIFIERS` from `../../scout/scout.mjs`. Then:
   - `export const SCOUT_NEEDS = ['json', 'planPost', 'safeName', 'projByName', 'loadJson', 'tilde', 'HOME', 'CENTRAL', 'DASH_REPO', 'ENV', 'loadMeta', 'saveMeta', 'loadChat', 'saveChat', 'chatMessage', 'archivePlan'];`
   - `export function scoutRoutes(ctx)`: inside, the `SCOUT_CFG`, `SCOUT_LOG`, `SCOUT_SCRIPT`, `SCOUT_PLIST`, `SCOUT_LOCK` paths built from `ctx.HOME`, `ctx.CENTRAL` and `ctx.DASH_REPO`; `let scoutChild = null`; then the bodies of `scoutRunning`, `awsProfiles`, `scoutInstalled`, `logTail`, `scoutStatus`, `scoutUnmute`, `scoutRun`, `scoutConfirmPrompt`, `scoutProposal`, `scoutConfirm`, `scoutDismiss`, copied as they are (keep their comments), with each server name read from `ctx` (`ctx.safeName`, `ctx.loadJson`, `ctx.projByName`, `ctx.tilde`, `ctx.ENV`, `ctx.loadMeta`, …). Give back `{ routes, status: scoutStatus, unmute: scoutUnmute, run: scoutRun, confirm: scoutConfirm, dismiss: scoutDismiss }`.
   - `routes` holds the five rows of plan 1's `ROUTES` for these paths, with the same method and the same handler bodies: `GET /api/scout`; `POST /api/scout/run`; `POST /api/scout/unmute`; `POST /api/scout/confirm` and `POST /api/scout/dismiss`, both `ctx.planPost(…)`.
   - Doc comments in ASD-STE100 on `scoutRoutes` and on each function it gives back.
   - Run `node --check apps/dashboard/routes/scout.mjs`. Then check for a server name that was not changed to `ctx.`: `grep -n -w -E "json|safeName|projByName|loadJson|tilde|loadMeta|saveMeta|loadChat|saveChat|chatMessage|archivePlan|planPost|HOME|CENTRAL|DASH_REPO|ENV" apps/dashboard/routes/scout.mjs` — every hit is `ctx.<name>`, a string, a comment or `SCOUT_NEEDS`.
3. Create `apps/dashboard/test/routes-scout.test.mjs` with the cases of **Tests → Unit tests** (a fake `ctx` over a `mkdtempSync` folder). Run `node --test apps/dashboard/test/routes-scout.test.mjs`.
4. Create `apps/dashboard/routes/fleet.mjs`. Header comment as in step 2, with "Guide: docs/plans-dashboard.md, \"Fleet waves\"" and "Pure helpers: ../fleet.mjs". Imports: the `node:fs` functions the moved code calls (`readFileSync`, `writeFileSync`, `mkdirSync`, `renameSync`), `path` from `node:path`, `execFileSync` from `node:child_process`, `redact` from `../watch.mjs`, `templatesHash` and `baseBranch` from `../../../skills/bootstrap-project/scripts/render.mjs`, `WAVES_KEPT`, `memberState`, `newWave`, `stepWave`, `fleetRows` from `../fleet.mjs`. Then:
   - `export const FLEET_NEEDS = ['json', 'allProjects', 'CENTRAL', 'WAVE_TEMPLATES', 'ownRepo', 'ownsWatcher', 'holdsLock', 'fence', 'bootstrapStatus', 'bootstrapStatusFresh', 'bootstrapRunOf', 'bootstrapUpgrade', 'bootstrapCache', 'startBootstrapCollect', 'prLists', 'addEvents', 'notifyMac'];`
   - `export function fleetRoutes(ctx)`: inside, `FLEET_FILE` from `ctx.CENTRAL`, `FLEET_PROJ`, `FLEET_BAD`, `FLEET_OTHER`, `FLEET_ACTIONS`, `let lastTemplates = null`, `selfMemo`, `let fleetBadLogged = false`, then the bodies of `fleetSelf`, `isoNow`, `blankFleet`, `loadFleet`, `writeFleet`, `saveFleet`, `templatesState`, `fleetTick`, `fleetAction`, `fleetView`, copied as they are (keep their comments and doc comments), with each server name read from `ctx` (`ctx.fence()`, `ctx.bootstrapCache.get(m.root)`, `ctx.prLists[m.root]`, `ctx.WAVE_TEMPLATES`, …). `ownsWatcher` stays in `server.mjs` and is `ctx.ownsWatcher`. `CTX.fence` is the server's own `fence` (no wrapper), so the error it throws is still `LOST_LOCK`, and the `e === LOST_LOCK` check in `watchTick` around `fleet.tick()` still works. Give back `{ routes, tick: fleetTick, action: fleetAction, view: fleetView, templatesState }`.
   - `routes` holds the two rows of plan 1's `ROUTES` for `/api/fleet`: `GET` (`fleetView()`) and `POST` (the `FLEET_ACTIONS` check → 400 `bad action`, else `fleetAction(b.action)`).
   - Run `node --check apps/dashboard/routes/fleet.mjs`. Then check for a server name that was not changed to `ctx.`: `grep -n -w -E "json|allProjects|ownRepo|ownsWatcher|holdsLock|fence|bootstrapStatus|bootstrapStatusFresh|bootstrapRunOf|bootstrapUpgrade|bootstrapCache|startBootstrapCollect|prLists|addEvents|notifyMac|WAVE_TEMPLATES|CENTRAL" apps/dashboard/routes/fleet.mjs` — every hit is `ctx.<name>`, a string, a comment or `FLEET_NEEDS`.
5. Create `apps/dashboard/test/routes-fleet.test.mjs` with the cases of **Tests → Unit tests**. Run `node --test apps/dashboard/test/routes-fleet.test.mjs`.
6. In `apps/dashboard/server.mjs`: add `contextProblems` to the plan 1 import from `./router.mjs`; add `import { scoutRoutes, SCOUT_NEEDS } from './routes/scout.mjs';` and `import { fleetRoutes, FLEET_NEEDS } from './routes/fleet.mjs';` next to it. Below the plan 1 wrappers and above `ROUTES`, add `CTX` with a doc comment in ASD-STE100 ("The shared server context: the server functions, state and paths that a route module of `routes/` reads. Built once; each module lists its keys in `<AREA>_NEEDS`."): `const CTX = Object.freeze({ json, planPost, safeName, projByName, allProjects, loadJson, tilde, HOME, CENTRAL, DASH_REPO, ENV, WAVE_TEMPLATES, loadMeta, saveMeta, loadChat, saveChat, chatMessage, archivePlan, ownRepo, ownsWatcher, holdsLock, fence, bootstrapStatus, bootstrapStatusFresh, bootstrapRunOf, bootstrapUpgrade, bootstrapCache, startBootstrapCollect, prLists, addEvents, notifyMac });`. Below it: the context check `const ctxErrs = [...contextProblems(CTX, SCOUT_NEEDS, 'scout'), ...contextProblems(CTX, FLEET_NEEDS, 'fleet')]; if (ctxErrs.length) { console.error('Bad server context:\n' + ctxErrs.join('\n')); process.exit(1); }`, then `const scout = scoutRoutes(CTX);` and `const fleet = fleetRoutes(CTX);`. Run `node --check apps/dashboard/server.mjs` (the old functions and rows still serve the requests; the tree builds).
7. In `server.mjs`, first delete the seven `/api/scout`, `/api/scout/run`, `/api/scout/unmute`, `/api/scout/confirm`, `/api/scout/dismiss` and `/api/fleet` (GET and POST) rows from `ROUTES`, and only then add `...scout.routes, ...fleet.routes` as the last items of `ROUTES` (with both, `routeProblems()` finds duplicate rows and the server does not start; `findRoute()` matches exact paths, so the row order does not change an answer). In `watchTick`, change `fleetTick(projects)` to `fleet.tick(projects)` (keep its `try`/`catch` with `LOST_LOCK`). Run `node --check apps/dashboard/server.mjs`.
8. In `server.mjs`, delete the moved code with its section comments: the Scout section (the `// --- the 🔭 Scout drawer …` comment and the code from `SCOUT_CFG` to the end of `scoutRun`; `unarchivePlan` directly below stays), the scout proposal section (the `// --- scout proposals …` comment lines and the code from `scoutConfirmPrompt` to the end of `scoutDismiss`), and the fleet section (the `// ---------- fleet waves ----------` comment lines and the code from `FLEET_FILE` to the end of `fleetView`), except `ownsWatcher` and its doc comment, which stay where they are. Delete the imports that only the moved code used: `plistScript` from `./restart.mjs`, `templatesHash` and `baseBranch` from `render.mjs`, and `WAVES_KEPT`, `memberState`, `newWave`, `stepWave`, `fleetRows` from `./fleet.mjs` — before each deletion, `grep -n -w <name> apps/dashboard/server.mjs` must show no use left (keep `NOTIFIERS`: `notifyMac` uses it). Then `grep -n -E "scoutStatus|fleetTick|templatesState|SCOUT_CFG|FLEET_FILE" apps/dashboard/server.mjs` gives no line. Run `node --check apps/dashboard/server.mjs`.
9. Run `node --test apps/dashboard/test/dashboard.test.mjs`, then `node --test apps/dashboard/test/watcher.test.mjs`, then `node --test apps/dashboard/test/conductor.test.mjs`, one at a time (`apps/dashboard/AGENTS.md`). Every existing test passes with no change. Then add the source-text case and the `notifyMac(` guard change of **Tests → End-to-end tests** to `dashboard.test.mjs` and run the file again.
10. In `apps/dashboard/AGENTS.md`: in plan 1's rule "**A new endpoint is one row of `ROUTES`.**", replace the `/api/scout` row example (it now lives in `routes/scout.mjs`) with the `/api/app` row (GET), and add "or of the `routes` of a route module (next rule)" after "one row of `ROUTES`" in its text. Change the example of "A background git check takes no lock" to "`templatesState()` in `routes/fleet.mjs`". Add one rule: "**An area's endpoints live in a route module of `routes/`.** `routes/<area>.mjs` exports `<AREA>_NEEDS` (the keys of `CTX` it reads) and `<area>Routes(ctx)`, which gives `{ routes, … }`; `server.mjs` gives it `CTX` and spreads its `routes` into `ROUTES`. A server function that a module needs goes into `CTX` and into `<AREA>_NEEDS`; the server does not start when a key is missing. Example: `routes/scout.mjs`." In `apps/dashboard/fleet.mjs`, change the header text `(server.mjs, section "fleet waves")` to `(routes/fleet.mjs)`.
11. In `docs/roadmap.md`, Architecture → **Server**, add one sentence after the plan 1 sentence about `ROUTES`: "An area's endpoints and functions can live in a route module of `apps/dashboard/routes/` (today Scout and Fleet), which gets the server functions through the shared context `CTX`." In Parent plans → **Split the dashboard monolith**, say that plan 2 (`.plans/done/20261206-155243-dashboard-server-context.md`) is built, in the same form as the plan 1 text that plan 1 left there, and make the status of every other plan in that line match the parent plan at that time (for example, plan 4 is written: `.plans/20261206-153220-dashboard-page-modules.md`); no text may say that a written plan is "not written yet". The count of plans ("Five plans" today) and the UI library text ("after plan 5" today) also follow the parent plan (today: ten plans; the UI library after the page split, plans 5 to 10).
12. Add the release note with `/changelog-entry`: `changelog.d/20261206-dashboard-server-context.yaml`, `kind: changed`, `audience: internal`, `scope: dashboard`, a `summary` and an `internal` text (`changelog-validate.mjs` needs both). The summary says that the Scout and Fleet server code moved into `apps/dashboard/routes/`, that nothing changes for the user, and that after the pull the owner runs `pgrep -fl chat-relay.mjs` and restarts the dashboard with `npm run restart` only when the live chats run under the relay.

## Tests

### Unit tests

In `apps/dashboard/test/router.test.mjs` (added to plan 1's file):

- `contextProblems({ a: 1, b: null }, ['a', 'b'], 'x')` → `[]` (`null` counts as present).
- `contextProblems({ a: 1 }, ['a', 'b', 'c'], 'scout')` → `['scout needs b', 'scout needs c']`, in that order.
- `contextProblems(null, ['a'], 'fleet')` → `['fleet has no context']`.
- `contextProblems({}, ['a', 'a'], 'x')` → `['x needs a']` (a duplicate key gives one text).

In `apps/dashboard/test/routes-scout.test.mjs` (`node:test`, `node:assert/strict`; a fake `ctx` with `HOME` and `CENTRAL` in a `mkdtempSync` folder, `safeName` as in `server.mjs`, `DASH_REPO` the real repo root, `ENV: process.env`, `loadJson` as in `server.mjs`, `tilde` as in `server.mjs`, `projByName: (n) => (n === 'demo' ? { name: 'demo' } : undefined)`, `planPost: (fn) => fn` (`scoutRoutes()` calls it while it builds the rows), and a function that throws for every other function key of `SCOUT_NEEDS` that a case must not call):

- `SCOUT_NEEDS` has every key the module reads: `contextProblems(fakeCtx, SCOUT_NEEDS, 'scout')` → `[]`, and a ctx with one key of `SCOUT_NEEDS` removed gives one problem (proves that the list is checked; the next case proves that it is complete).
- `SCOUT_NEEDS` is complete: the source of `routes/scout.mjs` (`readFileSync`) has no `ctx.<name>` whose name is not in `SCOUT_NEEDS` (collect the names with `/\bctx\.(\w+)/g`). A key that only a rarely used handler reads is checked too.
- `scoutRoutes(ctx).routes` has exactly the five rows `GET /api/scout`, `POST /api/scout/run`, `POST /api/scout/unmute`, `POST /api/scout/confirm`, `POST /api/scout/dismiss`, and `routeProblems(routes)` → `[]`.
- `status()` with no `scout.json` → `config: false`, `projects: []`, `running: false`, `script` ends with `/apps/scout/scout.mjs`.
- `status()` with `HOME/.claude/scout.json` = `{ projects: { demo: { checks: ['stuck-prs'], aws: { profile: 'demo-scout' } }, ghost: {} } }` and `HOME/.aws/config` = `[profile demo-scout]` → `demo` is `registered: true` with `aws.ok: true`; `ghost` is `registered: false`.
- `unmute({ project: 'nope', check: 'x' })` and `unmute({ project: '../demo', check: 'x' })` (a name that `safeName` refuses, so no state path is built) → `{ ok: false, output: 'Unknown project.' }`; `unmute({ project: 'demo', check: 'stuck-prs' })` with a `CENTRAL/state/demo/scout.json` that mutes it → `{ ok: true }`, and the file has `unmuted['check:stuck-prs']` and no `learn.mutedChecks['stuck-prs']`.
- `run()` with no `scout.json` → `{ ok: false }` with the "Set up" text, and no `scout.log` is made (no spawn).

In `apps/dashboard/test/routes-fleet.test.mjs` (a fake `ctx` with `CENTRAL` in a `mkdtempSync` folder, `WAVE_TEMPLATES` a temporary folder that is not a git repo, `allProjects: () => []`, `ownRepo: () => false`, `holdsLock: () => false`, `fence: () => { throw new Error('fence') }`, `ownsWatcher` per case, `json` a recorder of `(res, code, obj)`, `bootstrapCache: new Map()`, `prLists: {}`, and a function that throws for each other key of `FLEET_NEEDS`, so every key of `FLEET_NEEDS` is set):

- `contextProblems(fakeCtx, FLEET_NEEDS, 'fleet')` → `[]`.
- `FLEET_NEEDS` is complete: the source of `routes/fleet.mjs` has no `ctx.<name>` whose name is not in `FLEET_NEEDS` (the same check).
- `fleetRoutes(ctx).routes` has exactly `GET /api/fleet` and `POST /api/fleet`, and `routeProblems()` → `[]`.
- `templatesState()` on the folder that is not a git repo (the test deletes `process.env.GIT_DIR` and `process.env.GIT_WORK_TREE` first and puts them back after, so a git hook environment cannot point git at a repo) → `ready: false`, `why` starts with `the git check failed`.
- `action('pause')` with `ownsWatcher: () => false` → `{ ok: false, output: 'The fleet runs in the dashboard that runs the watcher.' }`, and no `bootstrap-fleet.json` is written.
- `action('pause')` with `ownsWatcher: () => true` → `{ ok: true }`, and `CENTRAL/bootstrap-fleet.json` has `paused: true` and `waves: []` (written by `writeFleet`, not `saveFleet`, because `holdsLock()` is false: the `fence` that throws proves it).
- `view()` with a `bootstrap-fleet.json` that is not JSON → `ready: false`, `why: 'bootstrap-fleet.json cannot be read: fix it or delete it'`, `wave: null`.
- The `POST /api/fleet` row handler with `b = { action: 'x' }` and a fake `res` → `ctx.json` is called with `400` and `{ error: 'bad action' }`.

### End-to-end tests

- In `apps/dashboard/test/dashboard.test.mjs`, test 'mute: the picker bell, the alert guard and the server callers': the `notifyMac(` guard (`assert.doesNotMatch(server, /notifyMac\((?!proj, |voice, )/)` and the count of at least 3) reads the text of `server.mjs` plus the text of each `apps/dashboard/routes/*.mjs` file, so the fleet notice (now `ctx.notifyMac(proj, …)` in `routes/fleet.mjs`) stays under the guard of the rule "A server notification names its project".
- In `apps/dashboard/test/dashboard.test.mjs`, one new top-level test: the source of `server.mjs` (`readFileSync(SCRIPT, 'utf8')`, as the other source-text tests) has no `const scoutStatus`, no `const fleetTick` and no `path: '/api/scout'` or `path: '/api/fleet'`, and has `...scout.routes` and `...fleet.routes`. This fails on the old code.
- No new HTTP case: the existing tests already call every moved row over HTTP and assert the answers, and they must pass with no change:
  - `GET /api/scout`, `POST /api/scout/run`: "the Scout drawer lists the missing setup steps, runs the scout and shows its last run and log", "the Scout drawer names the scout script…", "the Scout drawer counts the daily job as installed…".
  - `POST /api/scout/unmute`: "Unmute lets the scout count a muted check or finding again from now".
  - `POST /api/scout/confirm`, `POST /api/scout/dismiss`: the scout proposal test of `dashboard.test.mjs` (the `post('/api/scout/confirm', …)` and `post('/api/scout/dismiss', …)` cases).
  - `GET` and `POST /api/fleet`: "GET and POST /api/fleet with the watcher off…", "POST /api/fleet keeps the newest 20 waves…", "GET /api/fleet redacts the bootstrap status error…".
  - `fleet.tick()` from the watcher: the fleet wave tests of `test/watcher.test.mjs` (`w.fleet()` and `w.act()`).
- The startup check of `CTX`: every test that starts a server starts it, so a missing key fails the whole suite.

### Harness constraints

- A unit test cannot import the real `CTX`: `server.mjs` starts listening when it is imported. The unit tests use a fake `ctx`; the end-to-end suites run the real one.
- The unit tests do not run `run()` on its spawn path or `tick()` with a live wave: both start real processes or need the watcher lock. The end-to-end Scout test and the `watcher.test.mjs` fleet tests cover them.

### AI output

None. No line is about text an AI model writes.

## Browser test

- Routes: `/dashboard`, the 🔭 Scout drawer (open it; ▶ Run now is blocked with `page.route`), the 🚢 Fleet drawer (open it; the Pause and Resume buttons with the made-up data).
- Siblings: a plan card of a scout proposal (status `proposed` in the made-up `plan-meta.json`), with its Dismiss button (Confirm starts a chat: blocked with `page.route` on `POST /api/scout/confirm`, and checked by the end-to-end test).
- Same in every place: None. No line says that one behavior holds in several places.
- Widths: 1440 px only; no screen changes, so 390 px gives nothing new.
- Account and data: follow `~/.claude/browser-usability-test/projects/plans-dashboard/notes.md` (no accounts, no login). The old-vs-new compare runs on made-up data, as in plan 1: one fixture folder with a HOME (a registry of one made-up project `demo`, a `scout.json` for `demo`, a `plan-meta.json` with one `proposed` plan) and the project (a temporary git repo with two plan files), copied twice with `cp -R`, the registry of each copy written again so its `root` names its own copy. Old code: `git worktree` of `origin/main` (with plan 1 merged); new code: this worktree. Each with `DASH_NO_SUMMARY=1 DASH_NO_OPEN=1 DASH_WATCH_MS=0`, its own free `DASH_PORT` and `QA_REPORTS_PORT` (check that each port is free first), and its own copy as HOME. Before a click that writes, check that every project root of its `/api/state` is in its own copy (`apps/dashboard/AGENTS.md`). Block `POST /api/launch*`, `POST /api/registry`, `POST /api/scout/run` and `POST /api/scout/confirm` with `page.route`. Stop both dashboards by their PID.
- What to compare: the same clicks in the same order on both dashboards; the same Scout drawer text, the same Fleet drawer table and buttons, the same proposal card after Dismiss, no error line in the page, and the same status code for each request in the browser network log. Nothing must differ.

## How to verify

```bash
node --test apps/dashboard/test/router.test.mjs
node --test apps/dashboard/test/routes-scout.test.mjs
node --test apps/dashboard/test/routes-fleet.test.mjs
node --test apps/dashboard/test/dashboard.test.mjs
node --test apps/dashboard/test/watcher.test.mjs
node --test apps/dashboard/test/conductor.test.mjs
grep -n "const CTX = Object.freeze" apps/dashboard/server.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
npm test
```
