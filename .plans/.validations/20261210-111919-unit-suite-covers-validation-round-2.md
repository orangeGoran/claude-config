# Validation round 2: 20261210-111919-unit-suite-covers

- Claude: ON (`20261210-111919-unit-suite-covers-validation-claude-2.md`, APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (`20261210-111919-unit-suite-covers-validation-codex-2.md`, NEEDS REWORK, 1 blocking)
- Regressions from round 1 edits: none. Checked: the quoted sentence "First the two cases of a run with fresh sessions:" exists; the Final run item numbers stay; the existing order tests (Suite result < Suite cut, check < start < record) still hold; Breaking changes and Affected files name the same steps.

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
|---|---|---|---|---|---|
| F1 | Codex (blocking) + Claude (should 3) | `ignored()` drops `.plans/` and `changelog.d/` before the match, so a pattern that names them cannot stop a skip | VALID | `suite-mark.mjs` `ignored()`, `changedEntries()`, `changeOf()` | New decision; Contracts; step 2 (`extra` from `changedPaths(root, mb)` filtered by `ignored()`); 2 tests (with and without a mark); checklist row note |
| F2 | Codex + Claude (should 2) | "a bad base" exit 2 is not true with a valid mark | VALID (resolved by F1) | step 2 old text read no base with a mark | `covers full` always computes the merge base; Contracts says so; test "valid mark and a bad base → exit 2" |
| F3 | Claude (should 1) | The Suite result bullet's "→ the ordinary path below" skips Covers | VALID | skill-auto-pipeline Final run item 2 Suite result bullet | Step 5 changes it to "→ the next bullet"; no test asserts the old text (`grep` on test file) |
| F4 | Claude (should 4) | "the Final run ends here" is wrong for a Scoped gate fallback | VALID | Scoped gate item 3 | Step 5 text: "no full run (also for a Scoped gate that fell back to it)" |
| F5 | Claude (should 5) | The guidance is in the checklist table, not the interview | VALID | `references/checklist.md` "Find these yourself" | Decision text names the checklist row |
| F6 | Claude (should 6) | The roadmap "Fast lane" line is not committed yet | INVALID as a plan finding | Planning output, not a plan defect: the staging command of this session includes `docs/roadmap.md` and the parent plan | none (handoff note) |
| F7 | Claude (edge) | A resume after a crash in a Fix round runs Covers again | PARTIALLY VALID | — | Harness constraints: known limit, same answer as a first Final run on that tree |
| F8 | Claude (edge) | The no-mark compare trusts the base tip | VALID (already a decision) | Decisions "compares … against the merge base" | Harness constraints names it |

Only Codex raised F1 as blocking; Claude raised it as should-fix. Only Claude found F3–F8.

## Validation response

Applied: F1, F2, F3, F4, F5, F7, F8. Rejected: F6 (not a plan defect). No owner decisions.
