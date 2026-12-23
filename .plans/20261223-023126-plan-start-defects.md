# Plan: Plan start defects

- **Base**: sprint/night-1223
- **Tickets**: #315, #426, #441
- **Sprint**: night-1223
- **Lane**: full (R1 size: 8 files, limit 4)

## Goal

A plan must not start with old text, and a plan in the launch line must not start past a hold that came after the launch. One PR fixes three open defects:

1. #315: the watcher starts a met `Waits for:` plan from its old copy on `origin/<base>` when the local file has an edit that is not pushed.
2. #426: the same defect after a reset (the owner changes the `Waits for:` lines of a failed or a met plan and does not push).
3. #441: a plan in the launch line starts although a sprint hold, a merge wait or a question for the PO came after ▶ Launch.

Example of 1 and 2: Ana pushes plan `orders`, which waits for `api PR #1 merged`. She edits it and does not push. PR #1 merges. Today the run starts with the old text. After this plan, the row says `the plan on origin/main differs from the local file: push or pull it`, and the run starts at the first check after the push.

Example of 3: Ana launches `orders` of the active sprint `demo` while all run slots are in use. She pauses `demo`. A slot gets free. Today `orders` starts. After this plan it keeps its place in line, its row says `the plan's sprint demo is paused`, the next plan in line starts, and `orders` starts after Ana resumes the sprint.

## Context

- State of the tickets on `sprint/night-1223` (commit `26987a12`): none of the three is fixed. #315 and #426 have one cause: `pushCheck()` in `apps/dashboard/features/watcher/watcher.mjs` asks only if the file exists on `origin/<base>` (`cat-file -e`). Both reset paths of #426 end in the same start step, so one fix in `pushCheck()` closes both. #441: `startFromLine()` in `apps/dashboard/features/launch/routes.mjs` checks the owner's hold, the PR update lock, the status, the worktree, the chat and the plan file, and no other hold.
- Parent plan sections: none. `docs/roadmap.md` has no entry for these tickets. The behaviour is in `docs/plans-dashboard.md`, sections "Launch queue" and "Waits for and the event watcher".
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: None.
- Old data: a queue file written before this change has no `holds` key. It counts as "no hold was there at the launch". No fix-up runs.
- Out of scope: a launch by hand (▶ Launch, Start now, the launch line) of a plan whose local file has an edit that is not pushed. Ticket #467 holds it.
- Out of scope: an edit in the short time between the last check and the launcher's own read of origin. The launcher fetches again, so the run then has the newest pushed text.
- The new git work of the line runs inside the start lock (`withStartLock()`), as the git work of the watcher start does. **Start now** and ⏸ Pause all wait for that lock. The new fetch runs once per repo and check, in the line and in the watcher start, and stops after 15 s (`DASH_ORIGIN_FETCH_MS`); `mergeCheck()` keeps its own limits.
- A sprint hold that goes and comes back between two checks of the line (30 s) is not seen as new.
- The other way round, a pause that was there at ▶ Launch can hold the plan when another sprint problem (a wrong Base line, a sprint file that cannot be read) hid its text for one check: `gone()` then dropped the saved text. This is safe, and a new ▶ Launch clears it.
- A go plan (`dash launch`) that a failed fetch holds shows no new text on its row, as today for an origin copy that git cannot read.

## Decisions taken for the owner

