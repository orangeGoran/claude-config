# Plan: test workers 4 — the Shipyard view of the workers

- **Base**: main
- **Parent**: `.plans/20261213-231135-test-workers-parent.md`
- **Tickets**: #298
- **Sprint**: test-workers
- **Waits for**: claude-config plan 20261213-231135-test-workers-coordinator merged
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Plan 4 of the parent plan ("Shipyard view"). The owner sees and steers the test workers in Shipyard:

1. **The 🧪 Test line drawer** gets a "Test workers" section (one row per worker: name, OS, cores in use of its budget, the parts it runs, last seen, on or off), and the run rows show the parts that run on a worker.
2. **The 🧪 header pill** adds the worker cores while a worker is live, for example `8/10 · workers 6/6`.
3. **⚙ Settings** gets a "Test workers" card with one on/off switch per worker, and each pipeline project card gets the switch "send waiting test runs to test workers" (the registry key `testWorkers` of plan 1, owner decision 3A).

Example (made-up values: the laptop runs the dashboard, the Mac mini worker `mini` has budget 6, the project `claude-config` has `testWorkers: true`):

1. At 11:00 the branch suite of `main` at `e4f5a6b` waits in the line of the laptop (8 of 10 cores in use). Its part 1/1 goes to `mini` (plan 1).
2. The pill shows `8/10 · workers 6/6`. Its title has the line `mini (darwin): 6/6 cores, 1 part, seen 3 s ago`.
3. The owner opens the 🧪 drawer. The run table has the row `claude-config · full · 1 of 1 part on mini` (a run whose parts all run on a worker has no ticket in the line, and the plan-1 offer names no folder, so the row has no worktree). The "Test workers" section has the row `mini · darwin · 6/6 · claude-config full 1/1 · 3 s ago · on`.
4. The owner wants the Mac mini for other work. In ⚙ Settings → "Test workers" the owner clears the box of `mini` and clicks Save changes. The page sends `POST /api/workers/switch` `{"name":"mini","on":false}`. The coordinator gives `mini` no new part; the running part ends normally.
5. The drawer row of `mini` now says `off`, and the pill shows `8/10 · workers 6/6 (1 off)` until the part ends, then `8/10` only (an off worker with no job is not live, also while it keeps its long poll).
6. The owner clears "send waiting test runs to test workers" on the `claude-config` card and saves. `testWorkers` goes from the registry entry (POST /api/registry, `cleanEntry()` of plan 1), and the next offer of claude-config gets 204.

## Context

- Parent plan sections: Goal, Owner decisions (3A: a project setting turns the workers on per project; 2A: the main port stays loopback only), Plans item 4.
- The request calls this "plan 3"; the parent plan lists the Shipyard view as item 4 with ticket #298. This plan uses the parent's number 4.
- Plan 1 (`.plans/20261213-231135-test-workers-coordinator.md`) is launched and not merged. This plan starts only after its merge (the Waits for line). It builds on what plan 1 adds: the feature `apps/dashboard/features/test-workers/` (`book.mjs` with `makeBook()`, `routes.mjs` with `testWorkersRoutes()` and `GET /api/workers`), and the registry key `testWorkers` in `cleanEntry()` and `resolveProject()` of `apps/dashboard/routes/registry.mjs`.
- Parallel plan: `.plans/20261214-145213-test-workers-uncommitted-changes.md` (parent item 2) also waits for plan 1 and changes the same `book.mjs` (`seen()`, `offer()`), `routes.mjs` and their tests. The two plans can run at the same time; the second one to merge resolves the conflict in `offer()` (the off skip of this plan and the filter of plan 2 both stay) with `/merge-parent`.
- Step 1 reads the merged code of plan 1 first. Plan 1 describes the answer of `GET /api/workers` only as "a polling worker with its budget, OS and the cores its jobs hold". This plan fixes the full answer shape (Contracts) and adds the fields that the merged code does not give yet.
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: the Mac-only mark (parent item 3), runs with uncommitted changes (parent item 2), the worker as a service (parent, Open decisions).
- Old data: none. `test-workers-off.json` is a new file; with no file, every worker is on. The registry key `testWorkers` is new in plan 1, and a missing key means off (plan 1, Contracts).
- A remote part has no ticket in the line: the wrapper takes its ticket out (`withdraw()`, plan 1). So `GET /api/test-line` does not know it. The drawer reads `GET /api/workers` beside `GET /api/test-line` and joins the two in the page by the wrapper pid (the first number of the job id `<pid>-<ticket number>-<try>`, plan 1 Contracts). A run whose parts all run on workers has no ticket at all: the drawer draws it as its own row from the job.
- Live data: the drawer reloads every 5 s and the pill every 10 s (existing timers in `features/test-line/drawer.js`). The dashboard has no event for the line or the workers, so no listener step.
- No cross-feature import: the drawer (feature `test-line`) reads the workers over HTTP, not by an import of `features/test-workers/` (the rule "Code outside a feature folder does not import the feature" of `apps/dashboard/AGENTS.md`, and `KNOWN_USES` of `apps/dashboard/test/features.test.mjs`).

