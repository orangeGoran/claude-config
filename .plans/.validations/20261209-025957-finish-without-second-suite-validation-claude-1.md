**Validation round:** 1

## Plan validation: 20261209-025957-finish-without-second-suite.md

**Verdict:** APPROVE WITH CHANGES

The launcher logic is right. With the one-line change in `next_fresh_phase()`, a finish suite cut reaches the launcher (status `RUNNING`, handoff file present, forward rule `4 >= 4`, session 7 of 12). The re-entry goes to Part 4 item 1, and the suite result is used the way the ship's re-entry uses it. The new chain test and the new unit assert fail on today's code. Two pieces of skill text are still ambiguous, and either one can make the model do the wrong thing: Part 1 item 8 can still start an in-session full suite, and the finish re-entry matches two entry points in (e).

Trace used for the checks (new chain test, `ALL(s)`, `SUITE_FAKE` + `FAKE_FINISH: 'RUNNING;1;;finish'`):
1. prompt `b` → IMPLEMENTED + Test cut → test. 2. test → TESTED + Verify cut → verify. 3. verify → VERIFIED + Document cut → document. 4. document → `VERIFIED;1;;document` → `suite:document`, SLOT full #1. 5. `--start-at=document … --suite-result=` → `FAKE_AFTER_SUITE` (the new `*--start-at=finish*--suite-result=*` case does not match) → PR OPEN + Finish cut → finish (rank 4 > max 3). 6. `--start-at=finish --handoff=` → `RUNNING;1;;finish` → today: `case "$p" in suite:*) return 0` (auto-pipeline.sh:617) blocks it; new rule: no `suite:finish` in started → `suite:finish`, SLOT full #2. 7. `--start-at=finish --handoff=… --suite-result=…` → `FAKE_AFTER_FINISH_SUITE` → PR OPEN, no new cut → loop ends. 7 prompts, 2 `SLOT full`. `suite_cut_unfollowed` (auto-pipeline.sh:760-765) sees `suite full between sessions: started` after the finish cut → no ENDED. Correct.

### Blocking issues

1. [Goal / in-session suite left] Part 1 item 8 keeps a sentence that a model can read as "run a full suite unattended". The text is: "Unattended with `--report`: when production code changed, run "Type check" …, then run the Scoped gate …; the Final run in Part 4 runs the full suite on the tree that is pushed. Else run `Test (full)` once …". `skill-6-finish/SKILL.md:70`. "Else" can mean "interactive" or "no production code changed". The plan (step 7) says "Keep the interactive `Else run Test (full) once …` sentence", but the text does not say "interactive". A Part 1 that fixes only test files is a common case (deferred test-review findings), and then the second reading starts a full suite in the background in the session: the wake-up and the second suite that this plan removes. Fix: in step 7, change "Else run `Test (full)` once" to "Interactive (no `--report`): run `Test (full)` once", and say that unattended Part 1 with no production change runs no full suite (the Part 4 Final run covers it). Add the string to the step 10 asserts.

2. [Wiring / re-entry routing] Two entry points in (e) match the finish re-entry, and the plan does not say which one wins. Fresh sessions (e) says "goes straight to the Final run of its mode, from item 1 … in `--stop-after=pr`, to item 5.2 (Which case), which … goes to item 7 (Ship)" (`skill-auto-pipeline/SKILL.md:97-99`). A finish re-entry also runs in `--stop-after=pr`. Step 5 only adds a second sentence ("With `--start-at=finish` … to item 7.6") after it. When a model follows the first clause, it goes to item 5.2 → item 7 (Ship) on a PR that is open already, and that contradicts the Resume rule "A resumed run that has a `PR: <url>` line skips item 5.2 and item 7" (`:75`). Fix: in step 5, make the clauses exclusive, for example "with `--start-at=document`, in `--stop-after=pr`, to item 5.2 …" and "with `--start-at=finish`, to item 7.6 …", or add "this wins over the `--stop-after=pr` entry above". Pin the chosen text in the step 5 test.

### Non-blocking concerns

1. [Stale comments] Step 1 leaves two places that still say "a second suite cut in the chain": the doc comment of `suite_cut_unfollowed()` (`auto-pipeline.sh:757-759`) and the runtime Timeline line `… (no handoff file, a second suite cut or the session cap); resume to continue` (`auto-pipeline.sh:827`). No test pins them (`grep -rn "a second suite cut" test/` is empty). Suggestion: change both to "a second suite cut of the same phase" in step 1, and list them under Affected files.