- D1: a met `Waits for:` plan is held while its local blob differs from `origin/<base>`, in both directions (local newer, or origin newer) — the `dash launch` content check does the same, and the server cannot know which copy is right.
- D2: the reason goes into the existing `watch.json` `pushWaits` and the row field `pushWait` — no new field, and the page shows it already.
- D3: in the launch line, a sprint hold counts only when it is new: its reason is not one of the reasons that were there at ▶ Launch — `docs/plans-dashboard.md` says that a launch by hand stays free of the sprint rules, and that rule stays. A saved reason that is gone at a later check is removed, so the same hold counts when it comes back.
- D4: a question for the PO counts in the line unless the same question (the same bullet text) was in the local plan at ▶ Launch. This holds for the local file and for the origin copy — a launch by hand is the owner's decision about the questions that the plan had then, and about no later one.
- D5: the merge wait always counts in the line, also when it was there at ▶ Launch — the launcher skips such a plan anyway (`the plan on … is missing or differs from …`), so the hold replaces a failed start.
- D6: a plan held in the line keeps its place, and the plans after it can start — the same as ⏸ Hold in the line.
- D7: **Start now** stays free of these holds — the owner starts the plan on purpose, after a confirm.
- D8: the start step fetches `origin/<base>` before its last check, in the watcher and in the line. In a repo with a remote named `origin`, a fetch that fails holds the plan with `cannot fetch origin/<base>: tried again at the next check`, and a copy that git cannot read holds it too — the launcher fetches again by itself, so a start after a failed fetch could bring a text or a question that the check never saw; without the network the launcher stops anyway. A project with no git repo or no remote named `origin` has no origin copy and is not held.
- D9: `features/launch/routes.mjs` has 804 lines and `features/watcher/watcher.mjs` has 795 (`wc -l`). The new logic goes into new files, and the split of a file that ends over 800 lines is an open item of the run report — a split in this PR would hide the fix.
- D10: after the new git work, the start step checks the gate values again with no `await` before the launch: the line checks all of them, the watcher checks ⏸ Pause all and the usage hold (it compares the last start already) — a slow fetch must not start a plan past a pause.
- D11: the line reads the sprint files again for each plan, and holds the plan for one check when its sprint reasons changed during the check — a sprint that becomes active meanwhile can need a merge that the check did not ask for.

## Hard rules

- **Restart after dashboard changes**: the run does not restart. Its report lists `npm run restart` in the main checkout under Open items (after the merge and the pull).
- **No npm dependencies**: only Node built-ins and repo files.
- **Public repo: no private data**: made-up names only (`demo`, `orders`, Ana Example).
- **Global rules affect every project**: not touched; no change in the root `CLAUDE.md` or in `skills/`.
- **Never stop processes by name**: the tests stop their servers with the helpers of `watcher-helpers.mjs`; a test dashboard is stopped by its PID.
- **Tests for logic changes**: each change has a test (see Tests).
- **Docs: current state only**: `docs/plans-dashboard.md` and `apps/dashboard/AGENTS.md` get the new rules, with no history.

## Contracts

None. The project has no shared contract source. `GET /api/state` gets one optional field: `launch.held` (string or null) of a plan in line. Its one consumer is `slotReason()`. One new environment value: `DASH_ORIGIN_FETCH_MS`.

## Reference implementation

- Closest existing pattern: the start step of the watcher (`goCheck()`, `poCheck()`, `mergeCheck()`, `pushCheck()`, `notNow()`): async checks first, then the synchronous checks with no `await` before `launchPipeline()`. For the line, also `launchBlock()` of the Telegram Launch.
- Files read end to end: `apps/dashboard/core/failed-start.mjs`, `apps/dashboard/core/launch-gate.mjs`, `apps/dashboard/page/js/slot-wait.js`. Read in the parts this plan touches: `apps/dashboard/features/watcher/watcher.mjs` (steps 4 to 7, `refreshOrder()`), `apps/dashboard/features/launch/routes.mjs` (the launch line), `apps/dashboard/features/conductor/routes.mjs` (`goBlob()` to `conductorLaunch()`), `apps/dashboard/features/sprints/sprint-merge.mjs` (`fileWait()`, `mergeWait()`), `apps/dashboard/features/telegram/poll.mjs` (`launchBlock()`), and their tests.
- Mirror: the go plan content check `goSame()` → the new part of `pushCheck()`; `poCheck()` → `readOriginPlan()` in a shared file, used by the watcher and the line; `notNow()` → `reasonNow()` of the new `line-holds.mjs`; `slotWhy` with `GATE_FRESH_MS` → `reasonOf()`.
- Deviations: the line keeps the holds that were there at the launch — a launch by hand may pass an old sprint hold (D3), a watcher start may not.

## Affected files

