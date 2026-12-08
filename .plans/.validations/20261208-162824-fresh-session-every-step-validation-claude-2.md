**Validation round:** 2

## Plan validation: 20261208-162824-fresh-session-every-step.md

**Verdict:** APPROVE WITH CHANGES

The round 1 edits are present and consistent in every section:
- The `; exit $?` wrapper is in the Goal example, Decisions, step 4 and Tests.
- The guards are in Decisions, step 4 and the start/record failure tests.
- The narrowed suite cut is in the Goal, Decisions, step 9 and Tests: the first Final run only, one cut per report, a clean tree in pr mode, and the rendered row.
- The result-file use is in Decisions and step 9.
- The env-var prompt passing is in step 10.

I checked these against the real files:
- `skill-6-finish` Part 4 uses the gate `finish final run` (templates/modules/decision-sheet/.../skill-6-finish/SKILL.md:120), and Part 1 uses `finish part 1` (:69). The Scoped-gate fallbacks keep their caller's gate (skill-auto-pipeline/SKILL.md:126). So only the ship, commit and verify Final runs can cut.
- The Flaky rule's `record` after a red launcher suite still works: the launcher's `start` leaves the pending mark, and only `record` deletes it (suite-mark.mjs header lines 12–16).

One finding is blocking: the re-entry entry point that the skill text gives in "stop at verify" and "full" modes. The other findings are completeness or robustness gaps.

### Blocking issues

- [Edge cases / re-entry paths] The skill text does not say where a suite re-entry starts in "stop at verify" and "full" modes. Today's `--start-at` text tells the model to run the named phase.
  - Evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:91 says "`--start-at=verify` skips the Implement and Test phases … then run from that phase".
  - Evidence: SKILL.md:70 shows the preflight sets the status to `RUNNING` on every start. SKILL.md:265 says the status then "does not tell" what is done.
  - Evidence: SKILL.md:251 shows that Document item 4 runs `git mv .plans/<plan-file> .plans/done/<plan-file>` with no done-check.
  - Evidence: the plan's step 8 keeps the `--start-at` bullet unchanged. Step 9 (e) says only "it follows the Resume rules and runs the gate … again".
  - Why it breaks:
    - "stop at verify" mode: the cut phase is `verify`, so session N+1 gets `--start-at=verify`. The bullet at :91 makes it run the whole Verify phase again: the review loop, Codex, `/test-review --fix`, the regression gate. That costs a full Verify session, which is the cost this plan removes. It can also change a tree that was already `VERIFIED`.
    - "full" mode: `--start-at=document` puts the model at Document item 4. `git mv` of a plan that is already in `.plans/done/` fails (`FAILED: document`), unless the model infers on its own that the phase is done.
    - "to PR" mode is covered by an explicit rule: the Resume paragraph at :74 says a resumed run with its commit runs item 5.2 and then ships.
    - The Decisions bullet "A suite re-entry follows the Resume rules" (plan line 46) states the intended result. The skill text that step 8/9 writes does not give it.
  - Fix:
    - In step 9's (e) paragraph, name the exact entry point. With `--suite-result`, every phase before the gate is done. "stop at verify" goes to the `## If --stop-after=verify` section. "full" goes to item 6 (Commit). "to PR" goes to item 5.2 (Which case), then item 7.
    - Add to the `--start-at` bullet that, with `--suite-result`, that rule takes the place of "run from that phase".
    - Add the new sentences to the skill-text test.

### Non-blocking concerns

- [Scope / sibling plan] The plan says the two plans "share no file". They both edit `skills/bootstrap-project/references/contracts.md`.
  - Evidence: plan line 55 makes the claim. Plan step 11 edits contracts.md. Plan 2 lists contracts.md in its Affected files (.plans/20261208-162759-bookkeeping-by-script.md:99) and edits it in step 5a (:148). The parent's Plans item 2 (.plans/20261208-161147-pipeline-diet-3-parent.md:83) makes the same "Shares no files" claim.
  - The hunks do not touch:
    - Plan 2 adds a bullet after the "Finish Timeline lines" bullet (contracts.md:59).
    - Plan 1 rewrites the chain bullet and the compaction bullet (contracts.md:61–62).
    - contracts.md:60 lies between them.
    - So a 3-way merge is likely clean. Plan 2 already accepts shared reference docs (plan 2:24).
  - Suggestion: correct the sentence at plan line 55. Say that contracts.md is shared, and that plan 1 edits only the two bullets at lines 61–62 in place, with no new bullet. It is the owner's or lead's choice whether the briefing's "share no files" rule allows this.
