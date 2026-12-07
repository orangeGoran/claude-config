# Plan: Fewer full unit-suite runs — reuse after any merge, scoped tests when no listed path changed

- **Base**: main
- **Parent**: .plans/20261201-163114-pipeline-diet-2-parent.md
- **Tickets**: #73
- **Sprint**: pipeline-speed
- **Waits for**: claude-config plan 20261206-151536-handoff-default merged

## Goal

Plan 5 of the parent plan. A pipeline run runs the full unit suite ("Test (full)") at most about 2 times: once in the test step, and again only when a file changed that can break tests outside its own test files. Today the unit suite runs again after each review fix, after each merge of the base that brought commits (also when the merge brought only `.plans/` files) and in the finish step.

Evidence: run d614df24 (`.plans/auto-runs/20261206-151536-handoff-default.md`, local and gitignored; #55, a change only under `skills/bootstrap-project/` and `test/bootstrap-project.test.mjs`) took 5 h, about 4.5 h of it waiting for test runs of 20–38 min each. Its Timeline: test step full run (21:22), regression gate run 1 and run 2 (22:35, 23:10; run 1 failed in `conductor.test.mjs`, a file the change does not read), ship full run after the merge, again after a failure in `watcher.test.mjs` (00:30, 01:10), and finish part 3 (01:50) with the line `suite-mark check full: unchanged, but a merge that brought commits always runs Test (full)`. Smart re-runs (plan 2, PR #66) skip only the end-to-end suite.

Example, step by step (this repo after the upgrade, with the answer `pipeline.fullPaths: ["^apps/", "^scripts/", "^package\\.json$"]`):

1. 21:00 — the test step runs `npm test` once (green) and records the mark: `suite mark: full recorded (11 files)`.
2. 22:30 — the review loop changed `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md` (not committed yet). The Unit-suite gate runs `node .claude/scripts/suite-mark.mjs check full --report <report>` → exit 1 (`changed: skills/…/skill-5-ship/SKILL.md`). Then `node .claude/scripts/suite-mark.mjs covers full --report <report>`: no changed file matches the list; the base name `SKILL.md` is not unique in the repo, so the name key is the folder name `skill-5-ship`; the test files that hold that text are `test/bootstrap-collect-run.test.mjs` and `test/bootstrap-project.test.mjs` (measured: `grep -rlF skill-5-ship test apps/dashboard/test apps/scout/test`), plus the test files of the other files of the change. It exits 0 and prints `not covered: 1 changed files, none matches a full-suite path`, `scoped: <k> test files` and one test file per line. The gate runs `node --test <those files>` (minutes, not 35). Timeline `regression gate: scoped — <k> test files, <counts> (suite-mark covers)`.
3. 23:14 — ship merges `origin/main`: 4 commits that changed `AGENTS.md`, `docs/roadmap.md` and `apps/dashboard/router.mjs`. Ship runs the type check and the lint rows (here "not available yet"), the scoped tests of the files that both sides changed, then `check full` → exit 1, `covers full` → exit 1 (`covered: apps/dashboard/router.mjs`) → `npm test` (the second full run), wrapped in `start` / `record`.
4. 01:12 — finish part 3 merges 1 commit that changed only `.plans/` files. `check full` → exit 0 (`unchanged since 01:10`) → no run; Verification row `Test (full): reused — green run at 01:10, no counted file changed (suite-mark)`.
5. A project with no `pipeline.fullPaths`: in step 2 `covers full` exits 2 (`no full-suite paths: …`) → the full suite runs, as today. Step 4 (exit 0 of `check full`) skips in every project: the counted files are the same as in the green run.

## Context

- Parent plan sections: Goal; Decisions taken by the owner (2026-12-01: "Run a full suite again only when a counted file changed since its last green run"; Q1 A: content hash in `suite-mark.mjs`); Decisions 2026-12-06 (plan 2 Q1 A: `pipeline.e2ePaths`, empty = today's behaviour); Decisions 2026-12-07 (2A: this plan); Plans 1, 2 and 4.
- Decisions taken for this plan: the owner's request (2A, 2026-12-07): ideas (1) to (4) of #73; see **Decisions taken for the owner**.
- Open decisions this plan does not take: a flaky failure in a file the change does not read reruns the whole suite today (2 of the 6 full runs of d614df24). A rule that reruns only the failed files is not in this plan; it is listed under the parent's Open decisions.
- Another open plan edits the same template paragraphs: `.plans/20261206-153317-check-slots.md` (parent `20261206-114057-parallel-runs-parent.md`; auto-pipeline item 3 and the Test gate, ship Step 3, finish item 8, `contracts.md`, `checklist.md`, `bootstrap.example.json`, `render.mjs`). Both wait for PR #70. They have no code dependency on each other, so neither waits for the other; the one that merges second takes the other's text with `/merge-parent`.

## Decisions taken for the owner

- New answer `pipeline.fullPaths` (a list of regular expressions, the same shape and checks as `pipeline.e2ePaths`), read by `suite-mark.mjs covers full` when it runs. No answer or an empty list = today's behaviour (the full unit suite runs after each change). Reason: the owner's idea (3) and (4); the same shape as plan 2 Q1 A keeps one rule for both suites.
- `check full` exit 0 skips the unit suite also after a merge that brought commits and in a ship retry, in every project (no answer needed). Reason: exit 0 means that every counted file has the same content as in the green run (`changedEntries()` compares every path that differs from the mark's base, so the files a merge brought are counted); only `.plans/`, `changelog.d/` and the version field are not counted, the same rule that plan 1 uses for every reuse today. This is idea (2).
- `suite-mark.mjs` picks the scoped test files, not the model. Reason: round 1 found that a model-run `git grep` has no allow rule (render.mjs leaves `git grep` out on purpose) and that a base-name match picks wrong files. A script gives the same answer each time and has self-tests.
- The selection rule (in `covers full`):
  - Repo files = `git ls-files -z` plus `git ls-files --others --exclude-standard -z` (tracked and untracked, not ignored).
  - Scope paths = the paths of `changedPaths(root, mark.base)` that are not ignored and whose entry now (`entryOf(root, p, mark.versionFile, mark.base)`) differs from `baseEntry(root, mark.base, p, mark.versionFile)`: the files of the change (committed or not, untracked included) and the files that merges brought since the mark's base. A version-only raise of the version file is not in the scope. "Must-test paths" = the paths of `changedEntries()` (changed since the green full run).
  - Test files = the repo files that exist, whose path matches `TEST_FILE_RE` = `/(^|\/)__tests__\/|[._-](test|spec)\.[^/]+$/`, and that are not end-to-end files: no path segment or name part `e2e` (`/(^|[\/._-])e2e([\/._-]|$)/`) and no match of `pipeline.e2ePaths`. Contracts and the checklist say that other test names (`test_*.py`, `*Test.java`) are not found, so such a project gets the full suite (`no test`).
  - The tests of a path: the path itself when it is a test file that exists; else the test files whose text holds its name key (case-sensitive). The name key is the base name without its last extension (`router.mjs` → `router`, so an import without the extension also matches); when another repo file has the same base name, the key is the parent folder name (`skill-5-ship/SKILL.md` → `skill-5-ship`); a file at the repo root whose base name is not unique has no key. A key shorter than 3 characters, or no key, finds no test.
  - A deleted test file needs no test (deleting a test cannot break another test). Every other must-test path needs at least one test file.
  - Fallback to the full suite (exit 1), in this order: a must-test path matches `pipeline.fullPaths`, or its entry is a submodule whose content is not known (`covered: …`, as `covers e2e`); a must-test path has no test (`no test: …`); the scoped set holds half or more of all test files (`too many tests: <k> of <n> test files`); a selected test file name holds a newline (`odd test file name: …`).
  - Reason: the owner's idea (3) names both the merged files and the files of the change; a path with no test never passes unchecked (Codex round 1); the end-to-end files belong to the end-to-end suite and fail under the unit runner (Claude round 2).
- Known limit of a name match: a test that reaches a changed file only through another module and never names it is not selected. The project's answer covers this: `pipeline.fullPaths` lists the shared code that other modules import (for this repo: everything under `apps/` and `scripts/`). Reason: this is the owner's idea (3) ("the full unit suite only when a project answer says the changed paths need it"); a full dependency graph needs a parser per language, which the no-dependency rule and the generic templates do not allow. The first upgraded runs (step 11) watch for a scoped run that missed a failure.
- When "Test (one file)" is "not available yet", the scoped branch runs "Test (full)". Reason: no scoped command exists.
- A scoped run records no full mark: the next gate compares with the last full mark again. A failed scoped run counts toward the failure budget like a failed full run and is never written as `skipped`. Reason: only a full green run proves the whole suite.
- The PR-body Verification row for a scoped run is `Test (full): skipped — <covers first line>; scoped: <k> test files, <counts> (suite-mark covers)`, counted under skipped in the `Checks:` line, the same as the end-to-end row of plan 2. Reason: one rule for both suites.
- A "Test (full)" command in the plan's How to verify list is met by the Unit-suite gate on the same tree (full, reused or scoped); the Timeline line says which. Reason: plans list `npm test` as the general check, and the gate is the unit-suite rule of the run; the line makes the scoped case visible.
- Idea (1) "the full unit suite once in verify" is met by the test step's full run plus the scoped regression gate. The test step keeps its full run as the evidence of the change. Reason: moving the one full run after the review would leave the review loop with no full baseline.
- "Do not change test files" (owner) is read as: no speed work on the slow test files (#69, #57, #58). The run adds and changes assertions in `test/bootstrap-project.test.mjs` and the template `suite-mark.selftest.mjs`, as the hard rule "Tests for logic changes" asks.
- The answer of this repo (`.claude/bootstrap.json`, owner, by hand after the merge): `"fullPaths": ["^apps/", "^scripts/", "^package\\.json$"]`. Reason: `apps/dashboard/server.mjs` imports most dashboard modules and the dashboard tests start the server, so a change under `apps/` can break many test files.
- Root `AGENTS.md` is not edited by the run: its suite-mark Commands rows are rendered (`render.mjs` usage rows) and come with this repo's bootstrap upgrade, together with the `.claude/scripts/suite-mark.mjs` copy that accepts `covers full`. Reason: the row must not name a command before the repo's own script has it (round 1).
- The plan waits for PR #70 (handoff default) to merge. Reason: #70 changes the same paragraphs of the `skill-5-ship`, `skill-3-test` and `skill-auto-pipeline` templates (`gh pr diff 70 --name-only`), as the parent says for plan 4 after plan 2. Step 0 reads the merged text first.

## Hard rules

- **Restart after dashboard changes.** Not touched: no file under `apps/dashboard/` changes.
- **No npm dependencies.** `suite-mark.mjs` keeps only Node built-ins (`node:fs`, `node:child_process`); `package.json` does not change.
- **Public repo: no private data.** The templates stay generic: the example answer in `references/bootstrap.example.json` uses generic paths (`^src/shared/`, `^package\\.json$`). The run report d614df24 is cited by name only; it is gitignored.
- **Global rules affect every project.** The change is in `skills/bootstrap-project/` (templates, `render.mjs`, references); projects get it only through their bootstrap upgrade. A project without `pipeline.fullPaths` keeps today's unit-suite runs, except the `check full` exit 0 reuse after a merge, which uses the same counted-file rule as every reuse today.
- **Never stop processes by name.** Not touched: the plan starts and stops no process.
- **Tests for logic changes.** `suite-mark.mjs` `covers full` and the test selection get self-tests in the template `suite-mark.selftest.mjs`; `render.mjs` `checkParams()` and the rendered skill texts get tests in `test/bootstrap-project.test.mjs`.
- **Docs: current state only.** `references/contracts.md`, `references/checklist.md` and the `docs/roadmap.md` line describe the current state, one line per row.

## Contracts

- New answer `pipeline.fullPaths[]` in `.claude/bootstrap.json` (list of regular expression texts, optional). Consumers: `suite-mark.mjs covers full` (reads it when it runs), `render.mjs` `checkParams()` (validates it), `references/contracts.md`, `references/checklist.md`, `references/bootstrap.example.json`.
- CLI change: `node .claude/scripts/suite-mark.mjs covers <e2e|full> --report <report .md>`. `covers e2e` keeps its output and exit codes byte for byte. `covers full`:
  - exit 0 → line 1 `not covered: <n> changed files, none matches a full-suite path`, line 2 `scoped: <k> test files`, then each test file on its own line (all of them, sorted, no limit);
  - exit 1 → one line: `covered: <list>`, `no test: <list>`, `too many tests: <k> of <n> test files` or `odd test file name: <name>` (`<list>` in the `listPaths()` form);
  - the Commands row reads `node .claude/scripts/suite-mark.mjs covers <suite> --report <report .md>` with the title "Suite mark: covers (pipeline runs; suite e2e or full)": a `|` inside a table cell would split the table (`render.mjs` escapes pipes in cells for this reason, and the suite-mark Commands test checks that no cell holds one);
  - exit 2 → `no full-suite paths: pipeline.fullPaths in .claude/bootstrap.json is empty` (missing or empty list), a bad answers file or pattern, no mark, a bad mark or an error.
  - Any suite other than `e2e` and `full` → usage, exit 2. `covers` still only reads.

## Reference implementation

- Closest existing pattern: plan 2 Smart re-runs (`.plans/done/20261205-220702-smart-re-runs.md`, PR #66): `covers e2e` and `pipeline.e2ePaths`.
- Files read end to end (the parts named): `templates/core/dot-claude/scripts/suite-mark.mjs` (`changedPaths()`, `changedEntries()`, `ignored()`, `listPaths()`, `show()`, `e2ePathsOf()`, `coveredPaths()`, `parseArgs()`, `main()`), `templates/core/dot-claude/skills/skill-5-ship/SKILL.md` Step 3 ("Reuse of a green suite", "After a merge that brought commits"), `templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md` (`## Phases` item 3 Verify: the regression gate, the "Run every command in the plan's …" bullet; item 5 Decision sheet, sub-item 5 **Test gate**), `templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md` (Part 1 item 8, Part 3), `scripts/render.mjs` `checkParams()` (the `pipeline.e2ePaths` block) and the suite-mark Commands rows, `references/contracts.md`, `references/checklist.md`, `test/bootstrap-project.test.mjs` (the suite-mark tests).
- Mirror: `e2ePathsOf(root)` → `suitePathsOf(root, suite)` (keys `e2e` → `e2ePaths`, `full` → `fullPaths`; `e2ePathsOf(root)` stays as `suitePathsOf(root, 'e2e')`); the `covers` branch of `main()` → the same branch with the key and message of the suite; `checkParams()` `pipeline.e2ePaths` block → the same block for `pipeline.fullPaths`; ship/verify end-to-end flow (`check e2e` → `covers e2e`) → unit flow (`check full` → `covers full` → scoped or full).
- Deviations: `covers full` also selects test files (`scopedTests()`), which `covers e2e` does not — the scoped branch needs a list that a headless run can get with no extra allow rule. Its exit 0 prints every test file, one per line — `listPaths()` stops at 20. The unit flow's skip branch still runs scoped tests (the end-to-end skip runs nothing) — a unit-suite skip with no test at all would leave review fixes untested. The gate text moves into its own `## Unit-suite gate` section of `skill-auto-pipeline` — three places run it, and one text keeps them the same.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` — modified: `suitePathsOf()`, `TEST_FILE_RE`, `nameKey()`, `scopedTests()`, `covers` for `e2e` and `full`, header comment and `USAGE`.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs` — modified: `covers full` cases; the case "covers takes only the suite e2e …" now expects `covers full` to work and `covers unit` to give usage.
- `skills/bootstrap-project/scripts/render.mjs` — modified: `checkParams()` validates `pipeline.fullPaths`; the Commands row "Suite mark: covers" shows `covers <suite>` (title names "suite e2e or full").
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md` — modified: new section `## Unit-suite gate`; the regression gate, the plan-verification bullet and the Test gate use it.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md` — modified: Step 3 "Reuse of a green suite" and "After a merge that brought commits" (unit flow for both merge outcomes and the retry); the exception sentence; the PR-body Verification row and the `Checks:` rule.
- `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md` — modified: Part 1 item 8 uses the unit flow of `skill-5-ship` Step 3.
- `skills/bootstrap-project/references/contracts.md` — modified: new row `pipeline.fullPaths[]` (it names `covers full`); the `pipeline.e2ePaths[]` row stays.
- `skills/bootstrap-project/references/checklist.md` — modified: a row "The paths whose change needs the full unit suite"; the `suite-mark.mjs` row.
- `skills/bootstrap-project/references/bootstrap.example.json` — modified: `pipeline.fullPaths` example.
- `test/bootstrap-project.test.mjs` — modified: `checkParams` case for `pipeline.fullPaths`; the expected Commands row; the tests that read the moved texts (see **Breaking changes**); new assertions for the unit flow in ship, auto-pipeline and finish.
- `docs/roadmap.md` — modified: the "Pipeline diet 2" line names plans 4 and 5 in their current state.
- `changelog.d/20261207-unit-suite-reruns.yaml` — new: release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The new answer is read by `suite-mark.mjs` from `.claude/bootstrap.json` when it runs (as `pipeline.e2ePaths`). The allow rule `Bash(node .claude/scripts/suite-mark.mjs *)` (`render.mjs` `SUITE_MARK_RULE`, `.claude/settings.json`) already matches `covers full`; the scoped run uses the "Test (one file)" row, which has its rule today. No `git grep` and no new allow rule.

## Breaking changes

- `suite-mark.mjs covers`: accepts `full` in addition to `e2e`; `covers e2e` output unchanged. Callers: the `skill-auto-pipeline` and `skill-5-ship` templates (updated here), `test/bootstrap-project.test.mjs`, the template self-test.
- Template self-test "covers takes only the suite e2e and no --base or --version-file" expects `covers full` → usage, exit 2; step 2 changes it to `covers unit`.
- `test/bootstrap-project.test.mjs` tests that read the texts this plan moves or changes (step 8 updates each):
  - "the suite-mark start lines take --version-file only with a version bump; no leftover @@" (it expects `startOf(def.repo, 'skill-auto-pipeline').length` to be 2, one for the gate and one for item 5.5; after the move the rendered skill has 1, in `## Unit-suite gate`);
  - "the pipeline checks a suite mark before each full run: test step, regression gate, verify commands, test gate" (it reads the regression gate between `is the regression gate` and `Run every command in the plan`, and item 5.5 between `5. **Test gate.**` and `6. **After the commit**`);
  - "ship: one end-to-end flow (check e2e, then covers e2e) for both merge outcomes; the skipped row counts as skipped" (it asserts `after a merge that brought commits, "Test (full)" always runs.`);
  - "ship reuses a green suite after "Already up to date" when suite-mark check exits 0; lint and the type check still run" (it reads the reuse paragraph that step 5 rewrites);
  - "ship: after a merge that brought commits, the checks run in order from the merge commit, also on a retry" (its order list asserts the bullet `- "Test (full)".` and the retry sentence);
  - "suite-mark.mjs ships as a core script: its self-test passes, Commands rows and allow rules" (the expected covers row).
- `skill-5-ship`: the sentences `a retry never reuses "Test (full)"` and `in that retry case, the "Test (full)" reuse of the paragraph above does not apply` are removed together, so the retry has one rule (the unit flow).
- `e2ePathsOf()` keeps its name and behaviour (the self-test imports it).

## Steps

0. Read the merged texts of `skill-5-ship`, `skill-auto-pipeline`, `skill-3-test` and `skill-6-finish` templates on the base (after PR #70) and the tests named in **Breaking changes**. Where #70 moved a sentence that a step quotes, apply the step to the moved sentence.
1. `templates/core/dot-claude/scripts/suite-mark.mjs`: add `suitePathsOf(root, suite)` (a map `{ e2e: 'e2ePaths', full: 'fullPaths' }`; the body of today's `e2ePathsOf()` with the key and the messages `pipeline.<key> …`); make `e2ePathsOf(root)` return `suitePathsOf(root, 'e2e')`. In `parseArgs()`, accept `covers` with suite `e2e` or `full`. Update the header comment and `USAGE` (`covers <e2e|full>`).
2. Same file: add `existsSync` to the `node:fs` import; add `TEST_FILE_RE`, `E2E_PART_RE`, `nameKey(path, baseNameCount)` and `scopedTests(root, mark, e2ePatterns)` with doc comments, as **Decisions taken for the owner** (selection rule) says: the repo files come from `git ls-files -z` plus `git ls-files --others --exclude-standard -z`; the test files are filtered by `TEST_FILE_RE`, `E2E_PART_RE`, the `pipeline.e2ePaths` patterns (`suitePathsOf(root, 'e2e')`; an error there → exit 2) and `existsSync`; each test file is read once (`readFileSync`, utf8). `scopedTests()` returns `{ tests }` or `{ reason }` (one of `no test: …`, `too many tests: …`, `odd test file name: …`). In `main()`'s `covers` branch for `full`: empty list → `no full-suite paths: …`, exit 2; a hit → `covered: …`, exit 1; else `scopedTests()`; a reason → print it, exit 1; else print the three-part exit 0 output of **Contracts**. In the template self-test, change the case "covers takes only the suite e2e …" to expect `covers unit` → usage, exit 2, and add the `covers full` cases of **Tests**. Run `node --test skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs`.
3. `scripts/render.mjs` `checkParams()`: after the `pipeline.e2ePaths` block, the same checks for `pipeline.fullPaths` (list of texts, no empty pattern, valid `RegExp`). Change the Commands row "Suite mark: covers (pipeline runs)" to the title "Suite mark: covers (pipeline runs; suite e2e or full)" and the command `` `node .claude/scripts/suite-mark.mjs covers <suite> --report <report .md>` `` (no `|` in a cell).
4. `templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md`: add the section `## Unit-suite gate` right before `## Phases` (unattended with `--report`; a "Test (full)" row that is "not available yet" is skipped as today; `<gate>` is the Timeline prefix of the caller):
   - (a) `node .claude/scripts/suite-mark.mjs check full --report <report>`; exit 0 → no run, Timeline `<gate>: skipped — <its output>`.
   - (b) Exit 1 → `node .claude/scripts/suite-mark.mjs covers full --report <report>`, Timeline `<gate>: covers full exit <code> — <first line>`. Its exit 0 and "Test (one file)" available → run "Test (one file)" with the test files it printed: put them all in place of the row's file placeholder in one call when the row ends with that placeholder (for example `node --test <file>`), else one call per file. All pass → Timeline `<gate>: scoped — <k> test files, <counts> (suite-mark covers)`; no full run, no mark. A failure counts toward the failure budget like a failed full run; after a fix round the gate runs again from (a).
   - (c) Any other exit (1 or 2 of `covers full`, 2 of `check full`), or "Test (one file)" "not available yet" → the full run, started in the background with a 2-hour limit and wrapped in `start` / `record` (move the `@@IF HAS_VERSION_BUMP@@` / `@@IFNOT HAS_VERSION_BUMP@@` start sentences and the record sentence here from the regression gate).
   Then in `## Phases` item 3 (Verify), the regression gate becomes "run the Unit-suite gate with `<gate>` = `regression gate`"; in the "Run every command in the plan's …" bullet, a "Test (full)" command is met by the Unit-suite gate on the same tree (`<gate>` = `Test (full)`; when the regression gate already ran on this tree, its result counts and the Timeline says so); in item 5 (Decision sheet) sub-item 5 **Test gate**, "Test (full)" becomes the Unit-suite gate with `<gate>` = `test gate: Test (full)` (delete its own start/record sentences). The end-to-end part of the "Run every command …" bullet says "wrapped in `start` and `record` as in the Unit-suite gate (suite `e2e`)" in place of "as in the regression gate".
5. `templates/core/dot-claude/skills/skill-5-ship/SKILL.md` Step 3:
   - "Nothing is pushed …": rewrite the "One exception" sentence to "One exception: a unit suite that `suite-mark.mjs check full` reports unchanged, or that `suite-mark.mjs covers full` reports not covered and whose scoped tests passed, after either merge outcome and in a retry (below)."; keep the end-to-end sentence ("A second: …").
   - "Reuse of a green suite": rewrite its opening condition so the "Test (full)" part applies unattended with `--report` after both merge outcomes and in a retry (delete "after a merge that printed "Already up to date" (Step 2) and with no `<merge>` (… a retry never reuses "Test (full)")" for the unit part; the end-to-end part keeps its own condition). Before "Test (full)" run the unit flow — `check full` exit 0 → reuse (the existing `reused` row); exit 1 → `covers full`; its exit 0 and "Test (one file)" available → run it with the printed test files, PR-body row `Test (full): skipped — <covers first line>; scoped: <k> test files, <counts> (suite-mark covers)`; any other exit → run "Test (full)". Unattended with `--report`, each full "Test (full)" run of Step 3 is wrapped in suite marks, as the Unit-suite gate of `skill-auto-pipeline` does: right before it `node .claude/scripts/suite-mark.mjs start full --report <report> --base origin/<base>` (with ` --version-file @@CHANGELOG_VERSION_FILE@@` inside `@@IF HAS_VERSION_BUMP@@`, without it inside `@@IFNOT HAS_VERSION_BUMP@@`), right after it passed `node .claude/scripts/suite-mark.mjs record full --report <report>`; a failed run records nothing. Then finish's `check full` compares with ship's tree. Replace `after a merge that brought commits, "Test (full)" always runs.` by `after a merge that brought commits, "Test (full)" follows the unit flow above.`
   - "After a merge that brought commits": delete `in that retry case, the "Test (full)" reuse of the paragraph above does not apply, and` (keep the rest of that sentence: a check that changes a tracked file is handled as after a merge that brought new commits). The bullet "Test (full)" becomes "The unit flow of the paragraph above (unattended with `--report`), else "Test (full)"."
   - Keep the "BLOCKED: a check changed <file> on an unchanged tree" rule. In the Step 5 `Checks:` rule and the Verification table hint, name the `Test (full)` row that ends with `(suite-mark covers)` as skipped, as the end-to-end row.
6. `templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md` Part 1 item 8: "Run the unit flow of `skill-5-ship` Step 3 (read that file; unattended with `--report`), else `Test (full)` once." Keep the failure rule (2 tries, `FAILED: finish`). Part 3 already runs ship Step 3, so it gets the flow with no edit.
7. References: `references/contracts.md` — add row `pipeline.fullPaths[]` | list | no | "Regular expression texts of the paths whose change can break tests outside their own test files: shared code that other modules import, test config and helpers, the manifest and the lockfiles. `suite-mark.mjs covers full` reads them when it runs (a hand edit counts at once; then `render.mjs <repo> --rehash`). When no file changed since the last green unit run matches and each changed file has a test file that names it (`*.test.*`, `*.spec.*`, `__tests__/`; other test names, for example `test_*.py` or `*Test.java`, are not found, so the full suite runs), verify, ship and finish run those test files in place of "Test (full)". Never an empty pattern. Empty = the unit suite runs after each change". `references/checklist.md` — a row "The paths whose change needs the full unit suite" with `pipeline.fullPaths` and the same text in short, and the `suite-mark.mjs` row text "matches the changed files against `pipeline.e2ePaths` (`covers e2e`) or `pipeline.fullPaths` (`covers full`)" (no `|` inside a cell). `references/bootstrap.example.json` — `"fullPaths": ["^src/shared/", "^test/helpers/", "^package\\.json$", "^pnpm-lock\\.yaml$"]` in `pipeline`.
8. `test/bootstrap-project.test.mjs`: update the tests named in **Breaking changes** to the new texts, and add the cases of **Tests**. Run `node --test test/bootstrap-project.test.mjs`.
9. `docs/roadmap.md`: the "Pipeline diet 2" line says five plans; plan 4 (handoff default) built; plan 5 (unit-suite re-runs, `.plans/20261207-093511-unit-suite-reruns.md`) in its current state.
10. Add the release note with `/changelog-entry` (`changelog.d/20261207-unit-suite-reruns.yaml`, `audience: internal`; the developer note names `pipeline.fullPaths` and says that projects get it with their bootstrap upgrade); run `node .claude/scripts/changelog-validate.mjs --base origin/main`.
11. Open points for the PR body (not run steps): this repo's `.claude/bootstrap.json` gets `"fullPaths": ["^apps/", "^scripts/", "^package\\.json$"]`, and its `.claude/` copies and the root `AGENTS.md` Commands row come with its bootstrap upgrade (owner, by hand); check the first upgraded run: its Timeline must show `regression gate: covers full exit 0 …` and `scoped — …` for a change outside the list, and `covers full exit 1` for one inside it.

## Tests

### Unit tests

Template self-test (`suite-mark.selftest.mjs`). A new fixture `fullRepo(extra)` = `repo()` plus `.claude/bootstrap.json` with `pipeline.fullPaths: ["^src/shared/"]` and six filler tests `test/filler1.test.js` … `test/filler6.test.js` (text `test("filler", () => {});`, no key of any case). The base fixture already edits `src/app.js` on the branch and holds `src/app.test.js` (text `test("app", …)`, key `app`), so `src/app.test.js` is in every scoped list below; with 7 base test files the half rule needs 4 or more. Each case runs `green()` first, then the edit, then `covers full`:

- An uncommitted edit to `src/feature/orders.js`, and `test/orders.test.js` holds `import '../src/feature/orders'` → exit 0, lines `not covered: 2 changed files, none matches a full-suite path`, `scoped: 2 test files`, `src/app.test.js`, `test/orders.test.js`. Fails on today's script (`covers full` → usage, exit 2), and when the key keeps the extension (`orders.js` is not in the test text).
- A new untracked test `test/orders-more.test.js` that names `orders` → listed too. Proves that untracked files count.
- An edit to `src/shared/money.js` → exit 1, `covered: src/shared/money.js`.
- An edit to `src/feature/billing.js` that no test file names → exit 1, `no test: src/feature/billing.js`.
- An edit to `src/ab.js`, and a test that names `ab` → exit 1, `no test: src/ab.js` (key shorter than 3).
- Two files `skills/alpha/SKILL.md` and `skills/beta/SKILL.md`; an edit to `skills/alpha/SKILL.md`; `test/alpha.test.js` names `alpha` and `SKILL.md`, `test/beta.test.js` names `beta` and `SKILL.md` → `test/alpha.test.js` listed, `test/beta.test.js` not. Proves the folder key.
- A root file `NOTES.md` and a second `docs/NOTES.md`; an edit to the root file → exit 1, `no test: NOTES.md` (no key).
- A changed test file `test/orders.test.js` is listed itself.
- A deleted file `src/feature/legacy.js` named by `test/legacy.test.js` → that test listed; a deleted test file `test/old.test.js` alone → no `no test` for it.
- `test/orders.e2e-spec.js` and `e2e/orders.test.js` name `orders` → neither is listed; with `pipeline.e2ePaths: ["^it/"]`, `it/orders.test.js` is not listed either.
- An edit named by 4 of the 7 base test files plus its own → exit 1, `too many tests: …`.
- A file of the change committed before the mark and unchanged since (`src/feature/report.js`, named by `test/report.test.js`), plus a new edit elsewhere → `test/report.test.js` is in the list (the files of the change count).
- A version-only raise of `package.json` (mark with `--version-file package.json`) and a test that names `package` → that test is not listed.
- A merge that brought a commit changing `src/shared/money.js` after the mark (a second branch merged into the temp repo) → exit 1. Proves that merged files count.
- A merge that brought only `.plans/x.md` → `check full` exit 0. Guards the reuse of idea (2) (today's script passes it too; it guards against a change of `changedEntries()`).
- No answers file, `fullPaths` missing, or `[]` → exit 2, `no full-suite paths: …`; `e2ePaths` set but `fullPaths` missing → exit 2 (the keys do not mix).
- 25 named test files plus 60 filler tests → 26 lines after `scoped:` (with `src/app.test.js`; no `… and 5 more`). Fails with `listPaths()`.
- `covers e2e` output unchanged (the existing cases stay green); `covers unit` → usage, exit 2; `covers full` writes and deletes no mark.
- `e2ePathsOf()` still returns the e2e list.

`test/bootstrap-project.test.mjs`:

- `checkParams`: `pipeline.fullPaths = 'x'` → `pipeline.fullPaths must be a list of texts`; `['(']` → not a valid regular expression; `['']` → an empty pattern matches every path; `['^src/']` and missing → no error.
- The rendered Commands row is `covers <suite>` with the title "suite e2e or full", and no cell holds a `|`.
- Rendered `skill-auto-pipeline`: the `## Unit-suite gate` section holds `check full`, then `covers full`, then "Test (one file)" with the printed test files, then the full run with `start` and `record`, in that order; with and without `HAS_VERSION_BUMP` it has one start line each; the regression gate, the plan-verification bullet and the Test gate name the Unit-suite gate and no longer hold their own `start full` lines; without the decision-sheet module there is still no Test gate.
- Rendered `skill-5-ship`: `"Test (full)" always runs`, `a retry never reuses "Test (full)"` and `the "Test (full)" reuse of the paragraph above does not apply` are gone; the new sentence and the rewritten "One exception" sentence are there; Step 3 holds `suite-mark.mjs start full` (with `--version-file` only with a version bump) before and `suite-mark.mjs record full` after the full run; the bullet in "After a merge that brought commits" names the unit flow; the `Checks:` rule names the `Test (full)` row with `(suite-mark covers)` as skipped.
- Rendered `skill-6-finish` (decision-sheet module on): item 8 names the unit flow of `skill-5-ship` Step 3.

### End-to-end tests

None: "Test (end to end)" is "not available yet" in this repo, and the change adds no endpoint.

### Harness constraints

The skill texts are instructions for a model; a unit test can only assert that the rendered text holds the commands and their order. Whether a real run skips the unit suite is checked on the first upgraded run (step 11): its Timeline must show both a `covers full exit 0 … scoped` line and a `covers full exit 1` full run across runs. The point stays open until both are seen, and until a later full run (ship or the next run) shows no failure that a scoped run before it missed.

### AI output

None.

## Browser test

None — the change edits skill templates, a script and references; no screen changes.

## How to verify

```bash
node --test skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs
node --test test/bootstrap-project.test.mjs
grep -c "covers full" skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md
grep -c "## Unit-suite gate" skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md
node .claude/scripts/changelog-validate.mjs --base origin/main
npm test
```
