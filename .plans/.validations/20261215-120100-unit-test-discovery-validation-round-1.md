# Validation round 1 — 20261215-120100-unit-test-discovery

- Claude: ON (APPROVE WITH CHANGES) — `20261215-120100-unit-test-discovery-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `20261215-120100-unit-test-discovery-validation-codex-1.md`
- Regressions from the previous round: none (first round).

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | A deleted test-shaped file outside the list is still treated as a deleted unit test (no tests, not on `no test:`), so the in-list tests that import it are missed. | VALID | `suite-mark.mjs` `testsOf()` deleted-test branch and `scopedTests()` `noTest` exemption both use only `testShaped(p)`. | Lead decision, Steps 3 and 4 (`inUnitList()` in both branches), new test case. |
| F2 | Claude (blocking) | Restart rule is "not touched", but the dashboard imports the template `suite-mark.mjs`. | VALID | `branch-suite-core.mjs` imports `normalizeFailed`; `branch-suite.mjs` imports `TEST_FILE_RE`. | Hard rules (restart under Open items), Breaking changes, How to verify (their tests). |
| F3 | Claude (blocking) + Codex (should fix) | Expected counts are wrong: `repo()` edits `src/app.js`, which `src/app.test.js` names. | VALID | `suite-mark.selftest.mjs` `repo()` line 39; the case at line 882 shows `2 changed files`. | Tests: fixture text, `src/app.js` put back first, exact output lines. |
| F4 | Claude | Flaky case must say no `editOrders`; `--only tests` case must run `green(r)` first; the in-list edit is only a control. | VALID | `flakyFiles()` returns "touched by the change" for a scoped test. | Tests wording. |
| F5 | Claude | Missing asserts: in-list e2e file stays out; `helperTests()` with the list. | VALID | `isUnitTestPath()` keeps the e2e checks; `helperTests()` reads unit test texts. | Two new test cases. |
| F6 | Claude | Step 9 row needs four columns. | VALID | `contracts.md` table has 4 columns. | Step 9. |
| F7 | Claude | Step 12 sentence would land inside the e2e parenthesis. | VALID | template `skill-2-implement/SKILL.md` Step 3 item 3. | Step 12. |
| F8 | Claude | Open items should list `/bootstrap-project --upgrade` for this repo. | VALID | The repo copies stay old until an upgrade. | Lead decision "Only the templates change". |
| F9 | Codex | One grep over three files passes when only one file matches. | VALID | `grep` exits 0 on any match. | How to verify: one grep per file (plus skill-2-implement). |
| F10 | Claude + Codex | Edge cases: deleted out-of-list file; empty or missing list; `null` list. | VALID | Same as F1; `answersList()` maps `null` to `[]`. | Lead decisions. |

Found by one validator only: F1, F9 (Codex); F2, F4, F5, F6, F7, F8 (Claude). Both: F3, F10.

## Validation response

All 10 findings are valid and applied to the plan. No owner decision was needed. No finding was rejected.
