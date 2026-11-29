# Validation round 2: 20261129-085801-hands-off-decision-policy

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, 2 blocking, 7 concerns)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK, 3 blocking, 1 concern)
- Regressions (step a, diff pre-round-1 → pre-round-2): 1 found and fixed before the validators ran: the "Decided in the plan notes" decision bullet did not yet exclude the run's own policy bullets (propagation of round 1 C1). Claude B1 below is a second propagation gap of round 1 C5.
- Raised before: 0

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| C1 | Claude (blocking) | `needs you:` Timeline lines and report questions never reach the sheet (round 1 C5 not propagated) | VALID (REGRESSION of round 1) | Sheet Step 1 reads `needs you:`/`policy:` lines, `## Questions`, `## Tests`, `## Verification`; Step 3 collects them |
| C2 | Claude (blocking) | `/pr-feedback` rebuild passes no plan or report, so items vanish | VALID | Step 14: both sheet calls pass `--plan .plans/done/<plan-file>` and `--report`; sheet keeps old items whose source is missing; test |
| X1 | Codex (blocking) | `checkParams()` reads `pol.po` when `policy` is absent | VALID | `const P = pol ?? {}` |
| X2 | Codex (blocking) | Browser-test `no rule` item vs the ship gate that blocks with no PR | VALID | Decision bullet: the gate stays, run stops `BLOCKED — browser test`; the item shows only on sheets built without the gate |
| X3 | Codex (blocking) | `gh issue view <n>` ignores a cross-repo ticket; unreadable ticket | VALID | `--repo <owner>/<repo>` for `owner/repo#n`; unreadable ticket = `no rule` Needs you item |
| C3 | Claude | Unticked policy line after its "no" was applied stays red | VALID | pr-feedback removes an unticked policy item whose comment this round applied |
| C4 | Claude | `policy: file missing` read as an item; sheet has no fallback | VALID | Excluded from items; missing file = every item Needs you, plus a `⏭ Decision policy: file missing` line |
| C5 | Claude | Switch text mid-line does not render | VALID | Each changed line written whole in IF and IFNOT blocks |
| C6 | Claude | Fixed "Context" heading; projects rename it | VALID | `## @@PLAN_CONTEXT@@` |
| C7 | Claude | Test `open decision` passes today | VALID | Assertion uses `is the Needs you kind \`open decision\`` |
| C8 | Claude | Dashboard renders policy lines as checkboxes, not listed | VALID | Added to "Not changed, checked" |
| C9 | Claude | Owner decisions rule (3) vs the policy deciding behavior | VALID | One line in the module-on Decision policy paragraph |
| X4 | Codex | Tests are text-only | Already in plan | Harness constraints and Open items keep the first-run check |

## Validation response

Applied: C1 to C9, X1 to X3. Not applied: X4 (already covered). No owner question.
