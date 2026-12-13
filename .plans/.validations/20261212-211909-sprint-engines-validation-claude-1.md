**Validation round:** 1

## Plan validation: 20261212-211909-sprint-engines.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan is sound. Its symbols, files and start paths match the repo, and every start path (▶ Launch, the launch line, the watcher, `dash launch`, ⟳ Resume) goes through `launchPipeline()` or the resume row, so the overlay covers them all. Two test gaps block it. (1) An existing test fails as soon as `sprints.mjs` gets its import. (2) The new "group launcher calls by env" logic has no test that can fail, because the e2e test runs with the launch queue on.

### Blocking issues
- [Tests / breaking change] Step 4 adds `import … from '../../engines.mjs'` to `features/sprints/sprints.mjs`. The existing test `'sprints.mjs has no imports: pure helpers, no npm dependency (AGENTS.md hard rule)'` asserts `doesNotMatch(src, /^\s*import\s/m)`. — `apps/dashboard/features/sprints/sprints.test.mjs:35-39` — The test fails on step 4, and neither Breaking changes nor step 5 names it. — In step 5 (and in Breaking changes), change that test so that it allows only the one import `../../engines.mjs` (for example: each import path must equal `'../../engines.mjs'`), and keep the `require(`/`import(` check.
- [Tests that cannot fail] Step 9 makes `launchPipeline()` add `JSON.stringify(env)` to the group key, so plans of different sprints get separate launcher calls. The only test of it is the watcher-sprints e2e test ("One POST `/api/launch` with both … (two launcher calls)"). That server runs with the queue on: `envFor()` sets `DASH_WATCH_MS` and `DASH_QUEUE_MS` (`features/watcher/watcher-helpers.mjs:122,129`), `queueOn()` is `WATCH_MS > 0 && QUEUE_MS > 0` (`server.mjs:323`), and with the queue on `/api/launch` only writes queue items (`features/launch/routes.mjs:612-628`). `startFromLine()` then calls `launchPipeline(proj, [{ slug, mode }])` with one item at a time (`features/launch/routes.mjs:504`). — With the queue, you always get two launcher calls, so the test passes also when the env is left out of the group key, and the second plan silently gets the first plan's env (wrong engines). — Add a queue-off test that posts both plans in one `/api/launch` and checks one env line per plan. Use the watcher-off pattern of `features/fast-lane/dashboard-fast-lane.test.mjs:82-86`, or a fake-context test in `features/launch/routes-launch.test.mjs` with `queueOn: () => false`, a stub `enginesEnv` and a fake launcher. Add the file to Affected files and How to verify.

