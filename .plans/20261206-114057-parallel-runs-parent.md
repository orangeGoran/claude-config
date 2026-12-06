# Plan: Parallel runs (fast, stable tests when many runs operate at the same time) — parent plan

> **Master plan.** This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main

## Goal

One pipeline run takes about 40 minutes. Ten runs at the same time on one Mac (14 cores, 36 GB) end in about one hour, and no test fails only because the machine is busy. Code review stays as it is (owner decision 2026-12-06).

## Findings (2026-12-06)

- Run time with and without other runs (`~/.claude/pipeline-dashboard/insights.jsonl`, the last line per run, 351 runs): claude-config 77 min alone, 86 min with other runs; test step 7 → 17 min (median), 22 → 78 min (slowest 10%). solver-api and solver-web change less (test step 11 → 11 and 22 → 23 min).
- One full `npm test` of this repo, on a busy machine: 14.6 min wall, 41 CPU-min (1,660 s user + 812 s system), 1,201 tests, 4 failures from the load (`/usr/bin/time -l node --test …`).
- `apps/dashboard/test/watcher.test.mjs` alone: 577 s wall, 730 s CPU, 1.3 cores on average (`/usr/bin/time -l node --test apps/dashboard/test/watcher.test.mjs`). The file mostly waits: it polls with `until()` (301 calls) and sleeps with `ticks(n)` (105 calls) for a watcher that ticks every 300 ms. The suite cannot end before its longest file, so this file sets the minimum time of the suite.
- 55 tests take more than 10 s each, 874 s of the 2,270 s total (TAP durations of the full run).
- The test runners take all cores by default: `jest` in solver-api (no `maxWorkers`, about 13 workers) and `node --test` here. solver-web limits Vitest to 4 workers and has a cross-worktree check slot (`scripts/check-slot.mjs`, 2 slots); its test step does not change with other runs.
- The machine showed all 14 cores at about 99% and 9 of 10 GB swap with only 2 pipeline runs (owner screenshot, 2026-12-06). Spotlight (`mds_stores`) and XProtect also used CPU on the new worktrees.

## Decisions taken by the owner (2026-12-06, in chat)

- The PR wait time is not a problem. Code review stays.
- 1A — the test-suite plan goes before the check-slot plan.
- 1A (plan 1) — measure each test file, then a tick on demand in the watcher tests.
- 2A (plan 1) — the test asks for a tick with a web request that only a test server accepts.
- The solver-api Jest suite gets its own session in that repo (a handoff prompt was given in the chat). It is not a plan of this repo.

## Plans

<<<<<<< Updated upstream
1. **Tick on demand and test cost per file** (built) — `.plans/done/20261206-114058-tick-on-demand.md`. A new script `scripts/test-cost.mjs` shows the wall time and the CPU time of each test file. The dashboard server gets the test hook `DASH_TEST_TICK=1`: no watcher timer, and `POST /api/test/tick` runs one watcher tick and one launch-queue check and answers when both end. `apps/dashboard/test/watcher.test.mjs` asks for ticks instead of waiting for the clock.
2. **Conductor and page server tests on ticks** — not written yet. `apps/dashboard/test/conductor.test.mjs` (24 server starts, `TICK = 1000`, tests that wait for a 15 s tick) and the server tests of `apps/dashboard/test/dashboard.test.mjs` use the tick request of plan 1.
=======
1. **Tick on demand and test cost per file** — `.plans/20261206-114058-tick-on-demand.md`. A new script `scripts/test-cost.mjs` shows the wall time and the CPU time of each test file. The dashboard server gets the test hook `DASH_TEST_TICK=1`: no watcher timer, and `POST /api/test/tick` runs one watcher tick and one launch-queue check and answers when both end. `apps/dashboard/test/watcher.test.mjs` asks for ticks instead of waiting for the clock.
2. **Conductor server tests on ticks** — `.plans/20261206-151431-server-tests-on-ticks.md` (#57, waits for plan 1 merged). `apps/dashboard/test/conductor.test.mjs` (`TICK = 1000`, a test that waits for a 15 s tick) uses the tick request of plan 1. `apps/dashboard/test/dashboard.test.mjs` is not in it: all its servers run with the watcher off (`DASH_WATCH_MS: '0'`), so it has no tick to ask for; plan 3 takes it when the cost table shows it first.
>>>>>>> Stashed changes
3. **The file with the most CPU** — not written yet. The file that the cost table of plan 1 shows first (by CPU time), for example `test/bootstrap-project.test.mjs`. Scope from the measurement.
4. **Check slots with fair-share workers in the bootstrap templates** — `.plans/20261206-153317-check-slots.md` (#59, waits for `20261206-151536-handoff-default` merged). A core script `.claude/scripts/check-slot.mjs` runs "Test (full)" and "Test (end to end)" by suite name (`full`, `e2e`) in a machine-wide pool of slots. Each suite gets `cores ÷ (running + 1)` workers through a `<workers>` mark in its command, and optional shards. Every bootstrapped repo gets it through `/bootstrap-project --upgrade`.

## Owner actions (not plans)

- Exclude `~/Workspace/worktrees` from Spotlight (System Settings → Spotlight → Privacy).
- Run the solver-api session with the handoff prompt.

## Open decisions

- Plan 4: where the slot sits — a pipeline slot by suite name with the commands baked in at render (recommended), or a wrapper in each project's manifest.
- Plan 4: the slot count (2 as in solver-web, or 3).
