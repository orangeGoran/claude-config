**Validation round:** 1

## Plan validation: 20261213-134144-pipeline-drops-final-run.md

**Verdict:** NEEDS REWORK

TLDR: All the old texts that the Steps quote are in the named template files, and the `checksLine()` change is correct. But the plan misses leftover texts in four template files, so Step 12's grep cannot pass. It also misses six existing tests that the change breaks, and two of its new skill-6-finish texts have an em dash that two existing tests forbid. The run would stop on red tests that the plan does not name.

### Blocking issues

- [Discrepancies / Tests] The plan's new skill-6-finish texts contain an em dash, but two existing tests forbid any em dash in that skill. — `test/bootstrap-project-finish.test.mjs:41` (`assert.doesNotMatch(text, /—/)`), `test/bootstrap-project-check-slots.test.mjs:361` (`assert.doesNotMatch(fin, /—/)`); plan Step 6 (Part 1 item 8: "writes its `finish part 1: batched — <reason>` line") and Tests ("pins `finish part 1: batched — <reason>`" in the finish skill). — Both tests go red, and the plan's own pin conflicts with the existing rule. — In skill-6-finish, refer to the gate's line without the em dash (for example "it runs no suite and writes its batched line (Scoped gate item 3 of `unit-suite.md`)"). Keep the exact `finish part 1: batched — <reason>` text only in `references/contracts.md` and `unit-suite.md`, and change the finish pin to match.

- [Affected files incomplete / Step 12 cannot pass] Leftover texts that the plan does not touch. Three of them match Step 12's grep (`Final run\|…\|Flaky rule\|Fix round`), so that step fails as written:
  - `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-verify.md:19`: "(no `check full`, no `record full` and no Flaky rule for the end-to-end suite)". This is in the same bullet that Step 3 edits, but Step 3 changes only the first sentence.
  - `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:55`: the Step 0 item 4 bullet "Uncommitted files, a Timeline line `finish part 4: started` … the crash came during the Fix round of the final run … Part 4 does the final run again." The plan's Contracts call `finish part 4: started/edit/committed` "Gone", but this resume rule stays.
  - `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:188`: "(a retry under item 2a, or a rerun alone under the Flaky rule, is not a partial run; …)".
  - These do not match the grep, but they are now false: `skill-auto-pipeline/phase-implement-test.md:8` and `:12` "(a full run only when that gate falls back to it), and records each green full run (`suite-mark.mjs`)"; `skill-auto-pipeline/SKILL.md:37` "Only exception: the cuts of **Fresh sessions** (also the suite cut)." (the grep pattern `Suite cut` is case-sensitive, so it misses this line); `modules/codex/dot-codex/skills/pipeline-test/SKILL.md:35` "Do not run the full suite to see where you are. The pipeline runs it."
  - Fix: add these files and lines to Affected files and Steps, each with its new text, and update the pins that test them: `test/bootstrap-project-check-slots.test.mjs:263` (phase-implement-test text), `:390` (the skill-3-test line 188 text), and `test/bootstrap-project-fresh-sessions.test.mjs:382` (SKILL.md line 37).

- [Tests incomplete] Existing tests that the change breaks, which the Tests section and Affected files do not list:
  - `test/bootstrap-project-run-base.test.mjs:226-227`: it reads the no-sheet `unit-suite.md` and asserts that it includes `git log --format=%s origin/<base>..HEAD`. That text is only in `## Suite cut entry (fresh sessions)` (`unit-suite.md:80`), which Step 1 removes. This file is not in Affected files and not in the How to verify command.
  - `test/bootstrap-project.test.mjs:315` and `:318` (`ANCHOR_COUNTS`, test `the pipeline skill: a core of at most 16,000 bytes …`, line 328): it requires `'suite full runs between sessions; then': 2`. Step 2 removes that text from both stop-state bullets and Step 1 removes the Suite cut bullet, so the count becomes 0. The plan names only the Where you are rows of this file.
  - `test/bootstrap-project-check-slots.test.mjs:147` (`the suite-mark start lines take --version-file …`): it requires one `start full` line (`:165-166`), 3 scope/flaky lines (`:171`), 2 scope lines (`:174`), and a `covers full` line between `- **Final run**` and `- **Flaky rule**` (`:182-186`). All of these are removed.
  - `test/bootstrap-project-check-slots.test.mjs:413` (`ship: one end-to-end flow …`): it pins `and reruns flaky files alone (below).` (`:418-420`), `between(step3, '**Reuse of a green suite.**', …)` (`:421`, but Step 5 renames the paragraph), the old "Any other case … is the Final run too." sentence (`:424`), the Flaky pass sentence (`:432`), both Fix round stop sentences (`:433-434`), and the `(flaky: <file>, …)` cell (`:435`).
  - `test/bootstrap-project-pipeline-skill.test.mjs:62`: it pins `as bare commands, except "Test (full)": the Final run of `## Unit-suite runs``, which Step 3 replaces. The plan names only the `:56` pin.
  - Fix: list each of these tests with its new pins or counts in the Tests section. Add `test/bootstrap-project-run-base.test.mjs` to Affected files and to the Step 11 and How to verify commands (or move the `git log` assertion to a text that stays).

