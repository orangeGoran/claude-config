# Validation round 1: 20261210-111919-unit-suite-covers

- Claude: ON (`20261210-111919-unit-suite-covers-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261210-111919-unit-suite-covers-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round)

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
|---|---|---|---|---|---|
| F1 | Claude (blocking) | `test/handoff-pilot.test.mjs` does not exist | VALID | `ls test/` has no such file | Removed from Affected files, Steps 8, Tests, How to verify |
| F2 | Codex (blocking) | The skip also applies in the Fix round; a fix that removes the last covered path would skip the rerun | VALID | skill-auto-pipeline `**Fix round**` "then do the Final run again" | Decision "No skip in the Fix round"; step 5 Fix round text; test assertion |
| F3 | Codex (blocking) | `covers full` before the use of a failed suite result can lose a recorded failure | VALID | Final run item 2 `**Suite result**` bullet | **Covers** is a bullet between Suite result and Suite cut (no renumbering); order assertion |
| F4 | Claude + Codex | Timeline format differs between example and step 5 | VALID | plan Goal vs step 5; SKILL.md e2e line "the line ends with `— skipped`" | One format `covers full exit <code> — <output> — skipped` everywhere |
| F5 | Claude | `repo()` edits `src/app.js` on the work branch, so every exit-0 case with `^src/` would exit 1 | VALID | `suite-mark.selftest.mjs` `repo()` `put('src/app.js', …)` | New fixture `unitRepo()` puts `src/app.js` back |
| F6 | Claude | The Scoped gate fallback does not reach a renumbered item 2 | VALID (moot after F3) | test `'→ the full run of the **Final run** below'` | No renumbering; the fallback gets the Covers bullet; Breaking changes says so |
| F7 | Claude | skill-2-implement, skill-3-test, skill-6-finish Part 1 sentences say the Final run runs "Test (full)" | INVALID | Those sentences name where the suite runs; the Final run section holds the skip rule. Kept, with the reason in Affected files | none |
| F8 | Claude | contracts.md row lacks the `--rehash` note of the e2ePaths row | VALID | contracts.md `pipeline.e2ePaths[]` row | Step 9 row text |
| F9 | Claude | The self-test title must change, not only its line | VALID | selftest "covers takes only the suite e2e and no --base or --version-file" | Step 3 renames it |
| F10 | Claude | Compare since the green mark when there is one, so finish after a fix outside the paths also skips | VALID | `changedEntries()` used by `covers e2e` | `covers full` takes `--report` and `--base`: mark → since mark, no mark → merge base; Contracts, step 2, tests, example step 4 |
| F11 | Claude (edge) | A version bump changes `package-lock.json` in npm projects | VALID | — | checklist row note (safe, never skips) |
| F12 | Claude (edge) | A branch can edit `.claude/bootstrap.json` itself | INVALID | `covers e2e` has the same run-time read by design (smart-re-runs plan); the owner's list is reviewed in the PR | none |

Only Claude found F1, F5, F6, F7, F8, F9, F10, F11, F12. Only Codex found F2 and F3.

## Validation response

Applied: F1, F2, F3, F4, F5, F6, F8, F9, F10, F11. Rejected: F7, F12 (reasons above). No owner decisions.
