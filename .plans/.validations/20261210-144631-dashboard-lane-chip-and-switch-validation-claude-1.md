**Validation round:** 1

## Plan validation: 20261210-144631-dashboard-lane-chip-and-switch.md

**Verdict:** APPROVE WITH CHANGES

The plan is mostly correct when checked against `main` and the 3c plan text. Every start path goes through `launchPipeline()`. The signatures it uses are correct (`planPost`, `contextProblems`, `routeProblems`, `loadMeta`/`saveMeta`, `post(url, data, thenRefresh)`). The `/api/state` cache is cleared by every POST. The `/api/meta` gap is real, and the plan fixes it. There is one blocking item: the browser test command can write to the owner's real registry. Some smaller claims are wrong or contradict each other.

Verified facts (no finding):
- `launchPipeline` has three callers on `main`: the watcher's start step `server.mjs:4090`, `startFromLine()` `server.mjs:4538`, and `/api/launch` with the queue off `server.mjs:7664`. The conductor's `dash launch` → `POST /api/conductor/launch` → `conductorLaunch()` `server.mjs:6876` only writes a go record. The watcher then starts the plan through `server.mjs:4090` (`isGo`, `by: 'conductor'` at 4092). `runLauncher` has only one other caller: `/api/resume` at `server.mjs:7917`, which the plan leaves alone on purpose.
- `modeFlag`/`launchPipeline` are at `server.mjs:1034-1043`. 3c moves them into `launchRoutes(ctx)` (3c plan lines 15, 43). `loadMeta` is a reused `LAUNCH_NEEDS` key (3c line 46), so `ctx.loadMeta` is in scope in the module.
- `/api/hold` and `/api/meta` stay in `server.mjs` after 3c: they are not among the rows that 3c moves (3c line 13). `/api/meta` (`server.mjs:7866-7876`) rebuilds the entry and today keeps only `hold`, so without step 6 it would drop `lane`. `/api/hold` (`server.mjs:7884-7898`) and `scoutConfirm`/`scoutDismiss` (`routes/scout.mjs:139-152`) spread the entry, so they keep `lane`.
- `planPost` is at `server.mjs:7351`, `CTX` at 7391 (it holds `json, planPost, loadMeta, saveMeta`), `ctxErrs` at 7393, `routeProblems` exits at 7947, and `crossSiteReason` is at 7954. `invalidateState()` runs before and after every request that is not a GET (`server.mjs:7957-7975`), so the `/api/lane` row needs no call of its own.
- `checkCondition()` `server.mjs:3288-3296` and `planBranch()` `server.mjs:386-389`: the owner question about the 3c branch is correct. The 3c plan has no `- **Branch**:` line (grep gave no match).
- Harness: `pipeRepo()` `test/dashboard.test.mjs:2675`, `argsLog()` 2750, `PR_MODES` 2762, "launch passes the flag…" 2780, the CTX case 691-704. The fake context with `planPost: (fn) => fn` is in `test/routes-scout.test.mjs:18-32`.
- Page: `autoChips()` `page/app.js:443` (held chip at 452), plan view 1271-1275 / 1306 / 1321, `post()` 4187, state mapping 5759-5763, `escA` 4542, `esc` exported from `page/js/text.js:6`, `.chip.ok` in `app.css:206`. `outOf(p)` (`app.js:403`) equals `p.run.outcome`, so the switch condition in the page module matches "Where to stop". `detailSig()` fingerprints the whole item, so the plan view redraws when `fastLanePick` changes.

### Blocking issues
- [Never stop processes by name / test dashboard safety] The browser test says "a throwaway HOME", but its command `DASH_PORT=<free> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` sets no `HOME=` and no `QA_REPORTS_PORT=`. It also skips the "prove it is its own before it writes" check — plan line 208; `server.mjs:67` (`const HOME = os.homedir()`), `server.mjs:72` (QA port default 4898, the real dashboard's report port); `apps/dashboard/AGENTS.md` rule "A test dashboard proves it is its own before it writes". Why it breaks: if the command is copied as written, the test dashboard reads and writes the owner's real `~/.claude/pipeline-projects.json`, and registering `demo-api` changes the real registry. Its `/api/lane` and ▶ Launch clicks then write the real `~/.claude/pipeline-dashboard/state/demo-api/plan-meta.json`. Fix: write the command as `DASH_PORT=<free> QA_REPORTS_PORT=<free> HOME=<folder>/home DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (it still matches the run rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW`, `.claude/scripts/auto-pipeline.sh:71`). Check that both ports are free. Before the first click, check that every project root in its `/api/state` is inside the test folder, as plan 3c line 175 does.

