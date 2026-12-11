**Validation round:** 2

## Plan validation: 20261211-204950-codex-test-implement-steps.md

**Verdict:** NEEDS REWORK (two small, local fixes; the rest of the round 1 fixes landed consistently)

Round 1 fixes checked and consistent across Goal, Decisions, Hard rules, Steps and Tests: the Codex file names (`-codex-<phase>.txt`, `-codex-<phase>.out`, `-codex-mark.json`, `-codex-lint.txt`, built from `${report%.md}`; the same six names in step 13's `rm -f` and `--cleanup`); the tag `auto-pipeline codex: /skill-auto-pipeline <plan> <phase>` (decision line 49, step 11, the chain test, and the resume `pgrep -f` of step 13 all use the same prefix; it holds `skill-auto-pipeline <slug>.md`, the mark of `pipelineLive()` in `apps/dashboard/routes/project-runs.mjs:59`); the process-group watchdog (decision line 50, Hard rules line 62, step 11, the timeout test with a child); the strict `finish` parse (step 6 and the selftest cases of step 7 match the Contracts block); `test/codex-step-script.test.mjs` (step 7a mirrors `test/ship-script.test.mjs:15-35`, it is inside the `npm test` glob `test/*.test.mjs`, `package.json:9`); the `@@IF MOD_DECISION_SHEET@@` / `@@IFNOT@@` variants of step 14 match `phase-implement-test.md:6-13`; the resume `pgrep -f` check sits next to the existing one (`auto-pipeline.sh` template lines 1196-1201).

### Blocking issues

- [Tests / wiring] Step 18 makes the chain worktree a separate repo (`git init`) but puts the report under `<dir>/main/.plans/auto-runs/`, "so `checkReport()` of `run-report.mjs` accepts the report". It will not accept it. — `skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:787-816`: `checkReport(cwd, report)` accepts only a report folder in `repoRunDirs(cwd)`, which is `<show-toplevel>/.plans/auto-runs` and `<dirname(git-common-dir)>/.plans/auto-runs`. With `wt` made by `git init`, both are `wt/.plans/auto-runs`; `<dir>/main/.plans/auto-runs` is neither (and `<dir>/main` is not a repo at all). Plan line 115 (Affected files) says "a git worktree", line 164 (step 18) says `git init`: the two disagree. — `codex-step.mjs check` and `finish` then exit 2 (bad call) in every Codex chain test, so the cases "both done", "lint", "failed hook check" cannot pass as written. — Fix: in `chainSetup()`, make `<dir>/main` a git repo with one commit (made-up file, test identity), make `wt` a `git worktree add` of it, and put the report, log and handoff under `<dir>/main/.plans/auto-runs/` (return that folder as `runs`); state which cwd `codex-step.mjs` uses for `checkReport()` (the `--worktree` folder, as in production where the worktree's common git folder is the main checkout). Run `test/bootstrap-project-suite-cut.test.mjs` too after the change (see the non-blocking item on consumers).

- [Tests / env leak] The new env values reach the tests of later runs. `pipelineBash()` spreads `process.env` (`test/bootstrap-project-helpers.mjs:53`), and 8a guards its two keys with `NO_ENGINE` for exactly this reason (`test/bootstrap-project.test.mjs:553-554`: "a pipeline run of this plan can have them set"). The plan adds `AUTO_PIPELINE_ENGINE_IMPLEMENT` / `AUTO_PIPELINE_ENGINE_TEST` to the launch env (step 1) but does not add them to `NO_ENGINE`, and `chainSetup()`'s `run()` (`helpers.mjs:235-237`) passes the env through. — After the merge, any run of this repo launched with `implement` or `test` on `Codex` exports `...IMPLEMENT=codex` to its sessions: the updated `engine_line` test (`line({})` expects `implement claude, test claude`) fails, and the existing chain tests that reach a `Test starts` cut call `codex_phase_for test` and add a reason line or start a Codex pass. The Final run of such a run fails on tests that have nothing to do with its plan. — Fix: add `AUTO_PIPELINE_ENGINE_IMPLEMENT: ''` and `AUTO_PIPELINE_ENGINE_TEST: ''` to `NO_ENGINE` in `test/bootstrap-project.test.mjs`; in `chainSetup()`'s `run()`, set both to `''` before `...env` (so a test can still ask for `codex`); do the same in `test/bootstrap-project-codex-steps.test.mjs`.

### Non-blocking concerns

- [Breaking changes] `chainSetup()` has more consumers than the plan lists. — `grep chainSetup`: `test/bootstrap-project-fresh-sessions.test.mjs`, `test/bootstrap-project-suite-cut.test.mjs`, `test/bootstrap-project.test.mjs:627`. The suite-cut test reads `s.runs` for the chain pid file (`test/bootstrap-project-suite-cut.test.mjs:191`) and runs `git init` + `git commit --allow-empty` in `s.wt` (lines 66-68). — List all three in **Breaking changes**, keep `runs` = the report folder, check that the re-`init` in a linked worktree still works, and run all three files in step 18 and in **How to verify** (`test/bootstrap-project-suite-cut.test.mjs` is missing there).
- [Discrepancy] Step 9 quotes `usage()` as `sed -n '2,44p'`; the template has `sed -n '2,46p'` (`auto-pipeline.sh` template line 120). — Quote the real range.
- [Edge case] `AUTO_PIPELINE_FRESH_SESSIONS=3`: `fresh_flag` prints ` --fresh-sessions` (template line 734), so `codex_phase_for` refuses with the reason "fresh sessions off", which is wrong (sessions are on, only not per step). Step 13 calls `codex_phase_for test` at launch only for a fast run or fresh sessions off, so with `3` the test switch gets no reason line at all (the 3-session chain has no `Test starts` cut). — Use a reason such as `fresh sessions not per step` and call it for test at launch whenever `fresh_flag` is not ` --fresh-sessions=all`.
- [Wiring] `start_session()` has no plan base, but `codex_phase_for` (`$4`) and `codex_step` (`$5`) need it inside the chain loop. — Say it comes from `basename "$3"`, as `run_suite_between()` builds its tag (template line 891).
- [Wiring] Step 11 does not say which `--base` it passes to `finish`; the handoff field is `git merge-base HEAD origin/<base>` (core SKILL.md line 105). — Pass `--base "origin/$BASE_BRANCH"`.
- [Edge case] `stays` exits 2 on a missing plan file (step 5); step 10 handles only exit 0 and 1. — Say that exit 2 keeps the step on Claude with the reason `stays: exit 2`.
- [Wiring] Step 10 gives a module-off stub only for `codex_phase_for`. Say that `codex_step()` is inside `@@IF MOD_CODEX@@` too (the rendering test wants no `codex exec` with the module off), and note that `CHAIN_FNS` with `codex_step` then works only on a codex-on render (`pipelineBash()` does `src.match(...)[0]`, `helpers.mjs:51`; the example has `"codex": true`, `references/bootstrap.example.json:148`).
- [Tests] The rendering test asserts the text `never edit a file under .claude/, .vscode/ or .codex/`, but the mirrored Limits line is ``Never edit a file under `.claude/`, `.vscode/` or `.codex/`.`` (`templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:25`). — Assert the exact rendered text.
- [Browser test] The test dashboard runs "with a throwaway `HOME`". The run's allow rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`.claude/scripts/auto-pipeline.sh:78`): a command that starts with `HOME=` does not match it. — Write the command as `DASH_PORT=<port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 HOME=<dir> node apps/dashboard/server.mjs`. The `/api/state` read before the first click: the only curl rule is `Bash(curl -s -o /dev/null -w *)`; not verified that the browser-test scripts read the body; name the tool that reads it.
- [Not verified] `set -m` in a subshell of a non-interactive bash (macOS bash 3.2) to give Codex its own process group: not verified by reading. The timeout test of the plan (fake codex with a child `sleep 30`, both PIDs gone) proves it; keep that test.
- [Scope] `codex-step.mjs` and its two Commands rows render in every project (core), also with the codex module off. Acceptable (8a pattern of core scripts), but the step 19 checklist row could say "unused without the codex module".
- [Unused output] `finish` prints `questions: <n>`, but no step reads it (the open question goes through `stays` and the handoff file). Drop it or name its reader.

### Edge cases the plan should address

- Environment of the test runner holds `AUTO_PIPELINE_ENGINE_IMPLEMENT/TEST=codex` (blocking item 2) — every later Codex run of this repo runs this test suite.
- `AUTO_PIPELINE_FRESH_SESSIONS=3` with a `codex` switch — the reason line and its text.
- `stays` exit 2 (plan file missing in the worktree).
- A Codex pass that is the last pass of the chain (`failed`): `compact_session` then finds no session after the offset and writes "compaction skipped" — fine, but say the offset and start mark of a Codex pass are reset like a Claude pass, so the compaction never picks an older Claude session by mistake.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (usage range 44 vs 46; chainSetup worktree text disagrees)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) (`chainSetup()` consumers incomplete)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered) (checkReport vs the test worktree)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; local dashboard, no sign-in)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the tests exist, but two of them cannot pass as specified)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261211-204950-codex-test-implement-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 18 (and the Affected files line of test/bootstrap-project-helpers.mjs), make <dir>/main a git repo with one commit (made-up file, test identity) and make the chain worktree a `git worktree add` of it, with the report, log and handoff under <dir>/main/.plans/auto-runs/ (returned as `runs`). Say that codex-step.mjs runs checkReport() with the --worktree folder as cwd. A separate `git init` worktree makes repoRunDirs() list only wt/.plans/auto-runs, so checkReport() refuses the report and check/finish exit 2. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:787-816; plan lines 115 and 164)
2. Add AUTO_PIPELINE_ENGINE_IMPLEMENT: '' and AUTO_PIPELINE_ENGINE_TEST: '' to NO_ENGINE in test/bootstrap-project.test.mjs, set both to '' in chainSetup()'s run() env before ...env, and do the same in test/bootstrap-project-codex-steps.test.mjs, so a later run launched with a codex switch does not break these tests. (evidence: test/bootstrap-project-helpers.mjs:53 and 235-237; test/bootstrap-project.test.mjs:553-554)

