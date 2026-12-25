# Plan: Group order and slot shares in the launch queue

- **Base**: main
- **Parent**: .plans/20261223-143554-global-conductor-parent.md
- **Lane**: full (R1 size: 12 files, limit 4)

## Goal

Each project group gets a place in one order and a share of the run slots. When runs of two or more groups wait, a free slot goes first to a group that uses fewer slots than its share. Free slots are always lent. Each waiting row says which group goes first. This is plan 1 of the parent plan.

Example: the limit is 10 and the groups `acme`, `beta`, `gamma` have the weights 6, 2, 2. `acme` alone uses all 10 slots. Two plans of `beta` become ready. One `acme` run ends: the free slot goes to `beta`, because it uses 0 of its 2 slots. The waiting `acme` plan says `waits for beta: 0 of its 2 slots are in use (slot shares)`. No run is stopped.

## Context

- Parent plan sections: Decisions taken by the owner (Q1, Q2), Decisions taken by the conductor (a, b), Plans 1.
- Decisions taken for this plan: Q1 = A (lent slots come back at the next free slots, no run is stopped); Q2 = use all slots (the limit does not change, the shares divide the limit that is set).
- Open decisions this plan does not take: the question for plan 4 in the parent plan.

How it works today:

- `gateNow()` in `features/launch/routes.mjs` counts the live runs of all projects in one number and gives open or closed. It does not know the groups. It reads the plan rows of every project (`listPlans()`), so all facts for a share are there in each check.
- Four paths start a run by themselves: `startFromLine()` (the launch line, each 30 s), `resumePaused()` (after Resume all), and in `watchProject()` the auto-resume after a usage limit (step 6a) and the start of a go plan or a plan with met `Waits for:` lines. All four call `gateNow()` inside `withStartLock()`.
- The owner's own starts skip the gate: Start now (`launchPlans()` with `force`), Resume (`resumeRun()` from `/api/resume` and Telegram) and generic launchers. `dash resume` and the resume after a PO answer (`conductorResume()` in `features/conductor/ask-po.mjs`) are actions of the conductor that also skip the gate. Fleet waves start outside the gate too.
- The watcher sees one project at a time. So the choice between groups cannot live in `watchProject()`. It goes into the result of `gateNow()`, which has the rows of all projects.

Why it is needed: on 15 December 2026 one group had 5 of 5 slots and three plans of another group waited about 4.7 hours; on 23 December one group had 10 of 10 while two plans of a third group waited (research of the lead chat from the run records and the watcher events).

Old data: no fix-up. The settings file is new, and a missing file gives the start values.

### The rules

1. **Shares.** Each group has a weight (a whole number, 0 to 100). `share = limit × weight / sum of the weights`, rounded with the largest-remainder method (a tie goes to the group that is first in the order). The sum of the shares is the limit. Weights 6, 2, 2 with a limit of 10 give 6, 2, 2; with 5 they give 3, 1, 1; with 1 they give 1, 0, 0. All weights 0 give all shares 0, and then only the order counts.
2. **Ready.** A group is ready when at least one of its plans can start now (`rowReady()`). A plan in line that the last check of the line held (`launch.held`: a sprint hold, a question for the PO, the merge wait, a failed fetch) does not count. A run that a usage limit stopped counts from the first watcher check that finds it due with no hold; no other code knows the due time. It stops to count when its plan is in `done/` or gone.
3. **The turn.** For a free slot: the first ready group in the order that uses fewer slots than its share; when there is none, the first ready group in the order (lending). Another group waits.
4. **One group alone.** When no other group is ready, no share counts.
5. **The start order wins.** A plan that is in the owner's dragged start order (`start-order.json`) skips the share check. `firstBlocker()` holds the plans after it, as today.
6. **Start now, Resume, `dash resume` and the resume after a PO answer** skip the share check, as they skip the gate. Their runs count as used slots of their group. With the launch line off (`queueOn()` is false: `DASH_QUEUE_MS=0` or no watcher) there are no shares: ▶ Launch and Resume all start at once, and the watcher starts and resumes plans through the gate only, as today.
7. **Automatic resumes follow the shares.** This covers the runs that Pause all stopped and the runs that a usage limit stopped. The order inside one group does not change: the runs of Resume all go before the line, a due auto-resume goes before a new auto-start of its project, and the line and the watcher take the start lock in turn.
8. **No idle slot.** When it is a group's turn and the gate is open, but none of its plans starts for `DASH_SHARE_HOLD_MS` (default 5 minutes), other groups stop waiting for it until one of its plans starts or its list of ready plans changes. A plan of that group that asks for a slot itself can still start. When the turn goes to another group before the time is over, the time starts again at the next turn. The time runs only between checks, so with checks that take minutes a group can lose one turn. This rule also covers two short cases: a go plan whose fetch before the start failed looks ready, because its row has no field for it; and a hold of a plan in line is known for `DASH_GATE_FRESH_MS` only, so after a long closed gate one check can give the turn to a group whose only plan is held. That check holds the plan again, and the next check gives the turn to another group.
9. **Projects with no group** are together one group with the name `''` ("No group"), always last in the order, with the start weight 0. Their plans use lent slots.
10. **A share of 0.** The shares add up to the limit, so while a slot is free, at least one group is below its share. A group with the share 0 (the weight 0, or a small limit) thus starts only when no ready group is below its share and no group before it in the order is ready. Example: `gamma` with the weight 0 is first in the order, and `beta` uses 0 of its 2 slots: a ready plan of `beta` goes first. The guide and the card say this.
11. **Only groups with a pipeline project are in the list.** Generic launchers skip the gate, so a group with only such projects gets no share.
12. **Start values and saved values.** Until the owner saves a change of the card one time, no file exists (a Save with an unchanged card writes nothing, as for the run limit), and the order and the start weights follow the registry at each check: a new, renamed or moved group gets the start weight of its place. After the first save the file decides: a new or renamed group is at the end of the list with the weight 0 until the owner sets it. The guide says this.

