**Validation round:** 1

## Plan validation: 20261215-132221-watcher-start-after-push.md

**Verdict:** APPROVE WITH CHANGES

The root cause chain is correct and every named symbol exists as stated. Three blocking gaps remain. First, the new push hold breaks three existing tests that the plan does not list. Second, step 8 writes under `.claude/`, which a headless run cannot do. Third, one new `dash launch` test cannot pass as written.

### Blocking issues

- [Breaking changes / Tests] The new push hold (`pushCheck()` in step 6, `notNow()` in step 4) stops a met plan when `origin/<base>` exists and does not list the plan path. Three existing server tests expect such a plan to start. The plan does not list them under **Breaking changes**, and step 7 does not run them, so the run first sees them fail in the full suite:
  1. `apps/dashboard/features/conductor/watcher-ask-po.test.mjs:388-407` (apo8). The plan `loc` is never pushed and the ref `origin/main` exists. The test asserts `a plan path that is not on origin starts` (line 407). With the fix, `loc` waits for the push and `argsOf(r.root).length` stays 0, so the wait at line 403 times out.
  2. `apps/dashboard/features/watcher/watcher-watcher.test.mjs:106-134` (web13). `makeRepo()` writes the plans before `git init`, and only `contracts` and `.gitmodules` are committed and pushed (line 116-117), so `sub-wait.md` is never on `origin/main`. Line 134 expects `['--to-pr sub-wait.md']`.
  3. `apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs:652-674` (pu-autostart). `prWorld()` (`watcher-helpers.mjs:423-443`) commits only README and the package files, so `pr-h.md` is not on `origin/main`. Line 672 expects the start.

  Why it breaks: the full suite (`check-slot.mjs full`) fails, and the run must find and fix three tests without guidance. Fix: list the three tests under **Breaking changes**. In a step, commit and push the plan file in web13 and pu-autostart (or push it from the test before the met check). Change apo8 so that `loc` now asserts the new hold (`pushWait` on the row, no start), then push it and assert the start. Add the three files to step 7 and to **How to verify**.
- [Template gaps: `.claude/` edit] Step 8 adds a comment line to `.claude/scripts/auto-pipeline.sh` (`.claude/scripts/auto-pipeline.sh:1598-1599`). The step does not say "(owner, by hand)". A headless run cannot write under `.claude/`, so the run stops at that step. Fix: mark the repo copy "(owner, by hand)" and list it for the owner, or drop the comment from the repo copy and keep it only in the template copy (`skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1609`). Also remove the file from **Affected files**, or mark it there too.
- [Tests: harness] Test (a) of `watcher-dash-launch.test.mjs` cannot pass as written. It uses "a validated, pushed plan with a met `Waits for:` line" and expects `launchGo()` → 200 after the watcher saw it met. But the tick that saves `met[slug]` (step 5, `watcher.mjs:230-233`) also reaches step 6 in the same tick. With a calm gate and the file on origin, `canAutoLaunch()` passes and the watcher starts the plan and writes `launched[slug] = pending` (`watcher.mjs:347-348`). The next `launchGo()` then gets 409 `the watcher started this plan before (pending)` (`conductor/routes.mjs:666-667`). Test (c) has the same problem when its plan is pushed. Fix: hold the start while the watcher sees the plan met. Use `setLoad(HIGH)` before the met tick and `setLoad(CALM)` after `launchGo()`, as `watcher-dash-launch.test.mjs:260` does, or use an unpushed plan (the new push hold). Then assert that the start comes with no `by`.

### Non-blocking concerns

