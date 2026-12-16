**Validation round:** 3

## Plan validation: 20261209-030144-blocked-run-state.md

**Verdict:** NEEDS REWORK

TLDR: The design still holds, but nearly every file path, wiring claim and test path in the plan is from before the dashboard was split into `core/`, `features/` and `page/js/`. Three newer facts also change what the plan does: the Telegram channel reads every `run-outcome` event (so old lost runs would send a burst of phone messages), a run stopped by a usage limit is `ENDED` and resumes by itself (so "Next: Resume the run." is the wrong advice), and the "How to verify" uses `node --test`, which the test-line hook blocks.

Example of the limit-stop gap: a run hits the Claude 5-hour limit at 14:02 → the launcher writes `## Status: ENDED — session exited before finishing; Resume`, the Outcome line `failed`, and `pipelineRunInfo()` sets `run.limitStop` → with this plan, `blockedOf()` gives kind `ended`, so the Mac, the page and the conductor all say "run blocked … Next: Resume the run." → at 19:03 the watcher resumes the run by itself (step 6a). The owner (or the conductor) acted on a message that was not true.

### Where the symbols live now (current main)

| Plan says | Current location |
| --- | --- |
| `server.mjs` → `outcomeOf()`, `parseReport()`, `reportStartedAt()`, `pipelineRunInfo()` | `apps/dashboard/features/plans/project-plans.mjs:131`, `:138`, `:156`, `:227` (server.mjs:267-269 only forwards) |
| (new since the plan) `logTail()`, `LOG_TAIL` (256 KB), `limitMemo`, `runLimitOf()` | `features/plans/project-plans.mjs:189`, `:190`, `:200`, `:207` |
| `server.mjs` → `pipelineLive()`, `processLines()`, `pidAlive()`, `genericRunInfo()`, `sessionIdsInLog()`, `listPlans()` | `apps/dashboard/routes/project-runs.mjs:57`, `:50`, `:71`, `:89`, `:127`, `:208`; the run/live block is at `:256-264`, `chatting` at `:298` |
| `server.mjs` → `loadWatch()`, `psCommand()`, `lockState()`, `saveWatch()`, `notifyParts()`, `notifyMac()`, `noteAsk()`, `addEvents()` | `features/watcher/watcher-notify.mjs:17`, `:26`, `:43`, `:79`, `:128`, `:164`, `:185`, `:90` |
| `server.mjs` → `watchProject()` | `features/watcher/watcher.mjs:29`; the `next` copy `:35-36`; the run-outcome step `:167-177`; limit-resume step 3b `:179-205`; `note` `:516`; `'run failed'` `:526` |
| `apps/dashboard/watch.mjs` → `outcomeEvents()`, `runningCount()` | `apps/dashboard/core/watch.mjs:85`, `:232` (`runLimitStop()` `:191`) |
| `apps/dashboard/groups.mjs` → `planStep()` | `apps/dashboard/core/groups.mjs:119` |
| `apps/dashboard/conductor.mjs` → `eventLine()`, `conductorSkips()`, `introText()` | `features/conductor/conductor.mjs:136` (run-outcome case `:149-151`), `:266`, `:429` (the "Write to the owner only" sentence `:470`) |
| `page/app.js` → `serverRings()`, `alertUser()`, `checkAlerts()` | `apps/dashboard/page/js/alerts/alerts.js:134`, `:138`, `:189` (`alertBody` `:127`; globals now come through `ctx.`) |
| `app.js` filter `['failed', 'Failed', …]` | `apps/dashboard/page/js/ship/board.js:38` |
| `STALE_RUN_MS` | `server.mjs:337` (it is not in `PROJECT_RUNS_NEEDS`) |
| `CRASH_FREE_MS` | `features/launch/routes.mjs:47`: a local `const` inside `launchRoutes`, not exported and not in `CTX` |
| `test/watcher-watcher.test.mjs` | `features/watcher/watcher-watcher.test.mjs` (the run-outcome test is at `:231`; helpers in `features/watcher/watcher-helpers.mjs`, `report()` `:183`) |
| `test/conductor-pure-conductor.test.mjs` | `features/conductor/conductor-pure-conductor.test.mjs` |
| `test/watch.test.mjs`, `test/dashboard-notifications.test.mjs` | unchanged paths (serverRings test at `dashboard-notifications.test.mjs:58`) |
| "the last test (main HOME holds no project)" of watcher-watcher | that test is now `features/watcher/watcher-tick.test.mjs:145`; the last test of watcher-watcher is `:524` (archived plan worktree) |
| launcher lines | `auto-pipeline.sh:1361` (`pipeline session started (pid $!)`), `:369-377` (`mark_ended_if_unfinished`), `:320` (`set_report_line`); new: `:1359` writes `<slug>-chain.pid` with the same PID |

