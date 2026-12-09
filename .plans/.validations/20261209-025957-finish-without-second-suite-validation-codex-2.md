## Plan validation (codex): 20261209-025957-finish-without-second-suite.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- None.

### Non-blocking concerns

- [Resume] The proposed direct re-entry requires done lines for Parts 1, 2 and 3, but a missing decision policy makes Parts 1 and 2 do nothing without requiring those lines. The re-entry therefore falls back to the ordinary resume path instead of going straight to Part 4. — `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:47`, `.plans/20261209-025957-finish-without-second-suite.md:93` — Define the no-policy case explicitly and add a rendered-text assertion.
- [Accuracy] The goal says finish runs the full suite at most once, but the plan preserves the separate `/test-review --fix` full-suite fallback. — `.plans/20261209-025957-finish-without-second-suite.md:10`, `.plans/20261209-025957-finish-without-second-suite.md:26` — Qualify the goal and release note to include that exception.
- [Accuracy] The plan says a chain has at most two suite cuts, while its breaking-changes section describes a resumed chain with verify, document and finish cuts. — `.plans/20261209-025957-finish-without-second-suite.md:30`, `.plans/20261209-025957-finish-without-second-suite.md:83` — Make the limit and contract text consistent with the three-phase case.

### Edge cases the plan should address

- A missing decision policy during finish suite re-entry — the direct Part 4 condition should account for Parts 1 and 2 being intentionally skipped.
- A failed or unusable finish suite result, including a failed mark or changed `HEAD` — confirm the existing fallback and failure budget apply to finish, not only to the ship reference path.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-025957-finish-without-second-suite.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Define direct Part 4 re-entry when the decision policy is missing and Parts 1 and 2 intentionally do nothing; add a rendered-text assertion for that case. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:47; .plans/20261209-025957-finish-without-second-suite.md:93)
2. Qualify the at-most-once goal and release note to account for the preserved test-review full-suite fallback. (evidence: .plans/20261209-025957-finish-without-second-suite.md:10; .plans/20261209-025957-finish-without-second-suite.md:26)
3. Make the claimed suite-cut limit and contract text consistent with the verify, document and finish case described for a resumed chain. (evidence: .plans/20261209-025957-finish-without-second-suite.md:30; .plans/20261209-025957-finish-without-second-suite.md:83)

ADD THESE EDGE CASES:
- Missing decision policy at finish suite re-entry.
- Failed or unusable finish suite result, including a failed mark or changed HEAD; confirm the fallback and failure budget.

Do not change anything the validation did not flag.
```