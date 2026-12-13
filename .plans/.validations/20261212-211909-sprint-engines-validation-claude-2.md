**Validation round:** 2

## Plan validation: 20261212-211909-sprint-engines.md

**Verdict:** APPROVE WITH CHANGES

The round-1 edits hold up against the code: the resume lookup, the fake-context launch test, the focus rule, enginesFor() limited to LIVE_STATUSES, the no-imports test change and the dash.mjs import of `../engines.mjs`. One new blocking gap: the page harness that the plan's page test runs on cuts each sprint function out of `sprints.js` by name, so a new module-local `sprintEnginesHtml()` is missing in it, and every page test that paints a live sprint card throws.

### Blocking issues

- [Tests / Affected files] The page harness does not know the new `sprintEnginesHtml()` — `apps/dashboard/test/dashboard-page-helpers.mjs:9-35`: `ckSprintParts()` builds the harness from a fixed list of `pick(/^function <name>(...) \{…/)` regexes over the text of `features/sprints/sprints.js`, and it includes `sprintBoxHtml` (line 30) but no new function. Step 12 makes `sprintBoxHtml()` call the module-local `sprintEnginesHtml(s)` for each active, paused and proposed card. In the harness that name is not defined, so a ReferenceError comes from every harness call of sprintBoxHtml() or checklistHtml() with a live sprint. That breaks `features/sprints/dashboard-page-sprints-a.test.mjs`, `features/sprints/dashboard-page-sprints-b.test.mjs` (also the new step-14 test), `features/checklist/dashboard-page-checklist.test.mjs`, `test/dashboard-page-layout.test.mjs` and `test/dashboard-page-pr-modules.test.mjs` (all users of `ckSprintParts`/`sprintPage`, found by grep). Fix: add `apps/dashboard/test/dashboard-page-helpers.mjs` to Affected files and add a step: put `pick(/^function sprintEnginesHtml\(s\) \{[\s\S]*?\n\}$/m)` before the `sprintBoxHtml` pick in `ckSprintParts()` (the file has 69 lines). Write `sprintEnginesHtml` as a top-level `function sprintEnginesHtml(s) {` that ends with `\n}` so the regex finds it.

### Non-blocking concerns

- [Tests / launch harness] The fake-context launch test can work, but the plan does not name what the harness needs — `features/launch/routes-launch.test.mjs:65-75`: `chatEnd`, `relatedEnv`, `pipelineModes` and `pipelineRunInfo` are `never(...)` stubs that throw, and `runLauncher()` calls the first two (`routes.mjs:64,70`), `modeFlag()` calls `pipelineModes` (`routes.mjs:94`), and `resumeFlag()` calls `pipelineRunInfo` when the picked mode is unknown (`routes.mjs:119-121`). `projIn()` (`:80-84`) has no `launcherScript`, and `spawn('bash', …, { cwd: proj.root })` with a missing `proj.root` sends an `error` event that `runLauncher()` does not handle (`routes.mjs:69-88`). Suggestion: in the Tests bullet, say that the test overrides `chatEnd: () => {}`, `relatedEnv: () => ''`, `pipelineModes: () => [{ id: 'pr', flag: '--to-pr', default: true }]` and the fake `enginesEnv`, makes `proj.root` and a `launcherScript` in `ctx.dir`, passes a known `b.mode` to the resume row, and waits until the log has the expected count of lines (the child is detached, so its exit comes later; `l.launches` loses the key on exit 0). The two launcher calls of one launchPipeline() append to one log at the same time: compare the lines as a set, not in order. `allProjects: () => []` and `localRepos()` with no group are fine (`core/run-rules.mjs:35-37`). `ENV: process.env` is fine because the fake env spreads last (`routes.mjs:70`).
- [Tests / wrong file] The routes-launch Tests bullet ends with "sprintsState() items carry `engines` and four `engineChoices`. The route table has eleven `/api/sprint` rows." (plan line 142). The routes-launch harness has no sprints module; both checks belong to `routes-sprints.test.mjs` (the route count is already in step 7). Suggestion: move the two sentences to the routes-sprints bullet.
- [Edge / failure isolation] `enginesFor()` runs in each launch path (`launchPipeline()` from the watcher `watcher.mjs:264`, the line `routes.mjs:504`, POST `/api/launch` `routes.mjs:612`, and `/api/resume` `routes.mjs:658`). It calls `loadSprints()`, which also runs `noteRecover()` and stat calls (`features/sprints/routes.mjs:64-80`). An exception there would fail the launch. The line path catches it as a failed start (`routes.mjs:504`); the direct POST and resume paths do not. Suggestion: in step 8, wrap `features.sprints.enginesFor(...)` in try/catch and use null (the global env) on a throw, with one log line.
- [Behaviour / docs] A bad Engines line adds an error to `parseSprint().errors`. `activeSprints()` keeps only sprints with no errors (`features/sprints/routes.mjs:104`), so a typo in the Engines line also turns off the sprint's watcher step and holds until the line is fixed. A bad Kind line does the same today (`sprints.mjs:170-174`), so this follows the pattern. Suggestion: say it in step 16 ("The sprint file") so the owner knows that a bad Engines line stops the whole sprint, not only the engines.
- [Resume lookup] The worktree paths `<worktree>/.plans/<slug>.md` and `<worktree>/.plans/done/<slug>.md` assume the repo-relative `.plans/`, while `proj.plansDir` can be set elsewhere (`routes/registry.mjs:38`). For a pipeline project the launcher works in `.plans/`, so this matches today's launcher contract. Suggestion (optional): build the worktree path from `path.relative(proj.root, proj.plansDir)` when plansDir is inside the root, else `.plans`.
- [Focus rule] The rule at `features/checklist/panel.js:113-116` (return before `body._ck = key` while a `[data-sprint-engine]` select in `body` has the focus) fits the code: `byUser` paints still go through, and the next tick after blur paints because `_ck` was not set. The repaint after a pick (`renderChecklist(true)`) removes the focus, as the other sprint buttons do (`sprint-share.js:158-159`). No change needed.

