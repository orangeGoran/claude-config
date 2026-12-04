# Validation round 4: 20261203-150721-remove-pr-feedback-module

- Claude: ON (`-validation-claude-4.md`, APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (`-validation-codex-4.md`, NEEDS REWORK)

## Regressions (step a, edits of round 3)

None. The round 3 hunks (steps 7, 15, 16, 18, 22, the tests, Breaking changes, Wiring, How to verify) were checked against `upgrade-run.mjs`, `render.mjs`, `AGENTS.md.tmpl` and the hands-off parent; Claude round 4 confirmed the same.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | The interactive upgrade relies on render rows, and `plan()` drops a dangling symlink | VALID | `render.mjs` `plan()` orphan branch uses `existsSync()` | Step 5: a retired row is there when `lstatSync()` succeeds, and its note marks a symlinked path; D3, Affected files and the render test follow |
| X2 | Codex (blocking) | The symlinked-parent run test needs the moved files | PARTIALLY VALID | The plan committed `skills-real/` too, so the files were there; the fixture was still fragile | Replaced by a `retiredPresent()` unit case; the "fails without the change" exception is gone |
| X3 | Codex (should) | Six-project claim | RAISED BEFORE (round 1 F7, round 2 X4, round 3 X4) | No new evidence | None |
| X4 | Codex (should) | No isolated test of the untracked fallback | RAISED BEFORE (round 3 X1) | No new evidence | None |
| X5 | Codex (edge case) + Claude (should 3) | Interactive `git add -- <path>` fails for an untracked deleted file | VALID | `git add` of a path git never tracked fails | Step 18: hand off the path only when `git ls-files --error-unmatch` finds it |
| C1 | Claude (should) | Goal example still says `git rm -q --` | VALID | Step 16 text | Goal example updated |
| C2 | Claude (should) | Step 22 leaves a dead "(Step 4, …)" end on the hands-off Findings line | VALID | `.plans/20261127-233245-hands-off-pipeline-parent.md` Findings line | Step 22 gives the whole new line |

## Validation response

Accepted and applied: X1, X5, C1, C2. Partially accepted: X2. Raised before: X3, X4. Rejected: none.

## Final edits check

- Problem: D3 still said "`plan()` drops a row whose `existsSync()` is false, and a dangling symlink is such a row", which step 5 of this round made false. Fix: D3 now says the run also checks each path with `retiredPresent()` and `symlinkedPath()` (Context, D3).
- Problem: step 15 ended with "(D3: this sees a dangling symlink, which `plan()` leaves out)". Fix: "(D3)" (Steps, step 15).
- Checked again: no other sentence says that the new `plan()` drops a dangling path (the dangling-symlink test sentence describes today's code, which is correct). Step numbers 1–23 and their cross-references are unchanged.
- Unresolved: none.
