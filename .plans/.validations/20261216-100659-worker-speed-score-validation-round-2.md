# Validation round 2: 20261216-100659-worker-speed-score.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 (step a): none found in the round 1 hunks. Two places where a round 1 fix did not reach every section were raised by Claude (F6 test fake shape, F12 here-speed claim) and are fixed below.
- Note: `main` moved during the review (PR #339, #314 merged); the findings are against the new `worker.mjs` (949 lines, `wc -l`).

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | `warm-folders.test.mjs` spawns `worker.mjs` without `--bench off` | VALID (`warm-folders.test.mjs:628`) | Step 5 covers every spawned worker; Affected files; How to verify |
| F2 | Claude B2 | `watcher-branch-suite.test.mjs` starts a real dashboard with a worker port | VALID (`watcher-branch-suite.test.mjs:104`) | Step 11a writes a fresh `test-speed.json`; decision and Harness line |
| F3 | Claude B3 | A restart does not call `close()`, so the stop claim is wrong | VALID (`routes.mjs` "Only tests call it") | Decision rewritten: a restart leaves the current run; `--test-timeout=60000` bounds it; docs step 14 |
| F4 | Codex B1 | Offers are still queued for 60 s for a measuring worker | PARTIALLY VALID: a queued part is reserved only for a worker with a live poll (`book.mjs` `fits()` needs `w.poll`), and its local ticket still starts it, so no part waits on the measuring worker; the plan text "no part is queued" was wrong | Decision text corrected; the book does not change |
| F5 | Codex B2 | 1 s sampling misses a short ticket, against the parent rule | VALID | `mark()` = `<pool>/line.seq` before and after each run (every new ticket raises it); test with a changed mark |
| F6 | Claude S2, Codex S1 | Worker test fake uses the old `measure` result shape | VALID | `{ ok: true, score }` |
| F7 | Codex S2 | No escalation when the workload ignores SIGTERM | VALID | `SIGKILL` of the group after 2 s; test with a fixture that ignores SIGTERM |
| F8 | Claude S1 | `routes-test-workers.test.mjs` off-worker deep-equal needs `speed: null` | VALID | Step 11 |
| F9 | Claude S3 | Context calls #314 open; reference read of old `worker.mjs` | VALID | Context and Reference implementation updated |
| F10 | Claude S4 | `measure = measure` default is a TDZ error | VALID | Local alias `benchMeasure` in steps 2 and 9 |
| F11 | Claude S5 | `here?.stop()` must come after `await started` | VALID (`routes.mjs` `close()`) | Step 10 |
| F12 | Claude S6 | No worker port still shows "This Mac: not measured yet" | VALID (`book.mjs` lists off names) | `here: null` with no worker port; routes test with an off name |
| F13 | Claude S7 | A dropped run keeps running | VALID | The first false read aborts the run; bench test asserts the abort |
| F14 | Claude S8 | `runOnce()` stop tests are timed too tightly | VALID | `limitMs: 2000`; abort after the pid file exists |
| F15 | Claude S9 | here-speed test cannot check "no workload process left" | VALID | Clause dropped; the group stop is proved by the `runOnce()` cases |
| F16 | Claude S10 | Step 11 wording: also `fakeStart` tests whose `ready` resolves | VALID | Step 11 reworded |
| F17 | Claude S11 | Commands row backticks; allow rule | PARTIALLY VALID: backticks added; no allow rule, because the row is `"run": false` and the AGENTS.md rule ties allow rules to `"run": true` | Step 16 |
| F18 | Claude S12 | Browser test: pill and row show only 60 s after a poll | VALID (`workers-view.js` `workerPill()`, state rule) | Poll again before each width |
| F19 | Claude S13 | Order of `, speed` and `, off` | VALID | Decision "The pill line order"; step 12; view test |
| F20 | Claude S14 (optional) | `worker.mjs` size: move measure logic out | VALID (949 lines) | `makeWorkerBench()` in `bench.mjs`; `worker.mjs` only calls it |
| F21 | Claude edge case | `speedAt` in the future: one rule | VALID | `speedOf()` refuses `speedAt` more than 60 s ahead, as `readScore()` |

Only Codex: F4, F5, F7. Only Claude: F1–F3, F8–F21 except F6 (both).

Raised before: 0.

## Validation response

All findings applied (F4 and F17 partly, with the evidence above). No owner decision is needed: F3 and F4 are safe engineering choices recorded under Decisions taken for the owner. No raw report was edited.

## Final edits check

Ran `diff -u` of `-pre-round-2.md` against the plan and read each hunk. Fixes made in this check:
- Context: the worker line count was an estimate ("about 960"); measured 949 with `wc -l apps/test-worker/worker.mjs` and fixed in Context and step 2.
- Hard rules (Tests for logic changes): added `warm-folders.test.mjs` and `watcher-branch-suite.test.mjs`.
- Wiring & registration: `routes.mjs` imports `BENCH_V` and `lineMark` from `bench.mjs`; `here-speed.mjs` imports `measure as benchMeasure`.
- Decisions (shared code): names `lineMark()` and `makeWorkerBench()`.
- Docs step 14: the `line.seq` rule and the restart behaviour.
- Grep for stale text (`gives null`, `here ? here`, `pass unseen`, `start and at its end`, `no part is queued`): none left.

Unresolved: none. Step 11a keeps a letter suffix so no `step <n>` reference moves.