## Hard rules

- **Restart after dashboard changes**: the change is in `apps/dashboard/`. The run does not restart; its report lists `npm run restart` under Open items, for after the merge.
- **No npm dependencies**: only Node built-ins and repo files.
- **Public repo: no private data**: tests and docs use `acme`, `beta`, `gamma`.
- **Global rules affect every project**: not touched (no root `CLAUDE.md`, no `skills/`).
- **Never stop processes by name**: the test dashboard of the browser test stops by its PID.
- **Tests for logic changes**: unit tests for the pure module, the settings store, the gate, the rows, the texts and the card; server tests for the line and the watcher.
- **Docs: current state only**: `docs/plans-dashboard.md` and `docs/roadmap.md` describe the new state, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/group-shares` | GET | the same as every dashboard route: only this computer, a local host name and no cross-site request (`crossSiteReason()` in `server.mjs` runs before the routes); no rate limit |
| `/api/group-shares` | POST | the same |

## Contracts

The project has no shared contract source. New shapes, all inside the dashboard:

- `GET /api/group-shares` → `200 { maxRuns, groups: [{ group, weight, slots }] }` in the group order. The entry `''` is there only when a pipeline project has no group, and it is last. An error → `500 { error: 'group shares error' }`.
- `POST /api/group-shares` with `{ groups: [{ group, weight }] }` in the wanted order → `200 { ok: true, maxRuns, groups }` (the GET shape). The list must name each group of the GET answer exactly one time, else `400 { error: 'the groups changed: open Settings again' }` (for example a group that another window added). A weight that is not a whole number from 0 to 100 → `400 { error: 'weight must be 0 to 100' }`. The entry `''` can be at any place in the body and is saved last. A body with no `groups` list gives the first 400. A bad body saves nothing. A body that is JSON `null` gets the shared `500` of the request handler in `server.mjs`, as on every POST route; this plan does not change that.
- `<CENTRAL>/group-shares.json`: `{ groups: [{ group, weight }] }`.
- `/api/state` plan rows get `shareWait` (text or null) and `autoStarted` (boolean). `resumeHeld` also gives the share text of a run that Pause all stopped and that waits for its resume.
- `GET` and `POST /api/launch-gate` and `launch-gate.json` do not change.

## Reference implementation

- Closest existing pattern: the start order (a pure module, a JSON file, a reason on the row) and the quota guard (a part of the launch feature in its own file).
- Files read end to end: `apps/dashboard/core/start-order.mjs`, `apps/dashboard/features/launch/start-order.test.mjs`, `apps/dashboard/features/launch/pause-store.mjs`, `apps/dashboard/page/js/slot-wait.js`, `apps/dashboard/features/launch/slot-wait.test.mjs`, `apps/dashboard/page/js/workers-card.js`, `apps/dashboard/test/routes-watcher.test.mjs`.
- Mirror: `core/start-order.mjs` → `features/launch/group-share.js`; `pauseStore(ctx)` in `pause-store.mjs` → `shareStore(ctx)` in `share-store.mjs`; `quotaGuard(ctx, gateFile)` → `launchGate(ctx, parts)` in `gate.mjs`; `orderWhy()` and `lastCheck()` in `slot-wait.js` → `shareWhy()`; `workersCardHtml()` and `workersInnerHtml()` → `sharesCardHtml()` and `sharesInnerHtml()`.
- Deviations: the pure module is a `.js` page file in the feature folder, not a `core/` file, because the Settings card needs the same rounding as the server (the same way that `features/sprints/sprint-issue.mjs` imports `sprints.js`). `features/settings/panel.js` imports the card statically from the launch feature, not through `FEATURE_PAGES` — Settings already holds the run limit of the launch feature and is useless without it; `features/palette/palette.js` imports other features the same way.

## Affected files

- `apps/dashboard/features/launch/group-share.js` — new: the pure share rules (shares, ready rows, the turn, the hold time, the text)
- `apps/dashboard/features/launch/share-store.mjs` — new: the settings file and the two routes
- `apps/dashboard/features/launch/gate.mjs` — new: the launch gate, moved out of the launch route module, with the share picture in its result
- `apps/dashboard/features/launch/routes.mjs` — modified: uses the gate module and the store; the share check in the line and in the resume after Pause all
- `apps/dashboard/features/launch/shares-card.js` — new: the Settings card
- `apps/dashboard/features/index.mjs` — modified: the two new page files of the launch feature
- `apps/dashboard/features/settings/panel.js` — modified: loads, shows and saves the card
- `apps/dashboard/features/watcher/start-ready.mjs` — new: the read of the start order and the map of the failed start fetches, moved out of the watcher
- `apps/dashboard/features/watcher/watcher.mjs` — modified: the share check in the auto-resume and the auto-start; the group order of the projects in a tick
- `apps/dashboard/routes/project-runs.mjs` — modified: the two new row fields and the share text of a stopped run
- `apps/dashboard/server.mjs` — modified: the hold time in the help text of the environment values
- `apps/dashboard/page/js/slot-wait.js` — modified: the share reason of a waiting row
- `apps/dashboard/features/launch/group-share.test.mjs` — new: tests of the pure rules
- `apps/dashboard/features/launch/share-store.test.mjs` — new: tests of the file and the routes
- `apps/dashboard/features/launch/shares-card.test.mjs` — new: tests of the card
- `apps/dashboard/features/launch/routes-launch.test.mjs` — modified: the fourteen rows, the context keys of the new files, the share picture of the gate
- `apps/dashboard/features/launch/slot-wait.test.mjs` — modified: the share reason
- `apps/dashboard/features/pause-all/pause-all.test.mjs` — modified: a resume after Pause all follows the shares
- `apps/dashboard/features/settings/shares-panel.test.mjs` — new: the wiring of the card in the form
- `apps/dashboard/features/watcher/watcher-group-shares.test.mjs` — new: server tests of the line and the watcher
- `apps/dashboard/test/routes-project-runs.test.mjs` — modified: the new row fields
- `apps/dashboard/test/routes-watcher.test.mjs` — modified: the context check reads the moved file too, and a test of the shared map
- `apps/dashboard/test/features.test.mjs` — modified: the settings panel is a known user of the launch feature
- `apps/dashboard/AGENTS.md` — modified: one rule, an automatic start asks the share check; the file name in one example
- `docs/plans-dashboard.md` — modified: a section for the shares, and the texts of the launch queue, start order, run slots and environment
- `docs/roadmap.md` — modified: one bullet that links the parent plan
- `changelog.d/20261223-group-slot-shares.yaml` — new: the release note

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `launchGate(ctx, parts)` | `features/launch/gate.mjs` | the same file | `features/launch/routes.mjs` | called one time in `launchRoutes()` |
| `shareStore(ctx, loadMaxRuns)` | `features/launch/share-store.mjs` | the same file | `features/launch/routes.mjs` | called one time in `launchRoutes()`; its `routes` are spread into the `routes` of `launchRoutes()`, which the server takes through `FEATURES` |
| `shareWait`, `groupRanks`, `noteDue` | `features/launch/gate.mjs` | the object that `launchRoutes()` returns | the watcher and `listPlans()` through `ctx.launchNow()` | the return object of `launchRoutes()` |
| `group-share.js`, `shares-card.js` | `features/launch/` | the same files | `features/settings/panel.js` (`../launch/shares-card.js`) | the `page` list of the `launch` entry in `features/index.mjs`; `KNOWN_USES` in `test/features.test.mjs` |
| `startReadyReader(ctx)` | `features/watcher/start-ready.mjs` | the same file | `features/watcher/watcher.mjs` | gives `{ refreshOrder, goUnfetched }`: `watcherRoutes()` returns `refreshOrder`, and `watchProject()` writes the same `goUnfetched` map |

No new key of the server context `CTX`: the new launch files read only keys that `LAUNCH_NEEDS` has (`CENTRAL`, `loadJson`, `writeJsonFile`, `allProjects`, `json`, `loadOrder`, `listPlans` and the keys of the moved code).

## Breaking changes

None for a user. Inside the dashboard:

- The functions of the gate move from `routes.mjs` to `gate.mjs`. The object of `launchRoutes()` keeps the same keys, so its consumers (`features/watcher/`, `features/pause-all/`, `features/conductor/`, `features/telegram/`, `features/fleet/`, `routes/project-runs.mjs`) do not change for the move.
- With two or more groups, a plan can now wait while the gate is open. This is the goal.
- The text of `slotReason()` changes in each place that shows it: the run strip, the plan rows, the plan view (`features/plans/plan-detail.js`), and the reason of a ticket in `GET /api/epics` and `dash epics` (`features/epics/epics.mjs`). These files need no change.

## Steps

1. **Move the gate.** Make `apps/dashboard/features/launch/gate.mjs` with `launchGate(ctx, { gateFile, quota, pause, readQueue })`. Move into it from `routes.mjs`, with their comments: `LAST_FILE`, `DEFAULT_MAX_RUNS`, `CRASH_FREE_MS`, `loadGate`, `saveGate`, `loadLast`, `noteStart`, `testHoldNow`, `globalRunning`, `lastGate`, `gateSeq`, `lastGateSeq`, `gateNow`, `slowGateLine` and `testGateDelay`. It returns `{ loadGate, saveGate, loadLast, noteStart, testHoldNow, gateNow, lastGate: () => lastGate, testGateDelay }`. In `launchRoutes()`, call it after `pauseStore(ctx)` with `readQueue: () => readQueue()` (`readQueue` is a later `const` of the same function) and destructure the result. `lastGate` is now a function: `queuedLaunch()` reads `const g = lastGate();` and then `g && !g.open ? g.reason : null`, and the return object of `launchRoutes()` has `lastGate` itself, not `lastGate: () => lastGate`. In `routes-launch.test.mjs`, the test "LAUNCH_NEEDS: every ctx.<name> of the module" also reads the source of `gate.mjs` (next to those of `quota-guard.mjs` and `line-holds.mjs`). The hold checks of the line (`lineHolds(ctx)` and its uses) stay in `routes.mjs`. Nothing else changes in behavior: run `routes-launch.test.mjs`, `pause-all.test.mjs` and `launch-gate.test.mjs`.
2. **The pure rules.** Make `apps/dashboard/features/launch/group-share.js` with no import and no browser global:
   - `START_WEIGHTS = [6, 2, 2]`.
   - `groupList(saved, projects)` → `[{ group, weight }]`. `saved` is the `groups` list of the file or null; `projects` are the resolved projects, and only those with `hasPipeline` count. Groups with a good saved entry come first, in the saved order; then the other groups in registry order. With no saved list, a group gets `START_WEIGHTS[i] ?? 0`; with a saved list, a new group gets 0. A saved group that no project has is left out. `''` is there only when a project has no group; it is last, with its saved weight or 0. A bad weight counts as 0.
   - Every object with group names as keys (`slots`, `running`, `ready`, `holds`, also in `gate.mjs` and in the card) has no prototype or is a `Map`: `safeGroup()` allows the names `constructor` and `__proto__`.
   - `shareSlots(groups, maxRuns)` → `{ <group>: slots }` with the largest-remainder rounding of rule 1.
   - `rowReady(row, { paused, due })` → boolean, for one row of `listPlans()`; `paused` and `due` are sets of plan keys. False for a row that is live, held (`hold`), or whose chat works (`chatting`, `chatWaits`), and for `launch.state` `starting`. Then true for `paused.has(row.key)` with `row.worktree`, also for an archived row, because `resumePaused()` resumes a run whose plan is already in `done/`. Then false for an archived row and for a parent plan (`master`). Then true for `due.has(row.key)` with `row.worktree`: the watcher resumes only plans that are not archived, so a due key of a plan in `done/` never counts. For `launch.state` `queued`: false with a non-empty `launch.held`, else true. False for `launch.state` `failed`, a `run` or a `worktree`. True for `row.go` with no `go.held` and no `sprintMergeWait`. True for a non-empty `waits` list that is all `met`, when `status` is not `parked` or `proposed` and `autoStarted`, `sprintPaused`, `sprintUnconfirmed`, `sprintBaseHold`, `sprintMergeWait` and `pushWait` are all empty.
   - `shareTurn(share, skip)` → the group whose turn it is, or null (rule 3). The group with no name is `''`, so every caller compares the result with `=== null`. `share` is `{ groups, slots, running, ready, skip }`: `running` is group → number, `ready` is group → list of plan keys.
   - `shareBlock(share, group)` → null when the group can start, else `{ group, used, slots, lent }` of the group that goes first. It counts `group` as ready, and it takes `group` out of `share.skip` (rule 8). An unknown group gives null. `lent` is true when the turn came from the lending part of rule 3.
   - `shareText(block)` → `waits for beta: 0 of its 2 slots are in use (slot shares)`; with `lent`: `waits for acme: it is before this group in the group order (slot shares)`. The group `''` reads `projects with no group`.
   - `nextHolds(holds, share, { open, now, holdMs })` → `{ holds, skip }` for rule 8. `holds` is group → `{ since, ready, running }`, where `ready` is the sorted ready keys as one string. First drop each record whose ready string changed or whose group runs more plans than `running`; when the group runs fewer, lower `running`. When the gate is closed, drop the records younger than `holdMs` and keep the older ones. When it is open, take `shareTurn()` with the skipped groups so far; stop when it is null; make a record with `since: now` when there is none; when `now - since >= holdMs`, add the group to `skip` and take the next turn. At the end, drop each record younger than `holdMs` whose group did not get a turn in this check. `skip` is the list of the groups with an old record.
3. **Test the pure rules** in `group-share.test.mjs` (see Tests).
4. **The settings store.** Make `apps/dashboard/features/launch/share-store.mjs` with `shareStore(ctx, loadMaxRuns)`. It reads and writes `path.join(ctx.CENTRAL, 'group-shares.json')`. It gives `list(projects)` (`groupList()` of the file), and `routes`: `GET` and `POST /api/group-shares` with the answers of the Contracts section. Both use `ctx.json`, `ctx.allProjects()` and a `try` with the log text `group shares: …`, as the rows of `/api/launch-gate` do.
5. **The share picture of the gate.** In `gate.mjs`:
   - `launchGate()` also gets `shares` (the store). `globalRunning()` also fills `usedBy` (a map of group → live runs: the same counts as today, by `p.group || ''`; a marked start of the line counts for the group of its project).
   - Add `noteDue(key, due)`: it adds the key of a due auto-resume to the set `dueResumes` of this module, or deletes it.
   - After the count, `gateNow()` builds `share`: `groups` from `shares.list(projects)`, `slots` from `shareSlots(groups, maxRuns)`, `running`, `paused` (the keys of `pause.load().runs` whose plan has no `hold` in `ctx.loadMeta()`; an archived row has no `hold` field), and `ready` from the rows of the projects with `hasPipeline` (`rowReady(row, { paused, due: dueResumes })`).
6. **The share check.** In `gate.mjs`:
   - `gateNow()` then calls `nextHolds()` with `envMs('DASH_SHARE_HOLD_MS', 300000, 86400000)` and keeps the holds in this module. Only the newest check writes them (the same `seq > lastGateSeq` guard as `lastGate`). The result gets `share: { …, skip }`.
   - Add `shareWait(gate, group, key, order = ctx.loadOrder())`: null when `ctx.queueOn()` is false (rule 6), when `key` is in `order` (rule 5) or when `gate.share` is missing. `listPlans()` gives the order that it read already, so it reads no file per row. Else it gives the `shareText()` of `shareBlock(gate.share, group || '')`, or null. Add `groupRanks(projects)`: a Map of group → place in `shares.list(projects)`, made one time per tick. Return them and `noteDue`.
7. **The launch line.** In `routes.mjs`:
   - Make the store with `shareStore(ctx, () => loadGate())`, give it to `launchGate()`, spread `...shares.routes` into `routes`, and return `shareWait`, `groupRanks` and `noteDue` from `launchRoutes()`. Change the doc comment of `launchRoutes()` (fourteen rows, the three new keys).
   - `startFromLine()`: after the `act` checks (`drop`, `wait`, `retry`) and directly before `const seen = await holds.check(proj, item, cache);`, add `if (shareWait(gate, proj.group, key)) continue;`, so a plan that waits for a share costs no `git fetch`. An item that must leave the line still leaves it.
   - `resumePaused()`: after the gate is found open, `if (shareWait(gate, proj.group, key)) continue;`. When no run resumed, `startFromLine(projects, gate)` uses the same gate result, open or closed, so a check does not read all projects two times: `resumePaused()` returns `{ started, gate }` (`gate` is null when it made no gate check), `queueTick()` calls `startFromLine()` only when `started` is false, and `startFromLine()` calls `gateNow()` only when it got null. Its check `loadLast() !== gate.lastStartAt` still stops a start after another start. It can then start a plan of the group whose turn it is.
8. **Shorten the watcher.** Make `apps/dashboard/features/watcher/start-ready.mjs` with `startReadyReader(ctx)` that returns `{ refreshOrder, goUnfetched }`: the function `refreshOrder(projects)` and the map `goUnfetched`, both moved with their comments. The map must move too: `refreshOrder()` reads it, `watchProject()` writes it, and the `catch` in `refreshOrder()` would hide a missing name. `watcher.mjs` calls `startReadyReader(ctx)` one time in `watcherRoutes()`, before `watchProject()`, uses the same map in `watchProject()` and returns `refreshOrder` as today. In `routes-watcher.test.mjs`, the context check reads both sources. `watcher.mjs` has 800 lines today (`wc -l`), so this move keeps it below 800 after steps 9 to 11.
9. **The auto-resume of the watcher** (step 6a of `watchProject()`), in `watcher.mjs`:
   - In the loop, add `const planKey = proj.name + '/' + p.slug` as the first line. On each `continue` before the gate (no stop or live, not due, `startBusy()`, `resumeHold()`, `pipelineLive()`), call `launch.noteDue(planKey, false)` first; after these checks, call `launch.noteDue(planKey, true)`. So a plan that is still due does not leave the set between two ticks, and a plan that the loop did not reach keeps its state. The `key` in that loop is the stop key, so do not use it for the share. After a good resume, call `launch.noteDue(planKey, false)`.
   - Inside `withStartLock()`, after the closed-gate line: `const share = launch.shareWait(gate, proj.group, planKey); if (share) return { share };`. After the lock: `if (r.share) { cache.set('share-closed:' + (proj.group || ''), r.share); held(p, 'gate', r.share); continue; }`.
   - Before the lock, after the closed-gate check: when `order.includes(planKey)` is false and the cache has the entry of the group, `held(p, 'gate', <its text>)` and `continue`. The kind stays `gate`, so `HELD_KINDS` does not change.
10. **The auto-start of the watcher**, in the last loop of `watchProject()`: a new `const planKey = proj.name + '/' + p.slug` at the start of the loop body.
    - Inside the lock, after the closed-gate line: `const share = launch.shareWait(gate, proj.group, planKey); if (share) { cache.set('share-closed:' + (proj.group || ''), share); return 'skip'; }`.
    - Before the lock: a plan with `order.includes(planKey)` false is skipped when the cache has the entry of the group, so a waiting group costs one gate check per tick. When another group starts later in the same tick, the waiting group asks again at the next tick; the 30 s gap closes the gate for that time anyway.
11. **The order of the projects in a tick**, in `watchTick()`: sort by the first key of the start order (as today), then by the rank of the group from one `launch.groupRanks(projects)` call before the sort, then by registry order. Compare the ranks without a subtraction of two `Infinity` values.
12. **The row fields.** In `listPlans()` of `routes/project-runs.mjs`: `autoStarted` (`!!w.launched?.[slug]` with `w` an object), and `shareWait` (not live, a last gate check that is not older than `GATE_FRESH_MS`, and `launch.shareWait(launch.lastGate(), proj.group, key, order)`, else null). `resumeHeld` keeps its value from `watch.json`; when that is null and the key is in `lastGate().share.paused`, it gives `shareWait`. The plan view then shows `auto-resume waits: <the share text>` with no change of `plan-detail.js`. A stopped run whose plan is in `done/` shows no reason: an archived row has no `resumeHeld` field today, and this plan adds none.
13. **The reason text.** In `page/js/slot-wait.js`, add `shareWhy(p)` (`p.shareWait || ''`). A waiting plan shows the last closed gate check and the share together, for example `last check: all run slots are in use (run slots 10/10); waits for beta: 0 of its 2 slots are in use (slot shares)`; only one of them when the other is empty. Replace each `lastCheck(p)` in `slotReason()` with a `waitWhy(p)` that joins the two with `; `. Its place in the order of the reasons does not change: after the start order and the chat. Change the doc comment.
14. **The Settings card.** Make `apps/dashboard/features/launch/shares-card.js`, with `esc` from `../../page/js/text.js`, `icon` from `../../page/js/icons.js`, `moveName` from `../../page/js/workers-card.js` and `shareSlots` from `./group-share.js`:
    - `sharesInnerHtml(form, maxRuns)`: one numbered row per group (the classes `tw-list tw-order`, `tw-num` and `tw-move` of the workers card) with the group name, a number field for the weight (`data-gsw="<group>"`, 0 to 100, `aria-label="weight of <group>"`), the text `6 of 10 slots`, and the ↑ and ↓ buttons (`data-gsmove`, `data-gsname`). The row "No group" is last and has no move buttons, and the row above it has a disabled ↓. The slots come from `shareSlots()` with the limit in the form (the `maxRuns` of `/api/group-shares` when `/api/launch-gate` cannot be read), so they follow an edit of the limit. A `maxRuns` that is not a whole number from 1 to 50 shows `–` in place of the slots.
15. **The texts and helpers of the card**, in the same file:
    - The foot: `When runs of more than one group wait, a free slot goes first to a group below its share, in this order. Free slots are lent, and no run is stopped. The weights divide the run limit. A group with 0 slots starts only when no group below its share waits and no group above it waits.`
    - `sharesCardHtml(form, maxRuns)`: the card `#gsCard` with `#gsInner` and the status line `#gsLive`. An empty group list gives ''.
    - `moveGroup(groups, group, step)`: uses `moveName()` on the names; `''` stays last.
    - `sharesChanged(saved, form)`: true when the order or a weight is different.
    - No new CSS: the number field takes the style of `.pcard input[type=number]`.
