**Validation round:** 2

## Plan validation: 20261215-132221-watcher-start-after-push.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-1 fixes are in, and the plan matches the source. No other existing test starts a met Waits-for plan in a repo where `origin/<base>` exists but does not have the plan file; the three tests that do (apo8, web13, pu-autostart) are the ones the plan already changes. The new tests fail without the fix, and the harness can run them. Six non-blocking items remain. The most important is the Browser test setup: it does not say to use a throwaway HOME, so as written it would register a made-up repo in the owner's real registry.

### Blocking issues

None.

### Non-blocking concerns

- [Safety / Browser test] The Browser test section does not say to start the test dashboard with a throwaway HOME. It also compares against "the old app on http://127.0.0.1:4899", which is the real dashboard. That dashboard can show the made-up repo only when the repo is in the owner's real `~/.claude/pipeline-projects.json`, and the real watcher would then tick it. — plan lines 141–142; `DASH_PORT=* node apps/dashboard/server.mjs*` is the allow rule in `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:81`). — Fix: start the test dashboard as `DASH_PORT=<free port> HOME=<throwaway> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`. Put `DASH_PORT=` first so the allow rule matches. Register the made-up repo only under that HOME. For the "before" view, use a second test dashboard from a checkout of `main` on the same throwaway HOME, or compare with the text that `slotReason()` gives today. Do not use the real dashboard on port 4899.
- [Docs] Step 10 does not update the Sprints paragraph. It still says `dash launch` refuses a plan whose sprint is proposed, ended, missing or active with errors. After step 6 that is true only for a plan with no `Waits for:` line. A met plan is checked only with `sprintPaused()` and `sprintBaseHold()`. — `docs/plans-dashboard.md:1062` — Add a step 10 (f) for that paragraph, and list it under Affected files.
- [Edge case / retry loop] The retry has no limit. The launcher checks `git -C "$REPO" cat-file -e "$BASE_REF:.plans/$plan_base"` (`auto-pipeline.sh:1598`, with `REPO` = the project root, line 55). In step 3, `git ls-tree origin/<base> -- .plans/<file>` takes its path relative to the working folder, not to the repo top. Example: the project root is a subfolder of a git repo. Then the watcher sees the file, the launcher does not, and every tick runs the launcher again and sends one more "did not start … starts again after the push" notification, with no end. — Fix: use `git ls-tree --full-tree --name-only origin/<base> -- .plans/<file>` in `pushCheck()`, so it reads the same path as the launcher. You can also retry only once per origin tip SHA.
- [Edge case / plansDir] For a project whose `plansDir` is not `<root>/.plans`, `pushCheck()` reads `.plans/<file>`, which is never on origin. So the plan shows `waits for the push to origin/<base>` for ever, even after a push. Today, the launcher prints `SKIP: plan not found` (`auto-pipeline.sh:1583`) and the plan fails once. — In `pushCheck()`, return null when `path.resolve(proj.plansDir) !== path.join(proj.root, '.plans')`, or name this case in the docs.
- [Tests / apo8] Line 403 of the apo8 test is `await settle(() => argsOf(r.root).length, 'the start of the plan that is not on origin')`. After the change nothing starts in `r.root`, so this wait runs until its timeout. — `features/conductor/watcher-ask-po.test.mjs:403-407` — Step 7 should say: replace that settle with a settle on `watchJson('apo8')?.pushWaits?.loc`, then run `ticks(3)` and `quiet()`, then assert that `argsOf(r.root)` is `[]`. The `met` plan (`Base: nope`) is on origin (`r.push('met')`), so `pushCheck()` does not hold it, and the empty `argsOf` still proves that the poCheck hold works.
- [Tests / notification assert] The fake notifier writes all its arguments on one line (`echo "$*"`, `watcher-helpers.mjs:230`), and the open link comes after `-message`. So a log line never "ends with `starts again after the push`". — Assert as the existing test does (`watcher-waits.test.mjs:112`): `l.includes('-message SKIP: plan not on origin/main: .plans/again.md — push it first — starts again after the push')`.
- [Tests / cleanup] The new `watcher-dash-launch.test.mjs` test sets `setLoad(HIGH)` on the shared main server. Its `finally` must call `resetGate()`, as the go-rel test does (`watcher-hold.test.mjs:180`). If it does not, the closed gate holds the tests that come after it in the file. Also give the repos of the second watcher-waits test and of the dash-launch test their own names (the plan names only `ps1-api` / `ps1-web`).
- [Steps] Step 6 holds about six separate edits (an import, the met check, the sprint rules, the 409 after the push, the 200 body, and the doc comment). To keep each step at 2–5 minutes, split it into 6a–6c.

### Edge cases the plan should address

