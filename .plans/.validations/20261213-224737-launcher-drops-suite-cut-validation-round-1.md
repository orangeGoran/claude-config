# Validation round 1: 20261213-224737-launcher-drops-suite-cut.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `20261213-224737-launcher-drops-suite-cut-validation-claude-1.md`
- Codex (validate-plan): ON — APPROVE WITH CHANGES — `20261213-224737-launcher-drops-suite-cut-validation-codex-1.md`

## Regressions

None (round 1 of the run: no earlier edits).

## Findings

| ID | Validator | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | How to verify | The changed template `run-report.selftest.mjs` is not run: `npm test` reads `*.test.mjs` only | VALID | `test/run-report.test.mjs` renders the templates and runs the rendered selftest (its line 52); added it to How to verify and named it in Step 11 |
| F2 | Claude (should fix) | Step 7 | The reworked chain pid test can be flaky: the first session can start before the launcher writes `<slug>-chain.pid` (the `echo "$!" >` line runs after the background block starts) | VALID | Step 7 checks 5 entries and entries 2–5 only, with the reason |
| F3 | Claude (should fix) | Step 8 | `assert.doesNotMatch(src, /@@/)` sits under the `suiteFn` comment; the plan must keep it | VALID | Step 8 keeps it with its own comment |
| F4 | Claude (should fix) | Step 7 | `let pid` is declared in the deleted live-suite part; the later `pid = live('sleep 30')` throws in an ES module | VALID | Step 7 declares `const pid` at the chain-pid part |
| F5 | Claude (should fix) | How to verify | Add scoped rows for the other `chainSetup` users | VALID | Added `test/bootstrap-project.test.mjs` and `test/bootstrap-project-codex-steps.test.mjs` (both import `chainSetup`) |
| F6 | Claude (should fix) | Step 6 | `FAKE_SUITE_EXIT`, `FAKE_START_EXIT`, `FAKE_RECORD_EXIT` and the PARENT / MARKPARENT lines have no user after Step 7 | VALID | Step 6 removes them; the fakes keep only their SLOT / MARK record |

Found by one validator only: F1 (Codex); F2–F6 (Claude).

## Validation response

- Accepted: F1–F6, applied to the plan.
- Rejected: none.
- Owner decisions: none.
- F1 is a blocking finding with an applied fix, so round 2 runs.
