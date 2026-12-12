# Validation round 2 — 20261212-013252-ordered-merge-back.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 edits: none found (diff of pre-round-1 → pre-round-2 read; one wording fix made before the round: D3 named D9 as a hold, corrected to "D4, D5 or D6").

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | D5 built while Q1 option C is open | RAISED BEFORE (round 1, X1) | No new evidence. Q1 stays an owner question; the gate serves A and B. |
| X2 | Codex (blocking) | D5 reads pin and `.gitmodules` from the sprint branch, not the merge result | VALID | D5 reads both from the merge result tree of D4; e2e case with a pin moved on the base branch. |
| X3 | Codex (blocking) | `merged` returned before D6 open-PR check | VALID | D6 now runs first for every repo with a sprint branch; e2e case. |
| X4 | Codex (blocking) | Repeat merge after a squash merge | PARTIALLY VALID | The merge-tree check already fails safe; D9 now explains the three-way result and the conflict hold; e2e cases for a clean and a conflicting repeat. |
| X5 | Codex (blocking) | `headRefOid` as the merge-time head is not proven | PARTIALLY VALID | D9 states why (GitHub does not move a closed PR's head) and fails closed on a missing or unknown sha; e2e case. |
| X6 | Codex (should) | `changelog-validate.mjs` missing from How to verify | VALID | Added (allow rule exists in `.claude/settings.json`). |
| X7 | Codex (should) | 3d-2 interfaces unverified | RAISED BEFORE (round 1, X8) | Step 1 covers it. |
| C1 | Claude (blocking) | Test repos have no GitHub origin, so `repoOf()` is null | VALID | Tests use the `prWorld({ githubPath: true })` origin path; a no-GitHub case added. |
| C2 | Claude (blocking) | KNOWN_USES pair missing for the new test file | VALID | Step 6, Affected files, Wiring, Breaking changes. |
| C3 | Claude | Pin missing in the submodule gives exit 128 | VALID | D5: `cat-file -e` first → hold; other exits → failed. |
| C4 | Claude | D6 filter by `state === 'OPEN'` | VALID | D6, step 4, e2e. |
| C5 | Claude | `ls-remote` non-2 errors | VALID | Step 4: other codes → failed; e2e case. |
| C6 | Claude | D2 reads `.gitmodules` before any fetch | VALID | D2 and step 3: fetch under the frontend's root lock first. |
| C7 | Claude | Duplicate conflict names | VALID | D4 and step 4: each name once. |
| C8 | Claude | Same repo names in every test | VALID | Per-test suffix. |
| C9 | Claude | `sprint-ended` line has no kind | VALID | D10: event field `kind: 'long'`, event line, sprintStatus() change, tests, Contracts, Breaking changes (consumer search done). |
| C10 | Claude | Rename test needs a multi-line plan | VALID | Fixtures have at least 10 lines. |
| C11 | Claude | 3d-3b link | VALID | Context line. |

Found by one validator only: X2–X6 (Codex); C1–C11 (Claude).

## Validation response

Accepted: X2, X3, X6, C1–C11. Partially accepted: X4, X5. Raised before: X1, X7. Rejected: none.

## Final edits check

- Read `diff -u pre-round-2 plan`. Each hunk does what its finding asked.
- Fix made: Context (3d-3a line) said "step 7 names that command in the hold text"; the hold texts are in step 4 → now "step 4 … and step 7 in the conductor rule".
- Fix made: the D5 e2e hold text matched the old wording → updated to the new D5 text.
- Cross-references checked: steps 1, 3, 4, 6, 7 and D1–D10 point at the right items. Lane line unchanged (`full`).
- Unresolved problems: none.
