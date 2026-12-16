# Plan: Runs stopped by a usage limit resume by themselves when the limit opens

- **Base**: main
- **Tickets**: #338
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

A pipeline run that a Claude usage limit (5-hour or weekly) stopped continues by itself, from where it stopped, as soon as the limit opens again. The owner does not click ⟳ Resume. A run that failed for another reason stays failed. The quota hold (no new runs while held) and the ⟳ Resume button stay as they are.

Example from 2026-12-16: plan #314 failed at 04:30 and plan #296 at 04:33 with "stopped by the Claude 5-hour limit". The quota opened at 04:40. The owner resumed both at 08:52: 4 hours lost. With this plan, the watcher resumes both at the first tick after the 5-hour window resets and the launch gate is open (about 04:41 and 04:42, one start per gate gap).

This serves the "Launch queue" part of the dashboard (docs/plans-dashboard.md, "Launch queue": the quota guard).

## Context

- Parent plan sections: docs/roadmap.md has no section for the quota guard; the work extends the shipped quota guard (changelog.d/20261212-quota-guard.yaml) and the shared resume lock (`resumeRun()`, plan 4c-3).
- One plan, no parent plan: the change is one watcher step, one pure helper and its tests; nothing in it can ship on its own.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: None.
- What exists today (checked in this session):
  - `runLimit()` in apps/dashboard/core/watch.mjs reads the last Claude session of a failed run's log and gives the note `stopped by the Claude <weekly|5-hour> limit` from the last `rate_limit_event` with `status: "rejected"`, or `stopped by a Claude limit` from an error result text. It returns only text.
  - The rejected `rate_limit_event` line of a real run log has `rate_limit_info.resetsAt` (Unix seconds) and `rateLimitType` (checked: `grep -rho '"rate_limit_info":{[^}]*"status":"rejected"[^}]*}' .plans/auto-runs` gives `"resetsAt":1797392400,"rateLimitType":"five_hour"`).
  - `pipelineRunInfo()` in apps/dashboard/features/plans/project-plans.mjs gives `run.limit` through `runLimitOf()` (a memo per log file, keyed by size and modify time).
  - `quotaWatch()` in apps/dashboard/features/launch/quota-guard.mjs sends `quota-open`, but nothing resumes a run.
  - `resumeRun(proj, slug, mode, before)` in apps/dashboard/features/launch/routes.mjs is the one resume path (lock, live check, PR update hold, `before()`); apps/dashboard/AGENTS.md "A resume goes through one lock" makes it mandatory.
  - The watcher's auto-start in `watchProject()` (apps/dashboard/features/watcher/watcher.mjs, step 6) runs the gate check and the start inside `launch.withStartLock()` with `launch.gateNow(projects)`.
- Codex: a Codex limit never stops a run. The launcher moves a Codex step to Claude on a Codex quota or rate limit error (auto-pipeline.sh, `CODEX_REASON="quota or rate limit"`), and a ⟳ Resume starts on Claude (docs/plans-dashboard.md, "Engine per pipeline step"). So a run stops only on a Claude limit, also when Codex was at its limit first. The resume reads the engines at its start (`ctx.enginesEnv()`), so a Codex window that is still at the limit keeps the steps on Claude. This plan needs no Codex trigger.
- Old data: the new field is computed from existing run logs at read time; no stored data changes shape. No fix-up is needed. A run log from before this change that has a rejected limit event is resumed only when it is failed now, is not live, its stop is due (D2, D3) and its stop key has no record in `limitResumes` (the first tick after the deploy can resume such a run once; that is the wanted behavior for a run that is still stopped).

## Decisions taken for the owner

