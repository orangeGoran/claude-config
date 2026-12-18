> **Master plan.** This file holds no implementation steps.

# Parent plan: the pipeline Test stage costs less (over-selection, base failures, fallbacks, polling)

- **Tickets**: [#383](https://github.com/orangeGoran/claude-config/issues/383)
- **Sprint**: pipeline-ab-test

## Goal

The Test stage of a pipeline run picks only the unit tests that the change can break, sorts an old failure of the base branch as a base failure, does not run the whole step twice (Codex, then Claude), and does not spend model turns on waiting for a test run. Owner request of 2026-12-18, separate from the A/B benchmark of [.plans/20261216-113912-pipeline-ab-test-parent.md](20261216-113912-pipeline-ab-test-parent.md) (no change in `apps/ab-test/`).

Example (run #340, `20261216-233010-branch-suite-install-key`): the change has 9 files. `suite-mark.mjs scope full` picks 205 test files. Codex runs them for 23 min, 3 old failures of main (#348) are sorted as "in the change", Codex ends with `tests failing`, and a Claude session runs the same 205 files again. The Codex session makes 62 tool calls, 56 of them waits. The step adds no test.

## Findings (checked 2026-12-18 on the 6 runs of A/B round 1)

The 6 runs: `apps/ab-test/tickets.json` round 1 (#290, #344, #340, #343, #316, #311). Each number has its command or file.

- **All 6 Codex Test steps fell back to Claude.** Each report has the Timeline line `test engine: codex → claude (tests failing)` (`grep -n "test engine" .plans/auto-runs/<slug>.md`).
- **The Test stage used 51.3M tokens and added 0 tests.** Claude Test sessions: 22.6M tokens, 13.47 USD (the sessions with a `test` row of `node .claude/scripts/run-usage.mjs .plans/auto-runs/<slug>.log`). Codex Test sessions: 28.6M tokens, 98.8 % of them cached input (the last `token_count` of the 6 Codex rollouts that start at the `codex test: started` time). Each report says that the step wrote no test. All 6 runs together: 234.0M Claude tokens, 143.76 USD (run-usage "all sessions" rows).
- **Codex polling: 427 of 482 Codex tool calls were waits, with 26.0M input tokens after them.** A wait is a call whose arguments match `write_stdin`, `check-slot.mjs wait`, `sleep`, `tail`, `ps -p` or `kill -0`; the tokens are the rise of `input_tokens` in the `token_count` that follows each wait. Worst run: #316, 189 of 203 calls, 12.0M tokens.
- **Over-selection comes from the import graph, not from the name key.** On the main checkout today, `testsOf()` gives 224 of 284 unit test files for `apps/test-worker/worker.mjs` and for `.claude/scripts/check-slot.mjs` (a probe with `node --input-type=module -e` that imports `testsOf` of `.claude/scripts/suite-mark.mjs`). A breadth-first walk of `importGraph()` from `apps/test-worker/worker.mjs` reaches 224 test files with no name key. Two links make the closure: (1) the folder rule: a path text that names a folder links the file to every file below it, so `FOOTPRINT_ROOTS` in `.claude/scripts/plan-lanes.mjs` (`'apps/dashboard/'`, `'test/'`, `'skills/'`, …) makes `plan-lanes.mjs` read most of the repo; (2) the walk goes on through test files and through the registry `apps/dashboard/features/index.mjs` (read by 99 files). A cut of `features/index.mjs` alone takes the count from 224 to 138.
- **The base-failure sort fails because of the over-selection.** `codex-step.mjs sort` marks a file `- failed: <file> — in the change` when `flakyFiles()` of `suite-mark.mjs` says "touched by the change", and that set holds every scoped test. So the old main failures `chat-pr-checklist-modules.test.mjs`, `dashboard-scope-page.test.mjs` and `ship-script.test.mjs` (#348, #320, #328) never ran on the base, and all 6 result blocks (`.plans/auto-runs/<slug>-codex-test.txt`) say `in the change`.
- **The Claude session after the fallback runs the whole step again.** `auto-pipeline.sh` `start_session()` starts `--start-at=test` with the handoff file only; the Claude session runs the full scoped gate again (for example #340: 205 files, 5.7 min, with the Codex run on the same tree as its evidence).

## Decisions taken for the owner

- **Five plans, the measurement first.** The four causes touch different scripts (`suite-mark.mjs`, `codex-step.mjs`, `auto-pipeline.sh`, `check-slot.mjs`, the Codex and Claude test skills), each with its own risk. Plan 1 gives the numbers that plans 2 to 5 must beat, and the owner can run it by hand at once after its merge.
- **Plan 1 changes no pipeline behaviour.** It adds a read-only measuring script and opt-in options of `importGraph()` and `testsOf()` with today's defaults. Reason: the counterfactuals (no folder rule, no walk through tests, a cut hub) need the real graph code, not a copy.
- **A smaller scope is safe enough with the batched full suite.** A test that a smaller scope misses still runs in the batched full suite on the base branch after the merge ([.plans/20261213-123700-batched-full-suite-parent.md](20261213-123700-batched-full-suite-parent.md)). Plan 2 keeps the proof cases of `test/suite-mark-graph.test.mjs` and checks that each test file of the 6 merged PRs is still picked.
- **The partial fallback of the Codex test fallbacks parent comes here.** Child 3 of [.plans/20261215-120000-codex-test-fallbacks-parent.md](20261215-120000-codex-test-fallbacks-parent.md) ("Partial fallback", not written yet) is the same fix as plan 4. Plan 4 takes its scope; the conductor marks that child as moved.
- **The bootstrap upgrade.** Every script and skill that plans 2 to 5 change is a template in `skills/bootstrap-project/templates/` (`core/dot-claude/scripts/suite-mark.mjs`, `codex-step.mjs`, `auto-pipeline.sh`, `check-slot.mjs`, `core/dot-claude/skills/skill-3-test/SKILL.md`, `skill-auto-pipeline/unit-suite.md`, `modules/codex/dot-codex/skills/pipeline-test/SKILL.md`). The plans change only the templates. This repo gets them with `/bootstrap-project --upgrade` after each merge (owner, by hand). The other repos get them only through a wave of the bootstrap fleet (the Fleet drawer; `bootstrap-fleet.json` is paused today): this repo is the canary, then 4 bootstrapped repos of 2 other projects (their names stay in the local fleet file, not in this public repo). Plan 1 changes only `suite-mark.mjs` (options with today's defaults), so its wave changes no behaviour there.

## Plans

1. **Measure the Test stage cost of a run** — [.plans/20261218-114812-test-stage-cost-measure.md](20261218-114812-test-stage-cost-measure.md). A hand-run script `scripts/test-stage-cost.mjs` that gives, per run: the Claude tokens and USD (an estimate) and the Codex tokens of the Test stage (no USD: the repo has no Codex rate), the fallback reason, the wait calls and their tokens (Codex and Claude), the scoped test count today and under 4 graph variants with the test files of the merged PR still picked or not, and the sort lines of the Codex result (in the diff, or only a scoped test). After the merge the lead chat runs it on the 6 runs and writes the table into **Findings**.
2. **The import graph picks fewer tests** — not written yet. Scope: the variant of plan 1 with the best count that still picks every test file of the 6 merged PRs and keeps `test/suite-mark-graph.test.mjs` green becomes the default of `importGraph()` / `testsOf()` (template `suite-mark.mjs`). Open decision: which variant (from the plan 1 numbers).
3. **The base-failure sort runs each failing file that is not in the diff on the base** — not written yet. Scope: `codex-step.mjs sort` and `flakyFiles()` count as "in the change" only the files of the diff and the test files that import a changed file directly; the Claude rule in `skill-3-test/SKILL.md` gets the same rule (sibling). It does not wait for plan 2.
4. **No second full Test step after a Codex fallback** — not written yet. Scope: the Codex result block and its scoped-run evidence go to the Claude session; Claude runs only the open items (failed files, sandbox files, missing tests). Takes child 3 of the Codex test fallbacks parent. Open decision of that parent, kept: may Claude trust the passed Codex runs?
5. **The scripts wait, not the model** — not written yet. Scope: a scoped gate run that the launcher or one blocking script call does, so neither Codex (`write_stdin` polls) nor Claude (`check-slot.mjs wait` exit 124 loops) spends turns on a wait. Open decision: the launcher runs the gate before the Test session, or one blocking call with a long time limit (from the plan 1 wait counts).

## Estimated cost of the runs

From run-usage of the 6 round-1 runs: one "to PR" run cost 13.30 to 30.56 USD (mean 24 USD) and 39M Claude tokens on average.

- Plan 1 (a script, its tests, small template options): about 25 to 40M Claude tokens, 15 to 25 USD; Codex about 3 to 8M tokens (Codex review and Codex test step). The hand run on the 6 runs uses no model tokens.
- Plans 2 to 5: about 30 to 45M Claude tokens and 18 to 30 USD each; Codex about 3 to 10M tokens each.
- All 5 plans: about 145 to 220M Claude tokens, 90 to 145 USD; Codex about 15 to 50M tokens. Codex runs on the plan's quota: the repo has no USD rate for Codex, so its cost is in tokens.
- Expected gain per run (from the findings, before plan 1 measures it): the Codex polling (26.0M of 28.6M Codex test tokens over 6 runs, about 4.3M per run) and the second Claude Test session (2.8 to 6.7M tokens, 1.78 to 3.76 USD per run).

## Open decisions

- Plan 2: which graph variant becomes the default (after the plan 1 numbers).
- Plan 4: may Claude trust the passed Codex runs, or does it run the failed and the open files only (from the Codex test fallbacks parent).
- Plan 5: the launcher runs the gate, or one blocking script call.
