# Validation round 1 — 20261206-114058-tick-on-demand

- Claude: ON (`20261206-114058-tick-on-demand-validation-claude-1.md`, NEEDS REWORK)
- Codex: ON (`20261206-114058-tick-on-demand-validation-codex-1.md`, NEEDS REWORK)
- Regressions from step a: none (round 1 of this run, no previous diff)

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude B4 | The flag wait does not serialize a whole tick + queue check; a second request can enter during `queueTick()` | VALID | `server.mjs` `watchTick()` clears `watching` in `finally`; `queueTick()` has its own `queueing` guard | Step 8 `runTestTick()`, step 9 promise chain `testTickChain`; test "Requests in one line" |
| F2 | Codex B2, Claude B4 | Event-driven queue checks (▶ Launch, `queueAgain` follow-up, gap retry) stay active; the answer can come before a follow-up check | VALID | `server.mjs` `startFromLine()` gap `setTimeout(queueTick, rest + 100)`; `queueTick()` `queueAgain` → `setTimeout(queueTick, 0)`; `/api/launch` calls `queueTick()` | Goal, step 6 help text, step 8 waits for `queueing`/`queueAgain` after the check; the event-driven checks stay (documented); tests "A queue check during a tick" and "▶ Launch with the hook" |
| F3 | Codex B3 | `settle()` does not await `fn()` and does not catch errors like `until()` | VALID | `watcher.test.mjs` `until()` awaits `fn()` in `try` | Step 10 `settle()`; test "`settle()` itself" |
| F4 | Codex B4, Claude N4 | The concurrent load check breaks the rule "Run the server test files one at a time" | VALID | `apps/dashboard/AGENTS.md` rule | Load check now `--busy 14` (CPU load processes, one test file); steps 2, 13 |
| F5 | Codex B5, Claude N1, N3 | The cost script ignores exit status, signals, spawn errors, the output limit; `cores` can be Infinity/NaN | VALID | `spawnSync` default `maxBuffer` 1 MiB | Step 1 `rowOf()` with `ok`/`why`, `maxBuffer` 64 MiB; tests for `rowOf` and the `crash.test.mjs` case |
| F6 | Claude B1 | A child `node --test` under `npm test` reports to the parent (NODE_TEST_CONTEXT) | VALID | `skills/bootstrap-project/scripts/collect-run.mjs` `check()` deletes `NODE_TEST_CONTEXT` | Step 2 env; Reference implementation deviation; end-to-end test runs under `npm test` |
| F7 | Claude B2 | Extra servers never tick: `tick()`/`settle()` go to the main port | VALID | `watcher.test.mjs` extra `startServer(envFor(…))` calls (ask servers, lock tests, fleet worlds) | Step 10 port parameters on all helpers incl. `seen()`, `baseline()`; step 11 "Which server" |
| F8 | Claude B3 | `ticks(n)` no longer lets time pass; `QUESTION_TTL` and slack tests lose their meaning | VALID | `server.mjs` `QUESTION_TTL = 5 * WATCH_MS`; `watcher.test.mjs` PO question tests use `ticks(6)` | Step 11 "Time" with `QUESTION_MS`; Breaking changes text |
| F9 | Claude B5 | `/usr/bin/time`, `git grep`, `node scripts/test-cost.mjs` have no allow rule; a headless run is BLOCKED | VALID | `.claude/settings.json` has no rule for them; `auto-pipeline.sh` CONFIG "EDIT 4" | No `/usr/bin/time` or `git grep` command in the plan; the owner adds the test-cost rule before the launch (note at the top of Steps, Affected files) |
| F10 | Claude N2 | The script runs children with no `cwd` | VALID | — | Step 1/2: root from `SELF`, `cwd: root`, file arguments resolve against the current folder; test "Run from another folder" |
| F11 | Claude N5, Codex N2 | Help text and Environment row say "no timer" only, and show only `ran: true` | VALID | — | Steps 6 and 14 |
| F12 | Claude N6 | The `startWatcher()` doc comment becomes wrong | VALID | `server.mjs` doc comment of `startWatcher()` | Step 7 |
| F13 | Claude N7 | After the start the main server holds no lock until its first tick | VALID | `watcher.test.mjs` "the main server holds the lock" check | Step 10 `before()` asks for one tick; the `ran: false` test ticks the main server first |
| F14 | Claude N8 | `seen()` and `baseline()` are not named | VALID | `watcher.test.mjs` `seen()`, `baseline()` | Step 10 |
| F15 | Claude N9, Codex N1 | The `git grep` checks cannot fail | VALID | `git grep -c` exits 0 with any count | Removed; source check test in the "tick on demand" section |
| F16 | Claude N10 | The roadmap step should not add a second line | VALID | — | Step 16 condition |
| F17 | Claude N11 | The contract should say the queue check runs only when the queue is on | VALID | `server.mjs` `queueOn()` | Contracts |
| F18 | Codex edge case | The watcher off with the hook | VALID | — | Test "With the hook, the watcher off" → 404 |

Findings only one validator raised: Codex F3; Claude F6, F7, F8, F9, F10, F12, F13, F14, F16, F17.

## Validation response

Applied all 18 findings (all VALID): the tick requests now run in one line and wait for the follow-up queue check; the event-driven queue checks stay and are documented; `settle()` awaits and retries like `until()`; every helper takes the port of the server it waits for; checks that need real time sleep first; the load check uses `--busy` CPU load processes with one test file; the cost script checks exit status, signals, spawn errors and the output limit, removes `NODE_TEST_CONTEXT`, and runs from the repo root; the plan has no command without an allow rule except the test-cost rule, which the owner adds before the launch. No owner decision was needed.
