# Plan: the scoped Test step picks fewer tests, and the launcher runs the Codex scoped gate

- **Base**: main
- **Parent**: `.plans/20261218-114812-test-stage-cost-parent.md`
- **Tickets**: [#383](https://github.com/orangeGoran/claude-config/issues/383)
- **Sprint**: test-stage-fix
- **Waits for**: claude-config plan 20261218-114812-test-stage-cost-measure merged
- **Lane**: full (R1 size: 15 files, limit 4)

## Goal

Plans 2 and 5 of the parent plan, as one change:

1. **Fewer scoped tests (plan 2).** `testsOf()` of the template `suite-mark.mjs` gets new defaults: no folder links, and a path text (not an import) counts only at the two ends of a walk. Today a change of 2 files picks most of the 284 unit test files. Example: the #376 commit (`.claude/bootstrap.json` + `.claude/scripts/plan-lanes.mjs`) picked 223 test files in run `20261217-234828-plan-lanes-app-roots`. With the new rule it picks about 155.
2. **The launcher waits, not Codex (plan 5).** The Codex test session does not run the scoped gate any more. After the session, `auto-pipeline.sh` runs one blocking script call, `codex-step.mjs gate`. It runs the scope, the "Test (one file)" row with all the scoped files, and `sortFailures()` for each failing file, then writes the lines into the Codex result block before `finish`. Codex runs only the test files that it wrote or changed and the files of the plan's Tests section. So it makes no `write_stdin` polls on a 20-minute run of 200 files. The parent Findings measured 427 of 482 Codex tool calls as waits, with 26.0M input tokens after them.

Example, end to end, run "to PR" of a plan that changes `.claude/scripts/plan-lanes.mjs` and `.claude/bootstrap.json`, with `AUTO_PIPELINE_ENGINE_TEST=codex`:
1. Codex writes `test/plan-lanes-roots.test.mjs` and runs `node .claude/scripts/check-slot.mjs one test/plan-lanes-roots.test.mjs` (1 file, about 10 s). Its result block has `## Result: done` and `- plan tests: 1 test files, 15 passed` under `## Test runs`, with no `- scoped:` line.
2. The launcher writes the Timeline line `codex test: gate started` and runs `node .claude/scripts/codex-step.mjs gate --worktree <wt> --base origin/main --out <report>-codex-test.txt --log <report>-codex-gate.out`.
3. `gate` runs `suite-mark.mjs scope full --base origin/main`, which gives about 155 files (not 223), then `check-slot.mjs one <155 files>`. The script waits in the test line and for the run, with no model turn.
4. The run passes. `gate` adds `- scoped: 155 test files, exit 0, 2410 tests, 2410 pass, 0 fail` to `## Test runs`. `finish` writes the Timeline line `codex scoped: 155 test files, exit 0, 2410 tests, 2410 pass, 0 fail` and the status TESTED.
5. When 3 files fail instead, `gate` runs `sortFailures()` on them. With plan 3+4 merged, 3 old main failures that are not in the diff become `- base failure:` lines, and the result stays `done`. Without plan 3+4, `sortFailures()` still calls every scoped test of the change "in the change", as today, so the step falls back to Claude. A file of the change that fails becomes `- failed: … — in the change`. The result line stays `## Result: done`, so `finish` gives the reason `tests failed: <files>`, and the step falls back to Claude as today.
6. The gate has a time limit (`CODEX_GATE_TIMEOUT`, default 5400 s, the same as the Codex step). When the limit ends first, the child is stopped by its PID and the result becomes `## Result: failed — no scoped run (gate timeout after 5400 s)`, which is a fallback to the full Claude Test step.

## Context

- Parent plan sections: Findings ("Over-selection comes from the import graph", "Codex polling"), Decisions taken for the owner (the bootstrap upgrade, a smaller scope is safe enough with the batched full suite), Plans items 2 and 5, Open decisions (plan 2 and plan 5).
- Decisions taken for this plan: see **Decisions taken for the owner** below.
- Open decisions this plan does not take: none. The owner decided plan 4's question in the parent (Claude trusts the passed Codex runs after a fallback). This plan helps that decision: the scoped run after a Codex step is now a script run, not a model run.

## Decisions taken for the owner

- **One plan for parent items 2 and 5.** This is the request of the owner (conductor, 2026-12-18). Both items change the scoped gate of the Test step, and the gate of item 5 runs the scope of item 2.
- **The graph rule (open decision of parent plan 2): no folder links, and text links only at the ends of a walk.** The decision is from a probe on 2026-12-18, not from the plan 1 numbers, because the owner said not to wait for plan 1. The rule:
  - (a) A text that names a folder links nothing. This is plan 1's `folders: false`.
  - (b) The walk from a changed path always follows import links. An import link is a quoted text right after `from`, `import`, `import(` or `require(`.
  - (c) A path-text link is followed only at the first step of a walk from a JS or TS path, or when the file that holds the text is a unit test file or a test support file. The support set starts empty and grows until nothing changes: a file joins when it has at least one importer in the import-only graph and every such importer is a unit test file or already in the set. So a cycle of files that no test imports never joins. An example is `apps/dashboard/test/dashboard-helpers.mjs`, which starts `server.mjs` by its path text.
  - (d) A changed path that the graph cannot read (not `GRAPH_EXT_RE`, for example `.json` or `.md`) gets no first-step exception: at its first step, as at every step, only the import links and the text links that a unit test file or a support file holds count.
  - The name key and the walk through test files do not change.
  - Probe: inline `node --input-type=module -e` scripts that import `importGraph()`, `testsOf()`, `nameKey()` and `isUnitTestPath()` of the template `suite-mark.mjs`. The folder rule was turned off in a `/tmp` copy, the import links came from a `from|import|require` regular expression, and the 6 PRs ran in throwaway `git clone --shared` trees at each PR head.
  - Results (today → new rule, unit test files):

    | Change | Today | New rule |
    | --- | --- | --- |
    | #376 files | 227 | 155 |
    | `apps/test-worker/worker.mjs` | 224 | 6 |
    | `.claude/scripts/check-slot.mjs` | 224 | 167 |
    | `AGENTS.md` | 223 | 20 |
    | #357 | 202 | 34 |
    | #347 | 201 | 6 |
    | #359 | 206 | 129 |
    | #349 | 199 | 165 |
    | #332 | 194 | 133 |
    | #335 | 198 | 134 |

  - Over the 6 PRs, the mean goes from 200 to 100. The code change of each PR still picks every test file of that PR. #357 changes only Markdown templates, so the name key `test-review` picks its 3 test files.
  - The 4 proof cases of `test/suite-mark-graph.test.mjs` stay true. The watcher case reaches `dashboard-palette.test.mjs` through `server.mjs` → `dashboard-helpers.mjs` (a test support file).
  - Reason: the plain variants of plan 1 do not fix the #376 shape. `folders: false` alone gives 223. `no-test-walk` gives 226. A cut of `features/index.mjs` gives 198 and breaks proof case 1.
- **The old rule stays as an option.** `testsOf(…, { folders: true, textLinks: 'all' })` gives today's lists. The tests use it, and plan 1's script prints it as the variant `before`. Reason: one switch shows the before and after on the same runs.
- **Proof case 3 of `test/suite-mark-graph.test.mjs` passes `{ folders: true }`.** It tests the folder rule itself ("../features/" makes `features.test.mjs` a direct importer). The rule stays as an option, so the case stays and names the option. Two new proof cases assert the new default (see **Tests**).
- **The gate is a new command of `codex-step.mjs`, run by the launcher after the Codex test session (open decision of parent plan 5: the launcher, not one blocking call of the model).** Reason: Codex's command tool gives control back to the model after a short time and the model polls with `write_stdin`. The run logs show that Codex polls in a loop (parent Findings: 427 of 482 calls). A blocking call does not stop those polls. Only a run outside the model stops them.
- **The Claude test session keeps its scoped gate.** Reason: its wait costs about one extra turn per run. In the 3 newest run logs, `grep -c "run the same wait again"` gives 2 for each log, which is one `check-slot.mjs wait` exit 124 written twice in stream-json. `grep -c "\"command\":\"node .claude/scripts/check-slot.mjs wait"` gives 10, 29 and 32 calls over all the steps of a run. Each call is the one turn that reads a finished run, and a foreground call would also need that turn. Plan 1's script measures the Claude waits. A later plan moves the Claude gate only when its numbers show a cost (the parent plan's Open decisions hold it).
- **The gate runs the worktree's scripts as child processes.** It runs `<worktree>/.claude/scripts/suite-mark.mjs` and `check-slot.mjs`, as the Codex skill does today. It does not import them in-process. Reason: the scope and the test command are those of the worktree, and the chain tests of the launcher replace the two scripts with fakes (`fakeSuiteMark`, `fakeCheckSlot` in `test/bootstrap-project-helpers.mjs`).
- **A failing gate keeps `## Result: done` and adds `- failed:` lines.** `parseResult()` returns the reason of a failed result line before it reads the `- failed:` lines (template `codex-step.mjs` `parseResult()`). So a done line with `- failed:` lines gives the more exact reason `tests failed: <files>`, as a Codex block gives today. Each `- failed:` line names a real test file. Only a gate that could not run the scope (scope exit 1 or 2, `[check-slot] cannot run:`, the time limit) writes `## Result: failed — no scoped run (<reason>)`, and a failure that cannot be placed writes `## Result: failed — tests incomplete (…)` (next decision). Plan 3+4's `codex-step.mjs open` accepts the reason `tests failed: …` (its decision "Partial only for a test result of a finished Codex step").
- **The gate fails closed on a failure it cannot place.** `check-slot.mjs one` cuts more than 20 files into parts and prints each part's output after a `[check-slot] shard <i>/<n> exit <c>` line (`printParts()`). `failingTests()` reads only the last `✖ failing tests:` summary of a text. `failingTests()` also keys failures by test name, so two files of one part with the same failing test name give one entry. So the gate has its own reader, `failurePlaces(partText)`. It reads each failed part on its own and keeps every place, with no dedup by name. A place is each `test at <file>:<line>:<col>` line of the part's last `✖ failing tests:` summary (node:test spec reporter), or each `location: '<file>:<line>:<col>'` line of a `not ok` block (node:test TAP output). Every failing test needs a place that maps to a scoped file. When a failed part gives no failing test, a failing test has no place, or a place does not map, the result line becomes `## Result: failed — tests incomplete (scoped run part <i>/<n>: <k> failing tests not placed; <log>)`, and the gate writes no `- failed:` line for it. That is a full fallback: plan 3+4's `codex-step.mjs open` refuses every result line except `done` and `failed — tests failing`, so Claude never reads a part label as a file. A run with only some failures placed can never give `done`. Reason: a missed failure of the change would pass the step. Other runners (Jest, vitest, pytest) give no place that the gate can read, so every failing gate there is a full fallback to Claude. That is the safe side, and it is no worse than today, where all 6 Codex test steps of A/B round 1 fell back.
- **The gate has one time limit for all of its work.** The Codex watchdog does not cover the gate, and `check-slot.mjs` has no limit. A hanging test would keep the run live and hold its test-line ticket. The gate sets one deadline at its start, from `CODEX_GATE_TIMEOUT` seconds. The value must be a positive whole number: empty, `0` or any other value gives 5400. Every child of the gate runs with `spawnSync` and `timeout` = the time left: the scope call, the scoped run, and each run of `sortFailures()` (the gate passes a `runOne` that has the deadline). When no time is left before a child starts, or a child times out, the result is `noRun` = `gate timeout after <s> s`. `spawnSync` sends SIGTERM to the child by its PID. `check-slot.mjs` handles the signal: it stops its part groups, TERM first and KILL after 10 s (`drainGroup()`, `KILL_WAIT_MS`), and gives back its tickets. `suite-mark.mjs` starts no child. Nothing is stopped by name.
- **The gate runs before the hook checks.** `codex_step()` runs the protected-path check, the lint and a second check after the Codex process. The gate's tests can write into the worktree too, so the gate runs right after the Codex process ends and before that loop. The check then also covers what the tests changed, and fails closed on a protected path as it does for Codex. Today Codex runs its scoped tests inside its session, also before the check, so the order of tests, check and lint does not change.
- **The gate does not run when the block already falls back.** A done block with a `- sandbox:` or `- failed:` line falls back to Claude anyway (`parseResult()`). The skill writes each end-to-end file as `- sandbox:`. So in that case the gate prints `gate: skipped (the block already falls back)` and runs nothing.
- **Codex no longer fixes the other scoped tests.** Codex runs only its own test files and the plan's test files. A scoped test that the change breaks is found by the gate after the session and falls back to Claude (with plan 3+4: only that file). Reason: the fix loop over the whole scope is the work that made Codex poll. The Claude session fixes those files.
- **`testsOf()` builds two graphs.** With `textLinks: 'ends'`, it calls `importGraph()` twice (full and import-only), so each graph file is read twice (about 290 files in this repo). The cost is milliseconds, and `importGraph()` keeps its one-graph shape for its callers.
- **`sortFailures()` keeps its own `check-slot.mjs`.** It runs `check-slot.mjs` next to `codex-step.mjs` (`CHECK_SLOT`), and the gate's scope and run use the worktree's copies. In a pipeline run both are the same rendered file of the repo. This is a deviation from the decision "The gate runs the worktree's scripts", with this reason: `sortFailures()` is shared with plan 3+4 and stays unchanged here.
- **Plan 1's options compose with the new rule.** `testWalk: false` and `cut` work the same under `textLinks: 'ends'` and `'all'`: a cut path is never queued, and with `testWalk: false` a found test file is not queued. The plan 1 tests that pin today's defaults pass `{ folders: true, textLinks: 'all' }` from now on (step 4 and step 6).
- **Runs in parallel with plan 3+4 (`.plans/20261218-140958-test-stage-base-failures-partial-fallback.md`), no Waits-for.** Both plans edit the template `codex-step.mjs`, `pipeline-test/SKILL.md`, `test/bootstrap-project-codex-steps.test.mjs` and `docs/plans-dashboard.md`, but neither one needs the other's code. Each merge order is safe. With this plan first, the gate's sort marks scoped tests "in the change" as today, so a failing gate falls back to Claude as today, only sooner. With plan 3+4 first, the gate gets its narrower sort through `sortFailures()`. The gate tests use only a file of the diff (`in the change` in both orders) and a file that fails on the base (a base failure in both orders), so they pass in either order. The plan that merges second merges `main` first (`/merge-parent`). A conflict in `pipeline-test/SKILL.md` is resolved with these rules: this plan's rule wins where it says who runs the scope and the sort (the launcher's `gate`); plan 3+4's sort semantics (`flakyFiles(…, { scoped: false })`, the new `- failed:` reasons) stay in `sortFailures()`, which `gate` calls; and plan 3+4's sentence "That block keeps … `## Test runs` (with the `- scoped:` line of the gate)" stays true when the gate ran, because `gate` writes that line into the block before `finish`, so `codex-step.mjs open` finds it. A block that Codex itself ends as failed (for example a plan test of its own that still fails) gets no gate run and no `- scoped:` line, so `open` says `full: no - scoped: line` and the full Claude Test step runs. That is the safe side, and plan 3+4 already handles it.
- **Only templates change.** `.claude/scripts/*`, `.claude/skills/*` and `.codex/skills/*` of this repo are rendered copies, and a headless run cannot write `.claude/` or `.codex/`. They get the change with `/bootstrap-project --upgrade` after the merge (owner, by hand), as the parent plan decides. Until then, the pipeline of this repo uses the old scope and the old Codex skill.

