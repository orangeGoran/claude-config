Part of /skill-auto-pipeline. Read SKILL.md (the core) first.

## Unit-suite runs

The full unit suite ("Test (full)") runs at most once per run, at the end, on the final tree: the **Final run** (its **Covers** bullet skips it when no changed file is a unit-suite path; its **Tests only** bullet runs only the changed test files when every file changed since the green run is a unit test file). In "to PR" mode it is in `/skill-5-ship` Step 3, after the merge of the base and before the push; in "stop at verify" mode it is at the end of the Verify phase; in "full" (commit) mode it is right before the commit (item 6). The steps before it run only the **Scoped gate**. These rules apply unattended with `--report`. A "Test (full)" row that is "not available yet" is skipped with that reason, as today. `<gate>` is the Timeline prefix that the caller names.

@@IF MOD_DECISION_SHEET@@
- **Scoped gate** (the test step, the regression gate, the decision-sheet test gate, finish Part 1):
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
- **Scoped gate** (the test step, the regression gate):
@@END@@
  1. Run `node .claude/scripts/suite-mark.mjs check full --report <report>`. Exit 0 → no run; Timeline `<gate>: skipped — <its output>`.
  2. Else run the scope command, and write the Timeline line `<gate>: scope full exit <code> — <first line>`:
@@IF HAS_VERSION_BUMP@@
     `node .claude/scripts/suite-mark.mjs scope full --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@ --report <report>`
@@END@@
@@IFNOT HAS_VERSION_BUMP@@
     `node .claude/scripts/suite-mark.mjs scope full --base origin/<base> --report <report>`
@@END@@
     With a green full run (the full mark of the report), the change is the files changed since that run; with no mark, the change against the merge base. After a merge of the base that came after the green run, the merged files count as changed.
     Its line 2 names the paths of the change with no test: they get no run here, and the Timeline line of the gate ends with `; no test: <list> (the final run covers them)` when the list is not `none`. Exit 0 with 0 test files → no run; Timeline `<gate>: no scoped tests — <line 1>; no test: <list> (the final run covers them)`. Exit 0 and "Test (one file)" available → run "Test (one file)" with the printed test files: all of them in one call (the test line cuts more than 20 files into parts). Start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first. Read the file list or the file count in the output; with parts (`[check-slot] shard <i>/<n>` lines), first add the counts of each part: when fewer files ran than were given, run one call per file. All pass → Timeline `<gate>: scoped — <k> test files, <counts>`; a scoped run records no mark. A failure counts toward the failure budget; after a fix, the gate runs again from item 1.
  3. Exit 1 or 2 of `scope full`, or "Test (one file)" "not available yet" → the full run of the **Final run** below, with the same `<gate>`.
@@IF MOD_DECISION_SHEET@@
     For the gate `finish part 1`, do not do the full run; the caller writes its "full run left to the finish final run" Timeline line.
