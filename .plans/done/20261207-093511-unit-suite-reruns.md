# Plan: One full unit-suite run per pipeline run — scoped tests before it, flaky files rerun alone, finish merges only on a conflict

- **Base**: main
- **Parent**: .plans/20261201-163114-pipeline-diet-2-parent.md
- **Tickets**: #73
- **Sprint**: pipeline-speed

## Goal

Plan 5 of the parent plan. A pipeline run runs the full unit suite ("Test (full)") one time, at the end, on the final tree. The test step and the verify step run only scoped tests: the changed files and the tests that read them. Three rules make this true (owner decisions 1B, 2A and 3A of 2026-12-07):

- **One final run (1B).** The full unit suite runs once, on the final tree: in "to PR" mode in ship, after the merge of the base and before the push; in "stop at verify" mode at the end of the Verify phase; in "full" (commit) mode right before the commit. A green full run is reused when `suite-mark.mjs check full` exits 0 (no counted file changed since the green run), also after a merge that brought commits and in a retry.
- **Flaky files rerun alone (2A).** When the full suite fails only in test files that the change does not touch (not in the change, and not a scoped test of it), only those files run again, one time. All pass → the suite counts as green, and the report gets one line `flaky: <file>` for each file. One fails again → the suite failed, as today.
- **Merge only on conflict (3A).** Finish merges the base again only when `gh pr view <n> --json mergeable` says `CONFLICTING`. `MERGEABLE` → no merge and no new checks. `UNKNOWN` (or any other answer) → today's behaviour: merge and check.

Evidence 1 (from the owner's request of 2026-12-07; the counts and times come from that run's report, which is not in this repo): a "to PR" run in an API project with Jest (about 19,300 unit tests, about 4 min for each full run) changed only 3 Markdown files (the edits took less than 1 min) and took 36 min:

- the test step: full run 1 (4.1 min);
- the review loop: 4.5 min; the test review edited `AGENTS.md` 4 more times;
- verify: full run 2, because `suite-mark check` said `changed: AGENTS.md` (4.2 min);
- run 2 failed only in a timeout of an untouched spec, so full run 3 (4.5 min);
- ship merged the base (new commits): full run 4, lint and export (about 7 min);
- finish merged the base again (1 commit, only `.claude/bootstrap.json`): full run 5, lint and export (6 min);
- then CI ran the suite a sixth time.

The causes: (1) each step (test, verify, ship, finish) has its own full-suite gate, and each edit or merge makes the earlier run out of date; (2) one failing file reruns the whole suite; (3) finish always merges the base and runs all checks again, also with no conflict.

