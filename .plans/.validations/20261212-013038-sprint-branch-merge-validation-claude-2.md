**Validation round:** 2

## Plan validation: 20261212-013038-sprint-branch-merge.md

**Verdict:** NEEDS REWORK

Round 1's fixes are in the plan: D3 to D10, the `no-pr` flag of FAKE_GH, the `worktree` field, the `noted` key, the state chain and the `ls-tree` check. But two blocking defects in the new hold logic (step 5) give wrong behaviour. (1) The hold Map is emptied after it is filled, in the same tick. (2) The `differs` reason fires for a plan that arrives after a clean daily merge on the same day, and that is the Goal's own example. Both are small text fixes. Everything else is APPROVE WITH CHANGES.

### Blocking issues

- [Discrepancy / wrong data] `mergeTick` empties the `waits` Map at the END of the tick, after `fileWait` filled it. So `mergeWait()` gives null between ticks, and the go list `held` and `sprintMergeWait` never show the reason. — Evidence: `features/watcher/watcher.mjs:380-383` runs `watchProject()` (the start loop, where `goCheck`/`mergeCheck` run, lines 244 and 253) for every project first. Only then does `watcher.mjs:419-421` call `sprints.tick(g, st, cache)` for each group. Step 6 puts `merge.mergeTick(group, cache)` at the start of `sprintTick()` (`features/sprints/routes.mjs:494`). Step 5 says "At the start of each watcher tick, `mergeTick` drops every `waits` entry", but `mergeTick` runs after `fileWait`, not before. It is also called once per group, so "drops every entry" also clears the entries of the other groups. — Why it breaks: `goList()` (`features/conductor/routes.mjs:575`) and the plan rows read the Map from a request handler, between ticks. The e2e case "Waiting plan … the go list `held` is `waits for the merge…`" fails, and the page never shows the reason. The start hold still works only because `mergeSeen` is local to the tick. — Fix: Do not clear the Map in `mergeTick`. In `fileWait`, stamp each entry with the tick (for example a tick id kept in `cache`). In `mergeTick(group, cache)`, delete only the entries of that group's projects that this tick did not stamp. Or clear the Map in a step that runs before `watchProject()`, but that needs a new watcher call. Fix the step 5 sentence to match.

- [Wrong data / Goal example fails] D9 / step 5.4 compare the repo's last clean result with a per-repo `planTry`, not with this plan. — Evidence: step 5.4: "A waiting plan whose repo's last state is `pushed` or `up-to-date` with `at` after the plan's last merge try → the `differs` reason, and no merge start". Contracts: `planTry` is one value per repo entry (`{ day, result, at, …, planTry? }`). Goal example: step 1 is the daily merge of `acme-api` at 09:00 (`pushed`). In step 3, the plan arrives at 10:15. — Why it breaks: At 10:15 the repo has `at` = 09:00 and no `planTry` (or an older one for another plan). So "`at` after the last try" is true, and the plan gets `the plan file on origin/sprint/<name> differs…: make them the same`. No merge starts, so the plan waits until the owner acts or the next daily run. The e2e "Waiting plan" case also fails when any earlier tick ran the daily merge for that repo. The usual `seen()` before `dash launch` (`watcher-sprints.test.mjs:53`) is such a tick. — Fix: Base `differs` on facts, not on times. Save `baseTip` (the `origin/<base>` sha that the run merged) in the repo entry. Give `differs` only when the last result is `pushed`/`up-to-date` AND `baseTip` equals the current `origin/<base>` tip, and the base entry exists with another blob than the sprint entry. Otherwise start the merge, with the 10-minute floor. Add module cases: "a clean daily run earlier, then a new plan on base → merge wait reason + one start", and "a clean run of the current base tip, blob still differs → `differs`".

### Non-blocking concerns