@@END@@
- **Final run** (`<gate>` = `final unit-suite run`, unless the caller names another):
  1. Run `node .claude/scripts/suite-mark.mjs check full --report <report>`. Exit 0 → no run; Timeline `<gate>: reused — <its output>`; Verification row `Test (full): reused — green run at <HH:MM>, no counted file changed (suite-mark)`.
  2. Else the full run. First these cases, in this order:
     - **Suite result** (with `--suite-result=<file>`): when the file exists, its `exit:` is exactly 1 (a test failure; any other code, for example 2 = usage or no command, 126 or 127 = the command could not start, 128 and above = a signal, is no usable result), its `head:` equals `git rev-parse HEAD`, `git status --porcelain` lists no file that ships (a clean tree, so `HEAD` names the whole tree that the suite ran on; in "stop at verify" and "full" modes the work is uncommitted, so a failed result there is never used), and no `suite result read` Timeline line comes after the report's newest `suite full between sessions: exit` line, that result is this run's failed run: write the Timeline line `suite result read: exit 1`, do not run `suite-mark.mjs start` or "Test (full)", and go to the **Flaky rule** with the `.out` file named in the result file (`output:`) as the saved output (search it with the Grep tool; the Verification row takes the counts from it). The launcher's `start` left the pending mark of the suite's tree, so a later `record` (after a Flaky pass) exits 2 when a counted file changed since that tree. After a Flaky pass on a used suite result, the suite is green only when that `record` exits 0; a non-zero `record` → not green: the ordinary path below runs "Test (full)" in the session (it counts as the Fix round's next Final run, within the failure budget). Any other case (no file, `exit: 0` (with or without a recorded mark: item 1 decides), another exit code, `exit: not run (…)`, another `head:`, a result already read) → the next bullet.
     - **Covers** (when no suite result was used, the report has no Timeline line that ends with `full run failed — fix round` or `tests only failed — fix round`, and the report's newest `suite full between sessions: exit` line, if any, is not `exit 1`): run
@@IF HAS_VERSION_BUMP@@
       `node .claude/scripts/suite-mark.mjs covers full --report <report> --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@`
@@END@@
@@IFNOT HAS_VERSION_BUMP@@
       `node .claude/scripts/suite-mark.mjs covers full --report <report> --base origin/<base>`
@@END@@
       Write the Timeline line `<gate>: covers full exit <code> — <its output (stdout or stderr)>`. Exit 0 → no full run (also for a Scoped gate that fell back to it): the line ends with `— skipped`; in the Final run, the Verification row is `Test (full): skipped — <its output> (suite-mark covers)`. Exit 1 or 2 → the next bullet.
     - **Tests only** (when no suite result was used, **Covers** did not skip, "Test (one file)" is available, and the report has no Timeline line that ends with `full run failed — fix round` or `tests only failed — fix round`, also after a resume; it needs no clause for `suite full between sessions: exit 1`, because the launcher's `suite-mark.mjs start full` deletes the mark before that suite, so `--only tests` then exits 1 with `no green run`): run
@@IF HAS_VERSION_BUMP@@
       `node .claude/scripts/suite-mark.mjs scope full --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@ --report <report> --only tests`
@@END@@
@@IFNOT HAS_VERSION_BUMP@@
       `node .claude/scripts/suite-mark.mjs scope full --base origin/<base> --report <report> --only tests`
@@END@@
       Exit 0 → run "Test (one file)" with the printed test files, as in item 2 of the Scoped gate. 0 test files → no run; Timeline `<gate>: tests only — 0 test files, <line 1>`; in the Final run, the Verification row is `Test (full): scoped — only test files changed since the green run at <HH:MM>, 0 to run (suite-mark scope)`. All pass → Timeline `<gate>: tests only — <k> test files, <counts>`; in the Final run, the Verification row is `Test (full): scoped — only test files changed since the green run at <HH:MM> (suite-mark scope)`; it records no mark. A failure → write the Timeline line `<gate>: tests only failed — fix round`, then the **Fix round** (its next Final run uses no **Covers** and no **Tests only**: `check full` reuses the green run only when the fix put every counted file back to the green tree, else the full run). Exit 1 or 2 → Timeline `<gate>: tests only exit <code> — <first line>`, then the next bullet.
     - **Suite cut** (with `--fresh-sessions=all`, when no suite result was used, **Covers** did not skip and **Tests only** did not apply (its condition was false, or it exited 1 or 2)): when all of these hold, do not run `suite-mark.mjs start` or "Test (full)" yourself: the gate is `final unit-suite run`; the report has no line with `suite full runs between sessions; then <phase> continues` for this `<phase>` yet; the command of the AGENTS.md "Test (full)" row is `node .claude/scripts/check-slot.mjs full` (the row may have a note after the command); and, in `--stop-after=pr`, `git status --porcelain` lists no file that ships. Rewrite the handoff file with `- **Suite gate**: <gate>`, write the Timeline line `handoff: written; suite full runs between sessions; then <phase> continues (gate: <gate>)` (`<phase>`: `verify` in `--stop-after=verify`, else `document`), and end the session. Do not edit a file after that line. Else the ordinary path below.
@@IF MOD_DECISION_SHEET@@
       The gate `finish final run` (`/skill-6-finish` Part 4) gets the same Suite cut, with `<phase>` = `finish`.
@@END@@

     The ordinary path is the full run in the session. Right before it, run:
@@IF HAS_VERSION_BUMP@@
     `node .claude/scripts/suite-mark.mjs start full --report <report> --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@`
@@END@@
@@IFNOT HAS_VERSION_BUMP@@
     `node .claude/scripts/suite-mark.mjs start full --report <report> --base origin/<base>`
@@END@@
     Then run "Test (full)". Start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first. Do not edit a file while it runs. Right after it passed (0 failed), run `node .claude/scripts/suite-mark.mjs record full --report <report>`; Timeline `suite mark: full recorded (<n> files)` or `suite mark: full not recorded (<reason>)`. A failed run → the **Flaky rule**. A failed run records nothing, unless the Flaky rule makes it green.
- **Flaky rule** (after a failed full run, before `/skill-3-test` Step 3 item 2a): When this rule does not make the run green, first write the Timeline line `<gate>: full run failed — fix round` (once per failed run); from then on, no Final run of this run uses the **Covers** bullet or the **Tests only** bullet, also after a resume. Take the failed test files from the saved output (search it with the Grep tool for the failure markers of `/skill-3-test` Step 3 item 2). The run failed, as today, when: no file name is found; "Test (one file)" is "not available yet"; the failed-test count of the summary is not the sum of the failed tests of the found files; or the output shows an error or a crash outside a test file (an `errors` count that is not 0, `SIGSEGV`, `SIGKILL`, a failed suite with no file name, a run that stopped early). Else run:
@@IF HAS_VERSION_BUMP@@
  `node .claude/scripts/suite-mark.mjs flaky full --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@ --file <f1> --file <f2> …`
@@END@@
@@IFNOT HAS_VERSION_BUMP@@
  `node .claude/scripts/suite-mark.mjs flaky full --base origin/<base> --file <f1> --file <f2> …`
@@END@@
  Exit 0 → run "Test (one file)" once with the printed files (as in item 2 of the Scoped gate). Start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first. All pass → the suite is green: one Timeline line `flaky: <file>` for each file, then `node .claude/scripts/suite-mark.mjs record full --report <report>`; the Verification row adds `(flaky: <file>, …)`. A file fails again, or exit 1 or 2 → `/skill-3-test` Step 3 item 2a decides, as today (its pass records nothing); else the run failed (the **Fix round**).
- **Fix round** (a failed Final run that the Flaky rule did not make green): fix the failure, within the failure budget (the core). Run "Test (one file)", the type check and the check-only lint (or "Lint") for the touched files (start "Test (one file)" in the background, Bash `run_in_background: true`, `timeout: 7200000`, and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first), then do the Final run again (without the **Covers** bullet and without the **Tests only** bullet: after a failed run, the suite runs again) (a failed full run recorded no mark, so `check full` does not exit 0; a failed **Tests only** run keeps the green mark, so `check full` exits 0 only when the fix put every counted file back to the green tree). Still failing → the stop state of the caller. Passed after a fix: in ship, stage the fixed files by path and commit them as one commit `fix(<scope>): fix the final unit-suite run` before the push; in commit mode the fix goes into the one commit; in verify mode nothing is committed.
@@IF MOD_DECISION_SHEET@@
  In finish Part 4, the same commit comes before the body.
@@END@@

## Suite cut entry (fresh sessions)

- (e) With `--fresh-sessions=all` only: the **Suite cut** of `## Unit-suite runs`. The launcher runs the suite, and the next session starts with `--start-at=<phase> --handoff=<file> --suite-result=<file>`. It follows the Resume rules (the core, Step 0; the preflight sets `RUNNING`, so take the finished phases from the Timeline, not from the status) and goes straight to the Final run of its mode, from item 1 (`check full` exits 0 after a green suite): in `--stop-after=verify`, to the section **If `--stop-after=verify`** of `phase-verify.md` (the Verify phase is done: do not run it again); in `--stop-after=commit`, to item 6 (Commit) of `phase-document-commit.md` (the Document phase is done: the plan is in `.plans/done/`; do not run item 4 again);
@@IF MOD_DECISION_SHEET@@
  in `--stop-after=pr` with `--start-at=document`, to item 5.2 (Which case) of `phase-document-commit.md`, which finds the commit and `decision sheet: done` and goes to item 7 (Ship) of `phase-ship-finish.md`, whose Step 3 runs the Final run; in `--stop-after=pr` with `--start-at=finish` (a suite cut of `/skill-6-finish` Part 4): to item 7.6, not item 5.2 or item 7 (item 7.5 ran before the cut: `finish: started` is in the Timeline), with `--suite-result <file>`; the finish skill goes to its Part 4.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
  in `--stop-after=pr`, to item 7 (Ship) of `phase-ship-finish.md` (the commit is done: `git log --format=%s origin/<base>..HEAD` lists it), whose Step 3 runs the Final run.
@@END@@
