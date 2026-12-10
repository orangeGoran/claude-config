**Validation round:** 2

## Plan validation: 20261210-202513-split-bootstrap-project-tests.md

**Verdict:** APPROVE WITH CHANGES

Note: `main` moved during this review. PR #128 (`7d44a12`, merge of `a714b0c`, compaction defects) landed and changed `test/bootstrap-project.test.mjs`. All line numbers below are from the current file: 5,486 lines (`grep -c ""`), 215 tests (`grep -c -E "^test\("`).

### Blocking issues

- [Discrepancy / verify can fail on correct work] The plan hard-codes 213 tests and 5,407 lines, but the file now has 215 tests and 5,486 lines. — `grep -c -E "^test\(" test/bootstrap-project.test.mjs` prints 215. `grep -c "" test/bootstrap-project.test.mjs` prints 5486. The cause is PR #128 (`git diff a93938d HEAD -- test/bootstrap-project.test.mjs`: +118/−17). It added the test at line 1927, "the decision sheet is written through a temp file …", and the test "fresh sessions: a suite cut above a later section still runs the suite". The plan has the old values in Goal (line 10), Example step 3 (line 18), Step 1 (line 94), the Unit tests text and the text under How to verify (line 144: "its summary shows `# tests 213`", "the counts add up to 213"). — A run measures 215 in Step 1. The How to verify text then expects 213, so a correct split looks like a lost or extra test, and the verify step can try to "fix" it. More plans that add tests to this file can merge before the run (Decisions, line 33). — Fix: remove the fixed numbers from the How to verify text and from Step 1. Use "equal to the Step 1 baseline" instead. Keep "213/5,407 at plan time" only as context, or update it to 215/5,486.

### Non-blocking concerns

- [Helper list: dependencies] Step 2 moves a name only "when tests of two or more files use it". It gives `chainReport` as an example of a one-file name and lists `STEP_FAKE` as used by both fresh-session files. Both claims are wrong. Also, the rule does not handle names that only a moved helper uses. — `chainReport` is used by `chainSetup()` (line 4484), by fresh-sessions tests (4679, 4723, 4740, 4787) and by suite-cut tests (5062, 5128, 5212, 5246). `COMPACTION_LINE` (4367) is used only inside `chainSetup()` (4494, 4496). `sleepMs` (4359) is used in `chainSetup()` and in suite-cut tests (5112, 5139, 5162). `STEP_FAKE` (4943) is used only after the cut comment at 4947 (4948, 4955, 5081). `PIPELINE_FILES` and `readF` are used by `pipelineOf` and `skillOf`. — Suggestion: add the rule "a helper in `bootstrap-project-helpers.mjs` takes every top-level name it uses with it". Name `chainReport`, `COMPACTION_LINE`, `sleepMs` and `CHAIN_SLUG` as shared, because `chainSetup` needs them. The helper module cannot import from a test file, and Step 6 allows only import fixes. Either start the suite-cut file at `const STEP_FAKE = {` (line 4943), or keep `STEP_FAKE` in the helpers and remove "both use".
- [Size estimates stale, still under 800] After PR #128, fresh-sessions is lines 4358–4946 (589 lines before the helpers move out; about 420 after) and suite-cut is 4947–5273 (327). The PR-body file is now about 743 lines: 1783–2149 (367) + 3754–3940 (187) + 3941–4125 (185), minus `renderedFiles`, plus imports. That is the file closest to the limit (about 57 lines of margin). Check-slots is 2197–2907 (711 + imports, about 721). The other files are well under 800. — Suggestion: update the "about N lines" values in Affected files (lines 72–73). Step 5 already handles an overflow.
- [Parent text out of date] The parent's item 14a says "9 area files" — `.plans/20261208-161147-pipeline-diet-3-parent.md:145`. The plan has 10 area files after the round-1 split (Affected files lines 64–73). — Suggestion: update the parent line in the same `.plans/` change (10 area files, at most 800 lines).
- [Step 7: placement] Step 7 says the `bootstrapTestFiles(wt)` call goes "inside the existing `try`". The step stays `verify` only when the call comes after `writeStatus(repo, { step: 'verify' })` — `collect-run.mjs:515-516`. I checked the path: a throw goes to the catch at 538, where `committed` is false, so the run calls `dropWorktree` and rethrows with the `runDir:` prefix. The outer catch at 654–656 then writes `state: 'failed'` and keeps `step: 'verify'`. — Suggestion: say "in place of line 516, after the `writeStatus(… 'verify')` line".
- [Pure-move check cost] Step 6 reads `git show HEAD:test/bootstrap-project.test.mjs` next to each new file. That output is 5,486 lines in one Bash result. It is allowed (`Bash(git show*)`, `.claude/settings.json:10`) but uses a lot of context. — Optional: read the old file by section with `git show HEAD:test/bootstrap-project.test.mjs` once, then read the saved output in ranges. Or rely on the `/code-review` of verify, as the Tests section says.

### Checks of the round-1 edits (all pass)

