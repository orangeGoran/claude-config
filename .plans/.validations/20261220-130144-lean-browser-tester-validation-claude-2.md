**Validation round:** 2

## Plan validation: 20261220-130144-lean-browser-tester.md

**Verdict:** APPROVE WITH CHANGES

All 15 round 1 fixes landed in the plan (F1 to F15 of the round 1 log), and none of them broke another part. Every path, heading, test name and quoted template sentence was checked against the source. One gap remains: the "not tested" items have no round 2 when round 1 left no open finding.

### Blocking issues

- [Edge cases / wrong data] When round 1 leaves no finding inside the plan open but the tester stopped at its budget, nothing starts round 2, and nothing reports the untested items. — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:164` ("Repeat the browser test on the changed screens until no finding inside the plan is open, at most 3 rounds"); plan Step 3 changes only the numbers and adds "Items that the tester listed as not tested (its budget) go into the next round's brief; items still not tested after round 2 go to the summary". — The loop condition stays "no finding inside the plan is open". With 0 open findings after round 1, there is no next round, so no brief gets the untested items. The "after round 2" sentence and the `incomplete: <k> items not tested` line do not apply either, so the summary can show a complete browser test while routes or widths were never tested. This breaks the plan's own promise in Step 4 ("an incomplete browser test is visible in the PR and is never reported as passed"). — Change the item 5 condition to "until no finding inside the plan is open and no item is listed as not tested, at most 2 rounds". Make the open-point and `incomplete:` rule apply to "items still not tested after the last round". Add a check for the new text to the Step 2.5 test, for example "and no item is listed as not tested".

### Non-blocking concerns

- [Edge cases] The rule for a round 2 that cannot test is unclear. — Plan Step 3: "when it still cannot test, stop with `BLOCKED — browser test (<reason>)` ... A round 2 that could not test keeps the results and findings of round 1." — The two sentences do not say if a round 2 that still fails after the second try ends the run as BLOCKED, or ends Step 2.5 with the round 1 results. A run that already fixed and tested in round 1 should probably not be BLOCKED. — Say which one, for example: "In round 2, when the try once more still cannot test, do not stop: keep the round 1 results and findings, and list the retest items as open points with the reason `not retested (<reason>)`."
- [Scope of the brief] The plan replaces "the plan's Browser test section" in the brief, but the Step 2.5 sentence "the URL of the old code (@@APP_URL@@) and of the new code from item 2" stays (`skill-3-test/SKILL.md:151`). A fast run (`phase-fast.md:18`, new code only) still gets both URLs. The agent's Input says "the app URLs that the compare mode needs" — Change the brief sentence to "the URLs that the compare mode needs (the old code on @@APP_URL@@ and the new code from item 2, or only the new code)".
- [Tests] The Tests section says "the kept sentences of step 2" but does not name `` `model: "sonnet"` `` there. The Breaking changes section says it stays (in the fallback sentence) — Name `` `model: "sonnet"` `` in the Step 2.5 test list, so that the fallback keeps Sonnet.
- [Edge cases] The finish rerun (`templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:136`, "one round only") and the PR follow-ups (`skill-5-ship/follow-ups.md:10`, "the findings follow this step, not the table or items 4 and 5") have no next round. Items that the tester lists as not tested are lost there — The plan does not need to change those files. Add one line to Breaking changes: in those callers, "not tested" items go to the "Needs you" item or the Open line.
- [Skill conflict] The global skill says "Long runs (e.g. 20+ AI questions) go in the background (`run_in_background`)" (`skills/browser-usability-test/SKILL.md:108`), and the agent says "Run each script in the foreground". The agent text wins inside the agent, and the plan gives the reason (F9). — Optional: let the agent say "this overrides the skill's background rule", so the Sonnet tester does not choose between the two texts.
- [Measurement] The plan does not run the Lane line "full (R1 size: 5 files, limit 4)" (`node .claude/scripts/lane-check.mjs plan <plan>`) here. Affected files lists 5 template or test files plus `changelog.d/`, so the count agrees with the line. Not verified by a run.

### Edge cases the plan should address

- Round 1 with 0 findings and a budget stop — round 2 must still run for the untested items (blocking item above).
- Round 2 still blocked after the second try — the run must say whether it is BLOCKED or keeps the round 1 results.
- Finish rerun or PR follow-up with a budget stop — there is no next round. The untested items must be visible.
- Fast run with the new code only — the brief must not give an old-code URL that the compare mode does not use.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (test `the lean reviewer renders` at `test/bootstrap-project.test.mjs:710`; Step 2.5 test at `test/bootstrap-project-pr-body.test.mjs:544`; Step 2.5 at `skill-3-test/SKILL.md:121-166`; "after 3 rounds" at `phase-implement-test.md:15`; `references/report.md`, `compare.mjs`, `cleanup.mjs`, `run.mjs` present; `items.json` has `notTested` (`browser-usability-test/SKILL.md:138`))
- [x] Reference implementation mirrored, deviations justified (`lean-reviewer.md` shape; Bash, Write and Edit tools and model sonnet are explained)
- [x] Breaking changes for changed symbols listed (consumer search done: "Sonnet subagent" only in the Step 2.5 test; "3 rounds" only in `skill-3-test` and `phase-implement-test`; `SKILL.md:104` "At most 3 rounds" is the AI output check, not Step 2.5)
- [x] Wiring & registration matches the code (core `dot-claude/agents/` renders to `.claude/agents/`, as `lean-reviewer.md` and `plan-validator.md`)
- [x] Scope stays inside the goal; no open decision is taken silently (no `maxTurns`, matching owner decision 1B; replay and diff facts left to plans 2 and 3)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no file below `apps/dashboard/`)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (`skills/browser-usability-test/` unchanged)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (no doc describes the round count; grep of `docs/` and `references/` found none)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38` and `RUN_EXTRA_ALLOW` of `auto-pipeline.sh:82`; the new checks fail on the old template: it has "at most 3 rounds", no `subagent_type: "browser-tester"` and no agent file)

