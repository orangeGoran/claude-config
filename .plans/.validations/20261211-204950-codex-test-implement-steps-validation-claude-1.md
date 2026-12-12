**Validation round:** 1

## Plan validation: 20261211-204950-codex-test-implement-steps.md

**Verdict:** NEEDS REWORK

Most claims check out against the repo. These symbols exist as the plan says: `statusEntries()` and `treeLines()` in the ship.mjs template (lines 10, 33); `addTimeline()`, `checkReport()` and `writeAtomic()` in the run-report.mjs template (lines 141, 808, 897); `cut_lines`, `new_cut_line`, `next_fresh_phase`, `fresh_flag`, `engine_args`, `engine_line`, `mark_ended_if_unfinished` and `start_session` in the auto-pipeline.sh template; `chainSetup()`, `pipelineBash()` and `fakeClaude()` in test/bootstrap-project-helpers.mjs; `usageRows` and `allow` in render.mjs (lines 660, 697); and `pipelineLive()` in routes/project-runs.mjs (line 57). The Codex module renders a new `dot-codex/skills/<name>/` folder with no render.mjs change: `renderAll()` walks each enabled module (render.mjs:1177), and `repoPath()` maps `dot-` to `.` (render.mjs:1157). The chain-loop logic also fits:
- A Codex implement `finish` writes `IMPLEMENTED`, the handoff file and `Test starts`, so `next_fresh_phase` (auto-pipeline.sh:702) gives `test`, with a rank above the empty `started` list.
- A Codex test `finish` writes `TESTED` and `Verify starts`, so it gives `verify` (rank 2 > 1).
- After `failed`, `mark_ended_if_unfinished` leaves `FAILED` as it is (lines 182-188, 221-229).

Three gaps make the work as written wrong or not buildable: the Codex side files show up as phantom runs, the chain-test harness does not fit, and the new selftest never runs in `npm test`.

### Blocking issues

- [Wrong data / affected files] The Codex side files `<slug>-codex-<phase>.log` and `<slug>-codex-<phase>.md` in `.plans/auto-runs/` are read as runs.
  - Evidence:
    - `apps/dashboard/insights.mjs:575` (`syncLedger()` treats every `*.log` in the folder as a run, with slug = the file name).
    - `skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:336-344` (`RUN_SIDE_REPORTS` does not list `-codex-implement.md` or `-codex-test.md`, so each becomes a `runStatus` entry and a `stale-report` in `launched` / `staleReports`, lines 433, 469, 607).
    - `auto-pipeline.sh:1094` (the `--status` fallback skips only `-pr-body`, `-test-review`, `-ticket-D`, `-handoff`).
  - Why it breaks: each Codex step adds a phantom run `<slug>-codex-implement` to the Insights run log, to plan-lanes (`/plans-parallel`, the dashboard lanes, `--status`) and to the status list, until `--cleanup` runs.
  - Fix: name the files so that no reader takes them as runs. Follow the 8a precedent, which writes its Codex last message as `-codex.txt` (skill-4-verify/SKILL.md:192). Example: `-o "<report dir>/<slug>-codex-<phase>.txt"`, log `<slug>-codex-<phase>.out` (like `-suite-full.out`). Or add the names to `RUN_SIDE_REPORTS`, the `--status` case list and the Insights filter, and list those files under Affected files.
- [Tests / wiring] The chain tests of step 18 cannot run with `chainSetup()` as it is, and the plan does not list `test/bootstrap-project-helpers.mjs` as changed.
  - Evidence:
    - `test/bootstrap-project-helpers.mjs:216-217`: `wt` is a plain `mkdirSync` folder, not a git repo, so `codex-step.mjs mark` (`git rev-parse HEAD`) fails.
    - Line 218: the report is in `<dir>/runs/`, not in a `.plans/auto-runs` folder, so `checkReport()` (run-report.mjs:815-816), which the plan names as a reused helper, refuses it.
    - Line 236: the bash call passes six arguments and cannot pass the new seventh.
    - Line 50: `pipelineBash()` takes only the CONFIG block and the named functions, so `$RUNS_DIR` (auto-pipeline.sh:57, outside CONFIG) is unbound under `set -u`, and step 11 uses `$RUNS_DIR/<slug>-codex-<phase>.md`.
  - Why it breaks: the listed chain, fallback, failed-hook, missing-CLI, timeout and lint tests fail for harness reasons, not for the feature.
  - Fix:
    - In `codex_step()` and the loop, derive every path from the report argument, as the existing code does (`${3%.md}-handoff.md` at line 982, `${2%.md}-suite-result.txt` at line 889).
    - Get the plan base from `basename "$3"` and the base from `$BASE_BRANCH`. Say this in step 12, because `start_session()` has no plan-base argument.
    - Extend `chainSetup()`: a worktree that is a git repo with one commit, a report under a `.plans/auto-runs` folder of that repo (or a `codex-step.mjs` that does not need `checkReport()`), and a way to pass the seventh argument. Add the helpers file to Affected files and Breaking changes.