- **D1 — One plan, no parent plan.** The change is one watcher step plus a pure helper; there is no part that the owner could try on its own.
- **D2 — Trigger: the reset time of the limit event, plus no quota hold, plus an open launch gate.** A run is due when the time is past `resetsAt` of its rejected `rate_limit_event` plus 60 s (LIMIT_RESUME_SLACK_MS), and `gateNow()` is open (no Claude quota hold, room on the machine, the gap after the last start). Reason: the `quota-open` event alone comes up to minutes late or never (a stale reading), and a resume before the reset fails again at once; the reset time is in the log and exact.
- **D3 — The "known low" proof: a stop with no reset time, and an early open (a subscription switch).** A stop is also due, before its reset time or when it has none, when no quota hold is on and the Claude reading proves the usage low after the stop: the `five_hour` and the `seven_day` windows (the two windows that `quotaHold()` reads) are both there, each is past its reset time plus 60 s (`reset: true` and `now >= resetsAt + LIMIT_RESUME_SLACK_MS`: the server sets `reset: true` at the reset time itself, routes/usage.mjs) or has a reading that is fresh (`at` not older than QUOTA_EVENT_AGE_MS of quota-guard.mjs, 10 minutes, and not more than 60 s in the future), taken more than 60 s after the stop, and below the saved `quotaPct`. The proof counts only for a stop whose window is `five_hour`, `seven_day` or unknown (another limit type, for example a model limit, waits for its reset time). The stop time is the log's modify time. Reason: the same freshness rules as `quotaWatch()`; a weekly stop does not wait days after the owner switched the subscription (the quota-hold text offers that switch); a stale or future reading never proves anything.
- **D4 — Once per stop, kept for the life of the run.** `watch.json` of the project keeps `limitResumes: { <slug>: { key, tries, state, at } }` (`at`: the time of the last try, ms). The stop key is `session:<session id of the stopped Claude session>`, else `reset:<resetsAt ms>`, else `at:<stop ms>`. The session id comes first: two stops in different sessions with the same reset time (a resume through the D3 proof, then a new stop in the same window) are two stops, and a retry that starts no new Claude session keeps its key. The record is saved before the launcher starts (a crash never resumes twice). The record stays while the plan has a run report: a resumed run that shows `running` and then fails again with the same key (for example a Codex step fails before a new Claude session starts, so the last session is still the stopped one) is not resumed again, and the owner sees it as failed, as today. A run that fails again on a new limit has a new key and resumes again. The record goes when the plan has no run report any more (cleanup) or its plan file is gone.
- **D4b — A launcher that refuses the resume.** The launcher can exit with an error after `resumeRun()` started it (no worktree, `ONE_RUN_AT_A_TIME=1` and another live run). `runLauncher()` then keeps a `failed` record in `launch.launches`, and `notNow()` would hold the plan until a restart. The watcher copies its step 4 (the `pushRetries` and `PENDING_MS` pattern): a record with `state: 'pending'` whose run still has the same key and is not live counts as refused when its launch record is `failed`, or when it has no launch record and `Date.now() - at > PENDING_MS` (a restart empties `launch.launches`, and a crash after the save and before the launcher start leaves no launch record). A refused record gets `tries + 1`, `state: 'retry'` and its launch record deleted. A `retry` record is due again (in the same or a later tick) only when no other run of the project runs now (`runningCount()` of core/watch.mjs over the project's plans is 0): the dashboard does not know `ONE_RUN_AT_A_TIME`, so it waits for the other runs to end before it spends a try. When `tries` reaches LIMIT_RESUME_TRIES (3), the record gets `state: 'failed'`, and the watcher sends one `run-auto-resume-failed` event (`slug`, `output`: the redacted launcher output, or `no run started`) and one notification `did not resume`. A record whose run left `failed` (the run is live or its report is running) gets `state: 'started'`. Reason: a refused resume never vanishes without a word, and a project with one run at a time gets its stopped run resumed after its other runs end.
- **D5 — Through the launch gate and the start lock, one resume per tick.** The resume runs in `launch.withStartLock()` after `launch.gateNow(projects)` is open, like the watcher's auto-start, then calls `launch.resumeRun(proj, slug, undefined, before)`. Reason: 10 stopped runs must not start at the same second; the gate's gap and its run cap pace them. A stopped run goes before a new auto-start of the same project in the same tick (its work was already started).
- **D6 — The holds of the plan still win.** `before()` refuses when a start happened in any server after the gate check (`launch.loadLast() !== gate.lastStartAt`, as watcher step 6 does), when the owner holds the plan (`loadMeta(proj)[slug]?.hold`), when the plan's chat works (the check of `conductorResume()`: `c.busy`, `c.waits.size`, `c.bg.size` or `chat.parkedWorking(key)`), when the plan file has questions for the PO (`poQuestions(planText)`), when the project has a group and `conductor.sprintPaused(proj.group, planText)`, `conductor.sprintBaseHold(proj.group, planText)` or `sprints.mergeWait(proj.name, slug)` holds it, or when the plan file is gone from `.plans/` or is archived. A refusal saves no record, so a later tick tries again; also when the owner's ⟳ Resume takes the shared lock first (`busy: 'resume'` or `busy: 'live'`), and that run then shows as running, so the record is never needed. A `fence()` that throws LOST_LOCK inside `before()` is caught there (resumeRun() turns every throw of `before()` into `busy: 'write'`), `before()` returns a fixed text, and the step throws the saved LOST_LOCK after `resumeRun()` returns, so the tick stops as the fence rule asks. Reason: the same checks that `conductorResume()` and the step 6 start make.
- **D7 — One event and one notification per auto-resume.** The watcher adds the event `run-auto-resume` (`slug`, `limit`: the note, `resetsAt` when known) and one notification `resumed after the usage limit`. The conductor line is `<project> plan <slug> resumed by itself after the usage limit (<note>)`. Reason: the owner and the conductor see why a failed run runs again.
- **D8 — No page change.** The plan row keeps its "failed … ⟳ Resume" look until the resume starts; ⟳ Resume by hand still works at any time (the shared lock stops a double start). A "resumes by itself at 09:40" hint is not in this plan (not asked for).

## Hard rules

- **Restart after dashboard changes.** The plan changes apps/dashboard/core/watch.mjs, apps/dashboard/features/plans/project-plans.mjs, apps/dashboard/features/watcher/ and apps/dashboard/features/conductor/conductor.mjs. The pipeline run is in a worktree, so its report lists `npm run restart` under Open items.
- **No npm dependencies.** Only Node built-ins (`node:fs`, `node:path`); no package.json change.
- **Public repo: no private data.** Tests use made-up projects (`lr-web`) and made-up slugs; no real plan names, issue numbers of clients or paths.
- **Global rules affect every project.** Not touched: no change to the root CLAUDE.md or to skills/.
- **Never stop processes by name.** The server tests stop their test servers with `stopServer()` of apps/dashboard/test/teardown.mjs (by PID), as the watcher helpers do.
- **Tests for logic changes.** Unit tests for `runLimitStop()` and `limitResumeDue()`, a server test of the watcher step in apps/dashboard/features/watcher/, and an `eventLine()` case.
- **Docs: current state only.** docs/plans-dashboard.md gets one bullet in "Launch queue" and one row in the event table, in ASD-STE100, one line per paragraph.

## Contracts

- The project has no shared contract source.
- New watcher event types `run-auto-resume` (`slug`, `limit`, `resetsAt`) and `run-auto-resume-failed` (`slug`, `output`) in the event log (events.jsonl). Consumers: `eventLine()` of apps/dashboard/features/conductor/conductor.mjs (new cases) and the event table of docs/plans-dashboard.md. Telegram rules and the page read no event list by type for it (checked: `grep -rn "auto-launch" apps/dashboard/features/telegram apps/dashboard/page` gives nothing).
- New `watch.json` key `limitResumes` (per project): `{ <slug>: { key, tries, state, at } }`, state `pending`, `retry`, `started` or `failed`.
- New field `run.limitStop` (`{ window, resetsAt, sessionId, stoppedAt }` or null) in the plan rows of `/api/state`. The page does not read it.

## Reference implementation

- Closest existing pattern: the watcher's auto-start of a met plan in `watchProject()` (apps/dashboard/features/watcher/watcher.mjs, step 6) for the gate, the start lock and the once-only save; `conductorResume()` (apps/dashboard/features/conductor/ask-po.mjs) for a resume through `resumeRun()` with a `before()` check.
- Files read end to end (the parts named): apps/dashboard/core/watch.mjs (`outcomeEvents()`, `runLimit()`), apps/dashboard/features/plans/project-plans.mjs (`runLimitOf()`, `pipelineRunInfo()`), apps/dashboard/features/launch/quota-guard.mjs, apps/dashboard/features/launch/routes.mjs (`resumeRun()`, `gateNow()`, `withStartLock()`, the returned object), apps/dashboard/features/watcher/watcher.mjs (steps 3 to 7 of `watchProject()`, `notNow()`, the tick), apps/dashboard/features/watcher/index.mjs, apps/dashboard/features/conductor/ask-po.mjs (`conductorResume()`), apps/dashboard/features/conductor/conductor.mjs (`eventLine()`), apps/dashboard/features/watcher/watcher-quota.test.mjs (the usage file helpers and the run-limit test), apps/dashboard/features/conductor/watcher-run-resume.test.mjs (`resumes()` through `argsOf()`).
- Mirror:
  - `runLimit()` → `runLimitStop()` (same session slicing, shared through one inner helper, so the two never disagree on the last session).
  - `runLimitOf()` memo value → memo value `{ value, stop }`.
  - step 6 auto-start loop (`withStartLock` → `gateNow` → `testGateDelay` → re-checks → `fence()` → `loadLast()` check → save → start → event) → the auto-resume step (`withStartLock` → `gateNow` → `testGateDelay` → `resumeRun(…, before)` with the `loadLast()` check, the holds and the record save inside `before()`).
  - step 4 (a `pending` record, a `failed` launch record, `pushRetries` with PUSH_RETRY_MAX, `launch.launches.delete()`, the `auto-launch-failed` event) → the `limitResumes` record states, LIMIT_RESUME_TRIES and the `run-auto-resume-failed` event (the try count lives in `watch.json`, not in memory, so a restart does not reset it).
  - `canAutoLaunch()` (a pure check in core/watch.mjs) → `limitResumeDue()` (a pure check in apps/dashboard/features/watcher/limit-resume.mjs).
  - `case 'auto-launch'` of `eventLine()` → `case 'run-auto-resume'`.
- Deviations:
  - The key is saved inside `before()` (not before the call as in watcher step 6) — `resumeRun()` runs `before()` after its live check with no await until the launcher starts, so this is the last point where a refusal is still possible and the first point where the start is sure.
  - The pure helper lives in the watcher feature, not in core/watch.mjs — core/watch.mjs is shared code and the rule "a new feature module goes into a feature folder" keeps new watcher logic out of core; only the log reader goes to core, next to `runLimit()`.

## Affected files

- `apps/dashboard/core/watch.mjs` — modified: an inner helper for the last Claude session's objects, used by runLimit(); new export runLimitStop().
- `apps/dashboard/features/plans/project-plans.mjs` — modified: runLimitOf() keeps the stop too; pipelineRunInfo() gives limitStop.
- `apps/dashboard/features/launch/routes.mjs` — modified: the returned object gets QUOTA_EVENT_AGE_MS.
- `apps/dashboard/features/watcher/limit-resume.mjs` — new: LIMIT_RESUME_SLACK_MS, LIMIT_RESUME_TRIES, limitStopKey(), knownLow(), limitResumeDue().
- `apps/dashboard/features/watcher/watcher.mjs` — modified: startBusy() taken out of notNow(), the limitResumes records, the auto-resume step in watchProject(), the two notifications.
- `apps/dashboard/features/conductor/conductor.mjs` — modified: eventLine() cases run-auto-resume and run-auto-resume-failed.
- `apps/dashboard/test/watch.test.mjs` — modified: runLimitStop() tests.
- `apps/dashboard/features/watcher/limit-resume.test.mjs` — new: limitStopKey() and limitResumeDue() tests.
- `apps/dashboard/features/watcher/watcher-limit-resume.test.mjs` — new: server tests of the auto-resume step.
- `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs` — modified: one eventLine() case.
- `docs/plans-dashboard.md` — modified: a "Launch queue" bullet and an event table row.
- `changelog.d/20261216-limit-stop-auto-resume.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| runLimitStop() | apps/dashboard/core/watch.mjs | named export | apps/dashboard/features/plans/project-plans.mjs (it already imports runLimit from ../../core/watch.mjs) | none |
| limitStopKey(), knownLow(), limitResumeDue(), LIMIT_RESUME_SLACK_MS, LIMIT_RESUME_TRIES | apps/dashboard/features/watcher/limit-resume.mjs | named exports | apps/dashboard/features/watcher/watcher.mjs (same feature folder, relative import `./limit-resume.mjs`) | none: a pure module, no routes, no NEEDS |
| QUOTA_EVENT_AGE_MS | apps/dashboard/features/launch/quota-guard.mjs (named export, exists) | the object of `launchRoutes()` in apps/dashboard/features/launch/routes.mjs (new key) | apps/dashboard/features/watcher/watcher.mjs reads `launch.QUOTA_EVENT_AGE_MS` (no import across features) | none |
| runningCount() | apps/dashboard/core/watch.mjs (exists) | named export | apps/dashboard/features/watcher/watcher.mjs (`../../core/watch.mjs`) | none |
| the auto-resume step | apps/dashboard/features/watcher/watcher.mjs `watchProject()` | — | — | uses `launch` (launchNow(): withStartLock, gateNow, testGateDelay, loadLast, launches, resumeRun, RESUME_BUSY, quotaHoldNow, loadQuotaPct), `redact`, `chat`, `conductor`, `sprints`, `loadMeta`, `poQuestions`, `saveWatch`, `fence`, `notifyMac`, `notifyParts`, `selQuery`, `ctx.usageNow()`, `launch.loadQuotaPct()`; all are in the destructured ctx or the feature objects already, except `usageNow`, which is added to WATCHER_NEEDS (it is a CTX key: LAUNCH_NEEDS lists it) |

No new route, no new feature entry, no new CTX key.

## Breaking changes

- `runLimit()` keeps its signature and its result (checked consumers: `runLimitOf()` in apps/dashboard/features/plans/project-plans.mjs, apps/dashboard/test/watch.test.mjs). Its inner slicing moves to a helper; the existing `runLimit` tests prove the same output.
- `runLimitOf()` is module-private; its one caller `pipelineRunInfo()` changes with it.
- None else.

## Steps

1. In apps/dashboard/core/watch.mjs, move the session slicing of `runLimit()` (the compact marker cut, the last init session, the JSON parse) into a module-private helper `lastSession(logTail)` that gives `{ objs, sessionId }`: the parsed objects of the last Claude session and its session id (null when the log has no init line). `runLimit()` calls it; its output does not change.
2. In the same file, add and export `runLimitStop({ logTail, outcome })` with an ASD-STE100 doc comment. It uses exactly the decision of `runLimit()`: for `outcome === 'failed'` only, when the last session ended in an error (its last `result` has `is_error: true`, or it has no `result`), it reads the **last** `rate_limit_event` of the session; only when that last event has `status: 'rejected'` it gives `{ window: rateLimitType or null, resetsAt: rate_limit_info.resetsAt * 1000 or null, sessionId }`; with no such last rejected event and an error result text that names a usage or rate limit (the same regex as `runLimit()`) it gives `{ window: null, resetsAt: null, sessionId }`; else null. A `resetsAt` that is not a positive finite number gives null. A rejected event followed by an allowed event gives null, unless the error result text names a usage or rate limit: then `{ window: null, resetsAt: null, sessionId }` (as `runLimit()` gives `stopped by a Claude limit`).
3. In apps/dashboard/features/plans/project-plans.mjs, change `runLimitOf()` to return `{ value, stop }`: `stop` is `runLimitStop()` of the same log tail plus `stoppedAt` (the log's `mtimeMs` from the stat it already makes; null when there is no log), kept in `limitMemo` beside `value`. A run that is not failed gives `stop: null`. `pipelineRunInfo()` sets `limit: r.value` and `limitStop: r.stop`.
4. Add apps/dashboard/features/watcher/limit-resume.mjs with doc comments: `LIMIT_RESUME_SLACK_MS = 60000`, `LIMIT_RESUME_TRIES = 3`; `limitStopKey(stop)` → `'session:' + sessionId`, else `'reset:' + resetsAt`, else `'at:' + stoppedAt`, else null (D4); `knownLow({ windows, stoppedAt, now, limitPct, maxAgeMs })` (`windows` is the array of `usageClaude().windows`; find each window by `name`) → true only when the `five_hour` and the `seven_day` windows are both in `windows` and each one has `reset: true` and `now >= resetsAt + LIMIT_RESUME_SLACK_MS`, or has `at` with `now - at <= maxAgeMs`, `at <= now + 60000`, `at > stoppedAt + LIMIT_RESUME_SLACK_MS` and `pct < limitPct` (D3); `limitResumeDue({ stop, saved, now, windows, limitPct, hold, maxAgeMs, othersRunning })` → true only when `limitStopKey(stop)` is not null, `saved` is missing, or has another key, or has the same key with `state: 'retry'` and `othersRunning` is 0, `hold` is null, and either `stop.resetsAt` is set and `now >= stop.resetsAt + LIMIT_RESUME_SLACK_MS`, or `stop.window` is `five_hour`, `seven_day` or null and `knownLow()` is true (D2, D3). The caller passes `maxAgeMs` = `launch.QUOTA_EVENT_AGE_MS` (see plan step 6) and `othersRunning` = `runningCount()` of the project's other plans.
5. Add apps/dashboard/features/watcher/limit-resume.test.mjs (see Tests, unit), and the `runLimitStop()` cases to apps/dashboard/test/watch.test.mjs. Run both with the "Test (one file)" row.
6. In apps/dashboard/features/launch/routes.mjs, import QUOTA_EVENT_AGE_MS beside `quotaGuard` from `./quota-guard.mjs` and add it to the object that `launchRoutes()` returns (no feature-to-feature import, so `KNOWN_USES` of apps/dashboard/test/features.test.mjs does not change). In apps/dashboard/features/watcher/watcher.mjs, add `usageNow` to WATCHER_NEEDS, import the helpers from `./limit-resume.mjs` and `runningCount` from `../../core/watch.mjs` (a feature may import core). In `watchProject()`, inside `if (proj.hasPipeline)` after `next.outcomes`, build `next.limitResumes` from `saved.limitResumes ?? {}` (D4, D4b): drop the record of a slug with no plan in `plans` or no `p.run`; a record whose run is live or not failed gets `state: 'started'`; a `pending` record whose run is still failed with the same key and not live is refused when its `launch.launches` record is `failed`, or when it has no launch record and `Date.now() - rec.at > PENDING_MS`; a refused record gets `tries + 1`, `state: 'retry'` and its launch record deleted (`launch.launches.delete(proj.name + '/' + slug)`, as watcher step 4 does for a push retry), and when `tries + 1` reaches LIMIT_RESUME_TRIES it gets `state: 'failed'` instead (a `failed` launch record stays, so `startBusy()` holds the plan until the owner acts) and pushes one `run-auto-resume-failed` event (`slug`, `output`: `redact()` of the launch output, or `no run started`).
7. Move the first line of `notNow()` (the launch record, chat busy or waiting, parked chat and PR update checks) into a named helper `startBusy(p)` inside `watchProject()`; `notNow()` calls it first, so its behavior does not change. Add `c.bg.size` only in the resume check of step 8, not in `startBusy()`.
8. In `watchProject()`, between the push-wait loop (`for (const p of plans) if (pushable(p)) await pushCheck(p);`) and the watcher step 6 auto-start loop, add the auto-resume step: for each non-archived plan `p` with `p.run?.outcome === 'failed'`, `p.run.limitStop`, not `p.live`, and `limitResumeDue()` true (with `saved` = `next.limitResumes[p.slug]`, `launch.quotaHoldNow()`, `ctx.usageNow().usageClaude().windows`, `launch.loadQuotaPct()`, `launch.QUOTA_EVENT_AGE_MS` and `othersRunning` = `runningCount(plans.filter((x) => x.slug !== p.slug && !x.archived), Date.now(), STALE_RUN_MS)`), skip it when `cache.get('launch-gate-closed')`, when `startBusy(p)` is true, or when `pipelineLive()` is true. Then run in `launch.withStartLock()`: `const gate = await launch.gateNow(projects)` (closed → set `launch-gate-closed`, stop), `await launch.testGateDelay()` (as watcher step 6), then `launch.resumeRun(proj, p.slug, undefined, before)` where `before()` makes the D6 checks (the first one: `launch.loadLast() !== gate.lastStartAt` → refuse), calls `fence()` in a `try` (a LOST_LOCK goes into a local `lost` and `before()` returns the fixed text `the watcher lock is lost`), sets `next.limitResumes[p.slug] = { key, tries: <the record in next.limitResumes has the same key ? its tries : 0>, state: 'pending', at: Date.now() }` and `saveWatch(proj, next)`, and returns null. After `resumeRun()` returns, `if (lost) throw lost`. On `{ ok: true }` push the `run-auto-resume` event (`slug`, `limit: p.run.limit`, `resetsAt` when known) and end the auto-starts and auto-resumes of this tick for the project (one start per tick, D5). On a refusal, log one line with a fixed text: `RESUME_BUSY[r.busy]` for `resume` and `live`, `a PR update holds the plan` for `pr-update`, else the `before()` text; then go on with the next plan.
9. In the notification loop of step 7 of `watchProject()`, add `else if (e.type === 'run-auto-resume') note(e.slug, 'resumed', 'Resumed after the usage limit' + (e.limit ? ': ' + e.limit : ''))` and `else if (e.type === 'run-auto-resume-failed') note(e.slug, 'did not resume', e.output)`.
10. In apps/dashboard/features/conductor/conductor.mjs `eventLine()`, add two one-line cases: `case 'run-auto-resume': t = p + ' plan ' + val(x.slug) + ' resumed by itself after the usage limit' + (x.limit ? ' (' + val(x.limit) + ')' : ''); break;` and `case 'run-auto-resume-failed': t = p + ' plan ' + val(x.slug) + ' did not resume after the usage limit: ' + val(x.output); break;`, and both cases in apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs. conductor.mjs has 799 lines (`wc -l apps/dashboard/features/conductor/conductor.mjs`), so it ends at about 801: the run report names the split of conductor.mjs as an open item (apps/dashboard/AGENTS.md "A file stays under about 800 lines"); the split is not part of this plan.
11. Add apps/dashboard/features/watcher/watcher-limit-resume.test.mjs (see Tests, server), run it alone with the "Test (one file)" row.
12. In docs/plans-dashboard.md, "Launch queue": one bullet after the quota guard bullet: a run that a Claude usage limit stopped resumes by itself (`--resume <slug>` in its mode) at the first watcher tick after the limit's reset time plus 60 s, when the launch gate is open; also earlier, or with no reset time, when a fresh Claude reading taken after the stop shows the 5-hour and the weekly window below the limit (for example after a subscription switch); once per stop; a launcher that refuses (or a resume that shows no run after 10 minutes) is tried again only while no other run of the project runs, 3 tries in total, then one `run-auto-resume-failed` event and one notification; the owner's hold, a working chat, PO questions and the sprint holds still hold it; ⟳ Resume by hand still works. Add the `run-auto-resume` and `run-auto-resume-failed` rows to the event table, and to the "Quota lines" bullet of the conductor section one example: `acme-web plan lang resumed by itself after the usage limit (stopped by the Claude 5-hour limit)`.
13. Add changelog.d/20261216-limit-stop-auto-resume.yaml (`/changelog-entry`): kind added, audience internal, scope dashboard, with "After the merge, run npm run restart."

## Tests

### Unit tests

- apps/dashboard/test/watch.test.mjs, `runLimitStop()`:
  - a failed run whose last session has a rejected `five_hour` event with `resetsAt: 1797392400` and an error result → `{ window: 'five_hour', resetsAt: 1797392400000 }`; the same with `seven_day`.
  - an error result text "usage limit reached" and no event → `{ window: null, resetsAt: null }`.
  - outcome `needs-you`, or a last session that ended with `is_error: false`, or a rejected event only in an earlier session (a later launch) → null.
  - the `/compact` session after `-> compacting session <id>` does not count (same log as the existing `runLimit` compact test) → the same answer as `runLimit()` says.
  - a `resetsAt` of `"x"` or `0` → `resetsAt: null`.
  - a rejected event followed by an allowed event in the same session, with an error result that names no limit → null (the same case as the existing `runLimit` test of that sequence); the same with an error result text "rate limit reached" → `{ window: null, resetsAt: null }`.
  - the result carries `sessionId` of the last session.
  - the existing `runLimit` tests pass unchanged (proof that step 1 did not change it).
- apps/dashboard/features/watcher/limit-resume.test.mjs:
  - `limitStopKey()`: a session id → `session:<id>` (also when a reset time is there); no session id, a reset time → `reset:<ms>`; only stop time → `at:<ms>`; none → null; two stops with the same reset time and different session ids → two keys.
  - `limitResumeDue()`: 59 s after the reset → false; 61 s after → true; a hold → false; a saved record with the same key (`pending`, `started` or `failed`) → false; the same key with `state: 'retry'` and `othersRunning` 0 → true, with `othersRunning` 1 → false; a new key (a second stop) → true.
  - `knownLow()` / the proof: only one of the two windows → false; a window read before the stop + 60 s → false; a reading older than `maxAgeMs` → false; a reading 2 minutes in the future → false; both windows fresh, after the stop and below `limitPct` → true; one window at `limitPct` → false; a window with `reset: true` and an old `at` counts as low 61 s after its `resetsAt` and not 10 s after it.
  - a weekly stop with its reset 3 days ahead and a fresh low proof → true (subscription switch); a stop with window `seven_day_opus` and a fresh low proof before its reset → false.

### End-to-end tests

The project has no HTTP endpoint change. The server test apps/dashboard/features/watcher/watcher-limit-resume.test.mjs plays the end-to-end part, with the helpers of apps/dashboard/features/watcher/watcher-helpers.mjs (`makeRepo`, `register`, `unregister`, `settle`, `quiet`, `argsOf`, `events`, `ofType`, `watchJson`, `notes`, `resetGate`), the usage file helpers of watcher-quota.test.mjs (copied in the file: `writeUsage`, `cleanQuota`), and a test server with `DASH_TEST_TICK=1` (apps/dashboard/AGENTS.md "Watcher tests ask for ticks"):

- a failed run whose log has a rejected `five_hour` event with a reset 1 hour ahead → after ticks, no `--resume` call (`argsOf()`), no event. Then a log with a reset 2 minutes in the past → exactly one `--resume a --to-pr` call, one `run-auto-resume` event with `limit: 'stopped by the Claude 5-hour limit'`, one notification, `watch.json` `limitResumes.a` has `key: 'session:s1'` (the log's init line has session id `s1`), `tries: 0` and `state: 'pending'`.
- the same run still failed on the next ticks → no second call (once per stop).
- the run report goes to `RUNNING` (the record gets `state: 'started'`) and then back to `FAILED` with the same log (same last session) → no second call; the record stays.
- the run fails again in a new session `s2` with the same reset time in the past (a stop in the same window) → a second call, key `session:s2`.
- a failed run with no limit event (an ordinary `FAILED: implement`) → never resumed.
- a usage reading with the weekly window at 95% (reset 3 days ahead) and `quotaPct` 90 (a Claude quota hold), and a 5-hour stop whose reset is in the past → no call while held; after a low weekly reading → one call.
- a restart: the test writes into `watch.json` a record `{ key: 'session:s1', tries: 0, state: 'pending', at: <11 minutes ago> }` for a failed run with that key and no launch record in the server → one `--resume` call at the next asked tick, the record has `tries: 1`.
- a launcher that keeps being refused while another run of the project shows `RUNNING` for more than 3 ticks → no try is spent while that run runs (`tries` stays 1); after it ends → the next try.
- the owner's ⟳ Resume (`POST /api/resume`) while the stop is due → one launcher call only (the shared lock), the run shows running, and no `run-auto-resume` event follows for that stop.
- the owner holds the plan (`POST /api/hold`) → no call, no key saved; after the release → one call.
- the plan file has a `## Questions for the PO` bullet → no call.
- two stopped runs in one project with past resets → exactly one call after the first asked tick (one start per project per tick, D5), the second after the next asked tick, each once (the harness runs with `DASH_LAUNCH_GAP_MS: '0'` of `envFor()`, so the gap does not hold the second).
- a stop with no reset time (error text only, init line with session id `s1`): a reading older than the stop → no call; a fresh low reading of both windows → one call, key `session:s1`.
- a launcher script that exits 1 on `--resume` (a `script` of `makeRepo()`) → the resume is tried 3 times in total over later ticks (3 `--resume` calls in `argsOf()`), then one `run-auto-resume-failed` event, one notification, the record has `state: 'failed'`, and no fourth call.
- a start in another server between the gate check and the resume (the test writes the last start file after the gate check, with `DASH_TEST_GATE_DELAY_MS` and `launch.testGateDelay()` as the existing watcher hold test does) → no call in that tick, no record; a call at a later tick.

Each test removes its projects in `finally` (`unregister()`) and calls `cleanQuota()`.

### Harness constraints

- The harness has no real `claude` and no real usage API: the run log and the usage reading are files that the test writes (as watcher-quota.test.mjs does). The real launcher's resume from the stopped step is not asserted here; the existing `--resume` tests of `auto-pipeline.sh` cover it. The test asserts the launcher call (`--resume <slug> <mode flag>`) through `argsOf()`.
- The macOS notification is asserted through the test notifier lines (`notes()`), not a real notification.
- A lost watcher lock inside `before()` is not reproduced in the server test (the lock belongs to the one test server); the code of plan step 8 that catches LOST_LOCK and throws it after `resumeRun()` is checked by code review and by the existing lost-lock handling of the tick (`if (e === LOST_LOCK) throw e`).

### AI output

None.

## Browser test

None — the plan changes no screen: the page reads no new field, and the run row looks as it does today until the resume starts.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/watch.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/limit-resume.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-limit-resume.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-quota.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
