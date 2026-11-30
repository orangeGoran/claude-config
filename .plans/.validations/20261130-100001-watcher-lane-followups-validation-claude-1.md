**Validation round:** 1

## Plan validation: 20261130-100001-watcher-lane-followups.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Edge case / wrong data] A merged run whose plan is not yet on the local base branch still counts as an active run, so the next plan of a chain is held with a wrong reason. — Evidence: `skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:346-354` (shipped = `.plans/done/<slug>.md` tracked on the local `BASE` ref), `:372-377` (`runState()`: a worktree or own branch commits = `in-flight` when not shipped), `:414-430` (`heldByRun` takes every `in-flight` run), `:472-479` (`blockedByActiveRun`); `docs/plans-dashboard.md:400` ("It never pulls the dashboard's own repo" and "Worktrees stay after a merge until you click Clean up run"). — Why it breaks: a `Waits for: <project> plan <X> merged` plan nearly always shares `server.mjs` / `app.js` with X (that is why it is chained). When X merges on GitHub, the condition is met, but in this repo the main checkout is never pulled by the watcher, and X's worktree stays. plan-lanes then reads X as `in-flight`, so `laneHold()` holds the next plan with "shares files with X", although X is merged. The same happens in any project where the pull fails or the checkout is not on the base branch, and with squash merges `git cherry` (`:363-368`) gives no "shipped" evidence either. The chain this plan names in its Goal (230104 → this plan → 100002 → 100003 → 100004, all in claude-config) never auto-starts until the owner pulls, and the event, notification and `⏳ held` title say a run holds the files. The Goal ("It starts the plan on the first tick after the files are free") and the docs bullet of Step 16 would be wrong for this case. — Fix: choose and write down one rule. Recommended: in `laneHold()` (or in the server before it), drop a `blockedByActiveRun` entry whose slug is named by one of this plan's own met `plan … merged` conditions (the watcher has just seen its PR merged, so its files are on the remote base). Add a unit test for it and an end-to-end case (`Waits for: web31 plan alpha merged`, lanes fake with `blockedByActiveRun: [{ slug: 'alpha', … }]` → starts). If you keep the hold instead, say so in D1, in the docs bullet of Step 16 ("a merged plan holds its files until you pull the main checkout"), and in the `auto-launch-held` reason text.

- [Breaking change not listed] A lane checker written from the dashboard's own "fix" prompt has no `plans[]` array, so D6 holds every met plan of that project forever. — Evidence: `apps/dashboard/server.mjs:270` ("the dashboard reads the fields listed in it"), `:282-287` (the prompt asks only for `schedulableCount`, `laneCount`, `maxParallel`, `recommendedBatch`, `lanes`, `inFlight`); plan D5/D6 and Step 2 (`!Array.isArray(lanes.plans)` → `lane check failed: no plans list`); `skills/bootstrap-project/references/contracts.md:58-65` (same minimal list). — Why it breaks: `/api/lanes-fix` (`server.mjs:4173-4178`) makes Claude write a project-specific `plan-lanes.mjs` that follows that list. D5's reason ("plan-lanes is part of the core template") is not true for such a project: `hasLanes` is true, the output has no `plans`, and the plan never auto-starts again (one notification, then silence). The plan's Breaking changes section does not list this, and the Affected files say the usage text is not changed. — Fix: in Step 4 (or a new step), add `plans: [{ slug, hardFiles: [string], blockedByActiveRun: [{ slug, files }] }]` to `lanesFixPrompt()` (it says the dashboard reads the listed fields), list `lanesFixPrompt()` in Affected files and Breaking changes, and name the case in the docs bullet of Step 16 ("a lane checker without `plans[]` holds the plan: add the fields or remove the checker"). Alternatively treat "no plans list" as D5 (start as today) and say why.

### Non-blocking concerns

