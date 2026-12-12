**Validation round:** 4

## Plan validation: 20261212-211909-sprint-engines.md

**Verdict:** APPROVE WITH CHANGES

The round-3 edits match the code. I found no blocking issue. Seven small points remain: four in the text and three about how the tests are written.

### Blocking issues

None.

### Round-3 edits checked against the code

- setSprintEngines() removes every Engines line and writes one. This is consistent with parseSprint(), which keeps only the first header value (`features/sprints/sprints.mjs:149-150`, `!(m[1] in head)`). The same fence and `## ` rules as setSprintHeader() (`sprints.mjs:287-301`) can be reused. OK.
- POST /api/sprint/engines gives 409 when the file has two Engines lines. This fits the mirror of sprintDeadline() and the `no(409, …)` pattern (`features/sprints/routes.mjs:358,397`). OK. Because the route refuses that file, the de-duplication in setSprintEngines() is only a safety net (the unit tests cover it). This is fine.
- The try/catch is now in enginesFor(). `redact` is already imported (`routes.mjs:18`), and the log pattern exists (`routes.mjs:365`). `parseSprintLine` is exported by `sprints.mjs:31`. A throwing `CONDUCTOR_IO.stat` reaches the catch: loadSprints() catches only noteRecover() (`routes.mjs:71`); the `stat` at `routes.mjs:79` is not caught. OK. See the non-blocking note about how the test is set up.
- Can the fake ctx provide a throwing stat? Yes. `fakeCtx(over)` lets a test replace any key (`routes-sprints.test.mjs:65`). The module reads `ctx.ledgerNow().CONDUCTOR_IO` at each call, so a test can replace `ctx.ledgerNow` after fakeCtx() has made the folder.
- server.mjs keeps one CTX line. The current key is `enginesEnv: () => engines.env()` (`server.mjs:513`). `features` is made at `server.mjs:526`, and `engines` at `server.mjs:531`. Both are read lazily inside the arrow, so step 8's line works. `features.sprints` is the object that sprintsRoutes() returns (the existing `sprintsLoad: (group) => features.sprints.load(group)` at `server.mjs:507` uses the same path). OK.
- The resume order now has a fourth path `<plansDir>/done/`. Today the resume row passes no plan text (`features/launch/routes.mjs:653-660`). The four paths are clear, and `ctx.worktreeOf` is already in LAUNCH_NEEDS (`routes.mjs:22`). OK.
- RM_RETRY teardown: `RM_RETRY` is exported by `apps/dashboard/test/teardown.mjs:24`. Feature tests already import that file (`features/insights/dashboard-insights.test.mjs`, `features/checklist/dashboard-ledger.test.mjs`), and `test/` is not a feature, so KNOWN_USES does not apply. Today routes-launch.test.mjs uses a plain `rmSync(dir, { recursive: true, force: true })` (`routes-launch.test.mjs:32`); the new test adds the import. OK.
- The Hard rules line about skills/ (plan line 27) now names the contracts.md edit. That edit is generic: the file already names `apps/dashboard/engines.mjs`. No test checks this sentence: `test/bootstrap-project-finish.test.mjs:252-255` checks only the finish lines. OK.
- The contracts.md edits in step 16: see the first non-blocking note.

### Non-blocking concerns

- [Docs/contracts] contracts.md names `engines.json` as the env source in three places, but step 16 updates only "the env row". The places are row 23 (`AUTO_PIPELINE_ENGINE_CODE_REVIEW`, `_TEST_REVIEW`, `_NOTE`: "sets the env values from `engines.json`"), row 24 (`AUTO_PIPELINE_ENGINE_IMPLEMENT`, `_TEST`: "sets them from `engines.json`") and the paragraph at line 79 ("set by the plans dashboard (`engines.json`) on each launch and resume"). Evidence: `skills/bootstrap-project/references/contracts.md:23`, `:24`, `:79`. Suggestion: name all three places in step 16, or row 24 and line 79 stay half-true.
- [Tests/harness] routes-launch.test.mjs has no `until()`. Its imports are only node built-ins, `./routes.mjs` and `../../core/router.mjs` (`routes-launch.test.mjs:6-12`). The helpers that export `until` are `features/watcher/watcher-helpers.mjs:790` and `features/conductor/conductor-helpers.mjs:592`, and both are feature files. An import from `features/launch/` would be a new cross-feature use, and `test/features.test.mjs` (KNOWN_USES) would fail. Suggestion: say "a local `until()` poll in the test file". Also give the test a clear signal that the children exited before rmSync. One way is to poll `launches` until the slugs are gone: runLauncher() deletes a key on exit code 0 (`launch/routes.mjs:82`).
- [Tests/harness] The throwing-stat test of enginesFor() has two set-up needs that the plan does not state. (1) fakeCtx() binds `CONDUCTOR_IO: IO` inside `ledgerNow` (`routes-sprints.test.mjs:52`), and `dir` exists only after fakeCtx() runs. So the test must replace `ctx.ledgerNow` after fakeCtx(), not through `over`. (2) The stat runs only for an existing `<name>.md` (`routes.mjs:76-79`): with no sprint folder, `readdirSync` returns `[]` with no stat (`routes.mjs:68`), and the test would pass for the wrong reason. Suggestion: write the sprint file first (writeSprint()), then put a stat that throws in place.
- [Consistency] Affected files says the CTX key becomes `(proj, planText) => engines.env(features.sprints.enginesFor(proj.group, planText))`, with no `proj` guard (plan line 70). Step 8 has `proj ? … : null` (plan line 121). Breaking changes says "A call with no arguments gives the global env" (plan line 108), and that is true only with the guard. Suggestion: copy step 8's line into Affected files.
- [Spec gap] Step 4 says parseSprint() gives `engines: {}` when the line has an error. It does not say what `engines` is when there are two Engines lines (the duplicate error). The enginesFor() tests expect null for a "bad Engines line", and step 16 says such a sprint gets the global engines. Suggestion: state that two Engines lines also give `engines: {}`.
- [File size] `features/sprints/routes-sprints.test.mjs` has 609 lines (`wc -l`). Step 7 adds about 20 cases (POST engines: 200, remove, five 400s, 404, two 409s and the race; propose; eight enginesFor() cases plus the throw; sprintsState()). This can take the file close to the 800-line rule of `apps/dashboard/AGENTS.md`. Suggestion: put the new tests in a new `features/sprints/routes-sprints-engines.test.mjs`, or name the split as an open item. The new file reuses the fakeCtx pattern and is added to How to verify.
- [Headless allow] The Browser test starts the server "with a throwaway HOME". The allow rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`.claude/scripts/auto-pipeline.sh:81`). A command that starts with `HOME=…` does not match it; the HOME value must come after `DASH_PORT=…`. Suggestion: write the full command, with `DASH_PORT=<port> HOME=<tmp> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`.

