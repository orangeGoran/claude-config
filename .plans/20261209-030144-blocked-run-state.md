# Plan: A BLOCKED run state with its reason, and an owner message at once

- **Base**: main
- **Parent**: .plans/20261208-161147-pipeline-diet-3-parent.md
- **Tickets**: orangeGoran/claude-config#104
- **Sprint**: pipeline-diet-3b

## Goal

A pipeline run that stops because it waits for a permission, a prompt or a lost session shows as blocked, with its reason and the next step, and the owner gets one macOS notification within about 2 minutes. This is plan 5 of the parent plan (diet 3b). A Codex audit of 234 draft-PR runs found that the worst runs were blocked, not slow: 13 runs had more than 30 minutes between elapsed and worked time, and the worst lost 5 to 15 hours (a run blocked on a permission at 18:09 and resumed at 09:33; a session exited while its status was RUNNING at 20:34 and resumed at 09:41).

## Context

- Parent plan sections: Goal, Plans (this is plan 5 of the diet 3b list; lead chat 1 adds the Plans item), Measurement (elapsed time is part of the ETA target).
- What exists today (read in this session):
  - `apps/dashboard/server.mjs` → `outcomeOf()` maps a status that starts with `BLOCKED`, `FAILED` or `ENDED` to the outcome `failed`. `watchProject()` → `note(e.slug, 'run failed', e.status)` rings one macOS notification when a run outcome changes to `failed`. So a `BLOCKED: …` status and an `ENDED` status already ring, but as "run failed", with no kind and no next step.
  - `.claude/scripts/auto-pipeline.sh` → `start_session()` writes `- <time> — pipeline session started (pid <n>)` into the report. `<n>` is `$!` of the background group that runs the whole session chain (all fresh sessions, the full suite between two sessions, the end compaction), so it stays alive until the chain ends. `mark_ended_if_unfinished()` writes `## Status: ENDED — session exited before finishing; Resume` and `- <time> — headless session exited (exit code <n>) while status was <old>` when a session exits before a final status.
  - The gap: when the launcher process itself dies (a reboot, a crash, `kill -9`), `mark_ended_if_unfinished()` never runs. The report keeps its non-final status and the Outcome line `running`, `pipelineLive()` is false, and the run stays `running`. No event, no notification. `planStep()` in `apps/dashboard/groups.mjs` shows it as `running` for 30 minutes (`STALE_RUN_MS`) and then `failed`, still with no event.
  - The stream-json log `.plans/auto-runs/<slug>.log` has a `result` line per session with `permission_denials` (`[{ tool_name, tool_use_id, tool_input }]`); checked with `grep -c "permission_denials" .plans/auto-runs/20261208-162824-fresh-session-every-step.log` (15 lines).
  - A headless session never waits on a prompt: `claude -p` denies a permission ask at once, and the skill then sets `BLOCKED: <reason>` (for example `BLOCKED: submodule <path> is not initialized` in `skill-auto-pipeline/SKILL.md`). A plan chat of the dashboard that asks for permission already rings "asks for permission" (`noteAsk()`). `NEEDS DECISION` already rings "your turn". So "a prompt" in this plan means a `BLOCKED` status that the session wrote, and its reason.
  - `outcomeEvents()` in `apps/dashboard/watch.mjs` gives no events when the saved outcomes are null: the first tick of a project is a baseline for every outcome. This plan keeps that rule (a lost run that a project's first tick finds is saved and rings nothing, as every other outcome). After the update, the registered projects have saved outcomes, so their lost runs give events at the first tick.
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **The dashboard server finds and names a blocked run; `auto-pipeline.sh` and its template do not change.** Reason: the server already reads every report, log and process; a launcher change needs a bootstrap upgrade of every repo, and it shares `auto-pipeline.sh` with the open plan `.plans/20261209-024005-compaction-inside-a-step.md`.
- **The outcome stays `failed`; the run gets a new `blocked` object (`{ kind, reason, next, old }`) next to it, not a fourth outcome.** Reason: `running | needs-you | failed` is a contract of the run report, the Insights run log, the page and the checklist (`docs/plans-dashboard.md`, "Pipeline modes and run reports"); a fourth value would break all of them.
- **Four kinds: `permission` (a `BLOCKED` status that names a permission), `blocked` (any other `BLOCKED` status), `ended` (`ENDED` by the launcher), `lost` (the launcher process is gone and the run's outcome is still `running`).** `FAILED` stays "run failed" (a real failure, not a wait), and `NEEDS DECISION` stays "your turn". Reason: these are the three waits of the request; a failed test is not a wait.
- **A lost session shows the status `BLOCKED: lost session — the run process (pid <n>) is gone; Resume`.** The report file is not changed. Reason: the owner asked for the status BLOCKED; only the launcher writes the report's Outcome line (`set_report_line()` comment in `auto-pipeline.sh`).
- **"Gone" means only that the PID is dead (`pidAlive()` is false); there is no `ps` command check.** Reason: a dead PID is a certain signal and needs no blocking `ps` call per state build; a command check can only add false alarms. A PID that another process reuses gives a missed alarm, which is the behavior of today (the 30-minute stale rule of `planStep()` still applies).
- **A lost session needs a report that did not change in the last 60 s (`CRASH_FREE_MS`).** This measures the report age, not the time since the process died: a launcher that died long after its last report write is lost at the first state build after its death. Reason: the launcher writes the report a moment after it starts a session; the same grace guards the launch gate.
- **A lost run whose report is older than 24 hours (`LOST_OLD_MS`) gets `blocked.old = true`: it rings no Mac notification, and its event does not go to the conductor queue (it stays in `events.jsonl`).** Reason: the first tick after the update finds old dead runs; neither the Mac nor the conductor must send the owner a burst of old runs.
- **A lost run rings once per session PID.** `watch.json` keeps `lostRung[slug] = <pid>`, saved with the watcher state before any notification. A lost event whose PID is already there gets `blocked.repeat = true`: it rings nothing and does not go to the conductor queue, also when the run flips to `running` (a busy chat in the worktree) and back, and also after a server restart. Reason: no second message for the same lost session.
- **The reason never holds the raw tool input.** A denied `Bash` call shows `Bash: ` and only the program name: the base name of the first word of the command, when it matches `^[A-Za-z][A-Za-z0-9._-]{0,39}$` (for example `Bash: git`); else `Bash` alone. Any other tool shows only its tool name. Reason: any later word can hold a token or a URL query (`echo <secret>`, `curl -H …`), and `redact()` cannot find every secret.
- **The reason of a `BLOCKED` status is the status text itself.** Reason: the session writes it into the report, and the notification of today already sends the whole status (`note(e.slug, 'run failed', e.status)` in `watchProject()`); this plan adds no new place for it.
- **An `ENDED` run keeps its status text (`ENDED — session exited before finishing; Resume`); only the notification title, the reason and the page alert change.** Reason: `ENDED` is a status word of the run report contract (`docs/plans-dashboard.md`, "Pipeline modes and run reports").
- **The message is the existing server notification (Shipyard, `terminal-notifier` or `osascript`), the page alert and the existing `run-outcome` event to the conductor, with the reason and the next step.** No phone or e-mail channel. Reason: the request asks for a message at once, and these channels exist; a new outside service needs an owner decision about a new account and its secret, which this plan does not take.
- **A blocked run whose reason changes while its status stays the same gets no new event or notification.** Reason: `outcomeEvents()` compares outcome and status only; the reason of `permission` and `blocked` comes from the status, so it changes with it.
- **No silence-based "stuck" check (a live process with a quiet log).** Reason: a run can wait for a check slot or a full suite for a long time with a quiet log; the check would give false alarms. A headless session cannot wait on a prompt (above).
- **No automatic resume.** Reason: outside the request; the notification names Resume as the next step.

## Hard rules

- **Restart after dashboard changes.** The plan changes `apps/dashboard/server.mjs`, a new `apps/dashboard/blocked.mjs` that it imports, `apps/dashboard/conductor.mjs` and `apps/dashboard/page/app.js`. The pipeline run is in a worktree, so its report lists `npm run restart` under Open items; the owner runs it after the merge and `git pull`.
- **No npm dependencies.** `blocked.mjs` uses only `node:fs`; no package is added.
- **Public repo: no private data.** Tests use made-up project names (`blk-perm`, `blk-lost`, `blk-old`), made-up slugs and the made-up command `git submodule update --init`. The plan names no client repo.
- **Global rules affect every project.** Not touched: no root `CLAUDE.md`, no file in `skills/`.
- **Never stop processes by name.** The tests start their own child processes and stop each one by its PID (`process.kill(child.pid)`), in a `finally`.
- **Tests for logic changes.** New `apps/dashboard/test/blocked.test.mjs`; new cases in `apps/dashboard/test/watch.test.mjs`, `apps/dashboard/test/watcher-watcher.test.mjs`, `apps/dashboard/test/conductor-pure-conductor.test.mjs` and `apps/dashboard/test/dashboard-notifications.test.mjs`.
- **Docs: current state only.** `docs/plans-dashboard.md` (Pipeline modes and run reports, Alerts, the event table, The conductor) describes the new state in ASD-STE100, one line per paragraph.

## Contracts

- `/api/state` plan object: `run.blocked` is new: `{ kind: 'permission' | 'blocked' | 'ended' | 'lost', reason: string, next: string, old?: true, pid?: number }` or absent (the event copy can also get `repeat: true`, see step 5). For `lost`, `run.status` and `run.outcome` change (`BLOCKED: lost session — …`, `failed`). Consumers: the page (`page/app.js`), the watcher (`watchProject()`), `planStep()` in `groups.mjs` (reads `run.outcome`; a lost run is `failed` at once, not after 30 min), `runningCount()` in `watch.mjs` (a lost run no longer counts as running).
- `run-outcome` event (`events.jsonl`, the conductor queue): an optional `blocked: { kind, reason, next, old?, pid?, repeat? }`. Consumers: `eventLine()` and `conductorSkips()` in `conductor.mjs`, the page event list (reads only the known fields).
- `watch.json`: `outcomes[slug]` gets an optional `blocked`; a new `lostRung` map (slug → PID). Only `watchProject()` reads them; `loadWatch()` gets `lostRung: {}` in its blank object.
- The run report format does not change.

## Reference implementation

- Closest existing pattern: the generic flavor's dead-process rule and the watcher's run-outcome notification.
- Files read end to end: `apps/dashboard/server.mjs` → `outcomeOf()`, `parseReport()`, `reportStartedAt()`, `pipelineRunInfo()`, `pipelineLive()`, `processLines()`, `genericRunInfo()`, `pidAlive()`, `psCommand()`, `lockState()`, `loadWatch()`, the plan row of `listPlans()` (the `run, live` block and `chatting`), `notifyParts()`, `notifyMac()`, the run-outcome step and `note()` of `watchProject()`; `apps/dashboard/watch.mjs` → `outcomeEvents()`, `runningCount()`; `apps/dashboard/groups.mjs` → `planStep()`; `apps/dashboard/conductor.mjs` → `eventLine()`, `conductorSkips()`, `introText()`; `apps/dashboard/page/app.js` → `serverRings()`, `alertUser()`, `checkAlerts()`; `apps/dashboard/test/watcher-watcher.test.mjs` → `report()`, `settle()`, `quiet()`, `register()`, `unregister()`, the test `run outcome events, and one notification per outcome change with a link to the plan`; `apps/dashboard/test/dashboard-notifications.test.mjs` → the test `the page: serverRings() skips the page notification only where the server rings`.
- Mirror:
  - `genericRunInfo()` (process gone and no exit code → `ENDED — process is gone and recorded no exit code`, outcome `failed`) → the `lost` kind of `blockedOf()` (process gone and outcome still `running` → `BLOCKED: lost session — …`, outcome `failed`).
  - `genericRunInfo()` → `pidAlive(r.pid)` → the same `pidAlive()` for the session PID.
  - `reportStartedAt()` (the last `pipeline session started` line wins) → `sessionPid()` (the PID of the same last line).
  - `note(e.slug, 'run failed', e.status)` → `note(e.slug, 'run blocked', <reason>. Next: <next>)`.
  - `outcomeEvents()` → the same, and it copies `blocked` into the event.
  - `conductorSkips()` (a run-outcome that stays running) → also an event with `blocked.old`.
- Deviations: `lockState()` also checks the `ps` command of a live PID; this plan does not (see the decision above: no blocking `ps`, no false alarms).

## Affected files

- `apps/dashboard/blocked.mjs` — new: `sessionPid(content)`, `lastDenial(logFile)`, `blockedOf({ status, outcome, content, gone, pid, denial })`, `BLOCKED_NEXT`.
- `apps/dashboard/server.mjs` — modified: import `blocked.mjs`; `pipelineRunInfo()` keeps the report text for the row; the plan row of `listPlans()` sets `run.blocked` and, for a lost run, `run.status` and `run.outcome`; new constant `LOST_OLD_MS`; `loadWatch()` blank `lostRung`; the run-outcome step of `watchProject()` saves `blocked` in `next.outcomes`, keeps `next.lostRung`, and rings "run blocked" for a blocked run.
- `apps/dashboard/watch.mjs` — modified: `outcomeEvents()` copies `blocked` into the event.
- `apps/dashboard/conductor.mjs` — modified: `eventLine()` adds the blocked kind and reason to a `run-outcome` line; `conductorSkips()` skips an event with `blocked.old`; `introText()` names a blocked run in the "Write to the owner only for …" sentence.
- `apps/dashboard/page/app.js` — modified: `checkAlerts()` alerts `Run blocked` when a stopped run gets `run.blocked` (new `wasBlocked` map), and says `Run blocked` in place of `Run failed` for a run that stops with `run.blocked`; `serverRings()` counts `Run blocked`.
- `apps/dashboard/test/blocked.test.mjs` — new.
- `apps/dashboard/test/watch.test.mjs` — modified: `outcomeEvents` case with `blocked`.
- `apps/dashboard/test/watcher-watcher.test.mjs` — modified: 4 new tests (below).
- `apps/dashboard/test/conductor-pure-conductor.test.mjs` — modified: `eventLine`, `conductorSkips` and `introText` cases.
- `apps/dashboard/test/dashboard-notifications.test.mjs` — modified: a `Run blocked` case in the `serverRings()` test, and a new `checkAlerts()` harness test.
- `docs/plans-dashboard.md` — modified: "Pipeline modes and run reports" (the lost-session rule), "Alerts" (the "run blocked" notification and page alert), the event table row `run-outcome` (`blocked`), "The conductor" (a blocked run goes into the owner message; an old lost run does not reach the queue).
- `changelog.d/20261209-blocked-run-state.yaml` — new: release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `sessionPid`, `lastDenial`, `blockedOf`, `BLOCKED_NEXT` | `apps/dashboard/blocked.mjs` | named exports | `apps/dashboard/server.mjs` (top-level `import`) | none: no route, no `CTX` key |

No new route, no `CTX` key, no page module.

## Breaking changes

- `outcomeOf()` does not change. A lost run moves from outcome `running` to `failed` when its PID is dead and its report is at least 60 s old. Consumers checked: `planStep()` (shows `failed` at once, as it does after 30 min today), `runningCount()` (frees the launch slot; `CRASH_FREE_MS` in the launch gate does the same today), `checkAlerts()` (new blocked alert, below), the Insights run log (`syncLedger()` reads the report file, not `/api/state`: unchanged).
- `run-outcome` event: a new optional field; old readers ignore it.
- None else.

## Steps

1. Create `apps/dashboard/blocked.mjs` with doc comments (ASD-STE100):
   - `sessionPid(content)`: the PID of the last `- <time> — pipeline session started (pid <n>)` line, as a number, or null (a report from before these lines gives null, so it is never lost).
   - `lastDenial(logFile)`: reads the last 256 KB of the log with `openSync` + `readSync` at `Math.max(0, size - 256 * 1024)`; when the offset is above 0, drops the text up to the first line end (a cut line); goes from the end to the start through the lines with `"type":"result"`, skips a line that does not parse, and takes the first one whose `permission_denials` is not empty (the end-of-run `/compact` of `compact_session()` writes a later result line with an empty list into the same log); takes the last entry of that list; for `tool_name === 'Bash'` gives `'Bash: '` plus the base name of the first word of `tool_input.command` when it matches `^[A-Za-z][A-Za-z0-9._-]{0,39}$`, else `'Bash'`; any other tool gives only `tool_name`. Null when no result line has a denial or the file cannot be read. The server caches the answer per log on its size and change time, as `sessionIdsInLog()` does.
   - `BLOCKED_NEXT`: `{ permission: 'Add an allow rule for the command or fix its cause, then Resume.', blocked: 'Read ## Diagnosis of the run report, fix the cause, then Resume.', ended: 'Resume the run.', lost: 'Resume the run.' }`.
   - `blockedOf({ status, outcome, content, gone, pid, denial })`: `text` = status without the `/^BLOCKED\s*[:—–-]?\s*/` prefix. Status `BLOCKED…` and `/permission|denied|allow/i` → `{ kind: 'permission', reason: text + (denial ? '; last denied: ' + denial : '') }`; other `BLOCKED…` → `{ kind: 'blocked', reason: text }`; `ENDED…` → `{ kind: 'ended', reason: 'the session exited before finishing (exit code <n>)' }` from the last `headless session exited (exit code <n>)` line (no line: without the code part); `outcome === 'running'`, status not `/^(CLEANED|unknown)/` and `gone === true` → `{ kind: 'lost', pid, reason: 'the run process (pid <n>) is gone; the report said <status>' }`; else null. Each result gets `next: BLOCKED_NEXT[kind]`.
2. In `apps/dashboard/server.mjs`: import the functions from `./blocked.mjs`. In `pipelineRunInfo()`, add the report text as a non-enumerable field `content` of the returned object (`Object.defineProperty`), so the row reads the file once and `/api/state` does not send it. Add `const LOST_OLD_MS = 24 * 60 * 60 * 1000;` next to `STALE_RUN_MS`.
3. In the plan row of `listPlans()`, after `live` and `reportAt` are known, when `proj.hasPipeline && run && !live`: `ch = chats.get(key)`; `pid = sessionPid(run.content)`; `gone` is true only when `run.outcome === 'running'`, `launches.get(key)?.state !== 'starting'`, `!(ch && (ch.busy || ch.bg.size))`, `reportAt != null && Date.now() - reportAt >= CRASH_FREE_MS`, `pid != null` and `!pidAlive(pid)`. `denial` = `lastDenial(path.join(proj.autoRunsDir, slug + '.log'))` only for a status that starts with `BLOCKED`, through `redact()`. `run.blocked = blockedOf({ status: run.status, outcome: run.outcome, content: run.content, gone, pid, denial })`, left out when null. For `kind === 'lost'`: `run.status = 'BLOCKED: lost session — the run process (pid ' + pid + ') is gone; Resume'`, `run.outcome = 'failed'`, and `run.blocked.old = true` when `Date.now() - reportAt > LOST_OLD_MS`.
4. In `apps/dashboard/watch.mjs` → `outcomeEvents()`: when `n.blocked` is set, add `blocked: n.blocked` to the event. Update its doc comment.
5. In `apps/dashboard/server.mjs`: `loadWatch()` blank object gets `lostRung: {}`. In `watchProject()`, the shallow copy `next` gets its own `lostRung: { ...(saved.lostRung || {}) }` (else it is the same object as `saved.lostRung`). `next.outcomes` entries get `blocked: p.run.blocked` when set. Right after `events.push(...outcomeEvents(...))`, before any `saveWatch()`: for each `run-outcome` event with `blocked.kind === 'lost'`, when `(saved.lostRung || {})[e.slug] === e.blocked.pid` set `e.blocked = { ...e.blocked, repeat: true }`; then set `next.lostRung[e.slug] = e.blocked.pid`; drop the `next.lostRung` keys of slugs that have no run any more. So the marks reach `watch.json` with the state save of the tick, before the events and the notifications. In the notification loop, an `e.type === 'run-outcome' && e.outcome === 'failed' && e.blocked` event rings `note(e.slug, 'run blocked', e.blocked.reason + '. Next: ' + e.blocked.next)` in place of "run failed", except when `e.blocked.old` or `e.blocked.repeat` (no ring). Keep the rule that rings only on an outcome change, and keep the order state, events, notifications.
6. In `apps/dashboard/conductor.mjs`: `eventLine()` — a `run-outcome` event with `blocked` ends with `: blocked (<kind>): <reason>. Next: <next>` (each part through `val()`). `conductorSkips()` — also true for a `run-outcome` event with `blocked && (blocked.old || blocked.repeat)`; update its doc comment. `introText()` — change "Write to the owner only for a merge, a failure, a version stop, or a decision" to "Write to the owner only for a merge, a failure, a blocked run (at once, with its reason and next step), a version stop, or a decision"; the rest of the sentence stays.
7. In `apps/dashboard/page/app.js` → `checkAlerts()`: one branch owns each transition. (a) When a run stops in this pass (`was.run && !run`): the title is `Run blocked` when `p.run && p.run.blocked && !p.run.blocked.old`, else as today. (b) Else, with a new `wasBlocked` map (key → true when the last pass saw `p.run.blocked`): when the plan is not live, `wasBlocked` has an entry for the key (so the first page load does not alert), the entry is false, and `p.run.blocked` is set and not `old`, call `alertUser('Run blocked', alertBody(p), p.key, null, 'bad', p)`. Update `wasBlocked[p.key]` in every pass for every plan, after both branches. `serverRings()`: count `Run blocked` with `Run failed`.
8. Write `apps/dashboard/test/blocked.test.mjs` (cases below) and run `node --test apps/dashboard/test/blocked.test.mjs`.
9. Add the cases to `apps/dashboard/test/watch.test.mjs`, `apps/dashboard/test/conductor-pure-conductor.test.mjs` and `apps/dashboard/test/dashboard-notifications.test.mjs`; run each file alone, one after the other.
10. Add the 4 watcher tests to `apps/dashboard/test/watcher-watcher.test.mjs`; run the file alone (`node --test apps/dashboard/test/watcher-watcher.test.mjs`).
11. Update `docs/plans-dashboard.md`: "Pipeline modes and run reports" (a report with Outcome `running` whose last `pipeline session started (pid <n>)` process is dead, and that did not change for 60 s, shows `BLOCKED: lost session …` and the outcome failed; the file does not change; a `CLEANED` report or a report with no PID line is never lost), "Alerts" (a blocked run rings `<project> · run blocked` with the reason and the next step, once per lost session, also after a restart; a lost run whose report is older than 24 h rings nothing and gives no page alert; the page alerts `Run blocked`), the `run-outcome` row of the event table (`blocked` when the run is blocked), "The conductor" (a blocked run goes into the owner message at once; an old lost run and a repeat of the same lost session do not go to the queue).
12. Add `changelog.d/20261209-blocked-run-state.yaml` with `/changelog-entry` (`kind: added`, `audience: both`, `scope: dashboard`), and check it with `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

- `apps/dashboard/test/blocked.test.mjs`:
  - `sessionPid`: two `pipeline session started (pid 11)` / `(pid 22)` lines → 22; no line → null.
  - `lastDenial`: a short temp log (under 1 KB, so the offset is 0) with two `result` lines, the last with `permission_denials: [{ tool_name: 'Bash', tool_input: { command: 'git submodule update --init' } }]` → `Bash: git`; a command `curl -H "Authorization: Bearer sk-test-0000" https://example.test/a?token=x` → `Bash: curl` (no secret, no URL); a command `echo sk-test-0000` → `Bash: echo`; a command `/usr/bin/git status` → `Bash: git`; a command `"$X" run` → `Bash`; `{ tool_name: 'Write', tool_input: { file_path: '/x/y' } }` → `Write`; a denial result line followed by a later result line with an empty list (the end-of-run `/compact`) → the denial of the earlier line; a log whose result lines all have empty lists → null; a last result line that does not parse, after a good denial line → the good denial; a missing file → null; a 300 KB log whose denial line is in the last 256 KB and whose cut first line is a half `result` line with another denial → the denial of the whole line.
  - `blockedOf`: `BLOCKED: permission denied for git submodule update` + denial `Bash: git` → kind `permission`, reason `permission denied for git submodule update; last denied: Bash: git`, `next` names an allow rule; `BLOCKED — browser test (no report page)` → kind `blocked`, reason `browser test (no report page)`; `ENDED — session exited …` with a `headless session exited (exit code 1)` line → kind `ended`, reason has `exit code 1`; status `RUNNING`, outcome `running`, `gone: true`, pid 22 → kind `lost`, reason has `pid 22`; status `VERIFIED`, outcome `running` (pr mode), `gone: true` → kind `lost`; `RUNNING` + `gone: false` → null; `CLEANED — …` with outcome `running` + `gone: true` → null; `FAILED: test` → null; `PR OPEN — x`, outcome `needs-you`, `gone: true` → null.
- `apps/dashboard/test/watch.test.mjs`: `outcomeEvents` with `next.a.blocked` set → the event has the same `blocked`; without it → no `blocked` key.
- `apps/dashboard/test/conductor-pure-conductor.test.mjs`: `eventLine` of a `run-outcome` with `blocked: { kind: 'lost', reason: 'the run process (pid 22) is gone; the report said RUNNING', next: 'Resume the run.' }` → `… plan a-b: failed (was running): blocked (lost): the run process (pid 22) is gone; the report said RUNNING. Next: Resume the run.`; `conductorSkips` → true for a `run-outcome` with `blocked.old`, true with `blocked.repeat`, false for one with `blocked` and neither; `introText` contains `a failure, a blocked run (at once, with its reason and next step), a version stop`.
- `apps/dashboard/test/dashboard-notifications.test.mjs`:
  - The `serverRings()` test gets `Run blocked` → true with `SERVER_RINGS.runs` and a pipeline plan, false without `runs`.
  - A new harness test of `checkAlerts()`: it cuts `checkAlerts` and its state maps out of `app.js` (as the `serverRings()` test cuts `serverRings`), declares every global it reads (`plans`, `pcs`, `wasBusy`, `wasBlocked`, `starting`, `outOf`, `alertBody`, `markAnswered`, `ch`, and a recording `alertUser`), and runs passes: (1) first pass with a stopped plan that already has `run.blocked` → no alert; (2) a live plan, then the same plan stopped with `run.blocked` → exactly one alert, `Run blocked`; (3) a stopped plan with no `blocked`, then the same plan with `run.blocked` → exactly one alert, `Run blocked`, and a third pass with no change → none; (4) a stopped plan that gets `run.blocked` with `old: true` → no alert.

### End-to-end tests

The project has no HTTP API end-to-end suite; the server tests in `apps/dashboard/test/watcher-watcher.test.mjs` play that part (test server with `DASH_TEST_TICK=1`, ticks with `settle()`, the fake notifier of `mainEnv()`). Each test uses its own new project name (not used elsewhere in the file), takes the first tick as a baseline before it changes the run, uses `quiet()` before each "no notification" check, and calls `unregister()` and stops its child processes by PID in a `finally`. A new helper `pidReport(root, slug, status, pid)` writes the Status line, `- **Outcome**: running` and `- <time> — pipeline session started (pid <pid>)` (the existing `report()` writes only the Status line). The new tests go before the last test of the file (the test that checks that the main HOME holds no project).

- **A permission block rings "run blocked" with the reason.** Project `blk-perm`, report `RUNNING`; first tick. Then status `BLOCKED: permission denied for git submodule update` and a `.log` whose last result line denies `git submodule update --init` → one `run-outcome` event with `blocked.kind === 'permission'`, and one notification line that matches `-title blk-perm · run blocked -subtitle … -message permission denied for git submodule update; last denied: Bash: git. Next: Add an allow rule`. It would fail without the change: today the title is `run failed` and the event has no `blocked`.
- **A lost session turns blocked and rings once.** Project `blk-lost`, plan `a`: report `RUNNING` with `pipeline session started (pid <n>)`, where `<n>` is a live child that the test started (`node -e "setTimeout(()=>{},60000)"`); first tick → `running`, no `blocked`. The test stops the child by PID, waits for its exit, and sets the report time 2 minutes back with `utimesSync` → `/api/state` shows `run.status` starting `BLOCKED: lost session`, `run.outcome` `failed`, `run.blocked.kind` `lost`; one event and one `run blocked` notification; after `quiet()` and one more tick, still one notification. Plan `b` of the same project keeps a live child PID and an old report time → stays `running` with no `blocked` (the between-session gap: no claude process, launcher alive). It would fail without the change: today plan `a` stays `running`.
- **A lost session that flips back does not ring again.** In `blk-lost`, plan `a` again after its first ring: the test touches the report (time now) so it is under 60 s and `running` again, takes a tick, then sets the time back 2 minutes and takes a tick → the outcome is `failed` again, the new event has `blocked.repeat === true`, `watch.json` has `lostRung.a` equal to the PID, and the notify log still has one line for plan `a`. This test runs on its own test server, HOME and free ports (`startServer(envFor(...))` with the fake notifier, as the second-server tests of the file do), so it can stop that server by its PID, start a new one on the same HOME, and flip plan `a` the same way once more → still one notification line (the mark survived the restart). The shared test server is never stopped.
- **An old lost session writes the event, does not ring and does not reach the conductor.** Project `blk-old`: the same lost setup with the report time set 25 hours back after the first tick → the event in `events.jsonl` has `blocked.kind === 'lost'` and `blocked.old === true`; after `quiet()`, the notify log has no line for that plan. The conductor part is proven by the `conductorSkips` unit test.

### Harness constraints

- The test server runs with a fake notifier (`DASH_NOTIFIER`), so no test proves that Shipyard shows the notification on screen; the notify log line with title, subtitle and message is the evidence.
- No test kills a real `auto-pipeline.sh` launcher; the lost-session tests use a child PID that the test stops, and a report line in the launcher's format (`start_session()` writes `- <time> — pipeline session started (pid <n>)`).
- A real permission denial of `claude -p` is not run; the tests write a `result` line in the stream-json shape seen in `.plans/auto-runs/20261208-162824-fresh-session-every-step.log`.
- The page alert has no server test; the `checkAlerts()` harness test in `dashboard-notifications.test.mjs` and the browser test cover it.

### AI output

None.

## Browser test

- Routes: `/` (the board card of a blocked plan, the toast), `/?sel=<project>%2F<slug>` (the plan view with the run status), `/?checklist=<group>` (the checklist row step `failed`).
- Siblings: the Failed filter of the board (`app.js` filter list with `['failed', 'Failed', …]`), the checklist step chip.
- Same in every place: None.
- Widths: 1440 px and 390 px with touch.
- Account and data: a test dashboard by hand (`DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`, stopped by its PID) with a throwaway HOME and a made-up project `acme-web` with two reports: one `BLOCKED: permission denied for git submodule update`, and one `RUNNING` with Outcome `running`, the PID of a child process that the tester stops by PID, and a fresh report time.
- Before: a second test dashboard that runs the old code (`node <main checkout>/apps/dashboard/server.mjs` with `DASH_PORT=<another free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0`), on the same throwaway HOME, so both read the same project and reports; it is stopped by its PID. The owner's dashboard on http://127.0.0.1:4899 is not used, because it does not have the throwaway data.
- What to compare: open both pages while the lost report is under 60 s old (the plan shows running), then wait about 70 s for the page poll. The new code shows the `Run blocked` toast, `BLOCKED: lost session — …` on the card and in the plan view, and the plan under Failed. The old code with the same data keeps the plan running and shows no toast. The permission plan shows its `BLOCKED: …` status in both, and the new code has the same card look.

## How to verify

```bash
node --test apps/dashboard/test/blocked.test.mjs
node --test apps/dashboard/test/watch.test.mjs
node --test apps/dashboard/test/conductor-pure-conductor.test.mjs
node --test apps/dashboard/test/dashboard-notifications.test.mjs
node --test apps/dashboard/test/watcher-watcher.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
