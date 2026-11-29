# Validation round 4: 20261129-085802-pr-body-evidence-first

- Claude (plan-validator): ON, APPROVE WITH CHANGES (no blocking), report `-validation-claude-4.md`
- Codex: ON, NEEDS REWORK, report `-validation-codex-4.md`
- Regressions from round 3 edits: none found (step a: citations, step cross-references and propagation checked).

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | dashboard PR tab folds Screens/Findings and shows images as links | VALID fact, out of scope | Decision taken for the owner: no dashboard change in this plan (templates only, parent entry 2 file list); reported to the caller as a follow-up |
| F2 | Codex B2 | read-back compare cannot detect a lost tick | VALID | Step 6.5 no longer edits the PR body; notes go to Timeline, Step 7, report Open items; test changed |
| F3 | Codex B3 | grep exit 1 as pass | RAISED BEFORE (round 1 F13, round 2 F14) | none |
| F4 | Codex B4 | pr-feedback changelog source: uncommitted, missing, two entries | PARTIALLY VALID (Step 3 commits by path, so no uncommitted entry) | diff after the round's commits is the one source; two files; missing without label |
| F5 | Codex NB | "all passed (n skipped)" calls skips passes | VALID | `Checks: <n> passed, <n> skipped: <names>` |
| F6 | Codex NB | depends on plan 1 | RAISED BEFORE (round 3 F15) | none |
| F7 | Claude 1 | commit-mode Summary switch and no-entry wording | VALID | IF/IFNOT pair; `No changelog entry: <reason>` from the Document phase |
| F8 | Claude 2 | Step 6.5 item 7 missed the review-gate case | VALID, superseded by F2 | the review-gate bullet named in step 3 |
| F9 | Claude 3 | which sheet lines count as failed or skipped | VALID | Fail/🔴 failed, ⏭ skipped, except `⏭ Browser test: none` |
| F10 | Claude 4 | commit-mode assertion that cannot fail | VALID | removed |
| F11 | Claude edge | D<n> defects in commit mode; browser-test finding numbers | VALID | Findings lists open D<n>; browser findings keep `B<n>` |

Only Codex found: F1 to F6. Only Claude found: F7 to F11.

## Final edits check

- Problem: Breaking changes still said the Step 6.5 "Open points" texts change to `## After merge` (stale after F2). Fixed (Breaking changes).
- Problem: step 3 said "the next body rewrite moves these lines under `## After merge`", a claim that no step implements. Removed (step 3 and the Decisions bullet); step 3 now names the literal sentence to add to Step 6.5, which the test checks.
- Re-checked the fix hunks: the Step 6.5 test (`Step 6.5 does not edit the PR body`, no `gh pr edit`, no `under Open points`) matches step 3; How to verify grep `under \`?(## )?Open points` has no hit after steps 3, 5 and 8.
- Unresolved: none.

## Validation response

Applied F2, F4, F5, F7 to F11. F1 decided for the owner (no dashboard change). F3, F6 raised before.
