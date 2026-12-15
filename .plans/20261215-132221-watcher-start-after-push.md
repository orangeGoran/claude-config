# Plan: a met plan that is not on origin starts after the push

- **Base**: main
- **Tickets**: #313
- **Sprint**: test-workers
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

A plan whose `Waits for:` lines are met, but whose file is not on `origin/<base>` yet, starts at the first watcher check after the push. Today the watcher starts it, the launcher skips it (`SKIP: plan not on origin/main: .plans/<slug>.md — push it first`), and the plan stays failed for ever. `dash launch` also accepts a plan whose `Waits for:` lines the watcher saw met, so the conductor can push and queue it with no Launch click.

This is a fix of the event watcher (docs/plans-dashboard.md, "Waits for and the event watcher") and of `dash launch` (docs/plans-dashboard.md, "The conductor"). It serves the sprint test-workers: its plans #296 and #298 got stuck this way on 2026-12-14.

## Context

- Parent plan sections: none (a defect fix; `docs/roadmap.md` has no open decision about it).
- Root cause (verified in the source):
  1. `watchProject()` in `apps/dashboard/features/watcher/watcher.mjs` step 6 starts a plan when `canAutoLaunch()` passes. No check asks if the plan file is on `origin/<base>`. `poCheck()` even counts "the path is not on origin" as "no questions", so it passes.
  2. `.claude/scripts/auto-pipeline.sh` checks `git cat-file -e "$BASE_REF:.plans/$plan_base"` and prints `SKIP: plan not on $BASE_REF: .plans/$plan_base — push it first`, then exits 0.
  3. `runLauncher()` in `apps/dashboard/features/launch/routes.mjs` finds the SKIP line and sets `launches` (in memory) to `{ state: 'failed', output }`.
  4. `watchProject()` step 4 ("what became of the plans the watcher started") sees `p.launch.state === 'failed'` and saves `launched[slug] = { state: 'failed' }` in `watch.json`.
  5. Step 5 skips every plan with a `launched` record (`if (next.launched[p.slug] || p.run) continue;`), and `canAutoLaunch()` in `apps/dashboard/core/watch.mjs` refuses it (`!(launched || {})[plan.slug]`, and `plan.launch == null` while the in-memory failed launch lasts). Nothing removes the record, so the plan never starts again.
  6. `conductorLaunch()` in `apps/dashboard/features/conductor/routes.mjs` refuses every plan with a `Waits for:` line (409 `the plan waits for its Waits for lines: …`), and also refuses a plan with any `launched` record (409 `the watcher started this plan before (failed): …`). Only the page's ▶ Launch starts such a plan.