## Decisions taken for the owner

- **The worker switch is kept in its own file** `~/.claude/pipeline-dashboard/test-workers-off.json` (`{"off": ["mini"]}`), not in `workers.json` — `workers.json` holds the token (mode 0600); a page click then never rewrites the token file.
- **An off worker keeps its running parts.** Off means "no new part"; the coordinator does not cancel a running job — a cancel would throw away a part that is half done and put it at the back of the local line.
- **The worker switch saves with "Save changes"** of ⚙ Settings, as the budget and engine cards do (only the changed names are posted) — the same save flow as every other Settings card.
- **The project switch shows only on a pipeline project card** (`_hasPipeline`), next to "update open auto/ PRs after a merge" — only a bootstrapped project has `check-slot.mjs`, so the key does nothing elsewhere.
- **The drawer joins line runs and remote parts in the page**, not in `GET /api/test-line` — a server join needs an import from feature `test-line` into feature `test-workers`, which the feature rule forbids.
- **A worker drops out of the list 10 min after its last poll** unless it is off or holds a job — a sleeping laptop worker does not fill the list for ever; an off worker stays so the owner can turn it on again.
- **The pill shows the worker part only while a worker is live**: a worker that is on and polled in the last 2 min, or any worker that holds a job. An off worker with no job is not live, also while it keeps its long poll — with no live worker, the pill is unchanged for every other owner of the template.
- **The worker table follows the project picker for its job details only**: the worker rows, their OS and their cores stay machine-wide (a worker is a computer, not a project), and the Parts cell names only the jobs of projects that the picker holds, plus `+<n> hidden` for the others — the rule "Every view follows the project picker" of `apps/dashboard/AGENTS.md`, without hiding a busy worker.
- **The plan is number 4 of the parent**, not 3 as the request said — the parent lists the Shipyard view as item 4 with ticket #298.

## Hard rules

