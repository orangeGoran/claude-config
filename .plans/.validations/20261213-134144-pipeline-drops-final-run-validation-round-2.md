# Validation round 2: 20261213-134144-pipeline-drops-final-run

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from step a (diff of round 1 edits): one, R1 — the Tests section pin of the skill-5-ship Step 5 rule kept the old wording after step 5 changed (also raised by Claude as B3). Fixed this round.

## Findings

| ID | Source | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| B1 | Claude | `test/test-line-guard.test.mjs` pins the Codex sentence that step 8 replaces | VALID | `test/test-line-guard.test.mjs` line 117 | Added to Affected files, Tests, step 11, How to verify |
| B2 | Claude | Step 12 grep with `-i` matches the unrelated lowercase "fix round" texts | VALID | phase-verify, skill-3-test, skill-6-finish review-loop texts | Grep made case-sensitive, with a note |
| B3 / R1 | Claude | Pin of the Step 5 rule differs from step 5 | VALID | plan Tests vs step 5 | Pin aligned |
| X2 / C-nb1 | both | Expected order of the second checksLine case is wrong | VALID | `checksLine()` reads the Verification rows before the machine lines | `Test (one file), Codex` |
| X3 | Codex | "no Final run in references" conflicts with the kept launcher bullet | INVALID | `grep -n "Final run" skills/bootstrap-project/references/contracts.md` finds only the unitPaths row, which step 10 changes; the launcher bullet does not say "Final run" | No change |
| X1 | Codex | Option A taken before the owner decides | RAISED BEFORE (round 1, X1) | no new evidence | Stays under Questions for the owner |
| X4 | Codex (non-blocking) | Give both exact finish part 1 formats | VALID | step 10 | Both forms in step 10 and in the finish contracts pin |
| C-nb2 | Claude (non-blocking) | Old finish and check-slots pins not named | VALID | finish test wanted strings; check-slots finish/Part 4/flaky pins | Named in Tests |
| C-nb3 | Claude (non-blocking) | ANCHOR_COUNTS: check every anchor | VALID | `test/bootstrap-project.test.mjs` ANCHOR_COUNTS | Added |
| C-nb4 | Claude (non-blocking) | No `finish final run` text in the no-sheet render | VALID | fresh-sessions test forbids it | Rule added to step 1 |
| C-nb5 | Claude (non-blocking) | skill-6-finish "Part 1 or Part 4 made a commit" | VALID | skill-6-finish Part 4 item 3 | Step 6 edit added |
| C-nb6 | Claude (non-blocking) | skill-5-ship Checks rule and Verification cell still name `(suite-mark covers)` / `(suite-mark scope)` for Test (full) | PARTIALLY VALID | existing pins keep them; the e2e row still uses `(suite-mark covers)` | No change: harmless, a later cleanup |
| E1 | Claude (edge) | Two fallbacks in one run; a later passing gate | VALID | — | Step 1: one row, it stays |
| E2 | Claude (edge) | Finish Part 1 exit 2 | VALID | — | Step 6: `FAILED: finish`, no edit tries |
| E3 | Codex (edge) | Old runs resumed after the upgrade | RAISED BEFORE (round 1, X3) | — | Context already covers it |

Found by one validator only: B1, B2, B3, C-nb2..6 (Claude); X3, X4 (Codex).

## Validation response

Accepted and applied: B1, B2, B3/R1, X2, X4, C-nb1..5, E1, E2. Rejected: X3 (evidence above). Partially: C-nb6 (left). Raised before: X1, E3. Owner decision still open: the PR body line (Questions for the owner).

## Owner answer (after round 2)

- X1 (the PR body line of a batched suite): owner answer A, given through the conductor. The plan was already written for A, so this answer changes no behaviour and needs no new round. The question moved from Questions for the owner to Decisions taken for the owner. Status: READY (round 2 edits self-checked).

## Final edits check

- Diff of this round read hunk by hunk. One problem: the finish contracts pin in Tests still named the generic `finish part 1: batched — <reason>` after step 10 got the two exact forms. Fixed (Tests, `test/bootstrap-project-finish.test.mjs` bullet).
- Cross-references: no step was added or renumbered; "step 9", "step 10", "step 11", "step 12" mentions still point at the right steps.
- Unresolved: none.
