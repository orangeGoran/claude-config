## Plan validation (codex): 20261129-085801-hands-off-decision-policy.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Policy precedence] The first-match table puts `choice nobody planned` before `product choice`. An unplanned UI or product choice can match both rows and be classified as a convention, so the PO question and open action are lost — `.plans/20261129-085801-hands-off-decision-policy.md:37`, `.plans/20261129-085801-hands-off-decision-policy.md:180` — Define precedence or mutually exclusive conditions that route unplanned product choices to `product choice`, and cover the overlap in the examples and tests.
- [Owner decisions] The policy can take option A for any matching Implement question, including an open decision in a parent plan or external specification. The current pipeline explicitly identifies those as significant decisions that it must not guess — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:40`, `.plans/20261129-085801-hands-off-decision-policy.md:283` — Preserve an explicit owner-decision guard before applying the policy and add a case for a parent plan’s open question.
- [Rebuild safety] The plan reads both the old `--out` file and the open PR body but does not say which wins when they disagree. The file can still contain the original tick after the owner unticks the PR body, so a rebuild may erase the owner’s “no” — `.plans/20261129-085801-hands-off-decision-policy.md:44`, `.plans/20261129-085801-hands-off-decision-policy.md:190` — Make the open PR body authoritative when present, define fallback behavior, and cover conflicting copies.
- [Incomplete decision collection] The proposed sheet collects diff changes, Timeline choices, findings and plan bullets, but does not explicitly collect ticket-versus-plan contradictions or oscillating review loops, even though both are owner-only kinds. They may never reach the table — `.plans/20261129-085801-hands-off-decision-policy.md:22`, `.plans/20261129-085801-hands-off-decision-policy.md:209` — Name the ticket and review-history sources and require both cases to be collected and shown as Needs you.
- [Policy execution] The proposed `decided in the plan` row says to do what the plan says, but the generic Implement branch always takes the question’s option A. A question whose plan specifies a different answer can therefore execute the wrong choice — `.plans/20261129-085801-hands-off-decision-policy.md:175`, `.plans/20261129-085801-hands-off-decision-policy.md:283` — Treat this row separately: use the plan’s stated decision and do not substitute option A.
- [Validation] The reject test for a status without a board expects a board error, but it removes `git.tickets` without also removing the example’s backend repo or specifying whether a policy board is removed. More broadly, the plan’s object checks do not stop after an invalid `policy.backend` before accessing `be` properties — `.plans/20261129-085801-hands-off-decision-policy.md:123`, `.plans/20261129-085801-hands-off-decision-policy.md:307` — Specify isolated invalid fixtures and short-circuit invalid nested objects before inspecting their fields; test null and array inputs.

### Non-blocking concerns

- [Release documentation] The workflow is left unchanged, but its comments still describe every box as a question only a person can answer — `skills/bootstrap-project/templates/modules/decision-sheet/dot-github/workflows/decision-sheet.yml:4` — Update the comments while keeping the workflow logic unchanged.
- [Verification] The claimed post-merge prerequisite state and behavior of a real headless run cannot be verified by reading the present checkout. The plan identifies a later live run as evidence — `.plans/20261129-085801-hands-off-decision-policy.md:24`, `.plans/20261129-085801-hands-off-decision-policy.md:323` — Recheck the merged prerequisite templates before implementation and retain the first-run check.

### Edge cases the plan should address

- A missing policy file during a run — define how questions remain blocked and how the failure is reported; the proposed instruction currently only says to skip policy application.
- A policy item changes its action text after the owner unticks it — exact text matching can lose the objection; define how to preserve or surface it.
- A question matches both a risky Needs you kind and an otherwise approved plan choice — specify how the run distinguishes a named decision from an unplanned risky detail.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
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
1. Define precedence or mutually exclusive conditions so an unplanned UI or product choice routes to `product choice`, with its PO action, rather than `choice nobody planned`. Add an overlap case. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:37 and .plans/20261129-085801-hands-off-decision-policy.md:180)
2. Preserve an explicit guard for owner decisions open in a parent plan or external specification before applying option A. Add a parent-plan open-question case. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:40 and .plans/20261129-085801-hands-off-decision-policy.md:283)
3. Make the open PR body authoritative over a stale `--out` file when preserving owner unticks; define fallback behavior and test conflicting copies. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:44 and .plans/20261129-085801-hands-off-decision-policy.md:190)
4. Name the ticket and review-history sources and require ticket-versus-plan contradictions and oscillating loops to be collected as Needs you items. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:22 and .plans/20261129-085801-hands-off-decision-policy.md:209)
5. Handle `decided in the plan` separately from generic option-A execution: apply the plan's stated decision rather than substituting option A. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:175 and .plans/20261129-085801-hands-off-decision-policy.md:283)
6. Specify isolated invalid policy fixtures and short-circuit invalid nested objects before inspecting their fields. Cover null and array inputs, and make the no-board fixture explicit. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:123 and .plans/20261129-085801-hands-off-decision-policy.md:307)

SHOULD FIX:
1. Update the workflow comments to describe both policy notes and owner questions, while retaining its check logic. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-github/workflows/decision-sheet.yml:4)
2. Recheck the prerequisite templates after the listed plans merge, and retain the first real-run verification. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:24 and .plans/20261129-085801-hands-off-decision-policy.md:323)

ADD THESE EDGE CASES:
- Define blocking and reporting when the policy file is missing.
- Preserve or surface an owner objection when the item's action text changes after an untick.
- Distinguish a plan's named choice from an unplanned risky detail that also matches a Needs you kind.

Do not change anything the validation did not flag.
```