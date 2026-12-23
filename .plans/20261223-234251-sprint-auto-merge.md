# Plan: The merge setting per sprint

- **Base**: main
- **Parent**: .plans/20261223-143554-global-conductor-parent.md
- **Tickets**: #488
- **Sprint**: global-conductor
- **Lane**: full (R1 size: 12 files, limit 4)

## Goal

The owner can set for one sprint that the dashboard merges its ready PRs into `sprint/<name>`. This is item 4 of the parent plan. The setting is off by default. All other merges stay with the owner.

**The limits, exactly as decided (parent plan, (c) and (h)):**

- The setting is off by default, and it stays until the owner changes it or the sprint is over.
- Only the owner changes the setting, never a conductor.
- The dashboard merges only into `sprint/<name>`, never into the base branch.
- It merges only with green checks, no conflict and no open question.
- The PR from the sprint branch to the base branch stays with the owner, also in a sprint with this setting.

**A sprint that works on the base branch cannot use the setting.** Such a sprint has no `sprint/<name>` branch, so each of its PRs goes to the base branch. The card says so, and the server refuses the setting.

Example, end to end:

1. The sprint `try-out` of group `gamma` is active and has the branch `sprint/try-out`. The owner ticks **Merge ready PRs into sprint/try-out** in its card and confirms.
2. The run of plan `20260102-090000-export` ends with the draft PR #12, `auto/20260102-090000-export` → `sprint/try-out`. Its checks are green, it has no conflict, and its "Needs you" part says `Needs you: none.`
3. The watcher reads PR #12 and marks it ready for review. The card says `#12: marked ready, checked again before the merge`.
4. At a later tick the watcher reads PR #12 again. All conditions still hold, so it merges #12 into `sprint/try-out`. The conductor gets the event line `sprint try-out: merged #12 into sprint/try-out (merge setting)`.
5. PR #13 has one open box in "Needs you". It is not merged. The card says `#13 waits for you: 1 open box in the PR`.
6. The owner ends the sprint. The merge-back PR `sprint/try-out` → `main` opens as today, and only the owner merges it.

## Context

- Parent plan sections: Example step 10; Q4; (c); (h); item 4 of "Plans, in order".
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: None.
- **The merge guard today.** `runPrAction()` in `apps/dashboard/features/pr/routes.mjs` checks the merge method, the 40-character head commit and `stackHold()` (a stacked PR waits for its parent), then runs `gh pr merge <n> --<method> --match-head-commit <head>`. It does **not** check the base branch, the checks, the draft state, a conflict or a question. The page blocks its button for some of these (`features/pr/view.js`), but the server does not. `prDetail()` counts skipped checks as passed, and its REST fallback shows a failed read of checks or reviews as an empty list. So this plan has its own strict read and its own guard, and it reuses only `stackHold()`.
- **The base branch is safe by the merge call itself.** `gh pr merge` merges into the base that the PR has at that moment, and it has no option to name the base. Somebody can move a PR to `main` after the last read. So this plan uses `POST /repos/<repo>/merges` with `base: sprint/<name>` and `head: <the checked commit>`. This GitHub call merges exactly that commit into exactly that branch. GitHub then shows the PR as merged, because its commits are in its base branch (not tested in this repo, see Harness constraints).
- **What no GitHub call can lock.** No merge call of GitHub checks our conditions at the moment of the merge. `gh pr merge` refuses a closed PR or a draft, but it cannot name the branch; `POST …/merges` names the branch and the commit, but it does not look at the PR. The plan takes the second one, because "never into the base branch" is the rule with the biggest damage. The rest is a last read directly before the call. The worst case is that the checked commit goes into the sprint branch although somebody closed the PR or opened a question in that second.
- **The owner checks today.** The server does not know who calls it. It accepts only local requests, and `crossSiteReason()` in `server.mjs` refuses other sites. Confirm, End and Force of a sprint are "owner only" because `dash` has no command for them and the conductor's intro text forbids them. The conductor chat has only the tools Bash and Read, and its only allow rule is `dash.mjs`. This plan uses the same protection and adds one check (see Endpoint access).
- **Pipeline PRs are drafts.** `/skill-5-ship` opens each PR as a draft, and GitHub does not merge a draft. So the dashboard must mark the PR ready first.
- **What a merge starts.** A merge into the sprint branch makes `Waits for` conditions true, so the next plans of the sprint can start with no owner step. This is the purpose of the setting.
- **Old data.** No fix-up: the files of this plan are new, and a missing file means off.
- **#484 (`20261223-143555-group-slot-shares`).** No `Waits for` line. That plan changes the launch queue and settings; this plan changes the sprints feature. They share only list and doc files (`features/index.mjs`, `server.mjs` on other lines, `test/features.test.mjs`, `apps/dashboard/AGENTS.md`, `docs/plans-dashboard.md`), and the merge of the base solves those.

