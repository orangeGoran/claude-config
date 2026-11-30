# Validation round 1: 20261130-130005-insights-quality-panels

- Claude (plan-validator): ON — APPROVE WITH CHANGES, report `-validation-claude-1.md`
- Codex: ON — APPROVE WITH CHANGES, report `-validation-codex-1.md`
- Regressions from the previous round: none (first round)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | The Revert regex misses 5 finished real reports (a note in parentheses after a count, text after `invalid`) | VALID — checked with `grep -h -E "^\s*Revert checks:"` on the 5 named reports | Step 2 regex now allows `(…)` after each count and any text after `invalid`; Decisions line rules; new made-up test per variant |
| F2 | Codex (blocking) | A `v: 1` line whose `.log` is gone is never found by `syncLedger()` (it lists `.log` files, `insights.mjs` `syncLedger()` readdir filter), so the "old lines upgrade by themselves" promise is too broad | VALID | Goal, a new Decision, docs step 12 and the release note step qualify it; new test "gone log" (with and without report) |
| F3 | Codex | `Round 0` passes the round regex, but the contract says rounds ≥ 1 | VALID | Regex `Round ([1-9]\d*)`; test case |
| F4 | Codex | Plan 3 is not on main, so its wiring cannot be checked | VALID, already covered | Step 1 re-checks on the merged main; no change |
| F5 | Claude | Upgrades share the 20-line watcher budget | VALID | New Decision + docs line |
| F6 | Claude | The docs line "it adds only the runs that changed" is not in step 12 | VALID | Step 12 changes it |
| F7 | Claude | `--migrate` before the restart hides runs on the old dashboard | VALID | Decision "Restart first", Hard rules restart line, release note step |
| F8 | Claude | The harness note says the suite never runs the watcher, but `watcher.test.mjs` runs ticks | VALID | Harness constraints line rewritten |
| F9 | Claude | Build the upgrade test's `src` with `statSync()` (exact float mtimes) | VALID | Test line |
| F10 | Claude | Rename the `insightsRuns: v 1 lines only…` test | VALID | Affected files line names the new title |

Only Claude found F1 and F5–F10; only Codex found F2–F4.

## Validation response

All findings accepted (F4 needed no change). No owner decision raised. Accepted blocking fixes: F1 (Claude), F2 (Codex) → round 2.
