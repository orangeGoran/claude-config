# Validation round 1: 20261129-085802-pr-body-evidence-first

- Claude (plan-validator): ON, APPROVE WITH CHANGES, report `-validation-claude-1.md`
- Codex: ON, NEEDS REWORK, report `-validation-codex-1.md`
- Regressions from the previous round: none (first round of the run)

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | How to verify grep `Browser test\*\* section` on skill-5-ship always hits lines about the plan's own section (Step 4, Step 5.5 intro) | VALID | grep only `PR body's \*\*Browser test\*\* section`; Breaking changes line too |
| F2 | Claude B2 | `apps/dashboard/page/app.js` `splitPrBody()` takes the first `## ` heading inside the first marked part; `## Needs you` outside part 1 empties the box | VALID (checked app.js splitPrBody) | heading inside part 1; Breaking changes line; Decision; test |
| F3 | Claude B3 | Step 11 and How to verify write private names into a public plan | VALID | names removed; Step 11 points to the AGENTS.md hard rule |
| F4 | Claude S1, Codex B2 | Done when results lost when a browser-test project has a plan with Browser test `None` | VALID | `### Done when` whenever Screens has no block; Decision; test |
| F5 | Claude S2, Codex B1 | pr-feedback changelog copy has no MOD_CHANGELOG gate and no fallback for an older body | VALID | gate, file lookup by diff, no-changelog label case, full older-body migration rule; test |
| F6 | Codex B3 | Commit mode `Needs you: None` assumed; no sheet in commit mode | PARTIALLY VALID (NEEDS DECISION stops before Document, but verify open items can remain) | list open items of the report, else None; test |
| F7 | Claude S4 | Step 6.5 runs after PR open; lines under After merge need gh pr edit; owner-decides case | VALID | Step 6.5 item 7 with one gh pr edit; Decision |
| F8 | Claude S5 | Gate row d passes vacuously with no blocks | VALID | row d: in each block or in the rounds line |
| F9 | Claude S6 | Keep `Sections:` line; end point for renders without 5.5 | VALID | step 2 bullet; tests already use `## Step 6` for plain renders |
| F10 | Claude S7 | Sheet rule line must be inside MOD_DECISION_SHEET | VALID | applied |
| F11 | Claude S8 | dashboard shows `<details>` as text | VALID, cosmetic | noted in Breaking changes, no change |
| F12 | Claude S3 | Parent Part E, entry 2, Part A and plan 3 still say old order / "Open points" | VALID, out of scope | this run may edit only `<ts>` in parent entry 2; reported to the caller |
| F13 | Codex S1 | grep exit codes | VALID | How to verify states exit 1 = pass, 2 = fail |
| F14 | Claude edge | Architecture tree size | VALID | cap 30 lines, folder counts |
| F15 | Claude | plan 1 not on disk, split depends on its layout | VALID, cannot fix | open note: split is by section name; checked again next round |

Only Claude found: F1, F2, F3, F7, F8, F9, F10, F11, F12, F14. Only Codex found: F6, F13.

## Validation response

Accepted fixes applied to the plan: F1 to F11, F13, F14. F12 reported to the caller (parent plan edits are out of scope for this run). F15 stays a note.
