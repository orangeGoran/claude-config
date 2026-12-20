## Plan validation (codex): 20261220-130144-lean-browser-tester.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] Finish does not copy the rerun’s incomplete result into the report section that the decision sheet reads. Its one-round rerun has no such write instruction, while the sheet reads `## Browser test` from the pipeline report. The new Needs you rule can therefore see the old result and miss untested merged-tree screens — `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:136`, `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:56` — specify how Finish persists the latest result before rebuilding the sheet, including on resume.

- [Integration] The follow-up caller explicitly overrides Step 2.5 items 4 and 5, and its “cannot run” instruction covers a test that cannot run, not necessarily one that ran partially. The plan relies on item 5 and that sentence to put budget omissions on the Open line, so incomplete follow-up coverage can be lost — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/follow-ups.md:10`, `.plans/20261220-130144-lean-browser-tester.md:58` — add an explicit incomplete-result rule to the follow-up caller and test it.

- [Failure path] When round 2 cannot test, the plan preserves round 1 and marks retests open, but does not say to carry round 1’s untested items into the `incomplete` line. A round 1 with no findings but unfinished checks can consequently finish without the Needs you item — `.plans/20261220-130144-lean-browser-tester.md:72` — preserve and report all outstanding untested checks as well as the unperformed retests.

- [Integration] The decision sheet is optional, but the plan relies on its new rule to surface incomplete coverage. With that module off, Ship takes owner questions from the report’s open items; the plan only asks for an incomplete line under Browser test — `skills/bootstrap-project/scripts/render.mjs:473`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:292` — define how incomplete coverage becomes an owner-facing open item without the sheet and cover that rendering variant.

- [State handling] The loop waits for the entire `notTested` list to be empty, although the browser skill also uses that list for omissions unrelated to the budget, such as a skipped sibling comparison or unavailable theme. Those entries can trigger an unnecessary second round and be presented as budget omissions — `skills/browser-usability-test/SKILL.md:67`, `skills/browser-usability-test/SKILL.md:89`, `.plans/20261220-130144-lean-browser-tester.md:72` — distinguish outstanding required budget checks from other report limitations and define which ones drive the loop and count.

- [Fallback] The general-purpose fallback is exempt from the agent’s not-tested-list rules, but the caller’s new loop requires that list to be empty. A missing agent or a refused-command fallback has no defined list result, so the loop and incomplete reporting have no reliable input — `.plans/20261220-130144-lean-browser-tester.md:71`, `.plans/20261220-130144-lean-browser-tester.md:72` — define the fallback’s completion and outstanding-check contract, including a fallback in round 2.

- [Tests] The prescribed Step 2 replacement inserts the rendered app URL between “old code” and “only when”, while the prescribed test searches for the contiguous text `the URL of the old code only when`. The requested test fails against the requested wording — `.plans/20261220-130144-lean-browser-tester.md:71`, `.plans/20261220-130144-lean-browser-tester.md:84` — align the assertion with the rendered wording.

### Non-blocking concerns

- [Verification] Agent discovery in an upgraded project is not verified by reading. The rendered-file test proves the file exists, but an actual dispatch after upgrade would prove Claude Code finds and runs that agent — `.plans/20261220-130144-lean-browser-tester.md:54`, `.plans/20261220-130144-lean-browser-tester.md:116`.

### Edge cases the plan should address

- A round 2 setup failure after round 1 found no defects but left budget-limited checks.
- A round 2 fallback after round 1 left checks or findings to retest.
- A Finish rerun that reaches its budget, including a resumed Finish run.
- A partially completed PR follow-up and a project with the decision-sheet module off.
- A report with both budget omissions and an unrelated, intentionally untested theme or sibling comparison.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-130144-lean-browser-tester.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify how Finish persists the latest rerun’s incomplete result in the pipeline report before rebuilding the decision sheet, including on resume. The sheet reads the report’s Browser test section, but the Finish rerun does not currently write that result there. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:136; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:56)
2. Add an explicit rule to the PR follow-up caller for placing partially completed browser-test checks on the Open line, and test it. The caller overrides Step 2.5 items 4 and 5; “cannot run” does not explicitly cover a partial run. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/follow-ups.md:10; .plans/20261220-130144-lean-browser-tester.md:58)
3. Preserve round 1’s outstanding untested checks when round 2 cannot test, and include them in the incomplete result alongside unperformed retests. (evidence: .plans/20261220-130144-lean-browser-tester.md:72)
4. Define how incomplete coverage becomes an owner-facing open item when the optional decision-sheet module is off, and test that rendered variant. (evidence: skills/bootstrap-project/scripts/render.mjs:473; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:292)
5. Distinguish outstanding required budget checks from other entries in items.json’s notTested list, and define which entries drive another round and the incomplete count. The browser skill also uses that list for other limitations. (evidence: skills/browser-usability-test/SKILL.md:67; skills/browser-usability-test/SKILL.md:89; .plans/20261220-130144-lean-browser-tester.md:72)
6. Define the general-purpose and refused-command fallbacks’ completion and outstanding-check contract, including a round 2 fallback. The fallback is exempt from the agent’s list rules but the caller requires an empty list. (evidence: .plans/20261220-130144-lean-browser-tester.md:71; .plans/20261220-130144-lean-browser-tester.md:72)
7. Align the Step 2.5 test assertion for the old-code URL with the prescribed rendered wording, which inserts the app URL before “only when”. (evidence: .plans/20261220-130144-lean-browser-tester.md:71; .plans/20261220-130144-lean-browser-tester.md:84)

SHOULD FIX:
1. Add an after-upgrade dispatch check for browser-tester; file rendering alone does not prove that Claude Code discovers the agent. (evidence: .plans/20261220-130144-lean-browser-tester.md:54; .plans/20261220-130144-lean-browser-tester.md:116)

ADD THESE EDGE CASES:
- Round 2 cannot start after round 1 found no defects but left budget-limited checks.
- Round 2 falls back after round 1 left checks or findings to retest.
- A Finish rerun reaches its budget, including after a resume.
- A PR follow-up completes only part of its browser test.
- The decision-sheet module is off.
- The report contains both budget omissions and an unrelated intentionally untested theme or sibling comparison.

Do not change anything the validation did not flag.
```