### Non-blocking concerns
- [Wiring / naming] Step 6(c) says "return `engines` and `setEngines` in the module object", and 6(d) defines `engines(group, planText)`. Server step 8 calls `features.sprints.engines(proj.group, planText)`. — `features/sprints/routes.mjs:576-580` — Say it plainly: `setEngines: sprintEngines` (the POST handler) and `engines: <lookup>`. Also update the key list in the doc comment of sprintsRoutes() (`routes.mjs:23-34`, "ten rows" → eleven, plus the two new keys).
- [Feature import rule] Step 10 says `dash.mjs` parses `--engines` into an object, but does not say how. `bin/dash.mjs` may import only the `conductor` feature (`KNOWN_USES` in `test/features.test.mjs:158`). If the implementer imports `parseEnginesLine` from `features/sprints/sprints.mjs`, `test/features.test.mjs:213-237` fails. — Say that dash.mjs checks the items with `ENGINE_STEPS`/`ENGINE_VALUES` from `../engines.mjs` (not a feature), or add the KNOWN_USES pair with its reason.
- [Contracts / docs current state] The plan changes the meaning of `AUTO_PIPELINE_ENGINE_NOTE` (it can now name the sprint) and says its consumers do not change. But the docs that describe the note say "why the dashboard set a step back to claude": `skills/bootstrap-project/references/contracts.md:79` and the comment at `.claude/scripts/auto-pipeline.sh:39` (the same line is in the template copy). — Update `contracts.md:79` (keep it generic). Mark the `.claude/scripts/auto-pipeline.sh` comment "(owner, by hand)", or list it as an open item; a headless run cannot write `.claude/`.
- [Status of the sprint] Step 6(d) `engines(group, planText)` takes any sprint with that name, also an `ended` sprint. A plan that still names an ended sprint (the warning card case, `sprints.js:474-483`) would keep the ended sprint's engines at launch. — Recommend: apply the overlay only for LIVE_STATUSES (proposed, active, paused), and add a unit test for an ended sprint → null.
- [Hardcoded values] The Engines error text in step 4 writes the step list by hand: `(steps: implement, test, code-review, test-review)`. — Build it from `ENGINE_STEPS.join(', ')` (AGENTS.md code rule: never hardcode a value that a module gives).
- [Plan consistency] The Deviation says that sprints.mjs imports `ENGINE_STEPS, ENGINE_VALUES and ENGINE_VALUE_LABELS`, but step 4 imports only the first two. engineChoices() lives in engines.mjs, so sprints.mjs does not need the labels. — Make the two lines agree (two imports).
- [Test harness / file size] The e2e test needs a sprint file with an Engines line, but `writeSprint()` has no option for it (`features/watcher/watcher-helpers.mjs:756-762`), and watcher-helpers.mjs is 790 lines (AGENTS.md: about 800). — Say that the test adds the Engines line in its own file (a write of the text after writeSprint(), or setSprintEngines()), and that it does not grow watcher-helpers.mjs.
- [E2E determinism] With the queue on, the two plans start at two separate checks of the launch line. — Wait with `settle()` for two engine log lines and compare them per plan (or as a sorted list), not by position. Give the plan's slug in the log line (add `$*` or the slug to the ENGINE_SCRIPT line) so each line maps to its plan.
- [Docs] Step 16 does not name the conductor paragraph in `docs/plans-dashboard.md:791` (the list of dash commands that the conductor uses) or the dash command table near `docs/plans-dashboard.md:816`. — Add `dash sprint-engines` (and `--engines`) to both.
- [Verification not done] Context says "11 open `from-pipeline` tickets read". I did not verify this; it needs `gh issue list`, which this review does not run.

### Edge cases the plan should address
- A sprint file with a bad Engines line: parseSprint() gives the error and `engines: {}`. The launch then uses the global env. Add a unit test of `engines(group, planText)` for this case.
- ⟳ Resume of a plan whose file is no longer in `<plansDir>` (moved or renamed) gives '' and the global env, while the first launch used the sprint env. Say this in the doc comment or in the docs.
- An open `<select>` on the sprint card: `renderChecklist()` paints `body.innerHTML` again when the /api/ledger answer changed (`features/checklist/panel.js:72-82`), which closes an open native dropdown in the middle of a pick. The Browser test should try a pick while a state tick comes.
- Two quick picks on two selects of the same card: only the changed select is disabled, so a second POST can read the file before the first write and get 409 `sprint changed, try again`. Say that the alert shows and the repaint shows the saved value; or disable all engine selects of the card while a POST runs.
- A plan of a proposed or paused sprint that the owner starts by hand with ▶ Launch gets that sprint's engines (with the LIVE_STATUSES rule above). Write that rule in the docs.
- The project has no group, or the plan has no Sprint line: null, global env (already planned; keep the test).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (engineEnv, env(), CTX enginesEnv `server.mjs:513`, sprintsRoutes return object, sprintDeadline, setSprintHeader, parseSprint, sprintText, parseSprintLine, runLauncher/launchPipeline/resume row, SPRINT_FLAGS/COMMANDS, conductor tool list `conductor.mjs:314,319`, writeSprint/sprintPlanText, ENGINE_SCRIPT test `watcher-tickets.test.mjs:42-73`)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): misses the "no imports" test `sprints.test.mjs:35-39`
- [x] Wiring & registration matches the code (declared, exported, imported, registered); the module object key names need clearer text
- [x] Scope stays inside the goal; no open decision is taken silently (Kind change and priority control stay in plan 2)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: route tests cover 200/400/404/409 (no auth, local dashboard); the env grouping in launchPipeline has no test that can fail
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (see the blocking test gap)
- [ ] Docs: current state only respected (contracts.md:79 note text; docs lines 791 and 816)
- [x] Contracts respected (values come from engines.mjs)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `.claude/settings.json:38`; no deny rule matches)

