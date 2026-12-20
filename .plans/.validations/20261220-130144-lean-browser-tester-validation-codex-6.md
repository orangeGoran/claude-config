## Plan validation (codex): 20261220-130144-lean-browser-tester.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The agent is told to take `changeShot` pairs for every changed view, even when its brief specifies new-code-only mode. The fast lane requires one After shot and no Before shot. — `.plans/20261220-130144-lean-browser-tester.md:71`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-fast.md:18` — The instructions conflict in a fast run and can make the agent seek an old-code URL it was not given. Make screenshot requirements conditional on the caller’s compare mode.
- [Evidence] A finding can be fixed after the last round, but the plan does not refresh the affected change screenshots before Ship reuses them. — `.plans/20261220-130144-lean-browser-tester.md:62`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:207`; `skills/browser-usability-test/SKILL.md:173` — Ticket evidence can show the screen before the final fix as the current result. Specify how to refresh affected evidence after the fix while retaining the `fixed, not retested` status when no functional retest occurred.
- [Reporting] When round 2 cannot test, the plan puts `not retested (<reason>)` in the summary’s open points, but only specifies copying budget-related incomplete items into the pipeline report’s `## Open items`. — `.plans/20261220-130144-lean-browser-tester.md:76`; `.plans/20261220-130144-lean-browser-tester.md:77`; `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:49` — The decision sheet reads report open items, so a failed retest can be absent from the owner’s decision list. Carry each unperformed retest into the report and define how it reaches the PR, including when the decision-sheet module is off.
- [Test interpretation] The agent is told to “fix only the failing step” after reading `FAIL` lines. The helper also emits `FAIL` for an application assertion or interaction that exposes a real defect. — `.plans/20261220-130144-lean-browser-tester.md:71`; `skills/browser-usability-test/scripts/lib.mjs:607` — The instruction can cause the tester to alter a valid check instead of reporting the defect. Require it to distinguish a broken script from an application failure and preserve valid failing checks as findings.
- [Integration] The proposed write limit allows the report page but omits its version files. Updating a report moves its previous page into `.versions/` before writing the new page. — `.plans/20261220-130144-lean-browser-tester.md:73`; `scripts/page-versions.mjs:31`; `skills/browser-usability-test/scripts/compare.mjs:669` — The required second-round report update conflicts with the agent’s limits. Permit the report-version files created by `compare.mjs` and retain the other write boundaries.

### Non-blocking concerns

- [Verification] The planned tests check rendered phrases, so they cannot prove that the agent follows the intended behavior in a real browser run. — `.plans/20261220-130144-lean-browser-tester.md:90`; `.plans/20261220-130144-lean-browser-tester.md:100` — Add the integration cases above to the planned post-merge observations as well as the rendered-text checks.

### Edge cases the plan should address

- A fast run reaches its budget while it has only After shots: preserve that mode and report the remaining checks.
- A last-round fix changes a view shown in ticket evidence: refresh the picture without claiming the fix passed a retest.
- A round-2 setup failure leaves a previously fixed finding unverified: keep the reason visible through report, sheet, and PR.
- A `FAIL` line represents a real product defect rather than a faulty selector: retain the check and report the finding.
- Updating an existing report creates a `.versions/` file: allow the helper’s version write.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
1. Make the agent’s screenshot instructions conditional on the caller’s compare mode: fast runs need After shots only and no old-code URL. Add rendered checks for both modes. (evidence: .plans/20261220-130144-lean-browser-tester.md:71; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-fast.md:18)

2. Specify how affected change screenshots are refreshed after a fix made in the last round, before Ship uses them as ticket evidence. Keep the finding marked fixed, not retested unless a functional retest occurred. Add a check for this path. (evidence: .plans/20261220-130144-lean-browser-tester.md:62; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:207; skills/browser-usability-test/SKILL.md:173)

3. Carry each retest that could not run in round 2 into the pipeline report’s Open items and define how it reaches the owner in the sheet and PR, including with the decision-sheet module off. Add checks for that propagation. (evidence: .plans/20261220-130144-lean-browser-tester.md:76; .plans/20261220-130144-lean-browser-tester.md:77; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:49)

4. Tell the agent to distinguish a faulty click script from a valid check that exposes an application defect. Preserve and report the latter as a finding rather than changing the check to pass. Add a rendered check for this rule. (evidence: .plans/20261220-130144-lean-browser-tester.md:71; skills/browser-usability-test/scripts/lib.mjs:607)

5. Permit the report-version files that compare.mjs creates when it updates an existing report, while retaining the other write boundaries. Add a rendered check for the exception. (evidence: .plans/20261220-130144-lean-browser-tester.md:73; scripts/page-versions.mjs:31; skills/browser-usability-test/scripts/compare.mjs:669)

SHOULD FIX:
1. Include the integration cases above in the observations of the three post-merge runs, because the planned tests check rendered text only. (evidence: .plans/20261220-130144-lean-browser-tester.md:90; .plans/20261220-130144-lean-browser-tester.md:100)

ADD THESE EDGE CASES:
- A fast run reaches its budget with After shots only.
- A last-round fix changes a view used in ticket evidence.
- Round 2 cannot retest a previously fixed finding.
- A FAIL line identifies a product defect rather than a faulty script.
- A report update creates a .versions/ file.

Do not change anything the validation did not flag.
```