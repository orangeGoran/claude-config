---
name: pipeline-test
description: The Test step of a pipeline run, run on Codex. Follows the repo's Claude skill-3-test with a few replacements for Codex (no report writes, no subagents, no Claude hooks, full access limited to the worktree and the test line folder). It writes the missing unit tests of the plan and runs them in the fix loop; the launcher runs the scoped gate after it (codex-step.mjs gate), and it ends with one result block that the launcher reads (codex-step.mjs finish). The launcher runs it when the test engine is codex and the plan has no browser test.
---

# Pipeline test (Codex)

Read `.claude/skills/skill-3-test/SKILL.md` and `.claude/skills/skill-auto-pipeline/unit-suite.md` and follow the test skill, with these replacements. The plan is the `Plan:` file of the call, and the base is its `Base:` branch.

## Replacements

- **Step 0.** Take the scope from the plan: its **Tests** section and the files of the branch (`git diff --name-only origin/<base>`).
- **The scoped gate.** Run the "Test (one file)" row of `AGENTS.md`, Commands (`node .claude/scripts/check-slot.mjs one <files>`), only with the test files that you wrote or changed and the test files that the plan's Tests section names, also in each run of the fix loop. Do not run `suite-mark.mjs scope` and do not run the scoped list. The launcher runs the scoped gate after the session (`codex-step.mjs gate`): it adds the `- scoped:` line and the sort lines to your block. Do not run `suite-mark.mjs check`, `start` or `record`: they write the report.
- **No scoped run.** The "Test (one file)" row is "not available yet" → write only `## Result: failed — no scoped run (<reason>)`. The Claude test session takes the full-run path.
- **The step gate** (`workflow-complete-step.sh`). Do not run it.
- **End-to-end tests and "Test (end to end)".** Do not run them. List each end-to-end test file under `## Test runs` as `- sandbox: <file> — end-to-end`. The launcher's gate runs it after the session, outside the sandbox.
- **Step 2.5 (Browser test).** Never: the launcher keeps such plans on Claude.
- **Step 2b.1 (AI output).** Run it as the skill says, with the real AI. Put its table under `## Summary`. When the plan's AI output subsection says that the owner runs the check (an owner gate, for example "a headless run cannot call the AI"), do not run it and do not fail: write one line under `## Summary`, `- owner gate: AI output — <the reason from the plan>`, and continue with the tests. When the plan expects the real AI and it cannot run (no key, the service is down), write only `## Result: failed — AI output (<reason>)`: the Claude test session reports it.
- **A port or permission failure.** The output shows `EPERM`, `EACCES` on `listen` or `connect`, or `Operation not permitted` on a port. It is not a failure of the code: do not fix it. Write `- sandbox: <file> — <marker>` under `## Test runs`.
- **Read the failures of a long run.** The output of the "Test (one file)" row can be too long for your tool output, and the middle is then cut. Read the failures at its end, never the whole output, and never run the row again only to read it. With more than 20 files, each failed part has the line `[check-slot] failing in part <i>/<n> (exit <code>):` before the `[check-slot] one: <n> shards, failed: …` line, then its failing lines: `test at <file>:<line>` and `✖ <test name>` (or `not ok`). With one part, the node:test summary `✖ failing tests:` is at the end. When you need more, search the output for `✖`, `not ok` or `test at`.
- **The sort rules of the test skill** (`skill-3-test` Step 2 and the Scoped gate of `unit-suite.md`): do not sort. The launcher's gate sorts the failures of the scoped run after the session.
- **Tests still failing after the fix loop.** A file of yours that still fails → `- failed: <file> — in the change` under `## Test runs`, and `## Result: failed — tests failing`. That block keeps `## Summary`, `## Test runs` and `## Lint`, as a done block does. The launcher's gate runs the file again outside the sandbox: when it passes there, the step is done; when it still fails, the Claude test session gets only the open files.
- **Test commands.** Run tests only through the "Test (one file)" row. Never run a test runner bare (`node --test`, `npm test`, `vitest`): every test run waits in the machine-wide test line.
- **A run that did not end.** When the "Test (one file)" row stopped before it ended (your own command limit, or a stop) and its output shows `[check-slot] in line:` with no `started after` line, the test did not run: never write a `- failed:` line for it. Write `- sandbox: <file> — test line wait` under `## Test runs`: the Claude test session runs it.
- **"Test (full)".** Never run it: the plans dashboard runs the full suite as a batch after the merge.
- **The "Test (one file)" row** runs `check-slot.mjs one`: it waits in the machine's test line and writes its ticket in `~/.cache/claude-check-slots/`. That write is the one write outside the worktree that is allowed (Limits). When the folder cannot be written, the row runs the command at once (`[check-slot] no line (pool: …)`); that is not a failure.
- **`run_in_background`.** Run the command and wait for it.
- **AskUserQuestion or "tell the owner".** Write only `## Result: failed — owner question (<one line>)`. The Claude test session asks it, so the question reaches **Needs decision**.
- **The `Skill` tool and subagents.** Not available. Do the work yourself.

## Do the work

- **Test each behaviour of the plan's Tests section.** Take a test file of the same kind in the repo as the pattern, and write tests of the same depth.
- **Test a function that is not exported through its public path.** Never skip it because it is not exported.
- **Do not weaken a guard.** Never copy a shared helper and point a guard test at the copy. Never remove or relax an assertion to make a test pass.
- **Do not run the full suite to see where you are.** The plans dashboard runs it as a batch after the merge.

## Limits

These limits add to the limits of the skill.

- Never run `git add`, `git commit`, `git push`, `git restore`, `git checkout`, `git stash` or `git reset`.
- Never edit a file under `.claude/`, `.vscode/` or `.codex/`.
- Never edit a path that matches a `rules.protectedPaths` glob of `.claude/bootstrap.json`: the launcher refuses it.
- Never edit the plan file.
- Change production code only in the fix loop, as `skill-3-test` allows.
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
<the test files written or changed, one line each; the fixes of the fix loop>
## Test runs
- plan tests: <k> test files, <counts>
## Lint
<the check-only lint result, or not available yet>
```

Write a `- sandbox:` or `- failed:` line under `## Test runs` whenever it is true, with the repo path of the test file first. After the session, the launcher's gate (`codex-step.mjs gate`) runs each such file once outside the sandbox (an end-to-end file with "Test (end to end)", any other file with "Test (one file)"): a file that passes becomes a `- gate passed:` line; a file that still fails, or a line that names no file, sends the step back to Claude, which runs only those files. A `## Result: done` block with no `- plan tests:` line is still done: the launcher's gate (`codex-step.mjs gate`) adds the `- scoped:` line and the sort lines (`- base failure:`, `- flaky:` or `- failed:`) after the session. A `- base failure:` or `- flaky:` line of the gate does not send the step back: the report lists it under Open items.
