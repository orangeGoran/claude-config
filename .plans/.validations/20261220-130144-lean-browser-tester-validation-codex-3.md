## Plan validation (codex): 20261220-130144-lean-browser-tester.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The plan classifies every budget omission as an in-plan finding, but Step 2.5 tells the caller to fix every in-plan finding. The decision policy also sends open browser findings to Finish for a code fix. An untested check has no known defect to fix, so the run can make an unnecessary code change or misreport the omission as fixed. — `.plans/20261220-130144-lean-browser-tester.md:65`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:155`, `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/decision-policy.md:26` — Give untested checks their own handling through Step 2.5, the decision sheet, and Finish; resolve them only by running the check or retaining an explicit open item.

- [Reporting] The plan says an incomplete test is never reported as passed, but the decision sheet marks the browser test ✅ for ticketed projects when every ticket has pictures and evidence links. Ship derives its Checks line from those sheet lines. A budget stop after taking pictures can therefore produce a passing check while routes or widths remain untested. — `.plans/20261220-130144-lean-browser-tester.md:70`, `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:225`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:317` — Update the sheet and PR reporting rules to carry an incomplete result for both ticketed and ticketless projects, including after Finish rebuilds the body.

- [Fallback] The general-purpose fallback receives the same brief, but the budget, reporting rules, and restricted retest scope are specified in the new agent file, not in that brief. When the agent type is missing, the fallback therefore has no instruction to apply those rules. — `.plans/20261220-130144-lean-browser-tester.md:63`, `.plans/20261220-130144-lean-browser-tester.md:65`, `.plans/20261220-130144-lean-browser-tester.md:68` — Include the agent’s operational instructions in the fallback prompt or specify another way for the fallback to obtain them, and test that handoff.

- [Report state] The plan says an omission stays open until it is tested, but does not say how round 2 updates both the synthetic finding and `notTested`. `compare.mjs` renders these independently, and an item without a `result` remains open; setting `fixed` would instead describe a code fix that did not occur. A completed check can consequently remain open or be reported incorrectly. — `.plans/20261220-130144-lean-browser-tester.md:65`, `skills/browser-usability-test/scripts/compare.mjs:40`, `skills/browser-usability-test/scripts/compare.mjs:75` — Define the transition for a check that passes or finds a real defect, including the report page and counts, and cover it in the plan’s tests.

### Non-blocking concerns

- [Evidence] The plan prioritizes change pictures before testing, while the caller can subsequently fix a screen. Ship uses the pictures already taken; the browser skill requires retaking an after picture when the code changed. Specify how the final evidence is refreshed after a fix, including a fix after the last round. — `skills/browser-usability-test/SKILL.md:173`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:209`.

- [Verification] The planned tests check rendered strings, so they cannot demonstrate that the caller, decision sheet, and Finish handle incomplete results consistently. Add assertions for the relevant rendered rules in both ticket configurations and the Finish path. — `.plans/20261220-130144-lean-browser-tester.md:79`, `test/bootstrap-project-finish.test.mjs:98`.

- [Not verified] The claimed token saving and defect retention cannot be established by this read-only review. The three post-merge runs in the plan can provide the intended measurement. — `.plans/20261220-130144-lean-browser-tester.md:89`.

### Edge cases the plan should address

- A budget omission is tested in round 2 and passes, fails, or remains untested: the report page, open findings, and counts must agree.
- A ticketed project has all required pictures but stops before completing its checks: the PR check must show the incomplete test.
- The named agent is unavailable: the fallback must receive the budget and incomplete-result rules.
- A screen changes after its evidence pictures were taken: the final pictures must reflect the code being shipped.
- The one-round Finish rerun reaches its budget: preserve the untested checks as explicit Needs you items without treating them as code defects.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-130144-lean-browser-tester.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Give budget omissions their own handling through Step 2.5, the decision sheet, and Finish. Do not send an untested check through the rule that fixes in-plan code defects; resolve it only by running the check or keeping an explicit open item. (evidence: .plans/20261220-130144-lean-browser-tester.md:65; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:155; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/decision-policy.md:26)
2. Update the decision-sheet and PR reporting rules so an incomplete browser test is not marked passed for either ticketed or ticketless projects, including after Finish rebuilds the PR body. Add the affected files and tests to the plan. (evidence: .plans/20261220-130144-lean-browser-tester.md:70; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:225; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:317)
3. Specify how the general-purpose fallback receives the browser-tester agent’s operational instructions, including its budget, incomplete-result rules, and retest scope. Add a test of that handoff. (evidence: .plans/20261220-130144-lean-browser-tester.md:63; .plans/20261220-130144-lean-browser-tester.md:65; .plans/20261220-130144-lean-browser-tester.md:68)
4. Define how a previously untested check that passes or finds a defect updates the report item, notTested list, report page, and counts without describing a test as a code fix. Add tests for these transitions. (evidence: .plans/20261220-130144-lean-browser-tester.md:65; skills/browser-usability-test/scripts/compare.mjs:40; skills/browser-usability-test/scripts/compare.mjs:75)

SHOULD FIX:
1. Specify how evidence pictures are refreshed after a screen fix, including a fix after the last round. (evidence: skills/browser-usability-test/SKILL.md:173; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:209)
2. Extend the rendered-rule tests to cover incomplete results in ticketed and ticketless projects and the Finish path. (evidence: .plans/20261220-130144-lean-browser-tester.md:79; test/bootstrap-project-finish.test.mjs:98)

ADD THESE EDGE CASES:
- A round-1 omission passes, fails, or remains untested in round 2; report state and counts agree.
- All ticket pictures exist, but the test stopped before completing its checks.
- The named agent is missing and the general-purpose fallback runs.
- A fix changes a screen after its evidence pictures were taken.
- The one-round Finish rerun reaches its budget and retains the omissions as Needs you items.

Do not change anything the validation did not flag.
```