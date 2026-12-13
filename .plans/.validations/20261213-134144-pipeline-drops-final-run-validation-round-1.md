# Validation round 1: 20261213-134144-pipeline-drops-final-run

- Claude: ON (`-validation-claude-1.md`, NEEDS REWORK)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions from step a: none (first round of the run)

## Findings

| ID | Source | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| C1 | Claude | Em dash in skill-6-finish would break two tests | VALID | `test/bootstrap-project-finish.test.mjs` (`assert.doesNotMatch(text, /—/)`), `test/bootstrap-project-check-slots.test.mjs` (`assert.doesNotMatch(fin, /—/)`) | Step 6: no em dash; the line format stays in `unit-suite.md`; Tests pins changed |
| C2 | Claude | Leftovers: phase-verify "no Flaky rule", finish Step 0 Part 4 resume bullet, skill-3-test "Flaky rule" red flag, phase-implement-test item 2, SKILL.md "(also the suite cut)", codex pipeline-test "The pipeline runs it." | VALID | each line read in the templates | Steps 2, 3, 6, 7, 8 extended; `phase-implement-test.md` added to Affected files; Step 12 grep made case-insensitive |
| C3 | Claude | Tests not listed: run-base test, ANCHOR_COUNTS, check-slots version-file test, ship e2e test, pipeline-skill second pin | VALID | `test/bootstrap-project-run-base.test.mjs` (unit-suite `git log --format=%s origin/<base>..HEAD`), `test/bootstrap-project.test.mjs` ANCHOR_COUNTS, `check-slots` tests read | Tests section and Affected files extended; run-base test added to step 11 and How to verify |
| C4 | Claude (non-blocking) | "Where the Final run was" is change history | VALID | Step 1 text | Reworded |
| C5 | Claude (non-blocking) | First checksLine case cannot fail (default sheet adds a passed line) | VALID | `run-report.selftest.mjs` Checks line test | Step 9 cases rewritten with `sheet({ machines: [...] })` |
| C6 / X6 | both (non-blocking) | Code skips any batched row, rule names only Test (full) | VALID | Step 5 vs step 9 | Rule text aligned: any row whose result starts with `batched` |
| C7 | Claude (non-blocking) | Step 0 option list and reuse paragraph: give the exact remaining text | VALID | SKILL.md Step 0, skill-5-ship Step 3 | Exact texts given |
| C8 | Claude (non-blocking) | Negative greps should be in How to verify | PARTIALLY VALID | a grep that must find nothing exits 1 on success, so it cannot be a "How to verify" line that fails on a defect | Kept in step 12 (the implementer reads the output) |
| X1 | Codex | Option A of the PR body line is chosen for the owner | PARTIALLY VALID | parent open decision | Already under Questions for the owner; stays open (owner decision), not applied |
| X2 | Codex | Gate fallback can pass with no scoped test (bad base, error) | VALID | `suite-mark.mjs` header: scope exit 2 = usage, bad base, error | exit 2 → failed gate; exit 1 and no one-file row → batched plus a `Test (one file): skipped: … (batched)` PR row; decision recorded |
| X3 | Codex | Finish resume bullet of the Part 4 Fix round; in-flight runs | VALID | `skill-6-finish` Step 0 bullet | Bullet removed in step 6; no migration because a run reads its own worktree's skills (Context, Decisions) |
| X4 | Codex | `scope full` reads `pipeline.unitPaths` | PARTIALLY VALID | `suite-mark.mjs`: `unitPathsOf()` is called only by `covers full` and `onlyTests()` (scope `--only tests`), not by plain `scope full` | contracts.md text corrected (keeps the `--only tests` sentence, says no pipeline step calls them, empty = exit 2) |
| X5 | Codex (non-blocking) | "within the hour" promise | VALID | plan 1 trigger (2A) | Goal example reworded |

Found by one validator only: C1, C2, C3, C5, C7 (Claude); X2, X3, X4, X5 (Codex).

## Validation response

Accepted and applied: C1, C2, C3, C4, C5, C6, C7, X2, X3, X5. Partially: C8 (kept in step 12), X4 (wording corrected, no test for an unused path). Owner decision: X1 stays under Questions for the owner (the PR body line).
