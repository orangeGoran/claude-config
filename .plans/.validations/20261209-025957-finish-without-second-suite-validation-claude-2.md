**Validation round:** 2

## Plan validation: 20261209-025957-finish-without-second-suite.md

**Verdict:** APPROVE WITH CHANGES

All 14 round 1 fixes landed in the plan. They broke nothing in the logic of the launcher. Checked: the finish suite cut reaches the launcher, the re-entry reaches Part 4 and uses the suite result, and no unattended full run stays in the finish session except the named ones. One new blocking item: step 4 puts finish text into a paragraph that also renders when the decision-sheet module is off. That breaks an existing test and adds the finish skill to projects that do not have it.

### Blocking issues

1. [Template gaps / rendered text] Step 4 adds "or `finish final run` (`/skill-6-finish` Part 4)" and "`finish` for the gate `finish final run`" to the **Suite cut** paragraph. That paragraph is outside every `@@IF MOD_DECISION_SHEET@@` block: `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:157`. The last block before it ends at `:142`, and there is no `@@` marker in lines 153-157. — With the decision-sheet module off, the rendered `skill-auto-pipeline` then has `skill-6-finish`, and the existing test `module off: no finish step in the skills or AGENTS.md` fails. That test forbids `'skill-6-finish'` in the module-off render: `test/bootstrap-project.test.mjs:4127-4128`. The text would also describe a skill that those projects do not have. Step 5 checks only that `sapOff` has no `--start-at=finish`, so the plan's own new asserts do not catch this. Also, `test/bootstrap-project.test.mjs:2404` forbids `'finish Part'` in the noSheet render. — Fix: keep the module-neutral sentence on line 157. Change it only to the per-phase line check, with `<phase>` = `verify` or `document` and the gate "`final unit-suite run`, or the gate that the caller names for its own suite cut". Then add, in a new `@@IF MOD_DECISION_SHEET@@` block right after line 157, an indented line such as: "With `/skill-6-finish` Part 4: the gate `finish final run` also takes the Suite cut, and its `<phase>` is `finish`." In step 5, add the asserts that `sapOff` has no `finish final run` and no `skill-6-finish`.

### Non-blocking concerns

1. [How to verify] `grep -n "suite:\$phase" .../auto-pipeline.sh` cannot fail. `auto-pipeline.sh:621` has `echo "suite:$phase"` today. — Grep for the new case pattern instead, for example `grep -n 'case "$p" in "suite:$phase")' …`, or drop the line, because the `next_fresh_phase` unit asserts already prove the change.
2. [Logic: re-entry entry point] `skill-auto-pipeline/SKILL.md:115` says "`--start-at=finish` skips items 1–7 and starts at item 7.5", but the new (e) text says "to item 7.6". `SKILL.md:117` ("With `--suite-result`, the entry point of (e) wins") resolves this, so the run is correct. Step 5 could add "(with `--suite-result`: item 7.6, see (e))" to line 115, so that the model does not do item 7.5 again (a second `finish: started` line and a second ticket pass).
3. [Logic: end of session at the finish cut] Item 7.6 (`SKILL.md:418`) says that finish "ends with the `PR OPEN` status line again or a stop state". A finish suite cut ends with `RUNNING` and is neither. Step 5 could append to item 7.6: "or at the Suite cut of its Part 4 (status `RUNNING`): end the session, item 8 does not run."
4. [Text precision] Step 9 writes the cut line as "`… then finish continues (gate: finish final run)`". Write the full line `handoff: written; suite full runs between sessions; then finish continues (gate: finish final run)`, so the implementer does not copy a literal `…`. The em dash ban at `test:4105` and `test:2439` is still respected.
5. [Breaking changes wording] Bullet 2 says that a "stop at verify" run "is resumed in 'to PR' mode within one chain". A resume starts a new `start_session()` with `started=""` (`auto-pipeline.sh:778`), so the launcher's per-chain rule never blocked that case. The real change is in the skill text: today "no line with `suite full runs between sessions` yet" (`SKILL.md:157`) blocks the document suite cut of such a resume, and the per-phase check now allows it. Correct the reason. The conclusion ("wanted") stays.
6. [Rendered text] Step 5 tells the implementer to "replace the two pinned strings of step 4". Only one of them breaks: `'the report has no line with `suite full runs between sessions` yet'` (`test:4748`). `'the gate is `final unit-suite run`'` still matches the new text. This is not harmful, but say "replace the pinned per-phase string and add the finish gate string".
7. [Run report line] The new Part 1 line `finish part 1: full run left to the finish final run (<the scope line or the reason>)` goes through `run-report.mjs timeline`, which forbids `'`, backtick, `$` and `|` (`skill-6-finish/SKILL.md:28`). The first line of `scope full` output is copied into it. Say that those characters are dropped, or use only the exit code (`scope full exit <code>`) as the reason.

### Edge cases the plan should address

- Module-off render (blocking item 1): a project without the decision-sheet module must not see `finish final run` or `skill-6-finish`.
- A re-entry with `--suite-result` whose file is missing, or where `exit:` is `not run (…)`: the ordinary path runs the suite in the session, because the per-phase line already exists. This matches the ship and is acceptable. Name it in the Goal exceptions or in the Decisions, so that the "at most once" claim stays true.
- Someone pushes to the PR while the suite runs between sessions: Step 0 item 3 of the re-entry stops with `BLOCKED: finish (someone pushed to the PR)` (`skill-6-finish/SKILL.md:38`). This is correct. It needs no change, only awareness.

