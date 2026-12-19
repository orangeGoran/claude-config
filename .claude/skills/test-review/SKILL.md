---
name: test-review
description: Independent review of the TESTS of a change. Dispatches the read-only test-reviewer agent (it never sees the author's reasoning) to map every behavior to the test that proves it, then runs revert checks in one script call (revert-checks.mjs) — undo one behavior in production code, run its test, put the code back byte for byte — to prove that each test fails without the fix. With --fix, it makes weak or missing tests stronger and checks them again. Writes one report whose last section is a short summary for the PR. Use after /skill-4-verify, inside /skill-auto-pipeline, or on any branch when asked to "review the tests" or "do the tests prove anything".
argument-hint: "[--base <ref>] [--plan <file>] [--out <report path>] [--fix] [--max-checks <n>] [--focus \"<behaviors>\"]"
---

Test review: $ARGUMENTS

## Hard rules — read first

- **Never** run `git restore`, `git checkout -- <file>`, `git stash` or `git reset` to undo a revert check. The worktree can hold the whole change **uncommitted**, and each of these commands deletes it. The script puts each file back itself; the crash recovery (Step 0) undoes a check only with the reverse Edit and a hash compare.
- Never edit production code. The revert edits are made and undone only by `.claude/scripts/revert-checks.mjs` (Step 3), and by the crash recovery (Step 0).
- Run shell commands bare: one command per call, no pipes, `&&`, redirection or heredocs. Headless pipeline runs auto-deny compound commands.
- Run Bash in this session, never in a subagent. Subagents do not get the run's Bash permissions.
- Commands come from the repo: `AGENTS.md`, section **Commands**, and the scripts in `package.json`. If a command is missing, write "not available yet". Never invent a command.

## Step 0 — Arguments and crash recovery

- `--base` (default `main`), `--plan` (optional), `--fix` (default off), `--max-checks` (default 10).
- `--focus "<text>"` (optional): the behaviors to review, for example the ones that a follow-up fix changed. Give it to the reviewer word for word. The reviewer then reviews only those.
- `--out` default: `.plans/.test-review/<branch-with-slashes-as-dashes>.md`. Run `mkdir -p .plans/.test-review` when you use the default.
- **Crash recovery:** if the report file exists and has a `## Revert check in progress` section, an earlier run stopped while a revert check was applied. Undo it first: Edit `replace` → `find` in that file, run `git hash-object <file>`, and compare the result with the recorded hash. Equal → delete the section and continue. Not equal → **stop**, show the section, and tell the owner to examine the file by hand. Never guess.

## Step 1 — Dispatch the reviewer

Dispatch the `test-reviewer` agent (Agent tool, `subagent_type: "test-reviewer"`). The briefing has **only** these items: the base ref, the plan path (if any), the `--focus` text (if any), and "Follow your instructions and return your report." Do not describe the change, the bugs you fixed, or what you think the tests cover. The reviewer must not know the author's story.

Save its reply word for word in the report, under `## Reviewer report`. If the agent fails or returns nothing, try again once. A second failure → write `Test review: OFF (<reason>)` as the summary line (Step 5) and stop. Never write a substitute review yourself.

## Step 2 — Check the reviewer's claims

For each revert check, before you run it:

- First the command. When `command` starts with `not run:`, or is the "Test (full)" row (also with a filter), do not check, apply or run the check: its result is `NOT RUN (no Test (one file) row)` (or `NOT RUN (no Test (end to end) row)`, or `NOT RUN (full suite)`). The checks below do not apply to it.
- Grep the file: `find` must occur **exactly once**. If not, skip the check as `INVALID (find not unique)`.
- Make sure that `file` is production code from the diff. These paths are not production code: a test file (`*.spec.*`, `*.test.*`, `*.e2e-spec.*`, a file under a test folder such as `test/`, `tests/` or `__tests__/`), a test helper, a fixture or seed file, a snapshot, a migration (a file in the migrations folder) and a generated file. If `file` is one of them, skip the check as `INVALID (not production code)`.

Keep the first `--max-checks` valid checks. At most 3 of the kept checks may use a slow end-to-end test. A NOT RUN check is not a valid check: it does not count against `--max-checks`, and the report lists it.

## Step 3 — Run the revert checks

Run all checks with one call of `.claude/scripts/revert-checks.mjs`. The script applies each revert edit, runs its test, puts the file back byte for byte (the saved bytes, then a `git hash-object` compare), and classifies the result. Do not apply a revert edit yourself.

1. Write the valid checks that have a test row (not the NOT RUN ones) to `<report without .md>-checks.json` with the Write tool, in this form: `[{"id": "R1", "file": "<file>", "find": "<find>", "replace": "<replace>", "command": "<command>"}]`. `command` is the check's command exactly as given: the "Test (one file)" or "Test (end to end)" row (`node .claude/scripts/check-slot.mjs one <file>` or `... e2e`).
2. Run `node .claude/scripts/revert-checks.mjs --checks <checks .json> --report <report>` in the background (Bash `run_in_background: true`, `timeout: 7200000`), and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>` (exit 124: run the same wait again).
3. Read one line per check: `<id> <result> · exit <code> · log <path>`. The results:
   - **KILLED** — at least one test failed on an assertion. The test proves the behavior.
   - **SURVIVED** — every test passed. The test does not prove the behavior.
   - **INVALID (<reason>)** — the check did not run (`find not unique`, `command`, `file not found`, ...), or the test did not load or run (`did not load: SyntaxError`, `0 tests ran`, ...). This proves nothing either way.
   When a KILLED result looks wrong (for example a crash and not an assertion), read its log and write `INVALID (<reason>)` in the report.
4. Exit 3: a file did not come back byte for byte. **Stop the whole skill** and report. The script keeps the `## Revert check in progress` section in the report, so that the crash recovery (Step 0) can find it. Exit 2: the call was wrong; fix the checks file and run it again.

## Step 4 — Fix (only with `--fix`)

At most 2 rounds. For each MISSING behavior, each WEAK test and each SURVIVED check:

1. Write the test, or make it stronger. Follow the pattern of the tests next to it and the nested `AGENTS.md` of the test folder, if there is one.
2. Run it against the unchanged code. It must pass. Run it with the "Test (one file)" row, or the "Test (end to end)" row for an end-to-end test: start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first. When that row is "not available yet", do not run it, never with "Test (full)": the test is not verified. List it under `## Fixes` as `not run (no Test (one file) row)` (or `not run (no Test (end to end) row)`), and add it to `Open for a human`. **If a new or stronger test fails against the real code, do not change the production code and do not make the test weaker.** Record it as `POSSIBLE PRODUCTION BUG` with the failure output. A person must decide about it.
3. Run the matching revert checks again (Step 3, one call with a checks file of only those checks), when they exist. Each must now be KILLED. A NOT RUN check stays NOT RUN: do not run it again.

At the end, lint and format **only the changed test files**: give their paths to the lint and format commands, one command per call (for example the per-file commands of the post-edit lint hook, when the repo has one). Never run a whole-repo command with `--fix` here: it changes files outside this review. When the repo has no per-file form, run the check-only form and fix the reported lines by hand. Judge by the exit code and the error count, not by the last lines of the output.

## Step 5 — Report

Write the report at `--out`, with these sections in this order:

1. `## Revert checks` — a table: id, behavior, file, command, result (KILLED / SURVIVED / INVALID / NOT RUN and the reason), and after `--fix`, the result of the second run.
2. `## Fixes` (only with `--fix`) — the tests added or changed, as file:line.
3. `## Reviewer report` — word for word, from Step 1.
4. `## Summary for the PR` — always the last section, always this shape:

```
Test review: <N> behaviors — <c> covered, <w> weak, <m> missing.
Revert checks: <k> killed, <s> survived, <i> invalid.
Open for a human: <none | one line per item: SURVIVED or MISSING not fixed, POSSIBLE PRODUCTION BUG, NOT RUN (the check ids and the reason), a new test not run (its file and the reason)>
```

Keep the heading `## Summary for the PR` exactly as written: `/skill-4-verify`, `/skill-5-ship`, `/skill-auto-pipeline` and `/decision-sheet` find the section by this heading.

Then tell the owner, in 3–5 lines: the summary, the report path, and the open items that need a decision (if any). In an interactive run without `--fix`, end with: "Run `/test-review --fix` to make the weak and missing tests stronger."
