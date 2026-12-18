---
name: pipeline-test
description: The Test step of a pipeline run, run on Codex. Follows the repo's Claude skill-3-test with a few replacements for Codex (no report writes, no subagents, no Claude hooks, full access limited to the worktree and the test line folder). It writes the missing unit tests of the plan, runs the scoped fix loop and the scoped gate, and ends with one result block that the launcher reads (codex-step.mjs finish). The launcher runs it when the test engine is codex and the plan has no browser test.
---

# Pipeline test (Codex)

Read `.claude/skills/skill-3-test/SKILL.md` and `.claude/skills/skill-auto-pipeline/unit-suite.md` and follow the test skill, with these replacements. The plan is the `Plan:` file of the call, and the base is its `Base:` branch.

## Replacements

- **Step 0.** Take the scope from the plan: its **Tests** section and the files of the branch (`git diff --name-only origin/<base>`).
- **The scoped gate.** Run `node .claude/scripts/suite-mark.mjs scope full --base origin/<base>` (it reads only git), then the "Test (one file)" row of `AGENTS.md`, Commands, with its files (`node .claude/scripts/check-slot.mjs one <files>`); each run of the fix loop uses the same row. Do not run `suite-mark.mjs check`, `start` or `record`: they write the report.
- **No scoped run.** `scope full` exits 1 or 2, or the "Test (one file)" row is "not available yet" → write only `## Result: failed — no scoped run (<reason>)`. The Claude test session takes the full-run path.
- **The step gate** (`workflow-complete-step.sh`). Do not run it.
- **End-to-end tests and "Test (end to end)".** Do not run them. List each end-to-end test file under `## Test runs` as `- sandbox: <file> — end-to-end`.
- **Step 2.5 (Browser test).** Never: the launcher keeps such plans on Claude.
- **Step 2b.1 (AI output).** Run it as the skill says, with the real AI. Put its table under `## Summary`. When the plan's AI output subsection says that the owner runs the check (an owner gate, for example "a headless run cannot call the AI"), do not run it and do not fail: write one line under `## Summary`, `- owner gate: AI output — <the reason from the plan>`, and continue with the scoped tests. When the plan expects the real AI and it cannot run (no key, the service is down), write only `## Result: failed — AI output (<reason>)`: the Claude test session reports it.
- **A port or permission failure.** The output shows `EPERM`, `EACCES` on `listen` or `connect`, or `Operation not permitted` on a port. It is not a failure of the code: do not fix it. Write `- sandbox: <file> — <marker>` under `## Test runs`.
- **Read the failures of a long run.** The output of the "Test (one file)" row can be too long for your tool output, and the middle is then cut. Read the failures at its end, never the whole output, and never run the row again only to read it. With more than 20 files, each failed part has the line `[check-slot] failing in part <i>/<n> (exit <code>):` before the `[check-slot] one: <n> shards, failed: …` line, then its failing lines: `test at <file>:<line>` and `✖ <test name>` (or `not ok`). With one part, the node:test summary `✖ failing tests:` is at the end. When you need more, search the output for `✖`, `not ok` or `test at`.
- **The sort rules of the test skill** (`skill-3-test` Step 2 and the Scoped gate of `unit-suite.md`): do not sort inside the fix loop; sort once, after it, as the next bullet says.
- **Tests still failing after the fix loop.** Do not write a `- failed:` line yet. Sort them like the Claude test skill (a failure in a file that the change did not touch is from the change until the base shows otherwise): run `node .claude/scripts/codex-step.mjs sort --worktree . --base origin/<base> --file <file> --file <file> …` with each test file that still fails. It runs each file that is not in the diff alone on the branch, and, when it fails again, alone in a temporary worktree of `origin/<base>`. Copy each line that it prints under `## Test runs`, word for word:
  - `- base failure: <file>:<line> — <test name>`: it fails alone on the branch and on `origin/<base>`, with the same tests. It is not from this change.
  - `- flaky: <file> — passed alone`: it failed in the gate and passed alone.
  - `- failed: <file> — <reason>`: a file of the change, a file that fails on the branch but not on `origin/<base>`, or one whose test names cannot be compared (no names on the branch, or none on the base).
  Only `- base failure:` and `- flaky:` lines → `## Result: done`, with the `- scoped:` line of the gate and its counts (its failures too). A `- failed:` line (the command exits 1) → `## Result: failed — tests failing`. That block keeps `## Summary`, `## Test runs` (with the `- scoped:` line of the gate) and `## Lint`, as a done block does: the Claude test session runs only its open files. The command exits 2 → write `- failed: <file> — sort exit 2: <its error line>` for each file, and `## Result: failed — tests failing`.