- [Consistency] The fake runner option is named only in Tests. — Step 2 signature `sprintMerge(ctx, { load })`, step 6 `sprintMerge(ctx, { load: loadSprints })`, Tests: "a fake `execFile` runner (passed in as an option of `sprintMerge()`)". `routes-sprints.test.mjs:13` builds the area through `sprintsRoutes(ctx)`, which cannot pass that option. — Name it in step 2, for example `sprintMerge(ctx, { load, run = execFileRunner })`, with `run(file, args, opts) → Promise<{ code, stdout, timedOut }>`. Say that the module tests import `sprint-merge.mjs` directly. List the return object (`mergeSprint, mergeRepo, mergeTick, fileWait, mergeWait, lastOf`). The routes use `merge.mergeTick`, `merge.mergeSprint`, `merge.fileWait` and `merge.mergeWait`, and the tests call `mergeRepo()`.
- [Consistency] D5's key needs the `origin/sprint/<name>` tip sha, but no step reads it. — Step 3 returns `result`/`files`/`reason`; `mergeNoted(result)` (step 1) needs `tip`. — In step 3, read `git rev-parse refs/remotes/origin/<branch>` after the run (`ctx.gitRaw`) and put `tip` into the result that `mergeNoted()` gets.
- [Consistency] D7 and step 4.3 disagree about `day`. — D7: "the first watcher tick on a local date that has no finished run for that repo". Step 4.3: "`day` (`why === 'daily'` only)". With step 4.3, each `dash sprint-merge` or plan run is followed by a second, daily run at the next tick (`mergeDue` is still true). In the e2e, that daily run can run in the worktree while the test does its hand fix ("merge, edit, commit, push") or makes its unpushed commit, so git lock errors make the test flaky. — Write `day` for every finished run (as D7 says), or keep step 4.3 and let the e2e wait until the entry has today's `day` before it touches the worktree. Also take `day` when the run starts, not when it ends: a run that crosses midnight would mark the next day.
- [Consistency] The repo entry write must keep the other keys. — Step 4.3 sets `day, result, at, files, reason, noted`; step 5.5 writes `planTry` through `updateState`. — Say "spread the old entry, then set these keys", so a result write does not drop `planTry`/`baseTip`, and a `planTry` write does not drop `day`.
- [Wiring] The Wiring table lists `redact` among the ctx keys. The paragraph under the table says it is imported from `core/watch.mjs` and is not in `SPRINTS_NEEDS` (as `routes.mjs:17` does). — Take `redact` out of the table row.
- [Contracts] "`sprint-merge.json` — only the sprint merge module reads it". But step 6 has the route read `last` "from the state file" in `routes.mjs`. — Give the route a `merge.lastOf(group, name)` call.
- [Edge] A plan that is on `origin/sprint/<x>` but not on `origin/<base>` (a Waits-for plan that was never pushed): the base `ls-tree` entry is empty. D9 then says "waits for the merge", and each clean merge leads to `differs` ("…differs from origin/<base>"), which is wrong text. — Add a branch: no base entry → null (the launcher's own "plan not on origin/<base>" SKIP covers it), or a third fixed reason. Add a module case.
- [Edge] A refused push (the script makes the merge commit, then `git push` fails because the remote moved) leaves an unpushed merge commit. The next run stops with "has commits that are not on origin" (`merge-parent.mjs:177-185`). The owner's `/merge-parent <base>` then stops at the fast-forward (`merge-parent.mjs:253-256`, "cannot fast-forward. The user decides"). This is correct (D3 forbids a reset), but the event text should tell the owner the next step. Example: "push or drop them, then run dash sprint-merge".
- [Robustness] Step 3 runs `execFile('node', …)`. `merge-parent.mjs` itself uses `process.execPath` for node (`merge-parent.mjs:117`). Use `process.execPath`, so the child gets the same Node and no PATH lookup is needed.
- [Robustness] `execFile` gives a non-zero exit (code 1 or 2) as `err`. Say that the word is read from `stdout` in the error case too, and that a `maxBuffer` overflow counts as `stopped`.
- [Feasibility] The e2e must keep the launch gate calm. `cache.get('launch-gate-closed')` (`watcher.mjs:243`) skips `goCheck`, and with it `mergeCheck`. The existing sprint test sets `setLoad(HIGH)` (`watcher-sprints.test.mjs:67-86`). State `setLoad(CALM)` in the Waiting plan case.
- [Feasibility] The helper `r.otherCommit(file, text, 'sprint/demo')` (`watcher-helpers.mjs:737-744`) does `checkout -b sprint/demo` from the clone's `main`, not from `origin/sprint/demo`. Used after `main` moved, it pushes `main` into the sprint branch, or it is refused as non-fast-forward. The conflict setup needs a small helper in `watcher-sprints.test.mjs` (clone, `checkout -b sprint/demo origin/sprint/demo`, commit, push). Do not put it in the helpers file, because `watcher-helpers.mjs` is 795 lines (`wc -l`).
- [800-line rule] `watcher-helpers.mjs` goes to 796 lines with the one new FAKE_GH line. Add the `no-pr` doc line to the flag list at lines 32-43, which gives 797. Keep every new e2e helper in the test file. Other files after this plan, measured today: `features/conductor/routes.mjs` 698, `conductor.mjs` 591, `sprints/routes.mjs` 568, `sprints.mjs` 457, `watcher.mjs` 461, plus 3d-2's lines. All stay under 800. Say in step 2 that `sprint-merge.mjs` stays under 800 lines.
- [Page] The go list `held` and `sprintMergeWait` depend on the watcher reaching the plan in its start loop. A tick that ends early (`break` after a start, `watcher.mjs:269`; a closed gate; `firstBlocker`) skips `mergeCheck` for the later plans. With the blocking fix (keep entries that this tick did not check), the reason no longer flickers. Without it, the reason flickers. Say which way the plan takes.
- [Text] Step 9's event lines start with `<p>` = `val(x.project)`, the repo, because `addEvents` keeps `e.project` (`watcher-notify.mjs:95`: `{ at, project: proj.name, ...e }`). They then say "in <project>" again: "acme-web sprint lang-demo: … has a conflict in acme-web: …". Drop the second project, or start the line with the group.

### Edge cases the plan should address

- A daily clean merge earlier the same day, then a new sprint plan on base. This is the Goal example. It must start a merge, not give `differs`.
- Two groups. `mergeTick` of group A must not drop group B's hold entries.
- A plan on `origin/sprint/<x>` with no entry on `origin/<base>`.
- A run that crosses midnight: the `day` must be the day of the start.
- A command run, then the daily run at the next tick, on the same day. Either skip the daily run (write `day` for every run) or make the e2e wait for it.
- A timeout kill while the script's `git` still holds `index.lock`: the abort fails, and the next run gives a different `stopped` reason, so a second event goes out. This is acceptable, but add a module case for it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated. The ctx keys `DASH_REPO`, `ENV`, `gitIn`, `gitRaw`, `pipelineBase`, `worktreeOf`, `dashPushNow`, `tilde`, `holdsLock`, `fence`, `addEvents`, `groupChatProj`, `notifyMac`, `canNotify`, `mutedNow`, `allProjects` and `loadJson` are in `server.mjs` `CTX` (lines 504-513). `gitRaw` gives `{ ok, code, out, err }` (`server.mjs:405-409`), and `busyOf`/`busySet` are in `dash-push.mjs:45-46,227`. Not verified: the 3d-1 and 3d-2 names, because they are not merged.
- [ ] Reference implementation mirrored, deviations justified. The `mergeTick` placement does not match the order of the watcher tick.
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code. `sprintsNow` is in `WATCHER_NEEDS`, `CONDUCTOR_NEEDS` and `PROJECT_RUNS_NEEDS`. The `redact` row needs a cleanup.
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope. There is no sign-in. The no-lock refusal is covered.
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected. `skills/merge-parent/` does not change.
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. `Bash(node --test*)` and `Bash(node .claude/scripts/check-slot.mjs *)` are in `.claude/settings.json`, and no deny rule matches.

Answers to the caller's specific checks:
- FAKE_GH per-cwd folder: correct. `runScript` runs the script with `cwd: wt` = `<proj.worktrees>/sprint-demo` (`worktreeOf()`, `routes/project-runs.mjs:41-44`). The script's `gh` call (`spawnSync`, `merge-parent.mjs:43`) inherits that cwd, so `path.basename(process.cwd())` (`watcher-helpers.mjs:47`) is `sprint-demo`, and the flag goes in `<FAKE_GH_DIR>/sprint-demo/no-pr`. PATH: `ENV` starts from `process.env.PATH` (`server.mjs:214-217`), so the test `bin` with the fake `gh` comes first. The stderr text `no pull requests found` matches `readPr()`'s regex (`merge-parent.mjs:45`). Without the flag, FAKE_GH answers `{}` with exit 0 (`watcher-helpers.mjs:75`), and `publish()` stops on the PR state (`merge-parent.mjs:153-156`). So the change is needed.
- merge-parent.mjs flow against D4, on a test repo: `fieldsAt()` finds no `changelog-validate.mjs` on the ref (`does not exist`/`exists on disk, but not in` both pass, line 67). `changelogCommand()` returns null because the test repo has no `changelog.d/AGENTS.md` and no `AGENTS.md`. The commit uses the repo-level `user.name`/`user.email` of `goRepo()`/`pushRepo()`, which the worktree shares. With the upstream set (D3), the push is `git push origin sprint/demo`. Cases: a version-step stop leaves `MERGE_HEAD` (line 289), so the server aborts. A conflict leaves `MERGE_HEAD` (line 279), so the server aborts. The owner's `/merge-parent <base>` on the clean branch works, because `start()` refuses an open merge (line 230). A refused push leaves an unpushed commit, and the next run stops: see the concern above.
- Watcher test rules: the e2e cases fit `DASH_TEST_TICK`, `tick()`, `settle()` and `quiet()` (`watcher-helpers.mjs:165-187`). The case "No watcher lock" needs a second `startServer(envFor(home, p2, q2))` on the main HOME, not `tickServer()`, because that one has its own HOME. The case "Waiting plan" fails as written, because of both blocking issues.
- Fake runner: underspecified; see the first concern.

Service or database commands run in this review: none.

```
Update the plan at .plans/20261212-013038-sprint-branch-merge.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fix the hold Map lifetime. sprintTick() (and with it mergeTick) runs after watchProject() in each watcher tick, so "mergeTick drops every waits entry at the start of each tick" empties the Map right after fileWait filled it, and it also empties the entries of other groups. Let fileWait stamp each entry with the tick (an id kept in cache), and let mergeTick(group, cache) delete only the entries of that group's projects that this tick did not stamp. Fix the step 5 sentence and D9's "computed again at every tick" text to match. (evidence: apps/dashboard/features/watcher/watcher.mjs:380-383 and 419-421; apps/dashboard/features/sprints/routes.mjs:494; apps/dashboard/features/conductor/routes.mjs:575)
2. Replace the per-repo planTry time compare of step 5.4 / D9 for the "differs" reason. Save baseTip (the origin/<base> sha that the run merged) in the repo entry. Give "differs" only when the last result is pushed or up-to-date, baseTip equals the current origin/<base> tip, and the sprint blob still differs from the base blob. Otherwise start the merge, with the 10-minute floor. Add module cases: "clean daily run earlier, then a new plan on base → merge wait reason and one start" and "clean run of the current base tip, blob differs → differs". Add baseTip to the Contracts state shape. (evidence: plan step 5.4, Contracts state file, Goal example steps 1 and 3-4; apps/dashboard/features/sprints/watcher-sprints.test.mjs:53 shows the seen() tick that runs first)

SHOULD FIX:
1. Name the fake runner option in step 2 (for example sprintMerge(ctx, { load, run })) with its signature and its default. Say that the module tests import sprint-merge.mjs directly, and list the return object (mergeSprint, mergeRepo, mergeTick, fileWait, mergeWait, lastOf). (evidence: plan step 2, step 6, Tests; apps/dashboard/features/sprints/routes-sprints.test.mjs:13)
2. In step 3, read the origin/sprint/<name> tip after the run and put it into the result, because mergeNoted() needs it for the D5 key. (evidence: plan D5, steps 1 and 3)
3. Make D7 and step 4.3 agree on day: write day for every finished run, or keep the daily-only rule and make the e2e wait until the entry has today's day before it touches the worktree. Take day at the start of the run. (evidence: plan D7, step 4.3)
4. Say that each repo entry write spreads the old entry, so planTry, baseTip and day are not lost. (evidence: plan steps 4.3 and 5.5)
5. Remove redact from the ctx-key row of the Wiring table. (evidence: apps/dashboard/features/sprints/routes.mjs:17; plan Wiring paragraph)
6. Read last through a merge.lastOf(group, name) call, not a file read in routes.mjs, because only the merge module reads sprint-merge.json. (evidence: plan Contracts, step 6)
7. Use process.execPath instead of 'node' for the script, and read the RESULT word from stdout also when execFile gives an error (exit 1 or 2, timeout, maxBuffer). (evidence: skills/merge-parent/merge-parent.mjs:117, 325)
8. In the e2e, keep the launch gate calm (setLoad(CALM)) in the Waiting plan case. Use a second startServer on the main HOME (not tickServer) for the no-lock case. Make sprint-branch commits with a test-file helper that branches from origin/sprint/demo, because otherCommit branches from main. (evidence: apps/dashboard/features/watcher/watcher.mjs:243; apps/dashboard/features/watcher/watcher-helpers.mjs:737-744, 773-781)
9. Add the no-pr line to the FAKE_GH flag doc list, and state that watcher-helpers.mjs stays at most 797 lines with no new helpers. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:32-43, 795 lines)
10. Drop the repeated project name in the two eventLine texts of step 9, because <p> is already the repo. (evidence: apps/dashboard/features/watcher/watcher-notify.mjs:95)
11. For the "unpushed commits" stop, make the event text say what to do (push or drop them, then dash sprint-merge). (evidence: skills/merge-parent/merge-parent.mjs:177-185, 253-256)

ADD THESE EDGE CASES:
- A clean daily merge earlier the same day, then a new sprint plan on base: the plan must start a merge, not get "differs".
- Two groups: mergeTick of one group keeps the hold entries of the other.
- A plan on origin/sprint/<x> with no entry on origin/<base>: no merge loop, and no "differs" text.
- A run that crosses midnight: day is the day of the start.
- A timeout kill with index.lock held: the abort fails; the next run's different stop gives one more event (module case).

Do not change anything the validation did not flag.
```

.plans/.validations/20261212-013038-sprint-branch-merge-validation-claude-2.md
