# Validation round 2 — 20261206-114058-tick-on-demand

- Claude: ON (`20261206-114058-tick-on-demand-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261206-114058-tick-on-demand-validation-codex-2.md`, NEEDS REWORK)
- Regressions from step a (round 1 edits): the step cross-references (5, 11, 13) still point at the right steps. Two round 1 fixes did not fully work; the validators raised them as F1 and F3 below. They are counted as findings, not as new regressions.

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude B1 | `queueTick()` clears `queueing` and `queueAgain` before its `setTimeout(queueTick, 0)` follow-up starts; the tick can answer in between | VALID | `server.mjs` `queueTick()` `finally` | Step 8: flag `queueNext` from scheduling until the follow-up starts; `runTestTick()` waits on it |
| F2 | Claude B2 | The "queue check during a tick" test sends ▶ Launch during `watchTick()`, not during the queue check; it passes without the follow-up wait | VALID | `/api/launch` calls `queueTick()` at once; one start per check | Test hook `DASH_TEST_QUEUE_DELAY_MS`; the test sends ▶ Launch during the delayed queue check and checks server state; a revert check is named |
| F3 | Codex B2 | `settle()` with 20 instant ticks can end before child-process work ends | VALID | `runLauncher()` spawns `caffeinate bash` | Step 10: `settle()` keeps the 60 s deadline of `until()`, ticks, sleeps 100 ms between checks |
| F4 | Claude B3 | Negative checks after instant `ticks(n)` pass before a child process writes `args.log` or `notify.log` | VALID | `watcher.test.mjs` `argsOf()` and `notes()` read child-process logs | Step 10 `quiet()` with `CHILD_MS`; step 11 "Checks that something did not happen" prefers server state; test "A negative check catches a wrong start" |
| F5 | Codex B3, Claude N6 | `spawnSync` blocks the signal handlers; an interrupted script can leave load processes | VALID | Node runs no JS handler while `spawnSync` blocks | Step 2: async `spawn` in its own process group, cleanup on `SIGINT`/`SIGTERM`, load processes end when the parent is gone, `process.exitCode`; tests "Interruption" and the parent-gone test |
| F6 | Codex N1 | The shared handler catch sends `String(e)` | VALID | `server.mjs` handler `catch` → `json(res, 500, { error: String(e) })` | Step 9: own `try`/`catch` with the fixed text `test tick failed`; Tests note why no test reaches it |
| F7 | Codex N2 | The new AGENTS rule covers files this plan does not convert | VALID | plan Harness constraints | Step 15: rule scoped to `watcher.test.mjs` and new server tests |
| F8 | Claude N1 | A restarted main server holds no lock until its first tick | VALID | main server restarts in `watcher.test.mjs` | Step 10 `restartMain()`; step 11 "Restarts" |
| F9 | Claude N2 | Plain sleeps that only wait for timer ticks; the source check misses `sleep(TICK * 3)` | VALID | `watcher.test.mjs` `sleep(TICK * 3)` and `sleep(2000)`…`sleep(6000)` | Step 11 "Sleeps that only wait for timer ticks"; source check also forbids `sleep(TICK` |
| F10 | Claude N3 | The lock race test must tick both servers at once | VALID | lock race and takeover test | Step 11 "Races between servers" |
| F11 | Claude N4 | `delay-pr-n` slows nothing without a plan that waits for PR #n | VALID | fake `gh` in `watcher.test.mjs` | Test "Requests in one line" now has a plan that waits for PR #5 |
| F12 | Claude N5 | `rowOf()` order hides `<n> failed`; `r.signal` is the signal of `/usr/bin/time` | VALID | — | Step 1 order and wording; `no test counts` covers a killed runner; tests |
| F13 | Claude N7 | A 577 s foreground call is near the 10-minute limit | VALID | Bash foreground limit | Steps 5 and 13 run in the background |
| F14 | Claude N8 | No run step edits `.claude/settings.json` | INVALID | A headless run cannot write `.claude/` (skill-1-plan, Step 3.5 "Owner-only files"); the owner adds the rule before the launch (note at the top of Steps, Affected files) | none |
| F15 | Claude N9 | Name the exact place of the route | VALID | `server.mjs` `if (req.method === 'POST') {` block | Step 9: first route of the POST block |
| F16 | Claude N10 | "14 cores" is not measured | VALID | — | The script prints `cores available` (`os.availableParallelism()`); step 13 |

Findings only one validator raised: Codex F3, F6, F7; Claude F2, F4, F8, F9, F10, F11, F12, F13, F14, F15, F16.

## Validation response

Applied 15 findings (VALID); rejected F14 (owner-only file; the owner step already exists). The tick waits now cover the scheduled follow-up check; the queue-during-tick test uses a test delay to hit the real window; `settle()` keeps a time limit for child-process work; negative checks read server state or wait `quiet()`; the cost script runs its children async in a process group and cleans up on interruption; the route has a fixed error text; the AGENTS rule is scoped. No owner decision was needed.