- The "start once" rule is a documented decision (docs/plans-dashboard.md: "The dashboard starts a plan by itself only once. When that start fails (for example, the launcher prints `SKIP:`), … does not try again"). This plan keeps it for every failure except the one SKIP that a push fixes.
- Old data: `watch.json` files can hold `failed` records of plans that were skipped this way before this change. They have no saved reason, so this plan cannot tell them from other failures and leaves them as they are (the owner starts them by hand, as today). The two plans of the incident are not stuck any more in this repo (the owner can check with ▶ Launch).
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **Fix at both ends: hold before the start, and retry after a "not on origin" skip.** The hold stops the skip in the normal case (the watcher sees that `origin/<base>` does not have the file and waits); the retry covers the race (the file leaves origin, or the ref moves between the check and the launcher). A retry alone would start the launcher at every tick until the push, with a notification each time.
- **The hold uses the launcher's rule, path and base.** It runs the launcher's own check: `git cat-file -e origin/<base>:.plans/<file>` (the launcher's `.plans/$plan_base` from the repo top, not a `plansDir`-relative path), with `<base>` = `pipelineBase(proj)` (the launcher's `BASE_REF`). It holds only when `git rev-parse --verify --quiet origin/<base>` succeeds (the ref exists) and the `cat-file -e` fails (exit codes only, never git's message text). A repo with no origin remote, or no such ref, is not held by this check (as today; `poCheck()` already holds a plan whose origin read fails). A project whose `plansDir` is not `<root>/.plans` is not held either: the launcher cannot run its plans at all.
- **One fetch per tick only while a met plan waits.** When the path is missing, the watcher fetches `origin/<base>` once per tick with the same `once(cache, 'fetch <root> <base>')` key as the go plans, so a push from any clone counts, and a project with no waiting plan fetches nothing.
- **The reason is fresh for every met plan.** Before the start loop of step 6, the watcher runs the push check for each plan that `canAutoLaunch()` accepts (not a go plan), so a plan behind another plan in the start order, or after the loop's `break`, also gets a fresh reason. `pushWaits` entries of other plans are deleted in the same pass.
- **Only the "plan not on" SKIP is retried.** A SKIP line that starts with `SKIP: plan not on ` drops the `launched` record and the in-memory failed launch, so the next tick checks the plan again. Every other SKIP (branch exists, worktree exists, preflight) stays failed, as the docs say. The launcher files do not change: a comment in `.claude/scripts/auto-pipeline.sh` needs the owner's hand (a headless run cannot write `.claude/`), and a comment in the template would change the templates hash and start a fleet upgrade wave in every project. The watcher's constant names the launcher line in its own comment.
- **A retry says so.** The `auto-launch-failed` event of a retry has `retry: true`, and its notification text ends with ` — starts again after the push`. The conductor line of the event does not change (`conductor.mjs` is not touched).
- **The reason shows on the plan row.** The watcher saves the hold reason in `watch.json` as `pushWaits[<slug>]` (`waits for the push to origin/<base>`, the same text as the go list); the plan row carries it as `pushWait`, and the run strip shows it as the reason of "Waits for met — …".
- **dash launch on a met plan writes no go record.** The go path of the watcher is only for plans with no `Waits for:` line. For a plan whose lines the watcher saw met (`met[slug]` and the same conditions in `waits[slug]`, all met), `dash launch` runs its other checks, pushes the plan when origin does not have it or has another version, and answers 200 `{ ok, queued, slug, decisions }`. The watcher then starts it by its `Waits for:` lines. A plan that the watcher has not seen met still gets the 409.
- **A met plan uses the watcher's sprint rules in dash launch.** The watcher's Waits-for start holds on `sprintPaused()` and `sprintBaseHold()`, not on `sprintHold()` ("everything else waits"). For a met plan, `dash launch` checks those two (409 with `the plan's sprint <name> is paused` or the `sprintBaseHold()` reason), so it never refuses a plan that the watcher starts anyway. A plan with no `Waits for:` line keeps `sprintHold()`.
- **A met plan that dash launch cannot push: 200 only when origin has no copy.** When the push fails and `origin/<base>` has no copy of the plan, the answer is 200 with `waitsForPush: true` and `why`: the watcher's push hold waits for the owner's push. When the push fails and `origin/<base>` has another version, the answer is 409 `the plan on origin/<base> differs and the push failed: <why>`: the watcher starts a met plan from origin, so it would run the old version. The conductor then asks the owner to push. The 409 tells the conductor that its local version is not the version that runs; it does not hold the watcher. A met plan always starts from its origin copy, also today when the owner edits it after the push and before the start; this change does not make that worse, and a hold for it is outside this plan (follow-up #315 from #313, sprint test-workers: not planned).
- **A failed `launched` record still refuses `dash launch`.** The record has no reason, so it can be any failure; the "not on origin" case no longer leaves one.
- **No change to the conductor intro.** The intro text stays the same, so running conductor sessions get no "rules changed" line; `dash launch` simply accepts more.

## Hard rules

- **Restart after dashboard changes**: the change is in `apps/dashboard/` (watcher, conductor routes, plan rows, page module). The run is in a worktree, so its report lists `npm run restart` under Open items; the owner restarts after the merge and pull.
- **No npm dependencies**: Node built-ins and git only; nothing is added to `package.json`.
- **Public repo: no private data**: the tests use made-up repos (`ps1-api`, `ps1-web`) and the made-up identity of the helpers (`Ana Example`, `ana@example.test`).
- **Global rules affect every project**: the root CLAUDE.md and `skills/` do not change. The launcher text in `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` is the same as in this repo and does not change (no templates hash change, so no fleet wave); the watcher reads it for every project.
- **Never stop processes by name**: the tests use the watcher harness (`startServer()`, `stop()`), which stops servers by their child process; no pkill.
- **Tests for logic changes**: new watcher tests in `apps/dashboard/features/watcher/watcher-waits.test.mjs`, new `dash launch` cases in `apps/dashboard/features/watcher/watcher-dash-launch.test.mjs`, three existing tests changed for the hold (step 7), and row and page cases in `apps/dashboard/test/routes-project-runs.test.mjs` and `apps/dashboard/features/launch/slot-wait.test.mjs`.
- **Docs: current state only**: `docs/plans-dashboard.md` changes the "start once" paragraph, the list of reasons the watcher does not start a plan, the `dash launch` refusal list and the contracts-jump push sentence, in ASD-STE100, one line per paragraph.

## Contracts

- `watch.json` of each project gets the key `pushWaits` (`{ <slug>: <reason> }`). Readers: `loadWatch()` in `apps/dashboard/features/watcher/watcher-notify.mjs` (blank value `{}`), `watchProject()` (writer), `listPlans()` in `apps/dashboard/routes/project-runs.mjs` (reader).
- The plan row of `/api/state` gets the field `pushWait` (string or null). Reader: `slotReason()` in `apps/dashboard/page/js/slot-wait.js`.
- `POST /api/conductor/launch` accepts a plan whose `Waits for:` lines the watcher saw met; the answer shape is the existing 200 shape (with `waitsForPush`/`why` only when origin has no copy). New 409 text for a met plan whose push failed while origin has another version: `the plan on origin/<base> differs and the push failed: <why>`. `dash launch` in `apps/dashboard/bin/dash.mjs` prints both with its existing lines (no change).
- The `auto-launch-failed` event gets the optional field `retry: true`. Readers: the notification in `watchProject()` step 7 (adds the hint), `eventLine()` in `apps/dashboard/features/conductor/conductor.mjs` (ignores unknown fields; not changed).
- The launcher text `SKIP: plan not on <ref>: .plans/<file> — push it first` (`.claude/scripts/auto-pipeline.sh` and the template copy) becomes a text that the watcher reads. The launcher files do not change (see the decisions); the watcher's constant `NOT_ON_ORIGIN_SKIP` names the launcher line in its comment.

## Reference implementation

- Closest existing pattern: the merge hold of a long-sprint plan, `fileWait()` in `apps/dashboard/features/sprints/sprint-merge.mjs`, called as `mergeCheck()` in `watchProject()` step 6, saved for the row as `sprintMergeWait` (`routes/project-runs.mjs`) and shown by `slotReason()`; and the go plan push wait (`goContentHold()` and the fetch in step 5 of `watchProject()`).
- Files read end to end: `apps/dashboard/features/watcher/watcher.mjs`, `apps/dashboard/features/watcher/watcher-dash-launch.test.mjs`, `apps/dashboard/page/js/slot-wait.js`; read in part: `apps/dashboard/features/conductor/routes.mjs` (go records, `goList()`, `conductorLaunch()`), `apps/dashboard/features/launch/routes.mjs` (`runLauncher()`), `apps/dashboard/features/sprints/sprint-merge.mjs` (`fileWait()`, `mergeWait()`), `apps/dashboard/routes/project-runs.mjs` (`listPlans()`), `apps/dashboard/core/watch.mjs` (`canAutoLaunch()`, `sameConditions()`), `apps/dashboard/features/watcher/watcher-waits.test.mjs`, `apps/dashboard/features/watcher/watcher-helpers.mjs` (`makeRepo()`, `goRepo()`, `metWorld()`, `PIPE_SCRIPT`), `.claude/scripts/auto-pipeline.sh` (the SKIP checks).
- Mirror: `mergeCheck()` / `mergeSeen` → new `pushCheck()` / `pushSeen` in `watchProject()`; `sprints.mergeWait()` → `watch.json` `pushWaits`; row `sprintMergeWait` → row `pushWait`; `slotReason()` merge-wait branch → push-wait branch; `goContentHold()` text `waits for the push to origin/<base>` → the same text.
- Deviations: the push hold is saved in `watch.json`, not in a module Map as `fileWait()` does — the row reader `listPlans()` already reads `watch.json`, so no new context key or cross-feature import is needed, and the reason survives a restart.

## Affected files

- `apps/dashboard/features/watcher/watcher.mjs` — modified: `pushCheck()` hold in step 6, `pushWaits` in `next`, the retry rule in step 4
- `apps/dashboard/features/watcher/watcher-notify.mjs` — modified: `loadWatch()` blank value gets pushWaits
- `apps/dashboard/features/conductor/routes.mjs` — modified: `conductorLaunch()` accepts a plan that the watcher saw met
- `apps/dashboard/routes/project-runs.mjs` — modified: the plan row field pushWait
- `apps/dashboard/page/js/slot-wait.js` — modified: `slotReason()` shows pushWait
- `apps/dashboard/features/watcher/watcher-waits.test.mjs` — modified: two new tests
- `apps/dashboard/features/conductor/watcher-ask-po.test.mjs` — modified: the apo8 test, the unpushed plan loc is now held by the push check
- `apps/dashboard/features/watcher/watcher-watcher.test.mjs` — modified: the web13 test commits its plan before the push to origin
- `apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs` — modified: the pu-autostart test commits and pushes its plan
- `apps/dashboard/features/watcher/watcher-dash-launch.test.mjs` — modified: new met-plan cases
- `apps/dashboard/test/routes-project-runs.test.mjs` — modified: the row carries pushWait
- `apps/dashboard/features/launch/slot-wait.test.mjs` — modified: the reason order with pushWait
- `docs/plans-dashboard.md` — modified: start-once paragraph, the not-started list, dash launch refusals
- `changelog.d/20261215-watcher-start-after-push.yaml` — new: release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `sameConditions` is imported in `apps/dashboard/features/conductor/routes.mjs` from `../../core/watch.mjs` (it is exported there, and `parseWaitsFor` comes from the same import line). `sprintPaused()` and `sprintBaseHold()` are local functions of the same file. `watchProject()` already has `once`, `gitRaw`, `gitIn`, `pipelineBase`, `launchNow` and `canAutoLaunch` in its context (`WATCHER_NEEDS`). `listPlans()` already reads `watch.json` (`loadJson(watchFile(proj))`).

## Breaking changes

- `conductorLaunch()` (`POST /api/conductor/launch`, `dash launch`): a plan with `Waits for:` lines that the watcher saw met now gets 200, not 409. Consumers: `apps/dashboard/bin/dash.mjs` (prints the 200 answer as before), the conductor chat (it already runs `dash launch` after a READY report), the tests `watcher-dash-launch.test.mjs`, `contracts-jump/watcher-contracts-jump.test.mjs` (line with `launchGo('cj10-web', slug)`: a jump plan whose Waits for is not met; it stays 409) and `conductor/watcher-dash-push.test.mjs` (`launchGo('gp6', 'waits')`: not met; stays 409). Step 8 checks both tests still pass unchanged.
- The watcher retries a plan after a `SKIP: plan not on …` line. Consumer: the existing test "a failed auto-start is reported … and is not retried" uses another SKIP text (`SKIP: skipped.md is not on origin/main …`), so it keeps its meaning; step 8 keeps it unchanged.
- The watcher holds a met plan whose path is missing on an existing `origin/<base>`. Three existing tests start such a plan and change in step 7: `watcher-ask-po.test.mjs` "a met Waits for plan whose origin copy cannot be read …" (apo8: its assert "a plan path that is not on origin starts" for `loc` becomes "a plan path that is not on origin waits for the push", and `argsOf(r.root)` stays empty while `pushWaits.loc` is set); `watcher-watcher.test.mjs` web13 (the plan `sub-wait` is never committed: commit `.plans/` with the "pointer at c1" commit, so the test still checks the submodule condition); `watcher-pr-update-a.test.mjs` "PR update: the watcher does not auto-start a plan that a PR update holds" (`prWorld()` commits only README and the package files: commit and push `.plans/pr-h.md` in the test before the merge).
- The other watcher tests with a met plan use repos with no origin remote or no origin ref (`makeRepo()`, `gitRemote()`), which the push check does not hold; `goRepo()` plans are go plans, which the check skips.

## Steps

1. In `apps/dashboard/features/watcher/watcher-notify.mjs` `loadWatch()`, add `pushWaits: {}` to `blank`. In `apps/dashboard/features/watcher/watcher.mjs` `watchProject()`, copy it into `next` as `pushWaits: { ...saved.pushWaits }` (the line that copies `launched`, `met`, `waits`, …).
2. In `watchProject()` step 4, in the branch `p.launch && p.launch.state === 'failed'`: when `String(p.launch.output || '')` starts with `SKIP: plan not on ` (a module const `NOT_ON_ORIGIN_SKIP` with a comment that names the launcher line of `.claude/scripts/auto-pipeline.sh`), delete `next.launched[slug]`, delete the in-memory failed launch (`launch.launches.delete(proj.name + '/' + slug)`), and push the `auto-launch-failed` event with its redacted output and `retry: true`. Any other failed output keeps today's `state: 'failed'`. In step 7, the notification of an `auto-launch-failed` event with `retry` gets the detail `e.output + ' — starts again after the push'`. Doc comment of step 4 in ASD-STE100.
3. In `watchProject()` step 6, add `pushSeen = new Map()` and `const pushCheck = async (p) => …`: a go plan (`isGo(p.slug)`) gets null, and so does a project whose `proj.plansDir` is not `path.join(proj.root, '.plans')`; `base = pipelineBase(proj)`; `const missing = async () => (await gitRaw(proj.root, ['rev-parse', '--verify', '--quiet', 'origin/' + base])).ok && !(await gitRaw(proj.root, ['cat-file', '-e', 'origin/' + base + ':.plans/' + p.file])).ok;` (the launcher's `cat-file -e "$BASE_REF:.plans/$plan_base"`, a path from the repo top); when `await missing()`, run `await once(cache, 'fetch ' + proj.root + ' ' + base, () => gitIn(proj.root, ['fetch', '-q', 'origin', base]))` and ask `await missing()` again; the reason is `'waits for the push to origin/' + base` only when the second answer is true, else null (exit codes only). Save the reason in `pushSeen` and in `next.pushWaits[p.slug]` (delete it on null).
4. Before the start loop of step 6 (after `order` is read): delete the `next.pushWaits` entries whose slug is not in `bySlug`, has a `launched` record, or whose plan fails `canAutoLaunch(p, waitsOf.get(p.slug), next.launched, 0, 1)`; then `await pushCheck(p)` for each plan that passes `canAutoLaunch()` and is not a go plan. Inside the start lock, call `await pushCheck(p)` again after `await mergeCheck(p)`. In `notNow(p)`, in the Waits-for branch, add `else if (pushSeen.get(p.slug)) return true;` after the `mergeSeen` line, with a comment ("a met plan whose file is not on origin/<base> waits for the push: the launcher would skip it, #313").
5. In `apps/dashboard/routes/project-runs.mjs` `listPlans()`, add the row field `pushWait: (w && typeof w === 'object' && w.pushWaits && typeof w.pushWaits[slug] === 'string') ? w.pushWaits[slug] : null`, with a comment next to `sprintMergeWait`. In `apps/dashboard/page/js/slot-wait.js` `slotReason()`, add `if (p.pushWait) return p.pushWait;` after the `sprintMergeWait` line of the Waits-for branch, and name it in the doc comment.
6. `dash launch` of a met plan, in `apps/dashboard/features/conductor/routes.mjs` `conductorLaunch()`, in three parts:
   - 6a. Import `sameConditions` from `../../core/watch.mjs`. Replace the `parseWaitsFor(text)` refusal: `const conds = parseWaitsFor(text); const w = loadWatch(proj); const metNow = !!conds && !!w.met?.[slug] && Array.isArray(w.waits?.[slug]) && sameConditions(w.waits[slug], conds) && w.waits[slug].every((x) => x && x.met === true);` then `if (conds && !metNow) return no(409, <same text>)`.
   - 6b. Replace the `sprintHold()` check with: for a met plan (`conds`), `sprintPaused(proj.group, text)` gives 409 `"the plan's sprint " + parseSprintLine(text) + ' is paused'` and `sprintBaseHold(proj.group, text)` gives 409 with its reason; for a plan with no `Waits for:` line, `sprintHold()` as today. Keep every other later check.
   - 6c. After the push step, for a met plan: when the push failed (`waitsPush`) and `await goBlob(proj, rel)` is not null (origin has another version), return 409 `'the plan on origin/' + base + ' differs and the push failed: ' + (pushWhy || 'no reason')`; else return `{ code: 200, body: { ok: true, queued: true, slug, decisions, ...(waitsPush ? { waitsForPush: true, why: pushWhy || 'origin/' + base + ' does not have the local plan' } : {}) } }` with no go record and no `dropGo()` sweep. Update the doc comment of `conductorLaunch()` (ASD-STE100).
7. Change the three existing tests that the push hold changes (see Breaking changes): in `apps/dashboard/features/conductor/watcher-ask-po.test.mjs` (apo8) the plan `loc` is held: replace the `settle(() => argsOf(r.root).length, …)` wait (it would run to its timeout) with `settle(() => watchJson('apo8').pushWaits?.loc, …)`, which gives `waits for the push to origin/main`, then `argsOf(r.root)` stays empty after `ticks(3)` and `quiet()`, and the test name says so; in `apps/dashboard/features/watcher/watcher-watcher.test.mjs` (web13) `git add contracts .gitmodules .plans` in the "pointer at c1" commit; in `apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs` (pu-autostart) commit `.plans/pr-h.md` in `w.root` and push it to origin before `mergeOnOrigin()`.
8. Run the existing test files `apps/dashboard/features/watcher/watcher-dash-launch.test.mjs`, `apps/dashboard/features/conductor/watcher-dash-push.test.mjs`, `apps/dashboard/features/contracts-jump/watcher-contracts-jump.test.mjs`, `apps/dashboard/features/watcher/watcher-waits.test.mjs` and the three files of step 7 (one at a time, Test (one file)); they pass.
9. Add the tests of the Tests section.
10. Update `docs/plans-dashboard.md`: (a) the "starts a plan by itself only once" paragraph: the exception for `SKIP: plan not on …` (the plan is checked again at the next check, and the notification says `starts again after the push`); (b) the list "The dashboard does not start a plan by itself when:" gets a line "its file is not on `origin/<base>` yet: it shows `waits for the push to origin/<base>`; after the push (from any clone) the watcher sees it at its next check and starts it under the rules of this list (the gate, the start order, a hold)"; (c) the `dash launch` refusal list: "the plan has a `Waits for:` line that the watcher has not seen met (409)" and "a met plan whose push failed while `origin/<base>` has another version (409 `the plan on origin/<base> differs and the push failed: …`)", and the "Start a plan" item says that a met plan gets no go record, uses the watcher's sprint rules (paused sprint, Sprint and Base lines), and starts by its `Waits for:` lines; (d) the sentence "A plan that the conductor starts with `dash launch` … has no `Waits for:` line" says "a plan with no `Waits for:` line"; (e) the contracts-jump paragraph ("A plan that was not pushed in time does not start: push it, then launch it by hand") says that such a plan starts at the next check after the push; (f) the Sprints paragraph that says `dash launch` refuses a plan whose sprint is proposed, ended or missing, or a plan with no sprint while "everything else waits": these rules hold for a plan with no `Waits for:` line; a met plan gets the watcher's rules (paused sprint, Sprint and Base lines).
11. Add `changelog.d/20261215-watcher-start-after-push.yaml` with `/changelog-entry` (a fix: a met plan that was not on origin starts after the push; `dash launch` accepts a met plan).

## Tests

### Unit tests

- `apps/dashboard/features/launch/slot-wait.test.mjs`: `slotReason()` of a met row with `pushWait: 'waits for the push to origin/main'` gives that text; with `sprintBaseHold` too, the base problem wins; with `sprintMergeWait` too, the merge wait wins; with `hold`, "held by you" wins; with `chatting: true` and `slotWhy`, the push wait wins. Fails without step 5 (the row gives "waits for its chat" or "starts at the next watcher check").
- `apps/dashboard/test/routes-project-runs.test.mjs`: a `watch.json` with `pushWaits: { a: 'waits for the push to origin/main' }` gives row `a` `pushWait` that text and row `b` null; a non-string value gives null.

### End-to-end tests

Server tests with the watcher harness (`DASH_TEST_TICK=1`, `tick()`, `settle()`, `quiet()`):

- `watcher-waits.test.mjs` "a met plan that is not on origin waits for the push, then starts once": a repo `ps1-web` with a bare origin (as `goRepo()` builds it, no group needed: use `makeRepo()` plus `git init`, a remote to a bare repo, and one pushed commit), a plan `met` with `Waits for: ps1-api PR #1 merged` (merged), not pushed. After 3 ticks: `argsOf()` is empty, `watchJson('ps1-web').pushWaits.met` is `waits for the push to origin/main`, the plan row `pushWait` is the same, and no `auto-launch-failed` event exists. Then push the plan from a second clone (only the watcher's fetch sees it): the plan starts (`['--to-pr met.md']` or the default mode flag of `PIPE_SCRIPT`), `pushWaits.met` is gone, and after `ticks(3)` and `quiet()` it started once. Fails without steps 3–4 (the plan starts at once with no hold).
- `watcher-waits.test.mjs` "a start skipped as not on origin starts again at the next check": a pushed met plan, and a launcher script built from `PIPE_SCRIPT` (it keeps the `--describe` case) that prints `SKIP: plan not on origin/main: .plans/again.md — push it first` and exits 0 on its first call only (a marker file in the script folder), then logs its arguments. The script counts its calls in a counter file next to it. Expect one `auto-launch-failed` event with `retry: true` and a notifier log line that `includes('starts again after the push')` (the log line has the link after the message, as the check in the existing "a failed auto-start" test shows), then a second call (counter 2, `argsOf()` length 1: only the second call logs its arguments), `launched.again.state` is `pending` or `started` (not `failed`), and after `ticks(3)` and `quiet()` the counter is still 2. Fails without step 2 (the plan stays failed, one call only).
- The existing test "a failed auto-start is reported … and is not retried" stays as it is: another SKIP text is not retried.
- `watcher-dash-launch.test.mjs`, a new test with `setLoad(HIGH)` from the start (the closed gate stops the watcher from starting a met plan in the same tick that saves `met`, so `launchGo()` does not meet a `pending` record): a `goRepo()` project whose plans wait for a merged PR of a second made-up project (`setPrs()`), all validated. Wait for `watchJson(<name>).met.<slug>` with `settle()`. (a) A pushed met plan: `launchGo()` gives 200 `{ ok: true, queued: true, slug, decisions }`, and no go record is written; after `setLoad(CALM)` the plan starts by its Waits for lines (one `auto-launch` event, with no `by`). (b) A met plan that is not pushed: `launchGo()` pushes it (origin has the local blob) and gives 200. (c) A met plan whose `Waits for:` line is edited after the met check: 409 with the same text. (d) A met plan with a `failed` `launched` record (written into `watch.json` as the existing go2 test does) still gets 409 `the watcher started this plan before (failed): …`. (e) A met plan whose push fails (a local commit that is not on origin, as the go8 test does) and that origin has in an older version: 409 `the plan on origin/main differs and the push failed: …`; the same with no origin copy: 200 with `waitsForPush: true`. (f) A met plan of a paused sprint: 409 `the plan's sprint <name> is paused` (`writeSprint()`). (g) A plan whose Waits for is not met (a PR that is open): 409 with the existing text. The test ends with `setLoad(CALM)` and `unregister()` in its `finally`, as the go3 test does. Fails without step 6 (every case with a `Waits for:` line gets the old 409).

### Harness constraints

The harness uses the fake launcher `PIPE_SCRIPT`, so the real `auto-pipeline.sh` SKIP check does not run; the retry test prints the real SKIP text from its own script. The fake `gh` gives the PR states, so "met" comes from `setPrs()`. A push from "another clone" is a second local clone of the bare origin (as the go8 test does); no network.

### AI output

None.

## Browser test

- Routes: `/` (the dashboard), the run strip group "🚦 Ready, waiting for a run slot".
- Siblings: the go plan row of the same group (`queued by the conductor — waits for the push to origin/main`), which uses the same text.
- Same in every place: None.
- Widths: 1440 px and 390 px with touch.
- Account and data: two test dashboards, each with its own throwaway HOME (`DASH_PORT=<free port> HOME=<throwaway folder> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`; `DASH_PORT` first, so the allow rule matches): one from the main checkout (the old code), one from the run's worktree (the new code). Each HOME registers the same made-up repo, with a `watch.json` that has `met`, `waits` (all met) and `pushWaits` for one plan. Never register the made-up repo in the owner's real registry. Stop each dashboard by its PID.
- What to compare: the old-code dashboard shows the row as `Waits for met — starts at the next watcher check`; the new-code dashboard shows `Waits for met — waits for the push to origin/main`.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/slot-wait.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/routes-project-runs.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-waits.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-dash-launch.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/watcher-dash-push.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/contracts-jump/watcher-contracts-jump.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/watcher-ask-po.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-watcher.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs
node .claude/scripts/check-slot.mjs full
```
