**Validation round:** 2

## Plan validation: 20261212-011209-long-sprint-branches.md

**Verdict:** APPROVE WITH CHANGES

All four blocking fixes from round 1 are in the plan and are correct (F1 `gitRaw` code, F2 D7 CLI, F3 create-only push, F4 Sprints doc line). Every symbol, ctx key and signature the plan names exists and is used correctly. Nothing in this round is blocking. Four should-fix items remain: one conductor prompt line contradicts the new command, one doc line becomes false, the page gives no reason for the new Waits-for hold, and the intro size budget is not addressed.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy / conductor text] The intro still says "You act only with these dash commands. You never merge, and never change a repo yourself. The only push is dash push of plan files." After this plan, `sprint-branch` also pushes (it makes a branch on origin in every repo of the group). A conductor that follows the old line can refuse to run `sprint-branch`, or tell the owner that it cannot. — `apps/dashboard/features/conductor/conductor.mjs:327`; the test pins the phrase `'only push is dash push'` at `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs:126`. Step 7 does not change this line. — In step 7, change line 327 so that the pinned phrase stays and the new push is named, for example "The only push is dash push of plan files, and sprint-branch for the branches of a long sprint." Add the new phrase to the test.
- [Docs: current state only] `docs/plans-dashboard.md:874` says "The watcher still starts `Waits for:` plans, and you can still launch any plan by hand." After step 6, the watcher holds a Waits-for plan whose Sprint and Base lines do not agree (D4). Step 12 adds a D4 paragraph for "`dash push`, `dash launch` and the go check" only. It does not name the Waits-for start, and it does not fix line 874. — `.plans/20261212-011209-long-sprint-branches.md:127`; `docs/plans-dashboard.md:874`. — In step 12, name the watcher's Waits-for start in the D4 paragraph, and change line 874 so that it stays true.
- [Edge / page] The Waits-for hold of D4 is silent. The page shows a reason for a paused sprint through the row field `sprintPaused` (`apps/dashboard/routes/project-runs.mjs:181-183`, `:222`) and `slotReason()` (`features/launch/slot-wait.test.mjs:117-118`). A go plan gets its reason through `goList()` → `sprintHold()` (`features/conductor/routes.mjs:575`). A Waits-for plan held by `sprintBaseHold` gets no field and no reason. The owner then sees a plan with met conditions that never starts. — Choose one: add a row field (for example `sprintBase: conductor.sprintBaseHold(proj.group, content)`) and a `slotReason()` text with a page test, or say in the plan why a silent hold is acceptable. `routes/project-runs.mjs` is outside a feature folder, so check `KNOWN_USES` when you add the field.
- [Tests / size budget] The intro test has a budget: `assert.ok(big.length < 10500)` (`apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs:141`, with a running budget comment at `:135-140`). Step 7 adds about 900 characters (the `--kind` text, the new `sprint-branch` line, three sentences in the Sprints line). The plan does not say whether the intro still fits. Not verified: the review cannot run node to measure `big.length`. — Have step 7 measure the intro before and after the change. If it is over the budget, raise the budget and add one line to the budget comment ("long sprints add at most N").
- [Verify / lease not tested for real] The create-only push is right: `git push` docs say that for `--force-with-lease=<refname>:<expect>`, "If <expect> is the empty string, then the named ref must not already exist" (from `man git-push`). The full name `refs/heads/<branch>` is accepted as `<refname>`. But no test runs the lease against real git. The unit test checks only the argument text, and the e2e case "origin already has sprint/demo" stops at the first `ls-remote` (`exists`) before any push. — Optional: an e2e case with `r.hook('pre-push', …)` of `pushRepo()` (`apps/dashboard/features/watcher/watcher-helpers.mjs:746`). The hook makes `sprint/demo` on origin from another clone after the first `ls-remote`, and the test expects `exists` with the other clone's sha unchanged. This proves that origin refuses the update.
- [Consistency with 3d-1] Step 2 reads the plan's `Base:` value "with the same regex as `planBase()`". That regex reads the whole file (`/m`, `apps/dashboard/features/plans/project-plans.mjs:45-48`). The 3d-1 launcher reads only header lines, before the first `## ` (`.plans/20261207-205558-plan-base-drives-run.md:89`), and `parseSprintLine()` also reads only the header (`features/sprints/sprints.mjs:28-40`). A plan with no header Base line but a body line `- **Base**: sprint/x` gives a D4 result that does not match the run. The Context section already says the run matches step 2 to the merged 3d-1 parser. — Make it explicit: header lines only, outside fences, as `parseSprintLine()` does. Also say what D4 does when a header has two `Base:` lines, because 3d-1 prints every value.
- [Edge / bootstrap.json] Step 3 reads `(ctx.loadJson(…, {}) || {}).git` and then `prod` / `staging`. A file with `"git": null` gives `null.prod` and a TypeError inside the loop, so the whole request fails instead of one repo. — Read it as `const g = …git; const deploy = g && typeof g === 'object' ? [g.prod, g.staging] : []`, and test `"git": null`.
- [Breaking changes wording] "held by the dashboard's start paths" (`.plans/...long-sprint-branches.md:110`) is wider than the code. D4 reaches `dash push`, `dash launch`, the watcher's go check and its Waits-for start. The owner's ▶ Launch (`/api/launch`) and the launch line are not changed (`sprintHold` is called only in `features/conductor/routes.mjs` and `features/watcher/watcher.mjs`). — Name the four paths, and say that ▶ Launch by the owner is not held, as `docs/plans-dashboard.md:874` already says for the sprint rules.
- [Text consistency] D2 and step 3 accept an active or paused long sprint. The new conductor line in step 7 says "for an active long sprint". — Say "active or paused" in step 7, or say on purpose that the conductor runs it only at Confirm.

