---
name: test-review
description: Test review of a change, run on Codex. Follows the repo's Claude test-review skill and its test-reviewer agent with a few replacements for Codex (no subagents, no Claude hooks, a sandbox). It maps each behavior of the change to the test that proves it, runs revert checks, makes weak or missing tests stronger with --fix, and writes one report whose last section is a short summary for the PR. /skill-4-verify runs it with --test-review-engine=codex.
---

# Test review (Codex)

Read `.claude/skills/test-review/SKILL.md` and `.claude/agents/test-reviewer.md` and follow them, with these replacements. The arguments of the call (`--fix`, `--max-checks`, `--base`, `--plan`) are the arguments of that skill.

## Replacements

- **Step 1 (no Agent tool).** Do the reviewer's work yourself first, as a separate pass, with only the base ref, the plan path and the `--focus` text, as `.claude/agents/test-reviewer.md` says. Write its report under `## Reviewer report` before you read anything else of the change. Do not describe the fixes of the branch to yourself. The line "Never write a substitute review yourself" does not apply: this pass is the review. When you cannot finish the pass, write `Test review: OFF (<reason>)` as the summary line and stop.
- **NOT RUN first** (Step 2, before every other check of Step 2 and before the `--max-checks` choice). A check whose command starts with `not run:` or is the "Test (full)" row (also with a filter) is `NOT RUN (no Test (one file) row)` (or `NOT RUN (no Test (end to end) row)`, or `NOT RUN (full suite)`): no `find` check, no production-code check, no command check, no baseline, no revert edit, and it does not count against `--max-checks`. List it in the report table and under `Open for a human`. This holds also when the Claude files are older and do not name NOT RUN.
- **Baseline first** (Step 3). Add `--baseline` to the `revert-checks.mjs` call. The script checks the command first: a command that is not the test row, or not bare, is `INVALID (command)`, and the script does not run it (no baseline, no revert edit). Else the script runs each check's command once on the unchanged code before the revert edit. A failed baseline is `INVALID (sandbox: network)` (the output shows `EPERM`, `EACCES` on `listen` or `connect`, or `Operation not permitted` on a port) or `INVALID (sandbox: baseline failed)`, and the script does not apply the revert edit; its log is `<id>-baseline.log`. The "Test (one file)" row waits in the test line first (the call gives the line folder as a writable root). When a check's log still says `no line (pool: …)`, the test ran outside the line (for example the line folder did not exist yet, and the sandbox cannot make `~/.cache/claude-check-slots` itself): say so in the check's evidence.
- **A run that did not end.** When the `revert-checks.mjs` call stopped before its last line (`revert-checks: <k> killed, …`), for example at your own command limit: the checks with a result line have a result; each other check is `INVALID (sandbox: test line wait)` when its log shows `[check-slot] in line:` with no `started after` line, else `INVALID (sandbox: stopped)`, never a proof. When the report still has a `## Revert check in progress` section, do the crash recovery of Step 0 first.
- **Step 4 (`--fix`).** A new or stronger test that fails against the unchanged code is a `POSSIBLE PRODUCTION BUG` only when its failure is an assertion. A failure with the sandbox markers above is `INVALID (sandbox: network)` in the summary. Run a new or stronger test only with the "Test (one file)" row (or "Test (end to end)" for an end-to-end test). When that row is "not available yet", do not run it, never with "Test (full)": the test is not verified; list it under `## Fixes` as `not run (no Test (one file) row)` (or `not run (no Test (end to end) row)`) and under `Open for a human`. This holds also when the Claude files are older.
- **"Run Bash in this session, never in a subagent".** Run every command yourself.
- **`run_in_background`.** Run the command and wait for it (also the `revert-checks.mjs` call).
- **AskUserQuestion or "tell the owner".** Write the question under `Open for a human` in the summary.
- **The `Skill` tool.** Not available; there is no other skill call in this skill.

## Limits

These limits add to the limits of the skill.

- Never run `git add`, `git commit`, `git push`, `git restore`, `git checkout`, `git stash` or `git reset`.
- Never edit a file under `.claude/`, `.vscode/` or `.codex/`.
- Never edit a path that matches a `rules.protectedPaths` glob of `.claude/bootstrap.json`: the verify step refuses it.
- Never edit production code. Only `.claude/scripts/revert-checks.mjs` makes and undoes the revert edits (and the crash recovery of Step 0).
- Never read or print secrets: no password, token, key or other secret from `.env` files, the shell environment or a database.
- On macOS, the sandbox makes each `git` command print lines such as `git: error: couldn't create cache file '/tmp/xcrun_db-…'`. These lines are harmless noise: when the normal output follows them, the command worked.
- Run shell commands bare: one command per call, no pipes, `&&`, redirection or heredocs.
- Run tests only through the test rows of AGENTS.md, Commands (`check-slot.mjs`); never a bare test runner.

## Last message

The report path, then the three lines of `## Summary for the PR`.
