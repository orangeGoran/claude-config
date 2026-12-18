**Validation round:** 3

## Plan validation: 20261218-114812-test-stage-cost-measure.md

**Verdict:** APPROVE WITH CHANGES

I checked the plan against the code again. The round 1 and round 2 fixes hold. I traced every selftest and `scopeVariants` fixture count through `importGraph()` and `testsOf()`, and each one comes out as the plan says. One new gap blocks: the `main` test is not isolated from the real repo history or the owner's home folders. Four smaller gaps should be fixed.

### Blocking issues

- [Edge cases / Tests] The `main` test is not isolated. Plan line 119 runs `main` with `--json` on a temp runs folder only. Step 5 (line 85) gives `--projects-dir` the default `~/.claude/projects` and `--codex-dir` the default `~/.codex/sessions`. Step 9 (line 89) runs `prCommits(root, ref, pr)` with `--ref` default `origin/main`. No step defines `root`, and `parseArgs` has no `--repo` option, so in a test `root` can only be the real repo (the pipeline worktree). This breaks two ways. (1) A made-up `--run 20260101-000000-sample-run:<pr>` with a small pr number matches a real merge commit: `git log origin/main --merges` shows two-parent `Merge pull request #<n> from …` commits for #332 to #380. `scopeVariants` then adds a temp worktree of an old real commit and runs `testsOf()` over the whole real repo. That test is slow and depends on the repo history. (2) If the report fixture has a `- **Worktree**:` line, `codexTestRollouts` scans the owner's real `~/.codex/sessions`. The result then depends on the machine, and the test reads private session files. Evidence: plan lines 85, 89, 119; `git log origin/main --merges` (PRs #332 to #380 are on origin/main). Fix: in step 5, set `root` = `git rev-parse --show-toplevel` of the cwd, or add a `--repo <dir>` option. Then make the `main` test (line 119) pass temp folders to `--projects-dir` and `--codex-dir`, run in a temp git repo (cwd or `--repo`), and use a pr that is not on `--ref`, so the scope part prints `n/a` with its reason.

### Non-blocking concerns