- **Restart after dashboard changes.** The plan changes `features/test-workers/`, `features/test-line/`, `features/settings/panel.js` and a page module. The run is in a worktree, so the report lists `npm run restart` under Open items.
- **No npm dependencies.** Node built-ins and plain page JS only.
- **Public repo: no private data.** Tests and docs use made-up names (`mini`, `pc`, `laptop`, `acme-web`) and no real addresses. The switch file holds only worker names. `GET /api/workers` gives no token, no origin URL with a login and no worker address.
- **Global rules affect every project.** Not touched: no change to the root CLAUDE.md, a skill or a template.
- **Never stop processes by name.** Tests stop their servers with `stopServer()` of `apps/dashboard/test/teardown.mjs`, as today.
- **Tests for logic changes.** Unit tests for the book, the routes, the pure drawer helpers and the Settings card (Tests section).
- **Docs: current state only.** `docs/plans-dashboard.md` "Test workers" part (added by plan 1) gets the drawer, pill and Settings lines; "The registry" gets the Settings switch on the `testWorkers` row. ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/workers` | GET | Changed answer only (Contracts). Main dashboard port: loopback only and the cross-site check of `server.mjs`, as every `/api/` row. |
| `/api/workers/switch` | POST | New. Main dashboard port: loopback only and the cross-site check of `server.mjs`, as `/api/test-budget`. Not on the worker port: a worker cannot turn itself or another worker on. No rate limit (one owner, one click per save, as `/api/mute`). |

## Contracts

- `GET /api/workers` answer (plan 1 endpoint, the full shape after this plan): `{ workers: [{ name, os, budget, held, polling, seenAt, off, jobs: [<job id>] }], jobs: [{ id, pid, worker, project, suite, part, parts, state, since }] }`.
  - `held`: the cores that the worker's reserved, waiting and running jobs hold (plan 1 rule min(need, budget)).
  - `polling`: true while the worker has a live long poll.
  - `seenAt`: ms time of its last `GET /worker/next`; null for an off worker that has not polled since the dashboard started.
  - `off`: true when its name is in `test-workers-off.json`.
  - `jobs` (top level): every job with the state `reserved`, `waiting` or `run`; `pid` is the first number of `id`; `project` is the registry name that matched the offer's origin (plan 1 project match); `since` is the ms time of the reservation.
  - The list holds a worker while it polled in the last 10 min, holds a job, or is off. Sorted by name.
- New `POST /api/workers/switch` body `{ name, on }`: `name` matches `^[A-Za-z0-9._-]{1,40}$` (the worker name rule of plan 1), `on` is a boolean. 200 `{ ok: true, off: [<names>] }`; 400 `{ error: 'bad switch' }` for any other body, or when the off list would hold more than 64 names; 500 `{ error: 'test workers error' }` on a write error.
- The switch handler is synchronous from its read to its end: it computes the new list from the book's current off set, writes the file with `writeFileSync` of a temp file and `renameSync`, and only after the rename calls `book.setOff()`. No `await` sits between the read and the write (as `saveMute()` of `routes/registry.mjs`), so two requests cannot mix in the one Node process. A write error leaves the book and the file as they were and answers 500. The same request twice gives the same list (one entry per name).
- New file `~/.claude/pipeline-dashboard/test-workers-off.json` (`ctx.CENTRAL`): `{"off": ["<name>", …]}`, written with a temp file and a rename. A missing or bad file reads as no off worker.
- `makeBook()` (plan 1) gets `setOff(names)` and skips an off worker in `offer()`. A job that was reserved (before `confirm()`) or `waiting` (after `confirm()`) for a worker that turns off still goes to that worker: it was given before the switch.
- The page treats a `GET /api/workers` answer without an array `workers` (a failed read, or a 404 `{ error }` of an old server or a removed feature) as no answer.
- Consumers: `features/test-line/drawer.js` (the drawer and the pill), `features/settings/panel.js` (the card). No other code reads `GET /api/workers` (`grep -rn "'/api/workers'" apps/` after the merge of plan 1; the exact path in quotes, so the `/api/workers/offer` and the other plan-1 paths do not match).

## Reference implementation

- Closest existing patterns:
  - The Settings card "Test cores (all projects)": `page/js/budget-card.js` (`budgetCardHtml()`, `budgetChange()`, `saveBudget()`), used in `openSettings()` of `features/settings/panel.js`, tested in `apps/dashboard/test/budget-card.test.mjs`.
  - The project card checkbox "update open auto/ PRs after a merge" (`data-upd`, registry key `autoUpdatePrs`) in `openSettings()`.
  - The drawer and pill of `features/test-line/drawer.js` (`lineHtml()`, `suiteHtml()`, `paintPill()`, `pollPill()`, `renderTestLine()`), tested by cut-out code in `features/test-line/dashboard-test-line.test.mjs` (`DRAWER_CODE`).
  - The pure row helper `lineRuns()` of `features/test-line/line-rows.mjs`.
  - The POST of one saved setting with a temp file and a rename: `POST /api/test-budget` in `features/test-line/routes.mjs` and `saveBudget()` of `core/test-line.mjs`.
- Files read end to end: `apps/dashboard/features/test-line/drawer.js`, `apps/dashboard/features/test-line/routes.mjs`, `apps/dashboard/features/test-line/line-rows.mjs`, `apps/dashboard/features/test-line/test-line.css`, `apps/dashboard/page/js/budget-card.js`, `openSettings()` of `apps/dashboard/features/settings/panel.js`, `cleanEntry()`, `resolveProject()` and the routes of `apps/dashboard/routes/registry.mjs`, `apps/dashboard/features/index.mjs`, `featurePagesModule()` of `apps/dashboard/routes/page.mjs`, the plan of plan 1.
- Mirror:
  - `budgetCardHtml()` / `budgetChange()` / `saveBudget()` → `workersCardHtml()` / `switchChanges()` / `saveSwitches()` in a new `page/js/workers-card.js`.
  - the `data-upd` checkbox and its `change` listener → a `data-tw` checkbox that sets or deletes `rows[i].testWorkers`.
  - `suiteHtml()` (a section below the line table) → `workersHtml()` in a new pure page module `features/test-line/workers-view.js`.
  - `lineRuns()` (pure rows) → `withRemote(runs, jobs)` in the same module.
  - `POST /api/test-budget` → `POST /api/workers/switch` in `features/test-workers/routes.mjs`.
- Deviations:
  - The pure drawer helpers are a page file of the `test-line` feature (`workers-view.js`, imported by `drawer.js` with `./workers-view.js`), not code in `drawer.js` — `drawer.js` has 260 lines (`wc -l`), and a pure module gets its own test that imports it (rule "A page section is a module").

## Affected files

- `apps/dashboard/features/test-workers/book.mjs` — modified: setOff(), the off skip in offer(), seenAt, polling, the 10-min list rule, the job fields of workers().
- `apps/dashboard/features/test-workers/routes.mjs` — modified: the switch file, POST /api/workers/switch, the full GET /api/workers answer.
- `apps/dashboard/features/test-workers/book.test.mjs` — modified: the off and list cases.
- `apps/dashboard/features/test-workers/routes-test-workers.test.mjs` — modified: the switch and answer cases.
- `apps/dashboard/features/test-line/workers-view.js` — new: withRemote(), workersHtml(), workerPill(), remoteText().
- `apps/dashboard/features/test-line/workers-view.test.mjs` — new.
- `apps/dashboard/features/test-line/drawer.js` — modified: the workers read, the remote run rows, the workers section, the pill part.
- `apps/dashboard/features/test-line/test-line.css` — modified: the workers section and the off state.
- `apps/dashboard/features/test-line/dashboard-test-line.test.mjs` — modified: the drawer and pill cases with workers.
- `apps/dashboard/features/index.mjs` — modified: workers-view.js in the page list of the test-line entry.
- `apps/dashboard/page/js/workers-card.js` — new: the Settings card "Test workers".
- `apps/dashboard/test/workers-card.test.mjs` — new.
- `apps/dashboard/features/settings/panel.js` — modified: the workers read, the card, the project switch, the save.
- `docs/plans-dashboard.md` — modified: the drawer, pill and Settings lines of "Test workers"; the registry row of testWorkers.
- `docs/roadmap.md` — modified: the Test workers line says plan 4 is built.
- `changelog.d/20261214-test-workers-shipyard-view.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `POST /api/workers/switch` | `features/test-workers/routes.mjs` | the `routes` of `testWorkersRoutes()` (plan 1) | `server.mjs` through `featureRoutes()` | one row of the feature's `routes`; `routeProblems()` checks for a duplicate path |
| the switch file read | `features/test-workers/routes.mjs` | — | the same module (calls `book.setOff()` at build and after each switch) | none |
| `workers-view.js` | `features/test-line/workers-view.js` | `withRemote`, `workersHtml`, `workerPill`, `remoteText` | `features/test-line/drawer.js` (`import … from './workers-view.js'`) | the `page` list of the `test-line` entry in `features/index.mjs` (`['drawer.js', 'workers-view.js']`), so the server serves `/features/test-line/workers-view.js`; `featurePageProblems()` checks that its export names differ from those of `drawer.js` |
| `workers-card.js` | `page/js/workers-card.js` | `workersCardHtml`, `switchChanges`, `saveSwitches` | `features/settings/panel.js` (`import … from '../../page/js/workers-card.js'`, as `budget-card.js`) | none: the server serves every file of `page/js/` |