### Edge cases the plan should address

- A throw in `enginesFor()` (a sprint folder that cannot be read, a race with `noteRecover()`) during a direct POST `/api/launch` or `/api/resume` — today the launch then fails with a 500 rather than falling back to the global env.
- Two launcher children of one launchPipeline() write to `_dashboard.log` at the same time — the test must match lines by plan, not by order.

### Checked and correct (round-1 focus)

- Resume lookup: `ctx.worktreeOf` is in LAUNCH_NEEDS (`launch/routes.mjs:22`) and the fake context (`routes-launch.test.mjs:64`). The real `worktreeOf()` gives the per-project or older worktree path (`routes/project-runs.mjs:41-44`). The slug is checked by `planPost`/`safeName`. The LAUNCH_NEEDS test (`routes-launch.test.mjs:94-104`) gets no new key.
- `launchPipeline()` reads the plan text only when `supports` today (`launch/routes.mjs:108-109`). Reading it always does not change `fastLaunchArg()`, which still needs `supports` (`fast-lane/fast-lane.mjs:69-71`). The group key change at `:111` is where the env goes.
- `enginesFor()` limited to LIVE_STATUSES: `LIVE_STATUSES` is exported (`sprints.mjs:15`) and already imported in `features/sprints/routes.mjs:12`. `parseSprintLine()` is exported (`sprints.mjs:31`), so step 6d's import works.
- The no-imports test is at `features/sprints/sprints.test.mjs:35-39`. No page file imports `sprints.mjs` (grep in `*.js`: none), so `../../engines.mjs` is never loaded by the browser. `engines.mjs` has no imports (`engines.mjs:1-2`), so the purity reason holds.
- `bin/dash.mjs` imports `../features/conductor/conductor.mjs` and `../core/board.mjs` (`bin/dash.mjs:34-35`). `../engines.mjs` resolves to `apps/dashboard/engines.mjs`, which is not a feature, so `KNOWN_USES` (`test/features.test.mjs:158`) does not change.
- Signatures: `engineEnv(engines, usage, now = Date.now())` (`engines.mjs:70`) gets a fourth parameter as stated. `env = () => engineEnv(load(), codexNow())` (`routes/engines.mjs:30`). CTX `enginesEnv: () => engines.env()` (`server.mjs:513`). `features` and `engines` are defined after CTX (`server.mjs:526,531`), but the arrow function reads them only at call time, as the other CTX keys do. `ENGINE_LABELS` and `ENGINE_VALUE_LABELS` exist for `engineChoices()` (`engines.mjs:19-27`).
- `sprintView()` spreads the parsed sprint (`sprints.mjs:420`) and `sprintsState()` spreads the view (`features/sprints/routes.mjs:242`), so `engines` reaches the ledger items. The `missing` entry (`:252-253`) has no `engineChoices`, so `sprintEnginesHtml()` gives ''.
- The route table has ten `/api/sprint` rows (`features/sprints/routes.mjs:552-574`), so eleven after the change. The header comment and the doc comment say "ten" (`:1`, `:26`).
- `sprintPropose()` keeps the old `kind` on a replace (`features/sprints/routes.mjs:302`), so the plan's "keeps the old engines" follows that pattern.
- `engine_line()` replaces only CR/LF in the note and cuts it at 160 characters (`.claude/scripts/auto-pipeline.sh:836-838`), so `sprint <name>; codex near its limit: …` prints unchanged.
- The conductor tool lines are at `features/conductor/conductor.mjs:314,319`. The contracts sentence is at `skills/bootstrap-project/references/contracts.md:79`.
- How to verify: every line is `node .claude/scripts/check-slot.mjs …`, allowed by `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`). No bare test runner.
- File sizes (wc -l): `launch/routes.mjs` 671, `features/sprints/routes.mjs` 581, `sprints.mjs` 543, `sprints.js` 590, `routes-sprints.test.mjs` 609, `dashboard-page-sprints-b.test.mjs` 525, `server.mjs` 728, `bin/dash.mjs` 411. After the change all stay under about 800 lines, but `server.mjs` gets only a changed key (no new section).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — the page harness `test/dashboard-page-helpers.mjs` is a consumer of the function list of `sprints.js` and is not listed
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local dashboard, no sign-in; 400/404/409 covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (steps and values from ENGINE_STEPS / ENGINE_VALUES)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-211909-sprint-engines.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add apps/dashboard/test/dashboard-page-helpers.mjs to Affected files and to step 12 or 14: in ckSprintParts(), add pick(/^function sprintEnginesHtml\(s\) \{[\s\S]*?\n\}$/m) before the sprintBoxHtml pick, and write sprintEnginesHtml as a top-level `function sprintEnginesHtml(s) {` that ends with a line `}`. Without it, every harness call of sprintBoxHtml()/checklistHtml() with a live sprint throws a ReferenceError (dashboard-page-sprints-a/-b, dashboard-page-checklist, dashboard-page-layout, dashboard-page-pr-modules). (evidence: apps/dashboard/test/dashboard-page-helpers.mjs:9-35)

