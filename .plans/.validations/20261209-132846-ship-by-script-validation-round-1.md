# Validation round 1: 20261209-132846-ship-by-script.md

- Claude (`plan-validator`): ON — NEEDS REWORK, 3 blocking, 13 should-fix (`-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK, 5 blocking, 1 should-fix (`-validation-codex-1.md`)
- Regressions: none (first round of this run)

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C-B1 | Claude | `case` takes the plan's commit from the local `<base>`; the run branch starts from `origin/<base>` | VALID (`auto-pipeline.sh` worktree add from `$BASE_REF`) | Contracts and Decisions use `origin/<base>`; self-test with local `main` behind |
| C-B2 | Claude | `merge` rule leaves `--base` free, a new git right | VALID (`pr_rules` pins `git merge --no-edit origin/<base>`) | Rule pinned `... merge --report * --base <b>`; `--base` last; test |
| C-B3 | Claude | `commit` rule only in `RUN_EXTRA_ALLOW`, which an upgrade keeps (CONFIG block) | VALID (`contracts.md` "A re-render keeps the CONFIG block"; this repo's `RUN_EXTRA_ALLOW` lacks the run-report rule) | Rule in the fixed allow list of `write_run_settings()`; `run_commands()` lines |
| X-B1 / C-S2 | Codex, Claude | `git commit` commits the whole index: a pre-staged left-out path ships | VALID | `commit` refuses a pre-staged path it would not stage; checks the index after `git add` |
| X-B2 | Codex | Exit 2 after a commit → blind hand path can commit twice | VALID | Exit 2 names where it stopped; skill runs `case` again first (`plan commit:`) |
| X-B3 / C-S8 | Codex, Claude | `preflight` facts reused at Steps 3.5 and 6 are stale | VALID | Steps 3.5 and 6 run `preflight` again after the checks |
| X-B4 / C-S3 | Codex, Claude | `statusPaths()` has no XY codes and no rename pairs | VALID (`run-report.mjs` `statusPaths()`) | Own `statusEntries()` parser; import dropped |
| X-B5 | Codex | Merge recovery after a mid-way error | VALID | `merge` is safe to run again (reads `MERGE_HEAD` and HEAD); skill retries once, then the hand path |
| C-S1 | Claude | `refused` read from localized git text | VALID (`skill-5-ship` Step 1 warns about git text) | Outcome from exit code, `MERGE_HEAD`, HEAD; file list from status ∩ diff; test with `LANG=de_DE` |
| C-S4 | Claude | `CallError` not exported | VALID | Catch maps every error to exit 2 |
| C-S5 | Claude | `commit:` Timeline line is new, not existing | VALID | Contracts says new |
| C-S6 | Claude | Step 6 placement; sheet-off has no earlier `case` | VALID (`test/bootstrap-project.test.mjs` sheet-off check) | Paragraph after sub-item 3, outside blocks, "run case first when none", no "decision sheet" words |
| C-S7 | Claude | After conflicts, `<merge>` is the model's merge commit | VALID | Step 7 text added as its own paragraph, ordered test strings kept |
| C-S9 | Claude | Failed fetch and fast-forward not specified | VALID | exit 2 `fetch failed`; exit 1 `nothing to ship` |
| C-S10 | Claude | `--plan` not checked | VALID | No `/`, ends in `.md` |
| C-S11 | Claude | `verify.mjs` `deny-overlay` lacks ship commands | VALID (`verify.mjs` overlay list) | Added; Affected files |
| C-S12 | Claude | "pilot parts are gone" regexes | VALID | Note in Step 1 |
| C-S13 / X-S1 | Claude, Codex | Measurement command not written down | VALID | The exact command in the plan |
| C-S14 | Claude | Shared `auto-pipeline.sh` text with #112 and #103 | VALID | Context names the shared files |
| C-S15 | Claude | Parent item 9 lists push and `gh pr create` | PARTIALLY VALID | Already the owner question (option A); no change |
| X-E | Codex | Edge cases: staged vs working content, symlinks, submodules, newline names | VALID | Tree line holds index blob and work hash; symlink link text; `dir`; JSON path; tests |

Only Claude found: C-B1, C-B2, C-B3 (the access and upgrade gaps). Only Codex found: X-B2, X-B5 (recovery after a half-done step) and the staged-vs-working edge case.

## Validation response

All blocking findings of both validators are VALID and applied to the plan. One should-fix (C-S15) needed no change: the owner question already covers it.
