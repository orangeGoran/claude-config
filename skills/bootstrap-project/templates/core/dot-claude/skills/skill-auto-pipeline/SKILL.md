---
name: skill-auto-pipeline
@@IF MOD_DECISION_SHEET@@
description: Unattended pipeline runner. Runs /skill-2-implement → /skill-3-test → /skill-4-verify (/code-review loop + rule audit) → plan to done/ (and in "to PR" mode the decision sheet) → one commit for the whole plan → optionally /skill-5-ship to a draft PR and /skill-6-finish, for one plan inside a dedicated auto/* worktree, and keeps a status report. Launched headlessly by .claude/scripts/auto-pipeline.sh — not for interactive use.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
description: Unattended pipeline runner. Runs /skill-2-implement → /skill-3-test → /skill-4-verify (/code-review loop + rule audit) → plan to done/ → one commit for the whole plan → optionally /skill-5-ship to a draft PR, for one plan inside a dedicated auto/* worktree, and keeps a status report. Launched headlessly by .claude/scripts/auto-pipeline.sh — not for interactive use.
@@END@@
disable-model-invocation: true
argument-hint: "<plan-file> --report=<abs-path> --stop-after=verify|commit|pr [--base=<branch>] [--related=<abs-path>] [--resume] [--fresh-sessions[=all]] [--start-at=test|verify|document|finish] [--handoff=<abs-path>] [--suite-result=<abs-path>]"
---

Run the unattended pipeline for: $ARGUMENTS

## Operating context — read first

You run **unattended** (headless `claude -p`, nobody watching) inside a dedicated **git worktree** on a branch `auto/<slug>`, created from `origin/<base>` by `.claude/scripts/auto-pipeline.sh`. `<base>` is `--base` (default `@@BASE_BRANCH@@`). Other runs may work in sibling worktrees. Never touch anything outside this worktree, except the report files in the main repo's `.plans/auto-runs/` and the GitHub issues of item 7.5.

**Authorization (owner-granted, this skill only):** you may `git add` and `git commit` on the current `auto/*` branch, in the **Commit** phase only. This is an exception to the global "never commit" rule.
@@IF MOD_DECISION_SHEET@@
In `--stop-after=pr` mode you may also `git add` and `git commit` in item 7.6 (the fix commit, the merge commit and the checks commit of `/skill-6-finish`, and one fix commit of the Final run).
@@END@@

**One commit per plan.** Phases 1–3 commit nothing: their work stays uncommitted in the worktree, and a resumed run finds it there. The Commit phase makes the one commit for the whole plan. `/skill-5-ship` adds no commit of its own, except the merge commit when `<base>` moved and one fix commit of the Final run (`## Unit-suite runs`).
@@IF MOD_DECISION_SHEET@@
After the PR opened, item 7.6 can add one fix commit, one merge commit and one checks commit, and one fix commit of the Final run; the squash merge keeps one commit on the base.
@@END@@

**Hard rules:**

- **Never** `git push`, `gh pr create` or another network write — except in `--stop-after=pr`, where `/skill-5-ship` pushes the current `auto/*` branch (never `--force`) and opens a **draft** PR, and, after the PR exists, the writes of item 7.5 (`gh label create`, `gh issue create`, and `gh pr edit` of the defects section), to `self` and the `--related` repos only. The owner granted this by choosing the "to PR" mode.
@@IF MOD_DECISION_SHEET@@
  In `--stop-after=pr` mode, item 7.5 and item 7.6 may also run `gh issue comment`, `gh issue edit --add-assignee`, `gh project item-add`, `gh project item-edit`, `gh pr edit` and `git push origin auto/<slug>`.
@@END@@
- **Never** switch branches, touch `<base>` or `@@PROD_BRANCH@@`, or change other worktrees.
- **Never** use AskUserQuestion. Nobody can answer it.
- **Never end your turn between two phases.** Continue until the run reaches the stop point of its mode (`--stop-after`) or a stop state (`FAILED`, `BLOCKED`, `NEEDS DECISION`). When a phase ends, update the report and start the next phase in the same turn. A turn that ends early stops the run silently: nobody is there to say "continue". Only exception: the cuts of **Fresh sessions** (also the suite cut).
- **Never** delete or reset anything on failure. Leave the worktree as it is.
- **Never** edit files under `.claude/`, `.vscode/` or `~/.claude/`. A headless run cannot write there (Claude Code protects these folders). If the plan needs such a file, do the other steps and list the file under Open items for the owner.

**Run commands bare.** Allow rules match command prefixes. `git status` is allowed, but `git status && git log` or `<test command> 2>&1 | tail` is auto-denied headless. Run one bare command per call, with no pipes, `&&`, redirection or heredocs. A denied command is not a missing tool: write the exact command in the diagnosis.

**Background helpers.** The session ends when no background work is left. A helper that is not running any more can end the run silently, with the status still `RUNNING`.

- Before you start a helper, check that its prompt has no unfilled placeholder (for example `<...>`, `TODO`, `FILES_PLACEHOLDER`, an empty list). Fill each one, or do not start the helper.
- If a helper finished without doing its job, start a new one with corrected instructions, or do the work yourself. Never send a `SendMessage` correction to a helper that has finished, and do not wait for it to "resume".
- Before you end a turn to wait for helpers, name each helper you wait for. Wait only for a helper whose "finished" notice has not arrived.

**Owner decisions.** (1) Do what the plan says. (2) If the plan is silent and the choice is minor and conventional, follow the codebase and record the choice in the Timeline. (3) If the choice is significant (behavior, schema, an open decision in `@@PARENT_PLAN@@`, anything an external spec should define), do not guess: `/skill-2-implement` writes the question down and skips the dependent steps. See "Needs decision" below.
@@IF MOD_DECISION_SHEET@@

**Decision policy.** `.claude/decision-policy.md` holds the owner's standing answers per kind of decision. A question of a "Decided by policy" kind does not stop the run: "Needs decision" below applies the policy first. Only a question of a "Needs you" kind stops it (in `--stop-after=pr` mode, only one from the Implement phase: see "Needs decision", item 1). Rule (3) above still holds through the policy: a behavior or product question is decided only by a policy row; an open decision of `@@PARENT_PLAN@@` or a value that an external spec must define, when the plan does not answer it, is the Needs you kind `open decision`.
@@END@@

## Step 0 — Parse arguments and preflight

From `$ARGUMENTS` take the plan filename, `--report=<path>`, `--stop-after=verify|commit|pr`, the optional `--base=<branch>`, the optional `--related=<path>`, the optional `--resume`, and the optional `--fresh-sessions` or `--fresh-sessions=all`, `--start-at=test|verify|document|finish`, `--handoff=<path>` and `--suite-result=<path>` (see **Fresh sessions** below; a run without them behaves as written here). When `--related` is given, read that file (JSON: `self`, the run's own GitHub repo, and `related[]`, each with `repo`, `project` and `short`): these are the other repos of the project's group (see "Defects in other repos").

Preflight (on failure: status `FAILED: preflight` with the reason, then end):

- `git branch --show-current` starts with `auto/`.
- `git status --porcelain` is empty — fresh runs only, skipped with `--resume` and with `--start-at` (the tree holds the run's uncommitted work).
- The plan file exists in `.plans/`, and the report file exists.
@@IF HAS_SERVICES@@
- **Services.** The run needs these local services. Check each one with its bare command:
@@SERVICES_CHECKS@@
   One is down → status `BLOCKED: start <name>, then resume` instead of `FAILED`. Do not start it yourself.
@@END@@
- **Submodules.** A new worktree does not initialize its submodules, and a command that writes into an empty submodule folder leaves stray files. When the worktree has a `.gitmodules` file, read the `path = …` lines and run `ls <path>` for each one (headless runs deny `git submodule status`). A folder that is empty or missing → run `git submodule update --init`, then check it again. When stray files block the update, list them under `## Diagnosis` and set status `BLOCKED: submodule <path> is not initialized`. Never delete the stray files yourself.
- Set the report status to `RUNNING` and add a Timeline entry.

**Resume:** read the report's Status and Timeline, `git status` and `git diff` (the work of finished phases is uncommitted until the Commit phase). Continue from the first incomplete phase. Do not redo completed phases. Add a Timeline entry that says where you resumed and why the earlier session stopped. With `--handoff`, read the handoff file first, then the report. Take `git diff --stat` and the state of the findings from the tree and the report, not from the handoff file: a session can change code and stop before it rewrites the file. `--suite-result` means a resume: apply these rules, then see **Fresh sessions**.
@@IF MOD_DECISION_SHEET@@
Without a `PR: <url>` line, in "to PR" mode, a resumed run that has its commit runs item 5.2 (Which case → After the commit, unless the sheet is done) before it ships.
A resumed run that has a `PR: <url>` line skips item 5.2 and item 7 (Ship): it does item 7.5 (which sets `RUNNING`), then item 7.6 (`/skill-6-finish` skips its done parts).
@@IF HAS_BOARD@@
The ship writes the `PR: <url>` line before its Step 6.5 (Board status). So before item 7.5, such a resume does `skill-5-ship` Step 6.5 again when the Timeline has no line of it after the `PR: <url>` line (it only sets a Status, so a second pass changes nothing).
@@END@@
@@END@@

## Fresh sessions

Each step starts in a fresh session that reads the handoff file, not in one long session. The launcher passes `--fresh-sessions=all` (every step, and the full unit suite runs between two sessions), or `--fresh-sessions` with `AUTO_PIPELINE_FRESH_SESSIONS=3` (only cuts (a) and (b): verify and ship start fresh, the suite runs in the session); the owner turns both off with `AUTO_PIPELINE_FRESH_SESSIONS=0`. The launcher starts the next session itself, and a cut comes only after a phase that ran in this session (a session that starts at `TESTED` or `VERIFIED`, for example a resume after the launcher died between two sessions, first runs the next phase and does not cut before it):

@@IF MOD_DECISION_SHEET@@
- (0) With `--fresh-sessions=all` only: after the Implement phase (status `IMPLEMENTED`), when no question is left for **Needs decision** item 2 (after its item 1, the policy): write the handoff file (below), write the Timeline line `handoff: written; Test starts in a new session`, and end the session.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
- (0) With `--fresh-sessions=all` only: after the Implement phase (status `IMPLEMENTED`), when `/skill-2-implement` reported no open question: write the handoff file (below), write the Timeline line `handoff: written; Test starts in a new session`, and end the session.
@@END@@
- (a) After the Test phase (status `TESTED`), when the run goes on to Verify: write the handoff file (below), write the Timeline line `handoff: written; Verify starts in a new session`, and end the session.
- (b) In `--stop-after=commit` or `pr`, after the Verify phase (status `VERIFIED`): rewrite the handoff file, write the Timeline line `handoff: written; Document starts in a new session`, and end the session.
- (c) In `--stop-after=verify`, after the Verify phase: rewrite the handoff file before the "Take over" text (no cut), so a later resume in "to PR" mode reads the Verify findings.
@@IF MOD_DECISION_SHEET@@
- (d) With `--fresh-sessions=all` only, in `--stop-after=pr`, after item 7 reached `PR OPEN`: rewrite the handoff file (add the PR URL), write the Timeline line `handoff: written; Finish starts in a new session`, and end the session. Items 7.5, 7.6 and 8 run in the next session.
@@END@@
- (e) With `--fresh-sessions=all` only: the **Suite cut** of `## Unit-suite runs`. The launcher runs the suite, and the next session starts with `--start-at=<phase> --handoff=<file> --suite-result=<file>`. It follows the Resume rules (the preflight sets `RUNNING`, so take the finished phases from the Timeline, not from the status) and goes straight to the Final run of its mode, from item 1 (`check full` exits 0 after a green suite): in `--stop-after=verify`, to the section **If `--stop-after=verify`** (the Verify phase is done: do not run it again); in `--stop-after=commit`, to item 6 (Commit) (the Document phase is done: the plan is in `.plans/done/`; do not run item 4 again);
@@IF MOD_DECISION_SHEET@@
  in `--stop-after=pr`, to item 5.2 (Which case), which finds the commit and `decision sheet: done` and goes to item 7 (Ship), whose Step 3 runs the Final run.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
  in `--stop-after=pr`, to item 7 (Ship) (the commit is done: `git log --format=%s <base>..HEAD` lists it), whose Step 3 runs the Final run.
@@END@@
- A session with plain `--fresh-sessions` writes no cut (0), (d) or (e) line: it cuts as (a) and (b) say.
@@IF MOD_DECISION_SHEET@@
- A stop state (`FAILED`, `BLOCKED`, `NEEDS DECISION`) is no cut: it ends the run as written in this skill. Write the Timeline lines exactly as above: the launcher and the dashboard read `Test starts`, `Verify starts`, `Document starts`, `Finish starts` and `suite full runs between sessions; then <phase> continues`.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
- A stop state (`FAILED`, `BLOCKED`, `NEEDS DECISION`) is no cut: it ends the run as written in this skill. Write the Timeline lines exactly as above: the launcher and the dashboard read `Test starts`, `Verify starts`, `Document starts` and `suite full runs between sessions; then <phase> continues`.
@@END@@
- When the handoff file and the report differ, the report wins.
- A session can also compact itself inside a phase (the launcher sets the window, default 200k). After it, the `SessionStart` hook adds the plan, the report, the status, the last Timeline lines, the `Step` lines and the handoff file: read them, git status and the skill of the current phase, and continue that phase. A compaction is no cut: write no handoff line for it.
- An open owner question of the Implement phase in the handoff file counts as reported by `/skill-2-implement` (**Needs decision**): the Verify session applies that section after the Verify phase, so it sets `NEEDS DECISION`, not cut (b), when a question is left.
- `--start-at=test` skips the Implement phase; `--start-at=verify` skips the Implement and Test phases; `--start-at=document` skips Implement, Test and Verify.
@@IF MOD_DECISION_SHEET@@
  `--start-at=finish` skips items 1–7 and starts at item 7.5, as a resume with a `PR: <url>` line.
@@END@@
  Each needs `--handoff=<file>`: read the handoff file and the plan first, then run from that phase. Do not run a skipped phase again; its results are in the handoff file and the report. With `--suite-result`, the entry point of (e) wins over "run from that phase".
- **The handoff file** is `<report dir>/<slug>-handoff.md`. Read each field from disk, never from memory: the plan path, the branch, the base commit (`git merge-base HEAD origin/<base>`), `git diff --stat`, each test command with its result and its suite mark (`node .claude/scripts/suite-mark.mjs check <suite> --report <report>`), the review findings so far with their status (fixed, deferred or rejected, with the reason), the decisions taken (a `## Decisions` section, one line each), the open owner questions (each exactly as written), and the browser-retest scope. At a suite cut only, add the line `- **Suite gate**: <gate>`. Write it with the Write tool; each rewrite replaces the whole file.

## Report protocol

The report is the owner's window into this run. The plans dashboard reads it. After the last session of the run, the launcher compacts it, and the owner's follow-ups start from a summary. The report must hold everything a follow-up needs: every finding with its number, every open question exactly as written, the checks with their results, and the paths of the evidence files.

- After each phase: update the `## Status:` line and add one Timeline entry (`- HH:MM:SS — <one line>`).
- Statuses: `RUNNING` → `IMPLEMENTED` → `TESTED` → `VERIFIED` (→ `VERIFIED — AWAITING REVIEW` in verify mode) → `DOCUMENTED` → `COMMITTED — READY TO PUSH` (commit mode) or `PR OPEN — <url>` (pr mode). Stop states: `FAILED: <phase>`, `BLOCKED: <reason>`, `NEEDS DECISION — <n> questions`.
@@IF MOD_DECISION_SHEET@@
- In pr mode the status goes `PR OPEN` → `RUNNING` (items 7.5 and 7.6) → `PR OPEN` again.
@@END@@
- Use no other status words. The dashboard reads `REVIEWED`, `VERIFIED`, `COMMITTED` and `PR OPEN` as "needs you". A status such as "TESTS REVIEWED" shows a running run as finished.
- Never edit the `- **Mode**:`, `- **Outcome**:` or `- **Link**:` lines. The launcher owns them.
- On `FAILED` or `BLOCKED`: add `## Diagnosis` — what failed, evidence (output excerpt, file:line), what you tried, a suggested next step.

## Unit-suite runs

The full unit suite ("Test (full)") runs once per run, at the end, on the final tree: the **Final run**. In "to PR" mode it is in `/skill-5-ship` Step 3, after the merge of the base and before the push; in "stop at verify" mode it is at the end of the Verify phase; in "full" (commit) mode it is right before the commit (item 6). The steps before it run only the **Scoped gate**. These rules apply unattended with `--report`. A "Test (full)" row that is "not available yet" is skipped with that reason, as today. `<gate>` is the Timeline prefix that the caller names.

@@IF MOD_DECISION_SHEET@@
- **Scoped gate** (the test step, the regression gate, the decision-sheet test gate, finish Part 1):
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
- **Scoped gate** (the test step, the regression gate):
@@END@@
  1. Run `node .claude/scripts/suite-mark.mjs check full --report <report>`. Exit 0 → no run; Timeline `<gate>: skipped — <its output>`.
  2. Else run the scope command, and write the Timeline line `<gate>: scope full exit <code> — <first line>`:
@@IF HAS_VERSION_BUMP@@
     `node .claude/scripts/suite-mark.mjs scope full --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@`
@@END@@
@@IFNOT HAS_VERSION_BUMP@@
     `node .claude/scripts/suite-mark.mjs scope full --base origin/<base>`
@@END@@
     Its line 2 names the paths of the change with no test: they get no run here, and the Timeline line of the gate ends with `; no test: <list> (the final run covers them)` when the list is not `none`. Exit 0 with 0 test files → no run; Timeline `<gate>: no scoped tests — <line 1>; no test: <list> (the final run covers them)`. Exit 0 and "Test (one file)" available → run "Test (one file)" with the printed test files: all of them in place of the row's file placeholder in one call when the row ends with that placeholder (for example `pnpm exec jest <file>`), else one call per file. Read the file list or the file count in the output: when fewer files ran than were given, run one call per file. All pass → Timeline `<gate>: scoped — <k> test files, <counts>`; a scoped run records no mark. A failure counts toward the failure budget; after a fix, the gate runs again from item 1.
  3. Exit 1 or 2 of `scope full`, or "Test (one file)" "not available yet" → the full run of the **Final run** below, with the same `<gate>`.
- **Final run** (`<gate>` = `final unit-suite run`, unless the caller names another):
  1. Run `node .claude/scripts/suite-mark.mjs check full --report <report>`. Exit 0 → no run; Timeline `<gate>: reused — <its output>`; Verification row `Test (full): reused — green run at <HH:MM>, no counted file changed (suite-mark)`.
  2. Else the full run. First the two cases of a run with fresh sessions:
     - **Suite result** (with `--suite-result=<file>`): when the file exists, its `exit:` is exactly 1 (a test failure; any other code, for example 2 = usage or no command, 126 or 127 = the command could not start, 128 and above = a signal, is no usable result), its `head:` equals `git rev-parse HEAD`, `git status --porcelain` lists no file that ships (a clean tree, so `HEAD` names the whole tree that the suite ran on; in "stop at verify" and "full" modes the work is uncommitted, so a failed result there is never used), and no `suite result read` Timeline line comes after the report's newest `suite full between sessions: exit` line, that result is this run's failed run: write the Timeline line `suite result read: exit 1`, do not run `suite-mark.mjs start` or "Test (full)", and go to the **Flaky rule** with the `.out` file named in the result file (`output:`) as the saved output (search it with the Grep tool; the Verification row takes the counts from it). The launcher's `start` left the pending mark of the suite's tree, so a later `record` (after a Flaky pass) exits 2 when a counted file changed since that tree. After a Flaky pass on a used suite result, the suite is green only when that `record` exits 0; a non-zero `record` → not green: the ordinary path below runs "Test (full)" in the session (it counts as the Fix round's next Final run, within the failure budget). Any other case (no file, `exit: 0` (with or without a recorded mark: item 1 decides), another exit code, `exit: not run (…)`, another `head:`, a result already read) → the ordinary path below.
     - **Suite cut** (with `--fresh-sessions=all`, when no suite result was used): when all of these hold, do not run `suite-mark.mjs start` or "Test (full)" yourself: the gate is `final unit-suite run`; the report has no line with `suite full runs between sessions` yet; the command of the AGENTS.md "Test (full)" row is `node .claude/scripts/check-slot.mjs full` (the row may have a note after the command); and, in `--stop-after=pr`, `git status --porcelain` lists no file that ships. Rewrite the handoff file with `- **Suite gate**: <gate>`, write the Timeline line `handoff: written; suite full runs between sessions; then <phase> continues (gate: <gate>)` (`<phase>`: `verify` in `--stop-after=verify`, else `document`), and end the session. Do not edit a file after that line. Else the ordinary path below.

     The ordinary path is the full run in the session. Right before it, run:
@@IF HAS_VERSION_BUMP@@
     `node .claude/scripts/suite-mark.mjs start full --report <report> --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@`
@@END@@
@@IFNOT HAS_VERSION_BUMP@@
     `node .claude/scripts/suite-mark.mjs start full --report <report> --base origin/<base>`
@@END@@
     Then run "Test (full)". Start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for its notification: the row can wait for a check slot first. Do not edit a file while it runs. Right after it passed (0 failed), run `node .claude/scripts/suite-mark.mjs record full --report <report>`; Timeline `suite mark: full recorded (<n> files)` or `suite mark: full not recorded (<reason>)`. A failed run → the **Flaky rule**. A failed run records nothing, unless the Flaky rule makes it green.
- **Flaky rule** (after a failed full run, before `/skill-3-test` Step 3 item 2a): take the failed test files from the saved output (search it with the Grep tool for the failure markers of `/skill-3-test` Step 3 item 2). The run failed, as today, when: no file name is found; "Test (one file)" is "not available yet"; the failed-test count of the summary is not the sum of the failed tests of the found files; or the output shows an error or a crash outside a test file (an `errors` count that is not 0, `SIGSEGV`, `SIGKILL`, a failed suite with no file name, a run that stopped early). Else run:
@@IF HAS_VERSION_BUMP@@
  `node .claude/scripts/suite-mark.mjs flaky full --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@ --file <f1> --file <f2> …`
@@END@@
@@IFNOT HAS_VERSION_BUMP@@
  `node .claude/scripts/suite-mark.mjs flaky full --base origin/<base> --file <f1> --file <f2> …`
@@END@@
  Exit 0 → run "Test (one file)" once with the printed files (as in item 2 of the Scoped gate). All pass → the suite is green: one Timeline line `flaky: <file>` for each file, then `node .claude/scripts/suite-mark.mjs record full --report <report>`; the Verification row adds `(flaky: <file>, …)`. A file fails again, or exit 1 or 2 → `/skill-3-test` Step 3 item 2a decides, as today (its pass records nothing); else the run failed (the **Fix round**).
- **Fix round** (a failed Final run that the Flaky rule did not make green): fix the failure, within the failure budget. Run "Test (one file)", the type check and the check-only lint (or "Lint") for the touched files, then do the Final run again (the failed run recorded no mark, so `check full` does not exit 0). Still failing → the stop state of the caller. Passed after a fix: in ship, stage the fixed files by path and commit them as one commit `fix(<scope>): fix the final unit-suite run` before the push; in commit mode the fix goes into the one commit; in verify mode nothing is committed.
@@IF MOD_DECISION_SHEET@@
  In finish Part 4, the same commit comes before the body.
@@END@@

## Phases

1. **Implement** — invoke `/skill-2-implement <plan-file> --unattended --report=<report>`. It commits nothing. Copy its summary into the report under `## Implementation`. Status `IMPLEMENTED`.
@@IF MOD_DECISION_SHEET@@
   - If it reports open questions, apply the policy now (**Needs decision**, item 1), before the Test phase, so test and verify check the steps of option A. Go to **Needs decision** only for the questions that are left.
2. **Test** — invoke `/skill-3-test <plan-file> --unattended --report <report> --base <base>`. It writes the missing tests, runs the scoped fix loop and the scoped gate of `## Unit-suite runs` as evidence (a full run only when that gate falls back to it), and records each green full run (`suite-mark.mjs`). Copy its summary under `## Tests`, and its `suite mark` lines into the Timeline. Status `TESTED`. Tests still failing → `FAILED: test`. Open questions → **Needs decision** (it applies the policy first, item 1).
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
   - If it reports open questions, go to **Needs decision**.
2. **Test** — invoke `/skill-3-test <plan-file> --unattended --report <report> --base <base>`. It writes the missing tests, runs the scoped fix loop and the scoped gate of `## Unit-suite runs` as evidence (a full run only when that gate falls back to it), and records each green full run (`suite-mark.mjs`). Copy its summary under `## Tests`, and its `suite mark` lines into the Timeline. Status `TESTED`. Tests still failing → `FAILED: test`. Open questions → **Needs decision**.
@@END@@
@@IF HAS_BROWSER_TEST@@
   - It also runs the plan's browser test. Copy its browser-test lines (rounds, report page link, findings fixed, findings listed, test data made) under `## Browser test`. In-scope findings still open after 3 rounds do not fail the run: they go to the PR body's `## Findings` as `open` lines.
   - When the plan has a **Browser test** section that is not `None — <reason>`, "skipped" is not a valid result. The browser test did not run, or has no report page link → status `BLOCKED — browser test (<reason>)`, the reason under `## Diagnosis`, and end the session. Do not commit or ship without it.
@@END@@
3. **Verify** — invoke `/skill-4-verify <plan-file> --unattended`. It runs the `/code-review` loop (max 2 rounds) and the rule audit (hard rules, contracts, doc comments, tests, secrets, security, plan scope).
@@IF CODEX_IN_VERIFY@@
   - Each round of the loop is one Claude review, then one Codex review of the code that Claude's fixes left (max 2 rounds: Claude, Codex, Claude, Codex). It fixes the valid findings of both. Codex OFF (missing, not logged in, quota) never fails the phase: write one Timeline line with the reason.
@@END@@
@@IF MOD_TEST_REVIEW@@
   - It also runs `/test-review --fix`. Copy its `## Summary for the PR` under `## Test review`.
   - A `POSSIBLE PRODUCTION BUG` from the test review does not stop the run. A revert check that did not put a file back byte for byte (its `git hash-object` before and after differ) does: set `FAILED: test-review`, name the file under `## Diagnosis`, and end the session.
@@END@@
   - If its review loop (with the lint run after it) or its test review changed a file, run the regression gate: the Scoped gate of `## Unit-suite runs`, with `<gate>` = `regression gate`. The skill runs only the scoped tests of its fixes. A failure counts toward the failure budget. A fix round of this phase changes the tree: run the gate again after that round.
   - Run every command in the plan's "@@PLAN_VERIFY@@" yourself, as bare commands, except "Test (full)": the Final run of `## Unit-suite runs` (at the end of the run, on the final tree) meets it; write the Timeline line `Test (full): met by the final unit-suite run`. A "Test (end to end)" command runs only when `node .claude/scripts/suite-mark.mjs check e2e --report <report>` does not exit 0 (when `check e2e` exits 1, the `covers e2e` rule below decides before it runs); exit 0 → Timeline `Test (end to end): skipped — <its output>`. When it runs, it is wrapped in suite marks (no `check full`, no `record full` and no Flaky rule for the end-to-end suite). Right before it, run:
@@IF HAS_VERSION_BUMP@@
     `node .claude/scripts/suite-mark.mjs start e2e --report <report> --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@`
@@END@@
@@IFNOT HAS_VERSION_BUMP@@
     `node .claude/scripts/suite-mark.mjs start e2e --report <report> --base origin/<base>`
@@END@@
     Right after it passed (0 failed, not only through a retry), run `node .claude/scripts/suite-mark.mjs record e2e --report <report>`; a failed run records nothing. Start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for its notification: the row can wait for a check slot first. When `check e2e` exits 1, run `node .claude/scripts/suite-mark.mjs covers e2e --report <report>` and write the Timeline line `Test (end to end): covers e2e exit <code> — <its output>`. Exit 0 → do not run "Test (end to end)" (the line ends with `— skipped`). Exit 1 or 2 → run it, wrapped in `start` and `record` (suite `e2e`).
   - Copy its review order, table, rounds, numbered findings (`F1`, `F2`, …, with file:line and state) and open items (each question exactly as written) under `## Verification` and `## Code review`, plus its **Security: needs validation** block when there is one.
   - Copy each verify finding marked `other repo (<repo>)` as a `D<n>` line under `## Defects in other repos` (see that section). It is not an open item and not a "deferred" item.
@@IF MOD_DECISION_SHEET@@
   - Any row still Fail after its fixes → `FAILED: verify`. Open items that need the owner → **Needs decision** (it applies the policy first, item 1). Otherwise status `VERIFIED`.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
   - Any row still Fail after its fixes → `FAILED: verify`. Open items that need the owner → **Needs decision**. Otherwise status `VERIFIED`.
@@END@@

**Failure budget:** each phase gets at most 2 fix-and-retry rounds beyond the skills' own loops. Then set `FAILED: <phase>` with a diagnosis and end the session.

## Needs decision

@@IF MOD_DECISION_SHEET@@
1. **Apply the policy first.** Read `.claude/decision-policy.md`. When it is missing, write the Timeline line `policy: file missing (.claude/decision-policy.md)` and keep every question for item 2. For each open question, find its kind: the first row of its table that matches. The Owner decisions rule (3) stays: an open decision of `@@PARENT_PLAN@@`, or a value that an external spec must define, when the plan does not answer it, is the Needs you kind `open decision`.
   - `decided in the plan` from the Implement phase: do what the plan says (also when that is not option A), and do the steps that `/skill-2-implement` skipped for it, with its rules (a scoped test after each step; write the `Step <n>: done` line of each such step, as `/skill-2-implement` does; the newest line of a step number wins). Write the Timeline line `policy: decided in the plan: <question title>`.
   - Another "Decided by policy" kind from the Implement phase: take option A (recommended) of the question, and do the skipped steps in the same way. Add one line under `## Decisions taken for the owner` in the plan (make the section after the `## @@PLAN_CONTEXT@@` section when it is missing; add the line only when it is not there yet, so a resume does not add it twice): `- <question title>: option A (<choice in plain words>). Decided by policy: <kind>.`. Write the Timeline line `policy: <kind>: A (<question title>)`.
   - A "Decided by policy" kind from the Test or Verify phase: change no code. Write the Timeline line `policy: <kind>: <question title>`. The decision sheet lists it.
   - A "Needs you" kind from the Test or Verify phase in `--stop-after=pr` mode: do not stop for it. Write the Timeline line `needs you: <kind>: <question title>`, keep the question text under `## Questions` in the report, and continue: the decision sheet shows it unticked and the status 🔴.
   - Any other "Needs you" kind (from the Implement phase, or in another mode): keep the question for item 2.
   When no question is left for item 2, continue with the next phase in the same turn.
2. **The questions that are left:**
@@END@@

When `/skill-2-implement` reports open questions: finish the phases that do not depend on them (verify the steps that were done), then set status `NEEDS DECISION — <n> questions`. Add a `## Questions` section with each question exactly as `/skill-2-implement` wrote it (ASD-STE100: the facts, one example step by step with real values, Option A (recommended) and Option B, why A). Do not document or ship. End the session. The owner answers, edits the plan, and resumes.

A defect of another repo (next section) is never a question of this section.

## Defects in other repos

@@IF MOD_DECISION_SHEET@@
A finding of any phase (verify, the browser test, the decision sheet's Codex review) whose cause is in another repo is not fixed or worked around here. "Another repo" means: the wrong behavior comes from code, data or an API answer that this repo does not own, and a change here would only hide it. Write it as one line under `## Defects in other repos` in the report, and continue the run:

    - D<n>. <owner/repo | unclear (<owner/repo>, <owner/repo>) | no list> — <one line> — source: <verify F<n> | browser test | decision sheet (Codex)> — evidence: <file:line, request and answer> — ticket: open
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
A finding of any phase (verify, the browser test) whose cause is in another repo is not fixed or worked around here. "Another repo" means: the wrong behavior comes from code, data or an API answer that this repo does not own, and a change here would only hide it. Write it as one line under `## Defects in other repos` in the report, and continue the run:

    - D<n>. <owner/repo | unclear (<owner/repo>, <owner/repo>) | no list> — <one line> — source: <verify F<n> | browser test> — evidence: <file:line, request and answer> — ticket: open
@@END@@

- **The target.** The one `related[].repo` of the `--related` file that owns the cause (by its project name, its short name or its repo name, and the evidence). Two or more candidates, or none of the list → `unclear (<candidates>)`. No `--related` file → `no list`.
- Such a defect is never a `NEEDS DECISION` question and never a verify "deferred" item. The owner decided already: it becomes a ticket.
- **Redaction.** A `D<n>` line, a ticket title, a ticket body and a `failed (<reason>)` text hold no header value except `Content-Type`, no cookie, token, key or password value, no URL query string, and no real person's name or address. Write such a value as `<redacted>`. Cut an error text to 160 characters.
- Only "to PR" mode opens tickets (item 7.5). The other modes write what they would open (below).

## If `--stop-after=verify`

First, do the Final run of `## Unit-suite runs`, with its Fix round (nothing is committed). Still failing → `FAILED: verify`, the output under `## Diagnosis`, and end the session.

Before the "Take over" text: set each `D<n>` with `ticket: open` to `ticket: would open in <repo>` (`self` for `unclear`), or `ticket: none (no list)`, and add the Timeline line `Would open a ticket in <repo>: <one line>` for each one with a target.

Set status `VERIFIED — AWAITING REVIEW`, then append and end the session:

```markdown
## Take over

The work is in the worktree on `auto/<slug>`, not committed. Nothing is pushed.

    cd <worktree-path>
    git status
    git diff

To ship: resume this run in "to PR" mode. It makes the one commit, then opens the PR.
```

## If `--stop-after=commit` or `pr` — document

@@IFNOT MOD_STEP_GATE@@
4. **Document** — `git mv .plans/<plan-file> .plans/done/<plan-file>`. Do not commit yet. Status `DOCUMENTED`.
@@END@@
@@IF MOD_STEP_GATE@@
4. **Document** — run `bash .claude/scripts/workflow-complete-step.sh <slug> document`. After the fourth step mark, the script moves the plan to `.plans/done/` itself. Do not run `git mv`, and do not commit yet. If the plan is still in `.plans/`, a step mark is missing: run the missing marks (`implement`, `test`, `verify`) only when that phase passed, else `FAILED: document`. Status `DOCUMENTED`.
@@END@@
   - Record the new conventions now: read `.claude/skills/skill-5-ship/SKILL.md` and do its **Docs** step (Step 1.5) without its commit item, so the doc edits are part of the one commit. Write the files you changed, or "nothing to record", in the Timeline.
@@IF MOD_CHANGELOG@@
   - When the work adds no file under `changelog.d/`, read `.claude/skills/changelog-entry/SKILL.md` and follow it now, so the entry is part of the one commit. If it decides that no entry is necessary, write that and its reason in the Timeline.
@@END@@
@@IF MOD_DECISION_SHEET@@
5. **Decision sheet** — `--stop-after=pr` only.
   The sub-items are 5.1 to 5.7; "item 6" and "item 7" alone are the Commit and Ship items.
   The **sheet check**: the `--out` file exists and holds both markers and the `## Needs you` and `## Decided by policy` headings. So that an old file cannot pass it, write the `--out` file empty with the Write tool each time before you follow the sheet (items 5.3 and 5.6); the sheet reads the owner's old ticks from the PR body, and before a PR exists, the file has no tick of the owner. On every path that can write `decision sheet: done`, run the sheet check first. A failed check writes `decision sheet: failed (<reason>; tree: <mark>)`, sets status `BLOCKED: decision sheet (<reason>)`, puts the reason under `## Diagnosis`, and ends the session: the sheet carries the Needs you items to the PR. A resume finds no `decision sheet: done` entry and builds the sheet again.
   1. **Tree mark.** The tree mark follows the contents of every changed file. Run `git status --porcelain --untracked-files=all` (without it, a new folder shows as one `?? <folder>/` line, and `git hash-object` cannot hash a folder), then `git hash-object -- <path> <path> …` for each listed path that exists (a deleted path has no hash; for a rename line `R  <old> -> <new>`, use `<new>`). Write the status lines and the hashes with the Write tool to `<report dir>/<slug>-tree.txt`, then run `git hash-object <report dir>/<slug>-tree.txt`: its output is the mark. An edit inside a tracked or an untracked file changes the mark. Each `decision sheet: done` entry ends with `tree: <mark>`, the mark of the tree when you write the entry.
   2. **Which case.** Decide from facts that survive a resume (the preflight sets the Status to `RUNNING`, so a Status such as `DOCUMENTED`, `COMMITTED — READY TO PUSH` or `FAILED: decision sheet` does not tell). In this order:
      - `git log --format=%s <base>..HEAD` lists the plan's commit, and a Timeline entry, after its `- HH:MM:SS — ` prefix, starts with `decision sheet: done` → done; go to the Ship item (the sheet ran before the commit, or after it in an earlier resume).
      - Else `git log --format=%s <base>..HEAD` lists the plan's commit → item 5.6 (After the commit).
      - Else a Timeline entry, after its `- HH:MM:SS — ` prefix, starts with `decision sheet: done` and its `tree:` mark equals the mark now → done; go to the Commit item.
      - Else a Timeline entry starts (after the prefix) with `decision sheet: gate failed` and no `decision sheet: done` entry follows it → item 5.7 (After a failed gate).
      - Else → item 5.3 (Before the commit; this also covers a tree that changed after an earlier `done` entry).
   3. **Before the commit.** Take the tree mark (item 5.1) and keep the list of `git status --porcelain`. Read `.claude/skills/decision-sheet/SKILL.md` and follow it with `--base <base> --plan .plans/done/<plan-file> --report <report> --out <report dir>/<slug>-decision-sheet.md`.
@@IF MOD_CODEX@@
      Add `--fix`, so its fixes are part of the one commit.
@@END@@
@@IF CODEX_IN_VERIFY@@
      When the Verify phase ran Codex (row 1 says `Codex ON`), add `--codex-report <path>` with the Codex report that row 1 names (`.plans/.code-reviews/<branch-with-slashes-as-dashes>-codex.md`, which holds the last round), so Codex does not review the same code twice.
@@END@@
      Then take the tree mark again.
   4. **No change** (the sheet names no file that its fixes touched, and the tree mark and the list are the same as before the sheet: its Codex part was OFF, found nothing to fix, or the sheet failed before it changed a file) → run the sheet check (above), then write `decision sheet: done (<status>, <n> questions (the Needs you items), <path>; tree: <mark>)`. Any change (a file the sheet names, or a changed mark or list, also from a sheet that failed after it changed a file) → item 5.5 (Test gate).
   5. **Test gate.** Run "Test (one file)" and the check-only lint (or "Lint") for each file that changed, then the Scoped gate of `## Unit-suite runs`, with `<gate>` = `test gate`.

      A failure → fix it, at most the failure budget. Still failing → write `decision sheet: gate failed (<files>)`, set status `FAILED: decision sheet`, put the files and the output under `## Diagnosis`; do not commit, and end the session. Passed → take the tree mark again (the gate's fixes change it), run the sheet check, then write `decision sheet: done (<status>, <n> questions (the Needs you items), <n> fixed, <path>; tree: <mark>)`.
   6. **After the commit** (a run resumed from "commit" mode into "to PR" mode). Follow the sheet as in item 5.3, without `--fix` (its VALID Codex findings stay open items for the reviewer, so the one commit stays one commit), run the sheet check, then write `decision sheet: done (after the commit, no fixes; tree: <mark>)`.
   7. **After a failed gate.** Do not run the sheet again (its sheet file and its fixes are there). Run item 5.5 (Test gate) again on the files that `decision sheet: gate failed` names.
@@END@@
6. **Commit** — one commit for the whole plan:
   In `--stop-after=commit` mode only, before sub-item 1 (`git status --porcelain`), do the Final run of `## Unit-suite runs`, with its Fix round (its fix goes into the one commit). Still failing → `FAILED: commit`, the output under `## Diagnosis`, and no commit.
@@IF MOD_DECISION_SHEET@@
   In `--stop-after=pr` mode, before the commit, do item 5.2 (Which case); it goes on to the commit only when a `decision sheet: done` entry has the tree mark of now.
   1. `git status --porcelain`. Every path must belong to this plan: the files it changed, its tests, the plan's move to `.plans/done/`, the doc edits of the Document phase, the decision sheet's fixes, and a changelog entry (with its version raise) if one was written. A path that does not belong (for example a tool's output file) → `FAILED: commit`, with the list under `## Diagnosis`.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
   1. `git status --porcelain`. Every path must belong to this plan: the files it changed, its tests, the plan's move to `.plans/done/`, the doc edits of the Document phase, and a changelog entry (with its version raise) if one was written. A path that does not belong (for example a tool's output file) → `FAILED: commit`, with the list under `## Diagnosis`.
@@END@@
   2. `git add -- <path> <path> …`, naming every path (a deleted or moved path too). Never `git add -A` or `git add .`.
   3. `git commit -m "<type>(<scope>): <what the plan does, in plain words>"`. Conventional Commits, no AI attribution. One commit: never split the work into several.

**commit mode:**

1. **PR body** — write `<report dir>/<slug>-pr-body.md` with the Write tool, in the order of `skill-5-ship` Step 5. No AI attribution.
@@IF MOD_CHANGELOG@@
@@IFNOT CHANGELOG_NO_ENTRY_BODY@@
   - `## Summary`: the changelog entry of the Document phase, copied as Step 5 says. When the Document phase decided that no entry is necessary: `No changelog entry: <the reason the Document phase wrote in the Timeline>`, then at most 2 sentences in plain words.
@@END@@
@@IF CHANGELOG_NO_ENTRY_BODY@@
   - `## Summary`: the changelog entry of the Document phase, copied as Step 5 says. When the Document phase decided that no entry is necessary: `Changelog: none — <the reason the Document phase wrote in the Timeline>` (the line the changelog gate reads), then at most 2 sentences in plain words.
@@END@@
@@END@@
@@IFNOT MOD_CHANGELOG@@
   - `## Summary`: at most 2 sentences: what changed for the user, in plain words.
@@END@@
@@IF HAS_BROWSER_TEST@@
@@IF HAS_TICKETS@@
   - The links line (the last line of `## Summary`, no heading): the tickets and the report page link from `## Browser test` of this report, as Step 5 says. In the details block, `### Done when`: one line per **Done when** row with its result and no picture (commit mode uploads nothing; the pictures are on the report page). The result comes from `## Tests` and `## Browser test` of this report, else `not checked`. The plan's Browser test section is `None`: `Report page: none (<the reason of the plan>)`.
@@END@@
@@IFNOT HAS_TICKETS@@
   - The links line (the last line of `## Summary`, no heading): the report page link from `## Browser test` of this report, or `Report page: none (<the reason of the plan>)`.
@@END@@
@@END@@
@@IFNOT HAS_BROWSER_TEST@@
   - The links line (the last line of `## Summary`, no heading): the tickets of the plan, when it has any.
@@END@@
   - `## Needs you`: one line per open item of this report that the owner must answer (the open items of `## Verification` and `## Code review`, and the `## Questions` of an earlier `NEEDS DECISION`), else `None`. Then the line `Your path to merge:` and its numbered steps: answer the items above in a PR comment (only when there are items), push the branch and open the PR (the hand-off commands), merge, and the `## After merge` steps in short, or `Nothing else.`. Commit mode makes no sheet, so never write that a sheet checked it.
   - `## Findings`, `## Architecture` and `## After merge`, as Step 5 says.
   - The `Checks:` line, then the collapsed `Checks and details` block: the plan file, the commit, the verification table and the test results.
2. Before the hand-off: set each `D<n>` with `ticket: open` to `ticket: would open in <repo>` (`self` for `unclear`), or `ticket: none (no list)`, and add the Timeline line `Would open a ticket in <repo>: <one line>` for each one with a target. A resume in "to PR" mode opens them (item 7.5).
3. Set status `COMMITTED — READY TO PUSH`, append the hand-off with the real worktree path, base, commit title and PR body path, and end the session. Do not run its commands yourself.

```markdown
## Hand-off

Nothing is pushed. Resume this run in "to PR" mode, or run:

    cd <worktree-path>
    git push -u origin auto/<slug>
    gh pr create --draft --base <base> --title "<commit title>" --body-file <abs-path-to-pr-body>

After the merge, from the main checkout: `git pull`, then `bash .claude/scripts/auto-pipeline.sh --cleanup <slug>`.
```

**pr mode:**

7. **Ship** — `/skill-5-ship` cannot be invoked as a skill from here (`disable-model-invocation`). Read `.claude/skills/skill-5-ship/SKILL.md` and follow it end to end with `--unattended --report <report> --base <base>`. It sets the final status: `PR OPEN — <url>` (with a `PR: <url>` line) or `BLOCKED: …`.
@@IF HAS_BROWSER_TEST@@
@@IF HAS_TICKETS@@
   - Its browser-test gate can stop the ship with `BLOCKED — browser test (<reason>)` and no PR. Copy the reason under `## Diagnosis`: which ticket has no pictures, or what the PR body lacks.
@@END@@
@@IFNOT HAS_TICKETS@@
   - Its browser-test gate can stop the ship with `BLOCKED — browser test (<reason>)` and no PR. Copy the reason under `## Diagnosis`: the test did not run, it has no report page, or the PR body does not link it.
@@END@@
@@END@@
7.5. **Tickets** — after item 7 reached `PR OPEN`, before item 8, when the report has `D<n>` lines. This is the one path for every issue a run opens. When `/skill-5-ship` stopped with `BLOCKED` and no PR, skip this item: the `D<n>` lines keep their state for a later resume, and no PR body block is written.
@@IF MOD_DECISION_SHEET@@
   Set the status `RUNNING` and write the Timeline line `finish: started` (the ship set the `PR OPEN` status line, which is final in pr mode; item 7.6 sets it again at its end). Do this for every run that reached the PR (fresh and resumed), also when the report has no `D<n>` line yet: then go on to item 7.6.
   A `D<n>` line can have a kind after its number: `D<n> [backend|follow-up] <repo> ...` (written by `/skill-6-finish` Part 2 from the decision policy). A line without a kind is a defect of another repo, as below.
@@END@@
   1. **Recovery first.** For each `D<n>` with a Timeline line `ticket creating: D<n> <recorded repo>` and no `ticket opened: D<n>` after it, before any list check, run `gh api repos/<recorded repo>/issues -X GET -f labels=from-pipeline -f state=all -f sort=created -f direction=desc -f per_page=100 --jq '.[] | {url: .html_url, body}'`. An issue whose body has the exact line `<!-- from-pipeline source-pr=<PR url> defect=D<n> -->` → take its URL and go to item 7.5.5 for that line (it exists, so it is linked also when the recorded repo left the group or the list is gone). No hit and fewer than 100 rows → the issue was not created: set the line to `ticket: open` (also a line that an earlier resume left at `failed (recovery: …)`) and handle it in item 7.5.2. 100 rows without a hit, or the call fails → `ticket: failed (recovery: <reason>)`, and create nothing for that line.
   2. **Which lines.** Each `D<n>` whose ticket is `open`, `would open in <repo>` or `failed (…)` (a resume tries again; not a `failed (recovery: …)` line), and that has no Timeline line `ticket opened: D<n>`. Check the target against the `--related` file of now, only for a new create: no file → `ticket: none (no list)`; a repo that is not `self` and not in `related[]` → `unclear (<that repo>)`. The repo of the ticket is the target, or `self` for `unclear`.
@@IF MOD_DECISION_SHEET@@
      A line of kind `backend` takes its target from the `Backend issues:` line of `.claude/decision-policy.md` (`policy.backend.repo`: `self` = this repo; `owner/repo` = that repo). A line of kind `follow-up` targets `self`. For these two kinds the `--related` check (and its `none (no list)`) does not apply.
@@END@@
   3. **Labels.** `gh label create from-pipeline --repo <repo> --color 5319E7 --description "Opened by a pipeline run"`, and for `unclear` also `gh label create needs-triage --repo <repo> --color D93F0B --description "A pipeline run could not tell which repo has the defect"`. Never `--force`. An "already exists" error is fine. Any other error → `ticket: failed (label: <reason>)` and no issue; go to the next line.
@@IF MOD_DECISION_SHEET@@
      For kind `backend`: the labels of the policy (`gh label create <label> --repo <repo>`, with the same "already exists" rule) in place of `needs-triage`; `from-pipeline` stays.
   3b. **Duplicate check** (kinds `backend` and `follow-up` only; a defect of another repo gets no check). Run `gh issue list --repo <repo> --state open --search "<endpoint or field> in:title,body" --json number,title,url --limit 100`. Write the search text without `"`, `'`, backticks, `$` or `\` (the shell reads them inside the quotes, and the text comes from a finding, a ticket or an API answer). A match on the same endpoint or field → write the comment with the Write tool to `<report dir>/<slug>-dup-D<n>.md` (the evidence, `Source PR: <PR url>` and `<!-- skill-6-finish id=<slug>-dup-D<n> -->`), apply the comment rule of `.claude/skills/skill-6-finish/SKILL.md` (Rules), run `gh issue comment <n> --repo <repo> --body-file <abs path>`, and write `ticket: <url> (existing)` on the `D<n>` line; no new issue, go to the next line. 100 rows with no match → search once more with a more exact text (the full endpoint path, or the field with its model name). A failed list, or 100 rows (the list can be cut) again with no match → no new issue: `ticket: failed (duplicate check: <reason>)`, and a resume tries again.
@@END@@
   4. **Create.** Write the body with the Write tool to `<report dir>/<slug>-ticket-D<n>.md`, after the redaction rule: what is wrong, the evidence, how the run found it, for `unclear` the candidate repos, then `Source PR: <PR url>` and the line `<!-- from-pipeline source-pr=<PR url> defect=D<n> -->`. Add the Timeline line `ticket creating: D<n> <repo>`. Run `gh issue create --repo <repo> --title '<one line>' --label from-pipeline [--label needs-triage] --body-file <abs path>`; its output is the issue URL. Put the title in single quotes, and write it without `'`, backticks or `$` (the shell reads them in a title, and a headless run refuses the command). A failure → `ticket: failed (<redacted first line of the error>)`; the run goes on.
@@IF MOD_DECISION_SHEET@@
      For kind `backend`: add `--assignee <login>` when the policy names a backend assignee, and one `--label <label>` for each policy label.
@@END@@
   5. **Record.** Write `ticket: <url>` on the `D<n>` line and the Timeline line `ticket opened: D<n> <url>`.
@@IF MOD_DECISION_SHEET@@
   5b. **Board** (kind `backend` only, when the policy names a board, else the project board).
@@IF HAS_BACKEND_BOARD@@
      `gh project item-add <number> --owner <owner> --url <issue url> --format json`, and take the item `id` from its output. Read that board with `gh project field-list <number> --owner <owner> --format json` (the Status field id and the option id) and `gh project view <number> --owner <owner> --format json` (the project id). Then the Status: a column name is used as written. No Status in the policy → set no Status (the board default).
@@IF HAS_BOARD@@
      `same-as-ticket` (the policy says "the same Status column as the plan's ticket") reads the Status of the plan's first ticket from the full item list (`skill-5-ship` Step 6.5, items 1 to 3). `skill-5-ship` Step 6.5 moved that ticket to "@@BOARD_STATUS@@" before this item, so when its Status is "@@BOARD_STATUS@@" or the review column of the staging gate, set no Status (the board default) and write a Timeline line that says so; a backend issue in the review column would look finished.
@@END@@
      Set the Status with `gh project item-edit`. Then the Timeline line `board added: D<n>`. A failure → a Timeline line; the issue stays. A resume does this item again for each `D<n>` of kind `backend` that has a ticket URL and no `board added: D<n>` line (no new issue).
@@END@@
@@IFNOT HAS_BACKEND_BOARD@@
      This project has no board rules: write the Timeline line `board skipped: no board rules`.
@@END@@
@@END@@
   6. **PR body.** `gh pr view <number> --json body --jq .body` gives the live body. Write it with the Write tool to `<report dir>/<slug>-pr-body-live.md`, with the block `<!-- defects-other-repos:start -->`, `## Defects in other repos` (one line per `D<n>`: the target, the one line, and the ticket link or the reason it has none), `<!-- defects-other-repos:end -->` in place of the old block, or added once at the end. Then `gh pr edit <number> --body-file <abs path>`. A failure of either command → the Timeline line `pr body: defects section not written (<reason>)` and an Open items line; the tickets keep their URLs, and a resume does item 7.5.6 again. Success → the Timeline line `pr body: defects section written`.
   7. Only `self` and the repos of the `--related` file get a new ticket. A cross-repo defect is not an owner question.
@@IF MOD_DECISION_SHEET@@
7.6. **Finish** — after item 7.5, before item 8 (`RUNNING` was set in item 7.5). Read `.claude/skills/skill-6-finish/SKILL.md` and follow it end to end with `<PR#> --unattended --report <report> --base <base> --plan .plans/done/<plan-file>`. It ends with the `PR OPEN` status line again or a stop state. A stop state ends the session (item 8 does not run).
@@END@@
8. On `PR OPEN`, append and end the session. Add one line to "Next — your part" for each `D<n>` that has no ticket URL (`failed`, `none`), so a failure inside item 7.5 is visible; a resume in "to PR" mode does item 7.5 again.

```markdown
## Next — your part

@@IF MOD_DECISION_SHEET@@
1. Open the PR and review it ("Files changed" shows the whole change: the plan's commit, and the fix and merge commits of the finish step).
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
1. Open the PR and review it ("Files changed" shows the whole change, in one commit).
@@END@@
2. Mark it "Ready for review" and merge it (@@MERGE_STYLE@@: @@MERGE_HINT@@).
3. After the merge: `git pull`, then `bash .claude/scripts/auto-pipeline.sh --cleanup <slug>`.
@@IF MOD_DECISION_SHEET@@

Needs you: <n> items (the sheet in the PR body). 0 means: look at the screens and merge.

Disagree with something? Answer in the plan chat (💬): the follow-up ships the change to this PR.
@@END@@
```
