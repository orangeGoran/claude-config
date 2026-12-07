**Validation round:** 2

## Plan validation: 20261207-154301-dashboard-routes-launch.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-1 fixes hold. The browser-test setup keeps both plans queued as #1 and #2. The `busy()` case matches `queueTick()`. The step-5 grep lists every server name that the moved code reads. No blocking issue. Six small points remain: the stop and fixture commands of the browser test have no allow rule I can see, `QA_REPORTS_PORT` is missing, one unit case uses a file from another case, and three smaller ones.

### Checks of the round-1 edits (all hold)

- **The browser-test env keeps both plans queued.** `DASH_WATCH_MS=60000` with `QUEUE_MS` at its default makes `queueOn()` true (`server.mjs:3389`). `startWatcher()` returns before any timer when `TEST_TICK` is on (`server.mjs:4566`), so no tick runs by itself. `HOME=<folder>/home` moves `CENTRAL` and `watcher.lock` into the fixture, because `os.homedir()` reads `HOME` (`server.mjs:68,70,3400`). That lets `queueTick()` take its own lock with `takeLock()` (`server.mjs:4837`). `startFromLine()` then calls `gateNow()` → `machineNow()`, which reads `DASH_LOAD_FILE` with the shape `{ load, cores, memFree }` (`server.mjs:4673-4679`). With `{ load: 99, cores: 1, memFree: 50 }`, `gateCheck()` gives `CPU load 99.0/1` (`launch-gate.mjs:26`). `lastGate` is set, so `queuedLaunch()` gives `position` 1 and 2 with that reason (`server.mjs:4863-4869`). `hasPipeline` needs only `.claude/scripts/auto-pipeline.sh` (`server.mjs:266`), and `hasLanes` needs only `plan-lanes.mjs` (`server.mjs:267`). A fake script with no `--describe)` case gives `DEFAULT_MODES` (`server.mjs:301`).
- **The `busy()` case matches the flags.** The first `queueTick()` sets `queueing` and awaits `withStartLock()`. The second call finds `queueing` and sets `queueAgain` (`server.mjs:4834`). The first call's `finally` sets `queueNext = 1` and a `setTimeout(…, 0)` before `p` resolves (`server.mjs:4843-4845`). So `busy()` is true after `await p`. The follow-up check finds no queue folder (ENOENT → `[]`, `server.mjs:4636`) and returns at `if (!q.length)`, so `busy()` is false afterwards. This needs a fake `ctx` with `TEST_TICK: false` and `allProjects: () => []`.
- **The step-5 grep catches an unchanged server name.** I listed every free name of the moved code: the actions functions `server.mjs:966-1078`, `cleanup` `server.mjs:1681-1694`, `runLanes` and `lanesFixPrompt` `server.mjs:319-344`, the queue section `server.mjs:4589-4870`, and the twelve rows. Every server-declared name is in the grep list (`ENV`, `chats`, `listPlans`, `json`, `planPost`, `text`, `chatEnd`, `relatedEnv`, `pipelineModes`, `pipelineRunInfo`, `genericRunInfo`, `loadRuns`, `saveRuns`, `runExitFile`, `runReportFile`, `loadSummaries`, `saveSummaries`, `invalidateState`, `takeLock`, `LOST_LOCK`, `queueOn`, `TEST_TICK`, `GAP_MS`, `PENDING_MS`, `PR_UPDATE_BUSY`, `logHistory`, `loadJson`, `tilde`, `CENTRAL`, `loadMeta`, `holdsLock`, `fence`, `STALE_RUN_MS`, `pipelineLive`, `prUpdateHeld`, `worktreeOf`, `safeName`, `allProjects`). The other names come from imports (`redact`, `runningCount`, `localRepos`, the `launch-gate.mjs` helpers, `node:` modules). A bare hit, for example `listPlans(p)` with no `ctx.`, shows up. The check depends on a person reading each hit (see the non-blocking point).
- **The GET `/api/launch-gate` case fields** match `server.mjs:7595` (`on, maxRuns, minFreePct, gapMs, gate, items`).
- **The verify commands** are allowed: `Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` and `Bash(npm test*)` (`.claude/settings.json`). No deny rule matches them. `node --check` is gone.
- **The `verify.mjs` comment** is at `skills/bootstrap-project/scripts/verify.mjs:101`, as stated.

### Other claims checked

- The 25 `launch queue:` tests exist (`grep -c` gives 25).
- The section bounds (`server.mjs:4581` and `4885`) are correct. `planWaits` (`4876`), `tickBusy` (`4849`) and `runTestTick` (`4853`) are where the plan says.
- Every new `CTX` key is declared above `CTX` (`server.mjs:7496`). The highest one is `text` at `7434`. `startWatcher()` runs only from `server.listen` (`server.mjs:8411`). No top-level call to `listPlans`, `prUpdateBusy`, `watchProject` or `buildStateBody` runs before `const launch`.
- The consumers in `server.mjs` match **Breaking changes** exactly: `688`, `721-722`, `3879`, `4385`, `4400`, `4415-4428`, `4567`, `4850`, `4856`.
- No test cuts the moved code out of the `server.mjs` text. The source reads in `dashboard.test.mjs` are at `664`, `680`, `690`, `2249-2471`, `3472`, `3972`, `4067` and `5919`, and none of them reads a moved name.
- `contextProblems()` gives `'launch needs listPlans'` (`router.mjs:52`).
- The `lanes-all` prompt starts with `Add a plan lane checker to this repo` when one project is missing (`server.mjs:327`).
- `changelog-validate.mjs` accepts `kind: changed` and `audience: internal`, and it needs `summary` and `internal` (`changelog-validate.mjs:39-41,165-170`).
- The twelve rows are not next to each other in `ROUTES` (`7565`, `7574`, `7586`, `7632`, `7638`, `7769`, `7793`, `7802`, `7988`, `7990`, `8001`, `8009`). One spread at the place of the first row is safe, because `findRoute()` matches the exact path and `routeProblems()` refuses duplicates.