- [Docs: current state] `docs/plans-dashboard.md:1202` says "A plan that was not pushed in time does not start: push it, then launch it by hand." After this change that text is wrong for a jump plan with `Waits for:` lines. Step 10 does not name it. Add it to step 10. Also consider the run strip reason list at `docs/plans-dashboard.md:193-195`: name `waits for the push to origin/<base>` there.
- [Edge: stale reason] Step 4 deletes `next.pushWaits[slug]` only when `canAutoLaunch()` is false. A plan that `firstBlocker()` skips (`watcher.mjs:323`) never reaches `pushCheck()`. The same is true for a plan after the loop's `break` (`watcher.mjs:357`). Both keep an old `pushWaits` entry, and the row keeps showing `waits for the push…` after the push. Suggest: clear `next.pushWaits` at the start of step 6 for every slug that `pushCheck()` does not run for in this tick, or delete the entry on each `continue` before `pushCheck()`.
- [Edge: path rule differs from the launcher] The plan says "the hold uses the launcher's rule". The launcher checks `$BASE_REF:.plans/<slug>.md` (`auto-pipeline.sh:1598`). Step 3 checks `path.relative(proj.root, path.join(proj.plansDir, p.file))`. A registry `plansDir` other than `<root>/.plans` is allowed (for example `watcher-contracts-jump.test.mjs:299`). There the two checks differ: the hold can pass while the launcher skips. With the new retry this gives one launch, one SKIP and one notification per tick, with no end. Suggest: check `.plans/<slug>.md` as the launcher does, or retry a "plan not on" SKIP only once per plan.
- [Retry noise] Each retry pushes an `auto-launch-failed` event, which sends a "did not start" notification (`watcher.mjs:368`) and a conductor line `did not start: SKIP: plan not on …` (`conductor/conductor.mjs:178`). The `retry: true` field is not shown. Suggest: add "(starts again after the push)" to the conductor line and the notification when `retry` is true, or send no notification for a retry.
- [Template change triggers a fleet wave] A comment in `skills/bootstrap-project/templates/` changes the templates hash. The fleet waves then open an upgrade PR in every registered project for one comment line (`watcher.mjs:480-481`, docs "Fleet waves"). Say so in the plan, or drop the template comment and put the note in the watcher code only.
- [Scope / consistency] For a met plan, `conductorLaunch()` keeps `sprintHold()` (`conductor/routes.mjs:662-663`). The watcher's Waits-for start does not use `sprintHold()`. It uses `sprintPaused()` and `sprintBaseHold()` (`watcher.mjs:302-306`), and the docs say "The watcher still starts `Waits for:` plans" (`docs/plans-dashboard.md:1062`). So `dash launch` gives 409 for a met plan in an "everything else waits" sprint, and that plan is then not pushed. This is acceptable, but say it in the decisions or the docs.
- [Clarity] Step 6 says "Before `saveGo(…)`, return for a met plan". It does not say whether the old-go cleanup loop (`conductor/routes.mjs:686-687`) runs first. Say which.
- [Test detail] The retry test's launcher script must keep the `--describe` case of `PIPE_SCRIPT` (`watcher-helpers.mjs:68`), or the mode list fails. Say "PIPE_SCRIPT plus a first-call SKIP".
- [Old pending records] A watcher start whose in-memory `launches` entry was lost in a restart becomes `failed: no run started` after `PENDING_MS` (`watcher.mjs:179-181`), not a retry. That is fine. The plan's Context could name it next to the other old data.

### Edge cases the plan should address

- A met plan skipped by `firstBlocker()` or after the loop's `break` keeps an old `pushWaits` reason after the push. Without a cleanup, the row says the wrong thing.
- `plansDir` is not `<root>/.plans`: the hold and the launcher check different paths, which gives an endless retry loop with a notification per tick.
- The push lands between `pushCheck()` and the launcher's fetch, or the file leaves origin after the hold passed. The retry covers this. Confirm that the test of the retry proves exactly one retry per SKIP.
- `dash launch` of a met plan that is local-only but in an "everything else waits" sprint: 409 and no push. Document it.
- A met plan whose origin copy differs from the local copy (an edit that was not pushed). The hold checks only presence, so the run uses the old origin text. This is today's behaviour. Name it as out of scope.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`watchProject()` steps 4-6, `notNow`, `mergeCheck`, `poCheck`, `once`, `gitRaw`, `runLauncher()`, `launches` export, `conductorLaunch()`, `canAutoLaunch()`, `sameConditions()`, `loadWatch()` blank, `listPlans()` reads `loadJson(watchFile(proj))`, `slotReason()`, the SKIP line in both launcher copies, the helpers `makeRepo`, `goRepo`, `metWorld`, `PIPE_SCRIPT`, `launchGo`, `watchJson`)
- [x] Reference implementation mirrored, deviations justified (`pushWaits` in `watch.json` in place of a module Map, with a reason)
- [ ] Breaking changes for changed symbols listed (consumer search done): 3 broken tests are missing
- [x] Wiring & registration matches the code (`sameConditions` exported from `core/watch.mjs:221`; `once`, `gitRaw`, `gitIn`, `pipelineBase`, `launchNow` in `WATCHER_NEEDS`)
- [x] Scope stays inside the goal; no open decision is taken silently (`docs/roadmap.md` has no open repo-level decision)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the existing cross-origin 403 and the 404 cases of `watcher-dash-launch.test.mjs:61-78` stay)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected: a template comment changes the templates hash and starts a fleet wave (non-blocking)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected: `docs/plans-dashboard.md:1202` is not in step 10
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38`; the test dashboard command matches `RUN_EXTRA_ALLOW` `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `.claude/scripts/auto-pipeline.sh:81`; no deny rule matches)