## Breaking changes

- `GET /api/workers` (plan 1): only adds fields. Its only consumers are the files of this plan (Contracts). When the merged plan-1 answer has another top-level shape (for example a bare list), its case in `routes-test-workers.test.mjs` changes to the `{ workers, jobs }` shape in step 4.
- `makeBook()` (plan 1): adds `setOff()`; `offer()` keeps its answers for a worker that is on.
- `initTestLine()` keeps its arguments. `budgetCardHtml()` does not change.

## Steps

1. Read the merged code of plan 1: `features/test-workers/book.mjs` (`makeBook()`, `seen()`, `offer()`, `workers()`), `features/test-workers/routes.mjs` (`testWorkersRoutes()`, the `GET /api/workers` handler, the project match) and `cleanEntry()` / `resolveProject()` of `routes/registry.mjs` (the `testWorkers` key). Write down which fields of the Contracts answer exist already. When a name differs from this plan (for example another name than `workers()`), use the merged name and say so in the run report.
2. In `book.mjs`: keep `seenAt` (the `now()` of each `seen()`), give `polling` from the live long poll, add `setOff(names)` (a Set; `offer()` skips a worker in it), store `project` and `since` on each reserved job (the routes pass `project` in the spec), and make `workers()` give the Contracts shape: the 10-min list rule, the off workers (also one that never polled, with `os: null`, `budget: null`, `seenAt: null`), sorted by name, and the top-level `jobs` list with `pid` from the id. Doc comments (ASD-STE100).
3. In `routes.mjs` of `test-workers`: read `test-workers-off.json` of `ctx.CENTRAL` at build (a bad file → no off worker) and call `book.setOff()`. Add `POST /api/workers/switch` (the Contracts rules: a synchronous handler from the read of the off set to the end, the file written with `writeFileSync` of a temp file and `renameSync`, `book.setOff()` only after the rename, 500 with the book unchanged on a write error; the handler has its own `try`/`catch` that answers the fixed `{ error: 'test workers error' }` and logs through `redact()`, so the outer catch of `server.mjs`, which answers `String(e)`, never gives the file path). Make the `GET /api/workers` handler give `{ workers, jobs }`. Pass the matched project name into the offer spec.
4. Write the tests of step 2 and step 3 in `book.test.mjs` and `routes-test-workers.test.mjs` (Tests section). Run each with the "Test (one file)" row.
5. Write `features/test-line/workers-view.js` (pure, no `document`). An answer without an array `workers` counts as no answer in every function. `remoteText(remote)` (for example `1 of 3 parts on mini`), `withRemote(runs, jobs)` (gives a new list and changes no run of `runs`: `paintPill()` reads the same runs; adds `remote: [{ worker, part, parts }]` to the run whose `pid` equals the job `pid` and whose `project` equals the job `project` (the project is compared only when both are not null, so a local run with no known project still gets its remote parts); the jobs of one pid with no run give one new run `{ place: null, project, slug: null, folder: null, suite, pid, parts, running: 0, waiting: 0, cores: 0, need: null, remote, remoteOnly: true }`, placed after the line runs), `workersHtml(w, esc, now, shown)` (the "Test workers" section: no answer → one line `Test workers: the dashboard did not answer.`; an empty list → `''`, so a project with no workers sees no new section; else a table Worker · OS · Cores · Parts · Last seen · State, where Cores is `held/budget` and `–` for a null budget, OS is `–` when null, Parts lists `<project> <suite> <part>/<parts>` of the jobs whose project passes `shown(project)` and `+<n> hidden` for the others, Last seen is the wait text plus ` ago` (for example `3 s ago`) and `–` for a null `seenAt`, State is `on`, `off` or `not seen` (on, and no poll for over 60 s)), and `workerPill(w, now)` (null with no answer or no live worker; else `{ text: 'workers 6/6', off: 1, lines: ['mini (darwin): 6/6 cores, 1 part, seen 3 s ago'] }`; live = on and polled in the last 2 min, or holds a job; the text sums `held` and `budget` of the live workers; `off` counts the live workers that are off). Doc comments. No top-level name of `workers-view.js` (exported or not) is also a top-level name of `drawer.js` (for example `attr`, `plural`, `waitText`, `LINE_TITLE`): the test harness puts both texts into one function body, and `featurePageProblems()` checks only export names. Its own wait-time helper is `seenText()`. The module exports only functions (the cut-out harness turns `export function` into `function`).
6. Add `'workers-view.js'` to the `page` list of the `test-line` entry in `features/index.mjs`.
7. In `drawer.js`: import the four helpers from `./workers-view.js`. `renderTestLine()` reads `GET /api/workers` in its `Promise.all` beside `/api/test-line` and `/api/suite`; a failed workers read never stops the line part or the suites part. `lineHtml(l, w)`: keep the "did not answer" path for a failed line read; then compute `runs = withRemote(l.runs, w?.jobs)` before the empty check, and show "The line is empty." (or the old-slot text) only when `l.tickets` is empty and `runs` is empty, so a part that runs on a worker while the local line is empty still has a row. The picker filter runs on `runs` (a remote-only run follows the same `scopeHas()` rule). The State cell of a run with local parts is `stateText()` plus `, ` and `remoteText()` when it has remote parts; a remote-only row shows only `remoteText()` (never `waits, needs …`), with `remote` in the # cell. The hidden-runs line counts a remote-only run in its runs and not in its `waiting` count. The body is `lineHtml(l, w) + workersHtml(w, esc, Date.now(), (p) => scopeHas(ctx.projScope, p, ctx.state)) + suiteHtml(s)`. `pollPill()` reads `/api/workers` too and `paintPill(l, w)` adds ` · ` and the `workerPill()` text (plus ` (<n> off)` when `off` > 0) and its lines in the title. With a failed workers read or no live worker, the pill shows the line part only (`8/10`, as today). Keep the one-timer rule of both timers.
8. In `test-line.css`: the workers table reuses `.tl-table`; add `.tl-workers` (the section, as `.tl-suite`) and `.tl-off` (dim text for an off worker). Under `@media (pointer: coarse)` the worker checkboxes of the Settings card (`.pcard label:has([data-worker])`) and the project switch label (`.pcard label:has([data-tw])`) get `min-height:44px`, as `.tl-runnow`.
9. Write `workers-view.test.mjs` and the new cases of `dashboard-test-line.test.mjs` (Tests section). The cut-out `DRAWER_CODE` of `dashboard-test-line.test.mjs` gets the text of `workers-view.js` with `export function` turned into `function` and the import line of `drawer.js` removed, as it does for `scope.js`.
10. Write `page/js/workers-card.js`: `workersCardHtml(w, offNow)` (the card "Test workers (all projects)": one checkbox per worker with `data-worker="<name>"`, checked when on, the name, OS and `held/budget` (`–` for a null OS or budget); an answer without an array `workers` gives no card; an empty list gives the card with the foot `No worker has polled yet. Start one with the command of docs/plans-dashboard.md, "Test workers".`), `switchChanges(saved, now)` (the list of `{ name, on }` for each changed name), `saveSwitches({ changes, post, alert, saved })` (posts each change to `/api/workers/switch`, calls `saved(name, on)` after each post that the server saved, stops at the first failure with the server error or a fixed text; true when all saved). Doc comments.
11. In `openSettings()` of `features/settings/panel.js`: fetch `GET /api/workers` in its `Promise.all` in the same form as the other reads (`fetch('/api/workers').then((r) => (r.ok ? r.json() : null)).catch(() => null)`); keep the saved and the form off maps outside `render()`, so a re-render (a color change, Remove, add) keeps the unsaved boxes; add `workersCardHtml()` after `budgetCardHtml()`; bind the `data-worker` boxes; add the worker term to `settingsDirty()` before the budget term (`… || workersDirty() || (!!line && budgetVal !== budgetSaved) || budgetBadInput();`, so the regex of `apps/dashboard/test/budget-card.test.mjs` that wants `budgetBadInput();` at the end still matches); in Save changes call `saveSwitches()` after `saveBudget()` and before the gate post, and stop on false. After each change that the server saved, the saved map takes its value at once, so a retry after a partial failure posts only the names that are still different. On a pipeline project card add, after the `data-upd` label, ` · <label><input type="checkbox" data-tw="<i>"> send waiting test runs to test workers</label>` (checked when `e.testWorkers === true`), and its `change` listener sets `rows[i].testWorkers = true` or deletes it.
12. Write `apps/dashboard/test/workers-card.test.mjs` (Tests section), with the panel wiring checks as in `budget-card.test.mjs`.
13. Docs: in `docs/plans-dashboard.md`, the "Test workers" part of "Test line" gets the drawer section, the remote run rows, the pill text and the two Settings switches (with the example of the Goal); "The registry" gets a `testWorkers` row (or its row of plan 1 names the ⚙ Settings checkbox "send waiting test runs to test workers"). In `docs/roadmap.md`, the Test workers line says plan 4 is built.
14. Add the release note with `/changelog-entry` (`changelog.d/20261214-test-workers-shipyard-view.yaml`).