## Hard rules

- **Restart after dashboard changes.** Applies: `apps/dashboard/features/test-line/branch-suite-core.mjs` and `branch-suite.mjs` import the template `suite-mark.mjs` (parent plan, plan 1 Hard rules). The run report lists `npm run restart` under Open items.
- **No npm dependencies.** Kept: Node built-ins and Bash only.
- **Public repo: no private data.** Kept: the tests use made-up paths in temp repos. The plan names only repo paths and run slugs.
- **Global rules affect every project.** The templates change the scoped gate of every bootstrapped repo, but only after a fleet wave (parent decision). No root `CLAUDE.md` or `skills/*/SKILL.md` outside `skills/bootstrap-project/templates/` changes.
- **Never stop processes by name.** Kept: `gate` stops nothing. The launcher's watchdog of the Codex session does not change.
- **Tests for logic changes.** Kept: new cases in the template `suite-mark.selftest.mjs` and `codex-step.selftest.mjs`, two new proof cases in `test/suite-mark-graph.test.mjs`, a chain case in `test/bootstrap-project-codex-steps.test.mjs`, and a case for the `before` variant in `test/test-stage-cost.test.mjs`.
- **Docs: current state only.** Kept: `docs/plans-dashboard.md` (the Codex fallback paragraph) describes the gate in the current state, in ASD-STE100.