SHOULD FIX:
1. List all chainSetup() consumers under Breaking changes (test/bootstrap-project-fresh-sessions.test.mjs, test/bootstrap-project-suite-cut.test.mjs, test/bootstrap-project.test.mjs), keep `runs` = the report folder, and run the suite-cut file in step 18 and in How to verify. (evidence: test/bootstrap-project-suite-cut.test.mjs:66-68, 191)
2. Quote the usage() range as sed -n '2,46p'. (evidence: auto-pipeline.sh template line 120)
3. For AUTO_PIPELINE_FRESH_SESSIONS=3, use a correct reason (for example "fresh sessions not per step") and write the test reason line at launch whenever fresh_flag is not " --fresh-sessions=all". (evidence: auto-pipeline.sh template lines 731-737)
4. Say that start_session derives the plan base for codex_phase_for and codex_step from basename "$3", as run_suite_between does. (evidence: auto-pipeline.sh template line 891)
5. Pass --base "origin/$BASE_BRANCH" to codex-step.mjs finish in step 11. (evidence: core SKILL.md line 105)
6. In step 10, treat `stays` exit 2 as "stay on Claude" with the reason "stays: exit 2".
7. Say codex_step() is inside @@IF MOD_CODEX@@ (no codex exec with the module off). (evidence: test/bootstrap-project-helpers.mjs:51)
8. Make the rendering test assert the exact Limits text "Never edit a file under `.claude/`, `.vscode/` or `.codex/`." (evidence: templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:25)
9. In the Browser test, write the start command with HOME=<dir> after DASH_PORT=..., so it matches the run rule Bash(DASH_PORT=* node apps/dashboard/server.mjs*), and name the tool that reads /api/state before the first click. (evidence: .claude/scripts/auto-pipeline.sh:78)
10. Drop the `questions: <n>` output of finish, or name its reader.

ADD THESE EDGE CASES:
- The test runner's env has AUTO_PIPELINE_ENGINE_IMPLEMENT/TEST=codex (a later Codex run of this repo).
- AUTO_PIPELINE_FRESH_SESSIONS=3 with a codex switch.
- stays exit 2 (plan file missing in the worktree).
- A Codex pass resets log_offset, start_mark and cuts_before like a Claude pass, so compact_session never compacts an older Claude session after a failed Codex pass.

Do not change anything the validation did not flag.
```
