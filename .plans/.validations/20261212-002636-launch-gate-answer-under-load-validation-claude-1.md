**Validation round:** 1

## Plan validation: 20261212-002636-launch-gate-answer-under-load.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan is sound and its references are correct. `gateNow()`, `globalRunning()`, `lastGate`, the GET handler, `machineNow()`, `buildStateBody()`, `listPlans()`, `envFor()`, `gateInfo()`/`runningNow()`, the Settings `Promise.all`, the state-load flag parser and the test cases all exist where the plan says. There is one blocking problem: step 1 tells the implementer to parse the env values in two ways that contradict each other, and neither way matches the repo's `envMs()` rule. The other findings are a 500-character cut in the slow-log line, two env docs places that the plan leaves out, and some test hardening.

### Blocking issues

- [Discrepancies / Edge cases] Step 1 gives two env-parsing rules that contradict each other, and step 3 reuses them ("read like step 1") for the answer bound. Evidence: plan:88 says both `+process.env.DASH_GATE_SLOW_MS || 5000` (here `'0'` gives 5000, so `DASH_GATE_SLOW_MS=0` can never mean "always", and the slow-log unit test of plan:111 cannot pass) and "a `?? '5000'` default so '0' stays 0" (here `''` gives 0 and `'abc'` gives NaN). With the `??` form, `DASH_GATE_ANSWER_MS=''` gives a 0-ms bound, and `'abc'` gives `setTimeout(NaN)`, which is about 1 ms. Then every GET and every ⚙ Settings open answers `checking: true`, which is the wrong data, with no error. The repo already has the rule for this: `envMs()` in apps/dashboard/server.mjs:312-317 ("an env value that is not a finite number >= 0 gives the default"), used for `DASH_LAUNCH_GAP_MS`, `DASH_QUEUE_MS` and `DASH_GATE_FRESH_MS` (server.mjs:318-321). Fix: in step 1 and step 3, read both values with the `envMs` rule: trim the value; an empty value, or a value that is not a finite number ≥ 0, gives the default; `'0'` stays 0. Use a small local helper in routes.mjs that is read at call time (the reason for not using ctx stays as stated). Add a unit case: `DASH_GATE_ANSWER_MS='abc'` (and `''`) with a fast check answers `checking: false`.

### Non-blocking concerns

