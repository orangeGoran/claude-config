# Validation round 1: 20261129-085805-pipeline-permission-gaps

- Claude (plan-validator): ON, report `20261129-085805-pipeline-permission-gaps-validation-claude-1.md`, verdict APPROVE WITH CHANGES
- Codex: ON, report `20261129-085805-pipeline-permission-gaps-validation-codex-1.md`, verdict NEEDS REWORK
- Regressions from the previous round: none (first round of the run)
- Owner questions: none (the owner is not available; safe defaults are in the plan's `## Decisions taken for the owner`)

## Findings

| ID | Validator | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| C1 | Claude | Blocking | `Bash(git push *:*)` ends in `:*`, which `rule_matches()` (auto-pipeline.sh `case "$pat" in *':*')`), `verify.mjs` `glob()` and Claude Code read as a prefix rule: it denies every push | VALID | The deny guards are removed. The push rules become exact rules of the run's slug (no `*`), so no guard is needed |
| C2 | Claude | Blocking | The `auto/* *` guards may match the bare push in Claude Code | VALID | Removed with C1 |
| X2 | Codex | Blocking | The push rules allow another plan's `auto/*` branch | VALID | Exact `auto/<slug>` rules; tests for another branch, a refspec, `+`, a second branch, `--force` |
| X3 | Codex | Blocking | A non-empty deny list is no proof of the guards | VALID (design changed) | `chatRules()` accepts a file only with the exact push rule of this slug and no other `git push` rule, a string allow list, and only in the run worktree; tests for empty, partial, malformed, older and other-slug files |
| C-edge | Claude | Edge case | A root chat can pick up a leftover `<slug>-settings.json` after a stopped `--cleanup` | VALID | `inWorktree` condition in `chatRules()`, test case |
| X1 / C3 | Codex, Claude | Blocking / Should fix | `git grep -O`, `--open-files-in-pager`, `--output`, `--ext-diff` write files or start programs | VALID | Four shared deny rules (row 16), passed as `--disallowedTools`; negative tests |
| C4 | Claude | Should fix | The parent-folder scan can read another client's repo; the alphabetical cap can drop a needed sibling | VALID | Siblings come from the dashboard group (`DASH_LOCAL_REPOS`, `localRepos()`), no scan, no cap |
| X4 | Codex | Blocking | `lsof` rules in `RUN_EXTRA_ALLOW` do not reach a kept CONFIG block | VALID | `browser_port_rules()` in generic code; an upgrade test with a kept block |
| C5 | Claude | Should fix | `dashboard.test.mjs` asserts the spawn line ends with `--resume ses-mine`; `/api/chat/new` mid-test ends the live session | VALID | No change to that test: the demo project has no run worktree and no deny list, so the line stays the same; the logic moved to the pure `run-rules.mjs`, tested in `run-rules.test.mjs` |
| C6 | Claude | Should fix | The scout-test assertion cannot fail | VALID | Removed |
| C7 | Claude | Should fix | Breaking changes miss: every chat gets the repo deny list; a chat of a "verify" run would commit with no prompt | VALID | Both in Breaking changes; the chat takes the overlay only from a "to PR" file (exact push rule) |
| C8 / X5 | Claude, Codex | Should fix / Non-blocking | Contracts text says sibling submodules get rules; Step 3 does only main checkout and worktree | VALID | Text aligned in Step 12 and Evidence row 4 |
| C9 | Claude | Should fix | Evidence row 13 refuses a Read of the main checkout, row 4 allows `git -C` reads of it | VALID | Row 13 says why (uncommitted owner work vs committed history) |
| X6 | Codex | Non-blocking | The tests cannot prove Claude Code's own matching | VALID | Harness constraints and Open items name the post-upgrade check with allowed and refused commands |
| X7 | Codex | Non-blocking | Predecessor names cannot be checked until they merge | VALID, no new edit | Context already says to follow the merged code and write the difference in the Timeline |

Found by one validator only: C1, C2, C4, C5, C6, C7, C9 and the root-chat edge case (Claude); X2, X3, X4 (Codex).

## Validation response

```text
Round 1: 15 findings, all valid or partially valid; the plan was reworked.
- The four push deny guards are gone (one of them denied every push). The "to PR" push and fast-forward rules now name auto/<slug> exactly.
- The chat takes the run overlay only in the run worktree and only from a file with the exact push rule of its slug (pure chatRules() in apps/dashboard/run-rules.mjs, unit-tested).
- Siblings come from the dashboard group (DASH_LOCAL_REPOS from runLauncher()), not a parent-folder scan.
- New shared deny rules for git --output, --ext-diff, --open-files-in-pager and git grep -O; deny rules go to claude as --disallowedTools.
- lsof rules are made in generic code (browser_port_rules()), so a kept CONFIG block gets them.
- Breaking changes, Evidence rows 4, 13 and 16, Contracts, Steps, Tests, Docs and Open items updated.
```
