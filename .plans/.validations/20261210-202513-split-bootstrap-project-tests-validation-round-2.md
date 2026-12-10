# Validation round 2: 20261210-202513-split-bootstrap-project-tests

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 (diff of `-pre-round-1.md` → `-pre-round-2.md`): one. Round 1 named `chainReport` as a helper that stays local, but `chainSetup()` (shared) uses it (Claude NB1, Codex B2). Fixed in this round (F2). Citations of the round-1 hunks checked: the split points (test "the validation skills write the report names of their author", comment "// the document session ends at the suite cut") exist (Claude round 2).

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | The counts 213 / 5,407 are stale: PR #128 (7d44a12) made the file 215 tests / 5,486 lines | Claude B1 | VALID | Goal, example, decisions, step 1 and How to verify compare against the step 1 baseline; the numbers name `main` at 7d44a12 |
| F2 | Shared helpers can depend on other top-level names (`chainSetup()` → `chainReport`, `sleepMs`, `COMPACTION_LINE`); `STEP_FAKE` is suite-cut only | Codex B2, Claude NB1 | VALID (REGRESSION of round 1) | Step 2: `chainReport` shared, `STEP_FAKE` local, the rule "a moved helper takes every top-level name its body uses" |
| F3 | `git rm` gets bare names from `readdirSync` of `test/`; it needs `test/<name>` | Codex B1 | VALID | Step 8 maps each name to `test/<name>` and names both cases (none at HEAD in the run, all 10 after the merge) |
| F4 | `bootstrapTestFiles()` must run after `writeStatus(repo, { step: 'verify' })` | Claude NB3 | VALID | Step 7 |
| F5 | The parent says "9 area files" | Claude NB4, Codex NB | VALID | The parent item 14a says 10 new area files and the new line count |
| F6 | Size estimates are old; every file still at most 800 lines | Claude NB2 | VALID (no change needed) | The plan gives no per-file number except "about"; the size check of step 5 stays |

Only one validator: F1, F4 (Claude); F3 (Codex).

## Validation response

All findings accepted and applied. No owner decision needed.

## Final edits check

`diff -u -pre-round-2.md <plan>` read hunk by hunk:

- The Goal, the example and the ranking decision say 5,486 lines / 215 tests on `main` at 7d44a12; step 1 says the steps compare against the baseline; How to verify says the same. No fixed 213 is left (`grep -n 213` on the plan: none).
- Step 2: the shared list and the transitive rule agree with the Tests section (no test depends on the helper list).
- Step 7 and step 8 agree with the Tests section (the run case uses `setup({ extra })`; the unit cases use `bootstrapTestFiles()` with its throw).
- Fix made in this check: the parent item 14a still said 5,407 lines; changed to 5,486 on `main` at 7d44a12 (parent plan, item 14a).
- Unresolved: none.