2. [Test does not isolate the rule] Step 2's third assert (`suiteCut('document')` with `started: '… suite:document finish'` → `'|rc=0'`, "never back") already passes on today's code and with the new per-phase rule, because `suite:document` is in started. So it does not prove the forward rule that the Tests section names ("a document suite cut after finish started → nothing (forward rule)"). Suggestion: use `started: 'test verify document finish'` (no `suite:document`), so only `rank 3 < max 4` blocks it.

3. [Wrong expected status text] In step 3's second case (`FAKE_AFTER_FINISH_SUITE: 'RUNNING;1;;finish'`), `mark_ended_if_unfinished` runs first (`auto-pipeline.sh:819`, `:189-197`) and sets `ENDED — session exited before finishing; Resume`. Then `suite_cut_unfollowed` skips it, because the status is already `ENDED*` (`:823-824`). The plan writes "the status `ENDED` (the cut is unfollowed)". An implementer who asserts `suite cut that no suite run followed` gets a failing test. Suggestion: assert `/^## Status: ENDED — session exited before finishing; Resume$/m`, or only `/^## Status: ENDED/m`, as the existing test at `test/bootstrap-project.test.mjs:4898` does.

4. [Shared files with plan 3] Decision 6 says the shared files are edited "in different functions and paragraphs". That is not true for `fakeClaude()`: plan 3 step 10 also changes it (the `WINDOW` / `ENDED` record lines, `FAKE_AUTO_COMPACT`) (`.plans/20261209-024005-compaction-inside-a-step.md:114`), and this plan changes its `case` and its suite-cut line (`test/bootstrap-project.test.mjs:4355-4368`). Plan 3 also adds "one line after the cut list" in **Fresh sessions**, which is next to the (e) text that this plan edits (`.plans/20261209-024005-compaction-inside-a-step.md:111`). The edits do not collide in logic (plan 3's record lines do not start with `PROMPT `, so the prompt count stays the same), but a text merge conflict is likely. Suggestion: name `fakeClaude()` and the end of the Fresh sessions cut list as shared spots in decision 6.

5. [Contracts placement] Step 11 adds the two new `finish part 1/3: … left to the finish final run` lines to the chain bullet (`contracts.md:62`). The list of finish Timeline lines is the bullet before it (`contracts.md:59`). Suggestion: add them to `:59`, and change only the cut and re-entry text in `:62`.

6. [Suite result hand-off] The Final run keys on "with `--suite-result=<file>`" (`skill-auto-pipeline/SKILL.md:156`). Step 9 does not say that Part 4 item 1 uses the finish option `--suite-result <path>` as that file. The same session has both options, so this probably works, but one clause makes it certain: "use the `--suite-result <path>` of this skill as the Final run's `--suite-result=<file>`". Item 7.6 (step 5) can also add the option only "with `--start-at=finish`". Then a document re-entry session that went on to item 7.6 without cut (d) cannot pass the ship's suite result to the finish skill (the head and "already read" checks make that safe today, but the rule is clearer).

7. [Other in-session full suite] `test-review --fix` in Part 1 item 7 can run "Test (full)" when "Test (one file)" is "not available yet" (`templates/modules/test-review/dot-claude/agents/test-reviewer.md:48`, `skills/test-review/SKILL.md:51`). This is a rare case, and this plan does not need to change it. Suggestion: name it under "Open decisions this plan does not take", so the Goal ("never inside its own session") stays exact.

8. [Behaviour change of the per-phase line check] The Suite cut check changes from "no line with `suite full runs between sessions`" to a per-phase check. A run that stopped at verify with a verify suite cut and is then resumed in "to PR" mode can now make a document suite cut. Before this change, it ran the ship suite in the session. This is harmless, and arguably better, but the Breaking changes section should state it.

9. [Rendered-text rules] Two tests forbid an em dash in `skill-6-finish`: `test/bootstrap-project.test.mjs:4105` (named in the plan) and `:2439` (`one full unit-suite run per pipeline run …`, not named). The new texts in steps 6 to 9 have no em dash, so both pass. The Part 4 order asserts at `:2424-2432` also still pass: the step 9 text has no `git push`, no `--body-file` and no `` `finish part 4: started` ``. Suggestion: name the `:2439` test in step 6 as a second guard.

### Edge cases the plan should address

- A Part 1 that fixes only test files (no production code): with blocking item 1 fixed, no full suite runs in Part 1, and Part 4 runs it, with a cut.
- The launcher dies between the finish cut and the suite (or the chain is resumed after the cut): the resume has no `--suite-result` (`fresh_args`, `auto-pipeline.sh:643-650`), and the report already has `then finish continues`, so the Final run runs in the session once. This matches the ship's case. Say it once in the plan.
- A red finish suite result that is used (same clean `HEAD`) → Flaky rule or Fix round → the second Final run runs in the session ("a result already read", and the cut line exists). The plan states this (Context, Open decisions). Keep it.
- `AUTO_PIPELINE_FRESH_SESSIONS=3` or `0`: Parts 1 and 3 still defer, and Part 4 runs the one suite in the session. That is "at most once", as the Goal says. A test that pins the deferral text is enough.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`next_fresh_phase` :588, the `suite:*` guard :617, `phase_rank` :576, `run_suite_between` :711, `suite_cut_unfollowed` :760, `start_session` :773; Suite cut :157; (e) :97-103; item 7.5 :384; item 7.6 :418; finish Part 1 item 8 :70, Part 3 item 3 :110, Part 4 item 1 :123; ship Step 3 :129-148; contracts :59/:62; every named test exists)
- [x] Reference implementation mirrored, deviations justified (one cut per phase)
- [ ] Breaking changes for changed symbols listed (consumer search done): add the comments at :757-759 and :827, and the verify→pr resume behaviour (non-blocking items 1 and 8)
- [x] Wiring & registration matches the code (no new wiring; `next_fresh_phase` is in `CHAIN_FNS` :4326)
- [ ] Scope stays inside the goal; no open decision is taken silently: the scope is fine, but blocking items 1 and 2 leave the goal not fully reached
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (N/A: no HTTP API)
- [x] Restart after dashboard changes respected (no `apps/` change; `grep` finds no dashboard reader of the suite lines)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (templates only)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261209-025957-finish-without-second-suite.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 7, do not keep the "Else run `Test (full)` once" sentence of Part 1 item 8 as it is: change it to "Interactive (no `--report`): run `Test (full)` once …", and say that unattended Part 1 never runs a full suite (also when no production code changed; the Part 4 Final run covers it). Add the new text to the step 10 asserts. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:70)
2. In step 5, make the (e) entry points exclusive: the `--stop-after=pr` → item 5.2 clause applies with `--start-at=document`, and the new clause routes `--start-at=finish` to item 7.6 (or say that the finish clause wins over the `--stop-after=pr` clause). Pin that text in the test of step 5. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:97-99, :75)

