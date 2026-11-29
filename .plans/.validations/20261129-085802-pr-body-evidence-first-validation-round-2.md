# Validation round 2: 20261129-085802-pr-body-evidence-first

- Claude (plan-validator): ON, APPROVE WITH CHANGES, report `-validation-claude-2.md`
- Codex: ON, NEEDS REWORK, report `-validation-codex-2.md`
- Before the validators ran, the plan was aligned with sibling plan 1 (now on disk): the sheet is `## Needs you`, `## Decided by policy` (with `Decided in the plan:` items), `## Checked by machines`; part 1 = Needs you, part 2 = the rest; Step 2 sheet-rebuild sentence of skill-5-ship (left to this plan by plan 1); decision-sheet old-sheet read covers both parts.

## Regressions (step a, round 1 edits)

- R1: round 1 F1 changed the How to verify grep to `PR body's **Browser test** section` but not the gate-rows test, which still rejected the plain phrase that Step 5.5's intro keeps. Fixed (Claude B1).
- R2: round 1 F5 (older-body rule in pr-feedback Step 6) mentions `## Open points`, so the no-sheet test "no `## Open points`" over the whole file would fail. Fixed: the test checks Step 5 only (Claude B2).

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | gate test phrase | VALID (R1) | test uses the PR body phrase |
| F2 | Claude B2 | no-sheet test vs older-body rule | VALID (R2) | test scoped to `## Step 5`..`## Step 6` |
| F3 | Claude S1 | empty Needs you: plan 1 writes `Needs you: none.` | VALID (plan 1 line 277) | copy the section as it is; Goal example fixed |
| F4 | Claude S2 | contracts.md row of plan 1 says one marker pair | VALID | contracts.md added to Affected files, Contracts, step 8a |
| F5 | Claude S3 | no-browser test assertion matches `### <k>.` in the Done when text | VALID | assert `### <k>. <the Done when line` |
| F6 | Claude S4 | spelling mismatch copy/Copy | VALID | test uses lower case |
| F7 | Claude S5 | changelog step must name summary and internal | VALID (changelog.d/AGENTS.md) | step 10 |
| F8 | Claude S6 | wiring var list | VALID | MOD_CHANGELOG, CHANGELOG_SUMMARY added |
| F9 | Claude S7 | grep for leftover Open points | VALID | second How to verify grep |
| F10 | Codex B1 | Step 4 asked for new picture pairs per row with no capture rule | VALID | Step 4 maps the browser test's existing pairs to rows; no new pictures; unmapped row → `No picture:` |
| F11 | Codex B2, Claude edge | Step 6.5 writes the old local body back | VALID | read the live body, add lines, keep the rest; test |
| F12 | Claude edge | two changelog entries | VALID | copy each, open Findings line |
| F13 | Claude edge | plan move line in tree | VALID | left out |
| F14 | Codex NB | grep exit code | RAISED BEFORE (round 1, F13) | none |
| F15 | Codex NB, Claude edge | GitHub rendering / clicking boxes inside details not tested | VALID, already in Harness constraints | none |

Only Claude found: F1 to F9, F12, F13. Only Codex found: F10.

## Validation response

Applied F1 to F13. F14 raised before. F15 already covered.
