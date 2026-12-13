**Validation round:** 3

## Plan validation: 20261212-211909-sprint-engines.md

**Verdict:** APPROVE WITH CHANGES

The round-2 edits hold up against the code. I found no blocking issue. Four small corrections remain (one wrong Hard-rules sentence, one stale contracts line, one untested catch path, one loose wording). There are two optional edge cases.

### What I checked in the round-2 edits

- Step 8 (sprintEnginesOf in `server.mjs`): today the CTX key is `enginesEnv: () => engines.env()` (`apps/dashboard/server.mjs:513`), and `engines` is declared after CTX (`server.mjs:531`). Because the arrow is lazy, a top-level `const sprintEnginesOf` next to it works with no TDZ problem. `features` is built at `server.mjs:526`, also after CTX, and is used lazily in the same way, as other keys already do (`sprintsLoad: (group) => features.sprints.load(group)`, `server.mjs:507`). `loadSprints()` already catches its own noteRecover errors (`features/sprints/routes.mjs:71`), but `ctx.ledgerNow().CONDUCTOR_IO.stat` at `routes.mjs:79` and the parse can still throw, so the try/catch makes sense. `server.mjs` has 728 lines; a 4–6 line helper next to an existing CTX key is a "small fix inside an existing section" (apps/dashboard/AGENTS.md, "A file stays under about 800 lines"), not a new section. OK.
- Step 9 (resume order): the resume row today is `runLauncher(proj, ['--resume', b.slug, resumeFlag(...)], [b.slug])` (`features/launch/routes.mjs:658`). `ctx.worktreeOf` is in LAUNCH_NEEDS (`routes.mjs:22`) and in the fake context (`routes-launch.test.mjs:64`). The order worktree `.plans/`, worktree `.plans/done/`, then `plansDir` is coherent. runLauncher(proj, args, slugs) at `routes.mjs:59` gets a fourth `env` parameter, and its only callers are launchPipeline (`routes.mjs:115`) and the resume row. OK.
- launchPipeline grouping: today the group key is `flag + '|' + fast` and the plan text is read only when `supports` is true (`routes.mjs:105-112`). The plan's change (always read the text, add `JSON.stringify(env)` to the key) fits. launchPipeline is exported (`routes.mjs:668`), so the fake-context test can call it directly. OK.
- Steps 12 and 14 (sprintEnginesHtml and the ckSprintParts pick): `features/sprints/sprints.js` uses top-level `function name(...) {` declarations that end with a `}` at column 0 (for example `sprintBoxHtml` at `sprints.js:448`). The regex `^function sprintEnginesHtml\(s\) \{[\s\S]*?\n\}$` matches that shape. ckSprintParts (`test/dashboard-page-helpers.mjs:10-36`) is the only place that cuts sprintBoxHtml out of the source. These files use it: sprintPage (`dashboard-page-helpers.mjs:62`), `features/checklist/dashboard-page-checklist.test.mjs:209,303,340`, and through sprintPage `test/dashboard-page-layout.test.mjs:24`, `test/dashboard-page-pr-modules.test.mjs:24` and both sprints page tests. So the list of five files in step 14 is complete. `ctx.escA` and `ctx.esc` become `escA` and `esc` through `.replaceAll('ctx.', '')` (`dashboard-page-helpers.mjs:9`), and sprintPage defines both (`dashboard-page-helpers.mjs:59`). OK.
- routes-launch.test.mjs setup: these fake-context keys are `never()` stubs: `chatEnd`, `relatedEnv`, `enginesEnv`, `pipelineModes` and `pipelineRunInfo` (`routes-launch.test.mjs:67-71`). runLauncher calls chatEnd and relatedEnv (`routes.mjs:64,70`). `allProjects` gives `[]` (`:37`), so `localRepos` is safe. dashLog makes `autoRunsDir` (`routes.mjs:51-54`). resumeFlag calls `pipelineRunInfo` only when the picked mode is unknown (`routes.mjs:119-121`). The overrides the plan names are the right ones and are complete. With the temp launcher, fastLaunchOf gives false, so no `loadMeta` call happens. OK.
- Start paths bullet: `startFromLine()` calls launchPipeline (`routes.mjs:504`), and the watcher calls `launch.launchPipeline` (`features/watcher/watcher.mjs:264`). `dash launch` does not call launchPipeline itself: it writes a go record that the watcher starts at `watcher.mjs:264` (`features/conductor/routes.mjs:701`). See non-blocking item 4.
- How to verify: all 11 test files exist. Every line is `node .claude/scripts/check-slot.mjs …`. That form has an allow rule in `.claude/settings.json:38` and in `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:81`), and no deny rule matches it (`.claude/settings.json:55-70`). Each command can fail (a missing pick throws a ReferenceError; the env group test fails when the key lacks the env). OK.
- Other references I checked: the sprint route rows are ten today, and the test name and header comment say so (`routes-sprints.test.mjs:109`, `features/sprints/routes.mjs:26`). The `parseSprintLine` export is at `features/sprints/sprints.mjs:31`. The no-imports test is at `sprints.test.mjs:35`. These engines.mjs exports exist: `ENGINE_STEPS`, `ENGINE_VALUES`, `ENGINE_LABELS`, `ENGINE_VALUE_LABELS`, `cleanEngines`, and `engineEnv(engines, usage, now)` (`apps/dashboard/engines.mjs:5-77`). The focus rule fits the existing `selectionIn` guard pattern (`features/checklist/panel.js:113`). The doc sections exist (`docs/plans-dashboard.md:206`, `:840`).

### Blocking issues

None.

### Non-blocking concerns

