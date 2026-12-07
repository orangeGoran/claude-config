**Validation round:** 1

## Plan validation: 20261207-154301-dashboard-routes-launch.md

**Verdict:** APPROVE WITH CHANGES

Base checked: local `main` = `origin/main` = `33c4ac4` (the only local changes are under `.plans/`), so the line numbers below are the same on both.

### Blocking issues

- [Commands / headless allow rules] `node --check apps/dashboard/routes/launch.mjs` (How to verify, line 1) and the two `node --check` runs of step 5 have no allow rule. — `.claude/settings.json:4-49` allows `Bash(node --test*)`, `Bash(npm test*)` and some fixed `node <script>` rows, but no `node --check`. `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:68`) and the fixed rules of `write_run_settings()` (`auto-pipeline.sh:310-320`) have none either. The sibling plans already say so: `.plans/20261206-160714-dashboard-routes-sprints.md:110` and `.plans/20261206-210252-dashboard-routes-github.md:126` ("A headless run cannot run `node --check` or `node -e`"). — The run stops as BLOCKED at step 5 or at How to verify. — Fix: remove `node --check` from step 5 and How to verify. The module is loaded and checked by `node --test apps/dashboard/test/routes-launch.test.mjs`, and `server.mjs` is loaded by `node --test apps/dashboard/test/dashboard.test.mjs` (it starts the real server). Add a `grep` check for server names that were not changed to `ctx.` (as 3a step 2 does): `grep -n -w -E "<the LAUNCH_NEEDS names>" apps/dashboard/routes/launch.mjs`. Every hit must be `ctx.<name>`, a string, a comment or `LAUNCH_NEEDS`.
- [Browser test / unsafe compare] "What to compare: the old app on http://127.0.0.1:4899 (or a test dashboard of `main`)" (plan line 172), with the clicks of line 167-168: ▶ Launch, Remove from line, save the run cap in ⚙ Settings, Resume, Clean up, the launcher setup, Clear. — Port 4899 is the owner's real dashboard (`docs/plans-dashboard.md:16`), with the real HOME. `POST /api/launch-gate` writes `<CENTRAL>/launch-gate.json` (`server.mjs:3376`, `4656`, `7796`). That is the run cap of the whole computer. `/api/cleanup` runs the real `auto-pipeline.sh --cleanup` (`server.mjs:1681-1683`), and ▶ Launch or Resume start real runs. The made-up projects `demo`/`demo-gen` do not exist there, so the same clicks would hit real projects or not be possible. — The run could change the owner's real launch state, or start or clean up real runs. — Fix: remove the 4899 option. Compare two test dashboards, each with its own throwaway HOME and a free port: old code from `origin/main` with 3b merged, and new code from this worktree. Stop both by their PID.

### Non-blocking concerns