### Non-blocking concerns
- [Discrepancy] Breaking changes says `parseReport()` callers "`pipelineRunInfo()` and `genericRunInfo()` spread it into `run`. A generic launcher that writes a `- **Lane**:` line gets a chip" — `server.mjs:631-640`: `genericRunInfo()` builds `run` from `status`, `outcome`, `links` only, and does not spread `rep`. Only `pipelineRunInfo()` (`server.mjs:543`) spreads. Fix the sentence, and do not put that claim in the docs paragraph of step 14.
- [Discrepancy] The text contradicts itself on `escA`. Decisions line 53 says "The page module gets `escA` as a parameter, not by import", and Reference implementation line 93 says `fastLaneSwitch(p, escA)`. But steps 10 and 12 build a local `escA` and call `fastLaneSwitch(p)`. Keep one form: the local `escA` of step 10. Fix lines 53 and 93.
- [Discrepancy] The Wiring table says `routes/launch.mjs` imports `fastLaunchArg, fastLaunchOf, planLane`. Step 7 imports only `fastLaunchArg, fastLaunchOf`. Make them the same.
- [Wrong data on screen] The chip shows `⚡ fast` from the plan line also when the project's launcher has no `--fast)` case (`fastLaunch: false`). Decisions line 43 accepts this ("shows the chips and no switch"). On such a project, ▶ Launch runs full, and the report has no `- **Lane**:` line (old launcher), so the chip still says `⚡ fast` for a run that was full. The same happens for a generic-launcher project with a lane line. That contradicts the browser test sibling "generic-launcher project: no chip change". Suggestion: with `!p.fastLaunch` (or `!p.hasPipeline`), the chip says `full` with the tooltip "the launcher of this project has no fast lane". Or show no chip.
- [Logic] The switch shows on a failed run that is not live (Decisions line 46; step 10). On such a plan the next action is ⟳ Resume, and a resume reads the lane from the report and ignores the pick. The plan says so itself: Decisions line 46, "a switch on a started run would do nothing". The pick only applies to a new launch after Clean up, and after Clean up the run is gone, so the switch shows anyway. Suggestion: show it only for `!p.run && !p.live`. Or say in the switch label or docs that the pick applies to the next ▶ Launch, not to ⟳ Resume.
- [Commands] Step 7 runs `wc -l apps/dashboard/routes/launch.mjs`. No allow rule matches `wc` (`.claude/settings.json:4-50`, `RUN_EXTRA_ALLOW` `auto-pipeline.sh:71`, the fixed rules `auto-pipeline.sh:326-334`). A headless run refuses it. Use `grep -c "" apps/dashboard/routes/launch.mjs` (allowed by `Bash(grep *)`) or the Read tool.
- [Harness] `pipeRepo()` writes every plan as `# Plan: <slug>\n` (`test/dashboard.test.mjs:2679`), and its launcher has only an optional `--describe)` case (2680-2682). The launch case needs plan files with lane lines and a launcher with a `--fast)` line. Say that the test writes those files again after `pipeRepo()`, or extend `pipeRepo()` with an options argument. Also, the two-call launch case (one call per lane) must sort `argsLog()` lines, as the existing case at line 2789 does. The two spawns do not finish in a fixed order.
- [Harness] "its run report removed between the launches, so the plan can launch again". The recording launcher writes no report, and `/api/launch` with the queue off has no report check (`server.mjs:7655-7664`). The step does nothing; remove it or say why it is there.
- [Test flake] `fastLaunchOf()` "the file changed (new `mtimeMs`)". Two quick writes can give the same mtime on some file systems. Set the mtime with `utimesSync` in the test.
- [Scope / owner question] The plan holds a non-empty `## Questions for the owner`. For a Waits-for (not go) start, `notNow()` does not check owner questions (`server.mjs:4042-4051`), so with option A the plan starts by itself while the question text is still in it. Remove the question and its section when the owner answers, before the Waits-for line can become true.
- [Contracts list] The list of `plan-meta.json` writers leaves out `apps/scout/scout.mjs:486` (`{ ...m[e.slug], status: 'resolved' }`, keeps every key) and `:536` (a new slug only). Both keep `lane`. Add them for completeness.
- [Browser test] "the old app on http://127.0.0.1:4899" does not show the made-up `demo-api` project, so the before/after compare there shows nothing. Plan 3c (line 175) uses the expected results as the "before" side. Do the same, and never click on 4899.