- [Tests for logic changes] `codex-step.selftest.mjs` lives under `skills/bootstrap-project/templates/…`, which `npm test` does not run.
  - Evidence: `package.json:9` (`apps/*/test/*.test.mjs test/*.test.mjs apps/dashboard/features/*/*.test.mjs`). Every other core script has a root wrapper that renders a repo and runs its selftest: `test/ship-script.test.mjs:18-20`, and also `test/run-report.test.mjs`, `test/compact-hooks.test.mjs` and `test/big-file-guard.test.mjs`.
  - Why it breaks: the hard rule says a logic test runs with `npm test`. "Test (full)" never runs this selftest, so a later regression goes unseen.
  - Fix: add a root wrapper, in the new `test/bootstrap-project-codex-steps.test.mjs` or in a new `test/codex-step-script.test.mjs`. It renders a repo, checks that `codex-step.mjs` and its selftest exist and are executable, runs the rendered selftest, and asserts the new `usageRows` row and the allow rule. This follows `test/bootstrap-project-ship-rules.test.mjs:13-17`.

### Non-blocking concerns

- [set -e in the background block] `codex_step()` runs inside the `set -euo pipefail` background block of `start_session` (auto-pipeline.sh:981-1046). `codex-step.mjs check` and `finish` exit 1 by design. — `run_suite_between()` says "every command is guarded: a failure never stops the chain" (lines 881-882). — Say in step 11 that each call is guarded (`|| rc=$?`) and that the function always returns 0.
- [Timeout value] A top-level `CODEX_STEP_TIMEOUT=5400` overrides the env value in the real script. In tests, `pipelineBash()` leaves that line out. So the test `CODEX_STEP_TIMEOUT=1` proves a path the real script cannot take, and a run without the env value hits `set -u`. — helpers.mjs:50. — Use `CODEX_STEP_TIMEOUT="${CODEX_STEP_TIMEOUT:-5400}"`, or read `${CODEX_STEP_TIMEOUT:-5400}` inside the function.
- [Usage text] Step 9 adds header lines, but `usage()` prints the fixed range `sed -n '2,46p'`. — auto-pipeline.sh:120, header ends at line 46. — Move the range end by the number of added lines, so `--help` still shows the whole header.
- [Decision not met] The decision "In other runs a `codex` switch writes `<phase> engine: claude (<reason>)`" holds only partly. Step 13 calls `codex_phase_for` only when `fast_arg` is empty and `chain` is not empty. So a fast run or `AUTO_PIPELINE_FRESH_SESSIONS=0` writes no line for implement, and the loop never runs for test. — auto-pipeline.sh:1451-1455. — Call `codex_phase_for` (or a reason-only variant) for both steps in every launch, with the reasons `fast run` and `fresh sessions off`. Pass the seventh argument only for a full chain.
- [Watchdog] `kill "$cpid"` stops only the `codex` process. The commands it started in the sandbox (a test run, a build) can live on and write the tree while the Claude fallback runs. — Hard-rules item "Never stop processes by name". — Start Codex in its own process group, for example with `set -m` in a subshell or `perl -e 'setpgrp; exec @ARGV'`, and stop the group by PID with `kill -- -<pgid>`. Then check that the group is gone before the fallback. That is still a stop by PID.
- [Live check between steps] `codex-step.mjs mark`, `check`, `finish` and the lint loop run with no process that has the `/skill-auto-pipeline <slug>.md` mark. — routes/project-runs.mjs:57-60; the suite precedent at auto-pipeline.sh:883-886 runs under `sh -c '…; exit $?' "auto-pipeline suite: /skill-auto-pipeline <plan>"` for this reason. — Run them under the same kind of mark (for example `auto-pipeline codex: /skill-auto-pipeline <plan>`). A lint loop with a type check per file can take minutes.
- [Lint cost and side effects] `post-edit-lint.sh` runs the fixer and the formatter on the file, and the whole-project `TYPECHECK_CMD` on each call. — post-edit-lint.sh:107-150. — One call per changed file means N type checks, and the script changes files. Say that the lint may rewrite files (they are not "Codex changes" for `check`, because `check` runs before it). Consider one type check for all files.
- [Resume while Codex still runs] When the chain process dies while `codex` keeps running, `--resume` checks only `claude -p /skill-auto-pipeline` and `chain.pid`. — auto-pipeline.sh:1196-1205. 8a has the same guard as its "An earlier Codex run" marker (skill-4-verify/SKILL.md:187). — Add `pgrep -f "/skill-auto-pipeline $plan_base — "` (a check, not a stop), or a started/ended marker file. Add a test.
- [Owner-question rule per template] Step 14 says "apply `needs-decision.md` (item 1 first)". Item 1 exists only with `MOD_DECISION_SHEET`. — needs-decision.md:5-14. — Put the rule in `@@IF MOD_DECISION_SHEET@@` / `@@IFNOT@@` variants, as phase-implement-test.md:6-13 does.
- [Codex skill gaps] Step 16 does not cover `skill-2-implement` Step 5 (`workflow-complete-step.sh`, step-gate module). Step 17 does not say what Codex does when `suite-mark.mjs scope` exits 1 or 2, or when "Test (one file)" is "not available yet". The Claude gate then falls back to a full run, which Codex must not do. — skill-2-implement/SKILL.md:74; unit-suite.md:22. — Add both replacements. Suggested result for the second case: `- sandbox: <scope> — full run needed`, which means a fallback.
- [Services preflight] Codex implement as the first step skips the core preflight check of the services. — core SKILL.md:64-68. — Say so in the decision "Codex implement runs before any Claude session", or keep implement on Claude when `HAS_SERVICES`.
- [AGENTS.md template] The new Commands rows of `codex-step.mjs` are not named in the sentence that lists the fixed core rows. — templates/core/AGENTS.md.tmpl:99 ("… the ship rows and the lane-check rows …"). — Add "the codex-step rows" and list the template under Affected files.
- [Measurements] The rendered core size of 15,337 bytes has no reproducible command. The repo's own rendered core is 15,352 bytes (`wc -c .claude/skills/skill-auto-pipeline/SKILL.md`). — Name the render fixture that was measured, or quote the repo copy.
- [Wrong reason] The decision "run-usage.mjs counts the run log lines that are not JSON as unparsable" is wrong. A line that does not start with `{` is launcher text, not unparsable. — run-usage.mjs:96. Step 11 also writes "one line in the run log". — Fix the reason. A separate log is still a good choice: the Codex output can hold `{` lines.
- [Verify commands] `grep -c "pkill\|killall" …` exits 1 when it prints `0`, so a strict runner reads the passing result as a failure. `grep -n "codex_step\|codex_phase_for"` cannot fail in a useful way. — Say "expect output `0` (exit 1)", or drop the command, because the selftest can assert the same thing.
- [Doc comment] `engine-card.js:1` says "one select per review step of verify". — Update it with step 2.

