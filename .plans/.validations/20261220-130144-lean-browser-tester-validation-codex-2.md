## Plan validation (codex): 20261220-130144-lean-browser-tester.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Scope] The new brief replaces the plan’s Browser test section with routes, siblings, widths and compare mode, but omits its detailed checks and “Same in every place” table. The tester cannot reliably perform or enumerate those checks. — `.plans/20261220-130144-lean-browser-tester.md:63`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:149` — Pass the applicable test instructions and table as well as the caller’s scope overrides; cover this in the rendered-template test.
- [Control flow] Untested items do not cause round 2 to start: the existing loop repeats while an in-scope finding is open, and the plan leaves that condition in place. A budget-limited first round with no finding can therefore end without testing or reporting the remaining scope as incomplete. Finish also allows only one round, while the proposed incomplete-result rule applies after round 2. — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:164`, `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:136` — Define continuation and incomplete reporting for every final round, including Finish and PR follow-ups.
- [Reporting] The proposed summary and pipeline text do not update the decision sheet, whose browser-test status can be green based on ticket pictures or on having no open *finding*. An untested check is not necessarily a finding, so incomplete coverage can still appear passed. — `.plans/20261220-130144-lean-browser-tester.md:69`, `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:225` — Define how untested items reach the report, PR Findings and decision sheet, and make the sheet explicitly show incomplete coverage for projects both with and without tickets.
- [Integration] The plan says items untested after two rounds do not fail the run, but Ship requires an evidence comment with pictures for every ticket. If the budget expires before the required pictures are taken, Ship blocks the PR. — `.plans/20261220-130144-lean-browser-tester.md:70`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:378` — Reconcile the incomplete-test behavior with the existing evidence gate and state the result when required pictures are missing.
- [Edge case] A finding first discovered in round 2 can be fixed by item 4, but there is no next round to retest it. The plan does not say to retain it as unverified, so the report can imply that the fix passed. — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:155`, `.plans/20261220-130144-lean-browser-tester.md:69` — Specify how a final-round fix is recorded without claiming a successful retest.

### Non-blocking concerns

- [Reference implementation] The instruction to take no other screenshots needs to account for the existing smoke test and sibling comparison: smoke takes light and dark screenshots, and sibling comparison asks for side-by-side evidence. — `skills/browser-usability-test/SKILL.md:76`, `skills/browser-usability-test/SKILL.md:124`, `skills/browser-usability-test/scripts/smoke.mjs:61` — Clarify which required screenshots remain and which optional screenshots are removed.
- [Measurement] The baseline and transcript results are not verified in this read-only review; the parent says the raw data is outside the repo. — `.plans/20261220-130143-browser-test-diet-parent.md:13` — The planned three-run measurement can verify the new results against that baseline.

### Edge cases the plan should address

- Round 1 reaches the budget with no findings but with untested checks: start the next permitted round or report the remaining checks as incomplete.
- A one-round Finish rerun reaches the budget: preserve the untested scope in the updated PR evidence.
- A finding is first found and fixed in the final round: keep its retest status explicit.
- A required ticket picture is missing when the budget expires: make the Ship outcome explicit.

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
1. Pass the applicable detailed Browser test checks and “Same in every place” table to the tester, along with caller scope overrides, and add a rendered-template check for that handoff. (evidence: .plans/20261220-130144-lean-browser-tester.md:63; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:149)
2. Make untested items trigger the next permitted round even when there are no open findings. Define incomplete reporting when no further round is permitted, including the one-round Finish rerun and PR follow-ups. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:164; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:136; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/follow-ups.md:10)
3. Specify how untested items reach the run report, PR Findings and decision sheet, and make the decision sheet explicitly show incomplete coverage for projects with and without tickets. Add checks for both variants. (evidence: .plans/20261220-130144-lean-browser-tester.md:69; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:225)
4. Reconcile the claim that incomplete tests do not fail the run with Ship’s required ticket-picture gate. State the outcome when the budget expires before required pictures exist. (evidence: .plans/20261220-130144-lean-browser-tester.md:70; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:378)
5. Define the status of a finding first discovered and fixed in the final round, so an untested fix is not reported as successfully retested. Add a check for this case. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:155; .plans/20261220-130144-lean-browser-tester.md:69)

SHOULD FIX:
1. Clarify which screenshots required by smoke and sibling comparisons remain under the screenshot limit. (evidence: skills/browser-usability-test/SKILL.md:76; skills/browser-usability-test/SKILL.md:124; skills/browser-usability-test/scripts/smoke.mjs:61)
2. Keep the three-run measurement as the verification of the new results against the externally stored baseline. (evidence: .plans/20261220-130143-browser-test-diet-parent.md:13)

ADD THESE EDGE CASES:
- Round 1 has no findings but reaches the budget with checks untested.
- The one-round Finish rerun reaches the budget.
- A finding first discovered in the final round is fixed but cannot be retested.
- The budget expires before a ticket’s required evidence pictures exist.

Do not change anything the validation did not flag.
```