16. **Register the page files.** In `features/index.mjs`, add `group-share.js` and `shares-card.js` to the `page` list of the `launch` entry. In `test/features.test.mjs`, add `'features/settings/panel.js': ['launch']` with a comment to `KNOWN_USES`.
17. **The form, load and bind.** In `features/settings/panel.js`: read `/api/group-shares` in the `Promise.all` of `openSettings()` (null when it cannot be read) and show the card below the card of the run limit. Bind the weight fields and the move buttons as `bindWorkers()` does (draw `#gsInner` again after a move, keep the focus on the moved group, read out the new place in `#gsLive`). A weight field updates the form and only the slot texts, so the field keeps its focus. An edit of `#gateMax` draws `#gsInner` again. Add the card to `settingsDirty` before the term `workersDirty()`, and do not change the import line of `workers-card.js`: `workers-card.test.mjs` and `budget-card.test.mjs` match both texts.
18. **The form, save.** On Save, after the `/api/launch-gate` part and before the engines, post `{ groups }` only when it changed, with the same error handling as the run limit. After a good answer, the saved order and weights are the new start state at once, so a later part of the Save that fails does not post them again.
19. **Server tests** in `watcher-group-shares.test.mjs` (see Tests).
20. **The guide.** In `docs/plans-dashboard.md`: a new part `### Slot shares of the groups` in "Launch queue" with the rules, the example of the Goal, the file `group-shares.json` and the Settings card; in the list of "Launch queue", the auto-resume lines name the share wait; in "Pause all runs", the resumes follow the shares; in "Start order", a plan in the order does not wait for a share; in "Run slots and "everything else waits"", the projects are checked by the start order, the group order and the registry order; in "Environment", the row `DASH_SHARE_HOLD_MS`. Also correct the lines that are not complete any more: "The line starts the plans in the order you launched them" and "the first check that finds the gate open starts its plan" in "Launch queue", the line "Each row says why the plan waits" below it, and the list "The dashboard does not start a plan by itself when" (one new item: the shares). Add the same value to the help text of `apps/dashboard/server.mjs`, after `DASH_GATE_SLOW_MS`.
21. **The rule for later code.** In `apps/dashboard/AGENTS.md`, next to the rule "A resume goes through one lock": every automatic start calls `shareWait()` with the result of its `gateNow()`; the owner's own Start now and Resume, `dash resume` and the resume after a PO answer do not. In the rule "A time value from the environment goes through `envMs()`", the example `DASH_GATE_SLOW_MS` is now in `features/launch/gate.mjs`.
22. **The roadmap.** In `docs/roadmap.md`, section "Parent plans", add one bullet after the Orchestrator bullet: `- **Global conductor** — [.plans/20261223-143554-global-conductor-parent.md](../.plans/20261223-143554-global-conductor-parent.md): …` with the goal in one sentence, "owner decisions 2026-12-23", the five items, plan 1 and plan 2a (`.plans/done/20261223-150046-epic-data.md`) with their paths as built, and each other item with the state that the parent plan gives at that time.
23. **The release note.** Run `/changelog-entry`: `changelog.d/20261223-group-slot-shares.yaml`, `kind: added`, `audience: internal`, `scope: dashboard`.

