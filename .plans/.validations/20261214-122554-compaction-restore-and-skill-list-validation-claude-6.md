**Validation round:** 6

## Plan validation: 20261214-122554-compaction-restore-and-skill-list.md

**Verdict:** APPROVE WITH CHANGES

Checked against the current files (local main = origin/main at fb91b58c). Every file, symbol and line the plan names exists and behaves as the plan says. Nothing blocks. Seven small points remain.

### Blocking issues

None.

### Non-blocking concerns

- [Budget] The owner-note line is not counted in the budget. Step 5 cuts the step text to "`room` minus the JSON length of the lines above". The owner note (about 330 characters) comes *after* the step text, and the label line `Next open plan step (plan lines …):` is not named either. The short-form decision in step 7 ("`room` minus the JSON length of the index and header lines") also leaves them out. Result: with an owner-marked step, the plan lines can use most of the 400 characters that step 7 keeps for the start of the handoff. The 10,000 limit still holds: `compact-hooks.mjs:278` gives the handoff whatever room is left, and `jsonPrefix()` at line 296 returns '' when there is none. — Suggestion: take the label line and the owner note (when `ownerMark`) out of the step-text room and the short-form check. Also add the owner-marked step to the "Worst case" test bullet.
- [Estimates vs measurements] The count in step 3 is out of date. Step 3 says "33 step first lines hold the marker". The same `grep -rhE "^[0-9]+\. .*owner, by hand" .plans/done` prints about 52 lines today. The example is also described wrongly: `.plans/done/20261210-111919-unit-suite-covers.md:123` (step 12) is a "PR body lists under Open points" step, not a release-note step, and its text is "… bootstrap upgrade (owner, by hand). Not steps of the run." — Suggestion: write "about 50 today" (or drop the number) and fix how the example is described. The reasoning (the marker often covers only part of a step) still holds.
- [Discrepancy] The baseline commit in Context is old. Context line 25 says "State of main on 2026-12-21 (commit ddc8ff92 …)". origin/main is fb91b58c. Since ddc8ff92, commits 980ab05d (lean browser tester) and cb32d0df touched `auto-pipeline.sh` or the named tests. The claims are still true: `LEAN_OFF_SKILLS` holds 19 names at `auto-pipeline.sh:113-115`, and the lean block is at `:534-551`. — Suggestion: name fb91b58c as the checked commit, or say "ddc8ff92 and later".
- [Breaking changes] Two listed consumers do not exist. The section lists "the template `compact-hooks.selftest.mjs`" as a consumer of `jsonPrefix()` and `postText()`. Today it imports only `CONTINUE_RULE`, `guardEdit`, `timelineOf` and `readReport` (`compact-hooks.selftest.mjs:124,157,239`); `grep` finds no other importer of those two. This does no harm (the new tests make it a consumer), but say "(new cases)".
- [Scope / file size] `test/bootstrap-project.test.mjs` already has 820 lines (`wc -l`), and step 12 adds one more test there. Parent item 14a split this file into area files of at most 800 lines. — Suggestion: put the new test `write_run_settings: the skills that a pipeline run calls stay on` in the area file that holds the lean-start tests, or say why it stays here.
- [Consistency] Step 11(c) writes `names+=("${LEAN_OFF_REPO_SKILLS[@]}")`. The block around it uses the `${X[@]+"${X[@]}"}` form for `set -u` on Bash 3.2 (`auto-pipeline.sh:542`, `:551`). The array is not empty, so this works. Still, use the same form, so that a later empty list does not break macOS Bash.
- [Clarity] In the short form (step 7: room under 600), the plan header is neither named as printed nor as dropped. The Tests bullet "Small room" does not check it either. Say which one.

### Edge cases the plan should address