1. [Global rules / discrepancy] The Hard rules bullet says "Global rules affect every project: not touched (no change to the root `CLAUDE.md` or `skills/`)". But step 16 and Affected files change `skills/bootstrap-project/references/contracts.md`, which is under the symlinked `skills/` folder. Evidence: plan Hard rules, line 27, vs. step 16 and Affected files, line 74. Suggestion: write "one sentence in `skills/bootstrap-project/references/contracts.md` (a reference file of a global skill), short and generic, with no project values".
2. [Docs / contracts] Step 16 updates only the AUTO_PIPELINE_ENGINE_NOTE sentence. Two more places in the same file still say the env comes only from `engines.json`. Line 23 reads "the dashboard `launch` route sets the env values from `engines.json`". Line 79 reads "set by the plans dashboard (`engines.json`) on each launch and resume". After this plan, both are incomplete. Evidence: `skills/bootstrap-project/references/contracts.md:23` and `:79`. Suggestion: add "or the Engines line of the plan's sprint" in both places.
3. [Tests for logic changes] The catch path of sprintEnginesOf (a throw from the sprint read becomes null and one log line) lives in `server.mjs`, and no test covers it. The fake-context tests use their own `enginesEnv`, and the e2e test never makes the read throw. Evidence: step 8 and the Tests section. Suggestion: put the try/catch inside `enginesFor()` in `features/sprints/routes.mjs`, which already imports `redact` (`routes.mjs:18`) for the log line. Add a routes-sprints test: a `CONDUCTOR_IO.stat` that throws gives null. `server.mjs` then stays a one-line change (`enginesEnv: (proj, planText) => engines.env(proj.group && planText ? features.sprints.enginesFor(proj.group, planText) : null)`). This also covers a removed sprints feature, if you use optional chaining.
4. [Wording] The Start paths bullet says "`dash launch` also call[s] launchPipeline()". In fact `dash launch` writes a go record, and the watcher starts it through launchPipeline (`features/conductor/routes.mjs:701`, `features/watcher/watcher.mjs:264`). Suggestion: "`dash launch` (a go record that the watcher starts) also ends in launchPipeline()".
5. [Harness] The fake-context launch test spawns detached children that write `_dashboard.log` under `ctx.dir`, and the `child.on('exit')` handler reads that log (`routes.mjs:73-87`). `ctx.done()` is a plain `rmSync(..., { force: true })` (`routes-launch.test.mjs:32`). Removing the folder while a child still writes can fail with ENOTEMPTY (apps/dashboard/AGENTS.md, "A server test tears down with `test/teardown.mjs`"). Suggestion: wait until each launcher log line appears and the child has exited (the script ends right after its echo) before `done()`, or remove the folder with `RM_RETRY`.

### Edge cases the plan should address

- A resume after the worktree was removed and the plan moved to the main checkout's `.plans/done/`: step 9's last fallback is `<plansDir>/<slug>.md`, so such a plan gets the global env. It is rare (a resume normally needs the worktree). Either add `<plansDir>/done/<slug>.md` as a fourth path, or say in step 9 that this case gets the global env.
- `JSON.stringify(env)` as a group key relies on the same key order for each plan. engineEnv builds the object in a fixed order, so this holds, but one sentence in step 9 ("engineEnv() gives the keys in a fixed order") keeps a later change from silently splitting the groups.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: enginesEnv in `server.mjs`, `features/launch/routes.mjs`, `routes-launch.test.mjs`; runLauncher callers `routes.mjs:115,658`; sprintBoxHtml harness users)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 (local, no sign-in: not applicable) / 404 / another scope per endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected (the Hard rules bullet says `skills/` is not touched, but step 16 touches it; item 1)
- [ ] Never stop processes by name respected (yes); Tests for logic changes respected (the catch path of step 8 has no test; item 3)
- [x] Docs: current state only respected (with item 2)
- [x] Contracts respected (ENGINE_STEPS and ENGINE_VALUES imported, not copied)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-211909-sprint-engines.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In Hard rules, change the "Global rules affect every project" bullet: step 16 changes skills/bootstrap-project/references/contracts.md (a file under the symlinked skills/ folder). Say it is one short, generic sentence with no project values. (evidence: plan line 27 vs step 16 and Affected files line 74)
2. In step 16, also update skills/bootstrap-project/references/contracts.md line 23 ("sets the env values from engines.json") and line 79 ("set by the plans dashboard (engines.json) on each launch and resume") so they name the Engines line of the plan's sprint too. (evidence: skills/bootstrap-project/references/contracts.md:23, :79)
3. Move the try/catch of step 8 into enginesFor() in features/sprints/routes.mjs (a throw gives null and one redacted log line), add a routes-sprints test where CONDUCTOR_IO.stat throws and enginesFor gives null, and keep server.mjs to the one CTX key change. Update step 6(d), step 8, Affected files and the Tests section. (evidence: server.mjs:513, features/sprints/routes.mjs:18,79)
4. In the Tests "Start paths" bullet, say that dash launch writes a go record which the watcher starts through launchPipeline(), not that dash launch calls launchPipeline() itself. (evidence: features/conductor/routes.mjs:701, features/watcher/watcher.mjs:264)
5. In the routes-launch.test.mjs bullet, wait until each launcher child has exited (or remove the folder with RM_RETRY) before ctx.done(), so the folder is not removed while a child still writes the log. (evidence: features/launch/routes.mjs:73-87, routes-launch.test.mjs:32)

ADD THESE EDGE CASES:
- A resume whose worktree is gone and whose plan is in <plansDir>/done/: add it as a fourth path in step 9, or state that it gets the global env.
- State in step 9 that engineEnv() gives the env keys in a fixed order, so JSON.stringify(env) is a stable group key.

Do not change anything the validation did not flag.
```