### Edge cases the plan should address

- A Codex step whose `-o` file cannot be written in the main checkout's `.plans/auto-runs/`. Every Codex step then falls back after it did all its work, which wastes a full session. Write the first-real-run check into the report as planned, and consider an `-o` path inside the worktree (gitignored).
- The chain process dies while `codex` runs, and the owner presses Resume. Two writers then work in one tree.
- The watchdog fires while Codex has a test child running. An orphan test process can keep writing.
- A Codex test step with `scope full` exit 1 or 2, or with no "Test (one file)" row.
- The pass cap of 12 is reached right after a Codex cut. The status stays `IMPLEMENTED` or `TESTED`, so `mark_ended_if_unfinished` sets `ENDED`. Test it once.
- After a Codex `failed` pass, `compact_session` gets the `log_offset` of a pass with no Claude session in the log. Check that it writes "compaction skipped" and that nothing fails.
- A second launch of the same slug: `rm -f "$RUNS_DIR/$slug-codex-"*` runs before the worktree exists. Use the new file names of the blocking fix.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (all symbols exist; the `$RUNS_DIR` use in `start_session` and the core size number are off)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `test/bootstrap-project-helpers.mjs` (chainSetup) and the readers of `.plans/auto-runs/*.md|*.log` (plan-lanes.mjs, insights.mjs, `--status`) are missing
- [ ] Wiring & registration matches the code: the Codex skills render with no change (verified); a root wrapper test for the selftest and the AGENTS.md.tmpl row sentence are missing
- [x] Scope stays inside the goal; no open decision is taken silently (the Insights `engines` field stays in the parent's `## Later`)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `/api/engines` keeps its 8a coverage, local dashboard with no sign-in)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (the process group is a non-blocking gap)
- [ ] Tests for logic changes respected (the selftest is not in `npm test`)
- [x] Docs: current state only respected
- [x] Contracts respected (values come from `ENGINE_STEPS` / `ENGINE_VALUES`)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in .claude/settings.json; no deny rule matches)

