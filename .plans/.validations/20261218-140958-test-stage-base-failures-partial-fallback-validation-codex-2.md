## Plan validation (codex): 20261218-140958-test-stage-base-failures-partial-fallback.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Failure classification] The plan keeps a base-failure result when neither run yields test names, and does not address the inverse case where the branch yields no names but the base does. `sortFailures()` treats both as a base failure without comparing causes; `failingTests()` recognizes only Node-style failure markers. A branch startup error and an unrelated base failure can therefore make a gate pass as “not from this change.” — `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:441`, `skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:499`, `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:106` — Require comparable evidence of the same failure, or keep the result open; add tests for both missing-name combinations and wrapper failures.

- [Resume and evidence] The partial fallback checks whether **this session** changed another file, then says a resumed session may use the same Codex result again. A first Claude session can edit production code or a helper and stop; the resumed session can see no new edit of its own and reuse Codex evidence from before that change. The existing resume rules explicitly allow uncommitted work to survive a stopped session. — `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:118`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:82` — Persist or otherwise establish the tree state associated with the Codex run, compare it across resumes, and run the scoped gate whenever an unpermitted change cannot be ruled out.

- [Integration shape] The plan adds an exception to Step 3’s count check, but leaves Step 3 item 2a saying that any non-infrastructure failure keeps the gate failed, and item 4 and its red flags reject earlier-run evidence. Those instructions conflict with both a sorted gate passing and partial fallback trusting the Codex run. — `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:117`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:173`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:175` — Add explicit, narrowly scoped exceptions throughout the evidence gate and its red flags, and test the rendered instructions for consistency.

### Non-blocking concerns

- [Documentation] The proposed dashboard text says the scoped gate reruns only after a change to a file that is not a test file. The plan also requires it after changes to another existing test file or a test helper. — `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:118`, `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:124` — Describe the same conditions in both places.

### Edge cases the plan should address

- A branch rerun and base rerun fail for different reasons, with no recognizable test names on one or both sides — neither failure proves the other is a base failure.
- Claude edits a code file or helper, stops, and resumes before the evidence gate — the resumed session must not reuse stale Codex evidence.
- A sorted scoped run has raw failures, or a partial fallback reuses Codex evidence — the rendered skill must give one consistent gate decision.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-140958-test-stage-base-failures-partial-fallback.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require comparable evidence that the branch and base have the same failure before classifying it as a base failure. Keep the failure open when either side lacks sufficient evidence, including wrapper failures. Add tests for branch names missing, base names missing, both missing, and different failure causes. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:441, skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:499, .plans/20261218-140958-test-stage-base-failures-partial-fallback.md:106)

2. Preserve or establish the tree state associated with the Codex run and compare against it across Claude sessions and resumes. Run the scoped gate when a code, helper, or other disallowed change occurred since that state, or when that cannot be ruled out. Add a stopped-and-resumed session case. (evidence: .plans/20261218-140958-test-stage-base-failures-partial-fallback.md:118, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:82)

3. Update all conflicting evidence-gate instructions, including Step 3 item 2a, item 4, and the red flags, with narrow exceptions for sorted failures and valid Codex evidence in partial fallback. Add rendered-skill checks for the consistent instructions. (evidence: .plans/20261218-140958-test-stage-base-failures-partial-fallback.md:117, skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:173, skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:175)

SHOULD FIX:
1. Make the dashboard documentation state the same scoped-gate rerun conditions as the partial fallback, including changes to another existing test file or a test helper. (evidence: .plans/20261218-140958-test-stage-base-failures-partial-fallback.md:118, .plans/20261218-140958-test-stage-base-failures-partial-fallback.md:124)

ADD THESE EDGE CASES:
- Branch and base reruns fail for different reasons, with no recognizable test names on one or both sides.
- Claude edits a code file or helper, stops, and resumes before the evidence gate.
- A sorted scoped run has raw failures, or a partial fallback reuses Codex evidence, and all rendered gate instructions agree on the result.

Do not change anything the validation did not flag.
```