# Validation round 2: 20261129-085805-pipeline-permission-gaps

- Claude (plan-validator): ON, report `20261129-085805-pipeline-permission-gaps-validation-claude-2.md`, verdict APPROVE WITH CHANGES
- Codex: ON, report `20261129-085805-pipeline-permission-gaps-validation-codex-2.md`, verdict NEEDS REWORK
- Regressions from round 1 (diff of pre-round-1 → pre-round-2): none found in the citation, cross-reference and propagation checks. The `skill-5-ship` Step 6 and `pr-feedback` Step 6 citations, the `existsSync` import and the `./watch.mjs` import were opened again and hold. The parent entry 5 still described the round 0 design (raised as C7 below), so it is counted as a propagation gap, fixed this round.
- Owner questions: none (safe defaults in the plan's `## Decisions taken for the owner`)

## Findings

| ID | Validator | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| C1 / X1 | Claude, Codex | Blocking | `Bash(git grep*-O*)` misses `git -C <p> grep -O`, `-iOvim` and `--open=` | VALID | No `git grep` rule at all (shared and `local_git_rules()`), and `grep` removed from `submoduleAllow()` (same defect, consistency fix); the Grep tool reads the repo. Negative test `git -C <api> grep -O vim x` |
| X2 | Codex | Blocking | `chatRules()` transfers the whole allow list of a run-writable file (a run can add `Bash(*)`) | VALID | The chat no longer reads the run folder: `auto-pipeline.sh --chat-rules <slug>` regenerates the rules from the repo script (not writable by a headless run). Tests for the subcommand |
| X3 | Codex | Blocking | No real Claude Code check before relying on the rules; no negative CLI cases | PARTIALLY VALID | `npm test` cannot run `claude`; an owner check in a throwaway repo with a local bare remote, with allowed and refused pushes and the deny options, before the projects are upgraded (Open items, Decisions, Harness constraints) |
| C-s1 | Claude | Should fix | `Bash(git *--output*)` refuses commit messages like "--output-format" | VALID | Deny rules scoped: `git *log*--ou*`, `git *diff*--ou*`, `git *show*--ou*` (also shortened options), `git *--ext*`; the leftover false positives are in Breaking changes |
| C-s2 | Claude | Should fix | `pipelineBash()` passes `process.env`, a run has `DASH_LOCAL_REPOS` | VALID | Every call passes `DASH_LOCAL_REPOS` explicitly |
| C-s3 | Claude | Should fix | Test setup gaps; the kept-CONFIG upgrade step changes nothing | VALID | Cases make their folders, set `REPO`, list all functions; the kept-CONFIG case edits the block and calls the generic code directly |
| C-s4 / X4 | Claude, Codex | Should fix / Non-blocking | `chatStart()` wiring untested | VALID | A watcher-harness case (pipeline project, worktree, open PR, `--chat-rules` answer) checks the spawn line; `permissionArgs()` as a pure helper |
| C-s5 | Claude | Should fix | Row 13 vs Step 3: the main checkout got `diff`, `grep`, `ls-files` | VALID | History verbs only for the main checkout and siblings; tree verbs only for the run worktree |
| C-s6 | Claude | Should fix | Row 4 verb list differs from Step 3 | VALID | Row 4 lists the exact verb sets |
| C7 / X5 | Claude, Codex | Should fix / Non-blocking | Parent entry 5 is out of date | VALID | Parent entry 5 Scope and Files updated |
| C-e1 | Claude | Edge case | A merged PR's worktree chat can push the branch again | VALID | `prOpen` condition from `prsFor()`; test |
| C-e2 | Claude | Edge case | `git push … 2>&1` does not match the exact rule | INVALID | The skills run bare commands (AGENTS.md Workflow rule); stated in Decisions |
| C-e3 | Claude | Edge case | Group root with a trailing `/` or a symlink | PARTIALLY VALID | Trailing `/` removed (test); a symlinked root gets rules for its registry spelling only (Decisions) |
| X6 | Codex | Non-blocking | Transcript claims and predecessor names cannot be checked | VALID, no new edit | Context already says to follow the merged code; the evidence stays generic by the owner decision |

Found by one validator only: C-s1, C-s2, C-s3, C-s5, C-s6, C-e1 to C-e3 (Claude); X2, X3 (Codex).

## Validation response

```text
Round 2: 14 findings, 12 valid or partially valid, 1 invalid, 1 note.
- No git grep rule anywhere (also removed from submoduleAllow()); the Grep tool reads the repo.
- The chat takes the run's rules from auto-pipeline.sh --chat-rules <slug> (the repo script), not from the run-writable file, and only for an open PR, in the run worktree, in "to PR" mode.
- Deny rules scoped to log/diff/show --ou* and --ext*.
- History verbs only for the main checkout and siblings; tree verbs only for the run worktree.
- Test setup fixed (explicit DASH_LOCAL_REPOS, folders, REPO, the kept-CONFIG case), a wiring case for chatStart(), permissionArgs() helper.
- Owner check of Claude Code's own matching in a throwaway repo before the upgrade.
- Parent entry 5 updated.
```