## Decisions taken for the owner

- **Marking ready.** The dashboard runs `gh pr ready` when all other conditions hold, and merges at a later tick after a new read. When the PR is a draft again after that, the owner put it back, and the dashboard leaves it alone.
- **No checks is not green.** A PR with no passed check stays with the owner, and the card says so. A repo with no CI can therefore not use the automatic merge.
- **An open box is an open question.** Each box with no tick in the PR body holds the merge, also in "Decided by policy" (no tick there means that the owner does not agree). Every question for the PO holds it too, until the PO answered.
- **A question with no place for the answer needs the owner's merge.** A PO question that has no ticket ("in the PR body (no ticket)"), and an owner question in a PR with no decision sheet, cannot get an answer that the dashboard can read. The card says `merge it yourself`.
- **Not known means no merge.** When something cannot be read (the PR, the run report, the ticket questions), the PR waits with that reason.
- **No force.** The dashboard uses no admin right. A PR that a branch rule blocks, or that has requested changes, waits. A PR that is only behind the sprint branch can merge when it has no conflict and GitHub does not ask for an update: the merge-back checks the whole sprint branch later.
- **A merge commit, and the branch stays.** The merge into the sprint branch is always a merge commit, whatever the repo's default method is. The merge-back PR decides how the work reaches the base branch. The dashboard does not delete the `auto/<slug>` branch; the normal cleanup does.
- **Skipped checks are not green.** At least one check must have the result success, and none may fail or run.
- **A PO review request does not hold the merge.** It is a request to look, not a question.
- **Only an active sprint.** A paused, ended or merging sprint gets no automatic merge, and ⏸ Pause all stops them too.
- **The merge order of the conductor counts.** A PR waits while an earlier PR of the saved order (`dash merge-order`) is open.
- **The same protection as Confirm, plus one check.** There is no `dash` command, and the route needs the `Origin` header that a browser sends. A local program that writes this header by hand could still call it, as it can call each owner button today. The watcher reports each changed setting with a Mac notification and an event, so a change that stays is not silent.
- **Only PRs of trusted authors.** The PR text decides about open questions, so the PR author must have write access (OWNER, MEMBER or COLLABORATOR). Other PRs wait for the owner.
- **`gh pr ready` runs one time per PR.** When it fails or its answer is lost, the dashboard does not try again; the card asks the owner to mark the PR ready. So it never works against an owner who put the PR back to draft.
- **A merge that was already sent cannot be stopped.** The setting, the sprint status and Pause all are read again directly before the merge call. A click after that moment stops only the next merge.

## Hard rules