- `apps/dashboard/core/origin-plan.mjs` — new: fetchOrigin() and readOriginPlan(), the origin read of a plan file, moved out of poCheck()
- `apps/dashboard/server.mjs` — modified: the help text names DASH_ORIGIN_FETCH_MS
- `apps/dashboard/features/watcher/watcher.mjs` — modified: poCheck() uses the shared read, pushCheck() compares the content, the start step fetches first and checks the pause and the usage hold again, refreshOrder() skips a plan held in the line
- `apps/dashboard/features/launch/line-holds.mjs` — new: the holds of a plan in the launch line
- `apps/dashboard/features/launch/routes.mjs` — modified: the needs, launchPlans(), writeItem(), startFromLine(), queueDrop(), queuedLaunch(), the returned object
- `apps/dashboard/page/js/slot-wait.js` — modified: slotReason() shows the hold of a plan in line first; the two pushWait comments
- `apps/dashboard/routes/project-runs.mjs` — modified: the pushWait comment only
- `apps/dashboard/test/origin-plan.test.mjs` — new: unit tests of the shared read
- `apps/dashboard/features/launch/line-holds.test.mjs` — new: unit tests of the line holds
- `apps/dashboard/features/launch/routes-launch.test.mjs` — modified: the fake context, the needs scan, the saved holds
- `apps/dashboard/features/launch/slot-wait.test.mjs` — modified: the reason order in line
- `apps/dashboard/features/pause-all/pause-all.test.mjs` — modified: the fake context gets the new keys, only if a case fails without them
- `apps/dashboard/features/watcher/watcher-waits.test.mjs` — modified: the server tests of #315 and #426
- `apps/dashboard/features/watcher/watcher-line-holds.test.mjs` — new: the server tests of #441
- `apps/dashboard/features/watcher/watcher-helpers.mjs` — modified: envFor() sets a long DASH_ORIGIN_FETCH_MS
- `apps/dashboard/features/watcher/watcher-tickets.test.mjs` — modified: the projects ct-web and ct-lone get an origin that can be fetched
- `apps/dashboard/AGENTS.md` — modified: the push rule, the PO rule, the example of the exit code rule, and one new rule for the holds of the line
- `docs/plans-dashboard.md` — modified: "Launch queue", "Waits for and the event watcher" and the table of the environment values
- `changelog.d/20261223-plan-start-defects.yaml` — new: the release note

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `fetchOrigin()`, `readOriginPlan()` | `core/origin-plan.mjs` | named exports | `features/watcher/watcher.mjs`, `features/launch/line-holds.mjs` | none (`core/` imports no feature) |
| `lineHolds(ctx)` | `features/launch/line-holds.mjs` | named export | `features/launch/routes.mjs` (same feature folder, so no `KNOWN_USES` entry) | none |
| new context keys of the launch module: `poQuestions`, `pipelineBase`, `gitRaw`, `conductorNow`, `sprintsNow`, `GATE_FRESH_MS` | `server.mjs` `CTX` (all are there today) | `CTX` | `LAUNCH_NEEDS` | `LAUNCH_NEEDS` in `features/launch/routes.mjs`; the needs check of `server.mjs` reads it |
| `lineHeld(item)` of the launch module | `features/launch/routes.mjs` | the object of `launchRoutes()` | `refreshOrder()` through `launchNow()` | none |

`conductorNow()` and `sprintsNow()` are read inside the functions, never when the module is made: the features are built one after another.

## Breaking changes

- `queuedLaunch()` gives one more key, `held`. Consumers: `routes/project-runs.mjs` (passes the object on) and `slotReason()`. No consumer breaks.
- A queue file gets the optional key `holds`. `checkItem()` checks only the known keys, so an older server on the same HOME still reads the file.
- A plan in line or a met `Waits for:` plan of a repo whose `origin` cannot be fetched now waits; today the launcher starts and stops with `git fetch origin <base> failed`. The tests that launch a plan in a repo with a made-up GitHub remote need an origin that can be fetched: `ct-web` and `ct-lone` of `watcher-tickets.test.mjs` (found with a search for `gitRemote(` in the test files that call `/api/launch`).
- `poCheck()`, `pushCheck()` and `startFromLine()` are local functions with no other caller.

## Steps

