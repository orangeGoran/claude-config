# Validation round 1: 20261212-014309-launch-gap-test-load-safe

- Claude (plan-validator): ON — APPROVE WITH CHANGES
- Codex (validate-plan): ON — NEEDS REWORK
- Regressions from the previous round: none (first round of this run)

## Findings

| ID | Validator | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex | Waits read `args.log`, asserts read `starts.log`; the launcher writes `starts.log` later | VALID (blocking) | `PIPE_SCRIPT` writes `args.log` first (`watcher-helpers.mjs:111`). Steps 2–4 now wait on `startOf(root, <args>)`. |
| F2 | Codex only | The first-start wait `argsOf(root).length === 1` times out when g2 starts before the first look | VALID (blocking) | `watcher-launch-queue.test.mjs:80`. Step 2 now waits on `startOf(root, '--to-pr g1.md')`; step 4 the same for a1. |
| F3 | Codex only | A delayed launcher can read a later start's time from `launch-last.json`; capture per start and test a delayed launcher | PARTIALLY VALID (blocking) | The failure is fail-closed (it never passes by mistake). Added an `at !==` assert with a clear message and raised the q-gap-timer gap from 1.5 s to 3 s, so each launcher has 3 s. A per-start server record or a delayed-launcher test needs a production change: rejected (decision "No production change"); written in Harness constraints. |
| F4 | Claude only | Lines read by position (`[0]`, `[1]`) | VALID | Added `startOf(root, prefix)`; all asserts find starts by arguments. |
| F5 | Claude only | `queuedLaunch()` gives `reason: null` after an open gate check | VALID | `routes.mjs` `queuedLaunch()`. The reason check accepts null. |
| F6 | Claude only | Decision 2 reason (60 s queue interval) is wrong under `DASH_TEST_TICK=1` | VALID | Decision text rewritten: the test asks for no ticks, so only the ▶ Launch check and the gap timer can start a2. |
| F7 | Claude only | Shell `\n` needs `\\n` in the JS template literal | VALID | Step 1 says so, mirroring `RUNNING_SCRIPT`. |
| F8 | Claude only | Missing `launch-last.json` makes `startsOf()` throw | VALID | `at` is `NaN` when the word does not parse. |
| F9 | Claude only | Restart rule: the file is under `apps/dashboard/features/` | VALID | Hard rules line now says why no restart is needed. |
| F10 | Claude only | `cat` named but not used | VALID | Now `tr` and `printf`. |
| F11 | Claude only | Name the remaining flake risk in Harness constraints | VALID | Added (with F3). |
| F12 | Codex only | The grep in How to verify matches the helper declaration too | VALID | Grep removed; the revert check of Tests proves the asserts. |
| F13 | Codex only | Ticket counts and the 25-of-25 result were not verified | INVALID | They are quoted from ticket #210 (Evidence section), which the plan names on its Tickets line. |

Found by one validator only: F2, F3, F12, F13 (Codex); F4–F11 (Claude).

## Validation response

Accepted: F1, F2, F4–F12 applied to the plan. F3 partially applied (assert + 3 s gap; no production change). Rejected: F13 (evidence is in the ticket). No owner questions.
