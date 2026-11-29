## Plan validation (codex): 20261129-085801-hands-off-decision-policy.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Logic] The proposed `checkParams()` checks access `pol.po` and `pol.backend` when `p.policy` is absent. The first guard skips the remaining checks only for a defined invalid value, so an existing project without `policy` would throw instead of rendering. The plan makes `policy` optional and explicitly tests its absence. — [.plans/20261129-085801-hands-off-decision-policy.md:131](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:131) — Default an absent `policy` to an empty object before accessing its fields, while still rejecting invalid defined values.

- [Integration] The sheet is instructed to classify a required browser test that did not run or tickets without pictures as unticked Needs you items, while the plan leaves `skill-5-ship` unchanged. Its browser-test gate stops without opening or updating a PR for those cases, so the owner cannot receive the promised red PR and sheet. — [.plans/20261129-085801-hands-off-decision-policy.md:280](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:280); [skill-5-ship/SKILL.md:294](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:294) — Reconcile the policy with the existing gate and the parent’s requirement to retain it; specify the actual stopped-run outcome if the gate remains.

- [Integration] The plan tells the sheet to read every ticket with `gh issue view <n>`, but ticket headers can identify another repository. A bare number reads the current repository and can compare the plan with the wrong issue, missing or inventing a contradiction. — [.plans/20261129-085801-hands-off-decision-policy.md:206](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:206); [docs/plans-dashboard.md](/Users/gorantubic/Workspace/claude-config/docs/plans-dashboard.md) — Preserve the repository qualifier when reading cross-repository tickets and define a safe outcome when a ticket cannot be read.

### Non-blocking concerns

- [Verification] The proposed tests check rendered instructions as text; they do not verify that an actual pipeline applies the policy, preserves an untick, or produces the intended sheet. The plan acknowledges this limitation. — [.plans/20261129-085801-hands-off-decision-policy.md:335](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:335) — Keep the first-run checks as an explicit open item.

### Edge cases the plan should address

- A missing or unreadable ticket, including an inaccessible cross-repository ticket, must not silently count as agreement with the plan.
- A required browser test or ticket picture is missing: state whether the run stops at the existing ship gate and where the owner sees the reason.
- An absent `policy` object must render successfully with the documented defaults.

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
Update the plan at .plans/20261129-085801-hands-off-decision-policy.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Default an absent policy object to an empty object before accessing its fields, while rejecting invalid defined values. Preserve the test that renders without policy. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:131)
2. Reconcile the missing-browser-test and missing-picture Needs you cases with the existing ship gate and the parent plan’s requirement to retain that gate. Specify the actual stopped-run outcome if the gate remains; do not promise a red PR for a case that prevents a PR. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:280; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:294; .plans/20261127-233245-hands-off-pipeline-parent.md:125)
3. Preserve the repository qualifier when reading each cross-repository ticket, and define a safe outcome when a ticket cannot be read. Add coverage for qualified tickets and read failures. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:206; docs/plans-dashboard.md, “Groups and the checklist”)

SHOULD FIX:
1. Retain the first-run checks as an explicit open item because rendered-text tests do not prove actual policy application, untick preservation, or sheet content. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:335)

ADD THESE EDGE CASES:
- A missing or unreadable ticket, including an inaccessible cross-repository ticket, must not silently count as agreement with the plan.
- A required browser test or ticket picture is missing: state whether the existing ship gate stops the run and where the owner sees the reason.
- An absent policy object renders successfully with the documented defaults.

Do not change anything the validation did not flag.
```