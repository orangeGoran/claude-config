**Validation round:** 2

## Plan validation: 20261213-134144-pipeline-drops-final-run.md

**Verdict:** APPROVE WITH CHANGES

TLDR: Every quoted old text in Steps 1 to 10 exists word for word in the named template files. The batched rules for the Scoped gate fallback agree across Steps, Contracts and Tests. Three problems stay. (1) A test outside the plan's list, `test/test-line-guard.test.mjs`, pins the Codex sentence that Step 8 replaces, so that test will fail. (2) The Step 12 leftover grep cannot come back empty, because `-i "Fix round"` also matches fix rounds that have nothing to do with this change. (3) The Tests section pins a Step 5 sentence that Step 5 does not write.

### Blocking issues

- [Breaking changes / Tests] Step 8 replaces `Never run it: the Claude test session runs the full suite.` in the Codex `pipeline-implement` and `pipeline-test` skills. `test/test-line-guard.test.mjs:117` pins that exact sentence for both skills (`'Never run it: the Claude test session runs the full suite.'`). That test file is missing from Affected files, from the Tests section, from step 11 and from How to verify. It breaks because the scoped run never runs this file. The batch suite of plan 1 then goes red on the base tip right after the merge. Fix: add `test/test-line-guard.test.mjs` to Affected files and Tests (pin `Never run it: the plans dashboard runs the full suite as a batch after the merge.`), and add it to the step 11 and How to verify `check-slot.mjs one` lines.
- [Verify steps] Step 12's `grep -rni "Final run\|final unit-suite run runs\|suite-result\|Suite cut\|Flaky rule\|Fix round" skills/bootstrap-project/templates --include=*.md` "must find nothing". With `-i`, `Fix round` also matches text that has nothing to do with this plan and stays: `phase-verify.md:18` ("A fix round of this phase changes the tree"), `skill-3-test/SKILL.md:192` ("how many fix rounds per loop"), and `skill-6-finish/SKILL.md:3`, `:75` and `:139` (the fix round of the deferred findings). It breaks because the step cannot pass as written. An implementer may also delete correct text to make it pass. Fix: run `Fix round` as its own case-sensitive pattern (`grep -rn "Fix round"`), or list these five lines as expected hits.
- [Tests vs Steps] Step 5 adds the `Checks:` rule `A row whose result starts with `batched` (the `Test (full)` row of Step 3) is not counted.` The Tests bullet `ship: unattended, "Test (full)" is batched; …` pins a different sentence: `A `Test (full)` row whose result starts with `batched` is not counted.` A test written from the Tests section fails against the text that the Step writes. Round 1 (C6) changed the Step text and left the pin as it was. Fix: pin the exact Step 5 sentence.

### Non-blocking concerns

- [Tests, step 9] In the second case, the order the plan expects is wrong. `checksLine()` puts the Verification rows first and the "Checked by machines" lines after them (`run-report.mjs:590-611`), and the Map keeps the order of insertion. So the line is `Checks: 0 passed, 2 skipped: Test (one file), Codex`, not `Codex, Test (one file)`. The plan does tell the implementer to read the order from the code, but write the correct value.
- [Tests, finish] `test/bootstrap-project-finish.test.mjs` has more old pins than the Tests section names. Line 19 has `go straight to Part 4`. Line 32 has `"Test (one file)" "not available yet"` in Part 1. Line 34 has the Resume pins `when Part 3 has its `done` line, go straight to Part 4` and `Part 2 does not run again`, which come from the removed `With --suite-result` paragraph. Line 35 has `do not run it: write the Timeline line`, `scope full exit <code>` and `no Test (one file) command` in Part 1. Line 37 has the Part 3 pins. Name them as removed or replaced.
- [Tests, check-slots] Other old pins in `test/bootstrap-project-check-slots.test.mjs` that the plan does not name: line 263 (the phase-implement-test item 2 text that Step 3 changes), lines 311-321 (the verify-mode and commit-mode Final run, `one fix commit of the Final run`, `In finish Part 4, the same commit comes before the body.`), line 418 (`first = 'and reruns flaky files alone (below).'`), and line 231 (its message says "final run"). Name them.
- [Tests, ANCHOR_COUNTS] The Tests section names only `suite full runs between sessions; then` and `## Unit-suite runs`. Step 3 removes `FAILED: verify` (`phase-verify.md:47`) and Step 4 removes `FAILED: commit` (`phase-document-commit.md:42`). I counted the template lines by hand, and the test does not take minimums from me. By that count, `` `FAILED: `` goes from 14 to 12 (minimum 12) in `all` and from 12 to 10 (minimum 10) in `noSheet`. `` `RUNNING` `` goes from 11 to 9 (minimum 9), and `item 5.2` from 6 to 4 (minimum 4). Each is exactly at its minimum (`test/bootstrap-project.test.mjs:313-319`). Say "check every anchor and lower each minimum the removals cross".
- [Tests, fresh sessions, no-sheet] `test/bootstrap-project-fresh-sessions.test.mjs:438` says the no-sheet pipeline text has no `finish final run`. Step 1's intro and Contracts name `finish final run: batched — <base>` as the format of each mode. Say that any mention of the finish gate in `unit-suite.md` goes inside `@@IF MOD_DECISION_SHEET@@`.
- [Leftovers] `skill-6-finish/SKILL.md:151` still says "when Part 1 or Part 4 made a commit" (Part 4 makes no commit now). `skill-5-ship/SKILL.md:306` keeps "A `Test (full)` … row that ends with `(suite-mark covers)`", and `:320` keeps `(suite-mark scope)`. Neither result can happen for `Test (full)` after this plan (the pins at check-slots `:409` and `:444` keep them, so this is no test break). `references/checklist.md:84` keeps "a missing path skips a needed run" and "makes every run covered, which is safe but never skips", which describe the old Final run skip. Under the "current state only" rule, consider rewording them.
- [Quote] Step 8 quotes `Do not run the full suite to see where you are. The pipeline runs it.`. The file has `- **Do not run the full suite to see where you are.** The pipeline runs it.` (`pipeline-test/SKILL.md:35`). The sentence that is replaced matches. Only the bold markers are missing from the quote.
- [skill-3-test Suite marks] With `--report`, no "Test (full)" runs now, so ``(`full` for "Test (full)" …)`` in the Suite marks bullet (`skill-3-test/SKILL.md:163,166`) is dead text. It does no harm. The plan's reason ("a run without `--report` writes no mark") is true, but the bullet is "only when `--report` is given".

### Edge cases the plan should address

- Two gates fall back in one run, for example the test step and finish Part 1 both see `scope full` exit 1. Say that the PR body gets one `Test (one file)` row, not two. `checksLine()` counts a name once, but the table could show two rows.
- A gate falls back, then a later gate runs scoped tests and they pass. For example, the test step gets exit 1, then the regression gate runs 3 files. The rule "a Timeline line `<gate>: batched — …` adds the row" still adds `Test (one file): skipped: … (batched)`. Say whether a later scoped pass removes it or the row stays (it is true for the test step only).
- A `scope full` exit 2 in finish Part 1 after the PR is open. Item 8's "fix it, at most 2 tries" expects a code fix, but exit 2 is usually setup (a bad base or answers file). Say that `FAILED: finish` with the output under `## Diagnosis` is the expected end, with no edit tries.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (every quoted old text in Steps 1 to 10 was found word for word; one quote lacks bold markers)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `test/test-line-guard.test.mjs:117` is missing
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently (the PR body line option A is listed as an open owner question)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (templates only, applied at upgrade)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (`checksLine()` case in step 9)
- [ ] Docs: current state only respected (the checklist.md:84 rest of the row is stale; non-blocking)
- [x] Contracts respected (no contract source)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. The commands exist and match the allow rules `Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)`, and no deny rule matches. But the test list misses `test/test-line-guard.test.mjs`, and the Step 12 grep cannot pass.