- The plan-lanes split point exists. `test('plan-lanes treats a soft folder entry …')` is at line 1170 and ends at 1186. `test('the validation skills write the report names of their author')` is at line 1188. Part 1 is 788–1187 (400 lines plus imports). Part 2 is 1188–1607 (420 lines plus imports). Both are at most 800.
- The fresh-sessions split point exists: the comment `// the document session ends at the suite cut; …` is at line 4947. Both parts are at most 800 lines (see above).
- The shared helper list for fresh-sessions vs suite-cut is right after the dependency fix above. Both parts use `chainSetup`, `CHAIN_SLUG`, `chainReport` and `sleepMs`. `CHAIN_SLUG` is also used by the smaller-session-start tail (5368, 5376 at plan time; it stays in the main file). `writeState`, `waitPlan`, `WAITS_PR12`, `inBatch` and `planOf` are used only in plan-lanes part 1. `lanesWith`, `writePlans` and `runLanes` are also used in the template-updates section (2913/3000 at plan time) and in suite-cut (`runLanes`, line 5184 at plan time). `renderedFiles` (1985) is also used by the tail. `civOn` is used in pipeline-skill, check-slots and the tail. `render` (630) is used in run-rules, pr-body, check-slots, pipeline-skill and owner-values. The plan names all of these as shared.
- `setup({ extra })` works with how setup() makes the clone (`test/bootstrap-collect-run.test.mjs:123-127`). It clones `ROOT`, writes the stub, runs `commit -am`, then makes the bare clone. Files removed with `git rm` and new files added with `git add` before line 126 are in the commit, so they are in the bare `origin` and in the worktree that `collect-run.mjs` makes from `origin/<base>`. `readdirSync` is already imported (line 11). The guard for an empty list (no `git rm` with no paths) is in Step 8.
- The expected error regex is right. `'bootstrap-project-zz.test.mjs' < 'bootstrap-project.test.mjs'` in `sort()` (`-` 0x2D < `.` 0x2E), so `what` is `node --test test/bootstrap-project-zz.test.mjs test/bootstrap-project.test.mjs`. `check()` (`collect-run.mjs:344-356`) throws `${what} failed: 1 failed test: stub zz: always fails`. `failedTestNames()` (334–341) removes the second `✖` line of the spec summary (local Node is v24.21.0, and its spec reporter is the default). The existing failing-verify regex (`bootstrap-collect-run.test.mjs:252`) stays true after the clone keeps only the stub.
- How to verify: each `node --test …` line matches `Bash(node --test*)` (`.claude/settings.json:38`). Each `grep …` line matches `Bash(grep *)` (25). `node .claude/scripts/check-slot.mjs full` matches line 36. No deny rule (52+) matches any of them. Each line can fail: a missing file gives grep exit 2 and makes node --test fail, and each `grep -n` line gives exit 1 until its text is there. Before the change, `docs/plans-dashboard.md:441` and `collect-run.mjs:20,314` do not contain `bootstrap-project*.test.mjs`.
- Consumers: `grep -rn "bootstrap-project.test.mjs"` (without `.plans`, `.git`) finds the same list as Breaking changes: collect-run.mjs (20, 314, 516), its test (6, 95, 125, 243), `docs/plans-dashboard.md:441`, `contracts.md:12` (the 16,000-byte test stays at line 5297 of the tail), `compact-hooks.test.mjs:25,39`, `run-report.test.mjs:21`, and `changelog.d/` history.
- `package.json:9` glob `test/*.test.mjs` takes the new files and skips `bootstrap-project-helpers.mjs`. The big-file rule refuses only `lines > 800` (`big-file-guard.mjs:73`, `countLines` counts like `grep -c ""`).

### Edge cases the plan should address

- `main` moves before or during the run (as it did during this review). The baseline of Step 1 is the only count that is true. Each "about N lines" value is only a guide, and Step 5 is the real gate.
- A plan that merges after the baseline adds a test to a section that this plan moved. The run's `/merge-parent` or rebase must put that test into its new area file, and the count changes by that amount. The decision at line 33 already says this. How to verify should not contradict it with a fixed number.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; the counts 213/5,407 and the size estimates are stale)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint; the unit and run cases cover the found, empty, missing and failing-second-file cases)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the commands and rules are fine; the expected count 213 is wrong)

```
Update the plan at .plans/20261210-202513-split-bootstrap-project-tests.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the fixed test count 213 (and the line count 5,407) from Step 1, the Unit tests text and the text under How to verify. Say instead that the summed `# tests`, `# pass`, `# skip` and the summed `^test\(` counts equal the Step 1 baseline. The file now has 215 tests and 5,486 lines after PR #128 (evidence: `grep -c -E "^test\(" test/bootstrap-project.test.mjs` = 215; plan lines 10, 18, 94, 144).

SHOULD FIX:
1. In Step 2, add the rule "a helper in the helper module takes every top-level name it uses with it". Name `chainReport`, `COMPACTION_LINE`, `sleepMs` and `CHAIN_SLUG` as shared, because `chainSetup` uses them. Replace the wrong example "`chainReport` when only one file uses it" (chainReport is used at 4484 in chainSetup, in fresh-sessions at 4679/4723/4740/4787 and in suite-cut at 5062/5128/5212/5246). For `STEP_FAKE` (line 4943, used only at 4948/4955/5081), start the suite-cut file at `const STEP_FAKE = {`, or keep it in the helpers and remove "both use".
2. Update the size estimates in Affected files: fresh-sessions is lines 4358–4946 (589 before the helpers move out), suite-cut is 4947–5273 (327), and pr-body is about 743 lines (the closest to 800).
3. In Step 7, say that the `bootstrapTestFiles(wt)` call replaces line 516 and comes after `writeStatus(repo, { step: 'verify' })` (collect-run.mjs:515), so a throw keeps step `verify`.
4. Update `.plans/20261208-161147-pipeline-diet-3-parent.md:145` ("9 area files") to 10 area files of at most 800 lines.

ADD THESE EDGE CASES:
- main moves before the run: the Step 1 baseline is the only true count; the "about N lines" values are only a guide, and Step 5 is the gate.
- A test merged into a moved section after the baseline goes into its new area file, and the expected count changes by that amount.

Do not change anything the validation did not flag.
```