### Non-blocking concerns

- [Docs: current state only] Step 1's new intro says "Where the Final run was (in "to PR" mode …), the **Batched suite** bullet applies." — plan:113. This is change history, and the words "Final run" match Step 12's grep. Suggestion: describe the places now ("in "to PR" mode in `/skill-5-ship` Step 3; in "stop at verify" mode at the end of the Verify phase; in "full" mode right before the commit") without "Final run".
- [Tests can fail] The first new `checksLine` case (batched row + Lint pass, with the default `sheet()`) gives `Checks: all passed` with or without Step 9: the default sheet adds `✅ Local gates`, so a batched row counted as passed also gives all passed. — `run-report.selftest.mjs:80`, plan:143. Only the second case can fail. Suggestion: state that the second case uses `sheet({ machines: ['⏭ Codex: skipped (quota).'] })` (which replaces the default machine lines), so the expected `1 passed` differs from the `2 passed` you get without the step.
- [Consistency] `checksLine()` skips any row whose result starts with `batched` (plan Step 9). The written rule in skill-5-ship Step 5 is "A `Test (full)` row whose result starts with `batched`". Suggestion: make the two say the same thing (limit the code to the Test (full) row, or make the text say "a row").
- [Owner decisions] The PR body line is an open decision of the parent plan (`.plans/20261213-123700-batched-full-suite-parent.md:32`). The Steps implement option A before the owner answers. The question is written down and A is the smaller change, so this is acceptable, but say that the plan waits for or assumes the answer, so the launch is not taken as the decision.
- [Docs] `references/contracts.md:71` (the chain bullet) still says "At the suite cut the skill writes `handoff: written; suite full runs between sessions; …`". After this plan no skill writes that. Plan 2b owns the bullet, but for the time between the two plans, a short "(no skill writes it since plan 2; plan 2b removes this)" note or a one-sentence edit would keep the doc true.
- [Step 2 wording] Step 0: removing "and `--suite-result=<path>`" leaves "`--start-at=…`, `--handoff=<path>` (see …" with no "and" before the last item (`SKILL.md:57`). Say that `--handoff=<path>` takes the "and". The same applies to the reuse paragraph of Step 5: the paragraph starts "Unattended with `--report`, after both merge outcomes …" (`skill-5-ship/SKILL.md:144`), so the removal range must keep a correct sentence start.
- [How to verify] The negative greps of Step 12 are not in How to verify. Add them there, so the final check can fail when a leftover stays. They need no new allow rule (`Bash(grep *)` is at `.claude/settings.json:25`).

### Edge cases the plan should address

- A Scoped gate that falls back (for example `too many tests: 60 of 110 test files`, or no "Test (one file)" row) now runs no unit test at all in the run. The Verification row and the decision sheet should show that the change had no unit-test evidence, not only `batched`.
- A Verification table where the only row is a batched row and the sheet has no machine lines gives `Checks: all passed` with zero counted checks. Decide whether that is correct, and add a test for it if it is.
- A run that is in flight at the upgrade and resumes with `--suite-result` (the launcher still passes it until plan 2b) meets a skill with no such option and no Where you are row. Say what the session does (ignores the option and resumes from the Timeline).
- A report from an older run that has `finish part 4: started` / `edit` lines and is resumed after the upgrade: once the Step 0 bullet (`skill-6-finish/SKILL.md:55`) is removed, those uncommitted files hit the "Any other uncommitted file → BLOCKED" rule. That is safe, but say so.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (every quoted old text in Steps 1–10 was found verbatim)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the tests that pin the removed texts are incomplete (see Blocking)
- [x] Wiring & registration matches the code (no new wiring)
- [ ] Scope stays inside the goal; no open decision is taken silently: the PR body line (option A) is implemented before the owner answers
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint)
- [x] Restart after dashboard changes respected (no apps/dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (templates and references only)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the checksLine test is there, but its first case cannot fail
- [ ] Docs: current state only respected: "Where the Final run was" in Step 1
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at settings.json:38, `Bash(grep *)` at :25, `Bash(node .claude/scripts/changelog-validate.mjs*)` at :49; no deny rule matches). But the first command leaves out `test/bootstrap-project-run-base.test.mjs`, which this change breaks.