```
Update the plan at .plans/20261212-211909-sprint-engines.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 5 and in Breaking changes, change the existing test "sprints.mjs has no imports" so that it allows only the import '../../engines.mjs' and still refuses require( and import(; step 4 adds that import and the test fails as it is (evidence: apps/dashboard/features/sprints/sprints.test.mjs:35-39).
2. Add a queue-off test that posts two plans of different sprints in one POST /api/launch and checks one engine env line per plan. Use the watcher-off pattern of dashboard-fast-lane.test.mjs, or a fake-context test in routes-launch.test.mjs with queueOn false and a stub enginesEnv. Add it to Affected files and How to verify. The watcher-sprints e2e test runs with the queue on, so each launchPipeline() call gets one plan and the test passes also without the env in the group key (evidence: features/watcher/watcher-helpers.mjs:122,129; server.mjs:323; features/launch/routes.mjs:504,612; features/fast-lane/dashboard-fast-lane.test.mjs:82-86).

SHOULD FIX:
1. Name the module object keys plainly: setEngines = the POST handler sprintEngines, engines = the lookup engines(group, planText). Update the sprintsRoutes() doc comment key list and the row count (evidence: features/sprints/routes.mjs:23-34,576-580).
2. Say that bin/dash.mjs checks --engines and sprint-engines items with ENGINE_STEPS/ENGINE_VALUES from ../engines.mjs, not with a feature import; bin/dash.mjs may import only the conductor feature (evidence: apps/dashboard/test/features.test.mjs:158,213-237).
3. Update the AUTO_PIPELINE_ENGINE_NOTE description in skills/bootstrap-project/references/contracts.md:79 (the note can now name the sprint). Mark the matching comment in .claude/scripts/auto-pipeline.sh:39 "(owner, by hand)", or list it as an open item.
4. Apply the sprint overlay only for a sprint in LIVE_STATUSES (proposed, active, paused); an ended sprint gives null. Add a unit test (evidence: features/sprints/routes.mjs step 6(d); sprints.js:474-483 warning cards for ended sprints).
5. Build the step list of the Engines error text from ENGINE_STEPS, not by hand.
6. Make the Deviation and step 4 agree: sprints.mjs imports ENGINE_STEPS and ENGINE_VALUES only.
7. Say that the e2e test writes the Engines line in its own file and does not grow writeSprint() (evidence: features/watcher/watcher-helpers.mjs:756-762, the file is 790 lines).
8. In the e2e test, wait with settle() for both engine lines and match each line to its plan (add the slug or $* to the ENGINE_SCRIPT line); do not compare by position.
9. In step 16, also update the conductor paragraph and the dash command table of docs/plans-dashboard.md (evidence: docs/plans-dashboard.md:791,816).

ADD THESE EDGE CASES:
- A bad Engines line: parseSprint() gives the error and engines {}; engines(group, planText) gives null and the launch uses the global env (unit test).
- Resume of a plan whose file is gone from plansDir gives the global env; write it in the doc comment or the docs.
- A state tick repaints the checklist while a native select is open (features/checklist/panel.js:72-82); the Browser test tries a pick during a tick.
- Two quick picks on two selects of one card can give 409 "sprint changed, try again"; say what the owner sees, or disable all engine selects of the card during a POST.
- A plan of a proposed or paused sprint started by hand gets that sprint's engines; write the rule in the docs.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