```
Update the plan at .plans/20261220-130144-lean-browser-tester.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 3, change the Step 2.5 item 5 loop condition so that untested items also start round 2: "until no finding inside the plan is open and no item is listed as not tested, at most 2 rounds". Make the open-point rule (`not tested (budget)`) and the `incomplete: <k> items not tested` line apply to "items still not tested after the last round". Add a check for the new condition text to the Step 2.5 test in the Tests section. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:164 — the loop stops when no finding is open, so a budget stop with 0 findings never gets a round 2 and is never reported as incomplete)

SHOULD FIX:
1. In Step 3, say what a round 2 does when the second try still cannot test: keep the round 1 results and findings and list the retest items as open points (for example `not retested (<reason>)`), or stop as BLOCKED. Pick one and test the sentence. (evidence: plan Step 3, two sentences that disagree)
2. In Step 2, change the brief's URL sentence to "the URLs that the compare mode needs (the old code on @@APP_URL@@ and the new code from item 2, or only the new code)". (evidence: skill-3-test/SKILL.md:151; phase-fast.md:18 tests the new code only)
3. In the Tests section, name `model: "sonnet"` in the list of kept Step 2.5 checks. (evidence: test/bootstrap-project-pr-body.test.mjs:551)
4. In Breaking changes, add: in the finish rerun (one round) and the PR follow-ups, the tester's "not tested" items go to the "Needs you" item or the Open line. (evidence: templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:136; skill-5-ship/follow-ups.md:10)

ADD THESE EDGE CASES:
- Round 1 with 0 findings and a budget stop: round 2 runs for the untested items.
- Round 2 still blocked after the second try: the result is stated.
- Finish rerun or PR follow-up with a budget stop: the untested items are visible.
- Fast run with the new code only: the brief gives only the new-code URL.

Do not change anything the validation did not flag.
```