### Blocking issues

None.

### Non-blocking concerns

- [Commands / browser test] Three commands have no allow rule that I can see, in `.claude/settings.json` or in `auto-pipeline.sh` (`RUN_EXTRA_ALLOW` at line 68, `write_run_settings()` at lines 311-322): the stop by PID (`kill <pid>`), `git worktree add` for the old dashboard, and `git init` for the fixture repo. Also, `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` matches only the relative path from the run's cwd, so the old dashboard in another folder needs a `cd` (a compound command) or an absolute path that the rule does not match. The plan's "refused" line covers the fixture commands. It does not cover a refused stop after a dashboard started, and then a test dashboard stays alive. I cannot read `.claude/settings.local.json` or the owner's user settings, so these rules are not verified. Sibling plans 2 and 3b use the same wording. Suggestion: before a dashboard starts, confirm that its stop command is allowed. Else start it with Bash `run_in_background` and a short `timeout` (the tool stops it at the limit), and never with `pkill`.
- [Browser test] `QA_REPORTS_PORT` is missing from the start command. Plans 2 and 3b set it. Without it, each test dashboard tries to listen on 4898, which the owner's dashboard holds, and logs `QA reports server on port 4898: EADDRINUSE` (`server.mjs:73,8389-8390`). This does no harm, but it adds error noise and it is not the same as the sibling plans. Add `QA_REPORTS_PORT=<free port>` for each dashboard.
- [Tests] The `/api/unqueue` case says "with the queue on and the item of the case above". The header says that each case has its own `mkdtempSync` folder, so that item is not there. Write the item inside the case first (for example with `POST /api/launch` or `writeItem` through the route).
- [Breaking changes] The consumer grep result leaves out `skills/bootstrap-project/references/contracts.md:20`, which names "the dashboard `runLauncher()`" (it matches the plan's own pattern). The text stays true after the move, because it names no file. Add it to the list as "no change needed".
- [Steps] The step-5 grep needs a person to read every hit, and `json` and `text` give many `ctx.` hits. A form that shows only bare uses is easier to check, for example `grep -n -E "(^|[^.A-Za-z0-9_'])(ENV|chats|listPlans|…)([^A-Za-z0-9_:]|$)" apps/dashboard/routes/launch.mjs`. Then every hit left is a comment or `LAUNCH_NEEDS`.
- [Tests] The `busy()` case waits a fixed 50 ms. A short poll until `busy()` is false (with a limit of 1 s) does not fail on a slow machine.

### Edge cases the plan should address

- A refused stop command after a test dashboard started. The dashboard must not stay alive (see above).
- In the `busy()` case: `busy()` is also true while the first check runs (`queueing`), before `await p`. One more assert covers the first flag of the three.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done). One doc reference is missing, and it needs no change.
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint. The endpoints are local only and unchanged, and the existing e2e suites cover them.
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [ ] Never stop processes by name respected. The plan says "by PID", but the `kill` allow rule is not verified (non-blocking).
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261207-154301-dashboard-routes-launch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. Browser test: before a test dashboard starts, confirm that its stop command (kill <pid>) has an allow rule. If it has none, start each dashboard with Bash run_in_background and a short timeout so the tool stops it, never pkill. Say that the old dashboard needs either a cd into its worktree or a path that the rule Bash(DASH_PORT=* node apps/dashboard/server.mjs*) matches, and that git worktree add and git init may be refused (then the existing "browser test not run" line applies). (evidence: .claude/settings.json permissions.allow; .claude/scripts/auto-pipeline.sh:68 and 311-322)
2. Browser test: add QA_REPORTS_PORT=<free port> to each dashboard's start command, as plans 2 and 3b do. (evidence: apps/dashboard/server.mjs:73, 8389-8390)
3. Tests, /api/unqueue case: write the queue item inside this case. Each case has its own mkdtempSync folder, so "the item of the case above" does not exist. (evidence: the plan's Unit tests header)
4. Breaking changes: add skills/bootstrap-project/references/contracts.md:20 ("the dashboard runLauncher()") to the outside consumers as "names no file, no change". (evidence: that line)
5. Step 5: change the grep for server names to a form that shows only bare uses, for example grep -n -E "(^|[^.A-Za-z0-9_'])(ENV|chats|...)([^A-Za-z0-9_:]|$)" apps/dashboard/routes/launch.mjs. Then every hit left is a comment or LAUNCH_NEEDS.
6. Tests, busy() case: replace the fixed 50 ms wait with a poll until busy() is false (limit 1 s).

ADD THESE EDGE CASES:
- A refused stop of a test dashboard after it started: the dashboard must not stay alive.
- busy() is true while the first queueTick() still runs (before await p).

Do not change anything the validation did not flag.
```