### Edge cases the plan should address

- A sprint file with two Engines lines: say what `engines` value parseSprint() gives. Otherwise enginesFor() could use the first line while the card shows `global`.
- In the throwing-stat test there must be a sprint file. Otherwise the stat never runs, and the test passes without testing the catch.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (checked: `engines.mjs`, `routes/engines.mjs:30`, `server.mjs:507,513,526,531`, `sprints.mjs:9,31,149-150,287`, `features/sprints/routes.mjs:18,64-92,550-580`, `features/launch/routes.mjs:22,59-116,653-660`, `test/teardown.mjs:24`, `dashboard-page-helpers.mjs:10,30`, `contracts.md:23,24,79`, `auto-pipeline.sh:39,821-841`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: enginesEnv in server.mjs, launch/routes.mjs and its test; engineEnv in routes/engines.mjs and its test)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local dashboard, no sign-in; 400/404/409 are covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (contracts.md edit is generic and named in Hard rules)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (ENGINE_STEPS and ENGINE_VALUES are imported, not copied)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38` and `RUN_EXTRA_ALLOW`)

```
Update the plan at .plans/20261212-211909-sprint-engines.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In step 16, update all three places in contracts.md that name engines.json as the env source: row 23, row 24 ("sets them from `engines.json`") and the paragraph at line 79 ("set by the plans dashboard (`engines.json`)"). (evidence: skills/bootstrap-project/references/contracts.md:23,24,79)
2. In the routes-launch.test.mjs Tests bullet, say that until() is a local poll in the test file. Do not import it from watcher-helpers.mjs or conductor-helpers.mjs: a cross-feature import fails KNOWN_USES in test/features.test.mjs. Also say that the test waits until `launches` no longer holds the slugs (the children exited) before rmSync(dir, RM_RETRY). (evidence: features/launch/routes-launch.test.mjs:6-12; features/launch/routes.mjs:82)
3. In the enginesFor() throw test, say that the test first writes a sprint file, and then replaces ctx.ledgerNow after fakeCtx() with one whose CONDUCTOR_IO.stat throws. The stat runs only for an existing <name>.md, and `over` cannot see the temp dir. (evidence: features/sprints/routes-sprints.test.mjs:52,65; features/sprints/routes.mjs:68,76-79)
4. In Affected files, write the CTX line as in step 8, with the `proj ? … : null` guard. (evidence: plan lines 70 and 121)
5. In step 4, state that two Engines header lines also give `engines: {}`. (evidence: features/sprints/sprints.mjs:149-150)
6. Put the new route tests in a new file features/sprints/routes-sprints-engines.test.mjs (and add it to How to verify), or name the split of routes-sprints.test.mjs (609 lines today) as an open item. (evidence: apps/dashboard/AGENTS.md "A file stays under about 800 lines")
7. In the Browser test, write the full server command with HOME after DASH_PORT: `DASH_PORT=<port> HOME=<tmp> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`. This keeps it inside the allow rule. (evidence: .claude/scripts/auto-pipeline.sh:81)

ADD THESE EDGE CASES:
- A sprint file with two Engines lines: parseSprint() gives engines {} and enginesFor() gives null.
- The throwing-stat test has a sprint file, so the stat really runs.

Do not change anything the validation did not flag.
```