## Tests

### Unit tests

- `book.test.mjs` (fake clock): `setOff(['mini'])` → an offer that `mini` alone could take gives null, and with a second worker `pc` the offer goes to `pc`; `setOff([])` → `mini` takes offers again; a job that is `waiting` for `mini` when it turns off still reaches its next poll; a job reserved for `mini` (not yet confirmed) when it turns off still reaches `mini` after `confirm()`; a running job of an off worker keeps its beat and its done; `workers()` gives `seenAt` and `polling`, `held` of a reserved and a running job, `off`; a worker with no poll for 10 min and no job leaves the list, an off worker stays, a worker with a job stays; an off name that never polled is listed with `seenAt: null`; the top-level `jobs` list has `pid` 4242 for the id `4242-7-1`, the offer's `project` and `since`, and holds no done, lost or dropped job; the list is sorted by name.
- `routes-test-workers.test.mjs` (temp `ctx.CENTRAL`, so the owner's real file is never touched): `POST /api/workers/switch` `{"name":"mini","on":false}` → 200, the file holds `{"off":["mini"]}`, the next offer that only `mini` could take gives 204; `on: true` → the name leaves the file and the offer gives 200; a bad name (`../x`, 41 characters), a missing `on`, `on: "no"`, an array body → 400 and the file is unchanged; a 65th off name → 400; the same off request twice → 200 both times and one `mini` entry in the file; a write error (a `CENTRAL` folder that the test makes read-only with `chmodSync(dir, 0o500)`, put back in a `finally`) → 500 with exactly `{ error: 'test workers error' }` (no path of the temp folder in the answer), no file change, and the next offer to `mini` still gives 200 (the book is unchanged); a bad JSON file at build → no off worker and no crash; a file with `{"off":["mini"]}` at build → `GET /api/workers` gives `mini` with `off: true` and `seenAt: null`; `GET /api/workers` with a running job gives the Contracts shape (worker `held`, the job's `pid`, `project`, `part`, `parts`, `state`) and no `token` key anywhere in the answer.
- `workers-view.test.mjs`: `withRemote()` adds the remote part to the run of the same pid and project and not to a run of another pid with the same root, nor to a run of the same pid and another project, but to a run of the same pid with `project: null`; it gives a new list and the input runs are unchanged (deep-equal to a copy made before); two jobs of one pid with no run give one remote-only run with both parts, after the line runs; a run with 2 local parts and 1 remote part gives `remoteText` `1 of 3 parts on mini`; `workersHtml()` with null and with `{ error: 'not found' }` gives the fixed line, with an empty list gives `''`, with `mini` (on, seen 3 s ago, a job of `claude-config`) and `pc` (off, never seen, `os: null`, `budget: null`) gives two rows with `6/6`, `claude-config full 1/1`, `3 s ago`, `on`, and `–` for the OS, cores and last seen of `pc` with `off`; with a `shown` that hides `claude-config` the Parts cell of `mini` says `+1 hidden` and does not name `claude-config`, while the row and its `6/6` stay; a name `<b>x` is escaped; an on worker seen 90 s ago and not polling shows `not seen`; `workerPill()` with null, `{ error }`, no worker, and only an old worker (seen 3 min ago, no job) gives null; only an off worker that polls now and holds no job → null; with `mini` 6 of 6 held gives `workers 6/6` and its line; an off worker with a job adds its cores and counts in `off`.
- `dashboard-test-line.test.mjs` (cut-out drawer code, fetch answers by URL): the drawer with a workers answer shows the "Test workers" section between the line table and "Branch suites"; a run with a local part and a remote job of its pid shows `runs 1 of 2 parts (2 cores), 1 of 2 parts on mini` in its State cell; with no local ticket and one remote job of a shown project, the drawer draws the remote-only row, has no "The line is empty." text, and its State cell is `1 of 1 part on mini` with no `waits, needs`; a remote-only run of a project that the picker hides is counted in the hidden runs line, not as waiting, and not drawn; a failed `/api/workers` read and a 404 `{ error }` answer still draw the line and the suites; an empty worker list draws no section; the pill shows `8/10 · workers 6/6` and the worker line in its title, `(1 off)` with an off worker that holds a job, and `8/10` alone with no live worker or a failed workers read; the drawer and the pill still keep one timer each.
- `dashboard-test-line.test.mjs` (the shared test dashboard, whose `CENTRAL` is in its throwaway HOME): `POST /api/workers/switch` with a cross-site `Origin` through `raw()` → 403 and no switch file, as the `/api/test-budget` check does.
- `workers-card.test.mjs`: `workersCardHtml()` gives one checked box for an on worker and an unchecked box for an off worker, escapes the name, gives no card for a null answer and the start hint for an empty list; `switchChanges()` gives only the changed names; `saveSwitches()` posts each change, calls `saved()` for each saved one, stops and alerts on the first refused post (the change before it was reported to `saved()`, the one after it was not posted), and gives true with no change and no post; `workersCardHtml()` with `{ error: 'not found' }` gives no card and an off worker with `os: null, budget: null` shows `–`; the panel wiring (as in `budget-card.test.mjs`): `panel.js` imports `workers-card.js`, reads `/api/workers` in the `r.ok ? r.json() : null` form, draws `workersCardHtml(` after `budgetCardHtml(`, `settingsDirty` reads `workersDirty()` before the budget term, the off maps are declared outside `render()`, it calls `saveSwitches(` before the `/api/launch-gate` post, and has the `data-tw` box with the text `send waiting test runs to test workers`.

