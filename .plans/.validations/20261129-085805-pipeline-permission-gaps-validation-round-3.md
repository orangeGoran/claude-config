# Validation round 3: 20261129-085805-pipeline-permission-gaps

- Claude (plan-validator): ON, report `20261129-085805-pipeline-permission-gaps-validation-claude-3.md`, verdict APPROVE WITH CHANGES (no blocking)
- Codex: ON, report `20261129-085805-pipeline-permission-gaps-validation-codex-3.md`, verdict NEEDS REWORK
- Regressions from round 2 (diff of pre-round-2 → pre-round-3): none. Claude confirmed the round 2 wiring (imports, `ENV`, `proj.group`, `proj.launcherScript`, the `repoAllowRules()` caller) and the parent entry 5. The one wrong claim it found (an older script "prints the usage and exits 1") is a new finding (C1), not an edit that broke a correct line.
- Owner questions: none

## Findings

| ID | Validator | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| X1 | Codex | Blocking | `git -C <root> show :<path>` (and `cat-file -p :<path>`) reads the index of the main checkout or a sibling: staged, uncommitted work | VALID | `show` and `cat-file` only for the run worktree; `git log stash` denied; negative tests |
| C1 | Claude | Should fix | An older script without `--chat-rules` runs the install prewarm before it exits 1 | VALID | `chatStart()` calls the subcommand only when the script text has `--chat-rules)` (the `modesFor()` check) |
| C2 | Claude | Should fix | The watcher fake `claude` does not log its arguments; `PR_TTL` fixed; `makeRepo()` makes no git repo; the first `prsFor()` is `{}` | VALID | The fake logs its arguments; two projects (open, merged); `mkdirSync` worktree folder; wait for the PR list |
| C3 | Claude | Should fix | `git difftool -x` matches `Bash(git diff*)`; `git fetch --upload-pack` matches `Bash(git fetch*)` | VALID | Deny rules `Bash(git *difftool*)`, `Bash(git *--upl*)` (row 16), tests, owner CLI check |
| C4 | Claude | Should fix | The temp file stays on failure; the "no file left" check cannot fail | VALID | `trap … EXIT`; the check uses a test `TMPDIR` folder |
| C5 | Claude | Minor | The synchronous `execFileSync` with a 10 s timeout can stall the server | PARTIALLY VALID | 5 s timeout like `modesFor()`; stated in Decisions |
| C6 | Claude | Minor | Slug `..` passes the pattern | VALID | Test case added (exit 1, no report) |
| X2 | Codex | Non-blocking | Real Claude Code matching is unverified during the run | RAISED BEFORE (round 2, X3) | No edit; the owner check in a throwaway repo before the upgrade is already in Open items |

Found by one validator only: X1 (Codex); C1 to C6 (Claude).

## Validation response

```text
Round 3: 8 findings, 7 valid or partially valid, 1 raised before.
- show and cat-file only for the run worktree (they read the index of other checkouts); git log stash denied.
- Deny rules for git difftool and --upload-pack.
- chatStart() checks the script text for --chat-rules) before it calls it; 5 s timeout.
- --chat-rules removes its temp file with a trap; tests for "..", TMPDIR, and a watcher chat case with a fake claude that logs its arguments.
```
