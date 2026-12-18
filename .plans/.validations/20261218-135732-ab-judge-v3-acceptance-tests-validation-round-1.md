# Validation round 1: 20261218-135732-ab-judge-v3-acceptance-tests.md

- Claude: ON (APPROVE WITH CHANGES, 2 blocking, 13 should-fix) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK, 8 blocking, 3 should-fix) — `-validation-codex-1.md`
- Regressions: none (first round of the run)

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| C1 | Claude (blocking) | Folder check `TEST_PATH` with the file name added can never fail | VALID | Rule is `TEST_PATH.test(folder + '/')` and exists in `base/`; test with `apps/ab-test` |
| C2 / X4 | both (blocking) | A suspected writer or triage leak has no effect | VALID | New decision: suite `leak suspected`, ticket does not count (`v3 leak suspected`); leak tests for both providers |
| C3 / X1 | both | `<load>` a-defect can never match a result's TAP | VALID | New decision: a `<load>` a-defect is one file unit; tests |
| C4 | Claude only | Name guesses that A happens to match pass on A and fail correct variants | VALID | New decision and `nameGuesses()`: script check on shape failures, name not in plan or base → dropped |
| C5 / X7 | both | `judgeFolder()` writes `code/` and `change.patch`; no export / wiring for `base/` | VALID | `extractTree()` moved out of `judgeFolder()` and exported; wiring, contracts, steps |
| C6 | Claude only | Codex home location not named | VALID | Codex home and Claude log in the stage folder; usage read before temp cleanup |
| C7 | Claude only | v3 mode of the success rule stated 3 ways | VALID | Goal step 7, decision and Breaking changes say one rule; null rate rule |
| C8 / X6 | both | `writeSideA()` drops `quality3` | VALID | Decision, step 4a, side-a.mjs and its test in Affected files |
| C9 | Claude only | Waits-for line vs "nothing launched before the benchmark ends" | PARTIALLY VALID | Decision: "launched" = the judge3 runs; the build follows the conductor's Waits-for line; the conductor can hold the launch |
| C10 | Claude only | `bad-test` evidence too weak | VALID | `testQuote` required; report shows passes on dropped tests |
| C11 / XS1 | both | Isolation test wrongly forbids the base version of a changed hidden test | VALID | Test checks for the merge-commit text, not the path |
| C12 | Claude only | Leak needles get no `ownDir` | VALID | `ownDir` = stage folder |
| C13 | Claude only | File count 21, not 20 | VALID | Lane check run again: 26 files after the edits |
| C14 | Claude only | `suiteHash` has 2 definitions | VALID | One rule: paths and texts |
| C15 | Claude only | `--variants` should accept `A` | VALID | Accepts `A`, `B`, `C1` to `C4` |
| X2 | Codex only | Unjudged base run classed `new`; unjudged result can raise the rate | VALID | `unknown` kind; a ticket with `unjudged` > 0 does not count (`v3 unjudged`); null rate and `n/a` median rules |
| X3 | Codex only | `run-b` can start after the suites exist; check before the lock races | VALID | `v3TestsExist()` checked after `takeLock()` in `runVariants()` and `runB()`; tests |
| X5 | Codex only | Subset or interrupted reruns can mix scores of 2 kept sets | VALID | `keptId` in `kept.json` and every `quality3`; stale scores do not count (`v3 stale`) |
| X8 | Codex only | Post-merge smoke command inside How to verify | VALID | Moved to a new "Runbook after the merge (owner, by hand)" section |
| XS2 | Codex only | Cost of failed / retried stages not stated | VALID | `cost.json` counts every try (`try: true`) |
| XS3 | Codex only | Judge v2 interfaces not merged yet | VALID (no change) | Context already says the names are checked against the plan text; the Waits-for line holds the build until judge v2 is merged |
| XE1 | Codex only | Generated file name may exist in a tree | VALID | Collision check in `runSuites()`, `failed: name collision` |
| XE2 / CE1 | both | Every requirement untestable, or every test dropped | VALID | 0-file suite is done with rate null; null rate left out of the median, `n/a` does not pass |
| XE3 | Codex only | Cached triage with changed failure set | VALID | `failuresHash` in the reuse key |
| CE2 | Claude only | Crash leaves suite files in a reused copy | VALID | `runSuites()` removes `ab-v3-*` files at start and in `finally` |
| CE4 | Claude only | Flaky kept test | VALID | Docs say one run per result |
| CE5 | Claude only | Which file `codeQuote` of a `<load>` item checks | VALID | `file` is a code path of the merge, never a suite file |
| CE6 | Claude only | Writers of a quota-stopped ticket | VALID | Decision says a done writer is reused, a stopped one is written again |

Findings only one validator found: Claude C1, C4, C6, C7, C9, C10, C12 to C15; Codex X2, X3, X5, X8, XS2, XE1, XE3.

## Validation response

All blocking findings of both validators were applied to the plan. No finding needed an owner decision: C9 was resolved by the conductor's own header line (Waits for judge v2 merged), recorded under Decisions taken for the owner. Lane: full (R1 size: 26 files, limit 4).
