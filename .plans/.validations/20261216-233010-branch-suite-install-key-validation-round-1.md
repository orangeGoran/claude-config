# Validation round 1 — 20261216-233010-branch-suite-install-key.md

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (first round)

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B2, Claude B1 | subLines() test drops the leading space; breaks the worker key (D2) | VALID (worker.mjs installIn uses trimEnd()) | D1 says only the line end is trimmed; test value keeps the space |
| F2 | Claude B2 | no test pins the worker key value | VALID | pinned sha1 c5a03cae… of the origin/main worker list (measured with node -e) |
| F3 | Codex B1 | a failed submodule read gives a fixed key part that a later failed read matches | VALID (branch-suite.mjs:343 skip rule, :471 save) | D4: a failed read stops the run (key null); test with two failed reads |
| F4 | Claude N (worker failed read) | the worker has the same failed-read weakness | VALID, outside #340 | follow-up ticket #356; named in D4 |
| F5 | Codex N1 | doc sentence says "the same key rule" though the file parts differ | VALID | doc text says the workers check the same things |
| F6 | Claude N | command-change test needs t.fill(); submodule test needs an installCmd boot | VALID | Tests |
| F7 | Claude N | "No .gitmodules" case passes without the fix | VALID | marked as a regression guard |
| F8 | Claude N | old pinned-test name and installStep JSDoc example | VALID | step 1 |
| F9 | Claude N | D1 cites a rule name that does not exist | VALID | "Follow the existing pattern" and "search sibling code" |
| F10 | Claude N | Goal example shows `+3f2a…` | VALID | leading space |
| F11 | Claude N | Lane header says 9 files, Affected files lists 10 | INVALID: the lane line is the exact output of lane-check.mjs (run again: `full (R1 size: 9 files, limit 4)`); skill-1-plan Step 5.5 says never write it by hand | none |

Only Codex: F3, F5. Only Claude: F2, F4, F6–F11. Both: F1.

## Validation response

Applied F1–F10; rejected F11 with the lane-check evidence. Ticket created: orangeGoran/claude-config#356.