- An owner-marked open step with a large handoff file. The owner note must not push the `Handoff file:` line or the handoff start out (see the first concern).
- A plan whose `## Hard rules` range itself goes over 200 lines in a plan over 800 lines. This is already covered as a known gap, and `big-file-guard.mjs` refuses the read with a clear message. Nothing more is needed, as long as the Known-gap line stays.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`readReport`, `stepLines`, `planNow`, `postText`, `jsonPrefix`, `postJson`, `run` with `root` at `compact-hooks.mjs:435-453`, `MAX_RANGE` :62, `CONTINUE_RULE` :64; `LEAN_OFF_SKILLS` and the lean block of `write_run_settings()`; `lean_start()` comment :1090-1094; `PLAN_SECTION_DEFAULTS` `render.mjs:93`; `setSection()` `codex-step.mjs:318-321`; `handoff: written; ` lines; contracts.md bullets :78 and :83; parent item 16 :157). Small out-of-date points are noted above.
- [x] Reference implementation mirrored, deviations justified (`pathsOf()` `suite-mark.mjs:319`, the bad-JSON deviation is named).
- [x] Breaking changes for changed symbols listed (consumer search done: `readReport` also used by `run-report.selftest.mjs:318`, listed; `revert-checks.mjs` has an unrelated local `readReport`).
- [x] Wiring & registration matches the code (no new wiring; the hooks and `skillOverrides` are already written by `write_run_settings()`).
- [x] Scope stays inside the goal; no open decision is taken silently (the parent plan's open decisions are "None yet"; owner decisions 1A and 2A are recorded).
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: not applicable (no HTTP endpoint).
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file).
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected (made-up `acme-api` and Ana Example fixtures).
- [x] Global rules affect every project respected (templates only; pipeline sessions only; the lead chats use their own `--settings` with no `skillOverrides`, `features/conductor/routes.mjs:255`).
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected.
- [x] Docs: current state only respected (step 13 also fixes the stale lean-start text of contracts.md :83).
- [x] Contracts respected (`rules.planSections.steps` default kept equal by a test).
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(grep *)` in `.claude/settings.json:25,38,53`; no deny rule matches; the test runs go through the test line).
- [x] Release note step present (step 15).

```
Update the plan at .plans/20261214-122554-compaction-restore-and-skill-list.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In steps 5 and 7, take the `Next open plan step (plan lines …):` label line and, when the step has ownerMark, the owner-note line out of the step-text room and out of the short-form check, so they do not eat the 400 characters kept for the handoff start. Add an owner-marked step to the "Worst case" test bullet. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:278 and :292-296)
2. In step 3, replace "33 step first lines" with the current count (the same grep prints about 52 lines today), or drop the number. Describe the example correctly: step 12 of 20261210-111919-unit-suite-covers.md is a PR-body Open points step whose text is "… bootstrap upgrade (owner, by hand). Not steps of the run." (evidence: .plans/done/20261210-111919-unit-suite-covers.md:123)
3. In Context, name the checked commit as fb91b58c (origin/main), or "ddc8ff92 and later"; 980ab05d and cb32d0df touched the named files since ddc8ff92. (evidence: git log ddc8ff92..origin/main)
4. In Breaking changes, mark the template compact-hooks.selftest.mjs as a consumer of jsonPrefix() and postText() only "(new cases)": today it does not import them. (evidence: compact-hooks.selftest.mjs:124,157,239)
5. Put the new test of step 12 in the lean-start area test file, or say why test/bootstrap-project.test.mjs (already 820 lines) gets it. (evidence: wc -l test/bootstrap-project.test.mjs; parent item 14a)
6. In step 11(c), write names+=(${LEAN_OFF_REPO_SKILLS[@]+"${LEAN_OFF_REPO_SKILLS[@]}"}), the same set -u form as the lines around it. (evidence: auto-pipeline.sh:542,551)
7. In step 7, say whether the short form (step-text room under 600) prints the plan header, and check that in the "Small room" test bullet.

ADD THESE EDGE CASES:
- An owner-marked open step with a large handoff file: the Handoff file line and a handoff start stay in the output.

Do not change anything the validation did not flag.
```

.plans/.validations/20261214-122554-compaction-restore-and-skill-list-validation-claude-6.md
