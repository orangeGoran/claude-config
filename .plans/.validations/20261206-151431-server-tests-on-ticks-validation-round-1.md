# Validation round 1: 20261206-151431-server-tests-on-ticks.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round of the run)

## Findings

| ID | By | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | Step 3 lacks the "During a tick" rule; "switch off and on during the context refresh" breaks because the delivery runs inside the tick and `w.merge()`'s `settle()` answers after it | VALID | `server.mjs` `watchTick()` → `conductorDeliver(g)`; `conductorDeliverOnce()` awaits `chatContextRefresh(ch)`; `conductor.test.mjs` test at "the switch off and on during the context refresh" | Added the "During a tick" rule to step 3 with the concrete rewrite and the helper `w.mergeRows()` |
| F2 | Codex (blocking) | The 15 s retry test uses `settle()` (and `w.merge()`) around the failed delivery: an extra tick can resend before the "no tick" window | VALID | `settle()` asks a tick per check; `w.merge()` uses `settle()` | Step 4 rewritten: `w.mergeRows(9)`, exactly one `tick(p)`, `until()` for the failed state, 5 s with no tick |
| F3 | Codex (blocking) | The "next tick" check uses `settle()`, which can ask several ticks | VALID | same | Step 4: exactly one `tick(p)`, then `until()` with no ticks |
| F4 | Claude | Restart race: a tick right after the start can deliver before the reattached chat is busy | VALID | relay reattach sets `busy` on its first line; today the 2 s first-tick delay hides it | `restartMain(ready)`; Restarts rule; new decision bullet |
| F5 | Claude | "next tick answer is before + 1" cannot fail | VALID | only the test asks ticks | "Within a tick" rewritten: one tick, `until()` with no ticks; time assertion dropped |
| F6 | Claude | `chatOnLine()` named as the 3-quiet-seconds check; it is `chatIdleNow()` | VALID | `server.mjs` `const chatIdleNow` | Fixed in Reference implementation and step 3 "Time" |
| F7 | Claude | "Which wait changes" misses `watch.json` outside `world()` | VALID | "dash merge-parent …" test waits for `watch.json` `prs` | Added to the rule |
| F8 | Claude | "Time" misses the `sleep(500)` calls | VALID | `conductor.test.mjs` "a lead turn that ends while the dashboard is down" and the lead slots section | Added |
| F9 | Claude | The pause revert check is vague | VALID | `conductorDeliverOnce()` has two `paused` checks | Revert check names both checks and the failing assertion |
| F10 | Claude | `settle()` asks ticks back to back; each tick runs a fake `gh` per project | PARTIALLY VALID | cost note, not a defect | Harness constraints note: prefer `ticks(n)` + `until()` where the tick count is known |
| F11 | Claude | `home-slowtick` / `slow` names are stale | VALID | step 4 | Renamed to `home-retry` / `retry` |
| F12 | Codex | Plan 1 not merged; recheck its real code | VALID | plan 1 not on main | Step note: read the merged helpers and route first and mirror the real code |
| F13 | Codex | `quiet()` does not prove a child finished | PARTIALLY VALID | negative checks have no completion signal | Harness constraints: positive checks use `until()`; negative checks also check server state where it exists |

Only Codex found F2/F3 as blocking (the retry-test tick control); only Claude found F1 and F4–F11.

## Validation response

Applied F1–F13 (F10 and F13 partly, as notes). No owner decisions. Next: round 2.