1. Write `apps/dashboard/core/origin-plan.mjs` with `readOriginPlan({ gitRaw, existsSync }, { root, base, rel })`. Move the read of `poCheck()` into it with its comments, unchanged in its order: `git show origin/<base>:<rel>` works → `{ state: 'text', text }`; an exit code that is not a number → `{ state: 'unreadable' }`; `ls-tree --name-only origin/<base> -- <rel>` works → `none` for an empty list, else `unreadable`; `git remote` works → `unreadable` when it lists `origin`, else `none`; else `unreadable` when `<root>/.git` exists, else `none`. Add `fetchOrigin({ gitRaw, existsSync }, { root, base })` with the same remote rule: no remote named `origin`, or no git repo → `'none'`; `git remote` fails and `<root>/.git` exists → `'failed'`; else `gitRaw(root, ['fetch', '-q', 'origin', '+refs/heads/<base>:refs/remotes/origin/<base>'], limit)` → `'ok'` or `'failed'`. The limit is `envMs('DASH_ORIGIN_FETCH_MS', 15000, 120000) || 15000`, read at each call (`core/env.mjs`), so 0 gives the default. Add a doc comment with one example to both. Name the value in the help text of `server.mjs`, after `DASH_GATE_SLOW_MS`, and set it to `'60000'` in `envFor()` of `features/watcher/watcher-helpers.mjs`.
2. Write `apps/dashboard/test/origin-plan.test.mjs` (see Tests).
3. In `features/watcher/watcher.mjs`, make `poCheck()` call `readOriginPlan()`: `text` → `poQuestions(text).length > 0`, `unreadable` → true, `none` → false. A local file that cannot be read still gives true.
4. In `pushCheck()` of `features/watcher/watcher.mjs`, replace `missing()` with one function that gives the reason or null:
   - `origin/<base>` does not resolve → null (as today).
   - `cat-file -e` of the path fails → `waits for the push to origin/<base>` (as today).
   - else read `const blob = await conductor.goBlob(proj, rel)`; when `blob` is null or `await conductor.goSame(proj, file, blob)` is false → `the plan on origin/<base> differs from the local file: push or pull it`.
   - `file` is `path.join(proj.plansDir, p.file)` and `rel` is `path.relative(proj.root, file)`.
   When it gives a reason, run the one fetch per tick that is there today (`once(cache, 'fetch …')`), then ask again and save that answer. The guard for a go plan and for a plans folder that is not `<root>/.plans` stays. Update the comment above `pushCheck()`, the comment in `notNow()`, and the `pushWait` comment of `routes/project-runs.mjs`: the reason is now also a different copy or a failed fetch.
5. In step 6 of the watcher (the start inside `withStartLock()`), after the `pipelineLive()` check and before `goCheck(p)`: `const got = await once(cache, 'start-fetch ' + proj.root + ' ' + base, () => fetchOrigin(…))` with `base` = `pipelineBase(proj)`. It has its own cache key, because the fetch of `pushCheck()` can be older than the wait for the start lock. `'failed'` → for a plan that is not a go plan, set `next.pushWaits[p.slug]` to `cannot fetch origin/<base>: tried again at the next check`; then return `'skip'`. `'ok'` and `'none'` go on, so `goCheck()`, `poCheck()` and `pushCheck()` read the newest copy. After `fence()` and `notNow(p)`, return `'stop'` when `launch.pause.reason()` or `launch.quotaHoldNow()` is not null. No `await` comes after it.
6. Add the server tests of #315 and #426 to `features/watcher/watcher-waits.test.mjs` (see Tests) and run that file.
7. Write `apps/dashboard/features/launch/line-holds.mjs` with `lineHolds(ctx)` and its first functions, all with no `await`:
   - `sprintReasons(proj, text)`: a list with no doubles: `ctx.conductorNow().sprintHold(proj.group, text, proj.name)` when it is not null, and `the plan's sprint is paused` when `ctx.conductorNow().sprintPaused(proj.group, text)` is true. The second one is there because `sprintHold()` gives a Sprint and Base problem first and then hides a pause. A project with no group gives `[]`.
   - `atLaunch(proj, slug)`: `{ sprint: sprintReasons(…), po: ctx.poQuestions(text) }`. A plan file that cannot be read gives two empty lists.
   - `gone(proj, item)`: the `holds` of the item with only the sprint reasons that are still there now, or null when nothing changed.
   - A throw never leaves these functions: `atLaunch()` gives two empty lists and `gone()` gives null, each with one redacted log line. So one plan never stops the line, and a launch never fails after a part of the batch is in line.