### End-to-end tests

- None: the project has no end-to-end suite ("Test (end to end)" is not available yet). The route test drives the real routes of `testWorkersRoutes()`; the drawer and card tests run the page code with made-up answers.

### Harness constraints

- A real worker on another computer cannot run in `npm test`. The book and route tests use a fake clock and a fake worker poll; the owner's first look with the real Mac mini is the Browser test below.
- The populated drawer, pill and card with a real second computer are not in `npm test`; the Browser test fakes the worker with `curl` against a test dashboard, and the owner sees the real Mac mini after the merge.

### AI output

None.

## Browser test

- Routes: `/` with the 🧪 Test line drawer open (⋯ → Test line), the 🧪 header pill (`#hdtestline`), and ⚙ Settings (`#settingsbtn`).
- Siblings: the Settings cards "Test cores (all projects)" and the engine card (the same save flow), the project card checkbox "update open auto/ PRs after a merge" (the same row), and the "Branch suites" section of the drawer (the same section look).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, for the drawer, the pill and the Settings panel.
- Account and data (every command in a form that the run allow rules match: `DASH_PORT=` first for the test dashboard, and `curl -s -o /dev/null -w '%{http_code}' …` for each HTTP call; `RUN_EXTRA_ALLOW` of `.claude/scripts/auto-pipeline.sh`):
  1. A throwaway HOME `<tmp>` = `.plans/auto-runs/<slug>-browser-home/` of the run worktree (gitignored; the files are made with the Write tool, no `git init`). The project is the run worktree itself: its origin comes from `git remote get-url origin` (an allowed read), so no new git repo is needed.
  2. `<tmp>/.claude/pipeline-projects.json` with the project `demo-web` (root = the run worktree, `testWorkers: true`), and `<tmp>/.claude/pipeline-dashboard/workers.json` with `{"bind":"127.0.0.1","port":<free worker port>}`.
  3. The test dashboard: `DASH_PORT=<free port> HOME=<tmp> CHECK_SLOT_DIR=<tmp>/slots DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` in the background; it adds the token to its `workers.json` (read it with the Read tool). Stop it by its PID at the end.
  4. A long poll of `pc` in the background (Bash `run_in_background`, as each poll below: a poll waits up to 50 s): `curl -s -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer <token>' 'http://127.0.0.1:<worker port>/worker/next?name=pc&budget=6&os=linux'`.
  5. A long poll of `mini` in the background (the same form with `name=mini&budget=6&os=darwin`).
  6. At once (a reservation with no confirm is dropped after 10 s): the offer and the confirm on the main port (`curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '<body>' http://127.0.0.1:<port>/api/workers/offer`, then `/api/workers/confirm`), with the body `{"id":"4242-1-1","origin":"<origin of step 1>","sha":"<HEAD of the run worktree, git rev-parse HEAD>","suite":"full","part":1,"parts":1,"args":[],"need":4}`: 200 (to `pc` or `mini`, whichever the book picks; the steps below say `<w>` for it), then the confirm 200.
  7. Right before each screenshot: one beat of that job (the beat body of plan 1, the same curl form) and one new background poll of `<w>`, so the job is not `lost` (30 s with no beat) and `<w>` is not `not seen` (60 s with no poll). When the job is lost anyway, repeat step 6 with the next id (`4242-1-2`).