- [Discrepancy] Affected files (line 68) says that "the pipeline's done step" marks item 1 of the parent plan as built. No step of the plan edits the parent plan, and the pipeline has no such step: `phase-document-commit.md` and `workflow-complete-step.sh` never edit a parent plan (`grep -i parent` finds only the Stacked-on paragraph, line 42). Suggestion: add a step that edits item 1 of the parent plan (one line), or drop the file from Affected files and give that line to the lead chat together with the Findings table.
- [Docs] Step 13 (line 93) names `.plans/20261218-114812-test-stage-cost-measure.md` in the roadmap line, but the Document phase moves the plan to `.plans/done/` (`phase-document-commit.md:5`). The roadmap line then names a path that does not exist. Line 70 of the roadmap already has this problem for the A/B plan 1 (`.plans/done/20261216-113913-ab-harness-core-and-side-b.md`). Suggestion: write `.plans/done/20261218-114812-test-stage-cost-measure.md`.
- [Reference implementation] Codex window: step 8 (line 88) and the decision on line 28 use `from` = the Launched time. `runStats()` takes the earlier of Launched and the first log timestamp, because a relaunch rewrites Launched (`apps/dashboard/features/insights/run-stats.mjs:192-196`). So this is not "the same window rule". The 6 runs are safe: each Launched time is before its `codex test: started` time (I checked all 6 reports). A relaunched run would miss rollouts. Suggestion: `from` = min(Launched, first log ts), or min(Launched, `codexTestStartMs`), which `reportFacts` already reads and nothing uses.
- [Reference implementation] Step detection: `codexRunUsage()` skips the user message that holds `# AGENTS.md instructions for ` (`run-stats.mjs:21,113`) and matches `Use the <skill> skill from this repository` (`run-stats.mjs:15`). Step 8 says "the first user message that holds `Use the pipeline-test skill`". Suggestion: mirror both rules (`PROMPT_RE` and the `AGENTS_TEXT` exclusion), so an AGENTS.md text that quotes the prompt is not taken as the step.
- [Fixture realism] Plan line 113 describes the `codexWaits` fixture, but the plan does not name the rollout line shape: the line type and fields of a tool call (for example a `response_item` whose `payload.type` is `function_call`, with `name` and a JSON `arguments` text) and the `token_count` path `payload.info.total_token_usage` (`run-stats.mjs:120-121`). A fixture with a made-up shape can pass while the real run counts 0 waits. Suggestion: name the shape that the parent's 2026-12-18 probe read. I did not read real rollouts (owner session data), so this is not verified.
- [Wait rule] A Codex call whose arguments hold `tail ` is counted as a wait (decision, line 30). A real test run that pipes into `tail` (for example `node .claude/scripts/check-slot.mjs one … | tail -40`) is then counted as a wait. This matches the parent probe on purpose (the numbers compare), but the printed table should say so, or count "waits" and "test runs piped to tail" apart.
- [Self-selection] The decision on line 29 (no quoted folder texts) covers only the script. `test/test-stage-cost.test.mjs` will hold fixture path texts. A text such as `'test/'` or `'src/'` in it is a folder text from the repo root: `'test/'` links the new test to every file below the root `test/`. (The repo has no root `src/`, `lib/`, `tools/` or `util/` folder today, so those links do nothing now.) Suggestion: apply the same rule to the test file (build fixture paths with `path.join` parts, and no `'<folder>/'` texts).
- [Commands] Step 12 adds a Commands row with no allow rule. Root `AGENTS.md` (Commands) says to add one "in the same change", but `.claude/settings.json` is owner, by hand. The A/B rows are the precedent (hand-run only, no rule), and `/bootstrap-project --upgrade` collects the row into `stack.extraCommands` (`skills/bootstrap-project/references/checklist.md:87`). This is fine as written. Say in the report that the row has no `run: true`.
- [Estimates] Goal example (line 13): "3.24M tokens, 1.92 USD" and "3.15M tokens (3.10M cached)" for run #340 have no command or source. "62 calls, 56 waits" comes from the parent example (parent line 12). Suggestion: mark them as illustrative, or cite the probe.
- [Verify] How to verify has no changelog check. `node .claude/scripts/changelog-validate.mjs --base origin/main` has an allow rule (`.claude/settings.json:49`) and can fail. Suggestion: add it.
- [Step 10] `sortLines(resultText, diffFiles)` needs the diff, but step 10 does not say where `diffFiles` comes from (the `change` of `scopeVariants`), or what prints when the scope part is `n/a`. Suggestion: state both (when there is no merge commit, `inDiff` is `n/a`).

### Edge cases the plan should address

