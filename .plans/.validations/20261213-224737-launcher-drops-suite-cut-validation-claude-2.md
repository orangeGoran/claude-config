**Validation round:** 2

## Plan validation: 20261213-224737-launcher-drops-suite-cut.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes (F1–F6) are in the plan. I found no blocking issue. Every function, test title, string and line that the steps name exists as written. The Step 12 grep is empty after the steps. The new tests fail on the old code. Four small gaps remain. They are listed below as should-fix.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy / scope of a replace] Step 8 replaces the range "from `phase('verify', 'RUNNING', [suiteCut('verify')] …` to `phase('pr', 'PR OPEN — x', [cut('Finish')], { started: 'document suite:document' })`". That range is `test/bootstrap-project-fresh-sessions.test.mjs:197-214`. It also holds three asserts that are not suite asserts: lines 209–211 (`// the newest cut line wins over an older line of another kind`, `phase('pr', 'VERIFIED', [cut('Verify'), cut('Document')], { started: 'verify' })` → `'document\n|rc=0'` and `phase('pr', 'TESTED', [cut('Verify'), cut('Document')])` → `'|rc=0'`). A literal replace deletes them, and these are the only asserts that show the newest step cut wins over an older one. — Suggestion: say that lines 209–211 stay, and that only lines 197–208 and 212–214 go.
- [Test precision] Step 6 adds `FAKE_PIDFILE` to `fakeClaude()` but does not say where. Step 7 expects exactly 5 entries. The `/compact` branch (`test/bootstrap-project-helpers.mjs:124-135`) exits before the `PROMPT` line. With `COMPACT_MIN_TOKENS=0` (the `chainSetup` default, `helpers.mjs:304`) `compact_session` skips (`auto-pipeline.sh:963`), so no `/compact` call happens today. The act check at `helpers.mjs:162` (`[ -n "$act" ] || exit 0`) would drop the record of a session with an empty act. — Suggestion: write the `PIDFILE` line right after the `STRICT prompt` line (`helpers.mjs:138`), so that each prompt records it once and a `/compact` call or an empty act changes nothing.
- [Stale text] `test/bootstrap-project-fresh-sessions.test.mjs:316` has the comment `// the resume guard sees a live session and a live suite between two sessions`. Step 8 keeps the assert below it (line 317) and removes line 318. The comment then describes code that no longer exists. The Step 12 grep does not search `test/`, so nothing catches it. — Suggestion: in Step 8, change the comment to `// the resume guard sees a live session`.
- [Dead code after the deletes] `const cleanup = …` (`fresh-sessions.test.mjs:310`) has only one reader, line 311, and Step 8 removes line 311. In the renamed chain file, `execFileSync` (only read by the deleted "result names the commit" test, `suite-cut.test.mjs:66`) and `pipelineBash` (only read by the deleted `suite_cut_unfollowed …` test, line 303) are no longer used. Nothing fails (the project has no lint row), but a review will flag them. — Suggestion: remove the `cleanup` const, and drop the two names from the import line in Step 7.
- [Wording] Step 4 says "delete the comment `# the handoff file of the run, and the output and result of a suite between two sessions` → `# the handoff file of the run`". The arrow means "replace". — Suggestion: write "replace the comment … with …".
- [Race, accepted] Step 7 checks pidfile entries 2–5. Between the outer shell's `echo "$!" > "${3%.md}-chain.pid"` (`auto-pipeline.sh:1386`) and the start of session 2, the block runs session 1, `next_fresh_phase` and several child processes. A miss needs the outer shell to be descheduled for that whole time, so this is very unlikely. The old test made the same kind of assumption, and the plan states the reason for skipping entry 1. No change is needed.

### Edge cases the plan should address

- An old suite cut line that goes to `finish` (`RUNNING;1;;finish` after a document session, the old `finish final run` gate): the new code also ends the chain there. Step 9 (a) covers `document` and `test` only. One more act in the loop, or one more `next_fresh_phase` assert with `suiteCut('finish', 'finish final run')`, shows that no phase name brings the suite path back.

### Checks done (evidence)