- [Edge cases] The slow-log line goes through `redact()`, which cuts text at 500 characters (apps/dashboard/core/watch.mjs:204, `.slice(0, 500)`). The plan's format (plan:88) puts every project first and `machine <ms> ms` last. With about 20 or more registered projects, the machine time and the slow projects at the end are cut off: that is the data the log is for. Suggestion: put the total and the machine time first, sort the projects by ms (slowest first), and show at most N of them (for example the 5 slowest). Add a unit case with many projects that checks the line still has `machine`.
- [Goal vs work] Context (plan:20) says "This plan adds a log line that names it" (the part of `listPlans()` that is slow). The log times each project's whole `listPlans()` call (plus its `pipelineLive()` calls) and the machine read only. It does not split the parts inside `listPlans()` (plan files, validations, sessions, `goList()`, `ps`; apps/dashboard/routes/project-runs.mjs:155-180). The measurement already shows that the machine read is fast (plan:17), so the log names the slow project, not the slow part. Suggestion: reword plan:9/20 to "names the slow project", or split the `pipelineLive()` time from the `listPlans()` time in each entry (both are already timed inside `globalRunning()`, so the work stays in scope).
- [Docs: current state only] Step 9 adds the new variables only to the "Launch queue" section. The doc's Environment table (docs/plans-dashboard.md:955-979, which already has `DASH_GATE_FRESH_MS` and `DASH_LOAD_FILE`) and the usage text of server.mjs (apps/dashboard/server.mjs:107-115) list every `DASH_*` variable. Add `DASH_GATE_ANSWER_MS` and `DASH_GATE_SLOW_MS` to both. Add server.mjs to Affected files; the restart Open item already covers it.
- [Contracts] Step 3 says "`gate` from `lastGate`" (plan:90). `lastGate` also has `maxRuns`, `lastStartAt` and `at` (routes.mjs:362). The Contracts section says the keys stay `cores, load, memFree, open, reason, running` (plan:53). Make step 3 say that both paths map to the same six keys, for example with one small `gateView(g)` helper. Let the "last check" unit case check `Object.keys(gate)` too.
- [Tests] For the page change, the plan has only a browser test. `gateHint()` is a closure inside `openSettings()` (apps/dashboard/features/settings/panel.js:211-214), so the new text and the `<n> s ago` math have no unit test. apps/dashboard/AGENTS.md says a page module "is a pure section when it can be" and has its own test. Suggestion: export a pure `gateHintText(gi, now)` from panel.js and test the cases `checking` with gate null, `checking` with gate set, normal, off, and no gi in the existing page test (apps/dashboard/test/page-modules-b.test.mjs imports panel.js). Clamp `n` at 0 against a negative age.
- [Tests] Step 8's new state-load runs do not say they pass `--max-state-ms=60000 --max-usage-ms=60000`. Without them the defaults (1000 / 100 ms, apps/dashboard/bin/state-load.mjs:63-64) can fail the "exit 0" run on a loaded test machine. Also: add the gate flag to the existing `ok` run (apps/dashboard/test/dashboard-state.test.mjs:304) instead of a new 3-s run, to keep the test cost low. Remember to add `'max-gate-ms'` to the allowed flag list (state-load.mjs:65).
- [Tests] For "no unhandled rejection" (plan:110), the plan does not say how the test catches one. Add a `process.on('unhandledRejection')` collector in that case (removed in `finally`) that must stay empty after the rejection settles, so the case fails when the rejection is not handled.
- [Edge cases] When N GETs share one check and all their bounds end before it fails, each GET logs the same failure (N `launch queue:` lines). Suggestion: catch and log once in `gateForGet()`, and let each handler attach only a no-op catch.
- [Browser test] Browser test (plan:135) uses "a test dashboard ... with the watcher on". With the watcher on and the real HOME, the test dashboard can take the watcher lock and start real plans from the real launch line. State that it runs with a throwaway HOME (the "made-up registry" implies this but does not say it). State that its start command begins with `DASH_PORT=`, so it matches the run allow rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (.claude/scripts/auto-pipeline.sh:78). Stop it by its PID.
- [How to verify] The watcher tests that depend on the `envFor()` change (`watcher-waits`, `watcher-hold`, `watcher-tick`; plan:118) are not in How to verify. The full suite covers them in the pipeline, so this is fine. Optional: name `node --test apps/dashboard/features/watcher/watcher-tick.test.mjs`. It also checks the `envFor()` source text (watcher-tick.test.mjs:141-142).

### Edge cases the plan should address

- A bad or empty `DASH_GATE_ANSWER_MS` / `DASH_GATE_SLOW_MS` (`''`, `'abc'`, `'-1'`) gives the default. It must not give a 0-ms or 1-ms bound.
- Many projects: the slow-log line still shows the machine time and the slowest projects after the 500-character cut of `redact()`.
- A GET that shares an in-flight check that started before a `POST /api/launch-gate` change: the top-level `maxRuns` is fresh (`loadGate()`), but `gate.open` comes from the older check. This is acceptable, but say so under Decisions.
- A shared check that fails after N bounded answers: log it one time, with no unhandled rejection.
- The `.finally()` that clears `gateGet` must be on the same promise chain that is stored and returned (`const p = gateNow(...).finally(() => { if (gateGet === p) gateGet = null; })`). A separate `p.finally(...)` branch is a second promise that nobody handles, and it raises an unhandled rejection when the check fails.

### Checked and correct (evidence)

