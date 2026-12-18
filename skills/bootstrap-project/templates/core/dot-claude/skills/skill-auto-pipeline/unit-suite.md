Part of /skill-auto-pipeline. Read SKILL.md (the core) first.

## Unit-suite runs

A pipeline run (unattended with `--report`) never runs the full unit suite ("Test (full)"). The steps run only the **Scoped gate**. The full unit suite runs as a batch: the plans dashboard runs it on the tip of `<base>` after the merge (the branch suites of the 🧪 Test line). The **Batched suite** bullet applies in "to PR" mode in `/skill-5-ship` Step 3, in "stop at verify" mode at the end of the Verify phase, and in "full" (commit) mode right before the commit (item 6). `<gate>` is the Timeline prefix that the caller names.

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
     The change is the change against the merge base (a pipeline run records no full mark).
     Its line 2 names the paths of the change with no test: they get no run here, and the Timeline line of the gate ends with `; no test: <list> (the batch suite covers them)` when the list is not `none`. Exit 0 with 0 test files → no run; Timeline `<gate>: no scoped tests — <line 1>; no test: <list> (the batch suite covers them)`. Exit 0 and "Test (one file)" available → run "Test (one file)" with the printed test files: all of them in one call (the test line cuts more than 20 files into parts). Start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first. Read the file list or the file count in the output; with parts (`[check-slot] shard <i>/<n>` lines), first add the counts of each part: when fewer files ran than were given, run one call per file. All pass → Timeline `<gate>: scoped — <k> test files, <counts>`; a scoped run records no mark. Before a failure counts, sort the failing test files as `skill-3-test` Step 2 says (`codex-step.mjs sort`). A file with a `- flaky:` or `- base failure:` line does not count and gets no fix. When every failing file got such a line, the gate passes: Timeline `<gate>: scoped — <k> test files, <raw counts>; not from this change: <n> files (see ## Tests)`, and the lines go to the summary under Open items. Any other failure counts toward the failure budget; after a fix, the gate runs again from item 1.
  3. Exit 1 of `scope full` → no run; Timeline `<gate>: batched — scope full exit 1: <first line>`. "Test (one file)" "not available yet" → no run; Timeline `<gate>: batched — no Test (one file) command`. In both cases the PR body gets the Verification row `Test (one file): skipped: <reason> (batched)` (`/skill-5-ship` Step 5 reads the Timeline line). When two gates of one run fall back, the PR body gets one `Test (one file)` row, with the reason of the first one. The row stays when a later gate runs scoped tests that pass (the earlier change had no scoped test).
@@IF MOD_DECISION_SHEET@@
     `/skill-6-finish` Part 4 item 3 reads the Timeline line too.
@@END@@
     Exit 2 of `scope full` → Timeline `<gate>: scope full exit 2 — <first line>; gate failed`. It counts as a failed gate: the failure budget of the core; still failing → the stop state of the caller, with the output under `## Diagnosis`.
- **Batched suite** (`<gate>` = `final unit-suite run`, unless the caller names another): no full run, no suite mark and no fix commit. Write the Timeline line `<gate>: batched — <base>`. The Verification row is `Test (full): batched — <base> (the dashboard runs the full suite on the tip of <base> after the merge)`. The `Checks:` line does not count it. When the "Test (full)" row is "not available yet", the dashboard runs no suite either (it skips a project with no "Test (full)" command): write the Timeline line `<gate>: not available yet`, and the Verification row is `Test (full): not available yet`, counted under skipped. Callers that write `Test (full): batched — <base>` write `Test (full): not available yet` in that case. In a stacked run (the report has a `- **Final base**:` line), `<base>` in this item is that final base, and the Verification row ends with `after this PR merges there`.