8. Add `check(proj, item, cache)` to it (async). It reads the plan text and gives `{ text, sprint, merge, poOrigin, error }`, in this order:
   - `sprint`: `sprintReasons(proj, text)`, read before the first `await`.
   - `fetchOrigin()` once per repo root and base through `cache` (`<base>` is `ctx.pipelineBase(proj)`; the launcher refuses a plan whose copy on its run base differs from this one). `'failed'` → `error` `cannot fetch origin/<base>: tried again at the next check`, and no more git work for this plan.
   - `merge`: `await ctx.sprintsNow().mergeCheck(proj, item.slug, text, new Map())` for a project with a group, else null. The new Map per plan is on purpose: `mergeCheck()` keeps the sprint files in the Map it gets, and a shared one would give a later plan an old sprint status (D11).
   - `poOrigin`: `readOriginPlan()`; the list `ctx.poQuestions()` of a `text` result, and `[]` for `none`; `unreadable` gives `error` `cannot read the plan on origin/<base>`.
   - A plan file that cannot be read gives `error` `cannot read the plan file`. A throw gives `error` `a hold check failed` and one redacted log line, so one plan never stops the line.
9. Add `reasonNow(proj, item, seen)` to it (no `await`). `item` is the queue item read again after the `await`, so a second ▶ Launch during the check counts. It gives the first reason of: `seen.error`; the plan text is not `seen.text` any more → `the plan changed: checked again at the next check`; `seen.merge`; a reason of `sprintReasons()` that is not in `item.holds?.sprint`; the list of `sprintReasons()` is not the same as `seen.sprint` → `the sprint changed: checked again at the next check`; a question of the local text that is not in `item.holds?.po` → `waits for the PO`; a question of `seen.poOrigin` that is not in `item.holds?.po` → `the plan on origin/<base> has a question for the PO: push or pull it`; else null. A throw gives `a hold check failed`.
10. Add `note(item, reason)` and `reasonOf(item)` to it. `note()` keeps `{ id, reason, at }` per `<project>/<slug>`, or removes it for a null reason. `reasonOf()` gives the reason when the `id` is the `id` of the item and `at` is not older than `ctx.GATE_FRESH_MS`, else null. So a plan that left the line and came back never shows an old reason.
11. In `features/launch/routes.mjs`: import `lineHolds`, add the six keys to `LAUNCH_NEEDS`, make `const holds = lineHolds(ctx)`, add `lineHeld: holds.reasonOf` to the returned object and to the doc comment of `launchRoutes()`. In `launchPlans()`, pass `holds: holds.atLaunch(proj, it.slug)` to `writeItem()` in the queue branch (inside its `try`). `writeItem()` writes it for a new item and for an item that is in line already: a new ▶ Launch is a new decision of the owner. Update the comment that lists the queue file keys.
12. In the first loop of `startFromLine()` (it runs at each check, also while the gate is closed), call `holds.gone(proj, item)` for each item that stays. When it gives a value, read the item again with `readItem()`, and write the new `holds` only when the `id` is the same (the same way as the `'retry'` branch).
13. In the start loop of `startFromLine()`: make one `const cache = new Map()` before the loop (only for the fetch). After the `'retry'` branch and before `ctx.fence()`, call `const seen = await holds.check(proj, item, cache)`. In the synchronous part, right after the check of the owner's hold and the check of the plan file:
    - `const why = holds.reasonNow(proj, cur, seen)`, then `holds.note(cur, why)`. When `why` is set: `ctx.startReadyNow().delete(key)`, `ctx.invalidateState()` and `continue`.
    - then run `gateCheck()` again with the values of now, as the gap branch of this function does, but with `quota: quota.quotaHoldNow()` and `gapMs: ctx.GAP_MS`; a closed gate → `return null`.
    Every check that is in the synchronous part today stays there, after the `await`. Between `reasonNow()` and `launchPipeline()` there is no `await`. In `queueDrop()` and after a start, call `holds.note(item, null)`.
