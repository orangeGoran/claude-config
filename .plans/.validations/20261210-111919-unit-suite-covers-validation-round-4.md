# Validation round 4: 20261210-111919-unit-suite-covers

- Claude: ON (`20261210-111919-unit-suite-covers-validation-claude-4.md`, APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (`20261210-111919-unit-suite-covers-validation-codex-4.md`, NEEDS REWORK, 2 blocking)
- Regressions from round 3 edits: none. The Fix-round Timeline line was in the Fix round only, which the test-step path does not reach (Claude F1): handled as a finding, not a regression.

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
|---|---|---|---|---|---|
| F1 | Claude (should, main) | A failed fallback full run in the test step is fixed by `/skill-3-test` item 2a, not the Fix round, so the "failed" line is never written | VALID | skill-auto-pipeline **Flaky rule** hands to item 2a; skill-3-test Step 3 item 2a | The **Flaky rule** writes `<gate>: full run failed — fix round` when it does not make a run green; decision, step 5, Affected files, tests, harness |
| F2 | Codex (blocking) | After a failed run, a fix that restores a green-mark tree lets `check full` reuse it | INVALID | `start full` deletes the mark before every full run (`suite-mark.mjs` `main()` `start`: `rmSync(mark, …)`); the launcher also calls `start full` (`auto-pipeline.sh` `suite-mark.mjs start full`). A failed run leaves no mark | Decision text states this |
| F3 | Codex (blocking) | `check full` reuse ignores named `.plans/`/`changelog.d/` paths | RAISED BEFORE (round 3, F1) | no new evidence | none |
| F4 | Codex (should) | The Scoped gate wording "(the final run covers them)" promises a run that can be skipped | INVALID | The Final run decides for those paths (it runs them, or `covers full` shows the unit suite cannot see them); the text is asserted in tests and in skill-3-test, and its meaning holds | none |
| F5 | Claude (should) | "any line" vs "Timeline line" | VALID | decision vs step 5 | Decision says "Timeline line" |
| F6 | Claude (should) | The roadmap "Fast lane" line is uncommitted | RAISED BEFORE (round 2, F6) | handoff note | none |
| F7 | Claude (edge) | A crash between the failed run and the line can use Covers | VALID | — | Known limit in decision and harness |

## Final edits check

- Problem: Goal still said "A Final run again after a failed Final run (the Fix round) never skips", narrower than the new decision. Fixed (Goal).
- Problem: the test bullet asserted the Flaky rule line inside `between(units, '- **Final run**', '- **Flaky rule**')`, which cannot hold it. Fixed (Tests: slice `between(units, '- **Flaky rule**', '- **Fix round**')`).
- Checked again: the two fixes match the decision, step 5 and the harness text; no step number moved; no `:line` citation was added.
- Unresolved: none.

## Validation response

Applied: F1, F5, F7. Rejected: F2, F4 (reasons above). Raised before: F3, F6. No owner decisions.
