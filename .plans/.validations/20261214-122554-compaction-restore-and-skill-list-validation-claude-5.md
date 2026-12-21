**Validation round:** 5

## Plan validation: 20261214-122554-compaction-restore-and-skill-list.md

**Verdict:** APPROVE WITH CHANGES

Checked against the working tree, which equals origin/main for every file the plan touches (`git diff --stat origin/main -- skills test changelog.d` is empty). Part 2 (steps 11–15) matches the code of ddc8ff92 and the current test `write_run_settings: the lean start keys, …`. No blocking issue found.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy] The signature of `planLines` differs inside the plan. Reference implementation, Mirror (plan line 63): "new `planLines(facts, root)`". Step 5 (plan line 97): "`planLines(root, facts, room)`". — Suggestion: change the Mirror line to `planLines(root, facts, room)`, so the implementer does not have to choose between them.
- [Discrepancy] Step 13 (plan line 105) says "in the row of `compact-hooks.mjs`". `skills/bootstrap-project/references/contracts.md` has no table row for the post hook. The post hook text is the bullet at line 78 ("`SessionStart` (matcher `compact`) → `compact-hooks.mjs post --report <report>` (the plan, the report, …)"). Line 12 is a table row that names `compact-hooks.mjs`, but it is about the skill layout. The lean start text is line 83. — Suggestion: name contracts.md line 78 (the `post` bullet) and line 83 (`AUTO_PIPELINE_LEAN_START`). Line 83 is stale today: it names only `~/.claude/skills/` folders and "`{}` when `~/.claude/skills/` is missing", but `LEAN_OFF_SKILLS` (auto-pipeline.sh:113–115) is in the loop at line 542, so the `none` case already holds names. Step 13 fixes that.
- [Clarity] Step 12 (plan line 104): "except the files of the person-only skills (today `code-review` and `test-review`; …)". The parenthesis reads as if `code-review` and `test-review` were the person-only skills. In fact they are the names that the search finds today (grep: `skill-4-verify/SKILL.md:67,113,146,214`, `skill-auto-pipeline/phase-fast.md:24`). The only excluded match is `skill-1-plan/SKILL.md:355` (`skill-auto-validate-plan`). — Suggestion: write "(the search finds `code-review` and `test-review` today; the excluded file `skill-1-plan/SKILL.md` calls `skill-auto-validate-plan`, which a run never reaches)".
- [Tests] In `test/bootstrap-project.test.mjs:499`, the message of the `none` case is `'no skills folder: only the built-in skills'`. After step 12 that case also holds `repoOnly`. — Suggestion: tell step 12 to update the message too.
- [Reference implementation] `suite-mark.mjs` `pathsOf()`/`answersList()` (.claude/scripts/suite-mark.mjs:319–335) throws on bad JSON. `stepsHeading()` returns the default instead. Step 1 says so ("bad JSON or any error gives 'Steps'"), and the reason (the hook never fails) is in step 1, but the Deviations line does not name it. — Suggestion: add one line to Deviations.
- [Estimates vs measurements] Step 3: "33 step first lines" comes with its grep command. This round did not count it again, so it is not verified, but it is only a reason and not a value in code.
- [Release note] The file name `changelog.d/20261214-…yaml` has the plan date. Every other entry uses the date of its change (for example `20261221-sprint-confirm-on-base-branch.yaml`). — Suggestion: let `/changelog-entry` choose the date of the run, or say that the plan date is intended.

### Edge cases the plan should address

