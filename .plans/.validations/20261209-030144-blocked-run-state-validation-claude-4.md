**Validation round:** 4

## Plan validation: 20261209-030144-blocked-run-state.md

**Verdict:** APPROVE WITH CHANGES

The rewrite matches the current layout. I checked every cited path, line and symbol against main. The import graph is clean: `core/blocked.mjs` imports only `node:path` and `core/watch.mjs`, so the `core files do not import features or commands` test (`apps/dashboard/test/features.test.mjs:254-268`) still passes. The `runLimitOf()` / `pipelineRunInfo()` change, the order of the `blockedOf()` rules, the `lostRung` at-most-once flow, the Telegram change and the `checkAlerts()` harness are sound. One blocking gap: the Browser test setup uses commands that have no allow rule.

### Blocking issues

- [Commands / allow rules] The Browser test setup needs commands that a headless run cannot run. It says "the PID of a child process that the tester stops by PID", and it uses a throwaway HOME with a registered project. No allow rule covers starting a child (`node -e …`), stopping it (`kill <pid>`), or writing a HOME outside the worktree. The checked sources are `.claude/settings.json:4-54` (allow: no `node -e`, no `kill`, Edit only `./**`), `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:82`, only `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` for the dashboard), and the fixed rules of `write_run_settings()` (`auto-pipeline.sh:544-553`: `mkdir*`, git, nothing for kill or node -e). The run stops as BLOCKED at the browser test. Fix: (a) Give the lost report a PID that is never alive, for example `- <time> — pipeline session started (pid 2147483646)`. `process.kill(pid, 0)` then gives ESRCH, so `pidAlive()` (`routes/project-runs.mjs:71`) is false. The "before" state is the report while it is under 60 s old, and after about 70 s the page shows the block, with no child and no kill. (b) Put the throwaway HOME in a gitignored folder inside the worktree (Edit `./**` covers it), or name the exact command and its allow rule. (c) Write the start command with `DASH_PORT=` first (`DASH_PORT=<port> HOME=<dir> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`), so that `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` matches. Stop it with the Bash tool's own task stop, or say how it is stopped by PID with an allowed command.

### Non-blocking concerns

- [Tests] An existing assertion can break. `apps/dashboard/test/dashboard-notifications.test.mjs:78` matches `o === 'failed' ? 'bad' : o === 'needs-you' ? 'warn' : 'ok', p);` in `alerts.js:195-196`. Step 9 (a) changes that `alertUser` call (title `Run blocked`, no alert for `old`). Suggestion: say in step 9 or step 11 that the regex at `:78` is updated to the new call, or that the new branch keeps that text.
- [Edge case / false alarm] The derived outcome can be `running` while the report's own Outcome line says `failed`. `pipelineRunInfo()` (`features/plans/project-plans.mjs:236-237`) sets `outcome = outcomeOf(status)` when the Outcome line says `failed` but a chat moved the status on. Example: the owner continues a failed run in a VS Code chat in the worktree, and the chat writes `TESTED`. After 10 min with no transcript write (`CHAT_ACTIVE_MS`, `routes/project-runs.mjs:21`: an idle chat, or one long tool call such as a full suite), `pipelineLive()` is false. The old launcher PID is dead, so the run turns `lost` and rings "run blocked". Suggestion: require that the report's own Outcome line says `running` (`parseReport(content).outcome === 'running'`). Or keep the behavior and write it down as a decision.
- [Classification] `/permission|denied|allow/i` in step 1 (4) also matches `shallow`, `allowance` and similar words (`BLOCKED: shallow clone …` would be `permission`). Suggestion: use word boundaries, `/\b(permission|denied|allow(ed)?)\b/i`, and add a unit case.
- [Page] The page alerts again for a repeat lost session. `repeat` exists only on the event, not on `run.blocked` in `/api/state`. So a flip lost → running → lost sets `wasBlocked` false and then true, and branch (b) of step 9 makes a new `Run blocked` card and chime. `serverRings()` only removes the system notification. The decision "A lost run rings once per session PID" names only the Mac notification, Telegram and the conductor. Suggestion: keep the last alerted `blocked.pid` per key in the page, or say in the decision that the page card can come again.
- [Page] A live run whose launcher dies can give two page alerts. Branch (a) fires when `p.live` goes false. At that moment the report is often older than 60 s while the PID check is still pending, or the run is still `running`, so it rings `Run finished` (`outOf()` of a `running` run). A later pass with `run.blocked` then rings `Run blocked` through branch (b). Suggestion: accept and write it down, or skip branch (a) while `run.outcome === 'running'`.
- [Wiring text] The plan says "`routes/project-runs.mjs` imports only core". That is wrong: it imports `features/sprints/sprints.mjs` and `features/fast-lane/fast-lane.mjs` (`routes/project-runs.mjs:7-8`; `KNOWN_USES` `apps/dashboard/test/features.test.mjs:221`). The conclusion is still right, because the new import is a core file and `KNOWN_USES` does not change. Suggestion: correct the sentence.
- [Tests] `introText` has a length budget: `big.length < 17500` (`features/conductor/conductor-pure-conductor.test.mjs:196`), with a comment line per plan that adds text. Step 8 adds about 60 characters. Suggestion: add a budget comment line ("the blocked run rule adds at most 100"). I did not measure how close the text is to the limit today (not verified: the test runner is outside this review's limits).
- [Parent plan] Item 5 of the parent plan still says "not written yet" (`.plans/20261208-161147-pipeline-diet-3-parent.md:129`). AGENTS.md "Plans" wants the parent to name the child file. Suggestion: the plan author updates the parent line to name this file (not a step of the run).
- [Parent wording] The parent says the run "gets the status `BLOCKED`" (`parent:129`). The plan keeps `ENDED` for a launcher-ended run, and keeps the outcome `failed` with a `blocked` object. The reasons are in the decisions, and the parent has no open decisions (`parent:164-166`), so this is a justified deviation, not a contradiction.
- [Citations] The `<slug>-chain.pid` write is at `auto-pipeline.sh:1360`, not `:1359` (the comment is at `:1359`). `lastSession()` is at `core/watch.mjs:147` (its comment is at `:146`). Trivial.
- [sessionPid] Say that the `sessionPid()` regex takes the launcher's time format `YYYY-MM-DD HH:MM:SS` (as `reportStartedAt()`, `project-plans.mjs:157`), and that the `pidReport()` test helper writes that format.
- [Harness] The cut-out `checkAlerts` is `export function checkAlerts()` (`alerts.js:189`). The harness must strip `export`, and must also strip it from the `alertBody` stub source if it cuts that code. Small; say it in the test description.

### Edge cases the plan should address

- A VS Code chat continues a failed run in the worktree and goes quiet for more than 10 min (see above). Today the run shows `running` and turns `failed` after 30 min with no event. With the plan as written, it rings "run blocked".
- A hand resume from a terminal (`auto-pipeline.sh --resume`, not through the dashboard): no `launches` `starting` record. The 60 s report grace covers it, because the resume writes `Outcome running` (`auto-pipeline.sh:1587`) just before `start_session` adds the new PID line (`:1599`, `:1361`). It is worth one sentence in Context.
- A plan in the launch line (`launch.state === 'queued'`) whose old run is lost: `gone` excludes only `starting`, so it rings once before the queued start. That is acceptable; say so.
- A project registered after the update (`saved.outcomes === null`): the first tick is a baseline with no event and no `lostRung` mark, so a later flip rings once. Correct, but not written down.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (two off-by-one citations, one wrong "imports only core" sentence)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `planStep`, `runningCount`, `checkAlerts`, the limit auto-resume step 3b/6a, `syncLedger`, `dashboard-runs.test.mjs:178-179`; plus `dashboard-notifications.test.mjs:78`, which is not listed)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the server tests cover the permission, lost, repeat after restart, old and limit cases)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the How to verify rows are covered by `.claude/settings.json:38` and `:49`; the Browser test setup is not, see Blocking)