Not verified: I did not run any test. The three breakages come from reading the tests and the helpers. A run of `node .claude/scripts/check-slot.mjs one <file>` on each of the three files, after the change, would prove them.

```
Update the plan at .plans/20261215-132221-watcher-start-after-push.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. List three more broken tests under Breaking changes and fix them in a step. The push hold stops a met plan whose file is not on an existing origin/main, and these tests expect such a plan to start: apps/dashboard/features/conductor/watcher-ask-po.test.mjs apo8 (line 407 asserts "a plan path that is not on origin starts" for `loc`: change it to assert the push hold, then push and assert the start); apps/dashboard/features/watcher/watcher-watcher.test.mjs web13 (sub-wait.md is never committed, line 116-117; commit and push it before the wait check); apps/dashboard/features/watcher/watcher-pr-update-a.test.mjs pu-autostart (prWorld() commits only README and package files; commit and push pr-h.md). Add the three files to step 7 and to How to verify. (evidence: watcher-ask-po.test.mjs:388-407, watcher-watcher.test.mjs:106-134, watcher-pr-update-a.test.mjs:652-674, watcher-helpers.mjs:423-443)
2. Step 8 edits .claude/scripts/auto-pipeline.sh, which a headless run cannot write. Mark that edit "(owner, by hand)" (and in Affected files), or drop the comment from the repo copy and keep only the template copy. (evidence: .claude/scripts/auto-pipeline.sh:1598-1599)
3. Make dash launch tests (a) and (c) possible: the tick that saves met[slug] also starts a pushed met plan in the same tick when the gate is calm, so a later launchGo() gets 409 "started this plan before (pending)". Close the gate with setLoad(HIGH) before the met tick and open it with setLoad(CALM) after launchGo(), or use an unpushed plan that the push hold keeps. (evidence: watcher.mjs:230-233 and 321-354, conductor/routes.mjs:666-667, watcher-dash-launch.test.mjs:260)

SHOULD FIX:
1. Add docs/plans-dashboard.md:1202 ("A plan that was not pushed in time does not start: push it, then launch it by hand") to step 10, and name the new reason in the run strip list (docs/plans-dashboard.md:193-195). (evidence: docs/plans-dashboard.md:1202)
2. Clear stale pushWaits entries for plans that pushCheck() does not reach in a tick (firstBlocker() continue, the loop's break), so the row does not keep "waits for the push" after the push. (evidence: watcher.mjs:323, watcher.mjs:357)
3. Make pushCheck() check the launcher's path `.plans/<slug>.md`, or retry a "plan not on" SKIP at most once per plan, so a registry plansDir outside <root>/.plans cannot give one launch and one notification per tick for ever. (evidence: auto-pipeline.sh:1598, watcher-contracts-jump.test.mjs:299)
4. Show retry: true in the conductor line and the notification (for example "starts again after the push"), or send no notification for a retry. (evidence: watcher.mjs:368, conductor/conductor.mjs:178)
5. Say in the plan that the template comment changes the templates hash and starts a fleet upgrade wave, or drop the template comment. (evidence: watcher.mjs:480-481)
6. Say whether the old-go cleanup loop runs before the met-plan return in conductorLaunch(), and that dash launch keeps sprintHold() for a met plan (the watcher does not). (evidence: conductor/routes.mjs:662-663, 686-687; docs/plans-dashboard.md:1062)
7. In the retry test, build the launcher as PIPE_SCRIPT plus a first-call SKIP, so --describe still answers. (evidence: watcher-helpers.mjs:68)

ADD THESE EDGE CASES:
- A met plan skipped by start order or after the loop's break keeps an old pushWaits reason.
- plansDir outside <root>/.plans: the hold and the launcher check different paths.
- dash launch of a local-only met plan in an "everything else waits" sprint: 409 and no push.
- A met plan whose origin copy differs from the local copy runs the origin text (today's behaviour, out of scope).

Do not change anything the validation did not flag.
```