```
Update the plan at .plans/20261213-134144-pipeline-drops-final-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add test/test-line-guard.test.mjs to Affected files and to the Tests section: its Codex test pins "Never run it: the Claude test session runs the full suite." for pipeline-implement and pipeline-test; change the pin to the new Step 8 sentence. Add the file to the check-slot.mjs one lines of step 11 and How to verify. (evidence: test/test-line-guard.test.mjs:117)
2. Fix the Step 12 grep: "Fix round" with -i also matches fix rounds that stay (phase-verify.md:18, skill-3-test/SKILL.md:192, skill-6-finish/SKILL.md:3, :75, :139). Run "Fix round" case-sensitive, or list those lines as expected hits. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-verify.md:18)
3. Make the Tests pin of the Step 5 Checks rule match the Step 5 text exactly: "A row whose result starts with `batched` (the `Test (full)` row of Step 3) is not counted." (evidence: plan Step 5 vs Tests bullet "ship: unattended, ...")

SHOULD FIX:
1. Step 9 second case: the expected line is "Checks: 0 passed, 2 skipped: Test (one file), Codex" (rows come before machine lines). (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:590-611)
2. Name the extra finish pins to remove or replace: line 19 "go straight to Part 4", line 32 '"Test (one file)" "not available yet"', line 34 Resume pins, line 35 Part 1 fallback pins, line 37 Part 3 pins. (evidence: test/bootstrap-project-finish.test.mjs:19-37)
3. Name the extra check-slots pins: line 263 (phase-implement-test item 2), lines 311-321 (verify/commit Final run, fix commit texts), line 418 ("and reruns flaky files alone (below)."). (evidence: test/bootstrap-project-check-slots.test.mjs:263,311-321,418)
4. In the ANCHOR_COUNTS bullet, say: check every anchor and lower each minimum that the removals cross. By a hand count of the template lines, `FAILED: `, `RUNNING` and `item 5.2` each land exactly at their minimum. (evidence: test/bootstrap-project.test.mjs:313-319)
5. Say that any `finish final run` text in unit-suite.md goes inside @@IF MOD_DECISION_SHEET@@ (the no-sheet test forbids it). (evidence: test/bootstrap-project-fresh-sessions.test.mjs:438)
6. Reword the leftovers: skill-6-finish "when Part 1 or Part 4 made a commit", and the rest of the checklist.md pipeline.unitPaths row about skipped runs. (evidence: skill-6-finish/SKILL.md:151, references/checklist.md:84)

ADD THESE EDGE CASES:
- Two gates fall back in one run: the PR body gets one Test (one file) row.
- A gate falls back and a later gate runs scoped tests that pass: say whether the skipped (batched) row stays.
- scope full exit 2 in finish Part 1: FAILED: finish with the output under ## Diagnosis, no edit tries.

Do not change anything the validation did not flag.
```