## Tests

### Unit tests

- `group-share.test.mjs`
  - `shareSlots`: weights 6, 2, 2 give 6, 2, 2 at 10; 3, 1, 1 at 5; 1, 0, 0 at 1; weights 1, 1, 1 give 2, 1, 1 at 4 (the tie goes to the earlier group). The sum is the limit for each limit from 1 to 50. All weights 0 give 0. Groups named `constructor` and `__proto__` get a number, and `shareTurn` and `nextHolds` work with them.
  - `groupList`: the start values with no file, also after a group was added or renamed (they follow the registry); the saved order and weights; a new group after the saved ones with weight 0; a saved group with no project is left out; `''` is last and only there when a project has no group; a bad weight gives 0.
  - `rowReady`: one true case for each way (line, go, met waits, a paused run, a paused run with an archived plan, a due auto-resume) and one false case for each hold in step 2, also a plan in line with `launch.held`. A due key of an archived row with a worktree gives false.
  - `shareTurn` and `shareBlock`: a group below its share wins over an earlier group at its share; two groups below their share go in the order; a ready group below its share wins over an earlier group with 0 slots; no group below its share, and all weights 0, give the first ready group and `lent`; one ready group alone is never blocked; a group that is not ready never blocks; an unknown group gives null.
  - `nextHolds`: a turn with no start for `holdMs` skips the group and the next group gets the turn; a start or a changed ready list ends the skip; a closed gate starts the time again, but does not end a skip; a skipped group that asks itself is not blocked; the turn of `beta`, then of `acme` for longer than `holdMs` with the gate open, then of `beta` again gives no skip of `beta`.
  - `shareText`: the three texts.