SHOULD FIX:
1. In the routes-launch Tests bullet, name the harness needs: override chatEnd, relatedEnv, pipelineModes (and pass a known mode to the resume row so pipelineRunInfo is not called); make proj.root and a launcherScript in ctx.dir; wait for the expected count of log lines; compare the lines as a set. (evidence: features/launch/routes-launch.test.mjs:65-84; features/launch/routes.mjs:64,70,94,119-121)
2. Move "sprintsState() items carry engines and four engineChoices. The route table has eleven /api/sprint rows." from the routes-launch bullet to the routes-sprints bullet. (evidence: plan Tests, routes-launch bullet)
3. In step 8, wrap features.sprints.enginesFor(...) in try/catch; a throw gives null (the global env) and one log line, so a direct /api/launch or /api/resume never fails on a sprint read. (evidence: features/sprints/routes.mjs:64-80; features/launch/routes.mjs:612,658)
4. In step 16 ("The sprint file"), say that a bad Engines line is a sprint error, so the sprint's watcher step and holds stop until the line is fixed, as with a bad Kind line. (evidence: features/sprints/routes.mjs:104; features/sprints/sprints.mjs:170-174)

ADD THESE EDGE CASES:
- enginesFor() throws during a direct launch or resume: the launch uses the global env.
- Two launcher children of one launchPipeline() write the shared log at the same time: the test matches lines by plan.

Do not change anything the validation did not flag.
```