- [Tests / answer shape] The `GET /api/launch-gate` case expects `{ on: false, maxRuns: 7, gate: null, items: [] }`. The real handler answers `{ on, maxRuns, minFreePct: MIN_FREE_PCT, gapMs: GAP_MS, gate, items }` (`server.mjs:7595`). A `deepEqual` with the plan's object fails. — Suggestion: expect `{ on: false, maxRuns: 7, minFreePct: 20, gapMs: <fake ctx.GAP_MS>, gate: null, items: [] }`.
- [Breaking changes / consumers] The consumer grep (plan line 111) did not search `skills/`. `skills/bootstrap-project/scripts/verify.mjs:101` says "the JSON contract is in apps/dashboard/server.mjs (lanesFixPrompt)". After the move, that comment names the wrong file. — Suggestion: change it to `apps/dashboard/routes/launch.mjs (lanesFixPrompt)` and list it in Affected files and Breaking changes. It is a one-line comment in a global skill script, so it adds no rule. `skills/bootstrap-project/references/contracts.md:20` names only `runLauncher()`, so it stays true.
- [Browser test setup] The test needs a gate that holds, else ▶ Launch starts `demo-a` at once and "both show in line with `#1` and `#2`" is not true. The plan does not give the env: `DASH_WATCH_MS` > 0 (`queueOn()` needs it, `server.mjs:3389`), `DASH_LOAD_FILE` and `DASH_LAUNCH_GAP_MS` (rule "Server tests with the watcher on set the launch gate", `apps/dashboard/AGENTS.md`). It also does not give the start command. The allow rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`auto-pipeline.sh:68`), so `DASH_PORT=` must be the first word. It does not say what to do when a fixture command (for example `git worktree add` for the old code, or `kill <PID>`) is refused. — Suggestion: name the env. Use a busy `DASH_LOAD_FILE` (load above the cores) so both items wait in line. Start with `DASH_PORT=<port> HOME=<dir> … node apps/dashboard/server.mjs`. Add 3b's line: "A fixture command that the headless run refuses is not tried another way: write 'browser test not run: <command> refused'".
- [Scope / parent rule] `- **Waits for**: … 20261206-210252-dashboard-routes-github merged` has no code reason. Each ctx key "reused from 3b" (`chats`, `pipelineLive`, `prUpdateHeld`, `worktreeOf`) and from 3a (`STALE_RUN_MS`) is a plain server name that this plan could add itself. Parent item 3 says "Each waits for plan 2 …, not for the other child plans … the second one merges `main` first (`/merge-parent`)". Context line 37 says the wait is "the request", so it is not a silent decision. — Suggestion: keep it, because the caller confirms the wait. Change step 4 to "add each key of `LAUNCH_NEEDS` that `CTX` does not have". Then the plan stays correct when 3a or 3b merge in a different form.
- [Accuracy] Decisions line 44 says `GAP_MS` stays because "the watcher reads them". On `main`, only the moved code reads `GAP_MS` (`server.mjs:4728`, `4775-4776`, `7595`). The real reason is `envMs` (environment). — Suggestion: change the reason for `GAP_MS` to "comes from the environment through `envMs`", or move it with the other queue constants.
- [Tests / independence] The `POST /api/unqueue` case uses "the item of the case above". — Suggestion: give each case its own `fakeCtx()` with a fresh `mkdtempSync` CENTRAL (as 3a's `fakeCtx(over)`), and write the queue item in that case.
- [Tests / mirror] `test/routes-fleet.test.mjs:59` has "routes/fleet.mjs imports only Node built-ins and repo files". The plan does not mirror it for `routes/launch.mjs`, but the No npm dependencies rule asks for it. — Suggestion: add the same case.
- [Changelog] Step 11 gives only `audience: internal`. 3a and 3b give `kind: changed`, `scope: dashboard`, a `summary` and an `internal` text (`changelog-validate.mjs` needs both). — Suggestion: name them the same way.
- [Docs] `docs/roadmap.md:46` says "3c to 3f are not written yet". Step 10 fixes the line at run time. Until then the roadmap does not match the parent plan.

### Edge cases the plan should address

- The fake ctx of `clearGenericRun` / `/api/clear-run` must give `proj.logsDir` and `proj.stateDir` (the handler unlinks `<logsDir>/<slug>.log`, `runExitFile` and `runReportFile`, `server.mjs:1074-1076`), and `/api/lanes-all` must give `root` and `plansDir` for `lanesFixPrompt` (`server.mjs:330`). Otherwise the case throws, and the answer is not checked.
- A call that was not changed at one of the outside sites (for example `itemFile(` in `notNow()`, `server.mjs:4400`) throws a ReferenceError that the per-project `try/catch` of the watcher catches. Only a source-text test finds it. Add to the new `dashboard.test.mjs` case a check that `server.mjs` has no bare call `/(?<![.\w])(readQueue|queuedLaunch|itemFile|gateNow|withStartLock|loadLast|noteStart|launchPipeline|queueTick)\(/`, and no `launches.get(` without the `launch.` prefix.
- `launch.busy()` while a follow-up check is scheduled (`queueNext > 0`): `runTestTick()` must still wait for it. The e2e launch-queue tests cover this. Name one of them in Tests as the proof.
- The `launch` name: on `main`, `launch` is used only as an object key (`server.mjs:721`, `p.launch` at `4307`), so `const launch` is free. Keep it that way: a local `launch` variable in `watchProject()` would hide the module object.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (section 4581-4884; actions 963-1078; `cleanup` 1681; `runLanes`/`lanesFixPrompt` 319-344; the twelve rows at 7565, 7574, 7586, 7632, 7638, 7769, 7793, 7802, 7988, 7990, 8001, 8009; 25 `launch queue:` tests; the `launch-gate.mjs` header text)
- [x] Reference implementation mirrored, deviations justified (`launches` Map, `busy()`). The fleet "imports only built-ins" test is not mirrored (non-blocking).
- [ ] Breaking changes for changed symbols listed (consumer search done). `skills/bootstrap-project/scripts/verify.mjs:101` is missing. The `server.mjs` callers are complete: `listPlans` 688/721-722, `prUpdateBusy` 3879, `watchProject` 4385/4400/4415-4428, `startWatcher` 4567, `tickBusy` 4850, `runTestTick` 4856.
- [x] Wiring & registration matches the code. Every new key is declared above `const CTX` (7496). `startWatcher()` runs from `server.listen` (8409-8411), after the module is evaluated. No top-level synchronous call reaches `launch.*` before `const launch`.
- [x] Scope stays inside the goal; no open decision is taken silently (the 3b wait is the caller's request; see concern)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; local-only checks are unchanged; existing e2e cover the rows)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [ ] Never stop processes by name respected. The plan uses no pkill, but the browser-test compare against the real dashboard on 4899 is unsafe (blocking).
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. `node --check` has no allow rule.

ctx key audit (moved code against the plan's lists): the actions functions read `chatEnd`, `ENV`, `relatedEnv`, `allProjects`, `pipelineModes`, `pipelineRunInfo`, `genericRunInfo`, `runExitFile`, `runReportFile`, `loadRuns`, `saveRuns`. `cleanup` reads `ENV`, `loadSummaries`, `saveSummaries`. `runLanes`/`lanesFixPrompt` read `ENV`, `tilde`. The queue reads `loadJson`, `listPlans`, `pipelineLive`, `genericRunInfo`, `PENDING_MS`, `STALE_RUN_MS`, `GAP_MS`, `chats`, `fence`, `prUpdateHeld`, `worktreeOf`, `loadMeta`, `invalidateState`, `queueOn`, `holdsLock`, `takeLock`, `allProjects`, `TEST_TICK`, `LOST_LOCK`, `CENTRAL`. The rows read `json`, `planPost`, `safeName`, `text`, `logHistory`, `PR_UPDATE_BUSY`. All are in the plan's new or reused lists. I found no missing key.

```
Update the plan at .plans/20261207-154301-dashboard-routes-launch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove `node --check apps/dashboard/routes/launch.mjs` from How to verify, and the two `node --check` runs from step 5: no allow rule matches them in a headless run (evidence: .claude/settings.json:36 allows only `node --test*`; .plans/20261206-160714-dashboard-routes-sprints.md:110 says the same). Let `node --test apps/dashboard/test/routes-launch.test.mjs` load the module, and `node --test apps/dashboard/test/dashboard.test.mjs` load server.mjs. Add a grep check after step 3: `grep -n -w -E "<LAUNCH_NEEDS names>" apps/dashboard/routes/launch.mjs`. Every hit is `ctx.<name>`, a string, a comment or LAUNCH_NEEDS.
2. In the Browser test, remove "the old app on http://127.0.0.1:4899". Compare two test dashboards only, each with its own throwaway HOME and free port: old code = origin/main with 3b merged, new code = this worktree. Stop both by their PID. The clicks (save the run cap, Clean up, Launch, Resume, Clear) write the real launch-gate.json and start or clean real runs on the owner's dashboard (evidence: server.mjs:3376, 4656, 7796, 1681-1683; docs/plans-dashboard.md:16).

SHOULD FIX:
1. In the unit case for GET /api/launch-gate, expect the full answer `{ on: false, maxRuns: 7, minFreePct: 20, gapMs: <fake GAP_MS>, gate: null, items: [] }` (evidence: server.mjs:7595).
2. Change the comment at skills/bootstrap-project/scripts/verify.mjs:101 from "apps/dashboard/server.mjs (lanesFixPrompt)" to "apps/dashboard/routes/launch.mjs (lanesFixPrompt)". List it in Affected files and Breaking changes, and add `skills` to the consumer grep (evidence: skills/bootstrap-project/scripts/verify.mjs:101).
3. In the Browser test, name the env and the start command. Use `DASH_PORT=<free port> HOME=<dir> DASH_WATCH_MS=<n> DASH_LOAD_FILE=<busy load file> DASH_LAUNCH_GAP_MS=0 DASH_NO_OPEN=1 node apps/dashboard/server.mjs`: DASH_PORT must be the first word to match the allow rule. The load must be busy so that demo-a and demo-b both wait in line as #1 and #2. Add 3b's line: "A fixture command that the headless run refuses is not tried another way: write 'browser test not run: <command> refused' on the Done and Open lines and in the run report" (evidence: .claude/scripts/auto-pipeline.sh:68; apps/dashboard/AGENTS.md "Server tests with the watcher on set the launch gate"; server.mjs:3389).
4. In step 4, write "add each key of LAUNCH_NEEDS that CTX does not have yet". Do not depend on what 3a and 3b added (evidence: plan Decisions line 46).
5. Correct the reason for GAP_MS in Decisions: only the moved code reads it (server.mjs:4728, 4775-4776, 7595). It stays because envMs reads the environment.
6. Make each unit case self-contained: use a fresh fakeCtx and CENTRAL per case. The /api/unqueue case writes its own queue item and does not reuse "the item of the case above".
7. Add the case "routes/launch.mjs imports only Node built-ins and repo files", as test/routes-fleet.test.mjs:59 does.
8. In step 11, name `kind: changed`, `scope: dashboard`, `summary` and `internal`, as plans 3a and 3b do.

ADD THESE EDGE CASES:
- The fake projects give logsDir and stateDir (clear-run) and root and plansDir (lanes-all), so the cases reach the answer (server.mjs:1074-1076, 330).
- The new dashboard.test.mjs case fails on a bare call left at an outside site. Check that server.mjs has no `(?<![.\w])(readQueue|queuedLaunch|itemFile|gateNow|withStartLock|loadLast|noteStart|launchPipeline|queueTick)\(` and no `launches.get(` without `launch.`. The watcher's try/catch would hide a ReferenceError (server.mjs:4400, 4415-4428).
- Name one e2e launch-queue test as the proof that launch.busy() still makes runTestTick wait for a scheduled follow-up check (queueNext > 0).

Do not change anything the validation did not flag.
```