SHOULD FIX:
1. In step 1, also change "a second suite cut in the chain" in the suite_cut_unfollowed() doc comment and in the Timeline line of start_session() to "a second suite cut of the same phase", and list them under Affected files. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:757-759, :827)
2. In step 2, make the "never back" assert use started 'test verify document finish' (no suite:document), so it proves the forward rule and not the per-phase rule. (evidence: test/bootstrap-project.test.mjs:4564-4565)
3. In step 3's second case, expect the status "ENDED — session exited before finishing; Resume" (or only /^## Status: ENDED/m): mark_ended_if_unfinished runs before suite_cut_unfollowed. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:819-824, :189-197)
4. In Decisions item 6, name fakeClaude() and the end of the Fresh sessions cut list as edits shared with plan 3, not "different functions". (evidence: .plans/20261209-024005-compaction-inside-a-step.md:111, :114; test/bootstrap-project.test.mjs:4335-4370)
5. In step 11, add the two new finish lines to the finish Timeline lines bullet, not the chain bullet. (evidence: skills/bootstrap-project/references/contracts.md:59, :62)
6. In step 9, say that Part 4 item 1 uses this skill's `--suite-result <path>` as the Final run's `--suite-result=<file>`; in step 5, let item 7.6 pass it only with `--start-at=finish`. (evidence: skill-auto-pipeline/SKILL.md:156, :418)
7. Under Open decisions, name the test-review fallback to "Test (full)" when "Test (one file)" is not available, as a rare in-session full run this plan keeps. (evidence: skills/bootstrap-project/templates/modules/test-review/dot-claude/agents/test-reviewer.md:48)
8. Under Breaking changes, add that a run resumed from "stop at verify" (with a verify suite cut line) into "to PR" mode can now take a document suite cut. (evidence: skill-auto-pipeline/SKILL.md:157)
9. In step 6, name the second em-dash guard, the test "one full unit-suite run per pipeline run …". (evidence: test/bootstrap-project.test.mjs:2439)

ADD THESE EDGE CASES:
- Part 1 fixes only test files: no full suite in Part 1, and Part 4 runs it with a cut.
- The chain dies after the finish cut, then a resume: no --suite-result, and the Final run runs once in the session (as for the ship).
- A used red finish result: the Flaky rule and the Fix round, then the second Final run in the session.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
