# Validation round 2 — 20261215-120100-unit-test-discovery

- Claude: ON (APPROVE WITH CHANGES, no blocking issue) — `20261215-120100-unit-test-discovery-validation-claude-2.md`
- Codex: ON (APPROVE WITH CHANGES, no blocking issue) — `20261215-120100-unit-test-discovery-validation-codex-2.md`
- Regressions from round 1 (diff of pre-round-1 → pre-round-2): none. Citations, step numbers and the propagation of the round 1 fixes were checked.

## Findings

| ID | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Claude | The answers file must be in the base commit, or it is a changed file. | VALID | Tests intro: answers go in the `scopeRepo()` argument. |
| F2 | Claude | Case 2 needs its own repo. | VALID | Case 2: two fresh repos. |
| F3 | Claude | `--only tests` cases need "same answers" and must put `src/app.js` back before `green(r)`. | VALID | Cases 6 and 7. |
| F4 | Claude | The in-list e2e case passes without the feature. | VALID | Labelled a guard. |
| F5 | Claude + Codex | The example value does not match the example's Vitest row. | VALID | Step 11: `^src/.*\.(test|spec)\.ts$` with the reason. |
| F6 | Claude | Doc comments of `testsOf()` and `scopedTests()`; `inUnitList()` must be module level; Steps 2 and 3 overlap. | VALID | Steps 2 and 3 rewritten. |
| F7 | Claude + Codex | `unitTestFiles: []` must behave like a missing key, with a test. | VALID | Case 2 covers it. |
| F8 | Claude | A pattern that matches no file gives 0 scoped tests with no warning. | VALID | Step 10: check against the runner's own list. |

No finding was in a "Blocking issues" section, so this round has no accepted fix and the loop stops.

## Final edits check

Diff of pre-round-2 → plan read hunk by hunk. Each hunk does what its finding asked. Step numbers 1–13 are unchanged, and no other section refers to the moved `inUnitList()` text. Step 6 ("write the answers file") agrees with the new Tests intro (the file goes in the `scopeRepo()` argument). Unresolved problems: none.

## Validation response

All 8 findings are valid and applied. No owner decision was needed. No finding was rejected.