- `share-store.test.mjs`: the GET answer with no file and after a changed limit; a POST saves the order and the weights; each bad body gives its 400 and leaves the file as it is; `''` is saved last; a file that is not JSON gives the start values.
- `routes-launch.test.mjs`: the fourteen rows; `lastGate()` gives the gate result and not a function, and `queuedLaunch()` gives the reason of a closed gate; `noteDue()` makes a group ready and not ready, and a due plan that moved to `done/` with its worktree leaves its group not ready; `shareWait()` gives null with `queueOn` false (the shared fake context has it false, so the share tests set it true); `gateNow()` gives `share` with the used slots per group (with a live run of a plan in `done/` and a marked start in the line); an older check that ends later does not change the holds; the GET answer of `/api/launch-gate` keeps its keys.
- `pause-all.test.mjs`: with two groups, a stopped run of a group at its share waits while another group below its share has a ready row, and resumes when that row is gone; a stopped run whose plan is in `done/` makes its group ready; a check with a waiting stopped run reads the plans one time (count the `listPlans` calls); with `queueOn` false, Resume all resumes the runs of both groups at once. The other cases of the file stay as they are.
- `routes-watcher.test.mjs`: with a saved start order, a go plan with no hold is in `ctx.startReady` after `refreshOrder()`; with a fresh entry in `goUnfetched` it is not. (`startReadyReader()` is called directly.)
- `routes-project-runs.test.mjs`: `autoStarted`; `resumeHeld` with the share text for a run of Pause all; `shareWait` from a fresh gate check, null from an old one and null for a live row.
- `slot-wait.test.mjs`: the share text alone, with a closed gate, and after the start order and the chat, for a plan in line, a go plan and a plan with met waits.
- `shares-card.test.mjs`: the rows, the slots for the limit in the form, the disabled buttons at the ends, "No group" with no buttons, escaped names, `–` for a bad limit; `moveGroup`; `sharesChanged`.
- `shares-panel.test.mjs` (the fake page of `workers-panel.test.mjs`): a fresh form is not dirty; a changed weight and a move post one body to `/api/group-shares` before `/api/registry`; no change posts nothing; a refused post keeps the form open; a registry post that fails after a good shares post does not post the shares again on the next Save.

