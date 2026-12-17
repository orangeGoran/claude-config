# Validation round 1 — 20261217-090858-stacked-pr-final-base

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)

## Findings

| ID | Validator | Kind | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| C-B1 | Claude | blocking | The commit-mode hand-off in phase-document-commit.md item 3 still has `gh pr create --draft --base <base>` (template line 96) | VALID | Context fact, Affected files, Breaking changes, step 3 (hand-off sentence), step 10 test check |
| X-B1 | Codex | blocking | A missing report lets a stacked PR merge | PARTIALLY VALID | The PR body Stacked on paragraph is the fallback source (step 6 bodyStackedOn(), step 7), with a test. A PR with no report and no paragraph stays a named known limit: no other mark exists |
| X-B2 | Codex | blocking | `grep -c` exits 1 on the wanted state | VALID | Removed; the check moved into the step 10 test (all three templates) |
| X-B3 | Codex | blocking | stackHoldText(null) cannot know the number | VALID | Signature stackHoldText(number, parent, finalBase) |
| C-S1 / X-S1 | both | suggestion | Closed-parent text must name the final base (D4) | VALID | finalBaseOf() of the report; fallback "its base" |
| C-S2 | Claude | suggestion | A failed head read now blocks every merge | VALID (listed) | Kept the fresh read (it finds the slug and the body); named under Breaking changes |
| C-S3 | Claude | suggestion | dashboard-github.test.mjs merge test goes through the guard | VALID | Consumer named; jq field renamed to headRefName so its fake gh output reads as a fork (no hold); added to How to verify |
| C-S4 | Claude | suggestion | Lowercase the parent state | VALID | Step 6 + `OPEN` test |
| C-S5 | Claude | suggestion | Stale comments auto-pipeline.sh (stacked launch check) and conductor.mjs auto-launch | VALID | Step 5; conductor.mjs added to Affected files |
| C-S6 | Claude | suggestion | `<final base>` named in the values sentence but no longer used | VALID | Step 2 |
| C-S7 | Claude | suggestion | Interactive skill-6-finish / skill-5-ship limits | VALID | Context fact; step 1 interactive sentence |
| C-S8 | Claude | suggestion | Lane count unmeasured | VALID | Lane line from lane-check.mjs (14 files) |
| X-S2 | Codex | suggestion | Bad JSON of the head read | VALID | Step 7 + test |
| X-E1 | Codex | edge | Unknown parent state must not permit a merge | VALID | stackHoldText gives "Cannot read" for any other shape; tests `{}`, `weird` |
| X-E2 | Codex | edge | Report of a later run of the same slug | INVALID | A slug has one run report and one branch (`--cleanup` removes both); a new run of the same slug writes a new report with its own Stacked on line, which is the right parent |

Found by one validator only: C-B1 (Claude), X-B1/X-B2/X-B3 (Codex).

## Regressions

None (round 1).

## Validation response

Accepted blocking fixes: C-B1, X-B1 (partial), X-B2, X-B3. Rejected: X-E2. Next: round 2.
