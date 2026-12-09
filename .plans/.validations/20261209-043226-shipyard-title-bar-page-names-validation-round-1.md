# Validation round 1: 20261209-043226-shipyard-title-bar-page-names.md

- Claude: ON (APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (NEEDS REWORK, 2 blocking)
- Regressions from the previous round: none (first round)

## Findings

| ID | Validator | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | The step 4 regexes use doubled backslashes | INVALID | The plan text has single escapes (`\(t\)`, `\.hdl`), the same style as build.test.mjs:184. No change. |
| F2 | Codex (blocking) | Changelog `audience: internal` for a visible Shipyard change | VALID | changelog.d/README.md "Choose an audience": a changed behavior is `both`. Step 7 now says `audience: both` with a `customer.en` line. |
| F3 | Claude | docs/plans-dashboard.md "Pull requests" still says Files changed hides the page header | VALID | Read docs/plans-dashboard.md: the sentence is wrong since c9f2123. New step 6, Affected files, Hard rules (Docs) and a decision line. |
| F4 | Claude | The step 4 slice passes on an empty string when `let headerScript = """` is missing | VALID | Step 4 now asserts `at >= 0` and that the slice has `header.mainhd`. |
| F5 | Claude + Codex | The `grep` line in How to verify passes on exit 1 and `\|` is grep-dependent | VALID | Removed the grep line; the new test check covers the same names. |
| F6 | Claude | Step 3: the replaced sentence runs across two `///` lines | VALID | Step 3 says so. |
| F7 | Claude + Codex | Owner check after build-app misses double-click, switch click, full screen, narrow window | VALID | How to verify owner list extended. |
| F8 | Codex | Edge case: open Files changed directly; alignHeaderSwitch() returns in review mode | INVALID for this plan | Page behavior of c9f2123, pinned by dashboard.test.mjs ("Files changed hides the plan list: the switch keeps its x"); this plan changes no page file. No change. |

Only Codex found F2 and F8 (and the invalid F1); only Claude found F3, F4 and F6.

## Validation response

Accepted: F2, F3, F4, F5, F6, F7. Rejected: F1 (the plan already uses single escapes), F8 (page code outside this plan). Accepted blocking fix: F2 → round 2 runs.