### End-to-end tests

`watcher-group-shares.test.mjs`, with the helpers of `watcher-helpers.mjs` and throwaway repos in the groups `acme` and `beta`. The file starts its own server with its own HOME (`startServer(envFor(…))`, as the gap tests of `watcher-launch-queue.test.mjs` do), because the shares divide the whole cap and runs that other tests left would change them. The server gets `DASH_GATE_FRESH_MS=60000`: with the 300 ms ticks of the test server a gate check is fresh for only 600 ms, and the text could be gone before the test reads it. `goRepo()` registers its project in the HOME of the main test server, so the test takes it out with `unregister([name])` and calls `register([{ name, root, group }], h)` for its own HOME; the port and the HOME also go to the helpers that take them (`setCap()`, `launchIn()`, `launchGo()`, `plan()`, `gateInfo()`, `watchJson()`, `queueDir()`), and `resetGate()` is not used, because it works only on the main server. A test reads the text after one tick and before the next one. A launch starts a check at once, so a test closes the gate with `setLoad(HIGH)` while the plans go in line, and opens it with `setLoad(CALM)`. Each test puts the cap, the start order, `group-shares.json` and the registry back in a `finally`.

- The line: `acme` has weight 1 and `beta` weight 1, the cap is 2 and one `acme` run runs. An `acme` plan is in line before a `beta` plan. `beta` starts first, and the `acme` row says `waits for beta: 0 of its 1 slots are in use (slot shares)`. With today's code `acme` starts first.
- A held plan does not take the turn: the only `beta` plan in line gets a question under `## Questions for the PO` after ▶ Launch (`edit()` of `goRepo()`; `writeSprint()` writes only to the main HOME, so the test uses no paused sprint). After the check that holds it, the `acme` plan starts, although `beta` is below its share; the test does not wait for the hold time of rule 8.
- Lending: only `acme` has plans in line. It fills both slots.
- No run is stopped, and the slot comes back: `acme` runs in both slots, then a `beta` plan goes in line. After one `acme` run ends, `beta` starts before the waiting `acme` plan.
- The watcher against the line: the `beta` plan is a `dash launch` go plan (`goRepo()`, `launchGo()`), and the `acme` plan is in line. `beta` starts first. Then the same with the `beta` plan in line and an `acme` plan with a met `Waits for:` line.
- The dragged start order: the `acme` plan is first in `POST /api/start-order`. It starts first, although `acme` is at its share.
- Start now: `POST /api/launch` with `force: true` starts an `acme` plan at its share at once, and its run counts for `acme`.
- The auto-resume after a usage limit: a due `acme` resume waits with a `run-auto-resume-held` event of the kind `gate` and the share text, and resumes after `beta` started. The gate is open at the first due tick, because the event comes one time per stop and kind. The same for a stop that first had the owner's hold: after the release it counts as ready.
- The launch line off: on an own server with `DASH_QUEUE_MS=0` and the watcher on, the cap is 4, the weights are 1 and 1, two `acme` runs run (its share), and a `beta` plan with met `Waits for:` lines and an open PO question looks ready but does not start. An `acme` plan with met `Waits for:` lines and, in a second `acme` project, a due resume both start, with no share wait and no held event of the kind `gate`.
- No group: a plan of a project with no group waits for a ready group, and starts when no group is ready.
- No idle slot: on an own server with `DASH_SHARE_HOLD_MS=1500`, a `beta` plan has a met `Waits for:` line and an open question under `## Questions for the PO`. `rowReady()` takes it as ready, but `notNow()` refuses it. The `acme` plan waits first, and starts after the hold time.
- `GET` and `POST /api/group-shares` on the real server: 200, the two 400 answers, and `403` for a request with a foreign `Origin` header (the check that all routes share). 401 and 404 do not apply: the dashboard has no login, and the route names no item.

