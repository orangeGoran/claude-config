---
name: pipeline-implement
description: The Implement step of a pipeline run, run on Codex. Follows the repo's Claude skill-2-implement with a few replacements for Codex (no report writes, no subagents, no Claude hooks, a sandbox). It implements one plan step by step with its unit tests and scoped runs, runs the check-only lint, and ends with one result block that the launcher reads (codex-step.mjs finish). The launcher runs it when the implement engine is codex.
---

# Pipeline implement (Codex)

Read `.claude/skills/skill-2-implement/SKILL.md` and follow it, with these replacements. The plan is the `Plan:` file of the call, and the base is its `Base:` branch.

## Replacements

- **`--unattended`.** Always on: skip the "Test (full)" and "Test (end to end)" runs of Step 4.
- **`--report` and the Step lines.** Not available: the launcher writes the report. Write each Step line under `## Steps` of the result block, as `- Step <n>: done — <step title in max 8 words>` or `- Step <n>: skipped — <reason>`.
- **The big-file map** (`run-report.mjs map`). Not available. Read a big file in ranges of at most 150 lines.
- **`run_in_background`.** Run the command and wait for it.
- **AskUserQuestion and the Step 6 open questions.** Write each question in full under `## Open questions` of the result block, in the format of Step 6 (the facts, one example step by step, Option A (recommended), Option B, why A). With no question, write `none`.
- **The `Skill` tool and subagents.** Not available. Do the work yourself.
- **The scoped run** (Step 3 item 3). A run that the sandbox stops is not a failure: the output shows `EPERM`, `EACCES` on `listen` or `connect`, or `Operation not permitted` on a port. Do not fix the code for it. Write the file under `## Summary` as `sandbox: <file>`; the Claude test session runs it.
- **A "Test (one file)" row that is "not available yet".** Run no scoped run, and write that under `## Summary`.
- **"Test (full)".** Never run it: `check-slot.mjs` writes outside the worktree.
- **The step gate** (`workflow-complete-step.sh`). Do not run it: a pipeline run on `auto/<slug>` needs no step flags.

## Limits

These limits add to the limits of the skill.

- Never run `git add`, `git commit`, `git push`, `git restore`, `git checkout`, `git stash` or `git reset`.
- Never edit a file under `.claude/`, `.vscode/` or `.codex/`.
- Never edit the plan file.
- Never read or print secrets: no password, token, key or other secret from `.env` files, the shell environment or a database.
- On macOS, the sandbox makes each `git` command print lines such as `git: error: couldn't create cache file '/tmp/xcrun_db-…'`. These lines are harmless noise: when the normal output follows them, the command worked.
- Run shell commands bare: one command per call, no pipes, `&&`, redirection or heredocs.

## Last message

Only the result block, with no text before or after it:

```
## Result: done
## Summary
<the files changed, one line each; the checks run with their results; the deviations; each `sandbox: <file>` line>
## Steps
- Step 1: done — <title>
- Step 2: skipped — <reason>
## Open questions
none
## Lint
<the check-only lint result, or not available yet>
```

When you cannot do the plan (for example, the plan file is missing), write only `## Result: failed — <reason>`.
