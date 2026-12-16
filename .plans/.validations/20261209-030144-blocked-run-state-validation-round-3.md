# Validation round 3: 20261209-030144-blocked-run-state.md

- Run round: 1 of 2 (`--max-rounds 2`)
- Claude (plan-validator): ON — `-validation-claude-3.md`, NEEDS REWORK
- Codex (validate-plan): ON — `-validation-codex-3.md`, NEEDS REWORK
- Reason for this run: the plan is from 2026-12-09; main moved the dashboard into `core/`, `features/`, `routes/` and `page/js/`, and added the limit-stop auto-resume (#338, PR #346) and `--stack-on` (#343, PR #349).

## Regressions

None (first round of this run; no diff to check).

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | Every server, page and test path is stale (pipelineRunInfo, listPlans, watchProject, outcomeEvents, planStep, conductor, alerts, test files) | VALID | Context, Hard rules, Reference implementation, Affected files, Steps, Tests and Browser test rewritten with the current paths (checked: `project-plans.mjs:131/:227`, `project-runs.mjs:71/:208/:298`, `watcher.mjs:29/:35/:168/:526`, `core/watch.mjs:85/:146/:232`, `conductor.mjs:136/:266/:470`, `alerts.js:134/:189`, `board.js:38`) |
| F2 | Claude B2 | Wiring: consumer is `routes/project-runs.mjs`; `CRASH_FREE_MS` is local to `features/launch/routes.mjs:47`; `STALE_RUN_MS` not in `PROJECT_RUNS_NEEDS` | VALID | New module `core/blocked.mjs` with `LOST_GRACE_MS` and `LOST_OLD_MS`; `redact` imported from `core/watch.mjs`; Wiring table rewritten, no CTX key |
| F3 | Claude B2 | Lost guard must use `launch.launches` and the row's `chatting` expression incl. `chat.parkedWorking(key)` | VALID | Step 3 uses both |
| F4 | Claude B3, Codex B4 | Telegram reads every `run-outcome` (`watcher-notify.mjs:109`, `telegram/rules.mjs:119-121`): old and repeat lost runs would send phone messages | VALID | New step 7, Contracts, Breaking changes, docs step, `rules.test.mjs` cases; decision "No phone channel" replaced; text for a blocked run: `run blocked` with reason and next (decision taken) |
| F5 | Claude B4 | A limit-stopped run (ENDED + `run.limitStop`) auto-resumes; "Resume the run." is wrong advice | VALID | `blockedOf()` gives null with `limitStop`; new decision; Context names it; unit case and watcher test `blk-limit` |
| F6 | Claude B5, Codex B2 | `node --test` is blocked by the test-line hook | VALID | Steps 10-12 and How to verify use `check-slot.mjs one` in the background + `wait` (allow rule `.claude/settings.json:38`) |
| F7 | Codex B3 | The before-server browser command (`node <main checkout>/apps/dashboard/server.mjs`) is outside the run's allow rule | VALID | Browser test: no old-code dashboard; the "before" is the under-60-s state and the watcher tests |
| F8 | Codex B5 | Page: a live run that stops as an old lost run falls back to `Run failed` | VALID | Step 9 (a): no alert for `blocked.old`; harness pass (5) |
| F9 | Codex B6 | `lastDenial()` can take a denial from an earlier session | VALID | `lastDenial()` reads only `lastSession()` objects; new decision; unit case `s1` denial then `s2` none → null |
| F10 | Claude NB | Mirror `runLimitOf()` / `logTail()` instead of a second 256 KB read | VALID | Step 2: `denial` computed in the `runLimitOf()` memo; non-enumerable `run.denial` |
| F11 | Claude NB | `conductor.mjs` is 801 lines | VALID | Hard rule bullet: the run report names the split as an open item |
| F12 | Claude NB | Stale reason about the open compaction plan (now in `.plans/done/`) | VALID | Removed from the first decision |
| F13 | Claude NB | Say why the report PID line and not `<slug>-chain.pid` | VALID | New decision |
| F14 | Claude NB | Where the blocked part goes in `eventLine()`; test event needs a status | VALID | Step 8: after ` — <limit>`; test event has a status |
| F15 | Claude NB | `checkAlerts()` harness misses `onScreen`, `checkStaleUpgrades`; loop must stay first | VALID | Step 9 and the harness test |
| F16 | Claude NB | Keep `limit` in `next.outcomes`; `lostRung` in blank and `next` copy | VALID | Steps 5 and 6 |
| F17 | Claude NB | Main-HOME test moved to `watcher-tick.test.mjs:145` | VALID | Server tests go into a new `watcher-blocked.test.mjs`; the rule is dropped |
| F18 | Claude NB | Changelog `audience: both` needs `customer` | VALID | `audience: internal` (decision taken) |
| F19 | Claude NB | `test/dashboard-runs.test.mjs:178-179` writes PID lines into a fresh RUNNING report | VALID | Listed under Breaking changes as a checked consumer |
| F20 | Codex NB | Delivery is at most once | VALID | New decision |
| F21 | Claude edge | Auto-resume in flight: old PID line while the launcher starts | VALID (no code change) | Context: `resumeRun()` → `runLauncher()` sets `starting` (`features/launch/routes.mjs:67`, `:150`), so the guard covers it; and a limit-stopped run is `failed`, not `running` |
| F21b | Claude edge | Stacked run (`--stack-on`) | VALID (no code change) | Context names it |

Only Claude found: F2, F3, F5, F10-F19, F21. Only Codex found: F7, F8, F9, F20. Both: F1, F4, F6.

## Own fix while reconciling

- Steps → step 1 `blockedOf()`: a `BLOCKED` status with Outcome still `running` and a dead launcher must be `lost` (else the outcome stays `running` and nothing rings). The rules now run in order: limitStop → lost → non-failed null → permission / blocked / ended. Two unit cases added.

## Owner decisions

None needed. Safe choices taken and written under "Decisions taken for the owner": Telegram text `run blocked`, limit stop gives no blocked object, `audience: internal`, `core/blocked.mjs`.

## Validation response

All 6 Claude blocking findings and all 6 Codex blocking findings are valid and fixed in the plan. All non-blocking findings are applied. No finding was rejected.
