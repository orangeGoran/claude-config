## Plan validation (codex): 20261217-090858-stacked-pr-final-base.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The guard returns no hold for a fork head or missing repository fields, then allows the merge to proceed — `.plans/20261217-090858-stacked-pr-final-base.md:107`, `apps/dashboard/AGENTS.md:49`, `apps/dashboard/features/pr/routes.mjs:322` — this violates the rule that a merge must check that the head belongs to the project repository. Refuse the merge when the repository check fails or cannot be verified, and update the affected fake GitHub responses and tests.

- [Merge order] Interactive stacked shipping creates the PR on the final base but does not require the Stacked on paragraph; that paragraph is currently written only when a report has a Stacked on line — `.plans/20261217-090858-stacked-pr-final-base.md:28`, `.plans/20261217-090858-stacked-pr-final-base.md:93`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:240` — with no report or paragraph, the guard permits the child to merge before its parent. Specify how interactive shipping obtains and records the parent, and test that its PR is held.

- [Merge order] The guard always prefers a report’s parent number over a different parent number in the current PR body — `.plans/20261217-090858-stacked-pr-final-base.md:108` — a stale report from a previous run can point to an already merged PR while the current PR names an open parent, allowing the child merge. Validate that the report belongs to the current PR or fail closed on conflicting markers, and add a test for that conflict.

### Non-blocking concerns

- [Verification] The rendered skill tests establish the instructions for PR creation, but do not prove a real stacked PR is created on the intended base — `.plans/20261217-090858-stacked-pr-final-base.md:145` — retain the stated first-run check as an open verification item.

### Edge cases the plan should address

- A fork PR or a PR with missing head-repository data — the merge must be refused.
- An interactive stacked PR with no run report — its parent must still be recorded and checked.
- A report and PR body that identify different parents — neither marker should silently override the other.
- A reused slug with a stale report — the guard must associate its evidence with the current PR.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-090858-stacked-pr-final-base.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Refuse a merge when the PR head is from a fork or its repository identity cannot be verified; update the affected fake GitHub responses and add tests for both cases. The current plan permits the merge in these cases. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:107, apps/dashboard/AGENTS.md:49, apps/dashboard/features/pr/routes.mjs:322)
2. Specify how interactive stacked shipping obtains and records the parent without a run report, and test that its final-base PR is held until that parent merges. The current Summary instruction adds the marker only when a report has a Stacked on line. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:28, .plans/20261217-090858-stacked-pr-final-base.md:93, skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:240)
3. Validate that a report belongs to the current PR or fail closed when its parent marker conflicts with the PR body; add a test with a stale report naming a merged parent and a body naming an open parent. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:108)

SHOULD FIX:
1. Keep the first real stacked run after upgrade as an open verification item, because the rendered-text tests do not prove the actual GitHub PR base. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:145)

ADD THESE EDGE CASES:
- A fork PR or a PR with missing head-repository data.
- An interactive stacked PR with no run report.
- A report and PR body that identify different parents.
- A reused slug with a stale report.

Do not change anything the validation did not flag.
```