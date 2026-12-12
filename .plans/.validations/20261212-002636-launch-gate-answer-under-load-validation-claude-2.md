**Validation round:** 2

## Plan validation: 20261212-002636-launch-gate-answer-under-load.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes landed (F1–F16 of the round-1 decision log are in the plan). Every named file, symbol and line I checked exists as stated. No blocking issue. The findings below are wrong "fails without" claims in Tests, an unspecified scope of `gateGet` that can make the unit tests interfere with each other, and a drift of the AGENTS.md Commands row from `.claude/bootstrap.json`.

### Blocking issues

None.

### Non-blocking concerns

- [Tests / revert claim] The "No unhandled rejection" case says it "Fails without the `.catch()` of step 5". That claim is false. `Promise.race([p, timer])` attaches its own `then(resolve, reject)` to the shared promise `p`, so a later rejection of `p` is always handled, even with no `.catch(() => {})`. The case still has a real job: it fails when the `.finally()` is put on a separate branch (the case that step 4 prevents) and when the failure is logged once per GET. — evidence: plan Steps 4–5 and Tests → Unit tests "No unhandled rejection"; current handler `apps/dashboard/features/launch/routes.mjs:541-555` — Change the "Fails without" text to "fails when the `.finally()` is a separate branch (an unhandled rejection) or with a log per GET (two lines)". Keep the step-5 `.catch(() => {})` as a harmless guard, or remove it, but do not claim that the test proves it.
- [Tests / revert claim] The "Env values" case says that `+v || 3000`-style parsing gives 0 or NaN. That is false: `+'' || 3000` and `+'abc' || 3000` both give 3000, so the case passes with that wrong parser. What `||` parsing really breaks is `'0'`: it gives 3000, not 0. The browser test depends on `'0'` (`DASH_GATE_ANSWER_MS=0`). — evidence: plan Tests "Env values"; `envMs()` at `apps/dashboard/server.mjs:313-317` — Add a route case for `DASH_GATE_ANSWER_MS='0'` with a held `listPlans`: the answer is `checking: true` at once. Correct the claim: `''` and `'abc'` catch the `Number(v ?? '3000')` style; `'0'` catches the `||` style.
- [Test determinism / placement] Step 4 says "In the same file, add `let gateGet = null;`" but does not say where. `lastGate` lives inside the `launchRoutes(ctx)` closure (`routes.mjs:350`). If `gateGet` goes at module level, the held `listPlans` promises of "The bound" and "The last check" cases never settle, and they stay in `gateGet` for the next case's `launchRoutes()` instance. That case then joins a check of another fake ctx, its own `listPlans` is never called, and the result depends on the order of the cases. — evidence: `apps/dashboard/features/launch/routes.mjs:349-350`; `routes-launch.test.mjs` makes a new `launchRoutes(ctx)` per case (for example lines 121, 138) — In step 4, put `let gateGet = null;` next to `let lastGate = null;` inside `launchRoutes()`.
- [Test determinism] The "Sharing" case says "after the test releases it, a third GET calls it again". `gateGet` becomes null only in the `.finally()` callback, which runs after the release in a later microtask. When the two first GETs already answered by the timer, the test has no promise to await. A third GET sent at once after the release can then still join the old check, so the case is flaky. — evidence: plan Step 4 (`.finally(() => { if (gateGet === p) gateGet = null; })`) — Say in the case: release, then await both first handler promises with a bound longer than the hold. Or, with a short bound, await one more tick (`await new Promise(setImmediate)`) after the release, before the third GET.
- [Step 5 precision] Today the handler's one `catch` logs every error: `readQueue()`, `loadGate()` and `gateNow()` (`routes.mjs:551-553`). Step 5 says the handler "does not log again" for a check failure. Read literally, an implementer can drop the log for `readQueue()` and `loadGate()` failures too. Step 5 also says to clear the timer only "when the check wins", so when the check rejects inside the bound, the timer stays pending. — evidence: `apps/dashboard/features/launch/routes.mjs:541-555` — In step 5, wrap only the race in its own try/finally: clear the timer in `finally` (win or reject), and send the 500 with no second log for that failure. Keep `console.log('launch queue: ' + redact(...))` for the other errors of the handler.
- [Docs / bootstrap drift] Step 11 edits the AGENTS.md row "Measure /api/state under load". `render.mjs` builds these rows from `.claude/bootstrap.json` `stack.extraCommands`, which still has `"cmd": "node apps/dashboard/state-load.mjs load <port>"`. The next `/bootstrap-project --upgrade` then shows the row as drift or puts the old text back. A headless run cannot write `.claude/`. — evidence: `skills/bootstrap-project/scripts/render.mjs:658`, `.claude/bootstrap.json:114-117` — Either add a step "(owner, by hand) in `.claude/bootstrap.json` `stack.extraCommands`, set the same cmd" and list it under Open items, or leave the AGENTS.md row as it is: the usage text and the header comment of `bin/state-load.mjs` already name the flag.
- [How to verify] The new `core/env.mjs` is read by `features.test.mjs` "core files do not import features or commands" (`apps/dashboard/test/features.test.mjs:239-253`). That test passes, because `env.mjs` imports nothing, but How to verify does not run it. The watcher files that the End-to-end section says "pass unchanged" (`watcher-waits`, `watcher-hold`, `watcher-tick`) are not in How to verify either. They depend on the `envFor()` change. — evidence: plan "How to verify"; plan End-to-end tests — Add `node --test apps/dashboard/test/features.test.mjs`. Say that the watcher files run in the full suite of `/skill-3-test`, one at a time.
- [Browser test] Stop by PID: `.claude/settings.json` `permissions.allow` and `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:78`) have no `kill` rule. The start command matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`. The stop is not verified: it can come from `run_in_background` (stop by task id), from `settings.local.json` or from the browser-test skill, and I cannot read those. — Name how the run stops the server (for example, started as a background task and stopped by its task id).

### Answers to the caller's focus questions

- core/env.mjs move: no test checks the import list of `server.mjs` or of `core/` beyond two things. `features.test.mjs:239-253` forbids `features/` and `bin/` imports from `core/`, and env.mjs has none. `routes-launch.test.mjs:88-92` allows `node:` and `../` imports, and `../../core/env.mjs` passes. `features.test.mjs:157` (`KNOWN_USES['server.mjs']`) is about feature imports only. No test reads `envMs` from the server source (`grep envMs` in the test folders finds none). Nothing in `apps/plans-mac`, `scripts/` or `restart.mjs` lists the core files. `server.mjs` has exactly the definition (313) and three calls (318, 319, 321), as the plan says. The move is safe.
- gateForGet promise chain: it is correct as written. `p` is used only inside the `.finally()` callback, which runs after the assignment. The failure is logged once, and the `.finally()` is on the stored chain. See the concern above about the step-5 `.catch()` revert claim and the `gateGet` scope.
- Internal consistency: Steps, Tests, Affected files and Browser test agree. Every changed file is in Affected files (env.mjs, env.test.mjs, server.mjs, routes.mjs, routes-launch.test.mjs, panel.js, page-modules-b.test.mjs, watcher-helpers.mjs, watcher-launch-queue.test.mjs, bin/state-load.mjs, dashboard-state.test.mjs, docs, AGENTS.md, changelog). Contracts match step 3: `gateView` gives the six keys that `watcher-launch-queue.test.mjs:398` checks. The 0-ms browser bound is sound: `listPlans()` of a pipeline plan awaits `pipelineLive()`, which awaits `processLines()`, an `execFile('ps')` (`apps/dashboard/routes/project-runs.mjs:48-60, 195`).

### Edge cases the plan should address

- A held check from one unit-test case must not reach another case (the `gateGet` scope, above).
- `DASH_GATE_ANSWER_MS='0'` must give an immediate `checking: true` (the `||` parsing mutation).
- A check that rejects inside the bound must clear its timer, so a test does not keep a 3-s timer alive.
- A `readQueue()` failure after a successful check must still give one `launch queue:` log line and the 500 answer.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `gateInfo`/`runningNow` users all start through `envFor()` in `watcher-helpers.mjs:118-128`; `dashboard-router.test.mjs:67` and `router.test.mjs` read only the status or the row; the conductor `envFor()` has no gate reader; Swift and page code do not read the route)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (GET only, local access unchanged; success, the bound, a failure, queue off)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (respected, but the AGENTS.md row drifts from `.claude/bootstrap.json`)
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (all have allow rules: `Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(grep *)`; no deny rule matches; two revert claims in Tests are wrong, see above)

```
Update the plan at .plans/20261212-002636-launch-gate-answer-under-load.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In step 4, put `let gateGet = null;` inside launchRoutes(), next to `let lastGate = null;`, not at module level. Otherwise the held checks of one unit-test case leak into the next case's launchRoutes() instance. (evidence: apps/dashboard/features/launch/routes.mjs:349-350)
2. In Tests "No unhandled rejection", change the "Fails without the .catch() of step 5" claim. Promise.race already handles a later rejection of the shared promise. Write that the case fails when the .finally() is a separate branch, or with a log per GET. (evidence: plan Steps 4-5; routes.mjs:541-555)
3. In Tests "Env values", correct the claim: `+v || 3000` gives 3000 for '' and 'abc'. Add a case DASH_GATE_ANSWER_MS='0' with a held listPlans that answers checking: true at once; that case fails with the || parsing. (evidence: apps/dashboard/server.mjs:313-317)
4. In Tests "Sharing", say how the test waits for the shared check to clear before the third GET: await the two first handler promises, or await one setImmediate after the release when the GETs answered by the timer. (evidence: plan Step 4 .finally callback)
5. In step 5, wrap only the race in its own try/finally: clear the timer in finally (win or reject), and send the 500 with no second log for the check failure. Keep the existing log line for readQueue() and loadGate() errors. (evidence: apps/dashboard/features/launch/routes.mjs:549-553)
6. Step 11 AGENTS.md row: add an "(owner, by hand)" step to change the cmd of "Measure /api/state under load" in .claude/bootstrap.json stack.extraCommands and list it under Open items, or drop the AGENTS.md row change. The rows are rendered from that file. (evidence: skills/bootstrap-project/scripts/render.mjs:658; .claude/bootstrap.json:114-117)
7. Add `node --test apps/dashboard/test/features.test.mjs` to How to verify (it scans the new core/env.mjs). Say that watcher-waits, watcher-hold and watcher-tick run in the full suite, one at a time. (evidence: apps/dashboard/test/features.test.mjs:239-253)
8. Browser test: name how the run stops the test dashboard by PID (for example, a background task stopped by its task id); settings.json has no kill allow rule. (evidence: .claude/settings.json permissions.allow; .claude/scripts/auto-pipeline.sh:78)

ADD THESE EDGE CASES:
- A held check of one unit-test case never reaches another case (gateGet scope).
- DASH_GATE_ANSWER_MS='0' gives an immediate checking: true.
- A check that rejects inside the bound clears its timer.
- A readQueue() failure after a successful check still logs one launch queue: line and answers 500.

Do not change anything the validation did not flag.
```