- [Discrepancy] Lesson 35 already exists ("**Test suites took all cores.**", skills/bootstrap-project/references/lessons.md:54). The plan's "new lesson 35" in Affected files and step 11 must be lesson 36.
  - Also, lesson 34 (lessons.md:53) still says "a chain of fresh sessions (implement + test, verify, document + ship)". The new lesson should point back to it, or step 11 should say lesson 34 stays as the history of the first chain.
- [Tests / Breaking changes] The new default breaks two existing assertions that step 10 does not list.
  - test/bootstrap-project.test.mjs:4521–4524 cuts out only `fresh_args()` with a regex and runs it under `set -euo pipefail` with the variable unset. Once `fresh_args` calls `fresh_flag`, that function is missing there, and the output becomes `[]`. Extract `fresh_flag()` too. Also say that `fresh_flag` reads `${AUTO_PIPELINE_FRESH_SESSIONS:-}`, so it is safe under `set -u`.
  - :4552 asserts the exact launch text `rm -f "$RUNS_DIR/$slug-handoff.md"\n`. Step 6 must add the two suite files as a separate `rm -f` line, or step 10 must list this assertion.
- [Launcher regression] The suite between sessions does not run under `caffeinate -i`.
  - Evidence: auto-pipeline.sh:664–665 and :678. Today the suite runs as a child of the `caffeinate -i claude …` process, so it keeps the Mac awake.
  - Run under the launcher, an 11-minute suite can be paused by idle sleep.
  - Suggestion: step 4 should run `${awake[@]+"${awake[@]}"} sh -c '…; exit $?' "auto-pipeline suite: …"`. `awake` is visible in the callee, and `caffeinate` forks, so `sh` stays the parent of `node` and the liveness test still holds.
- [Result-file semantics] Step 9 treats "exit 1 or 3 and above" as a failed test run.
  - Evidence: check-slot.mjs header (lines 26–31) and contracts.md "Check slots" say that exit 127 means `/bin/sh` cannot start. Exit 126 means "cannot execute".
  - With these exits, the session would go to the Flaky rule and a Fix round for a run that ran no test.
  - Suggestion: treat 126 and 127 as "no usable result" and run "Test (full)" in the session.
- [Launcher detail] `suite-mark.mjs record` writes its failure reasons to stderr: `no pending mark: …` (suite-mark.mjs:565). Step 4 takes "its first output line", so it should capture `2>&1`. Else `suite mark: full not recorded ()` is empty.
- [Precondition wording] The rendered "Test (full)" row has a note after the command.
  - Evidence: render.mjs:636 writes the row as `` `node .claude/scripts/check-slot.mjs full` (runs `<cmd>` in a check slot) ``.
  - Step 9 says "the AGENTS.md "Test (full)" row is `node .claude/scripts/check-slot.mjs full`". A model can read the note as a mismatch.
  - Suggestion: write "the command of the row is …" in step 9 and Decisions.
- [Forward rule wording] Step 3 says "a step phase needs a rank above every rank in `$4`". `$4` can now hold `suite:document`. Say that a `suite:<phase>` entry has the rank of its phase. Else an implementer can skip unknown entries, and then `finish` after `suite:document` still works but `document` after `suite:document` would also pass.
- [Measurement] `run-usage.mjs` gives the ship row only to sessions that read `skill-5-ship`, `changelog-entry` or `decision-sheet` (run-usage.mjs:30–33, `SHIP_READS`). A `--start-at=finish` session reads `skill-6-finish/SKILL.md`, so its tokens probably go to `unattributed`. The parent's comparison row is "ship (includes finish)" (parent:35). The bar uses the total, so it holds; the per-step rows will move. Say this in **Measurement**, or treat it as a later run-usage change. Do not change run-usage.mjs here: it is out of scope.
- [Harness] The negative control expects `sh -c '<one command>'` to exec `node`. That holds for macOS `/bin/sh` (validated in round 1) and recent dash. An older dash that does not exec would make the negative control fail, not the feature. A short comment in the test is enough.

### Edge cases the plan should address