14. In `queuedLaunch()`, add `held: holds.reasonOf(queue[i])`. In `refreshOrder()` of `features/watcher/watcher.mjs`, skip a plan in line while `launch.lineHeld(q)` gives a reason, next to the check of the owner's hold, so it does not hold the plans after it in the start order.
15. In `slotReason()` of `page/js/slot-wait.js`, return `p.launch.held` first for a plan in line (after `held by you`). Update its doc comment and its two `pushWait` comments.
16. In `features/watcher/watcher-tickets.test.mjs`, give `ct-web` and `ct-lone` a local bare origin whose path ends in `github.com/example/<name>.git`, with `main` pushed (as `prWorld()` with `githubPath`), in place of `gitRemote()`. Update `features/launch/routes-launch.test.mjs` and `features/launch/slot-wait.test.mjs`, write `features/launch/line-holds.test.mjs`, and run `features/pause-all/pause-all.test.mjs`; add the missing fake keys there only if a case fails.
17. Write `features/watcher/watcher-line-holds.test.mjs` (see Tests) and run it, then `watcher-launch-queue.test.mjs`, `watcher-hold.test.mjs` and `watcher-tickets.test.mjs`.
18. Update `docs/plans-dashboard.md`:
    - "Launch queue": one item after the item about the held plan in line: which holds stop a plan in line, that a sprint hold or a question that was there at ▶ Launch does not, that the merge wait always does, what the row says (and that the row shows the gate reason again when the gate closes for longer than `DASH_GATE_FRESH_MS`), and that **Start now** passes them.
    - "Waits for and the event watcher": in the list "The dashboard does not start a plan by itself when", extend the item `waits for the push to origin/<base>` with the case of a different copy and the case of a failed fetch, each with its text.
    - The table of the environment values: one row `DASH_ORIGIN_FETCH_MS`, after `DASH_GATE_SLOW_MS`.
19. Update `apps/dashboard/AGENTS.md`:
    - "A met plan waits for its push to origin": the content must be the same too, and a failed fetch holds the plan.
    - "A plan with questions for the PO does not start": add the exception of a launch by hand (a question that was in the plan at ▶ Launch) and the line check.
    - "A git check reads exit codes, never git's message text": the example is `readOriginPlan()` in `core/origin-plan.mjs`.
    - One new rule "A plan in the launch line is checked again at its start": it names `check()` and `reasonNow()` of `features/launch/line-holds.mjs`, and says that a new hold of a group plan goes there too.
20. Add the release note `changelog.d/20261223-plan-start-defects.yaml` (`/changelog-entry`): `kind: fixed`, `audience: both` (the row texts and the starts change for the user), `scope: dashboard-watcher`, with `summary`, `internal` and `customer.en`.

## Tests

### Unit tests

- `test/origin-plan.test.mjs`: with a fake `gitRaw`, one case per result of Step 1: the text; a timeout (no exit code) → `unreadable`; a path that is not in the list → `none`; a listed path whose `show` failed → `unreadable`; a missing ref with a remote named `origin` → `unreadable`; no remote named `origin` → `none`; no git repo → `none`; `git remote` fails with a `.git` folder → `unreadable`. For `fetchOrigin()`: no remote named `origin` and no git repo → `none` with no fetch call; a failed fetch, a timeout and a failed `git remote` with a `.git` folder → `failed`; a good fetch → `ok`; the limit is 15000 with no environment value and with 0.
- `features/launch/line-holds.test.mjs`, with a fake context:
  - `atLaunch()` gives the sprint reasons and the PO questions; a project with no group gives `sprint: []` and never calls `sprintHold()`.
  - `reasonNow()`: a reason or a question that was there at the launch does not hold; another one holds; an item with no `holds` key and a reason holds; a second question holds when only the first was there at the launch, in the local file and in the origin copy; a changed text holds; a plan with a Sprint and Base problem at the launch is held by a later pause; a question that is only in the origin copy gives the `push or pull it` text; sprint reasons that differ from `seen.sprint` hold; a `sprintHold()` that throws gives `a hold check failed`.
  - `gone()`: pause at the launch, resume, pause again → the second pause holds. A throw gives null, and `atLaunch()` then gives empty lists.
  - `check()`: gives the merge wait; one fetch for two plans of one repo; a failed fetch gives its error; an unreadable copy gives its error; no remote named `origin` gives no fetch and no hold; two plans get two different Maps in `mergeCheck()`; a plan file that is gone and a `mergeCheck()` that throws give an error and no throw.
  - `reasonOf()`: gives the reason while it is fresh, null after `GATE_FRESH_MS`, null after `note(item, null)`, null for an item with another `id`.