### Edge cases the plan should address
- A stale `lane: "full"` pick. `/api/lane { lane: 'full' }` is accepted for a plan whose lane line is full or missing, and it stays after the plan is planned again as `fast`. The plan then runs full with no visible reason except `full (your pick)` — say whether this is the wanted behaviour, or store `full` only for a plan whose line is `fast`.
- The owner clicks "full" and then ▶ Launch at once. The page does not await the `/api/lane` POST before the launch POST, so with the queue off the launch can read `plan-meta.json` before the pick is saved. With the queue on, the pick is read at the start, which is correct. Note it, or disable ▶ Launch until the lane POST answers.
- A queued plan (in the launch line) whose pick changes before its start: the start uses the new pick (read in `launchPipeline()`). Say this in the docs paragraph.
- A lane line `full(x)` with no space, or a value with nested parentheses (`full (plan lane: full (R6 …))` from plan 3): covered by "first `(` to last `)`". Add the nested case to the unit tests.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (post-3c names checked against the 3c plan text; `genericRunInfo` claim is wrong)
- [x] Reference implementation mirrored, deviations justified (escA wording contradicts itself)
- [x] Breaking changes for changed symbols listed (consumer search done: `launchPipeline` 3 callers + go path, `/api/state` readers, `plan-meta.json` writers)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (200, 400, 403 cross-site, 404, 409; no tenants)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [ ] Never stop processes by name respected (stop by PID is stated; the test dashboard command lacks the throwaway HOME — blocking item)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node --test*`, `grep *`, `node .claude/scripts/changelog-validate.mjs*`; `routes-launch.test.mjs` exists only after 3c, which the Waits for line covers; step 7's `wc -l` has no rule)

```
Update the plan at .plans/20261210-144631-dashboard-lane-chip-and-switch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In "Browser test", Account and data: write the test dashboard command as `DASH_PORT=<free> QA_REPORTS_PORT=<free> HOME=<folder>/home DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`. Check that both ports are free. Before the first click, check that every project root of its /api/state is inside the test folder (apps/dashboard/AGENTS.md, "A test dashboard proves it is its own before it writes"). Never click on 4899. (evidence: plan line 208; apps/dashboard/server.mjs:67, :72)

SHOULD FIX:
1. In Breaking changes, say that only pipelineRunInfo() spreads parseReport() into run. genericRunInfo() builds run from status, outcome and links, so a generic launcher gets no run lane. Keep that claim out of the step 14 docs paragraph. (evidence: apps/dashboard/server.mjs:543, :631-640)
2. Make the escA text agree with steps 10 and 12: the page module builds its own escA from esc of ./text.js, and the call is fastLaneSwitch(p). Fix Decisions line 53 and Reference implementation line 93. (evidence: plan lines 53, 93, 152, 157)
3. Make the Wiring table import of routes/launch.mjs match step 7 (fastLaunchArg, fastLaunchOf). (evidence: plan lines 121, 149)
4. Do not show `⚡ fast` when the launch cannot be fast. When !p.fastLaunch or !p.hasPipeline, the chip says full ("the launcher of this project has no fast lane"), or shows nothing. Add a page test case. (evidence: plan lines 43, 154, 205)
5. Show the Lane switch only for `!p.run && !p.live`. Or say that the pick applies to the next ▶ Launch and not to ⟳ Resume. (evidence: plan lines 46, 155; server.mjs:7917 resume passes no lane)
6. Step 7: replace `wc -l apps/dashboard/routes/launch.mjs` with `grep -c "" apps/dashboard/routes/launch.mjs` or the Read tool. No allow rule matches wc. (evidence: .claude/settings.json:4-50; .claude/scripts/auto-pipeline.sh:71, :326-334)
7. Steps 8 and 9: say that the test writes the plan files with lane lines and the launcher with a `--fast)` line after pipeRepo() (or give pipeRepo() an options argument). Sort the argsLog() lines in the two-call case. Remove "its run report removed between the launches", or give its reason. (evidence: apps/dashboard/test/dashboard.test.mjs:2679-2682, :2789; server.mjs:7655-7664)
8. In the fastLaunchOf() unit case, set the new mtime with utimesSync. (evidence: plan line 171)
9. Contracts: add apps/scout/scout.mjs:486 and :536 to the plan-meta.json writers (both keep lane). (evidence: apps/scout/scout.mjs:486, :536)
10. Browser test "What to compare": use the expected results as the "before" side, as plan 3c does. 4899 does not show the made-up project. (evidence: plan line 209; .plans/20261207-154301-dashboard-routes-launch.md:175)
11. Say that the "Questions for the owner" section is removed when the owner answers, before the Waits for line can be met: the watcher's Waits-for start does not check owner questions. (evidence: apps/dashboard/server.mjs:4042-4051)

ADD THESE EDGE CASES:
- A stale lane: "full" pick on a plan that is planned again as fast. Either it is wanted, or /api/lane stores full only for a fast plan.
- The owner clicks "full" and then ▶ Launch at once: the launch can come before the lane POST is saved (queue off).
- A queued plan whose pick changes before its start uses the new pick. Say this in the docs.
- A unit case for a nested value: `full (plan lane: full (R6 risky path: src/auth/token.ts))` → why `plan lane: full (R6 risky path: src/auth/token.ts)`.

Do not change anything the validation did not flag.
```