- **Restart after dashboard changes**: the run does not restart the service. Its report lists `npm run restart` under Open items.
- **No npm dependencies**: only Node built-ins and the `gh` calls of `ctx.gh()`.
- **Public repo: no private data**: tests and docs use `acme`, `example/acme-api` and `try-out`.
- **Global rules affect every project**: not touched; no change to the root `CLAUDE.md` or `skills/`.
- **Never stop processes by name**: tests stop their server with `stopServer()`; the browser test stops its dashboard by PID.
- **Tests for logic changes**: see Tests. The tests lie next to the feature, as `apps/dashboard/AGENTS.md` says.
- **Docs: current state only**: one new section in `docs/plans-dashboard.md` and one rule in `apps/dashboard/AGENTS.md`, one line per paragraph, no history.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/sprint/auto-merge` | POST | The owner in the browser page on this computer. `crossSiteReason()` runs first for every request. In addition the route refuses a request with no `Origin` header with 403, because `dash` and other Node or curl calls do not send it by default. No `dash` command, no rate limit (local only). |

## Contracts

- New: `POST /api/sprint/auto-merge` with `{ group, name, on }`. Answers: 200 `{ ok: true, on }`; 400 for a bad body (`on` is not a boolean, bad `group` or `name`); 403 with no `Origin`; 404 for no such sprint; 409 for a sprint that is not active or paused, has file errors, or runs on the base branch; 500 with the fixed text `cannot save the merge setting` when the file cannot be written. Errors have the form `{ error }`, as the sibling routes, and never hold a path or an exception text.
- `on: false` is accepted for every existing sprint, whatever its status, so switching off always works.
- Changed: each sprint of `GET /api/ledger` `sprints` gets `autoMerge`: `{ on, able, waiting: [{ pull, url, reason }], error }`. `able` is true for an active or paused sprint with a branch and no errors. `error` is null or the text of a broken record file. A `missing` entry gets `autoMerge: null`, and the card shows nothing for it. Consumer: the sprint card.
- New event `sprint-auto-merge` with `sprint` and `result` (`on`, `off`, `merged`, `failed`), and `pull` and `reason` where they apply. Consumer: `eventLine()` in `features/conductor/conductor.mjs`.
- New files in the group folder: `auto-merge/<name>.json` (it exists = on; `{ at }`): only the route creates it; the route, the watcher (the sprint is over) and a new proposal remove it. `auto-merge-prs.json` (`{ prs, reported }`: the record per PR, and the settings that the watcher reported), written only by the watcher.
- New environment value: `DASH_AUTO_MERGE_RECHECK_MS` (default 60000), the least time between two reads of one PR.
- Changed: `githubRoutes()` also returns its existing function `stackHold(proj, n, head)`.

## Reference implementation

- Closest existing pattern: the PO review handoff in `apps/dashboard/features/sprints/`.
- Files read end to end: `apps/dashboard/features/sprints/po-review-sync.mjs`, `apps/dashboard/features/sprints/po-review.mjs`, `apps/dashboard/features/sprints/routes.mjs`, `apps/dashboard/features/pr/routes.mjs` (the merge and detail parts), `apps/dashboard/features/sprints/watcher-po-review.test.mjs`.
- Mirror: `readyPrs()` → `mergeCandidates()`; `poReviewSync()` → `autoMergeSync()`; `reviewsOf()` → `viewOf()`; `loadReviews()` and `saveReviews()` → the record file functions; `sprintProblems` page module → `sprint-auto-merge.js`; `watcher-po-review.test.mjs` → `watcher-auto-merge.test.mjs`.
- Deviations:
  - The setting and the records are separate files: the route can run in a dashboard with no watcher lock. One file per sprint means that two writers never save each other's old value.
  - The setting is not a line of the sprint file: the conductor writes that file with `propose-sprint`, and ✎ Edit saves its whole text.
  - The step takes the PR update lock: it changes the PR (rule of `apps/dashboard/AGENTS.md`).

## Affected files

- `apps/dashboard/features/sprints/auto-merge.mjs` — new: the pure rules (candidates, the hold reasons)
- `apps/dashboard/features/sprints/auto-merge-sync.mjs` — new: the setting, the record file, the route handler, the watcher step, the ledger field
- `apps/dashboard/features/sprints/sprint-auto-merge.js` — new: the page part (the box, the waiting lines, the click)
- `apps/dashboard/features/pr/routes.mjs` — modified: the return object also gives stackHold
- `apps/dashboard/features/sprints/routes.mjs` — modified: the needs, the new part, one row, one tick call, one ledger field, the reset in propose, the row count in two comments
- `apps/dashboard/features/sprints/sprints.js` — modified: the import and one call in the card footer
- `apps/dashboard/features/sprints/sprint-share.js` — modified: the import and one bind call
- `apps/dashboard/features/sprints/sprints.css` — modified: the row of the box
- `apps/dashboard/features/index.mjs` — modified: the new page file in the sprints entry
- `apps/dashboard/server.mjs` — modified: two accessors in the context object
- `apps/dashboard/features/conductor/event-pr.mjs` — modified: the event text
- `apps/dashboard/features/conductor/conductor.mjs` — modified: one event case and one intro sentence
- `apps/dashboard/test/features.test.mjs` — modified: the known uses
- `apps/dashboard/features/sprints/auto-merge.test.mjs` — new: tests of the pure rules
- `apps/dashboard/features/sprints/auto-merge-sync.test.mjs` — new: tests of the route and the step with a fake context
- `apps/dashboard/features/sprints/watcher-auto-merge.test.mjs` — new: server test with the fake gh
- `apps/dashboard/features/sprints/routes-sprints.test.mjs` — modified: fifteen rows, the new source, the new context keys
- `apps/dashboard/features/sprints/dashboard-page-sprints-b.test.mjs` — modified: the card
- `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs` — modified: the event lines and the intro sentence
- `apps/dashboard/AGENTS.md` — modified: one rule
- `docs/plans-dashboard.md` — modified: the new section, the event and the environment value
- `changelog.d/20261224-sprint-auto-merge.yaml` — new: the release note

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `autoMergeSync()` | `features/sprints/auto-merge-sync.mjs` | named export | `features/sprints/routes.mjs` | built once in `sprintsRoutes()`, after `reviews` |
| `POST /api/sprint/auto-merge` | `features/sprints/routes.mjs` `routes` | `sprintsRoutes()` | `server.mjs` through `FEATURES` | the `routes` list; the row list of `routes-sprints.test.mjs` |
| `prNow` (`() => features.pr`) | `server.mjs` `CTX` | `CTX` | `auto-merge-sync.mjs` | `SPRINTS_NEEDS` |
| `prUpdateNow` (`() => features.watcher.prUpdate`) | `server.mjs` `CTX` | `CTX` | `auto-merge-sync.mjs` | `SPRINTS_NEEDS` |
| `launchNow`, `ownerQuestions`, `poQuestions`, `refreshQuestions` | `server.mjs` `CTX` (exist today) | `CTX` | `auto-merge-sync.mjs` | `SPRINTS_NEEDS` |
| `taskLines()`, `readMergeOrder()`, `hasOwnerQuestions()`, `reportLane()` | `features/pr/routes.mjs`, `features/conductor/merge-order.mjs`, `features/conductor/ask-po.mjs`, `features/fast-lane/fast-lane.mjs` | named exports (exist today) | `auto-merge-sync.mjs` | `KNOWN_USES` of `test/features.test.mjs`: `['pr', 'conductor', 'fast-lane']` for `features/sprints/auto-merge-sync.mjs` |
| the watcher test harness | `features/watcher/watcher-helpers.mjs` | named exports (exist today) | `watcher-auto-merge.test.mjs` | `KNOWN_USES`: `['watcher']` for `features/sprints/watcher-auto-merge.test.mjs`, added in the step that writes the test |
| `sprint-auto-merge.js` | `features/sprints/` | named exports | `sprints.js`, `sprint-share.js` | the `page` list of the `sprints` entry in `features/index.mjs` |

## Breaking changes

None. `runPrAction()`, `prAction()` and `prDetail()` do not change, and `githubRoutes()` only returns one more function. The ledger gets one new field, and the row count test of `routes-sprints.test.mjs` changes from fourteen to fifteen.

## Steps

1. In `apps/dashboard/features/sprints/auto-merge.mjs`, write `mergeCandidates(projects, sprints, repoOf, baseOf)`. First write `sprintOk(s, base)`: the sprint is `active`, has no errors, has `kind === 'long'`, and `sprint/<name>` is not `base`. The candidates are the PRs that the PR list lets through: the plan's Sprint line names a sprint with `sprintOk()`; the run is not live and its status starts with `PR OPEN`; the PR is `OPEN` with a number. Each item has `key`, `repo`, `number`, `url`, `sprint`, `project`, `plan` and `finishDone`. It does not filter on `finishDone`: step 2 gives that reason.
2. In the same file, write `localHold({ finishDone, fast, report, planText, readers })`, which gives a reason or null with no network call: no run report; the finish step is not done and the run is not a fast run; a bullet of `ownerQuestions(planText)` or `poQuestions(planText)`; a `- q<n>:` line under `## Finish` of the report whose result has no GitHub URL. The result is only the text after the last ` | `, because the question text can hold a URL. A result `in the PR body (no ticket)` gives `a PO question is only in the PR: merge it yourself`. `readers` holds the reader functions, so the file has no feature import. It also gives the question URLs of the `q<n>` lines (`questionUrls(report)`).
3. In the same file, write `questionHold({ project, plan, state, reads, limit, lists, urls, since })`. `state` is the `questionsState()` answer, `reads` all tickets of the project from `ticketsToRead()` in their order (a ticket is of this plan when its `slugs` has the plan), `limit` is `QUESTION_TICKETS_MAX`, `lists` is `ctx.questionLists`, and `since` is the least time of a good read (here the file time of the run report). It gives a reason when: a ticket of the plan is not in the first `limit` tickets (`questionsState()` does not read it; the group-wide `full` does not count); an item of this project and plan has the state `open` or `unclear`; a ticket of the plan has no read, a read with an error, or a read older than `since`; a read has `noSubs` or `held` (GitHub gave 404 for the sub-issues, so the questions are not known); or a question URL of the report has no item in `state.items` (compare `url`). A plan with no ticket and no question URL passes.
4. In the same file, write `parsePrView(out, repo)` and `prHold(pr, { sprint, plan, base, boxes, reportAsks })`. The input `out` is one `gh pr view <n> --json number,url,title,body,state,isDraft,isCrossRepository,baseRefName,headRefName,headRefOid,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup`. `parsePrView()` gives null when the text is not JSON, a field is missing or has a wrong type, or `url` is not a PR of `repo`. The order of the reasons in `prHold()`: not open; a fork (`isCrossRepository`); base is not exactly `sprint/<name>`, or equals the project base; head is not exactly `auto/<plan>`, or its commit is not 40 hex characters; `reviewDecision` is `CHANGES_REQUESTED`; the "Needs you" reasons of step 5; a failed check (with its names); a running check; no check with the result `SUCCESS` (`SKIPPED` and `NEUTRAL` do not count); `mergeable` is not `MERGEABLE` (`CONFLICTING` says "conflict", else "GitHub still checks for a conflict"). For a PR that is not a draft also: `mergeStateStatus` is not `CLEAN` or `HAS_HOOKS`. An unknown check state counts as failed, and an empty or null `statusCheckRollup` means no check.
   GitHub lists every run of a check on the commit, also the cancelled and failed ones before a new run (seen on PR #483). So before the check reasons, `newestChecks(rollup)` keeps one entry per check: a `CheckRun` by `workflowName` and `name` with the latest `startedAt`, a `StatusContext` by `context`. When two entries have the same or no time, the worse one stays.
5. In the same file, write `needsYouHold(body, boxes, reportAsks)`. A box of the body with no tick holds (with the count). The section goes from the first visible `## Needs you` line to the next `## ` line; no section holds. With the decision sheet markers, the section must have the line `Needs you: none.` or at least one box (all are ticked at this point). Without the markers, the only text of the section must be `None` or `Needs you: none.`, and `hasOwnerQuestions(report)` must be false; anything else gives `questions with no decision sheet: merge it yourself`.
6. In `apps/dashboard/features/sprints/auto-merge.test.mjs`, write the unit tests of steps 1 to 5. Run them.
7. In `apps/dashboard/server.mjs`, add `prNow: () => features.pr` and `prUpdateNow: () => features.watcher.prUpdate` to `CTX`, next to `launchNow`. In `apps/dashboard/features/pr/routes.mjs`, add `stackHold` to the return object of `githubRoutes()`.
8. In `apps/dashboard/features/sprints/auto-merge-sync.mjs`, write `autoMergeSync(ctx, { dir, load, gone, recheckMs })` with the setting: `isOn(group, name)` (the file `auto-merge/<name>.json` can be read and parsed; every failure gives false), `turnOn()` (temp file and rename) and `drop()` (unlink; a missing file is fine). Check the name with `safeSprintName()` of `./sprints.mjs` before it goes into a path.
9. In the same file, write the route handler `set(req, b)` with the answers of **Contracts**. The base-branch refusal has the text `sprint <name> runs on the base branch: the dashboard never merges into the base branch`. The write is in a `try`: a failure is logged with `redact()` and gives the fixed 500 text. The handler sends no event and no notification, because `addEvents()` and `notifyMac()` throw in a dashboard with no watcher lock; step 11 does it.
10. In the same file, write the record file `auto-merge-prs.json` with load and save as `loadReviews()` and `saveReviews()` (`ctx.fence()`, temp file, rename). A PR record has `sprint`, `project`, `plan`, `url`, `reason`, `at`, `nextAt`, and `readied` or `merged` (times). A broken file stops all automatic merges of the group, and the card says so.
11. In the same file, write `step(group, st, list)`, first part. It needs no `st`, so it also runs when the last active sprint ended. It returns when this dashboard has no watcher lock. It drops the setting of each sprint for which `gone(group, name)` is true. It compares the settings with `reported`: a difference is saved first, then gives one `sprint-auto-merge` event (`on` or `off`) with `ctx.addEvents(ctx.groupChatProj(group), …)` and one Mac notification, with the `canNotify` and `mutedNow` checks of `checkpointStep()` in `features/sprints/routes.mjs`.
12. In the same file, write the second part of `step()`: the choice of the PRs. It returns when `st` is null, when Pause all is on (`ctx.launchNow()?.pause?.reason()`) or when `prsKnown()` is false. It removes a PR record only when the known list says `MERGED` or `CLOSED`; a PR that is not in the list keeps its record. The run report (`<autoRunsDir>/<plan>.md`) and the plan (`<plansDir>/<plan>.md`, else the same file in `doneDir`) are read fresh from disk, through the project of `ctx.allProjects()`; a failed read holds. Then it goes through the candidates whose sprint `isOn()`, in the saved merge order first and then by PR number. For each: `localHold()`, `questionHold()`, and the merge order (an earlier PR of the order that the list does not show as merged or closed). A reason is saved, and no GitHub call is made.
13. In the same file, write the third part of `step()`: the PR read. A PR is read only when `nextAt` is over (`recheckMs`; `RETRY_MS` of `po-review.mjs` after a failed read or merge), and at most 3 PRs per call. Take `holdPrLock(proj, plan)`; null means that another step works on the PR, so skip it in this call. Release it in a `finally`. Inside the lock, `await prUpdateBusy(proj, plan, row, Date.now())` must be false (`row` is the plan of the state). Then read the PR with step 4 through `ctx.gh()`. A failed read holds with `cannot read the PR`; there is no fallback to `prDetail()`. Then read the author with `gh api repos/<repo>/pulls/<n> --jq .author_association`; a value that is not in `MEMBER_ASSOCIATIONS` of `core/groups.mjs`, or a failed read, holds. Then `prHold()`.
14. In the same file, write the draft rule. Write `mayAct(group, name, proj)` with no `await` in it: `isOn()`, `sprintOk()` on a fresh `load(group)` and the project base, Pause all is off, `ctx.fence()`. A draft with no hold and no `readied`: when `mayAct()` is true, save `readied` first, then run `gh pr ready <n>` through `ctx.gh()` and `ctx.refreshPrList(proj)`, and wait for the next read. A draft with `readied`: the reason is `it is a draft again: mark it ready or merge it yourself`. When `gh pr ready` fails, `readied` stays and the reason is `could not mark it ready: mark it ready yourself`. The command never runs a second time for the PR. When a later read shows that the PR is ready, the merge goes on.
15. In the same file, write the merge. It is allowed only for a PR that is not a draft and has no hold. The order: (1) `await ctx.prNow().stackHold(proj, number, head)`, a text holds; (2) `await ctx.refreshQuestions(proj, t)` for each ticket of the plan, then `localHold()` and `questionHold()` again on fresh data, with `since` set to the time directly before these reads; (3) a second read of the PR, whose `prHold()` is null and whose head commit is the same; (4) `mayAct()`, with no `await` from here to the call; (5) `ctx.gh(proj, ['api', '-X', 'POST', 'repos/<repo>/merges', '--input', '-'], JSON.stringify({ base: 'sprint/<name>', head, commit_message }))`. At most one merge per repo per call.
16. In the same file, write the end of the merge. A success saves `merged`, adds the event `merged` and calls `ctx.refreshPrList(proj)`. The watcher then handles the merged PR as a merge on GitHub (the pull, the stacked PRs), because no `buttonMerged` mark is set. A PR with `merged` that is still open is never merged again; its reason is `merged, GitHub has not closed the PR yet`. A failure saves the redacted reason and adds the event `failed` once per text. After a lost answer the next read decides: the PR is merged, or all checks run again and the same call is safe to repeat (same commit, same branch; GitHub answers 204 when nothing is left to merge).
17. In the same file, write `tick(group, st, list)`: `step()` in a `try`, a lost watcher lock is thrown again, and each other error is logged once per text (the pattern of `sprintTick()`). Write `viewOf(group, s)` for the `autoMerge` field.
18. In `apps/dashboard/features/sprints/auto-merge-sync.test.mjs`, write the tests of steps 8 to 17 with a fake context. Run them.
19. In `apps/dashboard/features/sprints/routes.mjs`: add the context keys, build the part after `reviews` (`recheckMs` is `envMs('DASH_AUTO_MERGE_RECHECK_MS', 60000)`), add the row (its handler passes `req` and `b`), call `tick()` in `sprintTick()` after the `if (st)` block and before `checkpointStep()`, also with a null `st`, add `autoMerge` to `sprintsState()`, and call `drop()` in `sprintPropose()` after all checks and directly before the file is written (a failure gives 500 with the fixed text and writes no proposal), so a new sprint never gets the setting of an old one with the same name (an active sprint cannot be proposed again). Correct the row count in the comments. A test needs this file below 800 lines and it has 784 (`wc -l`), so all logic stays in the new file.
20. Change `apps/dashboard/features/sprints/routes-sprints.test.mjs` (fifteen rows, the new source in the context key scan, the fake keys) and add the `auto-merge-sync.mjs` pair to `KNOWN_USES` in `apps/dashboard/test/features.test.mjs`. Run both files.
21. In `apps/dashboard/features/conductor/event-pr.mjs`, write `autoMergeText(p, x)` for the four results, and add its case to `eventLine()` in `apps/dashboard/features/conductor/conductor.mjs`. In `introText()`, add to the sentence "You never merge": the owner can set for one sprint that the dashboard merges its PRs into the sprint branch; you cannot change that setting, and you never ask a lead or a run to change it. The addition has at most 220 characters. Add the tests to `conductor-pure-conductor.test.mjs` and run it. It checks that the intro is below 17,850 characters: when it is not, make the new sentence shorter, and do not raise the limit.
22. In `apps/dashboard/features/sprints/sprint-auto-merge.js`, write `autoMergeHtml(s, ctx)`: a checkbox with the label `Merge ready PRs into sprint/<name>`, and below it one line per waiting PR (`#13 waits for you: <reason>`, the number is a link). For a live sprint on the base branch: no checkbox, only the dim text `Automatic merge: not possible, this sprint works on the base branch`. For a sprint with a branch and file errors: the text `Automatic merge: stopped, the sprint file has errors`, and the checkbox only when the setting is on, so the owner can switch it off. Nothing for a proposed, merging or ended sprint. All texts go through `ctx.esc()` and `ctx.escA()`.
23. In the same file, write `bindAutoMerge(body, group, ctx)`. Switching on asks first with `confirm()`: `Let the dashboard merge the PRs of sprint <name> into sprint/<name>? It merges only with green checks, no conflict and no open question. The PR to the base branch stays with you.` A cancel puts the box back. Then the POST, an `alert()` on an error, and `renderChecklist(true)`. Switching off asks nothing.
24. Call both functions from `sprints.js` (in the footer, after `sprintEnginesHtml(s)`) and from `bindSprintBox()` in `sprint-share.js`. Add the file to the `page` list in `apps/dashboard/features/index.mjs` and the row style to `sprints.css`, with the look of the engine row. Add the page tests to `dashboard-page-sprints-b.test.mjs` and run them.
25. Write `apps/dashboard/features/sprints/watcher-auto-merge.test.mjs` with the harness of `watcher-po-review.test.mjs`, and add its `KNOWN_USES` pair `['watcher']`. Run it and `apps/dashboard/test/features.test.mjs`.
26. In `docs/plans-dashboard.md`, write the section "The merge setting of a sprint" after "PO review handoff": who sets it, the conditions, the draft rule, what stays with the owner, why a sprint on the base branch cannot use it, and the protection as it is (no `dash` command, the `Origin` check, no owner login). Add the event where the sprint events are listed, and `DASH_AUTO_MERGE_RECHECK_MS` to the environment table.
27. In `apps/dashboard/AGENTS.md`, add one rule: **Only the sprint merge step merges a PR by itself.** It merges only into `sprint/<name>` after `prHold()` on a fresh read, and no `dash` command changes the setting. It names the branch in the merge call (`POST /repos/<repo>/merges`), never `gh pr merge`. Example: `step()` in `features/sprints/auto-merge-sync.mjs`.
28. Write `changelog.d/20261224-sprint-auto-merge.yaml` with `/changelog-entry` (audience `both`: `changelog.d/README.md` asks for it for a new control; the `customer` text says in plain words what the owner can now switch on, and what stays by hand).
29. In the run report, list under Open items: `npm run restart` after the merge, that `prDetail()` in `features/pr/routes.mjs` counts old runs of a check and skipped checks in the PR tab (a sibling, not changed here), and that `sprints.js` (807 lines) and `conductor.mjs` (803 lines) were over 800 lines before this change and need their own split.

## Tests

### Unit tests

`auto-merge.test.mjs`:

- A PR of an active sprint with a branch is a candidate. The same PR is not one when the sprint is paused, ended, has errors or is on the base branch, when the run is live, or when the PR is merged.
- `prHold()` gives null for the good PR. One case per reason of step 4 changes one field and gives exactly that reason. Two of the cases are a base of `main` and a base of another sprint.
- `prHold()` with zero checks, or only skipped and neutral ones, holds; with one `SUCCESS` it does not. An unknown check state holds. A null list says "no check".
- `newestChecks()`: old failure and new success pass; old cancelled and new success pass; old success and new failure hold; old success and new running hold; equal times keep the worse one.
- `parsePrView()` gives null for text that is not JSON, for each missing field, and for the URL of another repo.
- `needsYouHold()`: `Needs you: none.` and `None` pass; all boxes ticked with the sheet markers pass; an open box, no section, a plain-text question with no markers, a sheet section with neither a box nor the "none" line, and a heading only inside a comment or a code fence hold.
- `localHold()`: one case per reason, a fast run with no finish step passes, a `q<n>` line with no ticket gives the "merge it yourself" text, and a URL in the question text does not hide the result `failed (…)`.
- `questionHold()`: open, unclear, answered, a missing read, a failed read, a read older than `since`, `noSubs`, `held`, a question URL with no item, a ticket after the first `QUESTION_TICKETS_MAX`, a full other project (no hold), and a plan with no ticket.

`auto-merge-sync.test.mjs` (fake context, no network):

- With no setting file, and with a broken one, the step makes no PR read, no `ready` and no `merge`.
- The route: 200 on and off, 400, 403 with no `Origin`, 404, 409 for a proposed sprint, 409 for a sprint on the base branch with the text of step 9; `on: false` works for an ended sprint. It works with a `fence` that throws. A write that fails gives 500 with the fixed text, with no path in the answer.
- The step reports a changed setting with one event and one notification, and only once, also after a restart.
- A ready draft: the first call sends only `pr ready`; a call after `recheckMs` sends one `POST …/merges` whose `base` is `sprint/<name>` and whose `head` is the commit of the fresh read. No call ever has `pr merge`, `--admin` or a base other than `sprint/<name>`.
- No merge when, between the two reads, the head changes, the base changes to `main`, a check turns red or a box loses its tick.
- No merge when, during the second read, the setting goes off, the sprint is paused or ended, its file gets an error, Pause all goes on or the watcher lock is lost. The same cases during the first read of a draft send no `pr ready`.
- A question that is added after the cached ticket read holds the merge; a failed fresh ticket read holds too.
- An author with no write access, or an author read that fails, holds.
- When the PR moves to `main` after the second read, the call still names `sprint/<name>`.
- `stackHold()` with a text holds the merge.
- A draft that the owner put back is not marked ready again, also when the answer of the first `pr ready` was lost.
- A failed or old PR list removes no record.
- A failed PR read, a PR from a fork, a busy plan, a held PR lock, Pause all, a lost watcher lock and a broken record file: no `ready` and no `merge`.
- Two ready PRs of one repo: one merge per call, in the saved merge order; an open earlier PR of the order holds the later one.
- A failed merge gives one event, waits `RETRY_MS`, and is not sent again when the next read says `MERGED`. A merge with a good answer is not sent again while the PR is still open.
- The PR `sprint/<name>` → `main` is never read or merged.
- The setting of a sprint that is over is removed, also with a null `st`. A new proposal with the same name starts with off, and a failed `drop()` writes no proposal.

`conductor-pure-conductor.test.mjs`: the four event lines; the intro has the new sentence and stays below its size limit; no file in `apps/dashboard/bin/` and no text of `introText()` names `/api/sprint/auto-merge`.

`dashboard-page-sprints-b.test.mjs`: the box is off with no setting and on with it; the waiting line with its link and escaped text; the text with no box for a sprint on the base branch; the text for a sprint with file errors, with the box only when the setting is on; no box for a proposed or merging sprint; a cancelled confirm sends no POST.

### End-to-end tests

`watcher-auto-merge.test.mjs` (a real server, the fake `gh`, asked ticks):

- With the setting off, a ready PR gets no `pr ready` and no merge call.
- `POST /api/sprint/auto-merge` with an `Origin` header switches it on, `GET /api/ledger` shows `autoMerge.on: true`, and later ticks send `pr ready` and then the `POST …/merges` with `base: sprint/<name>`. The event line of the setting and of the merge are in the event log.
- The same POST with no `Origin` gives 403, with another site as `Origin` it is refused, and the setting stays off. A bad body gives 400, an unknown sprint 404, a sprint on the base branch 409.
- A PR whose base is `main` stays open with the setting on.
- A PR with one open box stays open, and the ledger shows the reason.

### Harness constraints

- The fake `gh` answers `pr view`, `pr ready`, compare and `POST …/merges` only through the `extra-gh.cjs` module of the test, so the test writes one that keeps the draft state.
- The 60 s wait between the reads cannot run in real time: the server test sets `DASH_AUTO_MERGE_RECHECK_MS` to 0, and the unit tests pass `recheckMs`.
- That GitHub shows the PR as merged after `POST …/merges` cannot be tested here (GitHub documents it for a commit that reaches the base branch). The run report lists it under Open items: before the setting is used for real work, the owner tries it with one small PR of a throwaway sprint and checks that GitHub shows the PR as merged and gives its merge commit (`stackHold()` needs that for stacked PRs). When GitHub leaves the PR open, nothing is merged twice; the card says so.
- The real order of GitHub's checks after `gh pr ready` cannot be tested here. The rule "no running check" and the second read cover it.
- The Mac notification is checked only in the unit test with a fake `notifyMac`.

### AI output

None.

## Browser test

- Routes: the checklist view with the sprint cards of a test dashboard (start: `DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 DASH_CLAUDE_DIR=<tmp>/claude node apps/dashboard/server.mjs`; the variable `DASH_PORT` comes first, because the allow rule of the run needs it).
- Siblings: the engine selects and the Pause, End and ✎ Edit buttons of the same card must work as before.
- Same in every place:

| Sprint | The box | After a click |
| --- | --- | --- |
| Active, with a branch | shown, off | confirm, then on; it stays on after a reload |
| Paused, with a branch | shown | can be switched off and on |
| Active, on the base branch | no box, the dim text | nothing to click |
| Active, with a branch and a file error, setting on | the error text and the box | can be switched off |
| Proposed | nothing | nothing to click |
| Ended, merging back | nothing | nothing to click |

- Live update: switch it on in one tab; a second tab shows it after its next state tick.
- Widths: 1440 px and 390 px with touch.
- Account and data: no login. Made-up group `acme` with six sprint files, one for each row of the table, and one waiting PR record with a long reason.
- What to compare: the old app on http://127.0.0.1:4899 against the new code. Only the new row in the card footer differs.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/auto-merge.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/auto-merge-sync.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/watcher-auto-merge.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/routes-sprints.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/sprints/dashboard-page-sprints-b.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/features.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