- `features/launch/routes-launch.test.mjs`: the scan of `LAUNCH_NEEDS` reads `line-holds.mjs` too; `launchPlans()` writes `holds` into the queue file; a second launch of a plan in line keeps `id` and `at` and takes the new `holds`; a second launch while `check()` waits (a fake `gitRaw` that the test releases) is judged by the new `holds`; ⏸ Pause all or a usage hold that comes while `check()` waits stops the start; a sprint that goes from proposed to active while the first of two plans is checked gives the second plan its merge wait, and it does not start (the fake `mergeCheck()` keeps the sprint status in the Map it gets, as `sprintsOnce()` does), and the same change during the plan's own check holds it for one check; `queuedLaunch()` has `held: null` for a plan with no hold.
- `features/launch/slot-wait.test.mjs`: `launch.held` comes before the start order, the chat and the last check, and after `held by you`; `slotLabel()` gives `in line #1 — the plan's sprint demo is paused`.

### End-to-end tests

Server tests with the harness of `features/watcher/watcher-helpers.mjs` (a throwaway HOME, a local bare origin, a fake launcher that logs its arguments). No endpoint is new. `GET /api/state` is read in them.

- `watcher-waits.test.mjs`, #315: a pushed plan waits for an open PR; the test edits the local file (not its `Waits for:` line) with no push; the PR merges → no start after 3 ticks, and `pushWait` is the `differs` text; after the push → one start, and `pushWait` is null. Without Step 4 the plan starts at once, so the test fails.
- `watcher-waits.test.mjs`, #426 failed start: the launcher prints a preflight `SKIP:` at its first call; the test changes the `Waits for:` line locally to a merged PR → the `auto-launch-reset` event comes, and no second launcher call comes; after the push → one second call.
- `watcher-waits.test.mjs`, #426 met plan: a plan that is met and held by a closed gate gets another met `Waits for:` line with no push → `wait-reset`, and no start after the gate opens; after the push → one start.
- `watcher-waits.test.mjs`, origin newer: the plan waits for an open PR; another clone pushes a new text of the plan, and nothing fetches in the checkout; the PR merges → no start, and `pushWait` is the `differs` text; after `git pull` in the checkout → one start. Without Step 5 the old ref is equal to the local file and the plan starts, so the test fails.
- `watcher-waits.test.mjs`, failed fetch: the bare origin is moved away before the PR merges → no start, and `pushWait` is `cannot fetch origin/main: tried again at the next check`; it is moved back → one start.
- `watcher-line-holds.test.mjs`, failed fetch: another clone pushes a question for the PO, and the bare origin is moved away while the plan is in line → no launcher call, and `launch.held` is the `cannot fetch` text; it is moved back → still no launcher call, and `launch.held` is `the plan on origin/main has a question for the PO: push or pull it`.
- `watcher-line-holds.test.mjs`, missing ref: the same question, with `refs/remotes/origin/main` deleted in the checkout → the fetch makes the ref again and the question holds the plan.
- `watcher-line-holds.test.mjs`, sprint (a sprint file with no Kind line and plans with `Base: main`; a sprint with a branch gives the Sprint and Base problem as the reason): the gate is closed, a plan of an active sprint and a second plan with no sprint go in line (`Everything else: runs`), the sprint file changes to `paused`, the gate opens → only the second plan starts, and the row of the first has `launch.held` `the plan's sprint demo is paused`; the sprint changes to `active` → the first starts once.
- `watcher-line-holds.test.mjs`, launch by hand: the sprint is paused before ▶ Launch → the plan starts from the line (the control for D3).
- `watcher-line-holds.test.mjs`, PO question: a question added to the local file after the launch holds the plan; a question that another clone pushed, so it is only in the origin copy and the checkout did not fetch, holds it with the `push or pull it` text; after the answer is in both copies the plan starts once.
- `watcher-line-holds.test.mjs`, merge wait: a plan with `Sprint: demo` and `Base: sprint/demo` of a sprint with a branch, in a repo whose sprint branch does not exist on origin (`main` can be fetched) → it stays in line with `waits for the merge of origin/main into sprint/demo`.
- `watcher-line-holds.test.mjs`, start order: the held plan is first in the owner's start order → the second plan still starts, also after one more watcher tick.
- `watcher-line-holds.test.mjs`, Start now: a plan held in the line by a paused sprint starts with `force: true`.

