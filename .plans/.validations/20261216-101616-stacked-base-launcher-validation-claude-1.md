**Validation round:** 1

## Plan validation: 20261216-101616-stacked-base-launcher.md

**Verdict:** APPROVE WITH CHANGES

The plan matches the code well. Every function, line, test and path it names exists as stated: `report_base()` (auto-pipeline.sh:159), `plan_base_line()` (:168), `base_problem()` (:184), `run_base_of()` (:194), `write_run_settings()` PR rules (:390-399), `--chat-rules` (:1304-1320), `--status` (:1327-1368), `--cleanup` (:1371-1430), `--resume` (:1433-1517), the option loop (:1520-1535), the `ONE_RUN_AT_A_TIME` check (:1537-1540), the sprint block (:1611-1635), `lanes_problem` (:1636), the worktree line (:1649-1650), `RUN_BASE` (:1676), the report header (:1693-1711) and the session prompt (:1769). It also checked `isRunBase` / `noteHeader()` / the report Base read in plan-lanes.mjs:321-356, `runBase()` / `localTarget()` / `localNoPr()` in features/pr/routes.mjs:402-441, `commitTo()` / `plan` / `report` / `launchRepo()` in test/bootstrap-project-run-base.test.mjs:18-37 and :407-460, `pipelineBash()` in test/bootstrap-project-helpers.mjs:48-54, `rebuildBody()` in run-report.mjs:662 (it changes only the marker regions), skill-5-ship Step 5 `## Summary` (SKILL.md:236) and `gh pr create --draft --base <base>` (:402), and ship.mjs `merge` (it takes any ref that does not start with `-`, :70, :178-181). Only test/bootstrap-project-run-base.test.mjs uses `launchRepo`/`commitTo` (grep of test/). `runBase()` has one consumer, `localTarget()`. One blocking problem: two of the tests cannot fail.

### Blocking issues

- [Tests / verify that cannot fail] The `--status`/`--cleanup` test and the `plan-lanes.mjs` test say that they "prove the Final base for landed". They use Final base `develop`, and `develop` is also what the code gives today when the report Base is wrong. Evidence: auto-pipeline.sh:1345-1346 and :1420-1421 (`{ [ -n "$rb" ] && [ -z "$(base_problem "$rb")" ]; } || rb="$BASE_BRANCH"`, so a report Base of `auto/<p>` already reads as `develop`); plan-lanes.mjs:355-356 (`planBase[...] = isRunBase(b) ? b : BASE`, so `auto/<p>` already gives `develop`). Why it breaks: both tests pass without step 6 (`--status`/`--cleanup` part) and without step 7. A broken Final base read would ship. Fix: use a sprint plan with Final base `sprint/demo`. (a) With the done file only on `origin/sprint/demo`, the run reads as landed and is stamped CLEANED with that commit. (b) With the done file only on `origin/develop`, it does not read as landed. Make the same change in the `runLanes()` case: Final base `sprint/demo` ships only from `origin/sprint/demo`. Keep the "no Final base line → develop" fallback case as it is.

### Non-blocking concerns

