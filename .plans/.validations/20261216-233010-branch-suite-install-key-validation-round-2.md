# Validation round 2 — 20261216-233010-branch-suite-install-key.md

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, no blocking issues; it confirmed the pinned sha1 c5a03cae… with the origin/main worker rule)
- Codex: ON (`-validation-codex-2.md`, APPROVE WITH CHANGES, no blocking issues)
- Regressions from round 1 edits: none (steps, the D4 stop, the pinned value and the docs sentence checked)
- Raised before: 0 (Claude did not raise F11 of round 1 again)

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex N1 | docs sentence: the submodule read happens only with an install command and its manifest | VALID (branch-suite.mjs installIn returns early without them) | step 7 sentence qualified |
| F2 | Claude N1 | worker import changes from installKey to installKeyOf | VALID | step 2 |
| F3 | Claude N2 | branch-suite-core.mjs head comment names the install key | VALID | step 5 |
| F4 | Claude N3 | failed-read test should check that the tip stays | VALID | Tests |
| F5 | Claude N4 | branch-suite.test.mjs size (677 lines) vs the 800-line rule | VALID | step 6 names the size and the split rule |

Only Codex: F1. Only Claude: F2–F5. No blocking finding, so no accepted fix in this round.

## Validation response

Applied F1–F5 (non-blocking). No owner decision.

## Final edits check

- Diff from `-pre-round-2.md`: five hunks (steps 2, 5, 6, 7 and the failed-read test). Each does what its finding asked; no step number, citation or other section changed.
- Propagation: the docs sentence of step 7 still holds "submodule commit changed", which How to verify greps.
- Note: the possible new file `branch-suite-install.test.mjs` of step 6 is a fallback only; Affected files lists the planned file `branch-suite.test.mjs`.
- Lane line: unchanged (`full (R1 size: 9 files, limit 4)`).
- Unresolved problems: none.