- Launcher template `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh`. The usage lines are at 31–33. The `# --- fresh sessions` block is at 760–767. `phase_rank` with `"${1#suite:}"` is at 792–796. `next_fresh_phase` with its suite case, `suite` local, `suite:$phase` loop check and `if [ -n "$suite" ]` branch is at 805–842. `run_suite_between` with `@@IF HAS_VERSION_BUMP@@` / `@@IFNOT HAS_VERSION_BUMP@@` is at 996–1050. `suite_cut_unfollowed` is at 1238–1248. The `start_session` comment, the `as in run_suite_between` comment, the `case "$phase"` block with its `*)` branch and the `if suite_cut_unfollowed` block are at 1255–1376. The `# --resume reads it` comment is at 1385. The cleanup comment and `rm -f` are at 1513–1515. The resume guard (3 lines) is at 1568–1570. The launch `rm -f` is at 1751. All match the steps.
- Usage: `usage()` prints the fixed range `sed -n '2,49p'` (`auto-pipeline.sh:128`). Step 1 replaces two lines with two lines, so the range and the "last line" assert (`fresh-sessions.test.mjs:369-370`) still hold. The new regex `/^3 = three sessions \(verify and ship fresh\);$/m` matches the new line after `sed 's/^# \{0,1\}//'`. Line 366 still matches.
- Removed fake options: `FAKE_SUITE_EXIT`, `FAKE_START_EXIT`, `FAKE_RECORD_EXIT`, `FAKE_SUITE_MS`, `FAKE_SUITE_COMMIT`, `FAKE_INSERT_ABOVE`, `FAKE_AFTER_FINISH_SUITE`, `r.parents`, `r.markParents`, `r.result`, `s.result`, `s.suiteOut`, `PARENT`/`MARKPARENT` of the suite fakes. Their only users are `test/bootstrap-project-suite-cut.test.mjs` (deleted parts), `fresh-sessions.test.mjs:261` (removed in Step 8) and `run-base.test.mjs:276-286` (removed in Step 10; `FAKE_AFTER_SUITE` is there too). The `PARENT` lines in `codex-steps.test.mjs:117` come from `fakeCodex` (`helpers.mjs:251`), which the plan does not touch. Other `chainSetup` users (`bootstrap-project.test.mjs:628`, `codex-steps.test.mjs`) read only `prompts` and `codex`.
- Step 7 chain pid test: `pipeline session started (pid N)` comes from `auto-pipeline.sh:1387`, and N is the pid of the background block, so it is alive while the sessions run. `STEP_FAKE` gives 5 prompts (`suite-cut.test.mjs:23`). `run()` reads the record file after the compaction line (`helpers.mjs:309-312`), and the block deletes the pid file after that line (`auto-pipeline.sh:1383`). The 5 entries are therefore complete, and the "file removed" wait still works.
- Resume guard: after the suite part (`suite-cut.test.mjs:232-237`) is removed, `const pid = live('sleep 30')` is the first declaration, and `stop(pid)` and the `kill -0` loop read it. The guard still runs `pgrep -f "claude -p /skill-auto-pipeline $plan_base"` (`auto-pipeline.sh:1565`), so the per-run slug comment stays true.
- Step 9 against the old code. (a) For `RUNNING;1;;document`, the old `next_fresh_phase` gives `suite:document` (rank 3 ≥ 0, `auto-pipeline.sh:836-837`). The old code then runs `MARK start`, `SLOT full` and a second prompt with `--suite-result`, so the test fails. (b) For `VERIFIED — AWAITING REVIEW;1;;verify` in mode verify, the old code gives `suite:verify` and runs the suite. With the new code: `mark_ended_if_unfinished` writes `ENDED — session exited before finishing; Resume` (`auto-pipeline.sh:287`) for RUNNING and for VERIFIED in mode pr (`is_final_status`, 244–252), and keeps `VERIFIED — AWAITING REVIEW` in mode verify and `FAILED: test`.
- Step 8: the new `next_fresh_phase` asserts (`suiteCut('document')` with VERIFIED, DOCUMENTED and RUNNING; and `[cut('Document'), suiteCut('document')]`) give `suite:document` on the old code and `''` on the new code. The `(d)` replacement `chainReport('pr','DOCUMENTED',[cut('Verify'), cut('Document')])` still gives `cut('Document')` for a missing or empty copy. The launch assert at line 308 still holds after the launch `rm -f` line is removed.
- Gone list: after Steps 1–4, none of `run_suite_between`, `suite_cut_unfollowed`, `--suite-result`, `auto-pipeline suite:`, `suite-result.txt`, `suite-full.out`, `suite full runs between sessions`, `between two sessions of`, `suite:*)` or `session ended at a suite cut` is left in the template launcher. On the old launcher, each one is present.
- Step 12 grep: today it matches only `lessons.md:55`, `contracts.md:72`, the launcher lines above, `run-report.selftest.mjs:322,325,326,331` and `phase-fast.md:5`. Steps 1–5 and 11 change every one of these, and none of the new texts matches. `drop_suite_marks` does not match.
- Step 11: the four strings are at `run-report.selftest.mjs:322,325,326,331`.
- Allow rules: `Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` are in `.claude/settings.json` (lines 38, 25, 49). `git mv*` is in the run rules (`.claude/scripts/auto-pipeline.sh:460`). No deny rule matches. No test runner is called outside the test line.
- Parent item 2b (`.plans/20261213-123700-batched-full-suite-parent.md:31`) matches the plan's scope and the renamed test file.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261213-224737-launcher-drops-suite-cut.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In Step 8, say that the three step-cut lines in the middle of the replaced range stay: the comment "// the newest cut line wins over an older line of another kind" and the two asserts after it (phase('pr', 'VERIFIED', [cut('Verify'), cut('Document')], { started: 'verify' }) and phase('pr', 'TESTED', [cut('Verify'), cut('Document')])). Only the suite asserts around them go. (evidence: test/bootstrap-project-fresh-sessions.test.mjs:209-211)
2. In Step 6, say where the fake claude writes the PIDFILE line: right after the "STRICT prompt" line, so that each prompt records it once (before the empty-act exit). (evidence: test/bootstrap-project-helpers.mjs:138, :162)
3. In Step 8, change the comment "// the resume guard sees a live session and a live suite between two sessions" to "// the resume guard sees a live session", and remove the "const cleanup = …" line, because its only reader (the suite-result assert) goes. (evidence: test/bootstrap-project-fresh-sessions.test.mjs:310-311, :316)
4. In Step 7, drop execFileSync and pipelineBash from the import line of the renamed file: only deleted tests read them. (evidence: test/bootstrap-project-suite-cut.test.mjs:5, :8, :66, :303)
5. In Step 4, write "replace the comment … with `# the handoff file of the run`" in place of "delete the comment … →". (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1513)

ADD THESE EDGE CASES:
- Step 9 (a): add the act 'RUNNING;1;;finish' (an old finish-gate suite line). It ends the chain with one prompt and no suite call, like the document line.

Do not change anything the validation did not flag.
```
