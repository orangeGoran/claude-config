# Validation round 1: 20261217-145346-ab-round-1-same-plan.md

- Claude: ON (`-validation-claude-1.md`, NEEDS REWORK)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round)

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B2 | `codexRunUsage()` gives no file, prompt or start per session, so it cannot filter rollouts or feed the test time parser | VALID | run-stats.mjs `codexRunUsage()` pushes `{ step, input, cached, output, total }` only | own `rollouts()` finder in side-a.mjs (step 8); Reference, Wiring, Deviations updated |
| F2 | Claude B2 | `loadSubagents()` has no timestamps; run-usage.mjs is below `.claude/` | VALID | run-usage.mjs `loadSubagents()` | `windowUsage()` reads subagent files with their timestamps (step 9); loadSubagents removed from Wiring |
| F3 | Claude B3 | A finished wait shows only the last 40 lines, so `in line`/`started after` are often missing, and "no in line → 0" is wrong | VALID | check-slot.mjs `WAIT_TAIL = 40` (:1037), :1067 | primary source is the background output file (still on disk, checked: 33 files for #357's run); queue 0 only with the start line visible; else unsplit; end = output file change time; Runbook runs side-a first; new tests |
| F4 | Claude B4 | `report` always exits 2 because of the `--ticket` guard | VALID | ab.mjs:100 | step 13 changes the guard; success test for `report` |
| F5 | Claude B5, Codex B1 | `node apps/ab-test/ab.mjs status` in How to verify has no allow rule and reads the real root | VALID | .claude/settings.json, auto-pipeline.sh RUN_EXTRA_ALLOW | removed from How to verify |
| F6 | Codex B3 | the Codex review has no quota check during the run | VALID | parent plan, quota budget decision | `runCodex()` gets the quota timer and group stop of `runB()`; Decision and tests |
| F7 | Codex B4, Claude S9 | side-a and judge write metrics with no lock; a rerun drops quality | VALID | sandbox.mjs `takeLock()` | both take the lock; side-a keeps quality; judge refuses a not-done B run |
| F8 | Codex B5, Claude S8 | the report can pick an incomplete B run; stop rule terms not defined | VALID | plan step 12 (old) | report picks status done + non-null plan; pass-rate denominator defined; `not decided` with fewer than 5 counted tickets |
| F9 | Claude S1 | metrics.test.mjs exact key list breaks | VALID | metrics.test.mjs:102 | step 2, Breaking changes, Tests |
| F10 | Claude S2 | side A cost not defined | VALID | no cost in transcripts | Decision "The cost of side A" (run exact + plan estimate by the run's price per weighted token) |
| F11 | Claude S3 | runStats() needs logMtimeMs; launchedMs() not exported | VALID | run-stats.mjs:39, :145 | step 10 names both sources |
| F12 | Claude S4 | side-a command test would read the real home folders | VALID | run-stats.mjs defaults | deps.projectsDir, deps.codexDir, deps.tasksText; Harness constraints |
| F13 | Claude S5 | #311 judge default n contradicts the decision; A's review overwritten | VALID | step 10 (old) | decision rewritten; A review keyed by B run |
| F14 | Claude S6 | docs/ab-test.md:98 line "quality: null until plan 3" | VALID | docs/ab-test.md:98 | step 26 |
| F15 | Claude S7 | schema needs additionalProperties false and required on every object | VALID | codex --output-schema | Contracts |
| F16 | Claude S10, Codex S2 | /tmp/abcost not readable by a run | VALID | settings Read rule | Context says the steps hold all the logic; steps 5-10 spell it out |
| F17 | Claude S11 | steps too long | VALID | template | steps split (now 29) |
| F18 | Claude S12 | A's status value | VALID | ab.mjs:81 | `merged` |
| F19 | Claude S13 | hardcoded npm globs | VALID | package.json | step 7 reads package.json at the merge |
| F20 | Codex S1 | A's null leak prints `no leak` | VALID | ab.mjs:82 | step 13 prints `n/a` |
| F21 | Claude S claim | features.test also scans root test/ | VALID (claim fix) | features.test.mjs | Wiring text corrected |
| F22 | Claude/Codex edge cases | worker parts, late waits, stripped config in hidden tests, relaunch, plan session placement, empty hidden list, empty round, same base names, review retry | VALID | see reports | each one is in Decisions, steps and Tests |
| F23 | Codex S3, Claude not-verified | record shapes not proven | PARTIALLY VALID | the shapes were read on 2026-12-17 (Context, "The records that the test time split reads") | Context cites the files read; Harness constraints say the fakes copy the real shapes |

Findings only one validator raised: F2, F3, F4, F9-F19, F21 (Claude); F6, F20 (Codex). Both: F1, F5, F7, F8, F16.

## Validation response

All 5 blocking items of each report are fixed in the plan. All should-fix items are applied. No owner decision was needed: each fix keeps the owner decisions of the request; the new rules (cost estimate, pass-rate denominator, `not decided`, judge default) are lead decisions under "Decisions taken for the owner".
