# Validation round 1 — 20261206-155653-dashboard-page-markdown

- Claude (plan-validator): ON — APPROVE WITH CHANGES (2 blocking, 9 other)
- Codex (validate-plan): ON — NEEDS REWORK (1 blocking, 2 should-fix, 1 edge case)
- Regressions from the previous round: none (first round)

## Findings

| ID | Source | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C1 | Claude (blocking) | The owner-ask checklist harness also picks `function md\(src, breaks\)` from `app.js`; after step 4 the pick fails | VALID | `dashboard.test.mjs` test "checklistHtml shows the owner ask…" picks `^function md\(src, breaks\)` | Step 7: own bullet; pass `inline`, `md`, `mdState` as parameters, no `const md`; Breaking-changes grep uses `function md` with no paren |
| C2 | Claude (blocking) | The plan calls itself "first child plan of item 5", but the parent lists it as plan 5 with plans 6–10 after it; step 10 would write the wrong count into the roadmap | VALID | parent "Plans, in order" items 5–10; `docs/roadmap.md` line "Five plans" | Goal, Context, step 10 |
| X1 | Codex (blocking) | `prPage()` would lose `BT` and `esc`, which `prSections()` and `prBodyHtml()` still read | VALID | `prPage()` body; `prSections()` uses `BT`, `prBodyHtml()` uses `esc` in `app.js` | Step 7 `prPage()` bullet keeps `TEXT_SRC.BT` and `TEXT_SRC.esc` |
| C3 | Claude | `test/pr-image-cases.mjs` header names `prImgSrc()` in `page/app.js` and `dashboard.test.mjs` | VALID | `pr-image-cases.mjs` lines 2–3 | Affected files, Hard rules (docs), step 5 |
| C4 | Claude | `prImageTarget` / `PR_IMAGE_CASES` imports of `dashboard.test.mjs` have no user after the move | VALID | `grep -nE "prImageTarget|PR_IMAGE_CASES"` gives only the moved test | Step 7, Affected files |
| C5 / X4 | Claude + Codex | Shared `mdState`: reset at start and in a `finally` in every harness | VALID | one module instance per process | Decisions, steps 6 and 7 |
| C6 | Claude | "`mdState` starts empty" test depends on test order | VALID | — | Unit test is now a source text check |
| C7 | Claude | `esc` copied as source must read no other name | VALID | — | Decision text + unit test `new Function('return ' + textM.esc)` |
| C8 | Claude | The escA attribute scan covers only `app.js` | VALID | test "a value in an attribute is escaped with escA()" reads `app.js` only | Step 7, Affected files |
| C9 | Claude | Example names `drawPlan`, which does not exist | VALID | `renderDetail()` sets `CUR_ISSUES = p.issuesUrl` | Example step 3 |
| C10 | Claude | "About 20 harnesses" is not measured | VALID | validator counts 15 + 3 forms + 2 | Decision text |
| C11 | Claude | No Endpoint access section | PARTIALLY VALID | no new endpoint, but two new served files | Endpoint access section added (no new row, plan 4's access) |
| C12 | Claude | Ticket #64 not verified | INVALID (no plan change) | `gh issue view 64` read in this session: title "Dashboard split 5: Page modules: the other sections" | none |
| X2 | Codex | Plan 4 files not in the checkout yet | VALID, already covered | step 1 opens the merged state; `Waits for` line | none |
| X3 | Codex | `BT` comment "kept out of this template literal" is obsolete | VALID | `app.js` line of `const BT` | Step 2 |

Found by one validator only: C1, C2, C3, C4, C6–C11 (Claude); X1, X3 (Codex). C5/X4 by both.

## Validation response

Accepted and applied: C1, C2, X1, C3, C4, C5/X4, C6, C7, C8, C9, C10, C11 (partly), X3. Rejected: C12 (the ticket was read in this session). No change needed: X2 (step 1 covers it). Also changed for consistency with C2: Context "Open decisions" names plans 6 to 10 and "after the page split".