- **Test commands.** Run tests only through the "Test (one file)" row (`codex-step.mjs sort` runs it too). Never run a test runner bare (`node --test`, `npm test`, `vitest`): every test run waits in the machine-wide test line.
- **A run that did not end.** When the "Test (one file)" row stopped before it ended (your own command limit, or a stop) and its output shows `[check-slot] in line:` with no `started after` line, the test did not run: never write a `- failed:` line for it. Write `- sandbox: <file> — test line wait` under `## Test runs`: the Claude test session runs it.
- **"Test (full)".** Never run it: the plans dashboard runs the full suite as a batch after the merge.
- **The "Test (one file)" row** runs `check-slot.mjs one`: it waits in the machine's test line and writes its ticket in `~/.cache/claude-check-slots/`. That write is one of the two writes outside the worktree that are allowed (Limits). When the folder cannot be written, the row runs the command at once (`[check-slot] no line (pool: …)`); that is not a failure.
- **`run_in_background`.** Run the command and wait for it.
- **AskUserQuestion or "tell the owner".** Write only `## Result: failed — owner question (<one line>)`. The Claude test session asks it, so the question reaches **Needs decision**.
- **The `Skill` tool and subagents.** Not available. Do the work yourself.

## Do the work

- **Test each behaviour of the plan's Tests section.** Take a test file of the same kind in the repo as the pattern, and write tests of the same depth.
- **Test a function that is not exported through its public path.** Never skip it because it is not exported.
- **Do not weaken a guard.** Never copy a shared helper and point a guard test at the copy. Never remove or relax an assertion to make a test pass.
- **The `- scoped:` line is the run of all the scoped files of the gate,** not only the last file that you fixed. Run the gate again after the last fix.
- **Do not run the full suite to see where you are.** The plans dashboard runs it as a batch after the merge.

## Limits

These limits add to the limits of the skill.

- Never run `git add`, `git commit`, `git push`, `git restore`, `git checkout`, `git stash` or `git reset`.
- Never edit a file under `.claude/`, `.vscode/` or `.codex/`.
- Never edit a path that matches a `rules.protectedPaths` glob of `.claude/bootstrap.json`: the launcher refuses it.
- Never edit the plan file.
- Change production code only in the fix loop, as `skill-3-test` allows.
- Never read or print secrets: no password, token, key or other secret from `.env` files, the shell environment or a database.
- You run with full access, not in a sandbox. Work only inside the worktree (the current folder): never write, move or delete a file outside it. The two exceptions: `check-slot.mjs` writes its ticket in the test line folder `~/.cache/claude-check-slots/`, and `codex-step.mjs sort` makes a temporary worktree of the base in the temp folder and removes it; never write there, or make a worktree, yourself. The test rows make and remove their throwaway test folders in the system temp folder: these writes of the test processes are allowed. Keep the temp folder of your shell as it is: never set `TMPDIR` to a folder in the worktree.
- Stop a process only by its PID, and only a process that you started. Never use `pkill` or `killall`.
- Never write to the network: no `git push`, no `gh` command that writes, no upload. Read-only calls (a package registry, the AI call of the plan's AI output check) are allowed.
- Run shell commands bare: one command per call, no pipes, `&&`, redirection or heredocs.

## Last message

Only the result block, with no text before or after it:

```
## Result: done
## Summary
<the test files written or changed, one line each; the fixes of the fix loop>
## Test runs
- scoped: <k> test files, <counts>
## Lint
<the check-only lint result, or not available yet>
```

A `- sandbox:` or `- failed:` line under `## Test runs` sends the step back to Claude; write it whenever it is true. A `- base failure:` or `- flaky:` line of `codex-step.mjs sort` does not: the report lists it under Open items. A `## Result: done` block with no `- scoped:` line also sends the step back to Claude.
