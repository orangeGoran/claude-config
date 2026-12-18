---
name: pipeline-implement
description: The Implement step of a pipeline run, run on Codex. Follows the repo's Claude skill-2-implement with a few replacements for Codex (no report writes, no subagents, no Claude hooks, full access limited to the worktree and the test line folder). It implements one plan step by step with its unit tests and scoped runs, runs the check-only lint, and ends with one result block that the launcher reads (codex-step.mjs finish). The launcher runs it when the implement engine is codex.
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
- **The scoped run** (Step 3 item 3). Run the "Test (one file)" row of `AGENTS.md`, Commands, with the test files of the step (the test files the plan names for it, plus each unit test file in the folder of each file the step changed, as in Step 3 item 3 of skill-2-implement; `node .claude/scripts/check-slot.mjs one <files>`). A run that the machine stops is not a failure: the output shows `EPERM`, `EACCES` on `listen` or `connect`, or `Operation not permitted` on a port. Do not fix the code for it. Write the file under `## Summary` as `sandbox: <file>`; the Claude test session runs it.
- **A "Test (one file)" row that is "not available yet".** Run no scoped run, and write that under `## Summary`.
- **Test commands.** Run tests only through the "Test (one file)" row. Never run a test runner bare (`node --test`, `npm test`, `vitest`): every test run waits in the machine-wide test line.
- **A run that did not end.** When the "Test (one file)" row stopped before it ended (your own command limit, or a stop) and its output shows `[check-slot] in line:` with no `started after` line, the test did not run: never write a `- failed:` line for it. Write `sandbox: <file> — test line wait` under `## Summary`: the Claude test session runs it.
- **"Test (full)".** Never run it: the plans dashboard runs the full suite as a batch after the merge.
- **The "Test (one file)" row** runs `check-slot.mjs one`: it waits in the machine's test line and writes its ticket in `~/.cache/claude-check-slots/`. That write is the one write outside the worktree that is allowed (Limits). When the folder cannot be written, the row runs the command at once (`[check-slot] no line (pool: …)`); that is not a failure.
- **The step gate** (`workflow-complete-step.sh`). Do not run it: a pipeline run on `auto/<slug>` needs no step flags.

## Do the work

- **You MUST change files in this session.** A final message with no changed file is a failure: the launcher gives the step to Claude.
- **One unit at a time.** Split a big plan step into small units (one section, one function, one file part). Do one unit, run its scoped test, then the next unit.
- **Do not stop because of dependencies.** List what the unit uses, move or change those parts first, then the unit. An open question is only for a choice that the plan must make, not for work that is big.
- **Follow the pattern.** When a test blocks the pattern of the plan (for example a test that checks the keys of a context), update only that test's expected values. Never build a second path around the pattern.
- **Do not weaken a guard.** Never copy a shared helper and point a guard test at the copy. Never remove or relax an assertion to make a test pass.
- **After a text replacement over many files:** check that each file name in a changed line exists, and that lines that describe the old state are unchanged.
- **A move must also keep the runtime behaviour:**
  - A value that changes after load (`export let`) does not survive a copy (a generated object, a spread, a `const` that reads it once): export a getter function. A live ES re-export keeps the binding.
  - An object spread (`{ ...mod }`) drops getters and setters: check the source for `get` and `set` first.
  - Read a context value (`ctx.x`) inside the handler, not at module level.
  - A fallback for a missing export returns the same kind of value as the real export (a string, a Set, an object with its methods).
  - After the move, search for the old file paths and run the tests of each moved file.
- **Tests you know already.** Do not run the full suite to see where you are. Run the scoped tests of the files you change.

## Limits

These limits add to the limits of the skill.

- Never run `git add`, `git commit`, `git push`, `git restore`, `git checkout`, `git stash` or `git reset`.
- Never edit a file under `.claude/`, `.vscode/` or `.codex/`.
- Never edit a path that matches a `rules.protectedPaths` glob of `.claude/bootstrap.json`: the launcher refuses it.
- Never edit the plan file.
- Never read or print secrets: no password, token, key or other secret from `.env` files, the shell environment or a database.
- You run with full access, not in a sandbox. Work only inside the worktree (the current folder): never write, move or delete a file outside it. The one exception: `check-slot.mjs` writes its ticket in the test line folder `~/.cache/claude-check-slots/`; never write there yourself. The test rows make and remove their throwaway test folders in the system temp folder: these writes of the test processes are allowed. Keep the temp folder of your shell as it is: never set `TMPDIR` to a folder in the worktree.
- Stop a process only by its PID, and only a process that you started. Never use `pkill` or `killall`.
- Never write to the network: no `git push`, no `gh` command that writes, no upload. Read-only calls (a package registry, the AI call of the plan's AI output check) are allowed.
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