## Contracts

The result block of the Codex test skill (`## Test runs`) is a contract between `.codex/skills/pipeline-test/SKILL.md` and `codex-step.mjs` (`parseResult()`, `finishCommand()`). It changes:
- Codex writes `- plan tests: <k> test files, <counts>` and no `- scoped:` line.
- `gate` writes the `- scoped:` line and the sort lines.
- `parseResult()` keeps its rule that a done test block needs a `- scoped:` line. After `gate`, that line comes from the script.

`apps/dashboard/features/insights/run-stats.mjs` reads only the prompt of the session (`Use the pipeline-test skill`), which does not change.

## Reference implementation

- Closest existing pattern: `sortFailures()` of the template `codex-step.mjs` (a script runs `check-slot.mjs one`, reads the output with `failingTests()`, writes `## Test runs` lines, and takes an injected `runOne` for the selftest), and `codex_step()` of the template `auto-pipeline.sh` (each node call runs under `$tag` and is guarded with `|| rc=$?`).
- Files read end to end: the template `suite-mark.mjs` (`pathTexts()`, `importGraph()`, `testsOf()`, `scopedTests()`, `flakyFiles()` doc comment, `normalizeFailed()`), the template `codex-step.mjs` (header, `OPTIONS`, `parseResult()`, `finishCommand()`, `failingTests()`, `runAlone()`, `sortFailures()`, `main()`), the template `auto-pipeline.sh` (`codex_phase_for()`, `codex_step()`), `modules/codex/dot-codex/skills/pipeline-test/SKILL.md`, `core/dot-claude/skills/skill-auto-pipeline/unit-suite.md`, `test/suite-mark-graph.test.mjs`, `test/bootstrap-project-helpers.mjs` (`fakeCheckSlot`, `fakeSuiteMark`, `chainSetup()`), `test/bootstrap-project-codex-steps.test.mjs` (the codex chain tests, the skill text checks), `.plans/20261218-114812-test-stage-cost-measure.md` (the options and `scopeVariants()`).
- Mirror:
  - `sortFailures({ root, base, files, runOne })` → `scopedGate({ root, base, scope, runFiles, runOne })`, with injected runners and default child-process runners.
  - `main()` `sort` branch → `gate` branch. `OPTIONS.sort` → `OPTIONS.gate`.
  - The `check` call of `codex_step()` (a guarded node call under `$tag`) → the `gate` call, which runs before the check loop.
  - Plan 1's `opts.folders` of `importGraph()` → `opts.importsOnly`. Plan 1's `opts.testWalk` / `opts.cut` of `testsOf()` → `opts.textLinks`.