- [Steps / helper move] `launchRepo()` (run-base.test.mjs:407-460) calls the `git` arrow that is local to the test file (:14). test/bootstrap-project-helpers.mjs has no such helper (its exports, :12-318). `chainSetup({ git = false })` (helpers:253) has a parameter named `git`, so a new top-level `git` would be shadowed inside it. The rest is in the helpers already: `bootstrapRepo`, `writePlans`, `sleepMs`, `GIT_ID`, `assert`, `spawnSync`/`execFileSync`, `os`, `rmSync`, `existsSync`, `readdirSync`. Suggestion: step 1 says that a private git helper with another name (for example `gitOut`) moves with `launchRepo()`, and that run-base.test.mjs keeps its own `git` (later tests use it).
- [Steps / usage text] `usage()` prints the fixed lines 2-49 of the script (auto-pipeline.sh:128). Line 49 is the last header comment, and line 50 is `set -euo pipefail`. Step 3 adds one header line, so `--help` loses the last header line ("A failure stops the launch …"). Suggestion: step 3 also changes `usage()` to `2,50p`.
- [Edge / empty option] Step 3 sets `STACK_ON="${arg#--stack-on=}"`, and step 4 runs the stacked block only "when `STACK_ON` is set". With `--stack-on=` (empty), for example from a child-3 dashboard bug, the plan quietly runs as a normal run from `origin/<base>`, and its PR goes to the final base. Suggestion: keep a separate "option given" flag (or `${STACK_ON+x}`), and let `stack_problem ""` give the S1 reason.
- [Wrong data in the PR body / D13] D13 is listed as taken, but no step implements it. unit-suite.md:28 makes the Verification row `Test (full): batched — <base> (the dashboard runs the full suite on the tip of <base> after the merge)`, with `<base>` = `auto/<parent>` for a stacked run. Per D13, no suite runs on `auto/<parent>`, so the PR claims a check that never runs. Suggestion: add a step that names the Final base in that row when the report has a Final base line, or say in Context that the row text is accepted until child 2 moves the PR.
- [S5 / gh pr view] `gh pr view <branch>` can also return a merged or closed PR of that head branch. S5 handles only "no open PR". Suggestion: `gh pr view <base> --json number,state`, and use `#<n>` only when `state` is `OPEN`, else the no-PR text.
- [Scope / commit mode] The plan does not refuse `--stack-on` with `--full` or `--stop-at-verify`. In commit mode the PR body comes from phase-document-commit.md:59-83 (its own `## Summary` bullets) and not from skill-5-ship Step 5, so a stacked `--full` run gets no "Stacked on" line. Its hand-off still says `gh pr create --draft --base <base>` with `auto/<parent>` (:95). Suggestion: add the S5 line to the commit-mode bullets, or say that only `--to-pr` gets it.
- [plan-lanes side effect] Step 7 makes `baseOf()` give the Final base. So the "committed" files of a stacked run (plan-lanes.mjs:517, `origin/develop...auto/<slug>`) include all of the parent's files, and the advisory `blockedByActiveRun` names them for both runs. `lanes_problem` (auto-pipeline.sh:664-675) checks only unresolved names, so no launch is blocked. Suggestion: say in the plan that this is accepted (the files are really not on the final base yet).
- [decision-sheet base] Unattended, skill-5-ship Step 2 rebuilds the sheet with a bare `--base <base>` (SKILL.md:132). decision-sheet SKILL.md:24 maps only `sprint/` to `origin/`, and uses any other value that resolves locally as it is. A local `auto/<parent>` (the parent run's branch on this machine) can be older than `origin/auto/<parent>`, for example after the owner merged main into that PR on GitHub (D11). Then the rebuilt sheet compares with an old base. Suggestion: name this as a known gap, or treat `auto/` like `sprint/` there (one sentence plus a rendered-skill check).
- [Owner try by hand] Until child 4, the dashboard's Merge button on a PR with base `auto/*` merges into the parent branch, not into `main` (parent D7). The docs line of step 12 should tell the owner to merge the parent PR first and not to use Merge on the stacked PR yet.
- [Hard rules wording] The plan says the dashboard test uses `stopServer()`. apps/dashboard/test/dashboard-worktrees.test.mjs uses the shared server and `start`/`stop` of dashboard-helpers.mjs (:17). This is only wording; the new case should use the same helpers as its sprint neighbour (:115-159).
- [Not verified] Ticket #343 and the sprint `pipeline-diet-3b` were not checked on GitHub, because this review only reads files. A `gh issue view 343` proves the ticket.

### Edge cases the plan should address

- `origin/auto/<parent>` is deleted (the parent merged with "delete branch") before child 2 exists. A resume or the ship merge of the stacked run then fails on `git fetch origin auto/<parent>` (ship.mjs:178 `fetch failed`). The plan should say what the owner does (move the PR by hand and change the report Base to the Final base).
- `--stack-on` given twice: the last value wins in silence. Refuse it, or say so in the plan.
- `--stack-on` with an empty value (see above).
- A stacked launch where `auto/<parent>` is the branch of a live parent run: D1 belongs to child 3, but a launch by hand does not check it. A one-line note in docs is enough.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (helper move: the `git` dependency is not named)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (D13 is listed as taken, but no step implements it)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no HTTP endpoint is added; the one route change has a success case and a fallback case)
- [ ] Two tests cannot fail without their steps (Final base `develop` is the same as the fallback)
- [x] Restart after dashboard changes respected (step 14, Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (templates only; behaviour without `--stack-on` stays the same)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the new report line is added to references/contracts.md)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in .claude/settings.json; no deny rule matches; the test runs go through check-slot.mjs)

