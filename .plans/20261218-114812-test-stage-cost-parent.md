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

### Plan 1 hand run (2026-12-18, main checkout at b5a5ffc6)

Command: the **After the merge (hand run)** block of [.plans/done/20261218-114812-test-stage-cost-measure.md](done/20261218-114812-test-stage-cost-measure.md) (`--cut apps/dashboard/features/index.mjs`). Scope cells are "scoped test files of all unit test files"; each variant still picks every test file of the PR (3 of 3, #332: 4 of 4).

| Run (PR) | Claude test | Codex test (cached) | Codex calls | Claude waits (tokens after) | Fallback | today | no-folders | no-test-walk | cut | combined | Sort: failed / only scoped |
| --- | --- | --- | ---: | --- | --- | --- | --- | --- | --- | --- | --- |
| revert-checks-no-full-suite (#357) | 2.79M, ≈ 1.85 USD | 1.63M (1.58M) | 34 | 8 (578.2k) | tests failing | 202/261 | 34 | 201 | 129 | 34 | 4 / 4 |
| worker-job-status-terminal (#347) | 3.22M, ≈ 1.99 USD | 1.65M (1.59M) | 30 | 6 (460.6k) | tests failing | 201/255 | 193 | 200 | 132 | 94 | 3 / 3 |
| branch-suite-install-key (#359) | 3.24M, ≈ 1.92 USD | 3.16M (3.10M) | 62 | 2 (206.8k) | tests failing | 206/263 | 198 | 205 | 136 | 101 | 3 / 3 |
| stacked-base-launcher (#349) | 6.66M, ≈ 3.76 USD | 1.45M (1.40M) | 26 | 5 (613.7k) | tests failing | 199/254 | 207 | 198 | 131 | 128 | 4 / 4 |
| test-workers-lost-first-job (#332) | 2.91M, ≈ 1.78 USD | 12.77M (12.69M) | 203 | 6 (447.6k) | tests failing | 194/239 | 188 | 193 | 130 | 108 | 2 / 2 |
| test-workers-offer-queue (#335) | 3.83M, ≈ 2.17 USD | 8.00M (7.92M) | 127 | 5 (519.2k) | tests failing | 198/246 | 192 | 197 | 131 | 109 | 4 / 4 |
| **Total (6 of 6 runs)** | **22.64M, ≈ 13.47 USD** | **28.66M (28.29M)** | **482** | **32 (2.83M)** | **6 of 6** | **1200/1518** | **1012** | **1194** | **789** | **574** | **20 / 20** |

- `no-name-key` = `today` in each run (the name key adds no test file). Sort: 0 in the diff, 0 base failures, 0 flaky in each run.
- **The Codex wait rows of the script are wrong (2 waits, 144.4k tokens), so they are left out of the table.** Root cause: Codex now sends each command through one custom tool `exec` (JS code that calls `tools.write_stdin(...)` or `tools.exec_command(...)`), so the payload name is `exec`, and `codexWaits()` (`scripts/test-stage-cost.mjs:153`) counts only `p.name === 'write_stdin'`. The #332 rollout has 188 of 203 calls with `write_stdin` in their input (probe above: 189 of 203). The probe numbers above (427 of 482 calls, 26.0M input tokens) stay the Codex polling baseline. Follow-up [#392](https://github.com/orangeGoran/claude-config/issues/392) from #383, sprint test-stage-fix - not planned.
- **Reading.** (1) The Claude and Codex token totals match the probe (22.6M / 28.6M), so the probe is confirmed; all 6 runs fell back. (2) The cut of `features/index.mjs` alone takes the scope from 79 % to 52 % of the unit test files, and the combined variant to 38 %, each with every PR test still picked; `no-folders` alone helps only #357. (3) Each failed file is "only a scoped test", none is in the diff: the base-failure sort of plan 3 would have kept all 20 failures out of "in the change".

## Decisions taken for the owner

- **Five plans, the measurement first.** The four causes touch different scripts (`suite-mark.mjs`, `codex-step.mjs`, `auto-pipeline.sh`, `check-slot.mjs`, the Codex and Claude test skills), each with its own risk. Plan 1 gives the numbers that plans 2 to 5 must beat, and the owner can run it by hand at once after its merge.
- **Plan 1 changes no pipeline behaviour.** It adds a read-only measuring script and opt-in options of `importGraph()` and `testsOf()` with today's defaults. Reason: the counterfactuals (no folder rule, no walk through tests, a cut hub) need the real graph code, not a copy.
- **A smaller scope is safe enough with the batched full suite.** A test that a smaller scope misses still runs in the batched full suite on the base branch after the merge ([.plans/20261213-123700-batched-full-suite-parent.md](20261213-123700-batched-full-suite-parent.md)). Plan 2 keeps the proof cases of `test/suite-mark-graph.test.mjs` and checks that each test file of the 6 merged PRs is still picked.
- **The partial fallback of the Codex test fallbacks parent comes here.** Child 3 of [.plans/20261215-120000-codex-test-fallbacks-parent.md](20261215-120000-codex-test-fallbacks-parent.md) ("Partial fallback", not written yet) is the same fix as plan 4. Plan 4 takes its scope; the conductor marks that child as moved.
- **The bootstrap upgrade.** Every script and skill that plans 2 to 5 change is a template in `skills/bootstrap-project/templates/` (`core/dot-claude/scripts/suite-mark.mjs`, `codex-step.mjs`, `auto-pipeline.sh`, `check-slot.mjs`, `core/dot-claude/skills/skill-3-test/SKILL.md`, `skill-auto-pipeline/unit-suite.md`, `modules/codex/dot-codex/skills/pipeline-test/SKILL.md`). The plans change only the templates. This repo gets them with `/bootstrap-project --upgrade` after each merge (owner, by hand). The other repos get them only through a wave of the bootstrap fleet (the Fleet drawer; `bootstrap-fleet.json` is paused today): this repo is the canary, then 4 bootstrapped repos of 2 other projects (their names stay in the local fleet file, not in this public repo). Plan 1 changes only `suite-mark.mjs` (options with today's defaults), so its wave changes no behaviour there.

- **Owner (2026-12-18): plans 3 and 4 are one plan, in parallel with plan 1.** A failing file that is not in the diff runs alone (and on the base) before it counts as "in the change"; the direct importers of a changed file are not an exception (they still fail alone on the branch when the change breaks them). After a Codex fallback, Claude repeats only the open part and trusts the passed Codex runs (this answers the open decision of plan 4 and of child 3 of the Codex test fallbacks parent).

- **Lead chat (2026-12-18): plans 2 and 5 are one plan, decided without the plan 1 numbers (owner: do not wait for plan 1).** Plan 2: the graph rule of [.plans/20261218-142752-test-stage-scope-and-gate.md](20261218-142752-test-stage-scope-and-gate.md) (no folder links, text links only at the ends of a walk), because no plain variant of plan 1 fixes the #376 shape (`no-folders` 223, a hub cut 198 and a broken proof case). Plan 5: the launcher runs the Codex scoped gate after the session, because the Codex command tool makes the model poll; a blocking call does not stop that.

## Plans

1. **Measure the Test stage cost of a run** — built: [.plans/done/20261218-114812-test-stage-cost-measure.md](done/20261218-114812-test-stage-cost-measure.md) ([PR #389](https://github.com/orangeGoran/claude-config/pull/389)); hand run done 2026-12-18 (see **Findings**). A hand-run script `scripts/test-stage-cost.mjs` that gives, per run: the Claude tokens and USD (an estimate) and the Codex tokens of the Test stage (no USD: the repo has no Codex rate), the fallback reason, the wait calls and their tokens (Codex and Claude), the scoped test count today and under 4 graph variants with the test files of the merged PR still picked or not, and the sort lines of the Codex result (in the diff, or only a scoped test). After the merge the lead chat runs it on the 6 runs and writes the table into **Findings**.
2. **The import graph picks fewer tests** — built, one plan with item 5: [.plans/done/20261218-142752-test-stage-scope-and-gate.md](done/20261218-142752-test-stage-scope-and-gate.md) (sprint test-stage-fix, waits for plan 1). Scope: new defaults of `testsOf()` (template `suite-mark.mjs`): no folder links, and a path text links only at the first step of a walk from a JS or TS path or when a test file or a test support file holds it; a data or doc file gets only its test-side links. The old rule stays as the option `{ folders: true, textLinks: 'all' }`. Probe of 2026-12-18: mean scope of the 6 PRs 200 → 100 test files, each PR test file still picked, the proof cases of `test/suite-mark-graph.test.mjs` green.
3. **The base-failure sort runs each failing file that is not in the diff on the base** — one plan with item 4: [.plans/20261218-140958-test-stage-base-failures-partial-fallback.md](20261218-140958-test-stage-base-failures-partial-fallback.md) (sprint test-stage-fix). Scope: `codex-step.mjs sort` counts as "in the change" only the files of the change (diff, uncommitted and untracked); every other failing file runs alone, then on the base. The Claude test sessions use the same sort (sibling). It does not wait for plan 2.
4. **No second full Test step after a Codex fallback** — in the same plan as item 3: [.plans/20261218-140958-test-stage-base-failures-partial-fallback.md](20261218-140958-test-stage-base-failures-partial-fallback.md). Scope: after a fallback for failing or sandbox files, the Claude session runs only those files (`codex-step.mjs open`) and trusts the passed Codex runs; it runs the scoped gate again only when it changes another file. Takes child 3 of the Codex test fallbacks parent.
5. **The scripts wait, not the model** — built, in the same plan as item 2: [.plans/done/20261218-142752-test-stage-scope-and-gate.md](done/20261218-142752-test-stage-scope-and-gate.md). Scope: the Codex test session runs only its own and the plan's test files; after it, the launcher runs `codex-step.mjs gate` (scope, the "Test (one file)" row with all scoped files, `sortFailures()`) and writes the `- scoped:` and sort lines into the Codex result block before `finish`. The Claude test session keeps its scoped gate (see Open decisions).

## Estimated cost of the runs

From run-usage of the 6 round-1 runs: one "to PR" run cost 13.30 to 30.56 USD (mean 24 USD) and 39M Claude tokens on average.

- Plan 1 (a script, its tests, small template options): about 25 to 40M Claude tokens, 15 to 25 USD; Codex about 3 to 8M tokens (Codex review and Codex test step). The hand run on the 6 runs uses no model tokens.
- Plans 2 to 5: about 30 to 45M Claude tokens and 18 to 30 USD each; Codex about 3 to 10M tokens each.
- All 5 plans: about 145 to 220M Claude tokens, 90 to 145 USD; Codex about 15 to 50M tokens. Codex runs on the plan's quota: the repo has no USD rate for Codex, so its cost is in tokens.
- Expected gain per run (from the findings, before plan 1 measures it): the Codex polling (26.0M of 28.6M Codex test tokens over 6 runs, about 4.3M per run) and the second Claude Test session (2.8 to 6.7M tokens, 1.78 to 3.76 USD per run).

## Open decisions

- After plan 1's hand run: move the Claude test session's scoped gate to the launcher too, only when the Claude wait numbers show a cost (the 3 newest run logs show about one `check-slot.mjs wait` exit 124 per run).
