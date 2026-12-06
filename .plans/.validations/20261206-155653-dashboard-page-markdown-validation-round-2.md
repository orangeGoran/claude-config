# Validation round 2 — 20261206-155653-dashboard-page-markdown

- Claude (plan-validator): ON — APPROVE WITH CHANGES (0 blocking, 5 other, 1 edge case)
- Codex (validate-plan): ON — APPROVE WITH CHANGES (2 blocking, 2 should-fix, 1 edge case)
- Regressions from round 1 (diff pre-round-1 → pre-round-2): none. Citations re-opened (`renderDetail()`, `pr-image-cases.mjs` header, imports of `dashboard.test.mjs`); step references (steps 6–8, step 1, step 7) still point at the right steps; the plan numbering fix reached Goal, Context and step 10.

## Findings

| ID | Source | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | The browser test does not check that the test dashboard is its own before it clicks | VALID | `apps/dashboard/AGENTS.md` rule "A test dashboard proves it is its own before it writes" | Browser test → Account and data |
| X2 | Codex (blocking) | The exported `inline`, `md`, `mdLive` have no doc comment | VALID | root `AGENTS.md` code rules: doc comments on public functions | Decisions ("unchanged apart from"), step 3 |
| X3 | Codex | Plan 4 files not in the checkout | RAISED BEFORE (round 1, X2) | no new evidence | none |
| X4 | Codex | `grep -c` passes for 2 import lines | INVALID | `grep -c` exits 1 on 0 hits, so it can fail; a duplicate import is a SyntaxError that `node --check apps/dashboard/page/app.js` catches | none |
| X5 / C6 | Codex + Claude | Edge cases: a taken port; fixture needs an origin remote for `#12` links | VALID | `issuesUrlFor()` in `server.mjs` gives `''` with no remote | Browser test → Account and data |
| C1 | Claude | Stale `CUR_ISSUES` assert message and comment in the "keeps CUR_ISSUES" test | VALID | `dashboard.test.mjs` "CUR_ISSUES is back after each call", "the CUR_ISSUES check above counts those calls" | Step 7 + grep check |
| C2 | Claude | `finally` in every sprint test is not needed | VALID | `checklistHtml()` restores `CUR_ISSUES` itself | Step 7, Decisions |
| C3 | Claude | Plan 4's import-resolve test must resolve relative to the importing file | VALID | `./text.js` inside `/js/markdown.js` | Steps 1 and 7 |
| C4 | Claude | Content-type typed by hand in the new e2e case | INVALID | plan 4's own e2e cases assert the same literal; `sendJs()` is not exported from `server.mjs` | none |
| C5 | Claude | Breaking-changes grep misses `line('const BT =')` | VALID (minor) | test "an answer still arriving…" | grep pattern `const (esc|BT) ?=` |
| C5b | Claude | Import-name test matches `'.md'` strings and CSS `inline` | INVALID (no change) | it cannot fail falsely; it only finds more names, which then must be imported or are false positives the implementer drops | none |

Found by one validator only: X1, X2, X4 (Codex); C1–C5b (Claude). X5/C6 by both (different edge cases of the same browser-test setup).

## Validation response

Accepted and applied: X1, X2, X5/C6, C1, C2, C3, C5. Rejected: X4, C4, C5b. Raised before: X3.

## Final edits check

- Problem: the Decisions bullet "The module state is reset by each test that uses it" still asked for a `finally` in every harness, which conflicted with the C2 change in step 7. Fixed: Decisions taken for the owner → that bullet now says a `finally` only for a test that writes `mdState` itself.
- Checked: step references (step 1 ↔ step 7 for the import-resolve case) are right; no `:line` citation was added; Affected files needs no new file (the browser-test setup is not a repo file).
- Unresolved problems: none.
