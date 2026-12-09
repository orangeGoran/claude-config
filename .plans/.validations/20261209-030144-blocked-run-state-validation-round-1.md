# Validation round 1: 20261209-030144-blocked-run-state.md

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES (1 blocking, 11 should-fix). Report: `20261209-030144-blocked-run-state-validation-claude-1.md`.
- Codex: ON — NEEDS REWORK (5 blocking, 2 non-blocking, 3 edge cases). Report: `20261209-030144-blocked-run-state-validation-codex-1.md`.
- Regressions from the previous round: none (first round).

## Findings

| ID | Source | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C1 | Codex (blocking) | The PID command shape is not proven; a live run can be marked lost | PARTIALLY VALID | `runLauncher()` in `server.mjs` spawns `bash <launcherScript> …`, and a test with a background group showed that the fork keeps the parent's argv. So the command check would work, but it adds a blocking `ps` per state build and only false alarms. | The `ps` command check is removed: gone = `!pidAlive(pid)`. Decision line and Deviations updated. |
| C2 | Codex (blocking) | The page alerts at live→false, before `run.blocked` exists; no later alert | VALID | `checkAlerts()` in `app.js` alerts only when `was.run && !run`. | Step 7: `wasBlocked` map alerts `Run blocked` when a stopped run gets `blocked`. Browser test waits for it. |
| C3 | Codex (blocking) | `outcomeEvents()` gives no events with no saved outcomes | PARTIALLY VALID | `watch.mjs` → `outcomeEvents()` returns `[]` for `prev == null`: the first tick of a project is a baseline for every outcome, by design. Registered projects have saved outcomes after the update. | Context states the baseline rule; tests take the first tick before the run turns lost. |
| C4 | Codex (blocking) | Raw denied input can leak secrets | VALID | `tool_input.command` can hold a token or a URL query. | `lastDenial()` gives only the tool name and at most 2 plain words of a Bash command; a test with a token and a URL query. |
| C5 | Codex (blocking) | `size - 256 KB` is negative for a short log | VALID | — | `Math.max(0, …)`, the cut first line is dropped; short and 300 KB tests. |
| C6 | Codex (non-blocking) | 60 s is report age, not time since death | VALID | — | Decision line states it. |
| C7 | Codex (non-blocking) | Browser test fixtures give no live→stopped transition | VALID | — | Browser test: open under 60 s, wait 70 s for the blocked alert. |
| C8 | Codex (edge cases) | No PID, split line, reason change while failed | VALID | — | `sessionPid` null → never lost; cut line dropped; decision: no new event when only the reason changes. |
| L1 | Claude (blocking) | A `CLEANED` report would show as lost | VALID | `auto-pipeline.sh` `--cleanup` writes `CLEANED` and removes the Outcome line; `outcomeOf()` gives `running`. | `blockedOf()` skips `/^(CLEANED|unknown)/`; unit test. |
| L2 | Claude | Flapping rings twice | VALID | A busy chat or a starting launch flips the run back to running. | `watch.json` `lostRung[slug] = pid`: one ring per session PID; a watcher test. |
| L3 | Claude | The chat guard checks only `busy` | VALID | The row's `chatting` uses `busy || bg.size`. | Step 3 checks `ch.busy || ch.bg.size`. |
| L4 | Claude | Lost rule must use `run.outcome`, not `outcomeOf(status)` | VALID | `sync_report_outcome()` keeps Outcome `running` at `VERIFIED` in pr mode. | `blockedOf()` takes `outcome`; unit test with `VERIFIED`. |
| L5 | Claude | Old lost runs still reach the conductor | VALID | `addEvents()` queues every event that `conductorSkips()` lets through. | `blocked.old` and `conductorSkips()` skips it; unit and watcher tests. |
| L6 | Claude | Watcher test order (first tick is a baseline) and `quiet()` | VALID | `outcomeEvents()` baseline; `apps/dashboard/AGENTS.md` "Watcher tests ask for ticks". | Tests take the first tick first; `quiet()` before each no-ring check. |
| L7 | Claude | `web19` is taken; unregister in finally | VALID | `watcher.test.mjs` uses `web19`. | New names `blk-perm`, `blk-lost`, `blk-old`; `unregister()` in `finally`. |
| L8 | Claude | Page change has no test; `dashboard.test.mjs` missing | VALID | The `serverRings()` test in `dashboard.test.mjs`. | Added to Affected files, Tests and How to verify. |
| L9 | Claude | Browser test cannot show a toast as written | VALID | Same as C7. | Same fix as C7. |
| L10 | Claude | PID reuse: check the slug in the command | INVALID | A reused PID gives a missed alarm, the behavior of today; a command check needs a `ps` call per state build (L11). | Recorded as a decision with its reason. |
| L11 | Claude | Blocking `ps` per state build | VALID | `psCommand()` uses `execFileSync`. | No `ps` call at all (C1). |
| L12 | Claude | Unclear: prefix strip, parse error, old-run fallback, one way to read the report | VALID | — | Step 1 gives the prefix regex and null on a parse error; old lost run rings nothing (decision); step 2 picks the non-enumerable `content` field. |

Found by one validator only: C1, C3, C4, C5 (Codex); L1, L2, L3, L4, L5, L8, L10, L11 (Claude). Found by both: C2/L9, C7/L9, C6, L6 (partly C3).

## Validation response

Applied: C1 (partly), C2, C3 (partly), C4, C5, C6, C7, C8, L1–L9, L11, L12. Rejected: L10 (a reused PID gives a missed alarm, never a false one, and a command check needs a blocking `ps`). No owner decision needed. Accepted blocking fixes this round: yes (C2, C4, C5, L1) → round 2.
