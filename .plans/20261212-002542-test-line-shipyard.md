# Plan: Shipyard: the test core budget setting, the test line view, and a launch gate that uses the budget

- **Base**: main
- **Parent**: .plans/20261211-202116-test-line-parent.md (plan 3)
- **Tickets**: orangeGoran/claude-config#195
- **Sprint**: test-line
- **Waits for**: claude-config plan 20261211-202116-test-line merged
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Plan 3 of the parent plan. Plan 1 makes the machine-wide test line in `check-slot.mjs`: tickets in `~/.cache/claude-check-slots/`, and a core budget from `<pool>/budget.json` (default `max(1, floor(cores ÷ 2), cores − 4)`, 10 on 14 cores). This plan gives the owner three things in the dashboard (Shipyard):

1. **The budget as a setting.** ⚙ Settings gets the card "Test cores (all projects)". A save writes `<pool>/budget.json`; "↺ default" deletes it.
2. **A view of the line.** The ⋯ menu, the ⌘K palette and the Shipyard View menu get "🧪 Test line": a drawer that shows the cores in use, the budget, and one row per test run in line order (who runs, who waits, how many cores, how long it waits).
3. **The launch gate uses the budget.** A plan starts only when the 1-minute CPU load is below the budget (10), not below the full core count (14).

Example, end to end (a 14-core Mac, no `budget.json`):

1. The owner opens ⚙ Settings. The card "Test cores (all projects)" shows an empty field with the placeholder `10` (the default), the hint `1–14; empty = default`, and the foot `Default 10 of 14 cores. Now: 10/10 cores in use, 2 runs wait.` (a `full` run of claude-config holds 10 cores with 5 parts and has 4 more parts in line; a `one` run of acme-web waits) with the button "🧪 Open the test line".
2. The owner types `8` and clicks "Save changes". The page sends `POST /api/test-budget {"cores": 8}`; the server writes `~/.cache/claude-check-slots/budget.json` = `{"cores": 8}` and answers `200 {"ok": true, "budget": 8, "saved": 8}`. The next check of every `check-slot.mjs` wrapper on the machine starts new tickets only while they fit in 8 cores; running tickets keep their cores until they end (plan 1).
3. The owner clicks "🧪 Open the test line". The drawer shows `10/8 cores in use · budget 8 of 14 cores` and the rows:
   - `1 · claude-config / 20261211-215548-test-line-guards · full · runs 5 of 12 parts (10 cores), 4 wait` (its parts started before the budget dropped and keep their cores; 3 parts ended)
   - `2 · acme-web · one · waits, needs 1 core · in line 1 min 12 s`
   The drawer draws again every 5 s.
4. The watcher checks the launch gate. The 1-minute load is 9.3. Before this plan the gate was open (9.3 < 14); now it is closed with the reason `CPU load 9.3/8`, and the queued plan row says `last check: CPU load 9.3/8 (run slots 2/6, CPU load 9.3/8, memory 41% free)`.
5. The owner clicks "↺ default" and "Save changes": `POST /api/test-budget {"cores": null}` deletes `budget.json`; the budget is 10 again.

## Context