- The project root is a subfolder of a git repo, so `ls-tree` and the launcher's `cat-file` read different paths. This gives an endless retry with one notification per tick (see above).
- A project with a custom `plansDir`. This gives a push hold that never ends (see above).
- `dash launch` runs on a met plan in the same tick in which the watcher starts it. `launchGo()` then gets 409 `started this plan before (pending)`. The test avoids this with `setLoad(HIGH)`. The conductor can meet it in real use, and that answer is correct, so naming it in the docs is enough.

### What I verified

- `watchProject()` (`features/watcher/watcher.mjs`): the `next` copy (line 22). Step 4: the failed branch (176–178), and the `pending` filter (172) that lets a retry happen only once per start. Step 5: the `launched` skip (208). Step 6: `goCheck`, `poCheck` (256–271, with the `ls-tree` exit-code rule), `mergeCheck` (274–279), the Waits-for branch of `notNow()` (300–306), the loop with `canAutoLaunch`, `firstBlocker` and `break` (319–358), and the start lock (334–355). Step 7: `note(…, 'did not start', e.output)` (368). `once`, `gitRaw`, `gitIn`, `pipelineBase` and `launchNow` are in the destructured context (line 18).
- `gitRaw` is async and gives `{ ok, code, out, err }` (`server.mjs:417-421`). `pipelineBase()` reads `BASE_BRANCH="…"` and falls back to `main` (`server.mjs:427-433`). This is the same value as the launcher's `BASE_REF="origin/$BASE_BRANCH"` (`auto-pipeline.sh:1566`). `once()` is in `watcher-conditions.mjs:25`, and the fetch key `'fetch ' + root + ' ' + base` is the same as in `watcher-conditions.mjs:58,135` and `watcher.mjs:201`.
- `runLauncher()` (`features/launch/routes.mjs:64-94`) saves the whole SKIP line as `output`, matched with `skipNames()`. `again.md` is a whole word of the test's SKIP line. `launches` is exported (line 731). `SKIP: plan not found` does not start with `SKIP: plan not on `. The launcher text is the same in `.claude/scripts/auto-pipeline.sh:1599` and in the template (`skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1609`).
- `canAutoLaunch()` refuses while `plan.launch != null` (`core/watch.mjs:210`). In the retry tick the row still has the failed launch, so the new start comes at the next tick, as the test expects. `sameConditions` is exported (`core/watch.mjs:221`). `routes.mjs` already imports `parseWaitsFor` from there (line 5).
- `conductorLaunch()` (`features/conductor/routes.mjs:646-691`): the Waits-for refusal (657), `sprintHold` (662), the `launched` refusal (667), the push and `waitsPush` (676–683), and the go record (688). `sprintPaused`, `sprintBaseHold`, `goBlob` and `loadWatch` are local, or in `CONDUCTOR_NEEDS`. The file is 742 lines, so it stays under 800 after step 6. `eventLine()` handles `auto-launch-failed` by `slug` and `output` only (`conductor.mjs:178`). The conductor intro says "push and launch each plan whose lead report says READY" (`conductor.mjs:460`), so with no intro change the conductor will run `dash launch` on met plans.
- `loadWatch()` blank (`watcher-notify.mjs:19-20`). `listPlans()` reads `w` (`routes/project-runs.mjs:166`) and has `sprintMergeWait` (231). `slotReason()` order (`page/js/slot-wait.js:38-52`). The harnesses of `slot-wait.test.mjs` and `routes-project-runs.test.mjs` can give the new fields. No test checks the exact key set of a watch.json or of a plan row.
- Breaking-change consumers: cj10 (`watcher-contracts-jump.test.mjs:200-218`, PR #41 OPEN, so not met: stays 409), gp6 (`watcher-dash-push.test.mjs:181-191`, `setPrs('gp6', [])`, so not met: stays 409), go2 `waits` (`watcher-dash-launch.test.mjs:34,57`, not met: stays 409), and the existing non-retry test (`watcher-waits.test.mjs:101-117`, whose SKIP text is not `SKIP: plan not on `).
- The search for other tests that the push hold would hold. I listed every test file with a `Waits for` plan (`planText([`, `sprintPlanText(<var>`, `poPlan(…waits…)`, `**Waits for**:`, `metWorld(`). Then I checked how each test builds its repo. Repos with an existing origin ref (`goRepo`, `pushRepo`, `prWorld`, `subWorld`, `poRepo`, inline `--bare`):
  - Hit, and already in the plan: apo8 `loc` (`watcher-ask-po.test.mjs:381-411`), web13 `sub-wait` (`watcher-watcher.test.mjs:96-139`, the plans are never committed, line 116), pu-autostart `pr-h` (`watcher-pr-update-a.test.mjs:652-675`, `prWorld()` commits only README and the package files, `watcher-helpers.mjs:437`).
  - Not hit: apo7 (pushes `met` before the first tick), cj10 / gp6 / go2 / go6 (Waits for not met), cj3 and the contracts-jump test at line 576 (never met), the go plans of goRepo / pushRepo (the check skips them), `watcher-tickets.test.mjs:140` and `watcher-ledger.test.mjs:6-10` (an `https://github.com/example/…` remote that is never fetched, so there is no origin ref and `ls-tree` fails, so no hold), and every other met plan (`makeRepo()` with no git: watcher-waits, watcher-hold, watcher-sprints 4–46, watcher-dash-push gp21, watcher-quota, watcher-tick, watcher-launch-queue, watcher-chat, insights-more).
  - Result: no fourth test is hit.
- The new tests fail without the fix. Test 1 fails without steps 3–4: today `poCheck()` treats a path that is not on origin as "no questions" (line 268), so the plan starts at once. The retry test fails without step 2 (one call, and the state stays `failed`). The dash-launch cases fail without step 6 (the 409 at line 657). The unit tests fail without step 5.
- The harness can do what the tests need. `makeRepo({ script })` takes a custom launcher. `git()` has a made-up identity (`GIT_ENV`). A second clone with a push is the go8 pattern (`watcher-dash-launch.test.mjs:152-158`). `setLoad(HIGH)` closes the gate before the start, while the wait-met check in step 5 still runs. The failed-record injection is the go2 pattern (lines 47–52). `writeSprint()` writes a paused sprint.
- Allow rules: `Bash(node .claude/scripts/check-slot.mjs *)` is in `.claude/settings.json:38` and in `RUN_EXTRA_ALLOW`. No deny rule matches. The test-line rule is respected: every verify command goes through `check-slot.mjs`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (the changed endpoint keeps its 403/404/400 cases in go2; the new cases cover 200 and 409)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (the files are fine; the Browser test setup can write to the owner's real registry, see above)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (the Sprints paragraph at `docs/plans-dashboard.md:1062` is not updated)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261215-132221-watcher-start-after-push.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Browser test: start the test dashboard with a throwaway HOME (`DASH_PORT=<free port> HOME=<throwaway> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`, with DASH_PORT first so the allow rule matches). Register the made-up repo only there. Compare with a second test dashboard from main on the same throwaway HOME, or with today's slotReason() text, never with the real dashboard on port 4899 (evidence: plan lines 141-142; .claude/scripts/auto-pipeline.sh:81).
2. Step 10: add (f). In the Sprints paragraph, say that `dash launch` checks only the paused sprint and the Sprint and Base lines for a met Waits-for plan, and that the proposed/ended/missing/"everything else waits" refusals are for plans with no Waits for line. List it under Affected files (evidence: docs/plans-dashboard.md:1062).
3. Step 3: use `git ls-tree --full-tree --name-only origin/<base> -- .plans/<file>`, so pushCheck() reads the same path as the launcher's `cat-file -e "$BASE_REF:.plans/$plan_base"`. A project root below the git top level must not get an endless retry with one notification per tick (evidence: .claude/scripts/auto-pipeline.sh:55,1598).
4. Step 3: return null from pushCheck() when the project's plansDir is not <root>/.plans. The launcher never finds such a plan, and the hold would show "waits for the push" for ever (evidence: auto-pipeline.sh:1582-1583).
5. Step 7 (apo8): replace the `settle(() => argsOf(r.root).length, …)` at line 403 with a settle on `watchJson('apo8')?.pushWaits?.loc`, then ticks(3) and quiet(), then assert argsOf(r.root) is [] (evidence: features/conductor/watcher-ask-po.test.mjs:403-407).
6. Retry test: assert the notification with `includes('-message SKIP: plan not on origin/main: .plans/again.md — push it first — starts again after the push')`, not "ends with". The notifier line has the link after the message (evidence: features/watcher/watcher-helpers.mjs:230; watcher-waits.test.mjs:112).
7. dash-launch test: call resetGate() in its finally (after setLoad(HIGH)), and give each new test its own repo names (evidence: features/watcher/watcher-hold.test.mjs:180).
8. Split step 6 into 6a (import and met check), 6b (the sprint rules), 6c (the push result: 409 or 200, no go record, doc comment).

ADD THESE EDGE CASES:
- A project root that is a subfolder of a git repo: ls-tree and the launcher's cat-file must read the same path, or the retry never ends.
- A project with a custom plansDir: no push hold that never ends.
- dash launch on a met plan in the same tick in which the watcher starts it: 409 "started this plan before (pending)" is correct; name it in the docs.

Do not change anything the validation did not flag.
```
