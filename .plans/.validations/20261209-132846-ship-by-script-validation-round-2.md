# Validation round 2: 20261209-132846-ship-by-script.md

- Claude (`plan-validator`): ON — NEEDS REWORK, 2 blocking, 8 should-fix (`-validation-claude-2.md`)
- Codex: ON — NEEDS REWORK, 5 blocking, 1 should-fix (`-validation-codex-2.md`)
- Regressions found in step a (round-1 edits): 1 — Context still listed `statusPaths()` among the imports after round 1 dropped it (fixed before the validators ran). The validators found two more round-1 defects (C-B1, C-B2 below).

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C-B1 | Claude | The `ship.mjs commit` line in `run_commands()` breaks 4 preflight tests that use `RUN_EXTRA_ALLOW` as the whole allow list | VALID, REGRESSION of round 1 (`test/bootstrap-project.test.mjs` "the launch preflight refuses …": `ALLOW_RULES=("${RUN_EXTRA_ALLOW[@]}")`) | `run_commands()` gets only the `case` line; Breaking changes corrected |
| C-B2 | Claude | `commit` fails after `git mv` of the plan (old path not addable; rename detection in the index check) | VALID, REGRESSION of round 1 (template `skill-auto-pipeline` item 4 `git mv` with step-gate off) | `--no-renames` for status and index reads; `git add` only for paths whose `Y` is not blank; test |
| X-B1 | Codex | Symlink text on stdin, but `git()` ignores stdin | VALID (`run-report.mjs` `git()` `stdio: ['ignore', …]`) | Own `gitIn()` helper; mark computed from the tree text on stdin; test a changed link target |
| X-B2 | Codex | Index check by change type: deletions, renames, gitlinks | VALID | Check by `--name-status --no-renames`; `D` has no index entry; gitlink compared with the submodule HEAD (`commit:<sha>` in the tree line); tests |
| X-B3 | Codex | `git restore --staged` can drop an earlier staged version | VALID | Copy the index file first, put it back on a mismatch; test |
| X-B4 | Codex | Resume with `MERGE_HEAD` present has no `both changed:` for Step 3 | VALID (template `skill-5-ship` Step 1 item 2) | Step 1 text: run `ship.mjs merge` first when a merge is in progress |
| X-B5 | Codex | Parent item 9 lists push and `gh pr create` as script work | RAISED BEFORE (round 1, C-S15) | No change: the owner question covers it |
| C-S1 | Claude | `commit` should take the mark in memory | VALID | `commit` writes no tree file |
| C-S2 | Claude | Submodule never matches `dir`; second `tree changed` loops | VALID | `commit:<sha>` work hash; a second `tree changed` in a row → hand path |
| C-S3 | Claude | All eight "pilot parts are gone" regexes, incl. `/pinned base/i` | VALID (`test/bootstrap-project.test.mjs` line of `bad`) | Step 1 lists all eight; comment wording |
| C-S4 | Claude | `changelog entry:` text in Step 6 breaks the changelog-off render | VALID | Split: Step 3.5 names it, Step 6 does not |
| C-S5 | Claude | `merge: refused` with an empty list | VALID | exit 2 |
| C-S6 | Claude | No instruction for `pr: unknown` | VALID | Step 6 text |
| C-S7 | Claude | `plan-commit:` vs `plan commit:` names | VALID | Goal example fixed |
| C-S8 | Claude | `ruleMatch` proof for the pinned merge rule | VALID | Render test case |
| X-S1 | Codex | Keep the after-measurement | VALID, already in the plan | No change |

Only Claude found: C-B1, C-B2 (test and `git mv` breakage). Only Codex found: X-B1, X-B3, X-B4.

## Validation response

All blocking findings except X-B5 (raised before; owner question) are VALID and applied. Round 2 is the last round (`--max-rounds 2`).

## Final edits check

`diff -u .plans/.validations/20261209-132846-ship-by-script-pre-round-2.md .plans/20261209-132846-ship-by-script.md`, read hunk by hunk, with the three checks:

- Citations: `--no-renames`, `git ls-files -s`, `git rev-parse --git-path index`, the eight regexes, the preflight test with `RUN_EXTRA_ALLOW`, item 4 `git mv` — each opened again in this round.
- Cross-references: no step was added or renumbered; Step 6 and Step 7 texts still point at sub-items 1 to 3 and Steps 1, 3, 3.5, 6.
- Propagation: `run_commands()` now has one line in Decisions, Deviations, Affected files, Breaking changes, Step 4 and Tests; `statusPaths` is gone from Context, Mirror and Step 1; `gitIn()` is in Contracts, Mirror, Affected files and Step 1; `--no-renames` is in Contracts, Mirror and Step 1.
- Fix made in this check: one test sentence on the pinned rule had a broken clause; it was rewritten (Tests, render test bullet).
- Unresolved problems: none.