- [Edge case] The hold entry is deleted whenever `canAutoLaunch()` is false, also at the 4-run limit (`apps/dashboard/watch.mjs:116` `running < limit`; plan Step 6 last sentence). A plan that alternates between "limit reached" and "held" gives a new `auto-launch-held` event and a new notification each time it comes back, which D7 wants to avoid. — Suggest: keep `next.held[slug]` when the only failed check is the limit, or delete it only when the waits are not all met / the plan started / left the folder.
- [Edge case] The `continue` paths between the lane check and `laneHold()` (`pipelineLive()` true, busy chat, changed Waits for text, parked, worktree or report exists; `server.mjs:2665-2677`) keep an old `held` entry, so the page shows `⏳ held` with a files reason while the real reason is the chat or the park. — Suggest: delete `next.held[p.slug]` on those paths, or compute the hold before them.
- [Data hygiene] The `lane check failed:` reason comes from `runLanes()` `String(err)` (`server.mjs:267`), which is "Command failed: <node path> <repo path>/.claude/scripts/plan-lanes.mjs --json …". The first 120 characters are mostly the command line, not the cause, and the text is not passed through `redact()` like `auto-launch-failed` (`server.mjs:2621`). — Suggest: `redact()` it and prefer the last stderr line (or `err.killed` → "timeout"); the test can assert that the reason contains `lanes broke`.
- [Edge case] `lanesNow` is read once per project per tick, before the first candidate launches (Step 6). The plan covers the gap with `startedNow` and `pending` (D4); say in the Harness constraints that the second candidate's `blockedByActiveRun` is from before this tick's launches on purpose.
- [Edge case] D12 `waitHold` on a server without the lock uses `launchedNow`, which that server reads only once at start (`server.mjs:2773-2776`). A plan started after that start can show `⏳ held` there until the hold entry goes from `watch.json` on the next tick of the lock holder. Low impact; mention it or also check `p.run || p.live` server-side.
- [Browser test] The setup does not say how `acme-web` gets a real `plan-lanes.mjs` (the ⚡ drawer needs `sharesWithWaiting`, `waiting` and `waitingCount` from it). — Suggest: "render the template with the bootstrap test helper, or copy `.claude/scripts/plan-lanes.mjs` with a CONFIG that lists `src/`".
- [Docs] `docs/roadmap.md:31` still says 2a and 2b are "planned" and does not name this plan. Not this plan's job, but the parent plan phase 2 entry (`.plans/20261123-100855-orchestrator-parent.md:95`) should get this plan's file name in the same change, as the 2b entry has (`:94`).
- [Measurement] D3 says most ticks have no candidate and plan-lanes runs `git diff` per active branch (30 s timeout). True by reading (`server.mjs:264-269`, `plan-lanes.mjs:419-421`); no measured run time is given. A slow plan-lanes in one project delays the watcher for all later projects in that tick (`watchTick()` loops serially, `server.mjs:2744-2747`). Fine to accept; say so.

### Edge cases the plan should address