```
Update the plan at .plans/20261209-030144-blocked-run-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In "Browser test", remove the child process and its stop by PID: give the lost report a PID that is never alive (for example `pipeline session started (pid 2147483646)`); the "before" is the report while it is under 60 s old, the "after" is the page about 70 s later. Put the throwaway HOME in a gitignored folder inside the worktree (Edit ./** covers it), write the start command with DASH_PORT= first (`DASH_PORT=<port> HOME=<dir> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`) so `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` matches, and say how the test dashboard is stopped with an allowed command or the Bash tool's task stop. (evidence: .claude/settings.json:4-54, .claude/scripts/auto-pipeline.sh:82 and :544-553 have no rule for `node -e`, `kill` or writes outside the worktree)

SHOULD FIX:
1. In step 9 or step 11, say that the assertion of apps/dashboard/test/dashboard-notifications.test.mjs:78 (`o === 'failed' ? 'bad' : o === 'needs-you' ? 'warn' : 'ok', p);`) is updated to the new branch (a) call, or that the call keeps that text. (evidence: page/js/alerts/alerts.js:195-196)
2. In step 3, count a run as lost only when the report's own Outcome line says `running` (parseReport(content).outcome === 'running'), so that a run whose status a chat moved on over an Outcome line `failed` does not turn lost; or add a decision that accepts it. Add a unit or server case. (evidence: features/plans/project-plans.mjs:236-237, routes/project-runs.mjs:21)
3. In step 1 (4), use word boundaries for the permission test: `/\b(permission|denied|allow(ed)?)\b/i`, and add a unit case `BLOCKED: shallow clone of x` → kind `blocked`.
4. In step 9 or the decisions, say what the page does for a repeat lost session (it does not see `repeat`): keep the last alerted `blocked.pid` per key in the page, or write that the page card can come again. Also say what branch (a) does when the run is still `running` at the moment `live` goes false (today it rings `Run finished`, and then `Run blocked` follows).
5. In "Wiring & registration", correct "routes/project-runs.mjs imports only core": it imports features/sprints and features/fast-lane (KNOWN_USES apps/dashboard/test/features.test.mjs:221); the new import is core, so KNOWN_USES does not change.
6. In step 8 or step 11, add a budget comment line for the introText length test (features/conductor/conductor-pure-conductor.test.mjs:181-196, `big.length < 17500`): "the blocked run rule adds at most 100".
7. Fix the citations: chain.pid write `auto-pipeline.sh:1360`, `lastSession()` `core/watch.mjs:147`.
8. In step 1, say that `sessionPid()` reads the launcher time format `YYYY-MM-DD HH:MM:SS` (as reportStartedAt(), project-plans.mjs:157), and that `pidReport()` writes it.
9. In the checkAlerts() harness test, say that it strips `export` from the cut source (alerts.js:189).

ADD THESE EDGE CASES:
- A VS Code chat continues the run in the worktree and is quiet for more than 10 min (CHAT_ACTIVE_MS): lost or not, and why.
- A hand resume from a terminal: no `starting` record; the 60 s grace covers it because `--resume` writes Outcome running (auto-pipeline.sh:1587) just before start_session.
- A queued launch (`launch.state === 'queued'`) of a plan whose old run is lost: it rings once before the start.
- A project with `saved.outcomes === null`: the first tick is a baseline with no event and no lostRung mark.

Do not change anything the validation did not flag.
```
