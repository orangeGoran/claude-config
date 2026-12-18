# Plan: measure the Test stage cost of a pipeline run

- **Base**: main
- **Parent**: `.plans/20261218-114812-test-stage-cost-parent.md`
- **Tickets**: [#383](https://github.com/orangeGoran/claude-config/issues/383)
- **Sprint**: pipeline-ab-test
- **Lane**: full (R1 size: 6 files, limit 4)

## Goal

A hand-run script `scripts/test-stage-cost.mjs` measures each cause of the Test stage cost on finished pipeline runs, so plans 2 to 5 of the parent plan start from measured numbers and can prove their gain on the same runs. It reads only files and git; it starts no model and runs no test.

Example: the owner runs `node scripts/test-stage-cost.mjs --run 20261216-233010-branch-suite-install-key:359 --cut apps/dashboard/features/index.mjs` in the main checkout. The script prints for run #340 (the expected values come from the 2026-12-18 probe of the parent plan's Findings: run-usage and the Codex rollout of the run): Claude Test sessions 3.24M tokens, ≈ 1.92 USD (estimate); Codex Test session 3.15M tokens (3.10M cached), 62 calls, 56 waits (incl. tail), 2.92M input tokens after waits; Claude waits (`check-slot.mjs wait`) with their tokens; fallback `tests failing`; scope 205 of 263 unit test files today (the run's own count, `.plans/auto-runs/ab-round-1-notes.md`), and the counts of the variants `no-name-key`, `no-folders`, `no-test-walk`, `cut` and `combined`, each with "PR tests picked by the code change: <k> of <n>"; sort lines (expected from `.plans/auto-runs/20261216-233010-branch-suite-install-key-codex-test.txt`): 3 failed files, 0 in the diff, 3 only scoped tests, 0 other, 0 base failures, 0 flaky.

## Context

- Parent plan sections: Findings, Decisions taken for the owner, Plans (item 1).
- Decisions taken for this plan: see **Decisions taken for the owner** below.
- Open decisions this plan does not take: the parent's open decisions for plans 2, 4 and 5.

## Decisions taken for the owner

- **The script imports the template copies.** It imports `suite-mark.mjs` and `run-usage.mjs` from `skills/bootstrap-project/templates/core/dot-claude/scripts/`, as `test/suite-mark-graph.test.mjs` does. Reason: the repo copy in `.claude/scripts/` gets the new options only after `/bootstrap-project --upgrade` (owner, by hand); the template copy has them at the merge.
- **Graph variants are opt-in options with today's defaults.** `importGraph()` and `testsOf()` get an optional last argument; with no argument the output is byte for byte the same. Reason: the counterfactuals need the real graph code, and plan 2 flips a default instead of writing a second graph.
- **The script measures the 6 runs after the merge, in the main checkout.** The run logs (`.plans/auto-runs/`, gitignored) and the transcripts are not in a pipeline worktree. The pipeline run tests the script on fixtures only; the lead chat runs the command of **After the merge (hand run)** and writes the table into the parent plan's **Findings**.
- **The safety number counts only the code change.** "PR tests picked by the code change" = the unit test files of the change that the union of `testsOf()` over the paths of the change that are not unit test files picks. Reason: `testsOf()` always lists a changed test file for itself, so a count over all paths would show "n of n" for every variant.
- **The Claude Test cost is the `preflight` and `test` rows of a session that has a `test` row.** Reason: since the fresh session per step, a Test session holds only these two rows; a later row of the same session (after a resume) is not Test work.
- **The Codex window.** `from` = the earlier of the `- **Launched**:` header time (read as local time) and the first timestamp of the run log, as `runStats()` does (a relaunch rewrites Launched); either one missing → the other; both missing → the Codex parts print `n/a`; `to` = the change time of the run log. A rollout counts when its `session_meta` time (UTC, `Date.parse`) is from `from` − 1 min to `to` + 1 min; the slack applies once. Reason: the same window rule as `codexRunUsage()`.
- **The script and its test have no folder path texts.** `pathTexts()` joins a comma run of quoted texts with "/", so `path.join(root, '.plans', 'auto-runs')` would be the folder text `.plans/auto-runs`. `scripts/test-stage-cost.mjs` and `test/test-stage-cost.test.mjs` therefore put each folder name in its own call (`const plansDir = path.join(root, '.plans'); const runsDir = path.join(plansDir, 'auto-runs');`), never two quoted texts next to each other and never a quoted text with a "/" that names a folder. A test of the real graph proves it (see **Tests**).
- **The script never changes the repo.** It reads git (`log`, `merge-base`, `diff --name-only`, `rev-parse`) and makes its scope tree as a throwaway `git clone --shared` in a temp folder, which writes nothing in the source repo (no worktree record, no prune, no ref). Reason: the parent plan calls it read-only.
- **A `tail` call counts as a wait.** A Codex test run piped into `tail` also counts; this is the rule of the 2026-12-18 probe on purpose, and the table's wait row says "waits (incl. tail)".
- **A wait is a tool call that only waits.** Codex: a call of the tool `write_stdin`, or a call whose arguments hold `check-slot.mjs wait`, `sleep `, `tail `, `ps -p` or `kill -0`. Claude: a Bash call whose command holds `check-slot.mjs wait`. Its cost is the input of the next model turn (Codex: the rise of `total_token_usage.input_tokens` in the next `token_count`; Claude: `input_tokens + cache_read_input_tokens + cache_creation_input_tokens` of the next assistant line of the same session). Reason: the same rule as the 2026-12-18 probe of the parent Findings, so the numbers compare.
- **The commits of a run come from its merged PR.** The merge commit is the commit of `--ref` (default `origin/main`) whose subject starts with `Merge pull request #<pr> `; head = its second parent, base = `git merge-base` of its two parents. No such commit, or a commit with one parent → `{ reason }` and the scope part prints `n/a` (all 6 PRs are two-parent merge commits on `origin/main`). Reason: the run's worktree is gone; the PR head is the nearest tree, and the report's own `scoped: <n> test files` line is printed next to it, so a difference is visible.
- **Owner (2026-12-18):** A — the Codex model setting is fixed (`~/.codex/config.toml` model gpt-6.1-terra, `codex exec` works); the missing Codex validation round runs before the launch.

## Hard rules

- **Restart after dashboard changes.** Applies: `apps/dashboard/features/test-line/branch-suite-core.mjs` and `branch-suite.mjs` import the template `suite-mark.mjs`. The defaults do not change, but the run report lists `npm run restart` under Open items (the service runs the main checkout).
- **No npm dependencies.** Kept: Node built-ins only (`node:fs`, `node:path`, `node:os`, `node:child_process`, `node:process`, `node:url`).
- **Public repo: no private data.** Kept: the script takes run slugs and folders as arguments and has no path, project or client name in it; the fixtures use made-up slugs and temp folders. The table and the `--json` output hold slugs, repo-relative test paths and counts only, never the worktree path, a home path or a rollout path; the parent's Findings get the same.
- **Global rules affect every project.** Not touched: no change in the root `CLAUDE.md` or in a `skills/*/SKILL.md`. The template `suite-mark.mjs` changes, but with today's defaults, so a fleet wave changes no behaviour in another repo.
- **Never stop processes by name.** Kept: the script starts only `git` (synchronous calls) and stops nothing.
- **Tests for logic changes.** Kept: `test/test-stage-cost.test.mjs` (new) and new cases in the template `suite-mark.selftest.mjs` (`npm test` runs the rendered selftest through `test/bootstrap-project-pipeline-skill.test.mjs`).
- **Docs: current state only.** Kept: one Commands row in `AGENTS.md` and one parent-plan line in `docs/roadmap.md`, in ASD-STE100.

## Contracts

None. The new options are internal to `suite-mark.mjs`; the run log, run report, Codex rollout and `-codex-test.txt` formats are only read.

## Reference implementation

- Closest existing pattern: `scripts/test-cost.mjs` (a hand-run measuring script with a `--json` switch, exported pure functions and a test in `test/test-cost.test.mjs`), and `codexRunUsage()` of `apps/dashboard/features/insights/run-stats.mjs` (finds the Codex rollouts of a run).
- Files read end to end: `scripts/test-cost.mjs` (header, argument parse), `test/test-cost.test.mjs` (the `folder()` helper), `.claude/scripts/run-usage.mjs` (`main()`, `applyCosts()`, `phaseRows()` doc comment), `apps/dashboard/features/insights/run-stats.mjs` (`codexRunUsage()`), `.claude/scripts/suite-mark.mjs` (`nameKey()`, `importGraph()`, `testsOf()`, `scopedTests()`, `flakyFiles()`), `.claude/scripts/codex-step.mjs` (header, `sortFailures()`), `test/suite-mark-graph.test.mjs` (head).
- Mirror:
  - `scripts/test-cost.mjs` header, `USAGE`, exit codes 0 / 2, `--json` → `scripts/test-stage-cost.mjs`.
  - `run-usage.mjs` `main()` (parseLog → loadSessionUsage → applySessionUsage → loadSubagents → phaseRows → applyCosts) → `claudeTestCost()`.
  - `codexRunUsage()` matching rules (originator `codex_exec`, `cwd` the worktree or below it, start from `from` − 1 min to `to` + 1 min, day folders `YYYY/MM/DD`) → `codexTestRollouts()`; the step is the first user message that holds `Use the pipeline-test skill`.
  - `codex-step.mjs sortFailures()` temp tree handling (a `mkdtempSync` folder, removed in `finally`) → `scopeVariants()`.
  - `test/test-cost.test.mjs` `folder()` → the fixture helper of `test/test-stage-cost.test.mjs`.
- Deviations: `scopeVariants()` makes a throwaway `git clone --shared`, not a linked worktree as `sortFailures()` does — a linked worktree writes a record in the source repo, and this script must leave the repo unchanged. `codexTestRollouts()` is its own function, not a call of `codexRunUsage()` — that function returns totals only, and the wait count needs each tool call of the rollout; the matching rules are the same.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` — modified: the optional last argument of importGraph() (folders) and testsOf() (nameKey, folders, testWalk, cut), header comment and doc comments.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs` — modified: cases for each option and for the unchanged default.
- `scripts/test-stage-cost.mjs` — new: the measuring script.
- `test/test-stage-cost.test.mjs` — new: its tests.
- `AGENTS.md` — modified: one Commands row.
- `docs/roadmap.md` — modified: the parent plan line under Parent plans.
- `changelog.d/20261218-test-stage-cost-measure.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `scripts/test-stage-cost.mjs` imports the template `suite-mark.mjs` and `run-usage.mjs` by relative path; nothing imports the script except its test. `npm test` finds `test/*.test.mjs` by its glob (`package.json` `scripts.test`), so the new test file needs no registration. The template `suite-mark.selftest.mjs` runs by its own path (step 4).

## Breaking changes

- `importGraph(root, files, extra = [])` → `importGraph(root, files, extra = [], opts = {})`; `testsOf(root, paths, e2ePatterns, unitTestPatterns = [])` → `testsOf(root, paths, e2ePatterns, unitTestPatterns = [], opts = {})`. Callers (`grep -rn "importGraph(\|testsOf(" --include=*.mjs . -l`, 2026-12-18): `scopedTests()` and `flakyFiles()` in the template and repo `suite-mark.mjs`, the two `suite-mark.selftest.mjs` copies, and `test/suite-mark-graph.test.mjs`. None passes the new last argument, so none changes.

## Steps

1. Run `grep -rn "importGraph(\|testsOf(" --include=*.mjs . -l` and compare the list with **Breaking changes**; a new caller that passes a last argument is a stop and a report line.
2. In the template `suite-mark.mjs`, give `importGraph()` a last argument `opts = {}` with `opts.folders` (default `true`). With `folders: false`, `resolveOne()` returns no folder targets: the `folder && dirText && below.has(c)` branch and the last `folder && below.has(c)` fallback give `[]`. Update its doc comment.
3. In the template `suite-mark.mjs`, give `testsOf()` a last argument `opts = {}` with `nameKey` (default `true`; `false` → `byKey` gives `[]`), `folders` (passed to `importGraph()`), `testWalk` (default `true`; `false` → `reachedTests()` adds a reached unit test file to the result but does not queue it, so the walk does not go on through a test file) and `cut` (a list of repo paths; `reachedTests()` never queues them, but a cut path that is the start path itself is walked from, so the name-key fallback does not replace its graph tests). Update the doc comment and the header comment.
4. In the template `suite-mark.selftest.mjs`, add the cases of **Tests → Unit tests** for steps 2 and 3. Run `node .claude/scripts/check-slot.mjs one skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs test/suite-mark-graph.test.mjs`.
5. Create `scripts/test-stage-cost.mjs` with the header comment (usage, what it reads, what it prints, exit codes), `USAGE`, and `parseArgs(argv)`: `--run <slug>:<pr>` (one or more; slug matches `^[0-9]{8}-[0-9]{6}-[a-z0-9-]+$`, pr a whole number), `--repo <dir>` (default: `git rev-parse --show-toplevel` of the current folder; this is `root` in every later step), `--runs-dir <dir>` (default `<repo>/.plans/auto-runs`), `--projects-dir <dir>` (default `~/.claude/projects`), `--codex-dir <dir>` (default `~/.codex/sessions`), `--ref <ref>` (default `origin/main`), `--cut <path>` (zero or more), `--json`. A bad argument, or the same slug twice → exit 2 with `USAGE`.
6. Add the exported pure functions: `reportFacts(reportText)` → `{ worktree, launchedMs, codexTestStartMs, fallbacks: [reasons], scopedLine }` (the `- **Worktree**:` and `- **Launched**:` header lines, the Timeline `codex test: started` time, each `test engine: codex → claude (<reason>)`, the first `test step: scope full exit 0 — scoped: <n> test files` count); `codexWaits(rolloutText)` → `{ calls, waits, waitInput, input, cached, output }` (the lines are the rollout JSONL lines with `payload.type` `function_call`, `custom_tool_call` or `local_shell_call` for a call, its `name` for the tool and `arguments` / `input` / `action` for its arguments, and `payload.type` `token_count` with `payload.info.total_token_usage`, as in the 2026-12-18 probe; a rollout with no `token_count` gives `null` token values, "not measured", never 0; several waits before one `token_count` share one rise, which counts once, for the last of them; a wait with no later `token_count` adds 0 to `waitInput` and 1 to `waitsUnmeasured`); `claudeWaits(logText, sessionIds)` → `{ waits, waitTokens, waitsUnmeasured }` per the wait rule (a wait with no later assistant line of its session counts in `waitsUnmeasured`); `sortLines(resultText, diffFiles)` → `{ failed, inDiff, scopedOnly, other, baseFailures, flaky, files }` from the `## Test runs` lines of a `-codex-test.txt` block (`baseFailures` counts the `- base failure:` lines and `flaky` the `- flaky:` lines; plan 3 needs both as its baseline). The `- failed: <file> — <why>` lines: `<why>` `in the change` and the file in `diffFiles` → `inDiff`; `in the change` and not in `diffFiles` → `scopedOnly`; any other `<why>` (`fails on the branch, not on …`, `fails alone; no base check …`, `sort exit 2: …`) → `other`. `diffFiles` is `git diff --name-only <base> <head>` in `root` (read only); no commits → the sort part prints its counts with `inDiff`/`scopedOnly` as `n/a`.
7. Add `claudeTestCost(logFile, projectsDir)`: the run-usage chain of **Reference implementation**; the test sessions are the sessions with a row named `test`; returns `{ sessions, tokens, cost }` (tokens = input + cacheWrite + cacheRead + output of the `preflight` and `test` rows of those sessions; cost = the sum of the costs of those rows, printed as `≈ <usd> (estimate)`, because `applyCosts()` shares the run cost by token weight; a log with no result line → `n/a: no result line`; a test session whose transcript `<projectsDir>/*/<session id>.jsonl` does not exist is counted in `sessionsUnmeasured`, its tokens come from the log only, and the row says `partial: <k> of <n> sessions without a transcript`) and the session ids for `claudeWaits()`.
8. Add `codexTestRollouts({ codexDir, worktree, from, to })` per the mirror rules and the Codex window decision; the step comes from the first user message after line 1 that is not the AGENTS.md message and that matches the prompt pattern of `run-stats.mjs` (`PROMPT_RE`, `AGENTS_TEXT`: copy both regular expressions with a comment that names their source), and only the step `pipeline-test` counts; returns the file paths of the pipeline-test rollouts (no run log, so no `to` → the Codex parts print `n/a: no run log`; none → `n/a: no Codex test rollout`; more than one → each is summed and the count is printed; a rollout with no `token_count` next to measured ones counts in `rolloutsUnmeasured`, and the row says `partial: <k> of <n> rollouts not measured`).
9. Add `prCommits(root, ref, pr)` → `{ merge, head, base }` per the decision, or `{ reason }` (also when git cannot read `ref`: the git error is caught and its first line is the reason); and `scopeVariants(root, base, head, cuts)`: a throwaway clone in a new `mkdtempSync` folder, `git -c core.hooksPath=/dev/null clone --quiet --template= --shared --no-checkout <root> <tmp>`, then `git -C <tmp> -c core.hooksPath=/dev/null checkout --quiet --detach <head>` (no hook of a global `core.hooksPath` or `init.templateDir` runs in the temp clone) (the clone reads the objects of `root` and writes nothing there: no worktree record, no prune, no ref); the temp folder is removed with `rmSync` in `finally`, also on an error, in its own try so it never hides the first error. `changeOf(tmp, base, null)` gives the change list (no version file, as the pipeline's `scope full --base` call); a non-empty `unknown` list → the scope part is `{ reason: "unknown submodule: …" }` and prints `n/a` with it, as `scopedTests()` does. Then `testsOf(tmp, change, e2ePathsOf(tmp), unitTestFilesOf(tmp), opts)` for the variants `today` (`{}`), `no-name-key`, `no-folders`, `no-test-walk`, `cut` (`{ cut }`; skipped when no `--cut`) and `combined` (`no-folders` + `no-test-walk` + `cut`). Each variant: `{ name, picked, of, prTests, prTestsPicked }`, where `prTests` are the files of the change that `isUnitTestPath()` counts and that exist in `head` (a deleted test file is not a PR test), and `prTestsPicked` counts those that the union of `testsOf()` over the other paths of the change picks (the safety decision). A `--cut` path that is in the change is still a path of the change; it is only not walked through.
10. Add `main(argv)`: for each `--run`, read `<runs-dir>/<slug>.md`, `.log` and `-codex-test.txt` (a missing file → that part prints `n/a` with the reason, the run goes on), compute the parts, and print one Markdown table per run (rows: Claude test, Codex test, Claude waits, Codex waits, fallback, scope per variant with `report scoped: <n>`, sort lines), then a totals table over all runs; each total names how many runs it sums (`3 of 6 runs measured`) when a part is `n/a` in a run, so a partial total never looks complete. `--json` prints `{ runs: [...], totals }`. Exit 0 when every run printed, 1 when a run had no report, 2 on a bad argument. Guard the entry with the `realpathSync(process.argv[1])` check of `run-usage.mjs`.
11. Create `test/test-stage-cost.test.mjs` with the cases of **Tests → Unit tests**. Run `node .claude/scripts/check-slot.mjs one test/test-stage-cost.test.mjs`.
12. In `AGENTS.md` **Commands**, add after the "Test cost per file" row: `| Test stage cost of finished runs (main checkout) | node scripts/test-stage-cost.mjs --run <slug>:<pr> [--run …] [--cut <path>] [--json] (hand-run only) |`.
13. In `docs/roadmap.md` **Parent plans**, add after the "Pipeline A/B test" item: `- **Test stage cost** — [.plans/20261218-114812-test-stage-cost-parent.md](../.plans/20261218-114812-test-stage-cost-parent.md): the Test stage picks fewer tests, sorts old base failures right, runs once after a Codex fallback and waits in scripts, not in model turns (owner request 2026-12-18, #383). Five plans; plan 1 (the measuring script, .plans/done/20261218-114812-test-stage-cost-measure.md) is built; plans 2 to 5 are not written yet.`
14. Add `changelog.d/20261218-test-stage-cost-measure.yaml` with `/changelog-entry` (team summary: a hand-run script that measures the Test stage cost of finished runs; no customer note).

## Tests

### Unit tests

`skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs` (a temp git repo with `src/a.mjs`, `src/b.mjs`, `lib/registry.mjs` that imports both, `tools/roots.mjs` with the text `'src/'`, `test/a.test.mjs` importing `src/a.mjs`, `test/helper.test.mjs` importing `src/a.mjs`, `test/b.test.mjs` importing `test/helper.test.mjs`, `test/reg.test.mjs` importing `lib/registry.mjs`, `test/roots.test.mjs` importing `tools/roots.mjs`, `util/gamma.mjs` that no file imports and no folder text names, `test/key.test.mjs` that only holds the text `gamma`):

- `testsOf()` with no options gives the same lists as before for `src/a.mjs` and `src/b.mjs` (fails if a default changes).
- `folders: false`: `src/b.mjs` no longer lists `test/roots.test.mjs`; with the default it does (fails if the option does nothing).
- `testWalk: false`: `src/a.mjs` lists `test/a.test.mjs` and `test/helper.test.mjs` but not `test/b.test.mjs`; with the default it lists `test/b.test.mjs`.
- `cut: ['lib/registry.mjs']`: `src/b.mjs` no longer lists `test/reg.test.mjs`.
- `nameKey: false`: `util/gamma.mjs` (no graph test; only `test/key.test.mjs` names its key `gamma`) gives `[]`; with the default it gives `test/key.test.mjs`.
- `importGraph(root, files, [], { folders: false })` (options in the fourth argument; the third is `extra`) has no edge from `tools/roots.mjs` to `src/a.mjs`.

`test/test-stage-cost.test.mjs` (temp folders, made-up slugs such as `20260101-000000-sample-run`):

- `parseArgs`: a valid call; a slug or pr that does not match → usage; no `--run` → usage; the same slug twice → usage.
- `reportFacts`: a sample report with the header lines, two Timeline fallback lines and a `scoped: 205 test files` line gives each value; a report with none gives nulls and `[]`.
- `codexWaits`: a rollout fixture with 3 calls (1 `exec_command`, 2 `write_stdin` tool calls) and `token_count` lines gives `calls 3`, `waits 2` and the exact `waitInput` sum.
- `claudeWaits`: a stream-json fixture with a Bash `check-slot.mjs wait` call followed by an assistant line with usage gives `waits 1` and the exact token sum; a call in another session id is not counted.
- `codexWaits` edge cases: two waits before one `token_count` count its rise once; a wait after the last `token_count` counts in `waitsUnmeasured`; a rollout with no `token_count` gives `null` tokens, not 0.
- `claudeTestCost`: a temp projects folder with transcripts and a stream-json log of two sessions (one with `preflight` + `test` rows, one with `preflight` + `verify` rows) counts only the first; a log with no result line gives `n/a` with a reason.
- `sortLines`: a result block with 4 `- failed:` lines (`in the change` with the file in the diff, `in the change` twice with files outside it, `fails on the branch, not on origin/main: x`) plus one `- base failure:` and one `- flaky:` line, gives `inDiff 1`, `scopedOnly 2`, `other 1`, `baseFailures 1`, `flaky 1`; a block with no such line gives zeros.
- `claudeTestCost` partial: two test sessions where one transcript is missing gives `sessionsUnmeasured 1` and the `partial` note.
- `codexTestRollouts` partial: one measured rollout and one with no `token_count` gives `rolloutsUnmeasured 1` and the `partial` note.
- Graph of the new files: `importGraph()` over the files of this repo (`git ls-files`) gives no edge from `scripts/test-stage-cost.mjs` or `test/test-stage-cost.test.mjs` to a file that they do not import (the script: the template `suite-mark.mjs` and `run-usage.mjs`; the test: the script). Fails when a folder text slips in.
- `prCommits`: a temp git repo with a merge commit `Merge pull request #7 from x/y` gives its second parent as head and the merge base as base; a one-parent commit `Merge pull request #8 ` and an unknown pr each give a reason.
- `scopeVariants`: on a temp git repo shaped like the selftest repo, where the change edits `src/b.mjs` and `test/reg.test.mjs` and adds `test/extra.test.mjs` that imports nothing: `today` picks 3 files and `no-folders` picks 2 (`test/roots.test.mjs` reaches `src/b.mjs` only through the folder text `'src/'`); `prTests` is 2 and `prTestsPicked` is 1 (only `test/reg.test.mjs` is picked by the code change), so the count can go below n; a change that deletes a test file does not count it in `prTests`; a second change that adds a gitlink (`git update-index --add --cacheinfo 160000,<any commit>,sub`, then a commit) gives the `unknown submodule: sub` reason, because the throwaway clone does not init submodules and `changeOf()` lists the path under `unknown`; the source repo is unchanged after the call, also after a thrown error (a bad head ref): `git worktree list --porcelain` and `git for-each-ref` give the same text before and after, and the temp folder is gone.
- `codexTestRollouts`: a temp codex folder with one matching rollout, one of another `cwd` and one outside the window gives the one path; an empty folder gives `[]`.
- `main` with `--json`, fully isolated: `--repo` a temp git repo, `--runs-dir`, `--projects-dir` and `--codex-dir` temp folders, and a pr that is not on `--ref`; one call with the default `--ref origin/main`, which the temp repo does not have, so the scope part is `n/a` with the git reason and nothing throws. A report and a `-codex-test.txt` but no log: exit 0, the Claude part, the Codex parts (`n/a: no run log`) and the scope part are `n/a` with a reason, the sort part has values, and the totals say `0 of 1 runs measured` for the Claude row. A slug with no report → exit 1.

### End-to-end tests

None: the repo has no HTTP endpoint in this change, and "Test (end to end)" is not available yet.

### Harness constraints

The real 6-run measurement reads `~/.claude/projects`, `~/.codex/sessions` and the gitignored `.plans/auto-runs/`, which a pipeline worktree does not have. The tests use fixtures and temp folders (never the real repo history, its refs or home folders); only the graph test of the new files reads the current file list and texts of this repo, read only, as `test/suite-mark-graph.test.mjs` does; the real run is the command of **After the merge (hand run)**, in the main checkout.

### AI output

None.

## Browser test

None — no screen changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs test/suite-mark-graph.test.mjs test/test-stage-cost.test.mjs test/bootstrap-project-pipeline-skill.test.mjs
grep -n "test-stage-cost.mjs" AGENTS.md
grep -n "20261218-114812-test-stage-cost-parent.md" docs/roadmap.md
```

## After the merge (hand run)

Not part of the pipeline run and not a check of it. In the main checkout, with no model tokens; the command has no allow rule, so the owner or a lead chat with a permission prompt runs it, and the lead chat writes the table into the parent plan's **Findings** and marks item 1 of the parent plan as built:

```bash
node scripts/test-stage-cost.mjs --run 20261216-230014-revert-checks-no-full-suite:357 --run 20261216-102609-worker-job-status-terminal:347 --run 20261216-233010-branch-suite-install-key:359 --run 20261216-101616-stacked-base-launcher:349 --run 20261215-143707-test-workers-lost-first-job:332 --run 20261215-124858-test-workers-offer-queue:335 --cut apps/dashboard/features/index.mjs
```
