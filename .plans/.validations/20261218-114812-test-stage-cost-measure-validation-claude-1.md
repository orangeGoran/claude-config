**Validation round:** 1

## Plan validation: 20261218-114812-test-stage-cost-measure.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Commands / headless allow rule] The "How to verify" line `node scripts/test-stage-cost.mjs --run bad` (plan line 135) has no allow rule. `.claude/settings.json` `permissions.allow` (lines 25-53) has `Bash(node scripts/test-cost.mjs*)` but no rule for `test-stage-cost.mjs`. `RUN_EXTRA_ALLOW` in `.claude/scripts/auto-pipeline.sh:82` does not have one either, and `.claude/bootstrap.json` `stack.extraCommands` (lines 150-152) lists only `test-cost.mjs` with `"run": true`. Result: the headless run stops as BLOCKED at the verify step. Fix: remove this line from How to verify. The `parseArgs` and `main` cases of `test/test-stage-cost.test.mjs` already prove "bad argument → exit 2 with USAGE". Another fix: add a step "(owner, by hand)" that adds the rule to `.claude/settings.json` and `bootstrap.json` `stack.extraCommands` before the launch. A headless run cannot write `.claude/`.
- [Restart after dashboard changes] Plan line 31 says "Not touched: no file under `apps/dashboard/` changes". The rule covers "anything they import". The template `suite-mark.mjs` is imported by `apps/dashboard/features/test-line/branch-suite-core.mjs:5` (`normalizeFailed`) and `apps/dashboard/features/test-line/branch-suite.mjs:12` (`TEST_FILE_RE`). Step 2 and step 3 change that file. So the rule applies: the run report must list `npm run restart` (after the merge, in the main checkout) under Open items. With the defaults unchanged the restart is low risk, but the hard rule still applies. Fix: correct the Hard rules line, and add the restart to the report's Open items.
- [Verify that cannot fail / wrong data] The `prTestsPicked` count of step 9 (plan line 84) and the Goal example ("PR tests picked: 2 of 2", line 13) is always full. `prTests` are files of the change, and `testsOf()` always lists a test path of the change in its own list (template `suite-mark.mjs:721`: `byPath.set(p, [...new Set([p, ...reachedTests(p)])])`). So each variant reports "N of N", also a variant that drops every real link. The parent plan uses this number as its safety proof for plan 2 (parent line 29: "checks that each test file of the 6 merged PRs is still picked"; line 36). Fix: compute `prTestsPicked` from the change without its unit test files: the union of `byPath` over the non-test paths of the change, intersected with `prTests`. Add a `scopeVariants` test case in which a variant drops a PR test, so the count goes below N and the check can fail.

### Non-blocking concerns