### Blocking issues

- [Discrepancies / Wiring] Every server, page and test path of the plan is stale (see the table). The Wiring table says the consumer is `server.mjs` with a "top-level `import`" and "no `CTX` key". On main, the plan row is built in `routes/project-runs.mjs:208-310`, `pipelineRunInfo()` is in `features/plans/project-plans.mjs:227`, and the watcher is `features/watcher/watcher.mjs:29`. So `server.mjs` changes only by a forwarder at most. — `server.mjs:267-281`, `routes/project-runs.mjs:13` (`PROJECT_RUNS_NEEDS`) — as written, a run cannot do Steps 2, 3, 5 and 7. — Rewrite Affected files, Wiring, Steps 2-7, Hard rules (Restart: the touched files) and Tests with the current paths. Put the pure module in `apps/dashboard/core/blocked.mjs`. `core/` imports no feature, and `routes/`, `features/plans/` and `features/watcher/` may all import core. A new file in the `apps/dashboard/` root goes against "new server code goes into a feature folder or a module of `routes/`" (`apps/dashboard/AGENTS.md`, 800-line rule).
- [Wiring] Step 3 needs `CRASH_FREE_MS`, `LOST_OLD_MS`, `redact()`, `launches` and `chats` inside `listPlans()`. `CRASH_FREE_MS` is a local of `features/launch/routes.mjs:47`. `LOST_OLD_MS` "next to `STALE_RUN_MS`" in `server.mjs:337` cannot reach `routes/project-runs.mjs` without a `CTX` key and a `PROJECT_RUNS_NEEDS` entry. The launch and chat objects are now `launch.launches.get(key)` and `chat.chats.get(key)` (`project-runs.mjs:210, 279, 298`). — the server does not start when a key in NEEDS is missing, and an undefined constant gives `NaN` comparisons (never lost). — Define `LOST_GRACE_MS = 60000` (or import a shared value) and `LOST_OLD_MS` in `core/blocked.mjs`. Import `redact` from `core/watch.mjs` (it is exported there, see `watcher-notify.mjs:4`). Write the guard with `launch.launches.get(key)?.state` and with the row's own `chatting` expression `chat.chats.get(key)?.busy || chat.chats.get(key)?.bg.size || chat.parkedWorking(key)` (`project-runs.mjs:298`). The plan leaves out `parkedWorking`. Update the Wiring row to match: no new CTX key when everything comes from core, else list each key.
- [Breaking changes: consumer not listed] Telegram reads every `run-outcome` event. `addEvents()` passes the whole list (not filtered by `conductorSkips()`) to `telegramNow().onEvents()` (`watcher-notify.mjs:109`). `eventTexts()` sends `<label> · run failed · <slug>` for each `outcome === 'failed' && previous !== 'failed'` event (`features/telegram/rules.mjs:119-121`). With this plan, the first tick after the update moves every old dead run from `running` to `failed`, and each lost flip-back gives a new failed event. Both send a phone message, against the decisions "an old lost run … neither the Mac nor the conductor must send the owner a burst" and "rings once per session PID". The decision "No phone or e-mail channel" is out of date: Telegram exists (`docs/plans-dashboard.md:801`). — Add Telegram to Contracts, Breaking changes and Steps: `eventTexts()` skips a `run-outcome` with `blocked.old` or `blocked.repeat`, and (owner's choice, which the plan must state) either keeps the `run failed` text or writes `run blocked` with the reason and the next step. Add a case to `features/telegram/rules.test.mjs`, and a line to the Telegram part of "Alerts" in the docs.
- [Edge case: limit stop with auto-resume, PR #346] A run that a Claude usage limit stopped ends as `ENDED — session exited before finishing; Resume` (`auto-pipeline.sh:373`), outcome `failed`, with `run.limitStop` and `run.limit` set by `runLimitOf()` (`project-plans.mjs:207-224`). The watcher resumes it by itself (`watcher.mjs:401-466`, docs `:192`). `blockedOf()` as specified gives kind `ended` with `next: 'Resume the run.'` and rings "run blocked". That advice is wrong, and it invites a hand resume that races with the auto-resume (the `resumeRun()` lock refuses one of the two, but the owner was still told to act). — `blockedOf()` must take `limitStop` (or `limit`): with a limit stop, give no `blocked` object (the existing "run failed" plus the ` — <limit>` note and the later `run-auto-resume` notification stay), or a kind with a next step such as `Resumes by itself after the usage limit.` and no ring. Add the case to the `blockedOf` unit tests and one watcher test (an ENDED report plus a log with a rejected `rate_limit_event` → no `run blocked` line). No new status word or outcome exists for the limit stop: it is `ENDED` plus `run.limitStop`, so the `lost` rule (outcome `running` only) does not touch it. Say that in Context.
- [Commands / test line] "How to verify" lines 1-5 and Steps 8, 9 and 10 run `node --test <file>`. The project has the rows "Test (one file)" and "Test (full)" (`AGENTS.md`, Commands), so the test-line hook (`.claude/scripts/test-line-guard.mjs`) blocks a bare `node --test` in a run. It has an allow rule (`.claude/settings.json:41`), but the hook still stops it. — Use `node .claude/scripts/check-slot.mjs one <file>` for each file (allowed by `.claude/settings.json:38`), started in the background and waited for with `node .claude/scripts/check-slot.mjs wait <output file>`, one file at a time. Keep `node .claude/scripts/check-slot.mjs full` last.

### Non-blocking concerns

- [Reference implementation] `pipelineRunInfo()` already reads the last 256 KB of the run log for a failed run (`logTail()` `project-plans.mjs:190`) and caches it per log size, modify time and report text (`limitMemo`, `runLimitOf()` `:200-224`). A `BLOCKED` status is outcome `failed`, so `lastDenial()` can parse the same tail inside the same memo. Then a second 256 KB read per state build is not needed, and the plan's `sessionIdsInLog()` cache is not the pattern to copy. Mirror `runLimitOf()`, or say why not. `lastSession()` in `core/watch.mjs:146-167` also shows how to skip the `/compact` session after `-> compacting session <id>`.
- [Size rule] `features/conductor/conductor.mjs` has 801 lines (`wc -l`). Step 6 adds lines to it. `apps/dashboard/AGENTS.md` says a change that takes a file over about 800 lines splits it first or names the split as an open item. Add the open item (or move `eventLine` pieces out).
- [Decisions] The reason "it shares `auto-pipeline.sh` with the open plan `.plans/20261209-024005-compaction-inside-a-step.md`" is stale: that plan is in `.plans/done/`. The decision still holds (bootstrap upgrade of every repo); drop the stale part.
- [Contracts] The launcher now also writes `<slug>-chain.pid` with the same `$!` (`auto-pipeline.sh:1359`, removed at the chain end). The plan can keep reading the report line (it survives a crash; the pid file too). Say why the report line and not the pid file, so a reviewer does not ask.
- [Conductor line] `eventLine()` now appends ` [<status>]`, the tickets part and ` — <limit>` to a run-outcome (`conductor.mjs:149-151`). State where `: blocked (<kind>): …` goes (after ` — <limit>`?), and make the test event carry a `status` so the expected line shows the real order.
- [Page harness] `checkAlerts()` is in `page/js/alerts/alerts.js` and reads `ctx.plans`, `ctx.pcs`, `ctx.starting`, `ctx.outOf`, `ctx.markAnswered`, plus module-level `wasBusy`, `onScreen`, `checkStaleUpgrades` and `ctx.paintAfterMerge`. The harness list in Tests misses `onScreen` and `checkStaleUpgrades`. Name the file and the `.replaceAll('ctx.', '')` cut that `dashboard-notifications.test.mjs:59` uses. Keep the `for (const p of [...plans, ...pcs])` line first in the function: `test/dashboard-sessions-page.test.mjs:173` matches `function checkAlerts\(\) \{[^}]*for \(const p of …`, and a `{` block before the loop breaks it. Put `wasBlocked` next to `wasBusy` at module level.
- [Watcher state] `watch.json` now also holds `limitResumes`, `runTickets` and `pushWaits`, and `next.outcomes` entries carry `limit` (`watcher.mjs:168`). Step 5 must keep `limit` when it adds `blocked`. The blank object of `loadWatch()` (`watcher-notify.mjs:19-20`) is where `lostRung: {}` goes; the `next` copy at `watcher.mjs:35-36` is where its own copy goes.
- [Tests placement] The new watcher tests go into `features/watcher/watcher-watcher.test.mjs` (536 lines; 4 tests is OK). The rule "before the last test (main HOME)" no longer applies to that file. Drop it; the main-HOME check is `watcher-tick.test.mjs:145`.
- [Changelog] `audience: both` needs a `customer` key in `en` (`changelog.d/AGENTS.md`). The recent dashboard entries use `audience: internal` (for example `changelog.d/20261216-limit-stop-auto-resume.yaml`). Pick one and state it.
- [Existing test] `test/dashboard-runs.test.mjs:178-179` writes `pipeline session started (pid 11)` / `(pid 22)` into a fresh `RUNNING` report. It stays `running` only because the report is under 60 s old. That is safe, but add it to Breaking changes as a consumer that was checked.

### Edge cases the plan should address

- A limit-stopped `ENDED` run with `run.limitStop`: no "run blocked" / "Resume" advice while the watcher's auto-resume owns it.
- The same limit-stopped run after `LIMIT_RESUME_TRIES` (3) failed auto-resumes (`run-auto-resume-failed`): only now is a hand Resume the next step. Say whether `blocked` names it then.
- Telegram after the update: old dead runs (`blocked.old`) and repeats must not each send a phone message.
- An auto-resume in flight (`limitResumes[slug].state === 'pending'`, launcher starting): the report's old `pipeline session started (pid <old>)` line names a dead PID until the new launcher writes its line. The `launch.launches.get(key)?.state === 'starting'` guard covers only starts of this server. Check that a resume through `resumeRun()` sets that state, or add `limitResumes` pending as a guard.
- A parked chat that works in the worktree (`chat.parkedWorking(key)`): it must keep the run from being marked lost, as `chatting` does.
- A stacked run (`--stack-on`, PR #349) writes the same report and PID lines. No change is needed, but say it in Context so the reviewer sees that it was checked.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (most server, page and test paths moved; see the table)
- [ ] Reference implementation mirrored, deviations justified (`runLimitOf()`/`logTail()` now the closer pattern)
- [ ] Breaking changes for changed symbols listed (consumer search done) (Telegram `eventTexts()` not listed)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered) (consumer is `routes/project-runs.mjs`, `CRASH_FREE_MS` not reachable)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint)
- [ ] Restart after dashboard changes respected (rule stated, but the file list is stale)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (add the Telegram part)
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node --test` is blocked by the test-line hook)

```
Update the plan at .plans/20261209-030144-blocked-run-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace every stale path with the current one: outcomeOf/parseReport/reportStartedAt/pipelineRunInfo are in apps/dashboard/features/plans/project-plans.mjs (:131, :138, :156, :227); pipelineLive/pidAlive/genericRunInfo/sessionIdsInLog/listPlans are in apps/dashboard/routes/project-runs.mjs (:57, :71, :89, :127, :208); loadWatch/saveWatch/notifyParts/notifyMac/addEvents are in apps/dashboard/features/watcher/watcher-notify.mjs (:17, :79, :128, :164, :90); watchProject is in apps/dashboard/features/watcher/watcher.mjs:29 ('run failed' at :526); outcomeEvents/runningCount are in apps/dashboard/core/watch.mjs (:85, :232); planStep is in apps/dashboard/core/groups.mjs:119; eventLine/conductorSkips/introText are in apps/dashboard/features/conductor/conductor.mjs (:136, :266, :429); serverRings/alertUser/checkAlerts are in apps/dashboard/page/js/alerts/alerts.js (:134, :138, :189); the watcher and conductor test files are features/watcher/watcher-watcher.test.mjs and features/conductor/conductor-pure-conductor.test.mjs. Update Context, Hard rules (Restart list), Reference implementation, Affected files, Steps, Tests and the Browser test (board filter: page/js/ship/board.js:38). (evidence: server.mjs:267-281, routes/project-runs.mjs:208)
2. Move the new module to apps/dashboard/core/blocked.mjs, imported by routes/project-runs.mjs (plan row), and by features/watcher/watcher.mjs only if it needs a constant. Define LOST_GRACE_MS (60 s) and LOST_OLD_MS there, because CRASH_FREE_MS is a local of features/launch/routes.mjs:47 and STALE_RUN_MS (server.mjs:337) is not in PROJECT_RUNS_NEEDS. Import redact from core/watch.mjs. Rewrite the Wiring row (consumer routes/project-runs.mjs; state whether a CTX key is added). (evidence: routes/project-runs.mjs:13, features/launch/routes.mjs:47, apps/dashboard/AGENTS.md "Code outside a feature folder" and "A file stays under about 800 lines")
3. In Step 3, use launch.launches.get(key)?.state and the row's chatting expression chat.chats.get(key)?.busy || chat.chats.get(key)?.bg.size || chat.parkedWorking(key). (evidence: routes/project-runs.mjs:279, :298)
4. Add the Telegram consumer: addEvents() passes every run-outcome to telegramNow().onEvents(), and eventTexts() sends "run failed" for each failed event. Make eventTexts() skip run-outcome events with blocked.old or blocked.repeat, decide (and state) the text for a blocked run, add a case to features/telegram/rules.test.mjs, list it under Contracts and Breaking changes, update the "No phone or e-mail channel" decision, and add the Telegram part to the docs step. (evidence: features/watcher/watcher-notify.mjs:109, features/telegram/rules.mjs:119-121, docs/plans-dashboard.md:801)
5. Handle the limit stop: an ENDED run with run.limitStop (PR #346) resumes by itself, so blockedOf() must take limitStop and give no blocked object (or a no-ring kind whose next step says it resumes by itself). Add the unit case and one watcher test (ENDED + a log with a rejected rate_limit_event → no "run blocked" notification). Say in Context that the limit stop has no new status word or outcome (ENDED + run.limitStop), so the lost rule does not touch it. (evidence: auto-pipeline.sh:373, features/plans/project-plans.mjs:207-224, features/watcher/watcher.mjs:401-466)
6. Replace every node --test command in Steps 8-10 and How to verify with node .claude/scripts/check-slot.mjs one <file>, run in the background and waited for with node .claude/scripts/check-slot.mjs wait <output file>, one file at a time. (evidence: AGENTS.md Commands "Test (one file)", .claude/settings.json:38)

SHOULD FIX:
1. Mirror runLimitOf()/logTail() (one 256 KB tail read and one memo per log for a failed run) for lastDenial(), or state why not. (evidence: features/plans/project-plans.mjs:189-224)
2. Name the split of features/conductor/conductor.mjs (801 lines) as an open item, or move code out first. (evidence: apps/dashboard/AGENTS.md 800-line rule)
3. Remove the stale reason about the open compaction plan (it is in .plans/done/). (evidence: .plans/done/20261209-024005-compaction-inside-a-step.md)
4. Say why the report PID line is read and not <slug>-chain.pid. (evidence: auto-pipeline.sh:1359-1361)
5. State where ": blocked (<kind>): …" goes relative to " [<status>]" and " — <limit>", and give the test event a status. (evidence: features/conductor/conductor.mjs:149-151)
6. In the checkAlerts() harness, name alerts.js, the ctx. cut, and the missing globals onScreen and checkStaleUpgrades; keep the for loop first in checkAlerts() for test/dashboard-sessions-page.test.mjs:173. (evidence: page/js/alerts/alerts.js:189-208)
7. Keep limit in next.outcomes when adding blocked; put lostRung in the loadWatch() blank object and in the next copy. (evidence: features/watcher/watcher.mjs:35-36, :168; watcher-notify.mjs:19-20)
8. Drop "before the last test (main HOME)": that test is features/watcher/watcher-tick.test.mjs:145.
9. Pick audience internal, or add the customer key for audience both. (evidence: changelog.d/AGENTS.md)
10. List test/dashboard-runs.test.mjs:178-179 (PID lines in a fresh RUNNING report) as a checked consumer.

ADD THESE EDGE CASES:
- A limit-stopped ENDED run while the auto-resume owns it, and after 3 failed auto-resumes.
- Telegram after the update: no message for old lost runs or repeats.
- An auto-resume in flight (limitResumes pending) with the old PID line still in the report.
- A parked chat that works in the worktree keeps the run from being lost.
- A stacked run (--stack-on) uses the same report lines: no change needed.

Do not change anything the validation did not flag.
```