- Deviations:
  - `gate` writes into the Codex result file (`--out`) and not into the report. Reason: `finish` stays the one writer of the report, so a gate error leaves the report as it was.
  - The gate's `check-slot.mjs one` output goes to a file (`--log`) and not to a buffer. Reason: a run of 150 files prints megabytes, and the file is the evidence for the Claude session after a fallback.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` — modified: importsOnly option of importGraph(), textLinks option and new defaults (folders false, textLinks 'ends') of testsOf(), the test support set, doc and header comments.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs` — modified: cases of the new rule and of the old rule as an option; the existing folder-rule cases and plan 1's default cases pass the old options.
- `test/suite-mark-graph.test.mjs` — modified: proof case 3 passes the folders option; two new proof cases.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs` — modified: the gate command (scopedGate(), gate output parse, result block rewrite), header comment, OPTIONS, USAGE.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.selftest.mjs` — modified: gate cases.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` — modified: codex_step() runs gate for the test phase before finish; the gate log in the two remove lists of the Codex files.
- `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md` — modified: no scoped gate and no sort in the session; the plan tests line; the Limits exception.
- `test/bootstrap-project-helpers.mjs` — modified: fakeSuiteMark prints a scope answer for scope full; fakeCheckSlot prints node:test counts.
- `test/bootstrap-project-run-base.test.mjs` — modified: its TEST_DONE copy without the Codex scoped line; the gate base assertion.
- `test/bootstrap-project-codex-steps.test.mjs` — modified: TEST_DONE without the scoped line, the gate in the chain order, a failing gate case, the skill text checks, the gate log in the list of removed Codex files.
- `scripts/test-stage-cost.mjs` — modified: the before variant in scopeVariants().
- `test/test-stage-cost.test.mjs` — modified: the before variant case; plan 1's today count of the scopeVariants case.
- `docs/plans-dashboard.md` — modified: the Codex fallback paragraph names the launcher gate and its time limit.
- `skills/bootstrap-project/references/contracts.md` — modified: the Codex result row (the gate writes the scoped and sort lines).
- `skills/bootstrap-project/references/checklist.md` — modified: the codex-step row names gate.
- `.plans/20261218-114812-test-stage-cost-parent.md` — modified: item 2 and 5 built, the open item for the Claude gate.
- `changelog.d/20261218-test-stage-scope-and-gate.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `gate` command | template `codex-step.mjs` | `scopedGate()` (export, for the selftest) | template `auto-pipeline.sh` `codex_step()` (child process) | `OPTIONS.gate`, `USAGE`, the header comment, the `main()` branch |
| `normalizeFailed()` | template `suite-mark.mjs` | already exported | template `codex-step.mjs` (`import … from './suite-mark.mjs'`, next to `flakyFiles`) | none |

The allow rules: `codex-step.mjs` already runs from the launcher (`node "$REPO/.claude/scripts/codex-step.mjs"`), outside the Claude permission rules, so the gate needs no new rule. The Codex skill drops the `codex-step.mjs sort` call.

## Breaking changes