- [Tests: fixture cannot give the stated result] The `nameKey: false` case (plan lines 95 and 101) uses `test/key.test.mjs` "with the text `b` key only". The key of `src/b.mjs` is `b`. `nameKey()` returns null for a key shorter than 3 characters (template `suite-mark.mjs:452`, `MIN_KEY`). Also, `src/b.mjs` is reached through the graph (`lib/registry.mjs`, the `'src/'` folder text), so `byKey` runs only over the non-JS tests (`suite-mark.mjs:731`). Fix: add a source file that no test reaches, with a key of 3 or more characters (for example `src/orphan.mjs`), and a `test/key.test.mjs` whose text holds `orphan` but does not import it.
- [Tests for logic changes] The new option cases are only in the template `suite-mark.selftest.mjs`. `npm test` does not run it: the `package.json:10` glob covers `apps/*/test`, `test/` and `apps/dashboard/features/*/*.test.mjs`, not `skills/`. Only the plan's own `check-slot one` call runs it. Add at least the "no options gives the same lists" case and one option case to a root test (`test/test-stage-cost.test.mjs` or `test/suite-mark-graph.test.mjs`), so the full suite keeps the default proven.
- [Over-selection made worse by the new files] `test/test-stage-cost.test.mjs` and `scripts/test-stage-cost.mjs` enter the real import graph. Quoted folder-like texts in them (for example a fixture text `'src/'` or `'test/'`, see the folder rule at `suite-mark.mjs:630`/`641`) link the new test to every file below that folder of this repo. Then every change picks the new test, which is the over-selection that this work measures. Build fixture paths with `path.join('test', 'a.test.mjs')` pieces, or keep the fixture texts in one data file that is not JS, and say so in the plan.
- [Claude test cost: whole session] Step 7 (line 82) counts "all rows of those sessions" that have a `test` row. When a fresh session goes on after Test (no cut before verify), its verify or ship rows also count. Count the `test` row only, or say why the whole session is right and print the row split.
- [Codex window] Step 8 does not say which `from` and `to` `codexTestRollouts()` gets. Name them: `from` = `codex test: started`, `to` = the `test engine: codex → claude` line, or the next Timeline line. Say that the report times are local times with no zone (`- **Launched**: 2026-12-16 23:39:43`, and the Timeline in `.plans/auto-runs/20261216-233010-branch-suite-install-key.md:149-152` mixes `YYYY-MM-DD HH:MM:SS` and `HH:MM:SS` lines). The rollout timestamps are ISO UTC.
- [Scope parity] `scopeVariants` calls `changeOf(tmp, base, null)`. The real `scope full` passes the project's version file (`scopedTests()` → `changeOf(root, base, versionFile)`, `suite-mark.mjs:755`). Read the version file of `bootstrap.json` in the temp tree, or note that the counts can differ by a version-only raise.
- [Public repo] `reportFacts()` returns `worktree` (a home path, see the report line 6). Say that `--json` and the table leave the worktree path out, so a paste into the parent Findings holds no private path.
- [Commands row] AGENTS.md says to add a new row "and to `.claude/settings.json` `permissions.allow`" in the same change. When no rule is added, mark the row like the A/B rows: "(hand-run only)".
- [Squash branch] `prCommits()` looks for subject `Merge pull request #<pr> `. A squash commit has another subject (`<title> (#<pr>)`), so its one-parent branch never matches. All 6 PRs are real merge commits on `origin/main` (checked: `69b87eef` #359, `3376fd16` #357, `5b4d1e6c` #347, `22c554e2` #349, `1074ac48` #335, `0fe6c9de` #332). Drop the squash branch, or match the squash subject too.
- [Estimates] The Goal example (line 13) gives "205 of 263 unit test files". The parent's probe says 224 of 284 (parent line 21), with no command for 263. Mark it as an example, or give the command that measured it.

### Edge cases the plan should address

- A `--cut` path that is itself a path of the change (for example the change edits `features/index.mjs`): `reachedTests(p)` starts with `p` in the queue. Say whether `cut` also stops the start node.
- The same slug given twice in `--run`: dedupe it, or count it twice in totals (state which).
- A run with no Codex test step (Claude only) or more than one Codex test rollout (a resume): the Codex row prints `n/a`, or the sum.
- A `-codex-test.txt` with no `- failed:` lines (Codex passed): the sort part gives zeros, not `n/a`.
- `scopeVariants` in the main checkout adds a temporary `git worktree`. A second hand run at the same time, or a crash before `finally`, leaves a stale worktree entry: run `git worktree prune` in `finally` too, as cleanup.
- A PR merge commit that is not on `--ref` (the ref was not fetched): the reason text tells the owner to run `git fetch`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`importGraph`, `testsOf`, `changeOf`, `e2ePathsOf`, `unitTestFilesOf`, `isUnitTestPath` in the template `suite-mark.mjs`; `parseLog`, `loadSessionUsage`, `applySessionUsage`, `loadSubagents`, `phaseRows`, `applyCosts` exported by the template `run-usage.mjs`; `codexRunUsage` in `run-stats.mjs:87`; `sortFailures` in `codex-step.mjs:478`; roadmap "Parent plans" and the "Pipeline A/B test" item; the "Test cost per file" row in AGENTS.md:132)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: the same 5 files)
- [x] Wiring & registration matches the code (no new wiring; npm test glob finds `test/*.test.mjs`)
- [x] Scope stays inside the goal; no open decision is taken silently (does not touch `apps/ab-test/`)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (n/a: no endpoint)
- [ ] Restart after dashboard changes respected (the template `suite-mark.mjs` is imported by `features/test-line/`)
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (state that the output leaves out the worktree path)
- [x] Global rules affect every project respected (defaults unchanged)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the option cases do not run in `npm test`)
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node scripts/test-stage-cost.mjs --run bad` has no rule)

```
Update the plan at .plans/20261218-114812-test-stage-cost-measure.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove `node scripts/test-stage-cost.mjs --run bad` from How to verify (the parseArgs/main unit tests prove exit 2). Another fix: add an "(owner, by hand)" step that adds `Bash(node scripts/test-stage-cost.mjs*)` to .claude/settings.json permissions.allow and a bootstrap.json stack.extraCommands entry with "run": true before the launch. Today no allow rule matches it, so the headless run is BLOCKED. (evidence: .claude/settings.json:25-53, .claude/scripts/auto-pipeline.sh:82, .claude/bootstrap.json:150-152)
2. Correct the Hard rules line "Restart after dashboard changes: Not touched". The template suite-mark.mjs is imported by apps/dashboard/features/test-line/branch-suite-core.mjs:5 and branch-suite.mjs:12. State that the run report lists `npm run restart` (after the merge, in the main checkout) under Open items. (evidence: plan line 31)
3. Make prTestsPicked able to fail: compute it from the byPath lists of the non-test paths of the change only (testsOf always lists a test path of the change itself, suite-mark.mjs:721). Add a scopeVariants test case in which a variant loses a PR test, so the count goes below N. (evidence: plan lines 13, 84; template suite-mark.mjs:721)

