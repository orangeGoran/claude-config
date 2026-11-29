# Validation round 4: 20261129-085805-pipeline-permission-gaps

- Claude (plan-validator): ON, report `20261129-085805-pipeline-permission-gaps-validation-claude-4.md`, verdict APPROVE WITH CHANGES
- Codex: ON, report `20261129-085805-pipeline-permission-gaps-validation-codex-4.md`, verdict NEEDS REWORK
- Regressions from round 3 (diff of pre-round-3 → pre-round-4): none. Claude confirmed that the round 3 edits reached Evidence rows 4, 13 and 16, Decisions, Contracts, Steps 2, 3, 8, 11 and 14, Tests and Open items. The wrong name `modesFor()` came from a round 3 report and is fixed below (C2), not counted as a regression of a correct line.
- Owner questions: none

## Findings

| ID | Validator | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| C1 / X2 | Claude, Codex | Blocking | Step 8 places `--chat-rules` "after the `--status` block" (an `if`); the server's `--chat-rules)` text check would then never match, and all tests stay green | VALID | Step 8: a second arm of the `--describe` `case`; `CHAT_RULES_RE` exported from `run-rules.mjs`, used by the server and asserted against the rendered script in the bootstrap test |
| X1 / C4 | Codex, Claude | Blocking / Should fix | `git -C <path> log -p --all` / `--reflog` (and `rev-parse stash` + `log -p <sha>`) show the stash; the `log*stash*` deny rule does not close it and blocks harmless greps | VALID | `log` moved to the content verbs (run worktree only); the main checkout and siblings get ref verbs only; the `log*stash*` deny rule removed (six deny rules); the shared `git show stash@{0}` reach across worktrees written as a known limit (Decisions, Open items); negative tests `log -p --all`, `log --reflog -p` |
| C2 | Claude | Should fix | `modesFor()` does not exist; the function is `pipelineModes()` | VALID | Renamed in Decisions and Step 11 |
| C3 | Claude | Should fix | Step 5's `jq` text would nest an array inside `pr_rules` | VALID | Step 5 appends the exact rules with `+ (if … end)` after the array |
| C5 | Claude | Should fix | No test that a launcher without `--chat-rules)` is never called | VALID | Third watcher project `cr-old`: its `args.log` has no `--chat-rules` line |
| C6 | Claude | Should fix | "No new process" is wrong: the chat case starts chat relays | VALID | Hard rules: the case ends its chats with `/api/chat/stop` and unregisters its projects |
| C7 | Claude | Edge case | Register the test projects with `autoUpdatePrs: false` (plan 4's updater) | VALID | Added |
| C8 | Claude | Edge case | Assert `out-pre.json` has no worktree rule | VALID | Added |
| C9 | Claude | Edge case | Keep submodule worktree roots with no folder check (the overlay is written before `git submodule update`) | VALID | Step 3 says "with no folder check" |
| X3 | Codex | Non-blocking | Real Claude Code matching is unverified | RAISED BEFORE (round 2, X3) | No edit; owner check in Open items |

Found by one validator only: C2, C3, C5 to C9 (Claude). Both found C1/X2 and X1/C4.

## Final edits check

`diff -u .plans/.validations/20261129-085805-pipeline-permission-gaps-pre-round-4.md .plans/20261129-085805-pipeline-permission-gaps.md`, read hunk by hunk, then the citation, cross-reference and propagation checks:

- Problem: Evidence row 13 still said the main checkout and siblings get "history verbs, which show committed state". Fix (Evidence, row 13): "only ref verbs, which print commit ids, names and paths, never the working files, the index or the stash".
- Problem: parent entry 5 still said "history verbs" for the main checkout and siblings. Fix (parent plan, "### 5." Scope): "ref verbs only … also content verbs for the run worktree".
- Checked after the fixes: no "history verb", "log stash", `log*stash*`, "seven", `modesFor` or "after the `--status`" text is left in the plan; Step 8 (the `case` arm), Step 10 (`CHAT_RULES_RE`, four exports), Step 11 (the import and the check) and the bootstrap test agree; `report_mode()`, `existing_worktree()`, `write_run_settings()` and the new helper functions are defined above the `--describe` `case` in the template, so the new arm can call them.
- Unresolved problems: none.

## Validation response

```text
Round 4 (last): 10 findings, 9 valid, 1 raised before.
- --chat-rules is a case arm of the --describe case; CHAT_RULES_RE is shared by the server and a test of the rendered script.
- log moved to the run-worktree-only verbs; main checkout and siblings get ref verbs only (merge-base, rev-parse, rev-list, ls-tree, branch --show-current); the log*stash* deny rule removed; the shared-stash reach is a written known limit.
- pipelineModes() name, a flat jq list, a cr-old test (an older launcher is never called), chat cleanup, autoUpdatePrs: false, out-pre.json check, no folder check for submodule worktree roots.
Final edits check: 2 fixes (Evidence row 13, parent entry 5), none unresolved.
```