- routes.mjs: `globalRunning` :325, `lastGate` :350, `gateNow` :355-364 (gives `at` and `rowsBy`), `machineNow` with `timeout: 5000` :306-317, GET handler :541-555 (500 with `launch queue:`), `LAUNCH_NEEDS` :19. `gateNow` has one outside caller, apps/dashboard/features/watcher/watcher.mjs:249, and its signature does not change. The file has 636 lines, so it stays under the limit of about 800.
- routes-launch.test.mjs: `fakeCtx` with `listPlans: never(...)` :66, the GET exact-object case :131, the LAUNCH_NEEDS source scan :94-104 (the plan adds no ctx key), the import scan :88-92 (`performance` is a global).
- project-state.mjs `buildStateBody()` :79-96 (a failed build is not kept); project-runs.mjs `listPlans` :155, `goList` :180, `processLines` :48, `pipelineLive` :57.
- panel.js `Promise.all` :197-203, `gateHint` :211-214. watcher-helpers.mjs `envFor` :118-129, `gateInfo` :246, `runningNow` :248. watcher-launch-queue.test.mjs Settings case :385-403 (`Object.keys(g.gate)` :398). The queue-off case :298-309 stays correct (gate null).
- Consumers of GET /api/launch-gate: panel.js, watcher-helpers, watcher-{launch-queue,waits,hold,tick} tests, dashboard-router.test.mjs:67 (status only), router.test.mjs (route rows only). No consumer in dash.mjs, skills/ or apps/plans-mac. The Breaking changes section is complete.
- dashboard-state.test.mjs runs its test server with the watcher off (apps/dashboard/test/dashboard-helpers.mjs:221), so the GET answers `on: false`, as plan:113 says.
- How to verify allow rules: `Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` and `Bash(grep *)` are in .claude/settings.json:25,41,49. No deny rule matches. The AGENTS.md row command is covered by `Bash(node apps/dashboard/state-load.mjs *)` (:50).
- The changelog fields `kind: fixed`, `audience: internal` and `scope: dashboard` match the existing entries (changelog.d/20261212-lead-guard-stdin-timeout.yaml).
- `crossSiteReason()` exists (server.mjs:199). docs/roadmap.md has no open decision about the launch gate.
- Not verified: the live measurements (plan:14-17) and ticket #203. Proof would be the plan's own curl run and `gh issue view 203`; neither was run in this review.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (except the env parsing; see Blocking)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (a local GET with no input; the bad-env case is missing)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (the page hint has no unit test; non-blocking)
- [ ] Docs: current state only respected (the Environment table and the server.mjs usage text are missing)
- [x] Contracts respected (state the six-key mapping)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-002636-launch-gate-answer-under-load.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In steps 1 and 3, replace the two contradicting env-parsing rules ("+x || 5000" and "?? '5000'") with the envMs rule of server.mjs: trim the value; empty, not a finite number, or < 0 gives the default; '0' stays 0. Read it at call time with a small local helper in routes.mjs. Add a unit case: DASH_GATE_ANSWER_MS='abc' and '' with a fast check answer checking: false. (evidence: plan:88, plan:90; apps/dashboard/server.mjs:312-321)

SHOULD FIX:
1. Put the total and the machine time first in the slow-log line, sort the projects slowest first and show at most 5. redact() cuts at 500 characters. Add a unit case with many projects that still has "machine". (evidence: apps/dashboard/core/watch.mjs:204)
2. Reword Goal/Context to say that the log names the slow project, not the slow part of listPlans(). Or log the pipelineLive() time apart from the listPlans() time of each project. (evidence: plan:9, plan:20; apps/dashboard/routes/project-runs.mjs:155-180)
3. Add DASH_GATE_ANSWER_MS and DASH_GATE_SLOW_MS to the Environment table of docs/plans-dashboard.md and to the usage text of server.mjs. Add server.mjs to Affected files. (evidence: docs/plans-dashboard.md:955-979; apps/dashboard/server.mjs:107-115)
4. In step 3, map both the in-time gate and the lastGate fallback to the same six keys (one gateView helper). Check Object.keys(gate) in the "last check" unit case. (evidence: routes.mjs:362, plan:53)
5. Export a pure gateHintText(gi, now) from panel.js and unit-test its five cases in apps/dashboard/test/page-modules-b.test.mjs. Clamp the age at 0. (evidence: panel.js:211-214)
6. In step 8, pass --max-state-ms=60000 --max-usage-ms=60000 with the gate runs. Add --max-gate-ms=60000 to the existing ok run instead of a new one. Add 'max-gate-ms' to the allowed flags. (evidence: dashboard-state.test.mjs:304; state-load.mjs:63-65)
7. In the "no unhandled rejection" case, collect process 'unhandledRejection' events and assert that none came. (evidence: plan:110)
8. Log a failed shared check one time (in gateForGet), not one time per GET that already answered. (evidence: plan:90)
9. In the Browser test, say that the test dashboard uses a throwaway HOME and a start command that begins with DASH_PORT=, and that it is stopped by its PID. (evidence: plan:135; .claude/scripts/auto-pipeline.sh:78)

ADD THESE EDGE CASES:
- An empty or bad DASH_GATE_ANSWER_MS / DASH_GATE_SLOW_MS gives the default, not a 0-ms or 1-ms bound.
- Many projects: the slow-log line keeps the machine time after the 500-character cut.
- A GET that shares a check started before a POST /api/launch-gate: the top-level maxRuns is fresh, gate.open may be older (say that this is accepted).
- The .finally() that clears gateGet is on the stored and returned chain, not on a separate branch that nobody handles.

Do not change anything the validation did not flag.
```