- What to compare: the old app on http://127.0.0.1:4899 against the new code. The old drawer has no workers section and the old pill shows only `used/budget`. The new drawer shows the remote-only row `demo-web · full · 1 of 1 part on <w>` (no "The line is empty."), and the section with `<w>` (`4/6`: the job holds min(need 4, budget 6), the plan-1 rule; `demo-web full 1/1`) and the other worker (`0/6`). The pill shows `· workers 4/12` while both workers are on and live. The Settings panel shows the "Test workers" card with both workers and the project switch on `demo-web`. Clear the worker that has no job and save: its drawer row says `off`, and the pill shows `· workers 4/6` (an off worker with no job is not live). Then, with a live background poll of that off worker (and of `<w>`), an offer with id `4243-1-1` and need 4 gives 204 (the off worker is skipped, and `<w>` has only 2 free cores, less than min(4, 6)), and the off worker's poll gets no job. With the picker set to another project, the Parts cell of `<w>` says `+1 hidden`. Stop the beats: after 30 s the remote-only row goes away. With no `workers.json` (a second start) the drawer and the pill look as the old ones, and the Settings panel shows the "Test workers" card with the start hint and no box (the feature answers an empty list), plus the project switch.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-test-workers.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/workers-view.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/dashboard-test-line.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/workers-card.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/budget-card.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/features.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/routes-page.test.mjs
node .claude/scripts/check-slot.mjs full
```