```
Update the plan at .plans/20261216-101616-stacked-base-launcher.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the --status/--cleanup test and the plan-lanes (runLanes) test able to fail. Use a sprint plan with Final base sprint/demo: the done file only on origin/sprint/demo reads as landed or shipped, and CLEANED is stamped with that commit; the done file only on origin/develop does not. Final base develop is the same as today's fallback, so these tests pass without steps 6 and 7. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1345-1346, :1420-1421; skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:355-356)

SHOULD FIX:
1. In step 1, say that launchRepo() needs the test-local git helper. Move a private copy with another name (for example gitOut) into test/bootstrap-project-helpers.mjs, because chainSetup's `git` parameter shadows the name. run-base.test.mjs keeps its own git. (evidence: test/bootstrap-project-run-base.test.mjs:14, :407-460; test/bootstrap-project-helpers.mjs:253)
2. In step 3, change usage() from sed -n '2,49p' to '2,50p', so that the new header line does not push the last header line out of --help. (evidence: auto-pipeline.sh:128, :49-50)
3. Refuse an empty --stack-on= value with the S1 reason. Use a separate "option given" flag, so that an empty value never makes a normal run. (evidence: plan step 3 and step 4 "when STACK_ON is set")
4. Implement D13 or say how it is handled. The Batched suite Verification row names <base> = auto/<parent> and says that the dashboard runs the suite there, which is false for a stacked run. Name the Final base in that row when the report has a Final base line, or say that this is accepted. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:28)
5. In S5 and step 8, read `gh pr view <base> --json number,state` and use #<n> only when the state is OPEN. Else write the no-PR text. (evidence: plan S5)
6. Say what --stack-on does in --full and --stop-at-verify mode. Commit mode writes its PR body from phase-document-commit.md, not from skill-5-ship Step 5, so it gets no Stacked on line. Add the line there, or limit the line to --to-pr. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md:59-95)
7. In step 12's docs line, tell the owner to merge the parent PR first and not to use the dashboard Merge button on a PR with an auto/ base yet (child 4). (evidence: parent plan D7)
8. Say that a stacked run's plan-lanes "committed" files include the parent's files (baseOf() is the Final base), and that this is accepted. (evidence: plan-lanes.mjs:517)
9. Correct the Hard rules line: dashboard-worktrees.test.mjs uses the shared server with start/stop of dashboard-helpers.mjs, not stopServer(). (evidence: apps/dashboard/test/dashboard-worktrees.test.mjs:17)

ADD THESE EDGE CASES:
- origin/auto/<parent> is deleted after the parent merges, before child 2: the resume or ship fetch fails. Say what the owner does.
- --stack-on is given twice: refuse it, or say that the last value wins.
- The skill-5-ship Step 2 decision-sheet rebuild passes a bare auto/<parent>. A local, older auto/<parent> branch resolves first (decision-sheet SKILL.md:24). Name it as a known gap, or map auto/ to origin/ as sprint/ is.
- A launch by hand on the branch of a live parent run (D1 is child 3): add a docs note.

Do not change anything the validation did not flag.
```
