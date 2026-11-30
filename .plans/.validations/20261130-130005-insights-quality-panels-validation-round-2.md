# Validation round 2: 20261130-130005-insights-quality-panels

- Claude (plan-validator): ON — APPROVE WITH CHANGES (no blocking issue), report `-validation-claude-2.md`
- Codex: ON — NEEDS REWORK (2 blocking), report `-validation-codex-2.md`
- Regressions from round 1 edits (step a diff check): none. Citations re-opened (the 5 report names, `docs/plans-dashboard.md` "Insights run log" sentences); no step renumbered; each fix reached Goal, Decisions, Steps, Tests and docs/changelog steps.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | A `v: 3` line (newer checkout) whose files change would be replaced by a `v: 2` line | PARTIALLY VALID (forward-compat only; cheap to guard) | Step 4 condition `prev.v > LINE_V` counts unchanged; new Decision; new test "newer line" (same, report changed, log changed) |
| F2 | Codex (blocking) | Release note `audience: internal` for a visible change; `changelog.d/README.md` "Choose an audience" says `both` for a new or changed screen | VALID | Step 13: `audience: both` with a `customer` `en` text |
| F3 | Codex | `grep` checks in How to verify are not project commands | INVALID — `/skill-1-plan` Step 3.5 allows "a plain tool (`grep`, `git`)" | none |
| F4 | Codex | Plan 3 not merged yet | RAISED BEFORE (round 1, F4) | none (step 1 re-checks) |
| F5 | Codex | Browser comparison against live 4899 with other data | VALID | Old code on 4913 with the same throwaway HOME, before `--migrate` |
| F6 | Codex (edge) | A dashboard that cannot restart under the relay rule | INVALID — the Hard rules line already says restart first and `--migrate` only after it | none |
| F7 | Claude | All-zero counts give `NaN%` bar widths | VALID | Step 8: width `n / (max || 1)` |
| F8 | Claude | No test with the real fenced Revert line | VALID | Test case + the rule that only a `## ` line splits a section |
| F9 | Claude | `insQualityNone()` missing in Affected files, Mirror, Wiring | VALID | Added to all three |
| F10 | Claude | `dryRun` order in the upgrade test | VALID | Dry run first on the fresh `v: 1` ledger |
| F11 | Claude | "5 of the finished real reports" has no command | VALID | Command added (re-run: lists exactly 5) |
| F12 | Claude | Steps 2 and 12 are long | INVALID (style; each is one file and one concern) | none |

Only Codex found F1–F6; only Claude found F7–F12.

## Validation response

Accepted blocking fixes this round: F1, F2 (Codex). Round 2 is the last round (`--max-rounds 2`), so step e ran.

## Final edits check

- Diff of `-pre-round-2.md` against the plan read hunk by hunk. One problem found and fixed: the count command in Decisions first used the glob `.plans/auto-runs/2*.md`, which also matches `-pr-body.md` and `-decision-sheet.md` files; changed to "each `<slug>.md` that has a `.log`" (Decisions, "The line rules"). Re-ran the grep on the run reports: 5 files, the same 5 that round 1 named.
- Step 4 condition checked against `syncLedger()`: a `v: 3` line gives `old = false`, so `prev.v > LINE_V` sends it to `unchanged`; `upgraded` still needs `old`. Tests section has the matching case.
- Unresolved problems: none.