- `main` test isolation (blocking above): a made-up slug's pr matches a real PR of `--ref`; default home folders are read in a test.
- A relaunched run whose Launched time is later than its Codex test rollout: the window misses it.
- The same worktree path reused by a later run with the same slug: rollouts of the other run fall in a wide window up to the log mtime. The `pipeline-test` filter does not separate them, so print the rollout count, as step 8 already does.
- A Claude wait call inside an assistant message with parallel tool calls: "the next assistant line" is still the next message (the lines of one message share the message id). Say that the message id decides, not the line.
- `claudeTestCost` on a log with no result line: run-usage `main()` stops with "no result line: incomplete log" (`run-usage.mjs:701`). Give that part `n/a` with the reason.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`importGraph(root, files, extra = [])` suite-mark.mjs:610; `testsOf(root, paths, e2ePatterns, unitTestPatterns = [])` :685; `changeOf(root, base, versionFile)` :420; `e2ePathsOf`, `unitTestFilesOf`, `isUnitTestPath` exported; run-usage `parseLog`, `loadSessionUsage`, `applySessionUsage`, `loadSubagents`, `phaseRows`, `applyCosts` exported, and `main()` chain :699-706; `codexRunUsage` run-stats.mjs:87; `sortFailures` codex-step.mjs:478-513; the template and repo copies of suite-mark.mjs and run-usage.mjs are identical; all 6 run reports and logs and all 6 PR merge commits exist; the report line formats match)
- [ ] Reference implementation mirrored, deviations justified (Codex window `from` and the AGENTS.md message exclusion are silent deviations, non-blocking)
- [x] Breaking changes for changed symbols listed (the grep gives the 5 files the plan names)
- [x] Wiring & registration matches the code (the `package.json` test glob holds `test/*.test.mjs`; the template selftest runs through `test/bootstrap-project-pipeline-skill.test.mjs:193`)
- [x] Scope stays inside the goal; no open decision is taken silently; `apps/ab-test/` is not touched
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; n/a)
- [x] Restart after dashboard changes respected (the branch-suite imports are named; restart under Open items)
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (the output rule is right, but the `main` test can read real home data: blocking item)
- [x] Global rules affect every project respected (template change with today's defaults; no SKILL.md or root CLAUDE.md edit)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (the roadmap path should name `.plans/done/`)
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` settings.json:38 and RUN_EXTRA_ALLOW; `Bash(grep *)` settings.json:25; no deny rule matches; the hand-run 6-run command has no rule and says so)

```
Update the plan at .plans/20261218-114812-test-stage-cost-measure.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Isolate the main test. In step 5, define the repo root: `git rev-parse --show-toplevel` of the cwd, or a new `--repo <dir>` option (default: the repo of the cwd). In Tests → `main`, run main in a temp git repo (cwd or --repo), pass temp folders to --projects-dir and --codex-dir, and use a pr that has no merge commit on --ref, so the scope part prints n/a with its reason. Then no test reads ~/.claude/projects, ~/.codex/sessions or the history of the real repo. (evidence: plan lines 85, 89, 119; real two-parent "Merge pull request #<n>" commits on origin/main for #332 to #380)

SHOULD FIX:
1. Add a step that edits item 1 of the parent plan (one line: built), or remove the parent plan from Affected files. No pipeline step edits a parent plan. (evidence: plan line 68; .claude/skills/skill-auto-pipeline/phase-document-commit.md has no parent-plan edit)
2. In step 13, name the plan as .plans/done/20261218-114812-test-stage-cost-measure.md: the Document phase moves it there. (evidence: phase-document-commit.md:5)
3. Codex window: set from = the earlier of the Launched time and the first log timestamp (or codexTestStartMs), as runStats() does, because a relaunch rewrites Launched. (evidence: apps/dashboard/features/insights/run-stats.mjs:192-196)
4. Step 8: mirror PROMPT_RE ("Use the <skill> skill from this repository") and skip the user message that starts with "# AGENTS.md instructions for ". (evidence: run-stats.mjs:15,21,113)
5. Name the Codex rollout line shape that codexWaits reads (the tool-call line type and fields, and the token_count path payload.info.total_token_usage), so the fixture matches real rollouts. (evidence: run-stats.mjs:120-121)
6. Extend the "no folder path texts" decision to test/test-stage-cost.test.mjs: build fixture paths with path.join parts, and use no '<folder>/' texts such as 'test/'. (evidence: suite-mark.mjs:604-605 folder rule)
7. Step 10: say that diffFiles of sortLines is the change of scopeVariants, and that inDiff prints n/a when the scope part is n/a.
8. Mark the run #340 token and USD numbers of the Goal example as illustrative, or cite their command.
9. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to How to verify. (evidence: .claude/settings.json:49)

ADD THESE EDGE CASES:
- A relaunched run whose Launched time is later than its Codex test rollout.
- A worktree path reused by a later run with the same slug (several pipeline-test rollouts: print the count).
- A Codex call that pipes a real test run into tail counts as a wait: say so in the table.
- A Claude wait call in a message with parallel tool calls: the next message (by message id) decides, not the next line.
- claudeTestCost on a log with no result line: that part prints n/a with the reason.

Do not change anything the validation did not flag.
```