- A resume in "to PR" mode of a "stop at verify" run whose Final run already was a suite cut. The report already has a `suite full runs between sessions` line, so the ship's Final run runs in the session and is woken up. This is correct and conservative. Say it in Decisions, so a reviewer does not read it as a bug.
- `--cleanup` or Discard while the suite runs between sessions. The new `pgrep` guard covers `--resume` only. `--cleanup` can remove the worktree under a running suite. Say whether the dashboard's busy check (`pipelineLive()` sees the `sh -c` mark) is the guard.
- The base moves during the suite in "to PR" mode. Session N+1's ship Step 2 merges new commits, so `check full` exits 1 and the Final run runs in the session (one cut per report). This is correct. One test or one Decisions line makes it explicit.
- A green suite with a recorded mark, then a merge that changes counted files. Here `exit: 0` with a recorded mark reaches step 9's "Any other case", so the session runs the suite. That is correct, but name `exit: 0` with a recorded mark in the "Any other case" list, so a model does not read it as "result already used".

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (lesson 35 is taken; the rest verified: `2,36p`, `handoff_cuts()`, `next_fresh_phase()`, `fresh_args()`, `start_session()` `pass -lt 3`, the cleanup and launch `rm -f` lines, the resume `pgrep`, `RUN_SIDE_REPORTS`, insights `*.log`, `pipelineLive()`, `reportPhase()`, `reportStartedAt()`, the finish and ship lines)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done; two test assertions at test/bootstrap-project.test.mjs:4521 and :4552 are not listed)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (the scope is right; the "share no file" claim is wrong: contracts.md is shared with plan 2)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (n/a: no endpoint)
- [x] Restart after dashboard changes respected (no file under apps/dashboard/)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:25–45; no deny rule matches)

```
Update the plan at .plans/20261208-162824-fresh-session-every-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 9's (e) paragraph and in step 8, name the exact entry point of a suite re-entry. With --suite-result, every phase before the gate is done. "stop at verify" goes straight to the "## If --stop-after=verify" section (do not run the Verify phase again). "full" goes to item 6 (Commit) (do not run Document item 4 or its git mv again). "to PR" goes to item 5.2 (Which case), then item 7. Add a sentence to the "--start-at" bullet of Fresh sessions that, with --suite-result, this rule takes the place of "run from that phase". Add these sentences to the skill-text test. (evidence: skill-auto-pipeline/SKILL.md:91 "then run from that phase"; :70 preflight sets RUNNING; :251 git mv; :74 covers only "to PR")

SHOULD FIX:
1. Correct the sentence "so the two plans share no file" (plan line 55). Plan 2 also edits skills/bootstrap-project/references/contracts.md. State that the file is shared, and that plan 1 edits only the chain bullet and the compaction bullet (contracts.md:61-62) in place, with no new bullet, so no hunk touches plan 2's new bullet after line 59. (evidence: .plans/20261208-162759-bookkeeping-by-script.md:99 and :148)
2. Make the new lesson number 36, not 35. Lesson 35 "Test suites took all cores." exists. (evidence: skills/bootstrap-project/references/lessons.md:54)
3. In step 10, also list these test changes: the bare fresh_args test at test/bootstrap-project.test.mjs:4521-4524 must also extract fresh_flag(), and fresh_flag must read ${AUTO_PIPELINE_FRESH_SESSIONS:-}. In step 6, add the two suite files with a separate rm -f line in the launch, so the exact-text assertion at :4552 stays green (or list that assertion).
4. In step 4, run the suite under the caffeinate prefix of start_session: ${awake[@]+"${awake[@]}"} sh -c '...; exit $?' "auto-pipeline suite: ...". The suite then keeps the Mac awake, as it does today inside the caffeinate-wrapped claude. (evidence: auto-pipeline.sh:664-665, :678)
5. In step 4, capture the stdout and stderr of suite-mark.mjs record (2>&1), because its failure reason goes to stderr. (evidence: suite-mark.mjs:565)
6. In step 9 and Decisions, treat exit 126 and 127 of the result file as "no usable result" (run "Test (full)" in the session), not as a test failure. Name "exit: 0 with a recorded mark" in the "Any other case" list. (evidence: check-slot.mjs header, exit 127 = /bin/sh cannot start)
7. In step 9 and Decisions, write "the command of the AGENTS.md "Test (full)" row is node .claude/scripts/check-slot.mjs full". The rendered row has a "(runs ... in a check slot)" note after the command. (evidence: skills/bootstrap-project/scripts/render.mjs:636)
8. In step 3, say that a suite:<phase> entry of $4 has the rank of its phase.
9. In Measurement, say that a --start-at=finish session probably counts as "unattributed" in run-usage.mjs (SHIP_READS has no skill-6-finish), so compare the totals, not only the "ship (includes finish)" row. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs:30-33)

ADD THESE EDGE CASES:
- A "to PR" resume of a "stop at verify" run that already had a suite cut: the ship's Final run runs in the session (one cut per report). Say this on purpose.
- --cleanup or Discard while the suite runs between sessions: say which guard stops it (the dashboard's busy check through the sh -c mark), or that none does.
- The base moves during the suite in "to PR" mode: the re-entered ship merges, check full exits 1, and the Final run runs in the session.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

.plans/.validations/20261208-162824-fresh-session-every-step-validation-claude-2.md