SHOULD FIX:
1. Fix the nameKey fixture: a key of 1 character is null (MIN_KEY 3, suite-mark.mjs:452), and src/b.mjs is reached through the graph. Use a source file that no test reaches, with a key of 3+ characters (for example src/orphan.mjs), and a test/key.test.mjs whose text holds that key. (evidence: plan lines 95, 101)
2. Add the "no options = same lists" case and one option case to a root test that npm test runs (test/test-stage-cost.test.mjs or test/suite-mark-graph.test.mjs). The template selftest is outside the npm test glob. (evidence: package.json:10)
3. Keep folder-like quoted texts ('src/', 'test/') out of the new JS files. Build fixture paths with path.join pieces, so the new test does not link to whole repo folders through the folder rule. (evidence: suite-mark.mjs:630, 641)
4. In claudeTestCost, count the `test` row only, or state why all rows of the session count. (evidence: plan line 82)
5. Name the from/to of codexTestRollouts (codex test started → the fallback line). State that the report times are local times with no zone, and that the rollout times are UTC. (evidence: .plans/auto-runs/20261216-233010-branch-suite-install-key.md:12,149-152)
6. Pass the project's version file to changeOf in scopeVariants, or note the difference from `scope full`. (evidence: suite-mark.mjs:755)
7. State that the table and --json leave the worktree path (a home path) out. (evidence: report line 6)
8. Mark the new AGENTS.md Commands row "(hand-run only)" when no allow rule is added.
9. Drop or fix the squash-merge branch of prCommits: a squash subject is "<title> (#n)", not "Merge pull request #n". All 6 PRs are merge commits.
10. Mark "205 of 263" in the Goal as an example, or give the command that measured it (the parent says 224 of 284).

ADD THESE EDGE CASES:
- A --cut path that is itself in the change (the start node of reachedTests).
- The same slug twice in --run.
- A run with no Codex test rollout, or with more than one (resume).
- A -codex-test.txt with no "- failed:" lines (zeros, not n/a).
- A stale temp worktree after a crash, or two hand runs at the same time (git worktree prune in finally).
- A PR merge commit that is not on --ref (reason text: fetch first).

Do not change anything the validation did not flag.
```
