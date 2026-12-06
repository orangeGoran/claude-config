## Plan validation (codex): 20261205-220702-smart-re-runs.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The new ship paragraph conflicts with the existing instruction to run the suite after any merge that brought commits. The plan adds the paragraph but does not change that instruction — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:139`, `.plans/20261205-220702-smart-re-runs.md:118` — a run receives opposing instructions about whether to skip end-to-end tests. Update the existing paragraph and define one decision flow for both merge outcomes.
- [Upgrade] Once `suite-mark.mjs` has a CONFIG block, later upgrades preserve its existing block, including `E2E_PATHS`, even if `pipeline.e2ePaths` changes in the answers — `skills/bootstrap-project/scripts/render.mjs:1230`, `skills/bootstrap-project/scripts/render.mjs:1273` — a project can continue using an obsolete coverage list and skip a suite it intended to run. Define how answer changes reach this setting, document any explicit reset required, and test an upgrade after the answer changes.
- [Resume] The plan saves the both-sides and conflict lists only in Step 2’s normal merge branches, but preflight also resumes an existing merge directly at its commit item — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:28`, `.plans/20261205-220702-smart-re-runs.md:116` — resumed merges can reach the new scoped-test step without the required list. Specify how to reconstruct and retain both lists on that path, including files resolved before the resume, and test the rendered instructions.

### Non-blocking concerns

- [Verification] The planned post-merge observation requires a `covers e2e` Timeline line, but the specified verify flow writes a Timeline line only when `covers` exits 0 — `.plans/20261205-220702-smart-re-runs.md:115`, `.plans/20261205-220702-smart-re-runs.md:175` — record the result for exits 1 and 2 as well, or revise the observation criterion.
- [References] The historical run reports cited as evidence are gitignored local artifacts; their availability and contents are not verified here. Retain independently available evidence or identify where a reviewer can read it — `.plans/20261205-220702-smart-re-runs.md:15`.

### Edge cases the plan should address

- A merge stopped after some conflicts were staged, then resumed — the scoped-test list must include files resolved before and after the interruption.
- An existing project changes or removes its coverage patterns after its first upgrade — the effective script configuration must match the intended policy.
- `covers e2e` exits 1 or 2 during the post-merge observation — the evidence should show which decision occurred.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261205-220702-smart-re-runs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update the existing ship reuse paragraph as well as adding the new merge paragraph, so there is one consistent decision flow for end-to-end tests after both merge outcomes. The current paragraph says a merge that brought commits runs the suite. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:139; .plans/20261205-220702-smart-re-runs.md:118)
2. Define how a changed or removed pipeline.e2ePaths answer reaches an existing suite-mark CONFIG block, document any required reset, and add an upgrade test for changing the answer. Existing upgrades preserve the current CONFIG block. (evidence: skills/bootstrap-project/scripts/render.mjs:1230; skills/bootstrap-project/scripts/render.mjs:1273)
3. Specify how a resumed in-progress merge reconstructs and retains the both-sides and conflict lists, including files staged before the interruption, and test that path in the rendered instructions. Preflight can resume directly at the merge commit item. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:28; .plans/20261205-220702-smart-re-runs.md:116)

SHOULD FIX:
1. Record covers results for exits 1 and 2, or revise the post-merge observation so it does not require a Timeline line the instructions do not promise. (evidence: .plans/20261205-220702-smart-re-runs.md:115; .plans/20261205-220702-smart-re-runs.md:175)
2. Make the historical evidence independently available or identify where reviewers can read the gitignored run reports. (evidence: .plans/20261205-220702-smart-re-runs.md:15)

ADD THESE EDGE CASES:
- A merge resumes after some conflicts were already staged.
- An existing project changes or removes its coverage patterns after its first upgrade.
- covers exits 1 or 2 during the post-merge observation.

Do not change anything the validation did not flag.
```