### Harness constraints

- The fake launcher does not read the plan from origin, so the tests prove "no launcher call", not the text of a real run.
- The time between the last check and the launcher's own `git fetch` cannot be tested (see Context, out of scope).
- `GATE_FRESH_MS` is 600 ms in the harness (two times the 300 ms tick). A test that reads `launch.held` reads it inside `settle()`, which asks for a tick before each read.
- Run the server test files one at a time (`apps/dashboard/AGENTS.md`).

### AI output

None.

## Browser test

- Routes: `/` (the plan list and the group "Ready, waiting for a run slot") and `/?sel=<project>%2F<slug>` (the plan view of a plan in line) on a test dashboard.
- Siblings: the `🚦 in line #n` chip on the row and on the board card (`/?view=board`); its tooltip shows the same reason.
- Same in every place: None — no line says so.
- Widths: 1440 px and 390 px with touch. The longest new text is `the plan on origin/main differs from the local file: push or pull it`; it must wrap or cut as the other reasons do, with no page scroll to the side.
- Account and data: no sign-in. A throwaway `DASH_CLAUDE_DIR` with one pipeline project in a group, a fake `auto-pipeline.sh`, a local bare origin and a sprint file with `- **Kind**: base` (its plans have `Base: main`). A headless run has no allow rule for `git init` or a push to a test origin, so it makes the fixture with a throwaway script `.plans/auto-runs/<slug>-fixture.test.mjs` (gitignored) that calls git through `execFileSync()` in a new folder of `os.tmpdir()`, run with `node .claude/scripts/check-slot.mjs one <that file>`; later changes of the fixture (pause, push) use the same script with another step. The line can give a waiting run to a test worker; when the folder is not on this computer after the run, run the script again. The folder is outside `.claude`. Start the server with `DASH_PORT=<free port>` as the first word of the command, then `DASH_CLAUDE_DIR=<folder>/claude DASH_NO_OPEN=1 DASH_WATCH_MS=2000 DASH_QUEUE_MS=2000 DASH_LAUNCH_GAP_MS=0 DASH_BRANCH_SUITE=0 CHECK_SLOT_DIR=<folder>/slots DASH_GATE_HOLD_FILE=<folder>/hold.json node apps/dashboard/server.mjs`: the hold file keeps the plan in line until the sprint is paused. Check that every project root of `/api/state` is in the test folder. Make: one plan in line of a sprint that is paused after the launch, and one met `Waits for:` plan with an edit that is not pushed.
- What to compare: the old code shows `starts at the next check` and then starts the plan; the new code shows the hold reason and does not start it. After the sprint is active again, or after the push, both rows go to **Starting**.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/origin-plan.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/line-holds.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/routes-launch.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/slot-wait.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/pause-all/pause-all.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-waits.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-line-holds.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-launch-queue.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-hold.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-tickets.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/watcher-ask-po.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/features.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/changelog-validate.mjs --base origin/sprint/night-1223
node .claude/scripts/check-slot.mjs full
```
