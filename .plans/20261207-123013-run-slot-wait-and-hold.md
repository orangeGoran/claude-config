# Plan: Run screen — show the plans that wait for a run slot, with Hold and Release

- **Base**: main
- **Tickets**: orangegoran/claude-config#77

## Goal

The owner sees every plan that is ready to run but waits for a run slot, sees why it waits, and can hold one plan so that nothing starts it until the owner releases it.

Today (seen on 2026-12-07 at about 12:40) three plans with met `Waits for:` lines (#73 unit-suite-reruns, #59 check-slots, #64 dashboard-page-markdown) show nowhere on the run strip. The watcher starts them by itself when the launch gate frees a slot (limit 3 runs over all projects). The owner cannot hold one (#73 is being rewritten and must not start from the old text). A conductor-launched plan (#75, queued at 11:07) showed `queued by the conductor — starts at the next watcher check` for more than 1.5 hours, while the real reason was that all run slots were in use.

This plan delivers:

1. A run-strip group `🚦 Ready, waiting for a run slot` with every plan that can start but has not started: plans with all `Waits for:` lines met, conductor go plans (`dash launch`), plans in the launch line, and every held plan that has no run and no worktree. Each row says why it waits, for example `all run slots are in use (run slots 3/3, CPU load 4.1/14, memory 42% free)`.
2. A `⏸ Hold` button on each not-held row of that group, and a `▶ Release` button on a held row (also in the plan view). A held plan is not started by the watcher (Waits for and go starts) or by the launch line, and ▶ Launch refuses it, until the owner releases it.
3. The real reason in place of `starts at the next watcher check` when the launch gate is closed.

Example, end to end: the limit is 3 and 3 runs run. #73 has its `Waits for:` line met. The watcher tick finds #73 can start, checks the gate (`runs 3/3`, closed) and keeps the result with its time. The run strip shows `🚦 Ready, waiting for a run slot · 1` with the row `#73 … 🚦 Waits for met — last check: all run slots are in use (run slots 3/3, CPU load 4.1/14, memory 42% free)` and `⏸ Hold`. The owner clicks `⏸ Hold`: `POST /api/hold { project: 'claude-config', slug: '20261207-093511-unit-suite-reruns', hold: true }` writes `hold: '<ISO time>'` for that slug in `plan-meta.json`. The row now says `🚦 Waits for met — ⏸ held by you` with `▶ Release`. One run ends: the next watcher tick skips #73 (held). After the rewrite, the owner clicks `▶ Release`; the next tick with an open gate starts #73.

## Context

- Parent plan sections: none. This is a standalone change of the dashboard (`docs/roadmap.md` has no parent plan for the launch queue; the launch queue plan is done, `changelog.d/20261130-launch-queue-resource-gate.yaml`).
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: none.
- No open `from-pipeline` tickets (`gh issue list --label from-pipeline --state open --json number,title --limit 100` gave `[]`).
- Old data: `plan-meta.json` entries have `{ status, tags }` and no `hold`. A missing `hold` means "not held", so no fix-up is needed.

## Decisions taken for the owner

- **D1 — A separate hold flag, not the `parked` status.** Hold writes `hold: '<ISO time>'` in the plan's `plan-meta.json` entry. Reason: `parked` (set from the status menu, `POST /api/meta`) already stops the watcher, but it moves the plan to the Backlog column of the Board, it replaces the plan's own status (Release would not know the old one), and it does not hold the launch line (`itemAction()` starts a parked plan, `launch-gate.test.mjs` "a parked plan and a cleaned plan start").
- **D2 — Hold holds every start path of a ready plan.** The watcher (Waits for and go plans) skips it; a held item in the launch line keeps its place and does not start (`itemAction()` gives `'wait'`), and the next items can start; `POST /api/launch` refuses a batch with a held plan (409 `{ ok: false, output: 'The plan <slug> is held: click ▶ Release first.' }`, the shape of `PR_UPDATE_BUSY`, so `post()` in the page shows it). Reason: the owner wants "nothing starts it until released". Not changed: ⟳ Resume (it continues a run that exists, not a ready plan) and generic launchers (projects with no pipeline have no watcher start and no hold button).
- **D3 — The new group takes the in-line and conductor rows out of `⏳ Starting`.** `⏳ Starting` keeps only plans whose launcher sets up now (`launch.state === 'starting'`, "setting up…"). The plans in line, the go plans, the Waits-for-met plans and the held plans go to `🚦 Ready, waiting for a run slot`. Reason: they all wait for the same gate; "Starting" for a plan that waits 1.5 hours misleads. The row text change of point 3 of the ticket is then in the new group. The group also lists go plans that are held for another reason (parked, a sprint rule; `goList()` `held`) and, in a dashboard without the watcher lock, Waits-for-met plans with the fallback text; they show under `⏳ Starting` today, and their row names the reason.
- **D4 — The reason text is a new row field `slotWhy`; `launch.reason` stays as it is.** `slotWhy` is the full gate text of the last gate check of this server (`gateText(lastGate)`), only while that check is fresh (`DASH_GATE_FRESH_MS`, default two times the longer of the watcher and queue intervals); else null, and the page shows the fallback text. The page shows it as `last check: <text>`, because it is the last gate result of the server, not a check for this plan now. The `launch.reason` of a plan in line keeps today's rule (`queuedLaunch()` reads `lastGate` with no age check); the page uses it only when `slotWhy` is null. Reason: tests and the chip title read `launch.reason` (`'runs 6/6'`, `'CPU load 20.0/8'` in `watcher.test.mjs`, `watch.test.mjs`, `groups.test.mjs`); a new field changes no existing consumer, and an old gate result must not show as the reason.
- **D5 — No `dash hold` CLI command and no `plan-lanes.mjs` change in this plan.** Reason: the ticket asks for page buttons; `.claude/scripts/plan-lanes.mjs` is an owner-only path for a headless run. A held plan in a `/plans-parallel` batch gets the 409 of D2 at ▶ Launch. Both can be a later ticket.
- **D6 — `POST /api/hold` has the access of every other POST route.** Reason: the server answers only loopback requests with a local host name and no cross-site Origin (the request guard after `LOOPBACK` in `server.mjs`; a cross-site `Origin` gets 403, as `/api/unqueue` in `watcher.test.mjs` "launch queue: Remove from line…"). The dashboard has no sign-in, so no 401 case exists.
- **D7 — `dash launch` does not refuse a held plan.** The go record is written, and the go list says `held by you` until Release. Reason: the conductor's launch and the owner's hold are two separate facts; the hold wins at start time.
- **D8 — A hold on a launch-line item that is marked as started does not stop that start.** The launcher is on its way (`startedAt`); `itemAction()` checks the hold only for an unmarked item. When that launcher dies, the next check unmarks the item (`'retry'`) and then the hold keeps it in line. Reason: the start is already past the last check; the docs say so.
- **D9 — A hold stays with the slug.** ↩ Archive keeps the `plan-meta.json` entry, so ↩ Unarchive brings the hold back, and the plan shows `⏸ held` with ▶ Release. Reason: status and tags behave the same today; plan slugs carry a time stamp, so a new plan with the same slug does not happen in practice.

## Hard rules

- **Restart after dashboard changes**: the run changes `apps/dashboard/server.mjs`, `launch-gate.mjs`, `watch.mjs` and `page/`. The run is in a worktree, so its report lists `npm run restart` (after merge and pull in the main checkout) under Open items.
- **No npm dependencies**: only Node built-ins and plain browser JS. No package is added.
- **Public repo: no private data**: tests use made-up projects and slugs (`hold-web`, `held-plan`). No paths or names of real projects.
- **Global rules affect every project**: not touched. No change to the root `CLAUDE.md` or `skills/`.
- **Never stop processes by name**: the browser test stops its test dashboard by its PID.
- **Tests for logic changes**: unit tests in `apps/dashboard/test/launch-gate.test.mjs`, `watch.test.mjs`, the new `slot-wait.test.mjs`, and server tests in `watcher.test.mjs` and `dashboard.test.mjs`.
- **Docs: current state only**: `docs/plans-dashboard.md` sections "Launch queue", "Waits for and the event watcher" and "The conductor" describe the new state, one line per paragraph, no history (the 2026-12-07 facts of the Goal stay out of the docs and the changelog).

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/hold` | POST | Local only, as every route: loopback address, a local host name, no cross-site `Origin` / `Sec-Fetch-Site` (403 otherwise, the request guard of `server.mjs`). No sign-in exists, so no 401. No rate limit, as `/api/meta`. |
| `/api/launch` | POST | Unchanged access; new 409 `{ ok: false, output: 'The plan <slug> is held: click ▶ Release first.' }` when an item is held. |

## Contracts

- New `/api/state` plan row fields: `hold` (ISO time string, or null) and `slotWhy` (string, or null). Consumers: the page only (`page/app.js`, the new `page/js/slot-wait.js`).
- `go.held` of a plan row and of `goList()` can now be `'held by you'`. Consumers: the run strip (`goWhy`), the conductor bar (`ckCondBarHtml` shows `held: <text>`), and `dash.mjs` (the group status prints `, held: <g.held>` for each go plan, so it prints `held: held by you`; no code change).
- New route `POST /api/hold` body `{ project, slug, hold: boolean }` → `200 { ok: true, hold: <ISO time or null> }`; `400 { error: 'bad request' }` (unknown project, bad slug, `hold` not a boolean); `400 { error: 'not a pipeline project' }` (as `/api/launch`); `404 { error: 'no plan' }` (no `<slug>.md` in the project's plans folder); 403 (cross-site, the guard).
- `POST /api/launch`: new 409 `{ ok: false, output: 'The plan <slug> is held: click ▶ Release first.' }` (the first held slug of the batch).
- `plan-meta.json` entry gets an optional `hold` key.
- New env `DASH_GATE_FRESH_MS` (default `2 * Math.max(WATCH_MS || 0, QUEUE_MS)`, so a bad `DASH_WATCH_MS` cannot make it `NaN`), in the server help text and the docs Environment table.

## Reference implementation

- Closest existing pattern: the `parked` status hold of the watcher (`canAutoLaunch()` in `watch.mjs`, `notNow()` in step 6 of `watchProject()`, `goList()` in `server.mjs`), the launch-line `'wait'` of a busy chat (`itemAction()` in `launch-gate.mjs`, `queuedLaunch()` "waits for its chat"), the `prUpdateHeld` 409 of `/api/launch`, the `/api/meta` and `/api/unqueue` route rows, and the `⏳ Starting` group of `renderList()` in `page/app.js` (`stripGroup()`, `stripRow()`, `data-why` buttons).
- Files read end to end: `apps/dashboard/launch-gate.mjs`; `server.mjs` launch-queue section (`writeJsonFile` to `queuedLaunch`), watcher step 6, `listPlans()`, `goList()`, `/api/meta`, `/api/unqueue`, `/api/launch`, `GET /api/launch-gate`, `planPost()`; `watch.mjs` `canAutoLaunch()`; `page/app.js` `starting` to `autoChips`, `renderList()`, the plan-view button block (`stt`); `docs/plans-dashboard.md` "Launch queue" and the Waits-for rules list; tests `watcher.test.mjs` "a parked plan never starts by itself", "launch queue: Remove from line…", `launch-gate.test.mjs`, `watch.test.mjs` canAutoLaunch table and the `autoChips` harness, `dashboard.test.mjs` "the run strip shows starting plans first…", `insights-math.test.mjs` (module test pattern).
- Mirror:
  - `status === 'parked'` in `canAutoLaunch()` → `!plan.hold` in the same function.
  - `['parked','proposed'].includes(loadMeta(proj)[p.slug]?.status)` in `notNow()` → the same line also checks `loadMeta(proj)[p.slug]?.hold`.
  - `prUpdateHeld(proj, item.slug)` skip in `startFromLine()` → a `hold` skip next to it.
  - `b.items.some((i) => prUpdateHeld(proj, i.slug))` 409 in `/api/launch` → a held 409 next to it.
  - `st === 'parked'` in `goList()` → `meta[slug]?.hold ? 'held by you'` first.
  - `/api/meta` row (`planPost`) → `/api/hold` row (`planPost`).
  - `stripGroup('wc', '⏳ Starting', …)` → `stripGroup('wc', '🚦 Ready, waiting for a run slot', …)`; `data-why` button wiring → `data-hold` button wiring.
  - `page/js/insights-math.js` + `test/insights-math.test.mjs` → `page/js/slot-wait.js` + `test/slot-wait.test.mjs`.
- Deviations: `itemAction()` gives `'wait'` for a held item only when it is not marked as started (D8). `/api/hold` checks that the plan file exists (404), which `/api/meta` does not: a hold of a plan that does not exist would show nowhere and could never be released.

## Affected files

- `apps/dashboard/launch-gate.mjs` — modified: new `gateText(g)`; `itemAction()` waits for a held unmarked item; doc comments.
- `apps/dashboard/watch.mjs` — modified: `canAutoLaunch()` refuses a plan with `hold`; doc comment.
- `apps/dashboard/server.mjs` — modified: import `gateText`; `GATE_FRESH_MS` and its help-text entry (and ▶ Release in the `DASH_TEST_TICK` entry); `lastGate.at`; `listPlans()` row fields `hold`, `slotWhy`; watcher step 6 `notNow()` hold check; `startFromLine()` hold skip; `goList()` `held by you`; `/api/meta` keeps `hold`; `/api/launch` held 409; new `/api/hold` row in `ROUTES`.
- `apps/dashboard/page/js/slot-wait.js` — new: pure `slotWaiting(p)`, `slotReason(p)`, `slotLabel(p)`.
- `apps/dashboard/page/app.js` — modified: import the module; `lineWhy`/`goWhy` use `slotReason`; `⏸ held` chip in `autoChips()`; `renderList()` new group with Hold/Release buttons, `⏳ Starting` only for `starting(p)`; plan view `▶ Release` / `⏸ Hold` button.
- `apps/dashboard/test/launch-gate.test.mjs` — modified: `gateText`, held `itemAction`.
- `apps/dashboard/test/watch.test.mjs` — modified: `canAutoLaunch` held row; the `autoChips` harness passes `slotReason`; a `⏸ held` chip test; the fallback text tests.
- `apps/dashboard/test/slot-wait.test.mjs` — new: module tests.
- `apps/dashboard/test/watcher.test.mjs` — modified: server tests of hold, release, line, go, launch 409, `slotWhy` fresh and old, `/api/hold` answers, `/api/meta` keeps hold.
- `apps/dashboard/test/dashboard.test.mjs` — modified: the test "the run strip shows starting plans first, then the plans in the launch line by their place" changes to the new split (Starting: only starting; the new group: the line by place); `renderList()` group wiring.
- `docs/plans-dashboard.md` — modified: the Environment table (`DASH_GATE_FRESH_MS`, the `DASH_TEST_TICK` row), "Launch queue", the Waits-for "does not start a plan by itself when" list, "The conductor" `⏳ Starting` sentence and held reasons.
- `changelog.d/20261207-run-slot-wait-and-hold.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `gateText()` | `apps/dashboard/launch-gate.mjs` | named export | `server.mjs` (the existing `import { gateCheck, … } from './launch-gate.mjs'` line) | — |
| `POST /api/hold` | `server.mjs` | — | page `post('/api/hold', …)` | one row in `ROUTES`, after the `/api/meta` row; `routeProblems()` checks duplicates at start |
| `page/js/slot-wait.js` | `apps/dashboard/page/js/` | named exports | `page/app.js` (`import { slotWaiting, slotReason, slotLabel } from './js/slot-wait.js'`) | none: the server serves every `page/js/<name>.js` (apps/dashboard/AGENTS.md), a restart loads it |
| `DASH_GATE_FRESH_MS` | `server.mjs` (`envMs()`, next to `GAP_MS`) | — | `listPlans()` | — |

## Breaking changes

- `canAutoLaunch(plan, …)`: one more condition. Consumers: `server.mjs` step 6, `watch.test.mjs`. Rows without `hold` behave as before.
- `itemAction(item, plan, …)`: a new `'wait'` case. Consumers: `startFromLine()`, `launch-gate.test.mjs`. Rows without `hold` behave as before.
- `POST /api/meta`: it now keeps an existing `hold`. Consumers: the page status/tag editor. No answer change.
- `POST /api/launch`: a new 409. Consumers: the page ▶ Launch and ▶ Launch queued (`post()` alerts `r.output` of an `{ ok: false, output }` answer, as for `PR_UPDATE_BUSY`), `watcher.test.mjs`. No held plan exists before this change.
- `⏳ Starting` run-strip group: fewer rows (D3). Consumer test: `dashboard.test.mjs` "the run strip shows starting plans first, then the plans in the launch line by their place" (it reads `const launching` and expects the queued rows): step 12 changes it.
- `lineWhy`/`goWhy` in `app.js` call `slotReason`: the `autoChips` harness of `watch.test.mjs` (a `new Function` with `chatChip` and `prChip`) gets `slotReason` as a parameter in step 12; its text tests keep `starts at the next check` for a plan in line.
- `/api/state` rows: two new fields; nothing removed.

## Steps

1. `apps/dashboard/launch-gate.mjs`: add `export function gateText(g)` with an ASD-STE100 doc comment. It returns null when `g` is null or `g.open`; else `<lead> (run slots <running>/<maxRuns>, CPU load <load to 1 decimal>/<cores>[, memory <memFree>% free])`, where `<lead>` is `all run slots are in use` when `running >= maxRuns`, else `g.reason`. The memory part shows only when `memFree` is a number. Example: `{ open: false, reason: 'runs 3/3', running: 3, maxRuns: 3, load: 4.12, cores: 14, memFree: 42 }` → `all run slots are in use (run slots 3/3, CPU load 4.1/14, memory 42% free)`.
2. `launch-gate.mjs` `itemAction()`: after the two `'drop'` lines, add `if (!marked && plan.hold) return 'wait';`, and add the held case to the doc comment (`'wait'`: "the owner holds it (`plan.hold`) and it is not marked").
3. `apps/dashboard/watch.mjs` `canAutoLaunch()`: add `&& !plan.hold` after the `parked`/`proposed` check; add "the owner does not hold it" to the doc comment.
4. `apps/dashboard/server.mjs`: add `gateText` to the `import { gateCheck, parseMemoryFree, queueOrder, itemAction, dropReason } from './launch-gate.mjs'` line. Next to `GAP_MS` add `const GATE_FRESH_MS = envMs('DASH_GATE_FRESH_MS', 2 * Math.max(WATCH_MS || 0, QUEUE_MS));` with a comment, and a `DASH_GATE_FRESH_MS=<n>` entry in the help text (the env list at the top of `server.mjs`, after `DASH_LAUNCH_GAP_MS`); in the `DASH_TEST_TICK=1` help entry, add ▶ Release to the list of things that still check the line. In `gateNow()` store `at: Date.now()` in `lastGate`. In `listPlans()` active rows, add `hold: meta[slug]?.hold || null,` and `slotWhy: live || !lastGate || Date.now() - lastGate.at > GATE_FRESH_MS ? null : gateText(lastGate),` (next to `status:`).
5. `server.mjs` watcher step 6 `notNow()`: change the line `if (['parked', 'proposed'].includes(loadMeta(proj)[p.slug]?.status)) return true;` to read the meta entry once and also return true when its `hold` is set.
6. `server.mjs` `startFromLine()`: after `if (prUpdateHeld(proj, item.slug)) continue;` add `if (loadMeta(proj)[item.slug]?.hold) continue;   // the owner holds the plan: it keeps its place`.
7. `server.mjs` `goList()`: compute `held` as `meta[slug]?.hold ? 'held by you' : <the existing expression>`.
8. `server.mjs` `/api/meta` row: keep an existing `hold`: `m[b.slug] = { ...(m[b.slug]?.hold ? { hold: m[b.slug].hold } : {}), status: …, tags: … }`.
9. `server.mjs` `/api/launch` row: after the `prUpdateHeld` 409 line, add `const meta = loadMeta(proj), held = b.items.find((i) => meta[i.slug]?.hold); if (held) return json(res, 409, { ok: false, output: 'The plan ' + held.slug + ' is held: click ▶ Release first.' });`.
10. `server.mjs` `ROUTES`: after the `/api/meta` row, add `{ method: 'POST', path: '/api/hold', handler: planPost(async ({ res, b, proj }) => { … }) }`. `!proj.hasPipeline` → 400 `{ error: 'not a pipeline project' }`; `typeof b.hold !== 'boolean'` → 400 `{ error: 'bad request' }`; no `path.join(proj.plansDir, b.slug + '.md')` → 404 `{ error: 'no plan' }`. Else load the meta, set `hold: new Date().toISOString()` (true; an existing hold keeps its time) or delete the `hold` key (false; an entry with no other key is removed; no entry → nothing to write), `saveMeta(proj, m)` when it changed, `invalidateState()`, answer `{ ok: true, hold: <value or null> }`. On release, call `queueTick()` when `queueOn()` (no await), so a released line item does not wait a full interval. Doc comment above the row.
11. `apps/dashboard/page/js/slot-wait.js` (new, pure, no import): export
    - `slotWaiting(p)`: false when the plan is archived, live, has `launch.state` `starting` or `failed`, or `p.hasPipeline` is false. Else true when one of: `p.hold` with no `p.run` and no `p.worktree` (a held plan that already ran is in its run group; the plan view keeps ▶ Release); `launch.state === 'queued'`; `p.go` with no `p.launch` and no `p.run`; all `p.waits` met (non-empty list) with no `p.run`, `p.launch`, `p.worktree` or `p.go` and a status that is not `proposed` or `parked`.
    - `slotReason(p)`: the reason by kind. Held (`p.hold`): `⏸ held by you`. In line: `waits for its chat` (when `launch.reason` says so), else `last check: <p.slotWhy>`, else `launch.reason`, else `starts at the next check`. Go plan: `p.go.held`, else `waits for its chat` when `p.chatting` or `p.chatWaits`, else `last check: <p.slotWhy>`, else `starts at the next watcher check`. Waits met: `waits for its chat` when `p.chatting` or `p.chatWaits`, else `last check: <p.slotWhy>`, else `starts at the next watcher check`. A held plan that is none of these (for example its waits are not met any more) gives `⏸ held by you`.
    - `slotLabel(p)`: `🚦 in line #<position> — `, `🚦 queued by the conductor — `, `🚦 Waits for met — ` or `⏸ `, followed by `slotReason(p)` (the held-only case gives `⏸ held by you`).
    Doc comments in ASD-STE100.
12. `apps/dashboard/page/app.js`: add `import { slotWaiting, slotReason, slotLabel } from './js/slot-wait.js';` next to the insights-math import. Make `lineWhy` and `goWhy` return `slotReason(p)`. In `autoChips()` add `<span class="chip warn" title="Held: nothing starts it until you click ▶ Release">⏸ held</span>` when `p.hold`. In `renderList()`: `launching` keeps only `starting(p)`; add `const waiting = inPick.filter(slotWaiting).sort((a, b) => linePos(a) - linePos(b));`, `sWaiting = strip(waiting)`, add `sWaiting.length` to the `rs.className` check. After the `⏳ Starting` group add `stripGroup('wc', '🚦 Ready, waiting for a run slot', sWaiting, (p) => stripRow(p, 'warn', slotLabel(p), '<button class="mini" data-hold="' + p.key + '" data-on="' + (p.hold ? '0' : '1') + '">' + (p.hold ? '▶ Release' : '⏸ Hold') + '</button>'))`. The `⏳ Starting` row text becomes only `setting up…`. Wire `rs.querySelectorAll('[data-hold]')` like `[data-why]`: `e.stopPropagation()`, find the plan, `post('/api/hold', { project, slug, hold: el.dataset.on === '1' }, true)`. In the plan-view button block, add `▶ Release` when `p.hold` and `⏸ Hold` when `slotWaiting(p) && !p.hold` (same post). In `apps/dashboard/test/dashboard.test.mjs`, change the test "the run strip shows starting plans first, then the plans in the launch line by their place": `launching` gives `['demo/go']`, and a `waiting` list (picked from `app.js` with `slotWaiting` from the module) gives `['demo/one', 'demo/two', 'demo/three']`; the test rows get `hasPipeline: true` (else `slotWaiting` drops them). In `apps/dashboard/test/watch.test.mjs`, pass `slotReason` (imported from `../page/js/slot-wait.js`) into the `autoChips` harness `new Function`.
13. `docs/plans-dashboard.md`: in "Launch queue", add one paragraph on the run-strip group, its reason text and ⏸ Hold / ▶ Release (a held plan keeps its place in line; ▶ Launch refuses a held plan; a hold does not stop a start that is already under way); add "the owner holds it (⏸ Hold)" to the "does not start a plan by itself when" list; add a `DASH_GATE_FRESH_MS` row to the Environment table (after `DASH_LAUNCH_GAP_MS`) and ▶ Release to the `DASH_TEST_TICK` row's list of things that still check the line; in "The conductor", change "the sidebar lists it under ⏳ Starting" to the new group and add `held by you` to the example reasons and to the held reasons list.
14. `changelog.d/20261207-run-slot-wait-and-hold.yaml`: the release note (`/changelog-entry`), `kind: added`, `audience: internal`, `scope: dashboard`; the summary says to run `npm run restart` after the merge.

## Tests

### Unit tests

- `launch-gate.test.mjs`: `gateText` — null for null and for an open gate; the example of step 1 exactly; `memFree: null` leaves the memory part out; a CPU-load reason keeps `CPU load 20.0/8` as the lead. Would fail without step 1.
- `launch-gate.test.mjs`: `itemAction(item(), plan({ hold: '2026-12-07T12:00:00Z' }), …)` → `'wait'`; a marked held item past `pendingMs` with no launcher → `'retry'`; a held plan with a worktree → `'drop'`.
- `watch.test.mjs`: one row in the `canAutoLaunch` table: `held: [{ ...plan, hold: '2026-12-07T12:00:00Z' }, met, {}, 0]` → false. `autoChips` with `hold` shows `⏸ held`, without it no `⏸ held`. The existing `🚦 in line #1` test keeps `title="starts at the next check"`.
- `slot-wait.test.mjs` (mirror `insights-math.test.mjs`): the module is pure (no import, document, window, localStorage); app.js imports each used export and declares none of them; `slotWaiting` true for each kind (held, in line, go, waits met) and false for live, starting, failed, archived, no pipeline, proposed, parked waits-met, a plan with a run, a plan with an unmet wait and no hold; a held plan with unmet waits is true; a held plan with a run or a worktree is false; `slotReason` per kind (a `slotWhy` shows as `last check: <slotWhy>`) and its order (held first; in line: chat, slotWhy, launch.reason, `starts at the next check`; go: go.held before slotWhy; waits met: chat before slotWhy, fallback `starts at the next watcher check`); `slotLabel` prefixes.

### End-to-end tests

The dashboard has no separate end-to-end harness; the server tests in `watcher.test.mjs` start a real test server (watcher on, `DASH_TEST_TICK=1`, `envFor()` with a calm `DASH_LOAD_FILE` and `DASH_LAUNCH_GAP_MS: '0'`):

- "a held plan with met Waits for lines does not start; Release starts it" (mirror "a parked plan never starts by itself"): `POST /api/hold { hold: true }` → `{ ok: true, hold: <ISO> }`; a second hold keeps the same time; settle `wait-met`; ticks; `argsOf(web)` is `[]`; the plan row has `hold` set; `POST /api/hold { hold: false }` → `{ ok: true, hold: null }`; settle until `argsOf(web)` has the plan.
- "a held plan keeps its hold when its Waits for line changes": hold, edit the plan's `Waits for:` line to an unmet one → the row still has `hold` (the page lists it with Release, unit test of `slotWaiting`).
- "launch queue: a held plan keeps its place and the next one starts" (mirror the q-kinds test), in this order: a busy load file; ▶ Launch both plans (they go in line, none starts); hold the first; write a calm load file; tick and settle → the second started, the first is still `launch.state === 'queued'` at position 1; release → it starts.
- "▶ Launch refuses a held plan": `POST /api/launch { items: [{ slug: other }, { slug: held }] }` → 409 `{ ok: false, output: 'The plan held is held: click ▶ Release first.' }` (it names the held slug), nothing in line (`GET /api/launch-gate` items empty); after release → 200.
- "a held go plan shows held by you" (mirror the go3 test): after `launchGo`, hold → `(await plan(..)).go.held === 'held by you'` and it does not start; release → starts.
- "slotWhy names a fresh closed gate and drops an old one": `DASH_GATE_FRESH_MS: '1500'`, a load file `{ load: 20, cores: 8 }` and a met-waits plan; after a tick the row's `slotWhy` matches `/^CPU load 20\.0\/8 \(run slots \d+\/\d+, CPU load 20\.0\/8\)$/` (step 1; no `memFree`, so no memory part). Then hold the plan (no gate check runs for it), sleep 1600 ms → `slotWhy` is null. Then write a calm load file, release, tick → the plan starts (closed-to-open).
- "/api/hold answers": unknown project → 400; a project with no pipeline → 400 `not a pipeline project`; bad slug → 400; `hold: 'yes'` → 400; no plan file → 404 `{ error: 'no plan' }`; `hold: false` with no entry → `{ ok: true, hold: null }`; a cross-site `Origin: https://evil.example` → 403 (mirror the `/api/unqueue` raw() test); hold, then `POST /api/meta { status: 'ready', tags: ['x'] }` → the row still has `hold`.
- `dashboard.test.mjs` (page text): the changed "run strip" test of step 12; `renderList()` has the `🚦 Ready, waiting for a run slot` group with `slotLabel(p)` and `data-hold`.

### Harness constraints

- The server tests cannot see the real CPU load or memory: `DASH_LOAD_FILE` gives them. The real-machine text is checked only in the browser test.
- The run-strip click handlers are not run by `dashboard.test.mjs` (it reads the page text); the click of ⏸ Hold / ▶ Release is checked in the browser test.
- A dashboard without the watcher lock has no gate result: its `slotWhy` is always null and it shows the fallback text. Only the lock holder is tested for the gate text.

### AI output

None.

## Browser test

- Routes: `/` (the run strip in the sidebar).
- Before (old code): read-only screenshots of the run strip of http://127.0.0.1:4899 (the main dashboard, as `/skill-3-test` Step 2.5 and the `plans-dashboard` profile notes say): no click, no POST, no registration. When it has no plan in line or waiting, write "before: no waiting plan on the old dashboard" and compare against the description in the Goal.
- After (new code): one test dashboard of this tree on a free port with a throwaway HOME: `DASH_PORT=<free port> HOME=<test dir> DASH_NO_OPEN=1 DASH_LOAD_FILE=<file with { "load": 20, "cores": 8 }> node apps/dashboard/server.mjs` (the command starts with `DASH_PORT=` and the relative path, so the run's allow rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` matches; the watcher stays on, so the launch line is on). In that HOME, register a made-up project `hold-web` (a folder in the test dir with `.plans/held-plan.md`, `.plans/next-plan.md` and a fake `.claude/scripts/auto-pipeline.sh` that only writes its arguments to a log file), so ▶ Launch uses the launch line and starts nothing real.
- Before any click or POST: read `/api/state` of the test dashboard and check that every project root is in the test's own folder (apps/dashboard/AGENTS.md, "A test dashboard proves it is its own before it writes"). Stop when it is not.
- Siblings: the sidebar plan row chips (`🚦 in line #n`, `⏸ held`), the Board card of a plan in line (Running column), the plan view of a plan in line (`🚦 In line #n — <reason>`, ✕ Remove from line, ▶ Release / ⏸ Hold).
- Same in every place: a table, one row per way a plan waits, one column per check:

  | Kind | Row in `🚦 Ready, waiting for a run slot` | Reason text | ⏸ Hold → `⏸ held by you`, ▶ Release back |
  | --- | --- | --- | --- |
  | ▶ Launch (launch line) | yes, `🚦 in line #1 — …` | `last check: CPU load 20.0/8 (run slots 0/<limit>, CPU load 20.0/8)` | yes, in the strip and in the plan view |
  | `Waits for:` met | covered by the server test (a met condition needs a merged PR or plan) | — | — |
  | Conductor go | covered by the server test (needs a group and a pushed plan) | — | — |

- Widths: 1440 px and 390 px with touch.
- Account and data: no sign-in (local dashboard); made-up project `hold-web` and plans `held-plan`, `next-plan`.
- What to compare: the old dashboard shows a plan in line or a go plan under `⏳ Starting` with no Hold button, and a Waits-for-met plan nowhere; the new code shows it under `🚦 Ready, waiting for a run slot` with the gate text and `⏸ Hold`; after the click the row says `⏸ held by you` and `▶ Release`, the sidebar row shows `⏸ held`; ▶ Launch of the held plan shows the 409 message; after Release the row goes back. `⏳ Starting` is empty. Stop the test dashboard by its PID.

## How to verify

```bash
node --test apps/dashboard/test/launch-gate.test.mjs
node --test apps/dashboard/test/watch.test.mjs
node --test apps/dashboard/test/slot-wait.test.mjs
node --test apps/dashboard/test/dashboard.test.mjs
node --test apps/dashboard/test/watcher.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
npm test
```