### Checks done (round 1 fixes)

- F1 and F2: step 7 splits Part 1 item 8. Unattended, it always runs the Scoped gate and defers both fallbacks (`skill-auto-pipeline/SKILL.md:152`: exit 1 or 2, and "Test (one file)" "not available yet"). The pinned phrase at `test:2436` is kept.
- F3: `node .claude/scripts/check-slot.mjs full` is in How to verify, and `.claude/settings.json:35` allows it.
- F4: step 5 makes the (e) entry points exclusive by `--start-at`. `'to item 5.2 (Which case)'` (`test:4740`) still matches.
- F6: step 1 names `auto-pipeline.sh:759` and `:827`.
- F7: the third new unit assert uses `started` without `suite:`. It is a forward-rule guard, so it passes today too; the plan says so.
- F8: the second chain case ends `ENDED — session exited before finishing` (`auto-pipeline.sh:193`). After that, `suite_cut_unfollowed` keeps the status, because it is ENDED (`:824`). The assert `/^## Status: ENDED/m` is correct.
- F9-F14: present in the plan as the round 1 log says.
- Launcher logic: in the chain test, `started` = `test verify document suite:document finish` at the finish cut, and the status is `RUNNING`, which `next_fresh_phase` accepts (`auto-pipeline.sh:598-600`). The rank of finish (4) is at least the maximum (4), so the new rule returns `suite:finish`. Today line 617 returns nothing. Result: 7 prompts and two `SLOT full` lines. The new fake case `*--start-at=finish*--suite-result=*` must come before `*--suite-result=*` (`test:4356`), and step 3 says so. Existing chain tests are unchanged: `test:4895` stays blocked by `suite:document`, and `test:4904` by the forward rule.
- Re-entry: the result file is used only on a clean tree at the same `HEAD`. Finish Parts 1 and 3 commit, and Part 2 writes only under the report dir (`skill-6-finish/SKILL.md:83`), so this holds. A second Final run after the Fix round finds the `then finish continues` line and runs in the session, as the plan names.
- Allow rules: `node --test*` (`settings.json:37`), `grep *` (`:25`), `check-slot.mjs *` (`:35`) and `changelog-validate.mjs*` (`:45`). No deny rule matches.
- Dashboard: `grep -rln -e "suite full" -e "Finish starts" -e "continues (gate" apps/` printed nothing, so no restart is needed.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; one reason is worded wrongly, non-blocking item 5)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (N/A: no HTTP API)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the module-off render is not asserted, blocking item 1)
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the `suite:\$phase` grep cannot fail)

```
Update the plan at .plans/20261209-025957-finish-without-second-suite.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 4, keep the finish gate out of the module-neutral Suite cut paragraph (skill-auto-pipeline/SKILL.md:157 is outside every MOD_DECISION_SHEET block). Make line 157 phase-neutral: the per-phase line check, and "the gate `final unit-suite run`, or the gate that the caller names for its own suite cut". Then add a new `@@IF MOD_DECISION_SHEET@@` indented line right after it: "With `/skill-6-finish` Part 4: the gate `finish final run` also takes the Suite cut, and its `<phase>` is `finish`." In step 5, assert that the sapOff render has no `finish final run` and no `skill-6-finish`. (evidence: skill-auto-pipeline/SKILL.md:142,153-157; test/bootstrap-project.test.mjs:4127-4128, 2404)

SHOULD FIX:
1. Replace the How to verify line `grep -n "suite:\$phase" ...` with a grep that fails today, for example for `case "$p" in "suite:$phase")`, or remove it. (evidence: auto-pipeline.sh:621 has `suite:$phase` already)
2. In step 5, append to the `--start-at=finish` sentence at SKILL.md:115: "(with `--suite-result`: item 7.6, see (e))". (evidence: skill-auto-pipeline/SKILL.md:115,117)
3. In step 5, append to item 7.6: "or at the Suite cut of its Part 4 (status `RUNNING`): end the session, item 8 does not run." (evidence: skill-auto-pipeline/SKILL.md:418)
4. In step 9, write the full cut line `handoff: written; suite full runs between sessions; then finish continues (gate: finish final run)` in place of "`… then finish continues …`".
5. In Breaking changes bullet 2, say that the change comes from the skill's per-phase line check (a resume is a new chain with an empty `started`), not from the launcher within one chain. (evidence: auto-pipeline.sh:778; SKILL.md:157)
6. In step 5, say that only the pinned string 'the report has no line with `suite full runs between sessions` yet' (test:4748) is replaced; 'the gate is `final unit-suite run`' still matches.
7. In step 7, write the reason of `finish part 1: full run left to the finish final run (<reason>)` without `'`, backtick, `$` or `|` (run-report.mjs rule), for example `scope full exit <code>` or `Test (one file) not available yet`. (evidence: skill-6-finish/SKILL.md:28)

ADD THESE EDGE CASES:
- A re-entry with a missing result file or `exit: not run (…)`: the Final run then runs in the session (the per-phase line exists). Name it as a third exception in the Goal.
- A module-off render: no finish gate text in skill-auto-pipeline.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