- A chain plan whose predecessor is merged on GitHub but not pulled, or squash-merged, while its worktree still exists — see blocking item 1.
- A project whose lane checker came from `lanesFixPrompt()` and has no `plans[]` — see blocking item 2.
- The 4-run limit and a hold that alternate on one plan — repeated notifications.
- A plan held, then the owner parks it or a chat starts — the stale `⏳ held` chip.
- A plan-lanes error text that changes each tick (for example, a time or a temp path in stderr) — D7 would notify each tick; cut it to a stable short reason.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`canAutoLaunch` `watch.mjs:110`; `waitStatus` `server.mjs:2231`; `loadWatch` blank `:2241`; `next.met` cleanup `:2627`; step 5 `:2628-2657`; step 6 `:2660-2692`; `manualNew` `:2679-2683`; notification loop `:2699-2709`; `planWaits` `:2782-2788` and its one call `:594`; `runLanes` `:264-269`; `hasLanes` `:212`; plan-lanes `waitStateOf` `:255-272`, `blockedByActiveRun` `:472-479`, `hardFiles` `:454`, `sharesWithWaiting` `:588-590`, `waiting` `:602`; `laneRowHtml` `app.js:3935`, `laneCardHtml` `:3959`, `renderLanes` `:3982`, `autoChips` `:365`; `eventLine` on `origin/auto/20261129-172837-conductor-chat-and-events:apps/dashboard/conductor.mjs`; `git log -S blockedByActiveRun` and `-S "hardFiles: hard"` both reach `d45937b`)
- [x] Reference implementation mirrored, deviations justified (`laneHold()` separate from `canAutoLaunch()` with a reason; `next.errors` dedupe pattern; "In flight" `<details>`)
- [ ] Breaking changes for changed symbols listed (consumer search done) — `lanesFixPrompt()` / custom lane checkers missing (blocking item 2)
- [x] Wiring & registration matches the code (the `./watch.mjs` import line `server.mjs:40`; events through `addEvents()`; `eventLine()` cases)
- [x] Scope stays inside the goal; no open decision is taken silently (matches parent plan phase 2 "Watcher follow-ups", `orchestrator-parent.md:95`; roadmap has no open repo-level decision, `docs/roadmap.md:45`)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — no new endpoint; `/api/state` access unchanged
- [x] Restart after dashboard changes respected (Open items line in Hard rules)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up `api31`, `web31`, `acme-*`, `ana-plan`)
- [x] Global rules affect every project respected (template change is backward-compatible; no root CLAUDE.md change)
- [x] Never stop processes by name respected (harness `stop()` on own child, `watcher.test.mjs:113`)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the plan writes the `watch.json` and plan-lanes JSON fields into `contracts.md`)
- [x] "How to verify" commands are real and can fail (`npm test` in `package.json:8`; `changelog-validate.mjs` exists in `.claude/scripts/`; `conductor.test.mjs` exists on the PR #21 branch, which merges first)

```
Update the plan at .plans/20261130-100001-watcher-lane-followups.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Decide and write down what happens when the active run that holds the files is the plan named in one of this plan's own met "plan … merged" conditions (merged on GitHub, but the main checkout is not pulled or the merge was a squash, and its worktree still exists, so plan-lanes reads it as in-flight). Recommended: laneHold() (or the server before it) drops a blockedByActiveRun entry whose slug a met "plan … merged" condition of the plan names; add a unit test and an end-to-end test (Waits for: web31 plan alpha merged, lanes fake with blockedByActiveRun alpha → the plan starts). If you keep the hold, say so in D1, in the Step 16 docs bullet ("a merged plan holds its files until you pull the main checkout") and in the hold reason. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:346-354, :372-377, :414-430, :472-479; docs/plans-dashboard.md:400)
2. Handle lane checkers that have no plans[] array: add plans: [{ slug, hardFiles, blockedByActiveRun: [{ slug, files }] }] to the field list of lanesFixPrompt() in apps/dashboard/server.mjs, list lanesFixPrompt() in Affected files and Breaking changes, and name the case in the Step 16 docs bullet; or treat "no plans list" as D5 (start as today) and give the reason. (evidence: apps/dashboard/server.mjs:270, :282-287, :4173-4178; skills/bootstrap-project/references/contracts.md:58-65)

SHOULD FIX:
1. Keep next.held[slug] when canAutoLaunch() fails only because of the 4-run limit, so a hold that comes back after the limit does not notify again (D7). (evidence: apps/dashboard/watch.mjs:116; plan Step 6 last sentence)
2. Delete next.held[p.slug] on the continue paths between the lane check and laneHold() (pipelineLive true, busy chat, changed lines, parked, worktree/report), or compute the hold before them, so ⏳ held does not show a stale files reason. (evidence: apps/dashboard/server.mjs:2665-2677)
3. Pass the lane-check error through redact() and use a short stable cause (the last stderr line, or "timeout"), not the first 120 characters of String(err), which is the command line. Assert in the test that the reason contains "lanes broke". (evidence: apps/dashboard/server.mjs:267, :2621)
4. In the Browser test, say how acme-web gets a real plan-lanes.mjs for the ⚡ drawer.
5. In Harness constraints, say that lanesNow is read once per tick before the first launch, and that startedNow and pending (D4) cover the later candidates.
6. Add this plan's file name to the "Watcher follow-ups" entry of the parent plan in the same change, as the 2b entry has. (evidence: .plans/20261123-100855-orchestrator-parent.md:94-95)

ADD THESE EDGE CASES:
- A chain plan whose predecessor merged on GitHub but is not pulled (or squash-merged) while its worktree exists.
- A project whose lane checker has no plans[] (written from the dashboard's fix prompt).
- The 4-run limit and a hold that alternate on one plan.
- A held plan that the owner parks, or whose chat starts.
- A lane-check error text that changes each tick.

Do not change anything the validation did not flag.
```