```
Update the plan at .plans/20261213-134144-pipeline-drops-final-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the em dash from every new text of skill-6-finish (Step 6 Part 1 item 8 names `finish part 1: batched — <reason>`). Two tests forbid any em dash in that skill. Refer to the gate's own batched line (Scoped gate item 3 of unit-suite.md) and change the finish pin in Tests to match. Keep the exact line only in references/contracts.md and unit-suite.md. (evidence: test/bootstrap-project-finish.test.mjs:41, test/bootstrap-project-check-slots.test.mjs:361)
2. Add the missed leftover texts to Affected files and Steps, each with its new text: phase-verify.md:19 "no Flaky rule for the end-to-end suite"; skill-6-finish/SKILL.md:55 (Step 0 item 4, the Part 4 Fix round crash bullet, remove it); skill-3-test/SKILL.md:188 "a rerun alone under the Flaky rule"; phase-implement-test.md:8 and :12 "(a full run only when that gate falls back to it), and records each green full run"; skill-auto-pipeline/SKILL.md:37 "(also the suite cut)"; codex pipeline-test/SKILL.md:35 "The pipeline runs it." Update their pins: check-slots.test.mjs:263 and :390, fresh-sessions.test.mjs:382. Without these edits, Step 12's grep finds matches. (evidence: the file:line list above)
3. Add the broken tests to the Tests section with their new pins or counts: test/bootstrap-project-run-base.test.mjs:226-227 (the `git log --format=%s origin/<base>..HEAD` text is only in the removed Suite cut entry, unit-suite.md:80); test/bootstrap-project.test.mjs:315 and :318 (ANCHOR_COUNTS 'suite full runs between sessions; then': 2 becomes 0); check-slots.test.mjs:147 (start full, scope/flaky and covers full counts, the '- **Final run**' slice at :182); check-slots.test.mjs:413 (the flaky, Fix round, "Reuse of a green suite" and "(flaky: <file>, …)" pins at :418-435); pipeline-skill.test.mjs:62 (the "the Final run of `## Unit-suite runs`" pin). Add test/bootstrap-project-run-base.test.mjs to Affected files and to the Step 11 and How to verify commands.

SHOULD FIX:
1. In Step 1's new intro, name the places of the batched suite without "Where the Final run was" (change history, and Step 12's grep matches it). (evidence: plan:113)
2. In Step 9, make the second checksLine case use sheet({ machines: ['⏭ Codex: skipped (quota).'] }), and say that the first case cannot fail without the step (the default sheet has ✅ Local gates). (evidence: run-report.selftest.mjs:80)
3. Make the checksLine code and the skill-5-ship Step 5 rule agree: either "a row whose result starts with batched" in both, or the Test (full) row only in both.
4. Say that the plan implements option A of the open PR-body decision until the owner answers. (evidence: parent plan:32)
5. Add Step 12's negative greps to How to verify.
6. In Step 2 (Step 0 option list) and Step 5 (the reuse paragraph), give the exact remaining sentence, so the list keeps its "and" and the paragraph keeps a correct start. (evidence: SKILL.md:57, skill-5-ship/SKILL.md:144)

ADD THESE EDGE CASES:
- A Scoped gate that falls back runs no unit test at all: show that the run has no unit-test evidence in the row or the sheet.
- The only Verification row is batched and there are no machine lines: the result is `Checks: all passed` with zero counted checks.
- A run in flight at the upgrade resumes with --suite-result from the old launcher: the session ignores the option and resumes from the Timeline.
- An old report with finish part 4 edit lines resumes after the upgrade: it hits the BLOCKED rule for uncommitted files.

Do not change anything the validation did not flag.
```