- Parent plan sections: Goal, Owner decisions ("The budget": at most 10 of 14 cores, as a setting), Plans item 3.
- Plan 1 (`.plans/20261211-202116-test-line.md`, Context "One budget for the machine") fixes the budget file: `<pool>/budget.json`, `{"cores": <whole number ≥ 1>}`, read at each check; a missing or bad file means the default; a value above the core count is cut to the core count. This plan writes that file and nothing else of the pool.
- Plan 1 is not merged yet. The plan names its exports as they are in its run worktree today (`budgetOf(env, cores, dir)`, `coresInUse(dir, staleMs, budget)`, `enqueue(dir, parts, { afterSeq, holds })`, the private `ticketFiles`, `readLock`, `lockIsStale`). The `Waits for` line starts this plan only after plan 1 merged; step 1 checks the names again.
- Pipeline ticket #203 (`GET /api/launch-gate` did not answer within 20 s under load) has another cause (the gate counts the runs with one `listPlans()` per project). This plan does not merge it. The new `GET /api/test-line` reads only the pool folder, so the Settings card and the drawer stay fast under load.
- Overlap: `.plans/20261212-002636-launch-gate-answer-under-load.md` (#203) also changes `gateNow()` and the `GET /api/launch-gate` handler in `features/launch/routes.mjs`, the gate hint of `features/settings/panel.js` (it moves it into a pure `gateHintText`) and `features/watcher/watcher-launch-queue.test.mjs`. The two plans do not depend on each other; the second one to merge expects conflicts in these blocks. When `gateHintText` exists at implementation time, step 14 changes the hint there.
- Decisions taken for this plan: None from the owner in this session (the conductor's standing answer applies; see the next section).
- Open decisions this plan does not take: taking turns between runs (parent, Open decisions).

## Decisions taken for the owner

- **Who a ticket belongs to: the ticket names its suite, its repo root and its join time.** Plan 1's ticket has only `pid`, `start`, `need`, `part`, `parts`, `state`, `cores`. This plan adds `suite` (`full`, `e2e` or `one`), `root` (the git root where the child runs) and `at` (the join time, ms) to the ticket that `enqueue()` writes (template `check-slot.mjs`), and exports `lineTickets(dir, staleMs)`. Reason: the line view must say who runs and how long a run waits; the file mtime is the heartbeat, and `ps`/`lsof` per PID is slower and gives no repo for a worktree. A ticket with no `root` (a wrapper of plan 1 that is not upgraded yet) shows `pid <pid>`.
- **The dashboard takes the budget rule from the template script, it does not copy it.** `core/test-line.mjs` imports `budgetOf`, `coresInUse` and `lineTickets` from `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs` (the dashboard already imports `render.mjs` and `waves.mjs` of the same skill). Reason: one source for the default formula and the stale rule (Code rules: never duplicate a value that a module gives).
- **The pool folder:** `CHECK_SLOT_DIR` of the server environment, else `~/.cache/claude-check-slots` (the same rule as `main()` of `check-slot.mjs`). The dashboard does not read `CHECK_SLOT_BUDGET` (plan 1: a test hook of the script only). Reason: the dashboard must show and use the budget that the wrappers use.
- **The gate check uses the budget for the load only.** `gateCheck()` takes `budget` and compares `load < budget` (a missing `budget` falls back to `cores`). The run cap, the memory check and the gap do not change. The reason text is `CPU load <load>/<budget>`.
- **The setting range:** a whole number from 1 to the core count, or `null` for the default. Reason: plan 1 cuts a larger value to the core count anyway. The card shows the range (`1–<cores>`) beside the field, and an empty field shows the default as a placeholder and means the default (the same as "↺ default"). A field with text that is not a number (`validity.badInput`) is not empty: the save stops with the alert `Test cores: type a whole number from 1 to <cores>, or leave the field empty for the default.` and saves nothing. A saved value above the core count (another machine, a hand edit) shows as the cut budget with the note `saved <n>, cut to <cores> cores`.
- **The wait time:** plan 1's ticket records the join time only, not the start. So a run shows `in line <t>` (now − its first join time) only while none of its parts runs; a run with a running part shows no time. Reason: now − join time keeps growing after the start and is not a wait.
- **The grouping runs on the server.** `GET /api/test-line` groups the tickets into runs (`lineRuns()` of `features/test-line/line-rows.mjs`) and gives `runs` and `waitingRuns`. The drawer and the Settings card read them; no page code repeats the grouping. Reason: `apps/dashboard/AGENTS.md` (a page module does not import a feature file of another feature).
- **"🧪 Open the test line" on a Settings form with unsaved edits** asks `Leave settings without saving your changes?` first, as "＋ Add project" does (`panel.js`, the `addProj` handler).
- **Which project a run belongs to:** the real path (`realpathSync`) of the ticket `root` is compared with the real paths of each registry project's `root` (→ the project), its `worktrees` folder (→ the project and the folder name as the slug), then its `legacyWorktrees` folder (the flat folder of older runs; only when no other project matched, and only when exactly one registry project has that `legacyWorktrees` folder: projects with the same parent folder share it, and then the run shows its folder with no project). A path that cannot be resolved (deleted) is compared as it is. Reason: `git rev-parse --show-toplevel` gives a real path; a registry root can hold a symlink.
- **Where the view lives:** a drawer in the side pane, as 🚢 Fleet (the ⋯ menu button `testLineBtn`, the palette entry "Test line", a reload every 5 s with one timer), a button on the Settings card that opens it, and in Shipyard the View menu item "Test Line" (hook `toggleTestLine`, as "Fleet" and `toggleFleet`). No `?testline=1` link in this plan. Reason: Shipyard hides the ⋯ button (`useNativeMenu()` in `page/js/shell/keys.js`) and shows its items in the macOS menu bar, so the view needs its own menu item there; the new app build is an owner step (`npm run build-app`).
- **The project picker:** the drawer shows the rows of the projects that the picker holds; the runs of the other projects fold into one line `<n> runs of projects the picker hides: <k> cores`. The head line always counts all cores. Reason: the AGENTS rule "Every view follows the project picker", and the totals must still add up.
- **Old slot files:** the head line adds `· <n> old slot files (projects not upgraded)` when the pool has live `slot-*.lock` files; `coresInUse()` already counts them.
- **Endpoint access:** the two new endpoints have the access of every other dashboard endpoint (the loopback and cross-site checks of `server.mjs`, `crossSiteReason()`); no rate limit. Reason: the dashboard is a local, one-user server, and the budget write only changes how many test cores run.

## Hard rules

- **Restart after dashboard changes.** The change touches `apps/dashboard/` (core, features, page). The run is in a worktree, so its report lists `npm run restart` under Open items, after the merge and `git pull` in the main checkout.
- **No npm dependencies.** Node built-ins only; the page uses plain DOM code.
- **Public repo: no private data.** Tests use made-up projects (`acme-web`, `demo-api`) and temp folders; the pool folder is built from `os.homedir()` or `CHECK_SLOT_DIR` at run time; no path of the owner in code, docs or the release note. A ticket's `root` lives only in the local pool file.
- **Global rules affect every project.** The root `CLAUDE.md` and `skills/` rules do not change. The template `check-slot.mjs` changes (new ticket fields and one export): every bootstrapped project gets it with its next `/bootstrap-project --upgrade`. The new fields are additive; plan 1's readers ignore unknown fields.
- **Never stop processes by name.** The tests start the shared test dashboard of `dashboard-helpers.mjs` (stopped by its PID) and stop nothing else; the template self-test stops its wrappers by PID as today.
- **Tests for logic changes.** New tests: `features/test-line/line-rows.test.mjs`, `features/test-line/routes-test-line.test.mjs`, `features/test-line/dashboard-test-line.test.mjs`; changed: `features/launch/launch-gate.test.mjs`, the template `check-slot.selftest.mjs`.
- **Docs: current state only.** `docs/plans-dashboard.md` (Launch queue, a new section "Test line", the Environment row) and `references/contracts.md` (the ticket fields) describe the current state in ASD-STE100.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/test-line` | GET | as every dashboard endpoint: loopback only, local host name, no cross-site request (`server.mjs` `crossSiteReason()`); no rate limit |
| `/api/test-budget` | POST | the same; the body is `{"cores": <1..cores> \| null}` |

## Contracts

- `GET /api/test-line` → `200 { cores, budget, defaultBudget, saved, used, oldSlots, tickets, runs, waitingRuns }`:
  - `cores`: the core count of the machine, `machineCores()` (`os.availableParallelism()`, else `os.cpus().length`, as `main()` of `check-slot.mjs`). The launch gate uses the same `machineCores()` for the real machine (the `DASH_LOAD_FILE` test hook keeps its own `cores`), so the setting, the wrappers and the gate get the same budget.
  - `used`, `oldSlots` and `tickets` come from separate reads of the pool, so in one answer `used` can differ from the sum of the running tickets while a wrapper starts or ends a ticket; the next draw is right again. Tests do not assert that they are equal under change.
  - A ticket that joins the line again (plan 1: `ticket <number> was gone; in line again`) gets a new `at`, so `inLineMs` counts from that join.
  - `budget`: `budgetOf({}, cores, pool)`; `defaultBudget`: `budgetOf({}, cores, null)`; `saved`: the `cores` of a valid `budget.json`, else null.
  - `used`: `coresInUse(pool, 30000, budget)`; `oldSlots`: `liveOldSlots(pool, 30000)`, the count of `slot-<k>.lock` files that are not stale.
  - `tickets`: `lineTickets(pool, 30000)` in number order, each `{ number, pid, state, need, cores, part, parts, suite, root, at, project, slug, folder }`; `project` and `slug` come from the registry (`root` = a project root → `{ project, slug: null }`; `root` in the worktree folder of a project → `{ project, slug: <folder name> }`; the rule of Decisions, "Which project a run belongs to"); `folder` is `tilde(root)`, null when the ticket has no `root`.
  - `runs`: `lineRuns(tickets, Date.now())`, one item per run (the tickets with the same `pid` and `root`) in the order of its lowest ticket number: `{ place, project, slug, folder, suite, pid, parts, running, waiting, cores, need, inLineMs }` (`cores` = the sum of its running tickets; `need` = the need of its first waiting ticket, null when none waits; `inLineMs` = now − its lowest `at` only when `running` is 0, else null; null with no `at`). `waitingRuns`: the count of runs with `waiting` > 0.
  - A missing pool folder, or a folder with only `budget.json`, gives `used: 0`, `oldSlots: 0`, `tickets: []`, `runs: []`, `waitingRuns: 0` (and `saved` from the file). A ticket file that a wrapper renames or deletes during the read is skipped (`readLock` gives null), never a 500. An error → `500 { error: 'test line error' }` (the log line goes through `redact()`).
- `POST /api/test-budget` with `{"cores": n}`: `n` a whole number from 1 to `cores` → writes `<pool>/budget.json` = `{"cores": n}` through a temp file and a rename, answers `200 { ok: true, budget, saved }`; `{"cores": null}` → deletes the file, `200 { ok: true, budget: <default>, saved: null }`; any other value, a body with no `cores` key, or a body that is not an object (`[]`, `"x"`) → `400 { error: 'cores must be a whole number from 1 to <cores>, or null' }`; a write error → `500 { error: 'test line error' }`.
- `GET /api/launch-gate`: `gate` gets the key `budget`. `gateCheck()` takes `budget`; its reason is `CPU load <load>/<budget>`. `gateText()` shows `CPU load <load>/<budget ?? cores>`.
- Template `check-slot.mjs`: the ticket JSON gets `suite`, `root`, `at` (written by `enqueue()`); new exports `liveOldSlots(dir, staleMs)` (the count of live old slot files) and `lineTickets(dir, staleMs)` → the tickets that are not stale, in number order, each `{ number, pid, state, need, cores, part, parts, suite, root, at }` (missing fields are null). `references/contracts.md` section "Test line" names the fields.

## Reference implementation

- Closest existing pattern: the 🚢 Fleet drawer (`features/fleet/drawer.js`: a side-pane drawer with a 5 s reload, the picker filter, the ⋯ menu button and the palette entry) and its server test (`features/fleet/dashboard-fleet.test.mjs`); the Settings card "Runs at the same time (all projects)" in `features/settings/panel.js` `openSettings()` with `GET`/`POST /api/launch-gate` in `features/launch/routes.mjs` (`loadGate`, `saveGate`); a small route module: `features/fast-lane/routes.mjs`.
- Files read end to end for this plan: `core/launch-gate.mjs`; `features/settings/panel.js`; `features/launch/routes.mjs` (the launch queue block: `loadGate`, `saveGate`, `machineNow`, `globalRunning`, `gateNow`, the `/api/launch-gate` rows); `features/fast-lane/routes.mjs`; `features/index.mjs`; the head of `features/fleet/drawer.js` and of `features/fleet/routes.mjs`; `features/fleet/dashboard-fleet.test.mjs` (the access test and the drawer harness); the head of `features/launch/routes-launch.test.mjs` (`fakeCtx`); `features/launch/launch-gate.test.mjs` (the `gateCheck` and `gateText` cases); `apps/dashboard/AGENTS.md`; the plan-1 run worktree copy of `check-slot.mjs` (header, `budgetOf`, `needOf`, `readLock`, `lockIsStale`, `ticketFiles`, `coresInUse`, `enqueue`, `startHead`, `main()` up to the join); `server.mjs` `crossSiteReason()`; `docs/plans-dashboard.md` "Launch queue".
- Mirror:
  - `features/fleet/drawer.js` `initFleet`, `openFleet`, `renderFleet`, `FLEET_TITLE`, `fleetTimer` → `features/test-line/drawer.js` `initTestLine`, `openTestLine`, `renderTestLine`, `LINE_TITLE`, `lineTimer`.
  - `features/fast-lane/routes.mjs` `fastLaneRoutes(ctx)`, `FAST_LANE_NEEDS` → `features/test-line/routes.mjs` `testLineRoutes(ctx)`, `TEST_LINE_NEEDS`.
  - `features/fleet/fleet.mjs` `fleetRows` (pure rows) → `features/test-line/line-rows.mjs` `lineRuns`.
  - `launch/routes.mjs` `loadGate`/`saveGate` (a JSON file through `writeJsonFile`) → `core/test-line.mjs` `budgetNow`/`saveBudget`.
  - The "Runs at the same time" card and its `gateMax`/`gateSaved` dirty check → the "Test cores (all projects)" card with `budgetVal`/`budgetSaved`.
  - `dashboard-fleet.test.mjs` access test and drawer harness → `dashboard-test-line.test.mjs`.
- Deviations: the budget file lives in the pool folder, not in `CENTRAL` (plan 1 fixes the path; every wrapper reads it there); the budget write uses its own temp file + rename in `core/test-line.mjs`, not `ctx.writeJsonFile` (the pool is not a dashboard folder, and `core/` takes no context); the shared helper lives in `core/` (both `features/launch` and `features/test-line` use it, and a feature does not import another feature).

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs` — modified: `enqueue()` writes `suite`, `root`, `at`; `main()` passes them; new exports `lineTickets` and `liveOldSlots`; header comment (ticket JSON).
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs` — modified: cases for the new fields, `lineTickets` and `liveOldSlots`.
- `skills/bootstrap-project/references/contracts.md` — modified: section "Test line", the ticket file fields, `lineTickets` and `liveOldSlots`.
- `apps/dashboard/core/test-line.mjs` — new: `poolDir`, `machineCores`, `budgetNow`, `saveBudget`, `lineNow`.
- `apps/dashboard/core/launch-gate.mjs` — modified: `gateCheck` and `gateText` use `budget`.
- `apps/dashboard/features/launch/routes.mjs` — modified: `gateNow` reads the budget and passes it; `GET /api/launch-gate` gives `gate.budget`.
- `apps/dashboard/features/launch/launch-gate.test.mjs` — modified: the budget cases.
- `apps/dashboard/features/test-line/routes.mjs` — new: `TEST_LINE_NEEDS`, `testLineRoutes(ctx)` with `GET /api/test-line` and `POST /api/test-budget`.
- `apps/dashboard/features/test-line/line-rows.mjs` — new: `whoOf`, `lineRuns` (pure).
- `apps/dashboard/features/test-line/drawer.js` — new: the 🧪 Test line drawer.
- `apps/dashboard/features/test-line/test-line.css` — new: the drawer styles.
- `apps/dashboard/features/test-line/line-rows.test.mjs` — new.
- `apps/dashboard/features/test-line/routes-test-line.test.mjs` — new.
- `apps/dashboard/features/test-line/dashboard-test-line.test.mjs` — new.
- `apps/dashboard/features/index.mjs` — modified: the `test-line` entry.
- `apps/dashboard/features/launch/routes-launch.test.mjs` — modified: one `gateNow()` case with a budget file.
- `apps/dashboard/page/js/budget-card.js` — new: `budgetCardHtml`, `budgetChange` (pure, as `engine-card.js`).
- `apps/dashboard/test/budget-card.test.mjs` — new.
- `apps/dashboard/features/settings/panel.js` — modified: the "Test cores (all projects)" card (through `budget-card.js`), its save, the gate hint names the budget.
- `apps/dashboard/test/dashboard-sessions-page.test.mjs` — modified: the `settingsDirty` assertion takes the budget term.
- `apps/dashboard/features/palette/palette.js` — modified: the palette entry "Test line".
- `apps/dashboard/page/page.html` — modified: the ⋯ menu button `testLineBtn`.
- `apps/dashboard/page/js/main.js` — modified: the `FEATURE_PAGES['test-line']` binding, the hidden button when the feature is missing, the `initTestLine` call.
- `apps/dashboard/page/js/shell/keys.js` — modified: the Shipyard hook `toggleTestLine`.
- `apps/plans-mac/src/main.swift` — modified: the View menu item "Test Line" and its action.
- `apps/plans-mac/test/build.test.mjs` — modified: the hook contract list gets `toggleTestLine`.
- `apps/dashboard/test/page-modules-c.test.mjs` — modified: the hook key list gets `toggleTestLine`.
- `apps/dashboard/page/js/slot-wait.js` — modified: the doc comment example says `CPU load 4.1/10`.
- `apps/dashboard/features/conductor/conductor-helpers.mjs` — modified: `envFor()` sets `DASH_LOAD_FILE` to a calm load file (`{"load": 1, "cores": 8, "memFree": 80}`), as `features/watcher/watcher-helpers.mjs` does, so a real load at or over the budget never holds a gate start in a conductor test.
- `apps/dashboard/test/dashboard-helpers.mjs` — modified: the test server env sets `CHECK_SLOT_DIR` to a temp pool folder.
- `apps/dashboard/features/watcher/watcher-helpers.mjs` — modified: `envFor()` sets `CHECK_SLOT_DIR` to a temp pool folder (the server already has a temp HOME; the explicit folder keeps a `CHECK_SLOT_DIR` of the parent shell out).
- `apps/dashboard/features/watcher/watcher-hold.test.mjs` — modified: the high-load text is `CPU load 20.0/4` (the default budget of the load file's 8 cores).
- `apps/dashboard/features/watcher/watcher-launch-queue.test.mjs` — modified: the three high-load texts are `CPU load 20.0/4`; the exact key list of `gate` gets `budget`.
- `docs/plans-dashboard.md` — modified: "Launch queue" (the load check uses the test core budget; the example), new section "Test line", the Environment row `CHECK_SLOT_DIR`.
- `changelog.d/20261212-test-line-shipyard.yaml` — new: the release note.
- `.plans/20261211-202116-test-line-parent.md` — modified: Plans item 3 says built (done path) after the run.
- `docs/roadmap.md` — modified: the "Test line" line names plan 3 as built.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `lineTickets`, `liveOldSlots` | template `check-slot.mjs` | named exports | `core/test-line.mjs`, `check-slot.selftest.mjs` | none |
| `poolDir`, `machineCores`, `budgetNow`, `saveBudget`, `lineNow` | `core/test-line.mjs` | named exports | `features/test-line/routes.mjs`, `features/launch/routes.mjs` | none (core module) |
| `whoOf`, `lineRuns` | `features/test-line/line-rows.mjs` | named exports | `features/test-line/routes.mjs` (server side; the page reads only the answer) | none |
| `testLineRoutes`, `TEST_LINE_NEEDS` (`json`, `ENV`, `allProjects`, `tilde`) | `features/test-line/routes.mjs` | named exports | `features/index.mjs` | `FEATURES` entry `{ name: 'test-line', routes, needs, css: ['test-line.css'], page: ['drawer.js'] }`; `server.mjs` builds, checks and spreads it (no line in `server.mjs`) |
| `GET /api/test-line`, `POST /api/test-budget` | `testLineRoutes` `routes` | the routes list | `ROUTES` through `FEATURES` | `routeProblems()` checks for duplicates at start |
| `initTestLine`, `openTestLine` | `features/test-line/drawer.js` | page exports | `page/js/main.js` through `FEATURE_PAGES['test-line']` | the generated `/page/js/features.js`; the button `testLineBtn` in `page.html`; the palette entry |
| `toggleTestLine` (Shipyard hook) | `page/js/shell/keys.js` `window.dashboard` | the page hook | `apps/plans-mac/src/main.swift` `testLine` action | the View menu item "Test Line"; the hook contract list of `apps/plans-mac/test/build.test.mjs` |

All four `TEST_LINE_NEEDS` keys exist in `CTX` today (`LAUNCH_NEEDS` reads `json`, `ENV`, `allProjects`, `tilde`). The project objects of `allProjects()` carry `root`, `worktrees` and `legacyWorktrees` (`routes/registry.mjs`).

## Breaking changes

- `gateCheck()` and `gateText()` of `core/launch-gate.mjs`: a new optional input `budget`. Consumers (`grep -rn "gateCheck\|gateText" apps/dashboard`): `features/launch/routes.mjs` (`gateNow`, the gap re-check that spreads `gate`), `routes/project-runs.mjs` (`gateText(launch.lastGate())`, gets `budget` through `lastGate`), `features/launch/launch-gate.test.mjs`. Without `budget` both keep today's text.
- The launch gate holds more often: on 14 cores it holds at a load of 10, not 14. A test server with the watcher on and no `DASH_LOAD_FILE` reads the real load: `features/conductor/conductor-helpers.mjs` `envFor()` gets a calm load file (step 15), as the `apps/dashboard/AGENTS.md` rule "Server tests with the watcher on set the launch gate" asks. Watcher tests: `CALM` (`load: 1, cores: 8`, budget 4) stays open; `HIGH` (`load: 20, cores: 8`) stays closed, but its reason text changes from `CPU load 20.0/8` to `CPU load 20.0/4`: `watcher-hold.test.mjs` (the `slotWhy` match) and `watcher-launch-queue.test.mjs` (three `l.reason ===` checks) change with it. The docs example changes.
- `GET /api/launch-gate` `gate` gets the key `budget`: `watcher-launch-queue.test.mjs` asserts the exact key list (`Object.keys(g.gate).sort()`), so `'budget'` joins that list. Search for other shape checks: `grep -rn "Object.keys(g.gate)\|gate.cores" apps/dashboard`.
- The ticket JSON gets three fields. Readers: `check-slot.mjs` itself (it reads `need`, `state`, `cores`, `pid`, `start` only).
- The Settings form: `settingsDirty()` also counts the budget field.

## Steps

1. Check plan 1's names on `main` (`grep -n "ticketFiles\|slotFiles\|readLock\|lockIsStale\|ticketNumber\|^export function" skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs`): the exports `budgetOf`, `coresInUse`, `enqueue`, `startHead`; the private `ticketFiles`, `slotFiles`, `readLock`, `lockIsStale`, `ticketNumber`. When a name or a signature differs, use the merged one in every later step.
2. Template `check-slot.mjs`: `enqueue()` writes `suite`, `root` and `at: Date.now()` of each part into the ticket data (the part objects carry `suite` and `root`); `main()` adds `suite: a.suite, root` to each item of `plan` and of the re-join `enqueue()` call. Add `export function lineTickets(dir, staleMs)`: for each `ticketFiles(dir)` file, `readLock()`, skip a gone, bad or stale file (`lockIsStale`), and return `{ number, pid, state, need, cores, part, parts, suite, root, at }` (missing values null); a missing folder gives `[]`. Add `export function liveOldSlots(dir, staleMs)`: the count of `slotFiles(dir)` files that `readLock()` can read (not null) and that are not stale (`lockIsStale`); a missing folder gives 0. In `coresInUse()`, an old slot file counts only when `readLock()` can read it too (`lockIsStale()` gives false for a file that is gone, so a slot deleted between the folder read and the check counted as live). Doc comments in ASD-STE100. The header comment's ticket JSON names the new fields.
3. Template `check-slot.selftest.mjs`: the cases of **Tests** for the fields and `lineTickets`. Run `node --test skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs`.
4. `references/contracts.md` section "Test line": the ticket fields `suite`, `root`, `at` and the exports `lineTickets` and `liveOldSlots`.
5. New `apps/dashboard/core/test-line.mjs`: imports `budgetOf`, `coresInUse`, `lineTickets`, `liveOldSlots` from `../../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs`. `poolDir(env)` → `env.CHECK_SLOT_DIR || path.join(os.homedir(), '.cache', 'claude-check-slots')`. `machineCores()` → `os.availableParallelism?.() ?? os.cpus().length`. `budgetNow(env, cores)` → `{ budget: budgetOf({}, cores, dir), defaultBudget: budgetOf({}, cores, null), saved }` (`saved`: the whole `cores` ≥ 1 of `budget.json`, else null). `saveBudget(env, cores, n)`: `n` null → `rmSync(file, { force: true })`; else `mkdirSync(dir, { recursive: true })`, write `<dir>/.tmp-<pid>-budget` (the name form that `reclaimLocked()` of `check-slot.mjs` deletes when its PID is dead), `renameSync` to `budget.json`, and delete the temp file in a `finally` when the rename did not happen; returns `budgetNow(env, cores)`. `lineNow(env, cores)` → `{ cores, ...budgetNow, used, oldSlots, tickets }` (`used` = `coresInUse(dir, 30000, budget)`, `oldSlots` = `liveOldSlots(dir, 30000)`); a missing folder gives zeros. Doc comments in ASD-STE100.
6. `core/launch-gate.mjs`: `gateCheck({ …, cores, budget })` compares `load < (budget ?? cores)` and gives `CPU load <load>/<budget ?? cores>`; `gateText()` shows `CPU load <load>/<g.budget ?? g.cores>`. Update both doc comments and their examples.
7. `features/launch/routes.mjs`: `machineNow()` takes the real core count from `machineCores()` (in place of `os.cpus().length`; the `DASH_LOAD_FILE` branch keeps the `cores` of its file). `gateNow()`: after `machineNow()`, `const budget = budgetNow(ctx.ENV, m.cores).budget` (both from `../../core/test-line.mjs`); pass `budget` to `gateCheck` and keep it in `lastGate`. `GET /api/launch-gate`: `gate` adds `budget: g.budget`. Update the comment of the file head (pure helpers list). Then `features/watcher/watcher-hold.test.mjs` and `features/watcher/watcher-launch-queue.test.mjs`: the high-load texts `CPU load 20.0/8` become `CPU load 20.0/4`, and the exact `gate` key list gets `'budget'` (see **Breaking changes**).
8. `features/launch/launch-gate.test.mjs` and `features/launch/routes-launch.test.mjs`: the cases of **Tests**. Run `node --test apps/dashboard/features/launch/launch-gate.test.mjs`, then `node --test apps/dashboard/features/launch/routes-launch.test.mjs`, then `node --test apps/dashboard/features/watcher/watcher-hold.test.mjs`, then `node --test apps/dashboard/features/watcher/watcher-launch-queue.test.mjs`, one at a time.
9. New `features/test-line/line-rows.mjs`: `whoOf(root, projects, real)` → `{ project, slug }` or null, by the rule of Decisions ("Which project a run belongs to"; `real` is the path resolver, `realpathSync` with a fallback to the path, given in so the test can fake it); `lineRuns(tickets, now)` groups the tickets (already filled with `project`, `slug`, `folder`) by `pid` + `root` into runs as **Contracts** says (`inLineMs` only when no part runs). Pure, doc comments.
10. New `features/test-line/routes.mjs`: `TEST_LINE_NEEDS = ['json', 'ENV', 'allProjects', 'tilde']`; `testLineRoutes(ctx)` gives `{ routes }` with `GET /api/test-line` (`const cores = machineCores()`, `lineNow(ctx.ENV, cores)`, then `whoOf()` per ticket, then `lineRuns()` and `waitingRuns`; the answer has `cores`) and `POST /api/test-budget` as in **Contracts**. Errors log through `redact()` of `../../core/watch.mjs`, the answer has the fixed text.
11. `features/index.mjs`: import `testLineRoutes`, `TEST_LINE_NEEDS`; add `{ name: 'test-line', routes: testLineRoutes, needs: TEST_LINE_NEEDS, css: ['test-line.css'], page: ['drawer.js'] }`.
12. New `features/test-line/drawer.js` and `test-line.css`: `initTestLine(operations)` binds `testLineBtn` (toggle as Fleet); `openTestLine()`; `renderTestLine()` fetches `/api/test-line`, draws the head line `<used>/<budget> cores in use · budget <budget> of <cores> cores` (plus `· <n> old slot files (projects not upgraded)`), a table of the `runs` of the picked projects (a run row: place, who, suite, `runs <running> of <parts> parts (<cores> cores), <waiting> wait` or `waits, needs <need> core(s)`, and `in line <t>` only when `inLineMs` is not null) (`scopeHas(projScope, project, state)`; a run with no project shows `folder` or `pid <pid>` and always shows), one line for the hidden runs, `The line is empty.` when there are no tickets, and "The dashboard did not answer. It tries again in 5 s." on an error; one reload timer of 5 s. All text through `esc`/`escA`.
13. `page/page.html`: the button `<button id="testLineBtn" title="The machine-wide test line: which test runs run, which wait, and the cores they use">🧪 Test line</button>` after `fleetBtn` in `#hdmenu`, and the `hdmenuBtn` title (the list of the menu items) names "Test line" after "Fleet". `features/palette/palette.js`: `{ id: 'test-line', label: 'Test line', run: () => byId('testLineBtn').click() }` after the fleet entry. `page/js/main.js`: `const { initTestLine = emptyFeature } = FEATURE_PAGES['test-line'] || {};`, `if (!FEATURE_PAGES['test-line']) document.getElementById('testLineBtn').hidden = true;`, and `initTestLine({ byId, closeLog, setBack, esc, escA, scopeHas, get projScope() { return projScope; }, get state() { return state; } });` beside `initFleet`. Shipyard: `page/js/shell/keys.js` `window.dashboard` gets `toggleTestLine: menuHook('testLineBtn')` after `toggleFleet`; `apps/plans-mac/src/main.swift` gets `@objc func testLine(_ sender: Any?) { call("toggleTestLine()") }` after `fleet`, and `item(view, NSMenuItem(title: "Test Line", action: #selector(testLine(_:)), keyEquivalent: ""))` after the "Fleet" item; `apps/plans-mac/test/build.test.mjs` (the hook contract list) and `apps/dashboard/test/page-modules-c.test.mjs` (the hook key list) get `toggleTestLine`.
14. New `page/js/budget-card.js` (mirror of `page/js/engine-card.js`, imports `esc` from `./text.js`): `budgetCardHtml(line, value)` gives the card: label "Test cores (all projects)", `<input type="number" id="testBudget" min="1" max="<cores>" step="1" placeholder="<defaultBudget>">` with `value` (empty when `value` is null, so the placeholder shows the default), the hint `1–<cores>; empty = default`, a "↺ default" button `id="testBudgetDefault"`, the note `saved <saved>, cut to <cores> cores` when `saved` > `cores`, and the foot `Default <defaultBudget> of <cores> cores. Now: <used>/<budget> cores in use, <waitingRuns> runs wait.` with a button `id="testLineOpen"` "🧪 Open the test line"; `budgetChange(saved, value)` gives the POST body `{ cores: value }` when `value !== saved`, else null. Then `features/settings/panel.js` `openSettings()`: add `fetch('/api/test-line')` to the `Promise.all` (null on an error); when it is null the card does not show and the budget is not part of `settingsDirty()` or the save (as the gate card when `gi` is null); else `budgetVal`/`budgetSaved` (= `line.saved`) join `settingsDirty()`; the card follows the "Runs at the same time" card; `testBudget` input sets `budgetVal` (empty → null), `testBudgetDefault` sets null and draws again, `testLineOpen` asks `Leave settings without saving your changes?` when `settingsDirty()` (as the `addProj` handler), then calls `byId('testLineBtn').click()`; the save first checks `byId('testBudget').validity.badInput` and, when it is true, shows the alert of Decisions ("The setting range") and saves nothing; then it posts `/api/test-budget` with `budgetChange()` first when it is not null (as the gate value), with an alert on an error, and sets `budgetSaved` after a good answer, so a later failed gate, engine or registry save leaves only those parts dirty. The gate hint says `the CPU load is below <gate.budget> (the test core budget)`. `test/dashboard-sessions-page.test.mjs`: the `settingsDirty` regex takes the new term.
15. `test/dashboard-helpers.mjs` (server env) and `features/watcher/watcher-helpers.mjs` `envFor()`: add `CHECK_SLOT_DIR: path.join(tmp, 'check-slots')`. `features/conductor/conductor-helpers.mjs` `envFor()`: write a calm load file `<tmp>/load.json` (`{"load": 1, "cores": 8, "memFree": 80}`) once and add `DASH_LOAD_FILE` and `CHECK_SLOT_DIR: path.join(tmp, 'check-slots')` (an `extra` value still wins). Run `node --test apps/dashboard/features/conductor/watcher-dash-push.test.mjs` alone after the change (a conductor server test with the watcher on that reaches the launch path).
16. The three new test files of **Tests**. Run `node --test apps/dashboard/features/test-line/line-rows.test.mjs`, then `node --test apps/dashboard/features/test-line/routes-test-line.test.mjs`, then `node --test apps/dashboard/features/test-line/dashboard-test-line.test.mjs`, then `node --test apps/dashboard/test/budget-card.test.mjs`, then `node --test apps/dashboard/test/dashboard-sessions-page.test.mjs`, then `node --test apps/dashboard/test/features.test.mjs`, one at a time.
17. `docs/plans-dashboard.md`: "Mac app": the View menu list names "Test Line" after "Fleet"; "Launch queue": the row example `CPU load 4.1/14` becomes `CPU load 4.1/10` (and the same in the doc comment of `page/js/slot-wait.js`); the load bullet says "below the test core budget (⚙ Settings → "Test cores (all projects)"; default the largest of 1, half the cores and the cores − 4, so 10 on 14 cores; see [Test line](#test-line))", and the example says `CPU load 11.2/10`; a new section "## Test line" after "Launch queue" (what the line is, the setting and its file, the drawer and its rows, the picker rule, old slot files); the Environment table gets `CHECK_SLOT_DIR` (the pool folder that the dashboard reads and writes; default `~/.cache/claude-check-slots`).
18. Add the release note with `/changelog-entry` (`changelog.d/20261212-test-line-shipyard.yaml`, `audience: internal`): the core budget is a setting in ⚙ Settings, 🧪 Test line shows the line, and the launch gate holds when the CPU load reaches the budget. Run `node .claude/scripts/changelog-validate.mjs --base origin/main`.
19. `.plans/20261211-202116-test-line-parent.md` Plans item 3 and `docs/roadmap.md` "Test line" line: plan 3 is built, with the `.plans/done/` path.
20. The report lists under Open items (owner): `npm run restart` after the merge and `git pull`; `npm run build-app` for the Shipyard menu item "Test Line"; this repo's and the other projects' `.claude/scripts/check-slot.mjs` get the new ticket fields with `/bootstrap-project --upgrade` (until then the drawer shows `pid <pid>` for their tickets); the template `check-slot.mjs` is over 900 lines (`wc -l`), a later split is an open item, not part of this plan. When plan 2's hook is in this repo at launch time, the bare `node --test <file>` checks of this plan run as `node .claude/scripts/check-slot.mjs one <file>`.

## Tests

### Unit tests

Template `check-slot.selftest.mjs`:

- A wrapper of `one` with 1 path in a repo `acme-web`, held by a `run` ticket of the whole budget: its ticket file has `suite: "one"`, `root` = the repo root, and `at` within the test's start and now.
- `lineTickets()`: two tickets (one `run` with `cores: 2`, one `wait`) and one bad file and one stale ticket (dead PID, mtime older than `staleMs`) → two items in number order with their fields; a ticket with no `suite`/`root`/`at` → those keys are null; a dangling symlink with a ticket name → skipped; a missing folder → `[]`.
- `liveOldSlots()`: a `slot-1.lock` of this test process → 1; a `slot-2.lock` of a dead PID older than `staleMs` → not counted; a dangling symlink `slot-3.lock` (listed, gone on the read) → not counted; a missing folder → 0.
- `coresInUse()` with budget 4: the live `slot-1.lock` → 2; the dangling `slot-3.lock` adds nothing.

`apps/dashboard/features/launch/launch-gate.test.mjs`:

- `gateCheck({ …calm, load: 11, cores: 14, budget: 10 })` → `{ open: false, reason: 'CPU load 11.0/10' }`; `load: 9.9, budget: 10` → open; no `budget` → the old cases keep their texts (`CPU load 15.2/14`).
- `gateText({ open: false, reason: 'CPU load 11.0/10', running: 1, maxRuns: 6, load: 11, cores: 14, budget: 10, memFree: 40 })` → `CPU load 11.0/10 (run slots 1/6, CPU load 11.0/10, memory 40% free)`.

`apps/dashboard/features/test-line/line-rows.test.mjs`:

- `whoOf`: the root of `acme-web` → `{ project: 'acme-web', slug: null }`; `<acme-web worktrees>/20261212-000000-demo` → `{ project: 'acme-web', slug: '20261212-000000-demo' }`; a folder in `legacyWorktrees` → that project and the folder name; an unknown folder → null; a ticket root `/private/tmp/x/acme-web` with a registry root `/tmp/x/acme-web` and a `real` resolver that maps one to the other → `acme-web`.
- `lineRuns`: 12 tickets of one pid (4 `run` with 2 cores, 8 `wait`, `at` 5 min ago) and one `one` ticket of another pid (`at` 72 s ago) → 2 runs in place order; the first has `running: 4, waiting: 8, cores: 8, parts: 12, inLineMs: null` (a run with a running part shows no time); the second has `running: 0, waiting: 1, need: 1, inLineMs: 72000`; a waiting ticket with no `at` gives `inLineMs: null`; a run whose parts all run has `waiting: 0`, `need: null`.

`apps/dashboard/features/test-line/routes-test-line.test.mjs` (a fake context as in `routes-launch.test.mjs`, `ENV.CHECK_SLOT_DIR` = a temp folder; `cores` from `machineCores()`):

- The needs: `contextProblems()` of a context with every key of `TEST_LINE_NEEDS` is empty, and a context without `allProjects` names it (as `features/fast-lane/routes-fast-lane.test.mjs` checks its needs).
- `whoOf` with two registry projects that share one `legacyWorktrees` folder and a ticket root in it → no project, the folder shows.

- `GET /api/test-line` with no pool folder → 200, `used: 0`, `tickets: []`, `runs: []`, `waitingRuns: 0`, `saved: null`, `budget === defaultBudget`; a pool with only `budget.json` `{"cores": 1}` → `runs: []`, `saved: 1`, `budget: 1`; `budget.json` `{"cores": <cores + 5>}` → `saved: <cores + 5>`, `budget: <cores>`.
- `POST /api/test-budget {"cores": 1}` (valid on every machine) → 200, `budget.json` is `{"cores":1}` and no `.tmp-` file is left; then GET → `budget: 1, saved: 1`; `{"cores": null}` → the file is gone and `budget === defaultBudget`.
- `{"cores": 0}`, `{"cores": 2.5}`, `{"cores": "4"}`, `{"cores": <cores + 1>}`, `{}`, a body `[]` and a body `"x"` → 400 with the message, and the file does not change.
- Two ticket files written by the test (a `run` ticket with `root` = a registered project root and `cores: 1`, a `wait` ticket of another pid with `root` in its worktree folder) → `used: 1`, the two tickets with `project`, `slug` and `folder` filled, two `runs`, `waitingRuns: 1`.
- A ticket name that is gone when it is read (a dangling symlink `ticket-000000000009.lock` to a missing file: listed by the folder read, `ENOENT` on the read, as a ticket that a wrapper deletes in between) is skipped: 200, not 500.
- A pool path that is a file (not a folder) → `POST` gives 500 `test line error`.

`apps/dashboard/features/test-line/dashboard-test-line.test.mjs` (the shared server of `dashboard-helpers.mjs`; its pool is `CHECK_SLOT_DIR` = `<tmp>/check-slots`):

- GET and POST through the real server; a POST with `Origin: https://evil.example` → 403 and a GET with `Host: evil.example` → 403, and `budget.json` did not change; `GET /api/test-budget` and `POST /api/test-line` → 404 `not found` (`findRoute()` matches method and path). No case sends a JSON `null` body (the server answers it before the handler).
- The drawer harness (as the Fleet drawer test): an answer with two runs of `acme-web` and `demo-api` and the picker on `acme-web` → one table row, the line `1 run of projects the picker hides: 2 cores`, escaped texts (a folder `<img src=x>` shows as text), one reload timer after two draws; an empty line → `The line is empty.`; an error answer → `did not answer`; old slot files → the head line names them.
- The ways in: `#hdmenu` has `id="testLineBtn"`, the palette has the entry, `main.js` hides the button when the feature is missing (the `features.test.mjs` binding test covers the default).

`apps/dashboard/test/budget-card.test.mjs`:

- `budgetCardHtml({ cores: 14, budget: 10, defaultBudget: 10, saved: null, used: 6, waitingRuns: 2 }, null)` → the input has `max="14"`, `placeholder="10"` and an empty value, the hint `1–14; empty = default`, the foot says `Default 10 of 14 cores. Now: 6/10 cores in use, 2 runs wait.`, and the buttons `testBudgetDefault` and `testLineOpen` exist; with `value` 8 → `value="8"`; with `saved: 20, budget: 14` → the note `saved 20, cut to 14 cores`; a text value with `<` is escaped.
- The `panel.js` save source checks `validity.badInput` before it posts `/api/test-budget` (a string check).
- `budgetChange(null, 8)` → `{ cores: 8 }`; `budgetChange(8, null)` → `{ cores: null }`; `budgetChange(8, 8)` → null.
- The source of `features/settings/panel.js` imports `budgetCardHtml` and `budgetChange`, posts `/api/test-budget`, its `settingsDirty` counts `budgetVal !== budgetSaved`, the card shows only when the test-line answer is not null, and the `testLineOpen` handler asks `Leave settings without saving your changes?` when the form is dirty (string checks, as `dashboard-sessions-page.test.mjs` checks the form).

`apps/dashboard/features/launch/routes-launch.test.mjs`:

- `gateNow([])` (the load file fixes the cores, so the machine size does not matter) with `DASH_LOAD_FILE` = a temp file `{"load": 3, "cores": 8, "memFree": 80}`, `ENV.CHECK_SLOT_DIR` = a temp pool with `budget.json` `{"cores": 2}`, `GAP_MS: 0` → `{ open: false, reason: 'CPU load 3.0/2', budget: 2 }`; with no `budget.json` (default 4) → open. The case restores `DASH_LOAD_FILE` in a `finally`.

### End-to-end tests

None as a separate suite: the project has no end-to-end suite ("Test (end to end)" is not available yet). `dashboard-test-line.test.mjs` runs the real server.

### Harness constraints

- The test server cannot show a real line of wrappers of other repos; the tests write ticket files into the temp pool by hand, and the template self-test proves the fields that a real wrapper writes.
- The watcher tests read the load from `DASH_LOAD_FILE`; the budget path of the gate (`gateNow`) is checked by the pure `gateCheck` cases and by one route unit case with a fake load. A real load on the owner's Mac is an owner check after the restart.

### AI output

None.

## Browser test

- Routes: `/` → ⋯ menu → 🧪 Test line; ⚙ Settings (the "Test cores (all projects)" card); ⌘K → "Test line".
- Siblings: 🚢 Fleet and 🔭 Scout drawers (the same side pane: opening one closes the other, Esc closes it); the "Runs at the same time" card (its save still works with the new card).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, for the drawer and the Settings card.
- Account and data: a test dashboard from the worktree with a throwaway HOME (`DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 HOME=<temp home> CHECK_SLOT_DIR=<temp home>/.cache/claude-check-slots node apps/dashboard/server.mjs`, a free port, stopped by its PID). Its registry `<temp home>/.claude/pipeline-projects.json` holds two made-up git repos in the temp folder, `acme-web` and `demo-api`. Setup with plain tools only: `mkdir -p` and `git init -q` for the two repos, the Write tool for the registry file and the ticket files (JSON as **Contracts**, with the PID of the test shell so they are not stale, or a fresh mtime), then the server start above in the background; the setup stops on the first failed command. Before the first click, check that every project root of its `/api/state` is in the temp folder (`apps/dashboard/AGENTS.md`, "A test dashboard proves it is its own before it writes"): "Save changes" in Settings also posts `/api/registry`. Made-up ticket files in the temp pool: a `full` run of `acme-web` with 12 parts (4 running), a waiting `one` run of `demo-api`.
- What to compare: the old app on http://127.0.0.1:4899 has no Test line button and no budget card (only read it there, never save). The new one shows both. Save 3 in the card → the temp pool has `budget.json` `{"cores":3}`, the drawer head says `budget 3`; "↺ default" → the file is gone. The picker on `acme-web` → one run row and `1 run of projects the picker hides`. Type a value, then "🧪 Open the test line" → the confirm shows; Cancel keeps the form.

## How to verify

```bash
node --test skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs
node --test apps/dashboard/features/launch/launch-gate.test.mjs
node --test apps/dashboard/features/launch/routes-launch.test.mjs
node --test apps/dashboard/features/watcher/watcher-hold.test.mjs
node --test apps/dashboard/features/watcher/watcher-launch-queue.test.mjs
node --test apps/dashboard/test/budget-card.test.mjs
node --test apps/dashboard/test/dashboard-sessions-page.test.mjs
node --test apps/dashboard/features/test-line/line-rows.test.mjs
node --test apps/dashboard/features/test-line/routes-test-line.test.mjs
node --test apps/dashboard/features/test-line/dashboard-test-line.test.mjs
node --test apps/dashboard/test/features.test.mjs
node --test apps/dashboard/test/page-modules-c.test.mjs
node --test apps/plans-mac/test/build.test.mjs
node --test apps/dashboard/features/conductor/watcher-dash-push.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
