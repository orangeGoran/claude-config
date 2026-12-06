# Validation round 3 — 20261206-114058-tick-on-demand

- Claude: ON (`20261206-114058-tick-on-demand-validation-claude-3.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261206-114058-tick-on-demand-validation-codex-3.md`, NEEDS REWORK)
- Regressions from step a (round 2 edits): the step references (2, 5, 11, 13) are correct. The round 2 test "A queue check during a tick" could not fail (F2 below); counted as a finding.

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex B1 | Any `queueTick()` call clears `queueNext`, also a ▶ Launch call before the scheduled follow-up starts | VALID | `server.mjs` `queueTick()` start and `finally` | Step 8: only the follow-up's own timer callback clears `queueNext`; Tests: the 0 ms window has no test, named as such |
| F2 | Claude B1 | The test delay sits before `startFromLine()` reads the line, so the tick's own check starts `two`; the revert check cannot fail | VALID | `server.mjs` `queueTick()` → `withStartLock(() => startFromLine(…))` | Step 8 and Contracts: the delay runs after `withStartLock(…)`, logs `launch queue: test delay`, only when > 0; the test waits for the second log line before ▶ Launch `two` |
| F3 | Codex B2 | `--busy` tests add CPU load during `npm test` next to timing server tests | VALID | `package.json` `scripts.test` runs files in parallel; `apps/dashboard/AGENTS.md` one-at-a-time rule | `busyCode(idle)` and the hook `TEST_COST_BUSY_IDLE=1`; every `--busy` test uses idle load processes |
| F4 | Claude N1 | A queue start writes no `watch.json`; the `launches` entry goes when the fake launcher exits | VALID | `server.mjs` `startFromLine()` start path | The test checks that the item file of `two` is gone (`itemPath()`) |
| F5 | Claude N2 | The Reference mirror still says `settle()` counts ticks | VALID | plan Reference implementation | Mirror line now names the time limit |
| F6 | Claude N3 | Signal handler gaps: race with the file loop, install before spawn, `ESRCH`, a signal between files | VALID | — | Step 2: `stopping` flag, handlers before the first spawn, `ESRCH` ignored, between-files case |
| F7 | Claude N4 | The source check matches its own assertion text | VALID | — | Searched texts built from pieces |
| F8 | Claude N5 | The `node -e` parent of the parent-gone test does not exit while it holds the child | VALID | — | Parent spawns detached, `child.unref()`, `process.exit(0)` |
| F9 | Claude N6 | An empty delay value turns into 0 | VALID | — | Delay only when `> 0` |
| F10 | Claude N7 | The state of PR #5 decides whether the tick is slow; the second request must go at once | VALID | fake `gh` reads `pulls/<n>` for a PR with no list row (`delay-pr-<n>`) | Test text: PR #5 has no row in `list.json`; both requests sent at once |
| F11 | Codex N1 | The 577 s baseline is near the 600 s child timeout | INVALID | `--test-timeout=600000` limits each test, not the whole file (Node test runner); the script sets no file-level timeout | none |
| F12 | Codex N2 | Timing claims are not verified in a read-only review | INVALID (no defect) | the plan measures them in steps 5 and 13 | none |

Findings only one validator raised: Codex F1, F3, F11, F12; Claude F2, F4–F10.

## Validation response

Applied 10 findings (VALID); rejected F11 (the timeout is per test) and F12 (no defect: the plan measures). No owner decision was needed.
