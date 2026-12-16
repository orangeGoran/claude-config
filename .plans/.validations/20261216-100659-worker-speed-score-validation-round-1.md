# Validation round 1: 20261216-100659-worker-speed-score.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B3 | `node apps/test-worker/bench.mjs --runs 1` in How to verify has no allow rule; step 16 says no pipeline step runs it | VALID (`.claude/settings.json` allow, `RUN_EXTRA_ALLOW` in `auto-pipeline.sh:81` have no rule) | Removed from How to verify; step 16 reason fixed; hand measure is an Open item; Harness constraints updated |
| F2 | Claude B2, Codex S2 | A running measure cannot be stopped; a second signal leaves the detached workload group | VALID (`worker.mjs` `stop()` and `main()`) | `AbortSignal` in `runOnce()`/`measure()`; worker `stop()` and `makeHereSpeed().stop()` abort; new decision; tests for the stop |
| F3 | Codex B1 | `makeHereSpeed()` `measure` has no default, production call passes none | VALID | Default `measure` of `bench.mjs`; a test that the default runs |
| F4 | Codex B2 | The clean-run rule checks only start and end, against the parent rule | VALID (parent "a run during which … had a running ticket is dropped") | `quiet()` read once a second during the run; decision rewritten; test with one false read in the middle |
| F5 | Codex B4, Claude S12 | Browser test curl and test dashboard command do not match the allow rules; the token | VALID | Exact forms of `Bash(DASH_PORT=* …)` and `Bash(curl -s -o /dev/null -w *)`, a made-up test token in the throwaway `workers.json`, `-m 3` |
| F6 | Codex B5 | Measure starts before `wp.ready` succeeds | VALID (`routes.mjs` `started = wp.ready.then(...)`) | Build and start `here` in the success callback; test for a failed listen |
| F7 | Codex B6, Claude S6 | `workersHtml()` returns '' with no worker, so the This Mac line never shows | VALID (`workers-view.js` `if (!w.workers.length) return ''`) | Decision: show the section with only the This Mac line; tests for both cases |
| F8 | Codex B7 | `benchAfter` not in the measure condition; write failure retry | VALID | `now() >= benchAfter` in the condition; write error sets the same wait; tests |
| F9 | Claude S1 | Existing view and book assertions break and are not named | VALID | Steps 8 and 13 name the tests and the regex change |
| F10 | Claude S2 | The spawned command tests need `--bench off` | VALID (`worker.test.mjs` spawns `WORKER` in 3 command tests) | Step 5 reworded |
| F11 | Claude S3 | `runOnce()` limit test has no pid | VALID | The fixture writes its pid; the test checks the group is gone |
| F12 | Claude S4 | Real workload could start inside the existing real-port routes tests | VALID (`routes-test-workers.test.mjs` "a real worker port…") | Step 11 passes a fake `here` to those tests |
| F13 | Claude S5 | No `bootstrap.json` extraCommands entry for the new row | VALID (`.claude/bootstrap.json` "Test cost per file" entry) | Step 17 (owner, by hand), Affected files |
| F14 | Claude S7 | Two title forms | VALID | One form, `measured 3 h 0 min ago` |
| F15 | Claude S8 | No `benchV` marks every score old | VALID | No `benchV` → no `(old)`; test |
| F16 | Claude S9 | A failed run logged as busy | VALID | `why` `busy` / `failed` / `stopped`; log texts; tests |
| F17 | Claude S10 | `quiet()` has no catch | VALID (`lineTickets()` throws on a non-ENOENT error) | A throw counts as not quiet (worker and dashboard); tests |
| F18 | Claude S11 | No poll during a measure, not documented | VALID | Decision and docs step 14 |
| F19 | Claude S13 | 1–2 min is an estimate | VALID | Step 1 has a target size; `RUN_LIMIT_MS` 3 min |
| F20 | Codex S1 | `readScore()` bounds differ from the poll contract; future `at` | VALID | Same bounds; `at` more than 60 s in the future is null; test |

Only Codex: F3, F4, F6, F8, F20. Only Claude: F9–F19 (F7 and F5 also by Codex). Both: F1, F2, F5, F7.

## Validation response

All 20 findings are VALID and applied to the plan. No finding needs an owner decision: F4 keeps the parent rule, F7 and F16 are safe engineering choices recorded under Decisions taken for the owner. No raw report was edited.