### Edge cases the plan should address

- `"git": null` or a non-object `git` in `.claude/bootstrap.json`: today a TypeError, not "no deploy branch".
- A deploy value written as `refs/heads/sprint/demo` or with different case: say that the compare is exact text, so such a value does not count.
- A Waits-for plan held by D4: what the owner sees on the page (see above).
- Two header `Base:` lines in one plan: say what `sprintBaseProblem()` does, the same as 3d-1.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`gitRaw` gives `code` at `apps/dashboard/server.mjs:405-409`; `gitIn` gives `{ ok, out, err }` at `routes/worktrees.mjs:125-130`; `busyOf`/`busySet` returned at `features/conductor/dash-push.mjs:227`; `pushCause(err, base)` at `:49`, not returned yet, and step 5 adds it; `refused()` at `bin/dash.mjs:176`; `hasMasterMarker` imported at `features/conductor/routes.mjs:8`; the start checks at `features/watcher/watcher.mjs:220` and `:223`; `writeSprint` at `features/watcher/watcher-helpers.mjs:761`; `pushRepo` at `:721`; `dashPushNow`, `conductorNow`, `pipelineBase`, `gitRaw`, `gitIn`, `loadJson`, `allProjects`, `groupChatProj` all in `CTX`, `server.mjs:504-513`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `dashPushRoutes` is used by `features/conductor/index.mjs`, and the `routes-dash-push.test.mjs` fake `conductorNow` needs `sprintBaseHold` because its plan text reaches the new check, which the plan lists; `parseSprint` has no full-object `deepEqual` in the tests; `sprintView` spreads `...sprint`, so `kind` reaches the page)
- [x] Wiring & registration matches the code (`sprints` entry of `features/index.mjs:38` spreads the routes; the `SPRINTS_NEEDS` scan reads only `ctx.<key>` and the fake ctx fills missing keys with `never(k)`, `routes-sprints.test.mjs:65,94-98`; no new `KNOWN_USES` pair)
- [x] Scope stays inside the goal; no open decision is taken silently (3d-3 and 3d-4 are left open; 2A is respected)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local server with no sign-in; the not-owner answer is covered)
- [x] Restart after dashboard changes respected (listed under Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (`docs/plans-dashboard.md:874` becomes false; see above)
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` and `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38,41`; no deny rule matches; the server's `git push --force-with-lease` runs through `execFile`, not the Bash tool, so the deny rule `Bash(git push --force*)` does not apply)

```
Update the plan at .plans/20261212-011209-long-sprint-branches.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In step 7, change the intro line "The only push is dash push of plan files." so that it names sprint-branch as the second push, and keep the phrase 'only push is dash push' that the test pins. Add the new text to the conductor-pure-conductor test. (evidence: apps/dashboard/features/conductor/conductor.mjs:327, apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs:126)
2. In step 12, name the watcher's Waits-for start in the D4 paragraph, and change the line "The watcher still starts Waits for: plans, and you can still launch any plan by hand." so that it stays true. (evidence: docs/plans-dashboard.md:874)
3. Give the D4 Waits-for hold a reason on the page: either a row field in routes/project-runs.mjs (next to sprintPaused) and a slotReason() text with a page test, or a sentence in the plan that says why a silent hold is acceptable. (evidence: apps/dashboard/routes/project-runs.mjs:181-183,222; apps/dashboard/features/launch/slot-wait.test.mjs:117-118)
4. In step 7, measure the intro length before and after the change. When the 10500 budget is too small, raise it and add one line to the budget comment. (evidence: apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs:135-141)
5. In step 2, read the Base value only from the header lines (before the first "## ", outside fences), as parseSprintLine() and the 3d-1 launcher do, and say what happens with two Base header lines. (evidence: apps/dashboard/features/plans/project-plans.mjs:45-48; .plans/20261207-205558-plan-base-drives-run.md:89)
6. In step 3, read git.prod and git.staging only when "git" is an object, so "git": null gives no deploy branch and no TypeError. Add that case to the e2e test. (evidence: .plans/20261212-011209-long-sprint-branches.md:118)
7. In Breaking changes, name the four held paths (dash push, dash launch, the go check, the Waits-for start), and say that the owner's ▶ Launch is not held. (evidence: .plans/20261212-011209-long-sprint-branches.md:110)
8. In step 7, say "active or paused long sprint" in the sprint-branch line, to match D2. (evidence: .plans/20261212-011209-long-sprint-branches.md:34,122)
9. Optional: add an e2e case that uses a pre-push hook (pushRepo().hook) to make sprint/demo on origin during the push, and expect "exists" with the other sha unchanged. This proves the create-only lease against real git. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:746)

ADD THESE EDGE CASES:
- "git": null or a non-object git value in .claude/bootstrap.json
- a deploy value with a refs/heads/ prefix or different case: the compare is exact text
- what the owner sees for a Waits-for plan held by D4
- a plan with two Base header lines

Do not change anything the validation did not flag.
```