- A Codex implement step that falls back to Claude (`AUTO_PIPELINE_ENGINE_IMPLEMENT=codex`): `implementing` depends only on `## Implementation` and the `handoff: written; ` cut line (auto-pipeline.sh:881–885), so this case works. A unit case that has a `implement engine: codex → claude (…)` Timeline line and no cut line would make sure that it stays so. Optional.
- A plan whose steps section has sub-headings (`### Part 1`) between the numbered items. Step 3 ends a section only at the next `## ` line, so `### ` lines become part of the step text. This is correct, but no test covers it. Optional.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`CONTINUE_RULE` compact-hooks.mjs:64, `readReport` :90, `MAX_RANGE` :62, `fit` :139, `stepLines` :156, `planNow` :208, `postText` :253, `ENVELOPE` :283, `jsonLength` :286, `jsonPrefix` :292, `postJson` :310, `run` :423 with `root` at :435; `LEAN_OFF_SKILLS` auto-pipeline.sh:113 with 19 names; the lean block :534–552; `lean_start()` :1095; `PLAN_SECTION_DEFAULTS` render.mjs:93; the test bootstrap-project.test.mjs:459; the continue-text selftest :123; parent item 16 at parent plan line 157). Exceptions: the `planLines` signature and the contracts.md "row" (non-blocking).
- [x] Reference implementation mirrored, deviations justified (one undocumented deviation, the bad-JSON default, is non-blocking)
- [x] Breaking changes for changed symbols listed (consumer search done: `readReport` also in the template `run-report.selftest.mjs:318`, listed; `skillOverrides`/`LEAN_OFF` only in test/bootstrap-project.test.mjs; the `LEAN_OFF_SKILLS` regex at :473 does not match `LEAN_OFF_REPO_SKILLS=`; `--chat-rules` (auto-pipeline.sh:1519) reads only `.permissions.allow`, so the owner's run chat gets no `skillOverrides`)
- [x] Wiring & registration matches the code (no new wiring; the hooks are wired at auto-pipeline.sh:558–561)
- [x] Scope stays inside the goal; no open decision is taken silently (parent item 16; no person-only skill is called by a pipeline skill or by auto-pipeline.sh, grep checked; `apply-validation` and `contracts-jump` stay on)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP API; n/a)
- [x] Restart after dashboard changes respected (no file under apps/dashboard/)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (the plan file names the measured run, as the parent plan already does; the tests use made-up data)
- [x] Global rules affect every project respected (only templates and references under skills/bootstrap-project/; pipeline sessions only)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; `Steps` default kept in sync by the step 10 test)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(grep *)` in .claude/settings.json:25,38,53; no deny rule matches; no runner outside the test line)
- [x] Release note step present (step 15)

```
Update the plan at .plans/20261214-122554-compaction-restore-and-skill-list.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Reference implementation, Mirror, change "new `planLines(facts, root)`" to "new `planLines(root, facts, room)`" so that it matches step 5 (evidence: plan lines 63 and 97).
2. In step 13, name the places in contracts.md exactly: the `post` bullet at line 78 (there is no table row for the post hook) and the `AUTO_PIPELINE_LEAN_START` text at line 83 (evidence: skills/bootstrap-project/references/contracts.md:12,78,83).
3. In step 12, rewrite the parenthesis "(today `code-review` and `test-review`; …)" so that it says that these are the names the search finds today, and that the only excluded match is `skill-1-plan/SKILL.md` calling `skill-auto-validate-plan` (evidence: skill-4-verify/SKILL.md:67,113,146,214; skill-auto-pipeline/phase-fast.md:24; skill-1-plan/SKILL.md:355).
4. In step 12, also update the assertion message of the `none` case ("no skills folder: only the built-in skills"), because that case now holds the repo-only names too (evidence: test/bootstrap-project.test.mjs:499).
5. In Reference implementation, Deviations, add: `stepsHeading()` returns `Steps` on bad JSON, while `suite-mark.mjs` `answersList()` throws, because the hook never fails (evidence: .claude/scripts/suite-mark.mjs:326-335).
6. In step 15, let `/changelog-entry` choose the date of the run for the file name, or say that the plan date is intended (evidence: changelog.d/ entries use the date of the change).

ADD THESE EDGE CASES:
- Optional: a readReport case with a Codex implement fallback Timeline line and no cut line: `implementing` stays true.
- Optional: a planParts case with `### ` sub-headings inside the steps section: they stay part of the step text, and the section does not end there.

Do not change anything the validation did not flag.
```