```
Update the plan at .plans/20261211-204950-codex-test-implement-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rename the Codex side files so that no reader takes them as runs. Use the 8a pattern: the -o last message as "<report dir>/<slug>-codex-<phase>.txt" and the Codex output as "<slug>-codex-<phase>.out". Update steps 3-6, 11 and 13, the Goal example and the Contracts. Or add the names to RUN_SIDE_REPORTS in the plan-lanes.mjs template, to the --status case list of auto-pipeline.sh and to the Insights *.log filter, and list those files under Affected files. (evidence: apps/dashboard/insights.mjs:575; skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:336-344; auto-pipeline.sh:1094)
2. Make the chain tests buildable. In codex_step() and the start_session loop, derive every path from the report argument ("${3%.md}-codex-…", as at auto-pipeline.sh:982 and :889), not from $RUNS_DIR (unbound in pipelineBash, test/bootstrap-project-helpers.mjs:50). Say that the plan base comes from basename "$3" and the base from $BASE_BRANCH. Extend chainSetup(): the worktree is a git repo with one commit, the report is under a .plans/auto-runs folder of that repo (checkReport, run-report.mjs:815-816), and a way passes the seventh argument. Add test/bootstrap-project-helpers.mjs to Affected files and Breaking changes. (evidence: test/bootstrap-project-helpers.mjs:216-236)
3. Add a root test that renders a repo and runs the rendered .claude/scripts/codex-step.selftest.mjs, and that asserts the new usageRows row and the allow rule, as test/ship-script.test.mjs and test/bootstrap-project-ship-rules.test.mjs do. npm test does not run files under skills/…/templates. (evidence: package.json:9; test/ship-script.test.mjs:18-29)

SHOULD FIX:
1. Say in step 11 that every command of codex_step() is guarded and that it returns 0, as run_suite_between() does (evidence: auto-pipeline.sh:881-882).
2. Use CODEX_STEP_TIMEOUT="${CODEX_STEP_TIMEOUT:-5400}" so that the env override and the test match the real script (evidence: test/bootstrap-project-helpers.mjs:50).
3. Move the end of the usage() range (sed -n '2,46p') by the number of header lines that step 9 adds (evidence: auto-pipeline.sh:120).
4. Make the launch block write "<phase> engine: claude (<reason>)" for both steps also in a fast run and with AUTO_PIPELINE_FRESH_SESSIONS=0, as the decision says. Pass the seventh argument only for a full chain (evidence: auto-pipeline.sh:1451-1455).
5. Start codex in its own process group and let the watchdog stop the group by PID (kill -- -<pgid>), so no sandboxed child keeps writing after a timeout.
6. Run codex-step.mjs and the lint loop under a ps mark "auto-pipeline codex: /skill-auto-pipeline <plan>", as the suite does, so pipelineLive() sees the run as live (evidence: auto-pipeline.sh:883-886; routes/project-runs.mjs:57-60).
7. Add a resume guard for a Codex step that still runs after the chain died: a pgrep -f check of the Codex prompt (a check, not a stop) or a started/ended marker, as in 8a (evidence: auto-pipeline.sh:1196-1205; skill-4-verify/SKILL.md:187).
8. Write the step 14 rule in @@IF MOD_DECISION_SHEET@@ / @@IFNOT@@ variants. Item 1 of needs-decision.md exists only with the sheet (evidence: needs-decision.md:5-14).
9. Add Codex replacements for the step gate (workflow-complete-step.sh), for scope full exit 1 or 2, and for a missing "Test (one file)" row (evidence: skill-2-implement/SKILL.md:74; unit-suite.md:22).
10. Say that the lint may rewrite files and that it runs the type check once per file, or run the type check once (evidence: post-edit-lint.sh:107-150).
11. Name the skipped services preflight in the decision "Codex implement runs before any Claude session" (evidence: core SKILL.md:64-68).
12. Add "the codex-step rows" to the row sentence of templates/core/AGENTS.md.tmpl:99, and list the file under Affected files.
13. Fix the run-usage reason. Lines that do not start with "{" are not unparsable (evidence: run-usage.mjs:96).
14. Give the command for the 15,337-byte core size. The repo copy measures 15,352.
15. Fix the "How to verify" grep -c line: it exits 1 when it prints 0.
16. Update the doc comment at engine-card.js:1.

ADD THESE EDGE CASES:
- The -o file in the main checkout cannot be written: every step falls back after its full work.
- The chain process dies while codex runs, and the owner resumes.
- The watchdog fires while a sandboxed test child runs.
- Codex test with scope exit 1 or 2, or no "Test (one file)" row.
- The pass cap of 12 is reached right after a Codex cut.
- compact_session after a failed Codex pass with no Claude session in the log.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