Evidence 2: run d614df24 of this repo (`.plans/auto-runs/20261206-151536-handoff-default.md`, local and gitignored; #55) shows the same pattern: 6 full runs of 20–38 min each, about 4.5 of 5 h. 2 of the 6 failed only in files the change does not read (`conductor.test.mjs`, `watcher.test.mjs`).

Example, step by step (an API project with Jest after the upgrade, "to PR" mode, base `main`):

1. The branch changes `src/cases/case.service.ts`. The test step runs `node .claude/scripts/suite-mark.mjs scope full --base origin/main`. It prints `scoped: 1 test files (1 changed files)` and `src/cases/case.service.spec.ts` (that spec imports `./case.service`). The step runs `pnpm exec jest src/cases/case.service.spec.ts` (green). Timeline: `test step: scoped — 1 test files, 12 passed`.
2. The review loop fixes a line in `src/cases/case.service.ts`. The regression gate runs `check full` (exit 2: no full mark yet), then `scope full` again (the same one spec), then the spec (green). Timeline: `regression gate: scoped — 1 test files, 13 passed`. The decision-sheet test gate does the same.
3. Ship merges `origin/main` (4 new commits). It runs the type check and the lint, then the final run: `check full` exits 2 (no full mark) → `suite-mark.mjs start full`, then `pnpm test` (the first and only full run).
4. The full run fails in 1 test of `src/users/user-invite.spec.ts` (a timeout). The ship runs `node .claude/scripts/suite-mark.mjs flaky full --base origin/main --file src/users/user-invite.spec.ts`. It prints `rerun alone: 1 test files` and the file: that file is not in the change and not a scoped test of it. Ship runs `pnpm exec jest src/users/user-invite.spec.ts` once: green. The suite counts as green: `suite-mark.mjs record full`, Timeline `flaky: src/users/user-invite.spec.ts`, Verification row `Test (full): 19,300 passed, 1 flaky file passed alone (flaky: src/users/user-invite.spec.ts)`. Ship pushes.
5. Finish: Part 1 fixes nothing. Part 3 runs `gh pr view 812 --json mergeable --jq .mergeable` → `MERGEABLE`: no merge, no checks; Timeline `finish part 3: done (not merged: mergeable, browser test not needed)`. Part 4 first runs the final run: `check full` exits 0 (`unchanged since 14:32`) → reused, no run.

Total: 1 full run (today: 5).

## Context

- Parent plan sections: Goal; Decisions taken by the owner (2026-12-01: "Run a full suite again only when a counted file changed since its last green run"; Q1 A: content hash in `suite-mark.mjs`); Decisions 2026-12-06 (plan 2 Q1 A: `pipeline.e2ePaths`); Decisions 2026-12-07 (2A: this plan; 1B, 2A and 3A: the rewrite); Plans 1, 2 and 4.
- Decisions taken for this plan: the owner's answers of 2026-12-07 (1B, 2A, 3A); see **Decisions taken for the owner**. The owner rejected a project answer `pipeline.fullPaths` (a path list needs constant upkeep and is soon forgotten): this plan adds no new project answer.
- The plan closes the parent's open decision about flaky failures (2A).
- Another open plan edits the same template paragraphs: `.plans/20261206-153317-check-slots.md` (parent `20261206-114057-parallel-runs-parent.md`; auto-pipeline item 3 and the Test gate, ship Step 3, finish item 8, `checklist.md`, `render.mjs`). The two plans have no code dependency, so neither waits for the other; the one that merges second takes the other's text with `/merge-parent`.
- Out of scope: the end-to-end suite keeps the rules of plan 2 (`check e2e`, `covers e2e`, `pipeline.e2ePaths`). The interactive use of the skills (no `--report`) keeps today's full runs: no later step runs a final suite for them.

## Decisions taken for the owner

- **Owner (2026-12-07, 1B):** the test and verify steps run only scoped tests; the full unit suite runs once at the end on the final tree ("to PR": ship, after the merge of the base, before the push; "stop at verify" and "full": at the end of the last step). Reuse stays: `check full` exit 0 skips the run, also after a merge that brought commits.
- **Owner (2026-12-07, 2A):** a full run that fails only in test files the change does not touch reruns only those files, one time. All pass → green, one `flaky: <file>` line for each file. One fails again → failed, as today.
- **Owner (2026-12-07, 3A):** finish merges the base only on `CONFLICTING`; `MERGEABLE` → no merge and no checks; `UNKNOWN` → today's behaviour. The rule is named **Merge only on conflict**.
- **Owner (2026-12-07):** no `pipeline.fullPaths`. Reason: it needs constant upkeep and is soon forgotten.
- **Owner (2026-12-07, question 1 B): a changed file with no test, in the test and verify steps.** The test and verify steps run no tests for such a file; the final full run on the final tree (before any push or commit) covers it, so a docs-only change costs 1 full run (Evidence 1: 1 full run in place of 3 under option A). The fail-safes for no mark and a bad mark stay: `check full` exit 2 in the Final run → the full suite.
- "The end of the last step" in "full" (commit) mode is right before `git commit` (item 6 of `skill-auto-pipeline`), not after it. Reason: the tree is the same (the plan's move to `.plans/done/` does not count), and a failed run must not leave a commit. In "stop at verify" mode it is the end of the Verify phase, before the "Take over" text.
- A green full run after the flaky rerun is recorded (`suite-mark.mjs record full`). Reason: 2A says the suite counts as green; with no mark, finish (and a resumed run) would run the full suite again. The infra retry of `skill-3-test` item 2a keeps its rule (no record after a pass through that retry), because it is not part of the owner's answer.
- Order of the two retry rules: the Flaky rule runs first. When it cannot make the run green (exit 1 or 2, a file fails again, or a failure it cannot assign), `skill-3-test` item 2a decides as today, and its pass records nothing. Reason: one order gives one result; the flaky rule is the owner's rule and records a mark, item 2a does not.
- The Flaky rule accepts a run only when every failure of the run is in a listed file: the failed-test count of the summary equals the failed tests of the listed files, the output has no error or crash outside a test file (an `errors` count that is not 0, a `SIGSEGV` or `SIGKILL`, a failed suite that names no file), and the run did not stop early. Else the run failed, as today. Reason: a passing rerun of one file must not hide a second failure (Codex round 3).
- `flaky full` takes the file names as the test runner prints them: a `file:///` URL or an absolute path below the repo root becomes repo-relative; a path that is not a repo file and is the end of exactly one test file path (`/<path>`, for example a Jest path relative to a sub-package) becomes that test file; else `not a test file`. Reason: `node --test` prints `file:///` URLs, and Jest in a sub-package prints package-relative paths (Claude round 3).
- A failed Final run gets a fix round, as the regression gate has today: fix the failure (within the failure budget), run "Test (one file)", the type check and the check-only lint for the touched files, then do the Final run again (a fix changes the tree, so `check full` exits 1). Still failing → the stop state of the caller (`FAILED: verify`, `FAILED: commit`, the ship stop, `FAILED: finish`). Reason: today the regression gate fixes such a failure before ship; with one final run, the fix moves to that run.
- How a fix of the Final run gets into the pushed or committed tree (Codex and Claude round 4): "stop at verify" commits nothing (the fix stays in the tree, as every verify fix); "full" (commit) mode runs the Final run before item 6.1, so the fix is in the one commit; ship commits it as one follow-up commit `fix(<scope>): fix the final unit-suite run` (staged by path) after the Final run passed and before the push; finish Part 4 commits it the same way, before it writes the body. `skill-auto-pipeline` names these two commits in its commit rules ("ship adds no commit of its own, except the merge commit" and "item 7.6 can add one fix commit, one merge commit and one checks commit" each get the final-run fix commit). Reason: without a commit path, the pushed tree is not the tree that the Final run proved green.
- The scoped gate and the Flaky rule pass several files to "Test (one file)" in one call, as `skill-3-test` Step 2 does today, and then check the file list or count in the output (the Step 2 rule "Check that a scoped run ran only the scoped files"). Fewer files ran than were given → run one call per file. Reason: the row is named for one file, and a runner can ignore extra arguments (Codex round 4).
- `suite-mark.mjs` picks the scoped test files, not the model, as before. Reason: a model-run `git grep` has no allow rule (`render.mjs` leaves `git grep` out on purpose), and a base-name match picks wrong files. A script gives the same answer each time and has self-tests.
- The new command is `scope full`, not `covers full`. Reason: `covers` answers "does a listed path change?" and gives a skip decision; with no path list, the new command answers "which test files are the scoped tests of the change?", so it gets its own name. `covers` stays for `e2e` only, byte for byte. A second new command `flaky full` decides which failed files may run again alone (2A), so that rule is in the script too.
- The selection rule (in `scope full`):
  - The change = the paths of `changedPaths(root, mb)` with `mb` = `git merge-base HEAD <base>`, that are not ignored (`.plans/`, `changelog.d/`), and whose entry now (`entryOf(root, p, versionFile, mb)`) differs from `baseEntry(root, mb, p, versionFile)`: the committed, uncommitted and untracked files of the branch. A version-only raise of the version file is not in the change. After a merge of the base, `mb` is the merged base commit, so the files that the merge brought are not in the change.
  - Repo files = `git ls-files -z` plus `git ls-files --others --exclude-standard -z` (tracked and untracked, not ignored).
  - Test files = the repo files that exist, that are not ignored (`ignored()`: `.plans/`, `changelog.d/`), whose path matches `TEST_FILE_RE` = `/(^|\/)__tests__\/|[._-](test|spec)\.[^/]+$/` and ends in a code extension (`TEST_EXT_RE` = `/\.([cm]?[jt]sx?|py|go|rb|rs|java|kt|cs|php|swift|dart|exs?)$/`), and that are not end-to-end files: no path segment or name part `e2e` (`/(^|[\/._-])e2e([\/._-]|$)/`) and no match of `pipeline.e2ePaths`. Other test names (`test_*.py`, `*Test.java`) are not found, so the files of such a project have no scoped test (`no test`), and the final run covers them. Reason for the extension and the `ignored()` filter: without them, a plan file such as `.plans/done/<stamp>-conductor-test-cleanup-per-test.md`, a `changelog.d/…-per-test.yaml`, a Jest `__snapshots__/*.spec.ts.snap` or a `__tests__/fixtures/*.json` would be passed to "Test (one file)" and fail (Claude round 3).
  - The tests of a path: the path itself when it is a test file that exists; else the test files whose text holds its name key (case-sensitive). The name key is the base name without its last extension (`case.service.ts` → `case.service`, so an import without the extension also matches); when another repo file has the same base name, the key is the parent folder name (`skill-5-ship/SKILL.md` → `skill-5-ship`); a file at the repo root whose base name is not unique has no key. A key shorter than 3 characters, or no key, finds no test.
  - A deleted test file needs no test (deleting a test cannot break another test). A path of the change with no test file (`no test`) gets no scoped test: the scoped gate runs nothing for it, and the final full run on the final tree covers it (owner answer B, 2026-12-07).
  - The full suite runs (exit 1), in this order: a path of the change is a submodule whose content is not known (`unknown submodule: …`); the scoped set holds half or more of all test files (`too many tests: <k> of <n> test files`); a selected test file name holds a newline (`odd test file name: …`).
  - No path in the change → exit 0, `scoped: 0 test files (0 changed files)` and `no test: none`: no test runs.
- The flaky rule (in `flaky full`): touched files = the paths of the change plus the tests of each path (the selection rule above, also when `scope full` would exit 1 for another path). Every failed file is a test file and not touched → exit 0, the files to rerun. Any failed file touched, or not a test file of the repo → exit 1. A change with a submodule whose content is not known → exit 1 (`unknown submodule: …`). Reason: 2A says "not in the change and not picked as a scoped test of it"; a file with no test adds no touched test, so a Markdown change does not block a rerun.
- Known limit of a name match: a test that reaches a changed file only through another module and never names it is not selected. The final full run on the final tree catches such a failure before the push (or the commit). Reason: a full dependency graph needs a parser per language, which the no-dependency rule and the generic templates do not allow.
- Known limit of the file names: a change that edits only end-to-end specs, Jest snapshots or docs has paths with no unit test (`no test`), so the scoped gates run no unit test for them (Claude round 4); the final run covers them (owner answer B).
- Known limit of the flaky rule (Codex round 3): such an indirect test also counts as untouched, so a failure that the change causes and that passes once alone (a timing failure) can be accepted as flaky. The plan keeps the owner's definition of 2A ("not in the change and not picked as a scoped test of it"); the run report and the PR-body Verification row name each `flaky: <file>`, so the reviewer sees it, and CI runs the full suite on the PR again. A file that fails again alone is never accepted.
- When "Test (one file)" is "not available yet", a scoped gate runs the full suite (wrapped in `start` / `record`), and a flaky rerun cannot run (the suite failed, as today). Reason: no scoped command exists.
- A scoped run records no full mark. A failed scoped run counts toward the failure budget like a failed full run. Reason: only a full green run proves the whole suite.
- In the pipeline (`--report` given), the `skill-3-test` Step 3 evidence gate runs the scoped gate for the unit suite; without `--report` (interactive), it runs "Test (full)" as today. Reason: 1B is about the pipeline steps; an interactive test step has no final run after it.
- A "Test (full)" command in the plan's How to verify list is met by the final run (Timeline `Test (full): met by the final unit-suite run`). In "stop at verify" mode the final run is at the end of the Verify phase, so it is on the same tree. Reason: plans list `npm test` as the general check.
- Finish Part 4 runs the final run as its first item, before it writes the PR body (unattended with `--report`): `check full` exit 0 (no counted file changed since ship's green run) → no run. Reason: the body's Verification table must show the result of that run (Claude round 3). Finish Part 1 item 8 runs the scoped gate in place of "Test (full)". Reason: finish pushes the final tree; when Part 1 fixed a file, the tree that is pushed changed since ship's run, and 1B puts the full run right before the push. With no fix and no merge, the run is reused (the example, step 5).
- **Merge only on conflict** reads the field once with `gh pr view <PR#> --json mergeable --jq .mergeable` (no wait, no second call). Reason: GitHub can answer `UNKNOWN` while it computes; 3A says that `UNKNOWN` keeps today's behaviour, so the step does not poll. A failed call counts as `UNKNOWN`.
- "Do not change test files" (owner, plan 5 of the parent) is read as: no speed work on the slow test files (#69, #57, #58). The run adds and changes assertions in `test/bootstrap-project.test.mjs` and the template `suite-mark.selftest.mjs`, as the hard rule "Tests for logic changes" asks.
- Root `AGENTS.md` and this repo's `.claude/` copies are not edited by the run: the suite-mark Commands rows are rendered (`render.mjs` usage rows) and come with this repo's bootstrap upgrade, together with the `.claude/scripts/suite-mark.mjs` copy that has `scope` and `flaky`. Reason: a row must not name a command before the repo's own script has it.

## Hard rules

- **Restart after dashboard changes.** Not touched: no file under `apps/dashboard/` changes.
- **No npm dependencies.** `suite-mark.mjs` keeps only Node built-ins (`node:fs`, `node:child_process`); `package.json` does not change.
- **Public repo: no private data.** The templates stay generic. The evidence project is named "an API project with Jest" only. The run report d614df24 is cited by name only; it is gitignored.
- **Global rules affect every project.** The change is in `skills/bootstrap-project/` (templates, `render.mjs`, references); projects get it only through their bootstrap upgrade. No new project answer: every upgraded project gets the same rules.
- **Never stop processes by name.** Not touched: the plan starts and stops no process.
- **Tests for logic changes.** `scope full`, `flaky full` and the test selection get self-tests in the template `suite-mark.selftest.mjs`; the rendered skill texts get tests in `test/bootstrap-project.test.mjs`.
- **Docs: current state only.** `references/checklist.md` and the `docs/roadmap.md` line describe the current state, one line per row.

## Contracts

- No new project answer. `pipeline.e2ePaths` keeps its meaning; `scope full` and `flaky full` also read it (to leave end-to-end files out of the unit test files).
- CLI: `node .claude/scripts/suite-mark.mjs scope full --base <ref> [--version-file <path>]`:
  - exit 0 → line 1 `scoped: <k> test files (<n> changed files)`, line 2 `no test: <list>` or `no test: none` (the paths of the change with no test file, in the `listPaths()` form), then each test file on its own line (all of them, sorted, no limit);
  - exit 1 → one line: `unknown submodule: <list>`, `too many tests: <k> of <n> test files` or `odd test file name: <name>` (`<list>` in the `listPaths()` form);
  - exit 2 → usage, a bad answers file or pattern, a bad base, or an error.
- CLI: `node .claude/scripts/suite-mark.mjs flaky full --base <ref> [--version-file <path>] --file <path> [--file <path> …]`:
  - each `--file` is normalized first (a `file:///` URL or an absolute path below the repo root → repo-relative; a path that is not a repo file and is the end of exactly one test file path → that test file);
  - exit 0 → line 1 `rerun alone: <k> test files`, then each repo-relative file on its own line;
  - exit 1 → one line, the first that applies in this order: `not a test file: <list>`, `unknown submodule: <list>`, `touched by the change: <list>`;
  - the repo root and each absolute path go through `realpathSync` before they are compared (macOS temp folders under `/var` are `/private/var`);
  - exit 2 → usage (no `--file`), a bad answers file or pattern, a bad base, or an error.
- Both commands take only the suite `full` (another suite → usage, exit 2), take no `--report`, only read, and write or delete no mark.
- `start`, `record`, `check` and `covers e2e` keep their arguments, output and exit codes byte for byte.
- The Commands rows (rendered by `render.mjs`) get two new rows: "Suite mark: scope (pipeline runs)" `` `node .claude/scripts/suite-mark.mjs scope full --base <ref>` `` and "Suite mark: flaky (pipeline runs)" `` `node .claude/scripts/suite-mark.mjs flaky full --base <ref> --file <path>` `` (no `|` inside a cell). The allow rule `Bash(node .claude/scripts/suite-mark.mjs *)` matches both.

## Reference implementation

- Closest existing pattern: plan 2 Smart re-runs (`.plans/done/20261205-220702-smart-re-runs.md`, PR #66): `covers e2e`, read-only, its own exit codes; plan 1 Suite marks (`start` / `record` / `check`).
- Files read end to end (the parts named): `templates/core/dot-claude/scripts/suite-mark.mjs` (`changedPaths()`, `entryOf()`, `baseEntry()`, `changedEntries()`, `ignored()`, `listPaths()`, `e2ePathsOf()`, `parseArgs()`, `main()`), `templates/core/dot-claude/skills/skill-3-test/SKILL.md` Step 3, `templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md` (`## Phases` item 3 Verify: the regression gate and the "Run every command in the plan's …" bullet; `## If --stop-after=verify`; item 5 Decision sheet, sub-item 5 **Test gate**; item 6 Commit), `templates/core/dot-claude/skills/skill-5-ship/SKILL.md` Step 3, `templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md` (Part 1 item 8, Part 3, Part 4), `scripts/render.mjs` (the suite-mark Commands rows), `references/checklist.md`, `test/bootstrap-project.test.mjs` (the suite-mark, ship, diet and finish tests).
- Mirror: the `covers` branch of `main()` → the `scope` and `flaky` branches (read only; same error handling: an error deletes no mark); `start`'s `--base` / `--version-file` handling → the same options of `scope` and `flaky`; the regression-gate text → one `## Unit-suite runs` section of `skill-auto-pipeline` that every caller reads (as `skill-6-finish` reads `skill-5-ship` Step 3 today).
- Deviations: `scope` and `flaky` take no `--report` and need no mark (the scoped gates run before any full run exists). `scope` prints every test file, one per line — `listPaths()` stops at 20.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` — modified: `TEST_FILE_RE`, `E2E_PART_RE`, `nameKey()`, `changeOf()`, `testsOf()`, `scopedTests()`, `flakyFiles()`, `scope` and `flaky` in `parseArgs()` and `main()`, header comment and `USAGE`.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs` — modified: `scope full` and `flaky full` cases; a reuse case.
- `skills/bootstrap-project/scripts/render.mjs` — modified: two Commands rows ("Suite mark: scope", "Suite mark: flaky").
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md` — modified: new section `## Unit-suite runs` (scoped gate, final run, flaky rule); the regression gate, the plan-verification bullet, the Test gate, `## If --stop-after=verify` and item 6 Commit use it; `## Phases` item 2 text; the commit rules at the top name the final-run fix commit.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md` — modified: Step 3 item 1, the unit suite with `--report` runs the scoped gate; item 2 failure markers for `node --test`; item 2a names the Flaky rule first; the red flag on partial runs.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md` — modified: the two sentences that say `/skill-3-test` Step 3 runs the full suite (step 3 Scoped run and item 4 of the verify part) name the final unit-suite run.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md` — modified: Step 3 (the "One exception" sentence, "Reuse of a green suite", "After a merge that brought commits": the final run for "Test (full)" after both merge outcomes and in a retry); the Step 5 Verification hint for the `flaky:` part; the pass rule gets the flaky exception; the stop rules get the Fix round exception and its fix commit.
- `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md` — modified: Part 1 item 8 (scoped gate); Part 3 new item 0 (**Merge only on conflict**); Part 4 new first item (final run, Fix round, fix commit); the description line and line 10.
- `skills/bootstrap-project/templates/core/AGENTS.md.tmpl` — modified: the Workflow line of `/skill-6-finish` (merges the base only on a conflict).
- `skills/bootstrap-project/references/checklist.md` — modified: the `suite-mark.mjs` row names `scope full` and `flaky full`; the `stack.extraCommands[]` row says "the seven `suite-mark` rows" in place of "the five".
- `test/bootstrap-project.test.mjs` — modified: the tests named in **Breaking changes**; new assertions of **Tests**.
- `docs/roadmap.md` — modified: the "Pipeline diet 2" line names plan 5 in its current state.
- `changelog.d/20261207-unit-suite-reruns.yaml` — new: release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The allow rule `Bash(node .claude/scripts/suite-mark.mjs *)` (`render.mjs` `SUITE_MARK_RULE`, `.claude/settings.json`) already matches `scope full` and `flaky full`; the scoped runs and the flaky reruns use the "Test (one file)" row, which has its rule today; `gh pr view` is in the "to PR" allow list today (finish Step 0 runs it). No `git grep` and no new allow rule.

## Breaking changes

- `suite-mark.mjs`: two new commands; no change to the old ones. `covers full` stays a usage error (the self-test case "covers takes only the suite e2e …" stays green).
- The pipeline no longer runs a full unit suite in the test step, the regression gate or the decision-sheet test gate (unless `scope full` exits 1 or 2). Ship reuses a green run after a merge that brought commits and in a retry. Finish no longer merges a `MERGEABLE` PR.
- `skill-5-ship`: the sentences `a retry never reuses "Test (full)"`, `in that retry case, the "Test (full)" reuse of the paragraph above does not apply` and `after a merge that brought commits, "Test (full)" always runs.` are removed, so the retry has one rule (the final run).
- `test/bootstrap-project.test.mjs` tests that read the texts this plan moves or changes (step 8 updates each):
  - "the diet texts: one lint and drift check after the loop, a third stop rule, no re-read of nested AGENTS.md, one full run per tree" (it asserts `this run counts for it`, the gate text `If its review loop (with the lint run after it) or its test review changed a file` before `Run every command in the plan`, and `(except a "Test (full)" command that the regression gate already ran on the same tree)`);
  - "the suite-mark start lines take --version-file only with a version bump; no leftover @@" (it expects `startOf(def.repo, 'skill-auto-pipeline').length` to be 2; after the move the rendered skill still has 2: `start full` in `## Unit-suite runs` and `start e2e` in the plan-verification bullet; the test checks both by suite);
  - "the pipeline checks a suite mark before each full run: test step, regression gate, verify commands, test gate" (it reads the regression gate between `is the regression gate` and `Run every command in the plan`, and item 5.5 between `5. **Test gate.**` and `6. **After the commit**`);
  - "skill-3-test wraps each full command in start and record, and records nothing after a failure or a retry" (Step 3 now also names the scoped gate);
  - "ship reuses a green suite after "Already up to date" when suite-mark check exits 0; lint and the type check still run" (the reuse paragraph is rewritten);
  - "ship: one end-to-end flow (check e2e, then covers e2e) for both merge outcomes; the skipped row counts as skipped" (it asserts `after a merge that brought commits, "Test (full)" always runs.`);
  - "ship: after a merge that brought commits, the checks run in order from the merge commit, also on a retry" (its order list asserts the bullet `- "Test (full)".` and the retry sentence);
  - "suite-mark.mjs ships as a core script: its self-test passes, Commands rows and allow rules" (two new rows);
  - "the finish skill renders with the decision-sheet module, with its parts, markers and crash lines" (it asserts no `—` in the finish text: the new finish text uses none).

## Steps

0. Read the current texts of the `skill-3-test`, `skill-auto-pipeline`, `skill-5-ship` and `skill-6-finish` templates and the tests named in **Breaking changes**. When `.plans/20261206-153317-check-slots.md` merged first and moved a sentence that a step quotes, apply the step to the moved sentence.
1. `templates/core/dot-claude/scripts/suite-mark.mjs` — `parseArgs()`: accept `scope full` and `flaky full` with `--base` (required), `--version-file` (optional) and, for `flaky` only, one or more `--file <path>` (required, kept as a list); no `--report`. Another suite, a missing option or an extra option → usage, exit 2, and no mark is deleted. In `main()`, resolve the report, mark and pending paths only for the commands that take `--report` (today they are resolved before the `try` for every command, so a `scope` call with no `--report` would throw). Update the header comment and `USAGE`.
2. Same file: add `existsSync` to the `node:fs` import; add, with doc comments, as **Decisions taken for the owner** says:
   - `TEST_FILE_RE`, `TEST_EXT_RE`, `E2E_PART_RE`;
   - `normalizeFailed(root, name, testFiles)` → the repo-relative test file of a name that the runner printed, or `null`;
   - `changeOf(root, base, versionFile)` → the paths of the change and the unknown submodules (`ALWAYS_CHANGED` entries);
   - `nameKey(path, baseNameCount)`;
   - `testsOf(root, paths, e2ePatterns)` → for each path its test files (the repo files from `git ls-files -z` plus `git ls-files --others --exclude-standard -z`, filtered by `TEST_FILE_RE`, `E2E_PART_RE`, `e2ePathsOf(root)` and `existsSync`; each test file read once, utf8), and the count of all test files;
   - `scopedTests(...)` → `{ tests, noTest }` or `{ reason }` (`unknown submodule: …`, `too many tests: …`, `odd test file name: …`);
   - `flakyFiles(...)` → `{ rerun }` or `{ reason }` (`touched by the change: …`, `not a test file: …`, `unknown submodule: …`).
   In `main()`: `scope` and `flaky` branches with the output and exit codes of **Contracts**; an error → exit 2 and no file is deleted. Add the self-test cases of **Tests**. Run `node --test skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs`.
3. `scripts/render.mjs`: after the row "Suite mark: covers (pipeline runs)", add the rows "Suite mark: scope (pipeline runs)" and "Suite mark: flaky (pipeline runs)" of **Contracts**.
4. `templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md`: add the section `## Unit-suite runs` right before `## Phases`. It applies unattended with `--report`; a "Test (full)" row that is "not available yet" is skipped as today; `<gate>` is the Timeline prefix of the caller. Use `@@IF HAS_VERSION_BUMP@@` / `@@IFNOT HAS_VERSION_BUMP@@` blocks for ` --version-file @@CHANGELOG_VERSION_FILE@@` on `start`, `scope` and `flaky`.
   - **Scoped gate** (the test step, the regression gate, the decision-sheet test gate, finish Part 1):
     - (a) `node .claude/scripts/suite-mark.mjs check full --report <report>`; exit 0 → no run, Timeline `<gate>: skipped — <its output>`.
     - (b) Else `node .claude/scripts/suite-mark.mjs scope full --base origin/<base>`, Timeline `<gate>: scope full exit <code> — <first line>`. Its line 2 names the paths with no test: they get no run here, and the Timeline line of the gate ends with `; no test: <list> (the final run covers them)` when the list is not `none`. Exit 0 with 0 test files → no run, Timeline `<gate>: no scoped tests — <line 1>; no test: <list> (the final run covers them)`. Exit 0 and "Test (one file)" available → run "Test (one file)" with the printed test files: all of them in place of the row's file placeholder in one call when the row ends with that placeholder (for example `pnpm exec jest <file>`), else one call per file; read the file list or count in the output, and when fewer files ran than were given, run one call per file. All pass → Timeline `<gate>: scoped — <k> test files, <counts>`; no mark. A failure counts toward the failure budget; after a fix, the gate runs again from (a).
     - (c) Exit 1 or 2 of `scope full`, or "Test (one file)" "not available yet" → the full run of the **Final run** below, with the same `<gate>`.
   - **Final run** (the end of the run; `<gate>` = `final unit-suite run` unless a caller names another):
     - `check full` exit 0 → no run; Timeline `<gate>: reused — <its output>`; Verification row `Test (full): reused — green run at <HH:MM>, no counted file changed (suite-mark)`.
     - Else the full run: `start full` (with `--base origin/<base>` and the version-file block), then "Test (full)" in the background with a 2-hour limit (as `/skill-3-test` Step 3 says; do not edit a file while it runs), then, when it passed, `record full` and Timeline `suite mark: full recorded (<n> files)` or `suite mark: full not recorded (<reason>)`. A failed run → the **Flaky rule**; it records nothing unless the Flaky rule makes it green.
   - **Fix round** (a failed Final run that the Flaky rule did not make green): fix it within the failure budget; run "Test (one file)", the type check and the check-only lint for the touched files; then do the Final run again. Still failing → the stop state of the caller. Passed after a fix: in ship and finish, stage the fixed files by path and commit them as one commit `fix(<scope>): fix the final unit-suite run` before the push (ship) or the body (finish); in commit mode the fix goes into the one commit; in verify mode nothing is committed.
   - **Flaky rule** (after a failed full run, before `skill-3-test` item 2a): take the failed test files from the saved output (search it with the Grep tool for the failure markers of `skill-3-test` Step 3 item 2). The run failed, as today, when: no file name is found; "Test (one file)" is "not available yet"; the failed-test count of the summary is not the sum of the failed tests of the found files; or the output shows an error or crash outside a test file (an `errors` count that is not 0, `SIGSEGV`, `SIGKILL`, a failed suite with no file name, a run that stopped early). Else `node .claude/scripts/suite-mark.mjs flaky full --base origin/<base> --file <f1> --file <f2> …`. Exit 0 → run "Test (one file)" once with the printed files (as in (b)). All pass → the suite is green: one Timeline line `flaky: <file>` for each file, then `record full`; the Verification row adds `(flaky: <file>, …)`. Any file fails again, or exit 1 or 2 → `skill-3-test` item 2a decides, as today (its pass records nothing); else the run failed (the Fix round).
   Then: `## Phases` item 2 (Test), both `@@IF MOD_DECISION_SHEET@@` variants: "runs the scoped fix loop and one full run as evidence" becomes "runs the scoped fix loop and the scoped gate of `## Unit-suite runs` as evidence (a full run only when that gate falls back to it)". `## Phases` item 3 (Verify): the regression gate becomes "run the scoped gate of `## Unit-suite runs` with `<gate>` = `regression gate`" (delete its own start/record sentences); the "Run every command in the plan's …" bullet: a "Test (full)" command is met by the final run (Timeline `Test (full): met by the final unit-suite run`); its end-to-end part names its own commands in place of "as in the regression gate": right before it `node .claude/scripts/suite-mark.mjs start e2e --report <report> --base origin/<base>` (with the version-file block), right after a pass `node .claude/scripts/suite-mark.mjs record e2e --report <report>`; a failed run records nothing; no `check full`, no `record full` and no Flaky rule for the end-to-end suite (Codex round 3). `## If --stop-after=verify`: first, run the Final run (a failure → `FAILED: verify`, the output under `## Diagnosis`). Item 5 sub-item 5 **Test gate**: "Test (full)" becomes the scoped gate with `<gate>` = `test gate` (delete its own start/record sentences). Item 6 Commit: in `--stop-after=commit` mode only, before sub-item 6.1 (`git status --porcelain`), run the Final run with its Fix round (still failing → `FAILED: commit`, no commit). The commit rules at the top: "`/skill-5-ship` adds no commit of its own, except the merge commit when `<base>` moved" adds "and one fix commit of the Final run"; "item 7.6 can add one fix commit, one merge commit and one checks commit" and the `--stop-after=pr` authorization line add "and one fix commit of the Final run".
5. `templates/core/dot-claude/skills/skill-3-test/SKILL.md` Step 3 item 1: with `--report`, the unit suite runs the scoped gate of `.claude/skills/skill-auto-pipeline/SKILL.md` `## Unit-suite runs` (read it; `<gate>` = `test step`) in place of "Test (full)"; a full run of that gate keeps the suite-mark sentences of this step. "Test (end to end)" and the run without `--report` stay as today. A scoped gate with 0 test files runs nothing and writes `test step: no scoped tests — <line 1>; no test: <list> (the final run covers them)`; item 3 ("the count of tests that ran is not 0") and the red flag on a scoped run with 0 tests apply only to a command that ran, and say so. Step 2 item 4 "Step 3 runs the full suites." becomes "Step 3 runs the evidence gate." Item 2: add the `node --test` failure markers (`✖` lines, `not ok` lines, `# fail <n>`). Item 2a: its first sentence says that with `--report` the Flaky rule of `## Unit-suite runs` runs first for "Test (full)", and item 2a decides only when it did not make the run green. The red flag "A partial run reported as the full run" also excepts a rerun under the Flaky rule.
5a. `templates/core/dot-claude/skills/skill-2-implement/SKILL.md`: in step 3 (Scoped run) and item 4 of the verify part, replace "`/skill-3-test` Step 3 runs it" / "`/skill-3-test` Step 3 runs them" with "the pipeline's final unit-suite run runs "Test (full)" and `/skill-3-test` Step 3 runs "Test (end to end)"" (the wording fits each sentence).
6. `templates/core/dot-claude/skills/skill-5-ship/SKILL.md` Step 3:
   - "Nothing is pushed …": rewrite the "One exception" sentence to "One exception: unattended with `--report`, "Test (full)" is the Final run of `skill-auto-pipeline` `## Unit-suite runs`: it reuses a green run that `suite-mark.mjs check full` reports unchanged, after either merge outcome and in a retry, and reruns flaky files alone (below)."; keep the end-to-end sentence ("A second: …").
   - "Reuse of a green suite": the "Test (full)" part applies unattended with `--report` after both merge outcomes and in a retry: "read `.claude/skills/skill-auto-pipeline/SKILL.md` `## Unit-suite runs` and do its Final run" (delete `after a merge that printed "Already up to date" (Step 2) and with no `<merge>` (… a retry never reuses "Test (full)")` for the unit part; the end-to-end part keeps its condition). Replace `after a merge that brought commits, "Test (full)" always runs.` by `after a merge that brought commits, "Test (full)" is the Final run too.`
   - "After a merge that brought commits": delete `in that retry case, the "Test (full)" reuse of the paragraph above does not apply, and` (keep the rest of the sentence). The bullet "Test (full)" becomes "The Final run (unattended with `--report`), else "Test (full)"."
   - The pass rule `A "flaky" test is a failure that you report, not a pass.` gets the exception: `Unattended with `--report`, a test file that the Flaky rule of the Final run ran again alone and that passed counts as a pass; name it in the Verification row.` (Claude round 3: without it the step holds two opposite rules.)
   - "A failing check → stop" and "Each failure is a stop": add "except a failed Final run (unattended with `--report`), which gets its Fix round and its fix commit before the push".
   - Keep the "BLOCKED: a check changed <file> on an unchanged tree" rule (a check, not the Fix round). In the Step 5 Verification hint, the `Test (full)` row may end with `(flaky: <file>, …)`.
7. `templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md` (no `—` in the new text):
   - Part 1 item 8: "Unattended with `--report`: run the scoped gate of `.claude/skills/skill-auto-pipeline/SKILL.md` `## Unit-suite runs` (`<gate>` = `finish part 1`). Else run `Test (full)` once." Keep the failure rule (2 tries, `FAILED: finish`).
   - Part 3: a new first item, **Merge only on conflict**: "Run `gh pr view <PR#> --json mergeable --jq .mergeable` once. `CONFLICTING` → items 1 to 7 below. `MERGEABLE` → no merge and no checks: write `- base: not merged (mergeable)` under `## Finish`, then the Timeline line `finish part 3: done (not merged: mergeable, browser test not needed)`, and go to Part 4. Any other answer (`UNKNOWN`, empty) or a failed call → items 1 to 7 below (today's behaviour)." The line is a `done` line, so the Resume rule (a part with its `done` line is skipped) skips Part 3 on a resume with no new text. A merge in progress (Step 0 item 4) still goes to Part 3 item 1.
   - Part 4: a new first item, before the sheet and the body: "Unattended with `--report`: do the Final run of `## Unit-suite runs` (read it; `<gate>` = `finish final run`), with its Fix round. A fix → stage the fixed files by path and commit them (`fix(<scope>): fix the final unit-suite run`), then write the Timeline line `finish part 4: committed <short hash>`. Still failing → unattended `FAILED: finish`, the output under `## Diagnosis`; no body, no push." Renumber the items after it, and the references to them (for example `finish part 4` lines that name an item number).
   - The description line and the intro sentence of line 10 ("merges the base branch"): "merges the base branch when the PR has a conflict"; no `: ` inside the description value.
   - `templates/core/AGENTS.md.tmpl` Workflow line of `/skill-6-finish`: "merges `@@BASE_BRANCH@@` when the PR has a conflict, tests again and pushes".
8. `test/bootstrap-project.test.mjs`: update the tests named in **Breaking changes** to the new texts, and add the cases of **Tests**. Run `node --test test/bootstrap-project.test.mjs`.
9. `references/checklist.md`: the `suite-mark.mjs` row says "matches the changed files against `pipeline.e2ePaths` (`covers e2e`), picks the scoped unit tests of the change (`scope full`) and the failed files that may run again alone (`flaky full`)" (no `|` inside a cell); the `stack.extraCommands[]` row says "the seven `suite-mark` rows".
10. `docs/roadmap.md`: the "Pipeline diet 2" line says plan 5 (unit-suite re-runs, `.plans/20261207-093511-unit-suite-reruns.md`): one full unit-suite run per pipeline run, flaky files rerun alone, finish merges only on a conflict.
11. Add the release note with `/changelog-entry` (`changelog.d/20261207-unit-suite-reruns.yaml`, `audience: internal`; the developer note names `scope full`, `flaky full` and **Merge only on conflict**, and says that projects get them with their bootstrap upgrade); run `node .claude/scripts/changelog-validate.mjs --base origin/main`.
12. Open points for the PR body (not run steps): this repo's `.claude/` copies, the root `AGENTS.md` Commands rows and its Workflow line of `/skill-6-finish` come with its bootstrap upgrade (owner, by hand). Check the first upgraded "to PR" run: its Timeline must show `scoped —` lines for the test step and the regression gate, one `final unit-suite run` full run in ship (or a `flaky:` line), and `finish part 3: done (not merged: mergeable, …)` or a merge after `CONFLICTING`.

## Tests

### Unit tests

Template self-test (`suite-mark.selftest.mjs`). A new fixture `scopeRepo(extra)` = `repo()` plus six filler tests `test/filler1.test.js` … `test/filler6.test.js` (text `test("filler", () => {});`, no key of any case). The base fixture edits `src/app.js` on the branch and holds `src/app.test.js` (text `test("app", …)`, key `app`), so `src/app.test.js` is in every scoped list below; with 7 base test files the half rule needs 4 or more. `scope` = `run(r, 'scope', 'full', '--base', 'main')`. The test files and `.claude/bootstrap.json` of each case are in the base commit (`repo(extra)`), unless the case says "on the branch": a test file added on the branch is part of the change. Each "not listed" case also asserts exit 0. The absolute-path and `file:///` cases build the path from `realpathSync(r.dir)`.

`scope full`:

- An uncommitted edit to `src/feature/orders.js` (in the base), and `test/orders.test.js` (in the base) holds `import '../src/feature/orders'` → exit 0, lines `scoped: 2 test files (2 changed files)`, `no test: none`, `src/app.test.js`, `test/orders.test.js`. Fails on today's script (usage, exit 2), and when the key keeps the extension (`orders.js` is not in the test text).
- A new untracked test `test/orders-more.test.js` that names `orders` → listed too (untracked files count).
- A file committed on the branch and unchanged since (`src/feature/report.js`, named by `test/report.test.js`) → `test/report.test.js` listed (committed files of the change count).
- A merge of `main` that brought a commit changing `src/other.js` (named by `test/other.test.js`, added on `main` too) → `test/other.test.js` is not listed (merged files are not in the change).
- An edit to `src/feature/billing.js` that no test file names → exit 0, line 2 `no test: src/feature/billing.js`, and only `src/app.test.js` listed. Fails on a script that exits 1 for `no test` (owner answer B).
- An edit to `src/ab.js`, and a test that names `ab` → exit 0, line 2 `no test: src/ab.js` (key shorter than 3), that test not listed.
- Two files `skills/alpha/SKILL.md` and `skills/beta/SKILL.md`; an edit to `skills/alpha/SKILL.md`; `test/alpha.test.js` names `alpha` and `SKILL.md`, `test/beta.test.js` names `beta` and `SKILL.md` → `test/alpha.test.js` listed, `test/beta.test.js` not (the folder key).
- A root file `NOTES.md` and a second `docs/NOTES.md`; an edit to the root file → exit 0, line 2 `no test: NOTES.md` (no key).
- A changed test file `test/orders.test.js` is listed itself.
- A deleted file `src/feature/legacy.js` named by `test/legacy.test.js` → that test listed; a deleted test file `test/old.test.js` alone → no `no test` for it.
- `test/orders.e2e-spec.js` and `e2e/orders.test.js` name `orders` → neither is listed; with `pipeline.e2ePaths: ["^it/"]`, `it/orders.test.js` is not listed either.
- An edit to `src/feature/shared.js`, and `test/filler1.test.js` … `test/filler4.test.js` rewritten (on the branch) to also hold `shared` → exit 1, `too many tests: …` (5 of the 7 test files: `src/app.test.js` and the 4 changed fillers).
- `.plans/done/x-orders-test.md` and `changelog.d/x-orders-test.yaml` that name `orders`, `src/__snapshots__/orders.spec.js.snap` and `src/__tests__/fixtures/orders.json` → none is listed (the `ignored()` filter and `TEST_EXT_RE`).
- A version-only raise of `package.json` (`--version-file package.json`) and a test that names `package` → that test is not listed.
- An unregistered nested repository in the change → exit 1, `unknown submodule: …`.
- Only edits under `.plans/` and `changelog.d/` on top of `main` (a fixture with the `src/app.js` edit committed and reverted) → exit 0, `scoped: 0 test files (0 changed files)`, `no test: none`.
- 25 named test files plus 60 filler tests → 26 test file lines after the `no test:` line (with `src/app.test.js`; no `… and 5 more`). Fails with `listPaths()`.
- `scope e2e`, `scope full` with no `--base`, or with `--report` → usage, exit 2; `scope full` writes and deletes no mark (a green mark before and after is byte for byte the same).

`flaky full`:

- Change `src/feature/orders.js` (named by `test/orders.test.js`); `--file test/filler1.test.js` → exit 0, `rerun alone: 1 test files`, `test/filler1.test.js`.
- `--file test/orders.test.js` (a scoped test) → exit 1, `touched by the change: test/orders.test.js`; `--file src/app.test.js` → exit 1 too.
- A changed test file `test/filler2.test.js` in the change, `--file test/filler2.test.js` → exit 1 (in the change).
- `--file test/filler1.test.js --file test/orders.test.js` → exit 1 (one touched file is enough).
- `--file src/feature/orders.js` (a changed file, not a test file) or a path that does not exist → exit 1, `not a test file: …` (the first reason of the order).
- `--file file://<repo>/test/filler1.test.js`, `--file <repo>/test/filler1.test.js` (absolute) and `--file filler1.test.js` (the end of one test file path) → each exit 0 with `test/filler1.test.js`; `--file filler.test.js` that ends two test file paths (with a second `lib/filler.test.js` and `test/filler.test.js`) → exit 1, `not a test file: …`.
- The change also holds `NOTES.md` with no test → `--file test/filler1.test.js` still exit 0 (a file with no test adds no touched test).
- No `--file`, `flaky e2e`, or `--report` → usage, exit 2.

Reuse:

- `green()`, then a merge of `main` that brought only `.plans/x.md` → `check full` exit 0. A merge that brought `src/other.js` → exit 1. Guards the reuse after a merge (today's script passes it too; it guards against a change of `changedEntries()`).
- `covers e2e` output unchanged (the existing cases stay green); `covers full` → usage, exit 2.

`test/bootstrap-project.test.mjs`:

- The rendered Commands table has the rows "Suite mark: scope (pipeline runs)" and "Suite mark: flaky (pipeline runs)" with the commands of **Contracts**, and no cell holds a `|`.
- Rendered `skill-auto-pipeline`: the `## Unit-suite runs` section holds the scoped gate (`check full`, then `scope full --base origin/<base>`, then "Test (one file)" with the printed test files, then the fallback to the Final run, in that order), the Final run (`check full`, `start full`, `record full`, in that order) and the Flaky rule (`flaky full`, `--file`, `flaky: <file>`, then `record full`); the Fix round (the type check and the lint for the touched files, `fix the final unit-suite run`); the scoped gate holds the "fewer files ran" rule and `(the final run covers them)`, and does not send a `no test` path to the full run; item 6 Commit runs the Final run before `git status --porcelain`; the commit rules name the final-run fix commit; with and without `HAS_VERSION_BUMP` it has one `start full` line, and `--version-file` only with a version bump; the regression gate and the Test gate name the scoped gate and hold no `start full` line of their own; `## If --stop-after=verify` and item 6 Commit (commit mode) name the Final run; the plan-verification bullet says `met by the final unit-suite run`; without the decision-sheet module there is still no Test gate.
- Rendered `skill-3-test`: Step 3 names the scoped gate of `## Unit-suite runs` with `--report`, and keeps "Test (full)" and its suite-mark sentences for the run without `--report`; item 2 holds the `not ok` marker; item 2a names the Flaky rule first.
- Rendered `skill-auto-pipeline`: `## Unit-suite runs` appears exactly once; `## Phases` item 2 no longer says `one full run as evidence` (both module variants); the Flaky rule names the failed-test count and `SIGSEGV`; the plan-verification bullet holds `start e2e` and `record e2e` and no `as in the regression gate`.
- Rendered `skill-2-implement`: the two sentences name the final unit-suite run for "Test (full)", and no sentence says that `/skill-3-test` Step 3 runs "Test (full)".
- Rendered `skill-5-ship`: `"Test (full)" always runs`, `a retry never reuses "Test (full)"` and `the "Test (full)" reuse of the paragraph above does not apply` are gone; the new "One exception" sentence and `"Test (full)" is the Final run too.` are there; the bullet in "After a merge that brought commits" names the Final run; the flaky pass exception follows `A "flaky" test is a failure that you report, not a pass.`; the stop rules name the Fix round exception and `fix the final unit-suite run`.
- Rendered `skill-6-finish` (decision-sheet module on): Part 3 holds **Merge only on conflict** with `--json mergeable`, `CONFLICTING`, `MERGEABLE`, `UNKNOWN` and `finish part 3: done (not merged: mergeable`, before its merge item, and `**Merge only on conflict**` exactly once; Part 4 holds the Final run before its body item (`--body-file`), and `--json state` before `git push`; the Final run item names the Fix round and `finish part 4: committed`; the description and the AGENTS.md Workflow line say `when the PR has a conflict`; Part 1 item 8 names the scoped gate; no `—` in the text; the description has no `: ` in its value.

### End-to-end tests

None: "Test (end to end)" is "not available yet" in this repo, and the change adds no endpoint.

### Harness constraints

The skill texts are instructions for a model; a unit test can only assert that the rendered text holds the commands and their order. Whether a real run makes one full run is checked on the first upgraded "to PR" run (step 12). The point stays open until a run shows the scoped lines, one final run, and a finish with `done (not merged: mergeable` or a merge after `CONFLICTING`.

### AI output

None.

## Browser test

None — the change edits skill templates, a script and references; no screen changes.

## How to verify

```bash
node --test skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs
node --test test/bootstrap-project.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
npm test
```
