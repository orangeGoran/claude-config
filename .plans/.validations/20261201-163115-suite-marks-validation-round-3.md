# Validation round 3 — 20261201-163115-suite-marks

- Claude: ON (`20261201-163115-suite-marks-validation-claude-3.md`, APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (`20261201-163115-suite-marks-validation-codex-3.md`, NEEDS REWORK, 2 blocking)
- Regressions from round 2 (step a, diff pre-round-2 → pre-round-3): one found by the validators — F26 (the `@@IF HAS_VERSION_BUMP@@` wording that round 2 put inline in Steps 7 and 8 would fail the render). Fixed this round.
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F24 | Codex (blocking) | A mark taken after the suite can describe content the suite never tested, when the suite changes a counted file while it runs | VALID | New `start` command before each full run (pending mark); `record` writes the mark only when no counted file changed during the run, else exit 2; all recording gates (skill-3-test Step 3, Phase 3 gate, plan verification, item 5.5) wrap the run; unit cases |
| F25 | Codex (blocking) | The JSON replacement hides spacing changes around `"version":` | VALID | Step 1: replace only the quoted value, keep the captured key, spaces and colon; unit case |
| F26 | Claude (should fix) — REGRESSION of round 2 | An inline `@@IF HAS_VERSION_BUMP@@` fails the render (`render.mjs:832`, leftovers check `:854-855`) | VALID | Steps 5, 7, 8: the start sentence twice, in `@@IF@@` / `@@IFNOT@@` blocks with each directive on its own line, as `skill-5-ship` Step 3.5 does; render test: no leftover `@@` |
| F27 | Claude (should fix) | Submodule tests all expect exit 1, so a path compare broken by the macOS `/var` → `/private/var` link passes | VALID | Step 1 and Contracts: `realpathSync` on both sides; unit case: a clean submodule exits 0 with `160000:<sha>` |
| F28 | Claude (should fix) | The `drop_suite_marks` test needs `RUNS_DIR` in the env and a multi-line function | VALID | `test/bootstrap-project.test.mjs:120-122`, `auto-pipeline.sh:43,45`; Step 4 gives the multi-line function; test passes `RUNS_DIR` |
| F29 | Claude (should fix) | A pass only through the infra retry of item 2a is not covered | VALID | Step 5: it records nothing, with the summary line `(passed through a retry)` |
| F30 | Claude (should fix) | The built-ins list of the Hard rules is incomplete | VALID | Hard rules: `node:os`, `node:util`, `node:process`, `node:console`, `node:assert/strict` |
| F31 | Codex (should fix) | Keep the first real upgraded run as an explicit open item | VALID | New Step 14: the PR body lists it under Open points |
| F32 | Claude (edge case) | An untracked nested git repo that is not a submodule | VALID | Step 1: `160000:uninitialized` or an error, so no reuse (safe) |
| F33 | Claude (edge case) | Item 5.5 exists only with the decision-sheet module on | VALID | Step 8 says so (on by default) |

Found by one validator only: F24, F25, F31 (Codex); F26–F30, F32, F33 (Claude).

## Validation response

All 10 findings applied. Changed sections: Goal, Example, Hard rules, Contracts (three commands `start`/`record`/`check`, pending mark, realpath), Reference implementation (row count), Affected files, Breaking changes, Steps 1, 3 (four rows), 4 (multi-line function), 5 (rewritten: start/record, IF blocks, retry), 7, 8, 10, 12, 14 (new), 15 (renumbered), Tests.

## Final edits check

Not run: round 3 had accepted fixes and `k` = 3 < 4, so round 4 runs.
