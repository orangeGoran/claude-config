# Validation round 2: 20261219-140006-ab-variants-judge3-targets.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (0 blocking, 11 non-blocking)
- Codex (validate-plan): ON — NEEDS REWORK (2 blocking, 1 non-blocking)
- Regressions of round 1 edits: 2 (F2 and F3 below, found by Claude): the F18 fix did not reach step 2; the cost table note broke the table. Both fixed in this round.

## Findings

| # | By | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | Owner question on the no-delete rule is not a gate; the plan assumes A | PARTIALLY VALID | Runbook step 1 now starts only after the owner's answer (B stops the runbook); Questions for the owner says so. The build itself changes no removal rule of main. Open item for the owner. |
| F2 | Claude (REGRESSION) | Step 2 still says "when origin/main has the file" | VALID | Step 2: checkout always runs |
| F3 | Claude (REGRESSION) | The "Done stages only" note sits inside the cost table | VALID | Note moved below the table |
| F4 | Codex (blocking) | A requirements retry loses the earlier answer, log and Codex home (judge2.mjs freshCodexHome(), session.mjs truncation) | VALID | Decision and step 10: a try that is not done moves into `judge/v2/requirements.try-<k>/` before the next try |
| F5 | Claude | judge.test.mjs all-skipped `judged: false` assert and ab-command rescan-target case turn red | VALID | Named in step 2, the ab-command test list and Affected files |
| F6 | Claude | Fake env modes cannot pass envOf() | VALID | Step 8: the fake target lists them in `envKeys` |
| F7 | Claude | checkTarget() drops unknown keys, so acceptance is lost | VALID | Step 3 adds `acceptance` to the filled target |
| F8 | Claude | Contracts lacks judge3() root; Wiring lacks writeSubmodule import; judge2.test line incomplete | VALID | Contracts, Wiring, Affected files |
| F9 | Claude | ls-files without -z gives quoted paths | VALID | Step 6 uses `-z` |
| F10 | Claude | fixRetest()/runFix() catch the signal into a note | VALID | Step 7: rethrow a signal error; runVariants() ends the chain |
| F11 | Claude | SIGTERM tests in variants.test.mjs are fragile | VALID | Moved to ab-command.test.mjs with a spawned child; variants test uses a fake setup result |
| F12 | Claude | Steps 11, 12, 15 long | INVALID (optional) | No change: each names exact paths and functions |
| F13 | Claude (edge) | Early judge3 end leaves judge/v3, variants refuse | VALID | Docs step names it (judge v3 rule, by design) |
| F14 | Claude (edge) | Stack lines in comments can match a shape pattern | VALID | comments stop before the first stack line |
| F15 | Claude (edge) | Requirements session has no target env | VALID | Decision says so (reads only plan.md, runs no code) |
| F16 | Codex (edge) | Relative module from a nested test folder | VALID | nameGuesses rule resolves against the importing test file's folder first |
| F17 | Codex (non-blocking) | Judge v3 names not merged | RAISED BEFORE (round 1, F20) | No change |

## Validation response

Applied F2 to F11 and F13 to F16. F1: the plan keeps the owner question and now gates the runbook on it (open item). F12 rejected (optional). F17 raised before. Lane after the edits: full (R1 size: 21 files, limit 4).

## Final edits check

- Read the diff of `-pre-round-2.md` against the plan: each hunk does what its finding asked. Runbook numbering checked after the gate edit (steps 1 to 4, no step 0 left). The requirements try move reached the decision, step 10 and the judge2 tests line; the signal path reached the decision, step 7 and the tests. No unresolved problem.
- Status rule: round 2 is the last round (`--max-rounds 2`) and an owner question is open → OPEN ITEMS.