### Harness constraints

- The gap between two starts is 0 in the shared test server, so the tests do not check the 30 s gap together with the shares.
- The test server runs ticks on demand (`POST /api/test/tick`), so the real interplay of the 30 s line and the 60 s watcher is not tested; the hold time has its unit tests with made-up times.

### AI output

None.

## Browser test

- Routes: `/` with **Settings** open (the new card), and `/` with the run strip group "Ready, waiting for a run slot"; the plan view of a waiting plan.
- Siblings: the card "Test workers (all projects)" in Settings (it uses the same classes and `moveName()`), and a waiting row with a start order.
- Same in every place: the share reason of a waiting plan, also as the reason of its ticket in `dash epics`.

  | Place | Plan in line | Go plan | Met `Waits for:` plan |
  | --- | --- | --- | --- |
  | The run strip row | the share text after "in line #n" | the share text after "queued by the conductor" | the share text after "Waits for met" |
  | The plan row chip (its tooltip) | the share text | the share text after "Launched by the conductor" | no chip, as today |
  | The plan view | the button text "In line #n — …" | the line "not started: …" and the tooltip of the "queued" chip | the line "not started: …" |

- Widths: 1440 px and 390 px with touch, for the Settings card and the waiting rows. At 390 px the long reason does not push the row wider than the screen.
- Account and data: no login. A test dashboard with its own folder (`DASH_CLAUDE_DIR` outside `.claude`), three throwaway repos in the groups `acme`, `beta` and `gamma`, one repo with no group, and a limit of 1 with one live run, so plans wait.
- What to compare: the old app on http://127.0.0.1:4899 has no card and shows only `last check: …`; the new code shows the card, saves an order and weights that stay after a reload, changes the slot texts when the limit in the form changes, and shows the share text.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/launch-gate.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/watch.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-hold.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-waits.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/watcher-ask-po.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/group-share.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/share-store.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/shares-card.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/routes-launch.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/slot-wait.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/pause-all/pause-all.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/settings/shares-panel.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/settings/workers-panel.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-group-shares.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-launch-queue.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-limit-resume.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-dash-launch.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/watcher-sprints.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/routes-project-runs.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/routes-watcher.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/features.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/workers-card.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/budget-card.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/page-modules-b.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-line-holds.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/line-holds.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/epics/epics.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/panes.test.mjs
```

## Before the launch

The plan and its parent plan must be on `main`: `docs/roadmap.md` links the parent plan.

## Decisions taken for the owner

- **Conductor (start values):** with a limit of 10 the first, second and third group get 6, 2 and 2 slots, editable in Settings — decided by the conductor on 2026-12-23, not an owner answer.
- The setting is a weight per group, not a number of slots — weights follow a changed limit with no second edit.
- The group order starts as the order of the projects in the registry — it is the only order that exists, and one click in Settings changes it.
- A fourth and later group, and projects with no group, start with the weight 0 — another start value would change 6, 2 and 2. They run in lent slots, so they wait as long as a group before them has ready plans. The owner can give them a weight.
- Until the first save of the card, the start order and the start weights follow the registry, and no file is written — a gate check or an open Settings page must not write a setting that the owner did not choose. The first save of a change fixes them; a Save with an unchanged card writes nothing, as for the run limit.
- Automatic resumes follow the shares, the owner's own Resume and Start now do not — a group with many stopped runs must not take all slots again after a usage limit, and a click of the owner always wins.
- A plan in the dragged start order goes before the shares — the start order is the more exact wish of the owner.
- Other groups stop waiting for a group whose plans look ready but do not start for 5 minutes — a free slot must not stay empty because of one stuck plan. After a very slow check a group can lose one turn; it does not lose its share.
- `dash resume` and the resume after a PO answer skip the shares, although the conductor or the server starts them — they skip the gate today, and a run that waits for one answer must not wait again.
- Fleet waves and generic launchers do not change — they start outside the gate today, and their runs still count.
- The answer of `dash launch` does not name the share wait — the plan row shows it, and `features/conductor/routes.mjs` stays out of this change.
- The plan view needs no change — its line `not started: …` shows the text of `slotReason()`, so the share reason shows there.
- The slow slot check is not part of this plan — the shares add no new read to a check; it is item 5 of the parent plan.