- `importGraph(root, files, extra, opts)`: plan 1 adds `opts.folders` with the default `true`. This plan sets the default to `false` and adds `opts.importsOnly` (default `false`). Callers (`grep -rln "importGraph\|testsOf\|scopedTests\|flakyFiles" --include=*.mjs . --exclude-dir=node_modules --exclude-dir=.plans`, 2026-12-18): the template and repo `suite-mark.mjs` and selftest, the repo `codex-step.mjs`, `test/suite-mark-graph.test.mjs`, and, after plan 1, `scripts/test-stage-cost.mjs`. The repo copies change only at the owner's upgrade. `test/suite-mark-graph.test.mjs` case 3 gets `{ folders: true }`.
- `testsOf()` default lists get shorter. Consumers: `scopedTests()` (`scope full`, the Claude and Codex gates), `flakyFiles()` (`sortFailures()` "in the change": fewer files count as touched, so more old main failures get their base run; this is the goal of parent plan 3 too), and the dashboard branch suite (`branch-suite-core.mjs`, `branch-suite.mjs`), which runs the full suite and uses `suite-mark.mjs` only for marks.
- The Codex test result block no longer has the `- scoped:` line from Codex (see **Contracts**). The only reader is the template `codex-step.mjs` (`parseResult()`, `finishCommand()`, and plan 3+4's `openWork()`), which this plan changes too: it gets the `gate` command and the new result line `## Result: failed — tests incomplete (…)`, which `finish` already treats as a fallback reason.
- Tests that pin today's defaults: the existing folder-rule cases of the template `suite-mark.selftest.mjs` (`importersOf()` and the case "scope full: a text that names a folder reaches every file below it"), plan 1's selftest cases ("no options gives the same lists", "with the default it does", "with the default it lists `test/b.test.mjs`"), and plan 1's `scopeVariants` case in `test/test-stage-cost.test.mjs` ("`today` picks 3"). Steps 4 and 6 update them.

## Steps

1. Check that plan 1 is merged: `grep -n "testWalk" skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` and `grep -n "scopeVariants" scripts/test-stage-cost.mjs` both find lines. If one finds nothing, stop with FAILED and the reason "plan 1 not merged". Run the caller grep of **Breaking changes** and compare. A new caller that relies on the folder rule is a stop and a report line.
2. In the template `suite-mark.mjs`, `pathTexts()` marks each text that is in an import position: a quoted text or a template literal with no `${`, directly after `from`, `import`, `import(` or `require(`, with spaces allowed in between. A comma run is never an import. `importGraph()` gets `opts.importsOnly` (default `false`). When it is `true`, only the import texts link, with the same candidates and aliases. Change the default of `opts.folders` to `false`. Update the doc comments.
3. In `testsOf()`, add `opts.textLinks` (`'ends'` by default, or `'all'`). With `'all'` and `folders: true`, the lists are as today. With `'ends'`, it builds the full graph and the import-only graph (both with the same `folders` value). It computes the test support set as the decision says: it starts empty and grows until nothing changes; a file joins when it has at least one importer in the import-only graph and every such importer is a unit test file or already in the set. `reachedTests(p)` then takes, at each node, its import-only importers. It also takes its full-graph importers when (i) the node is the start path and the start path is a graph file (`GRAPH_EXT_RE`), or (ii) the importer is a unit test file or a support file. Plan 1's `testWalk` and `cut` apply as they do today (a cut path is never queued; with `testWalk: false` a found test file is not queued). The rules for a test-file start path, for a deleted unit test file and for the name key do not change. Update the doc comment and the `scope` part of the header comment.
4. In the template `suite-mark.selftest.mjs`:
   - `importersOf(r, p, opts)` passes `opts` to `importGraph()`.
   - The cases that test the folder rule itself pass `{ folders: true }`: "importGraph: a comma run of texts is one path; …" and the `importersOf()` calls of "scope full: a text that names a folder reaches every file below it".
   - The `scope(…)` part of that last case asserts the new default: the folder text no longer picks `test/features.test.js`. Its name becomes "scope full: a text that names a folder links nothing by default; with folders true it reaches every file below it".
   - Plan 1's cases that pin today's defaults ("no options gives the same lists …", "with the default it does", "with the default it lists `test/b.test.mjs`") pass `{ folders: true, textLinks: 'all' }` and say "the old rule" in their names.
   - Add the cases of **Tests → Unit tests** (suite-mark).
   - Then run `node .claude/scripts/check-slot.mjs one skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs`. Another existing case that fails now and depends on a folder link or on a text link in the middle of a walk gets `{ folders: true, textLinks: 'all' }` and a one-line comment. A case of the `scope` command (no options there) gets the expectation of the new rule. List each such case in the run report.
5. In `test/suite-mark-graph.test.mjs`, pass `{ folders: true }` in proof case 3 (`importGraph(ROOT, files(), [], { folders: true })`) and add the two new proof cases of **Tests**. Then run `node .claude/scripts/check-slot.mjs one test/suite-mark-graph.test.mjs`.
6. In `scripts/test-stage-cost.mjs` `scopeVariants()`, add the variant `before` (`{ folders: true, textLinks: 'all' }`) as the first entry. In `test/test-stage-cost.test.mjs`, the `scopeVariants` case: `before` picks 3 (plan 1's old `today` value), and `today` now picks 2, because the folder text `'src/'` of `test/roots.test.mjs` links nothing. Run `node .claude/scripts/check-slot.mjs one test/test-stage-cost.test.mjs`.
7. In the template `codex-step.mjs`, add `gate` to `OPTIONS` (`need: ['worktree', 'base', 'out', 'log']`), to `USAGE` and to the header comment (what it runs, what it writes, the time limit, exit 0 / 1 / 2). Import `normalizeFailed` from `./suite-mark.mjs`, next to `flakyFiles`.
8. Add the exported `scopedGate({ root, base, log, limitMs, scope = runScope, runFiles = runMany, runOne })`. It returns `{ lines, noRun, unplaced }`: `lines` are the `## Test runs` lines of the gate, `noRun` is null or the reason of a gate that could not run the scope, and `unplaced` is null or the text `scoped run part <i>/<n>: <k> failing tests not placed`. It sets `deadline = Date.now() + limitMs` at its start. Each child gets `timeout: deadline - Date.now()`; when that is 0 or less before a child starts, or a child gives `ETIMEDOUT`, the gate stops and `noRun` = `gate timeout after <s> s`. The default `runOne` is a deadline-aware copy of `runAlone()` (the same `spawnSync` of `CHECK_SLOT` with the `timeout`); `sortFailures()` gets it. On no time left or `ETIMEDOUT`, it throws an error with `code: 'GATE_TIMEOUT'`. `sortFailures()` removes its base worktree in its `finally`, and `scopedGate()` catches that error and gives `noRun`.
   - `runScope(root, base, timeout)` spawns `node <root>/.claude/scripts/suite-mark.mjs scope full --base <base>` in `root`. Exit 1 or 2, or no `scoped: <k> test files` first line → `noRun` = `scope full exit <c>: <first line>`.
   - 0 test files → the line `- scoped: 0 test files — no scoped tests; <line 2>`.
   - Else `runMany(root, files, log, limitMs)` spawns `node <root>/.claude/scripts/check-slot.mjs one <files>` with stdout and stderr into the file `log` (`openSync(log, 'w')`, the `stdio` of `spawnSync`, no buffer, `timeout` as above, `killSignal: 'SIGTERM'`). The files go as separate arguments (no shell text), and `check-slot.mjs` cuts them into parts itself. It returns `{ code, out, timedOut }` (`out` is the file text; `timedOut` when `spawnSync` gives the error code `ETIMEDOUT`). `timedOut` → `noRun` = `gate timeout after <s> s`. A `[check-slot] cannot run:` line → `noRun` = that line.
   - The counts are the sums of the `ℹ tests`, `ℹ pass`, `ℹ fail` and `ℹ skipped` lines over the whole output. The line is always `- scoped: <k> test files, exit <c>, <t> tests, <p> pass, <f> fail` (and `, <s> skipped` when s > 0). With no `ℹ` line it is `- scoped: <k> test files, exit <c>`.
   - Exit 0 → only the `- scoped:` line.
   - Else the gate reads the failures part by part. The parts are the text after each `[check-slot] shard <i>/<n> exit <c>` line, up to the next such line or the first `[check-slot] failing in part` line; a run with no shard line is one part with the exit of the run. For each part with a non-zero exit, the exported `failurePlaces(partText)` gives `{ places, unplaced }`, with no dedup by test name:
     - Spec output: in the part's last `✖ failing tests:` summary, each `✖ <name>` line with a `test at <loc>` line right before it gives one place, and each `✖ <name>` line with none counts in `unplaced`.
     - TAP output (no such summary): each `not ok` line whose block has a `location: '<loc>'` line gives one place, and each one without a location counts in `unplaced`.
     - Each place becomes a file: drop `file://`, cut the `:<line>:<col>` or `:<line>` end, then `normalizeFailed(root, file, scoped files)`. A null counts in `unplaced`. A failed part with no failing test at all counts 1 in `unplaced`.
   - Any part with `unplaced` > 0 → `unplaced` = `scoped run part <i>/<n>: <k> failing tests not placed` (the first such part), and the gate writes no `- failed:` line for it. This is fail closed.
   - Else the placed files of all parts (no duplicates by file) go to `sortFailures({ root, base, files, runOne })`, and its lines come after the `- scoped:` line.
9. Add `gateCommand(opts)`, called by the `gate` branch of `main()`:
   - It reads `--out` and strips code fences as `parseResult()` does. When its result line is not `## Result: done`, it prints `gate: skipped (result not done)` and exits 0 (`finish` then gives the fallback reason). When `## Test runs` already has a `- sandbox:` or `- failed:` line, it prints `gate: skipped (the block already falls back)` and exits 0. `codex_step()` removes `--out` before each Codex session, so the gate never reads its own lines of an earlier run.
   - Else it runs `scopedGate()` with `limitMs` from `CODEX_GATE_TIMEOUT` (seconds; it must be a positive whole number: empty, `0` or any other value → 5400). It writes the result file again (`writeAtomic`): the `- scoped:` lines that Codex wrote are removed from `## Test runs`, and the gate lines are added at the end of that section. With no `## Test runs` section, it adds the section before `## Lint`, or at the end. With `noRun`, the result line becomes `## Result: failed — no scoped run (<noRun>)`. Else with `unplaced`, it becomes `## Result: failed — tests incomplete (<unplaced>; <log>)`. Else the result line stays `## Result: done`; a `- failed:` line makes `finish` fall back with `tests failed: <files>`.
   - It prints the first gate line (or `gate: no scoped run (<noRun>)`, or `gate: tests incomplete (<unplaced>)`), and exits 0 when no `- failed:` line was added and `noRun` and `unplaced` are null, else 1. An error exits 2 (the `main()` catch).
10. In `codex-step.selftest.mjs`, add the gate cases of **Tests**. Run `node .claude/scripts/check-slot.mjs one skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.selftest.mjs`.
11. In the template `auto-pipeline.sh` `codex_step()`, add a `gate` call for the test phase:
    - Where: right after the line `echo "$(now) codex $1: exit $rc" >> "$4" || true` and before the hook-check loop (`while :; do`), only when `[ "$1" = test ] && [ "$rc" -eq 0 ]` and no timeout line is in `$out` (`! grep -q '^auto-pipeline: codex step timeout' "$out"`). So the check, the lint and the second check also cover the files that the gate's tests changed.
    - Before the call, write `echo "- $(now) — codex test: gate started" >> "$3" || true` and set a local `glog="${3%.md}-codex-gate.out"`.
    - The call: `( cd "$2" && sh -c '"$@"; exit $?' "$tag" node "$step_js" gate --worktree "$2" --base "origin/${RUN_BASE:-$BASE_BRANCH}" --out "$last" --log "$glog" ) >> "$4" 2>&1 || grc=$?`, with `grc=0` declared in the `local` line.
    - `grc` 0 or 1 → go on to the check loop, then to `finish`, which reads the rewritten block. Any other value → remember `CODEX_REASON="gate exit $grc"`, still run the check loop (a failed check sets FAILED as today), and return with that fallback reason before `finish`.
    - The gate inherits `CODEX_GATE_TIMEOUT` from the launcher's environment. Next to `CODEX_STEP_TIMEOUT`, add `CODEX_GATE_TIMEOUT="${CODEX_GATE_TIMEOUT:-5400}"` with a `case` guard that also turns `0` into 5400 (`''|*[!0-9]*|0) CODEX_GATE_TIMEOUT=5400 ;;`), and `export CODEX_GATE_TIMEOUT`.
    - Add `"$RUNS_DIR/$slug-codex-gate.out"` to both remove lists of the Codex files (the lists that hold `$slug-codex-test-lint.txt`).
    - Update the comment above `codex_step()`.
12. In the template `pipeline-test/SKILL.md`:
    - The `description` of the front matter: "… It writes the missing unit tests of the plan and runs them in the fix loop; the launcher runs the scoped gate after it (codex-step.mjs gate) …".
    - **No scoped run**: only the "Test (one file)" row "not available yet" case stays (Codex runs no `scope full` any more).
    - **Read the failures of a long run** and **Test commands**: drop the words about `codex-step.mjs sort`.
    - **The "Test (one file)" row**: "That write is the one write outside the worktree that is allowed (Limits)."
    - Keep the words "full access limited to the worktree and the test line folder" in the description: `test/test-line-guard.test.mjs` checks them.
    - Replace the bullet **The scoped gate** with this rule: run "Test (one file)" only with the test files that you wrote or changed and the test files that the plan's Tests section names, also in each run of the fix loop; do not run `suite-mark.mjs scope` and do not run the scoped list; the launcher runs the scoped gate after the session (`codex-step.mjs gate`) and adds the `- scoped:` line and the sort lines to your block.
    - Replace **Tests still failing after the fix loop** with this rule: a file of yours that still fails → `- failed: <file> — in the change`, and `## Result: failed — tests failing`.
    - Remove the bullets **The `- scoped:` line is the run of all the scoped files of the gate** and the `codex-step.mjs sort` exception of **Limits**. Limits then reads: "The one exception: `check-slot.mjs` writes its ticket in the test line folder `~/.cache/claude-check-slots/`; never write there yourself."
    - The **Last message** block gets `- plan tests: <k> test files, <counts>` in place of `- scoped:`. Its last paragraph says that a done block with no `- plan tests:` line is still done, because the gate adds the `- scoped:` line.
    - Keep **No scoped run** for the case where "Test (one file)" is "not available yet".
13. In `test/bootstrap-project-helpers.mjs`:
    - `fakeSuiteMark` prints `scoped: 2 test files (1 changed files)`, `no test: none`, `test/a.test.mjs` and `test/b.test.mjs` when its first two arguments are `scope full`.
    - `fakeCheckSlot` prints `ℹ tests 14` and `ℹ pass 14`, and exits with `FAKE_SLOT_EXIT` (default 0). With a non-zero exit it also prints `✖ failing tests:`, `test at test/a.test.mjs:3:1` and `✖ a fails`.
    - Both still record their argv. Update the comment above them: the launcher's Codex test step now calls them (scope and run), and a Claude-only chain still calls neither.
    - In `test/bootstrap-project-run-base.test.mjs`, its `TEST_DONE` (the copy with a Codex `- scoped:` line) gets the `- plan tests:` line, and its Codex test case asserts that the fake `suite-mark.mjs` got `scope full --base origin/<the run base of the case>`.
    - In `test/bootstrap-project-codex-steps.test.mjs`:
      - `TEST_DONE` gets `- plan tests: 1 test files, 3 passed` in place of its `- scoped:` line.
      - The first chain case expects `/codex test: gate started/` before `/codex scoped: 2 test files, exit 0, 14 tests, 14 pass/`, and `r.suite` holds `MARK scope full --base origin/develop` and `SLOT one test/a.test.mjs test/b.test.mjs`.
      - The sandbox case keeps its sandbox line, and now also asserts that the gate did not run (`r.suite` is `[]`, the log has `gate: skipped (the block already falls back)`).
      - Add the failing gate case of **Tests**.
      - Update the skill text checks of the test phase: the two-exception text becomes the one-exception text, and the sort strings go; the gate text is checked instead.
      - Add `codex-gate.out` to the list of removed Codex files in the cleanup case.
    - Run `node .claude/scripts/check-slot.mjs one test/bootstrap-project-codex-steps.test.mjs test/bootstrap-project-chain.test.mjs test/bootstrap-project-run-base.test.mjs test/codex-step-script.test.mjs`.
14. In `docs/plans-dashboard.md`, in the Codex fallback paragraph (it starts with "A Codex step falls back"), replace the sentence about `codex-step.mjs sort`. The new text says three things: after a Codex test session, the launcher runs the scoped tests itself (`codex-step.mjs gate`, time limit 90 minutes, `CODEX_GATE_TIMEOUT`), so Codex does not wait for them; it runs each failed test file that the change does not touch alone, and on the base branch in a temporary worktree; and a gate that cannot run the scope, or that ends at its limit, falls back with `no scoped run`; a failure that the gate cannot place in a test file falls back with `tests incomplete`, which is always the full Claude Test step.
15. In `skills/bootstrap-project/references/contracts.md`, the Codex result row: the `- scoped:` line and the sort lines of `pipeline-test` come from `codex-step.mjs gate` (writer of those lines), and Codex writes `- plan tests:`. In `skills/bootstrap-project/references/checklist.md`, the codex-step row: "… and the scoped gate after a Codex test session (`gate`: scope, run, sort)".
16. In `.plans/20261218-114812-test-stage-cost-parent.md`, items 2 and 5: replace the link with `.plans/done/20261218-142752-test-stage-scope-and-gate.md` and add "built". The decisions and the open item for the Claude gate are already in the parent.
17. Add `changelog.d/20261218-test-stage-scope-and-gate.yaml` with `/changelog-entry` (team summary: the scoped Test step picks about half the test files, and the launcher runs the Codex scoped gate, so Codex does not poll; no customer note).
18. Run the full check of **How to verify**. Write the restart and the owner's `/bootstrap-project --upgrade` under Open items.

## Tests

### Unit tests

The template `suite-mark.selftest.mjs` uses a temp git repo with these files:
- `src/core.mjs`
- `src/use.mjs` (`import './core.mjs'`)
- `tools/runner.mjs` (only the text `'src/use.mjs'`, a spawned script, no import)
- `app/registry.mjs` (`import '../src/use.mjs'`)
- `app/server.mjs` (`import './registry.mjs'`)
- `test/helpers.mjs` (only the text `'../app/server.mjs'`, as `path.join(dir, '..', 'app', 'server.mjs')`)
- `test/use.test.mjs` (`import '../src/use.mjs'`)
- `test/server.test.mjs` (`import './helpers.mjs'`)
- `test/runner.test.mjs` (`import '../tools/runner.mjs'`)
- `tools/roots.mjs` (the text `'src/'`)
- `test/roots.test.mjs` (`import '../tools/roots.mjs'`)
- `conf/settings.json`
- `tools/reader.mjs` (the text `'conf/settings.json'`)
- `test/reader.test.mjs` (`import '../tools/reader.mjs'`)
- `test/settings.test.mjs` (the text `'conf/settings.json'`)
- `app/main.mjs` (`import '../tools/runner.mjs'`, `import '../tools/reader.mjs'`, `import '../tools/roots.mjs'`). So no file of `tools/` is a test support file: each one has an importer that is not a test.
- `lib/a.mjs` (`import './b.mjs'`) and `lib/b.mjs` (`import './a.mjs'`), a cycle that no test imports.

The cases:
- Default, `src/core.mjs`: it lists `test/use.test.mjs` (import chain) and `test/server.test.mjs` (core ← use ← registry ← server ← helpers, through a text link held by the support file `test/helpers.mjs`). It does not list `test/runner.test.mjs` (the text link of `tools/runner.mjs` is in the middle of the walk) or `test/roots.test.mjs` (a folder text). Each assertion fails if one rule is missing.
- Default, `src/use.mjs`: it lists `test/runner.test.mjs` (a text link at the first step).
- Default, `conf/settings.json` (not a graph file): it lists `test/settings.test.mjs` and not `test/reader.test.mjs`.
- `{ folders: true, textLinks: 'all' }` gives the old lists: `src/core.mjs` also lists `test/runner.test.mjs` and `test/roots.test.mjs`, and `conf/settings.json` also lists `test/reader.test.mjs`. This proves that the option keeps the old rule.
- `importGraph(root, files, [], { importsOnly: true })` has the edge `src/use.mjs` ← `app/registry.mjs` and no edge `src/use.mjs` ← `tools/runner.mjs`. A comma run `'..', 'x.mjs'` after `import(` is not an import.
- The support set: `test/helpers.mjs` is support (only tests import it). `app/server.mjs` is not (no test imports it), `tools/runner.mjs` is not (`app/main.mjs` imports it), and `lib/a.mjs` and `lib/b.mjs` are not (a cycle with no test importer).
- Plan 1's options under the new default: `cut: ['app/registry.mjs']` takes `test/server.test.mjs` out of the list of `src/core.mjs`, and `testWalk: false` keeps `test/use.test.mjs` in it.

`test/suite-mark-graph.test.mjs` (this repo, read only):
- Case 3 with `{ folders: true }` stays green.
- New: `apps/test-worker/worker.mjs` lists fewer than 20 unit test files. Today it lists 224 (probe of 2026-12-18), so this fails without rule (a).
- New: `AGENTS.md` lists fewer than a quarter of the unit test files, and lists each unit test file of `importGraph(ROOT, files()).get('AGENTS.md')` (the direct text links, which skip comments). Today it lists 223 of 284, so this fails without rule (d).

The template `codex-step.selftest.mjs`: `scopedGate()` with injected `scope`, `runFiles` and `runOne`:
- scope exit 1 → `noRun` = `scope full exit 1: unknown submodule: sub`.
- 0 files → the line `- scoped: 0 test files — no scoped tests; no test: README.md` and `noRun` null.
- A pass with `ℹ tests 5` / `ℹ pass 5` in two shards → `- scoped: 2 test files, exit 0, 10 tests, 10 pass, 0 fail` (the counts are summed).
- One part, exit 1, with `test at test/notes.test.mjs:3:1` and, in a second case, with `test at <root>/test/notes.test.mjs:3:1` and with `test at file://<root>/test/notes.test.mjs:3:1` → `sortFailures()` runs with `['test/notes.test.mjs']` each time (the `:<line>:<col>` end is cut before `normalizeFailed()`). Use the `sortRepo()` fixture of the existing `sortFailures` cases (`repoTest`): `test/notes.test.mjs` is in the diff and gives `- failed: test/notes.test.mjs — in the change`, and `test/beta.test.mjs` with its failing text (as in the existing base-failure case) gives a `- base failure:` line and no `- failed:` line. Both results are the same with and without plan 3+4.
- `failurePlaces()` on one part whose summary has `✖ adds` twice, once after `test at test/a.test.mjs:3:1` and once after `test at test/c.test.mjs:9:1` → both places. Today's `failingTests()` keys by name, so this fails with it.
- `failurePlaces()` on TAP output: two `not ok` blocks with `location: '<root>/test/a.test.mjs:3:1'` and one with no `location:` → 1 place and `unplaced` 1.
- Two failed parts (`[check-slot] shard 1/3 exit 1`, `shard 2/3 exit 0`, `shard 3/3 exit 1`), each with its own `✖ failing tests:` summary → the files of both parts go to the sort. Today's `failingTests(out)` on the whole text finds only the last summary, so this fails without the per-part read.
- A failed part with a placed failure, and another failed part with only `✖ boom` (no `test at`) → `unplaced` = `scoped run part 3/3: 1 failing tests not placed`, no `- failed:` line for it, also when the placed file sorts as a base failure.
- Exit 1 with no failing test at all → `unplaced` = `scoped run part 1/1: 1 failing tests not placed`.
- A `[check-slot] cannot run: …` line → `noRun` = that line.
- `runFiles` gives `{ timedOut: true }` → `noRun` = `gate timeout after 1 s` (with `limitMs` 1000). A `scope` that gives `{ timedOut: true }` → the same `noRun`, and `runFiles` is never called. A `runOne` of the sort that sees no time left → the same `noRun`.
- A real time limit, as a process (spawn `node <template codex-step.mjs> gate …` with `CODEX_GATE_TIMEOUT=1`, on a temp worktree whose `.claude/scripts/suite-mark.mjs` prints one scoped file, and whose `.claude/scripts/check-slot.mjs` writes its PID to a file and sleeps 30 s) → the gate ends in under 10 s, the result line is `## Result: failed — no scoped run (gate timeout after 1 s)`, and the PID of the fake is gone (`process.kill(pid, 0)` throws).

`gateCommand` on a temp result file:
- A done block with a Codex `- scoped:` line gets that line replaced by the gate line.
- A done block in a code fence, and a done block with no `## Test runs` section, both get the gate lines under `## Test runs` (before `## Lint`).
- A failed block is left byte for byte, and the command exits 0 with `gate: skipped (result not done)`.
- A done block with a `- sandbox:` line is left byte for byte, and the command exits 0 with `gate: skipped (the block already falls back)`; the injected `scope` is never called.
- A gate with `unplaced` writes `## Result: failed — tests incomplete (scoped run part 3/3: 1 failing tests not placed; <log>)`, and `parseResult()` of the new text gives that reason.
- `CODEX_GATE_TIMEOUT` values `''`, `0`, `-1` and `abc` give 5400 s; `7` gives 7 s.
- A gate with a `- failed:` line keeps `## Result: done` and exits 1, and `parseResult()` of the new text gives `tests failed: test/a.test.mjs`.
- A gate with `noRun` writes `## Result: failed — no scoped run (<reason>)`.

`test/test-stage-cost.test.mjs`: on plan 1's `scopeVariants` fixture, `before` picks 3 and `today` picks 2 (the folder text `'src/'` of `test/roots.test.mjs` links nothing now).

### End-to-end tests

None: the repo has no HTTP endpoint in this change, and "Test (end to end)" is not available yet. The chain tests of the launcher (`test/bootstrap-project-codex-steps.test.mjs`) are the whole-flow check:
- The done chain: the Timeline order is `codex test: started` → `codex test: gate started` → `codex scoped: 2 test files, exit 0, 14 tests, 14 pass` → `test engine: codex`. The fake scripts get `scope full --base origin/develop` and `one test/a.test.mjs test/b.test.mjs`.
- A failing gate (`FAKE_SLOT_EXIT=1`; `test/a.test.mjs` is not a repo file of the chain worktree, so `sortFailures()` gives `- failed: test/a.test.mjs — not a test file: test/a.test.mjs`): the Timeline has `test engine: codex → claude (tests failed: test/a.test.mjs)` and the Claude test session starts with `--start-at=test`.

### Harness constraints

The chain tests run the real `codex-step.mjs` of the rendered repo, but the fake `suite-mark.mjs` and `check-slot.mjs` of the worktree. So they prove the launcher wiring and the block rewrite, not a real scope. The real scope rule is proved by the selftest (temp repo) and by `test/suite-mark-graph.test.mjs` (this repo, read only). The 6-PR safety (each PR test file still picked) needs the git history of `origin/main`, which the tests must not read. It is the hand run of **After the merge**.

### AI output

None.

## Browser test

None — no screen changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.selftest.mjs test/suite-mark-graph.test.mjs test/test-stage-cost.test.mjs test/bootstrap-project-codex-steps.test.mjs test/bootstrap-project-chain.test.mjs test/bootstrap-project-run-base.test.mjs test/codex-step-script.test.mjs test/bootstrap-project-pipeline-skill.test.mjs test/test-line-guard.test.mjs
grep -n "textLinks" skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs
grep -n "codex-step.mjs\" gate\|\" gate --worktree" skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh
grep -n "codex-step.mjs gate" skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md
```

## After the merge (hand run)

This is not part of the pipeline run. In the main checkout:
1. The owner runs `/bootstrap-project --upgrade`, so this repo's `.claude/scripts/` and `.codex/skills/` get the new templates, then `npm run restart`.
2. The lead chat runs plan 1's script on the 6 runs, with the `before` variant next to the new `today`:

```bash
node scripts/test-stage-cost.mjs --run 20261216-230014-revert-checks-no-full-suite:357 --run 20261216-102609-worker-job-status-terminal:347 --run 20261216-233010-branch-suite-install-key:359 --run 20261216-101616-stacked-base-launcher:349 --run 20261215-143707-test-workers-lost-first-job:332 --run 20261215-124858-test-workers-offer-queue:335 --json
```

Each run must show "PR tests picked by the code change: n of n" for `today`. A run with fewer picks gets a fix ticket (the batched full suite still runs the missed file after the merge).
