## Plan validation (codex): 20261129-085801-hands-off-decision-policy.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Safety] A decision named in a step or Context is classified as `decided in the plan` before the `open decision` row. A plan can describe a parent’s unresolved decision without answering it, so the first-match rule can let the run choose a value that requires the owner or an external contract — [.plans/20261129-085801-hands-off-decision-policy.md:37](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:37), [.plans/20261129-085801-hands-off-decision-policy.md:178](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:178) — Require an explicit approved answer for `decided in the plan`, and give unresolved parent or contract decisions precedence.
- [Policy precedence] `choice nobody planned` matches **any other choice** where the plan is silent and comes before `no rule`. That overlaps the explicitly owner-required breaking changes, manual deploy steps, and new configuration keys, so those choices can be ticked automatically — [.plans/20261129-085801-hands-off-decision-policy.md:188](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:188) — Exclude the `no rule` cases from the generic row or put explicit owner-required cases before it, and add coverage for the overlaps.
- [Security] The new sheet instructions do not explicitly collect the report’s **Security: needs validation** block, although the existing verify skill puts missing security facts there and treats them as questions for a person — [.plans/20261129-085801-hands-off-decision-policy.md:202](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:202), [skill-4-verify/SKILL.md:202](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:202) — Explicitly collect that block and produce an unticked `access or security` item for each missing fact.
- [Integration] The plan relies on the sheet to carry owner-required items to the PR, but leaves the pipeline’s existing rule that a sheet failure without a changed file never blocks the run. A failed sheet can therefore leave a PR without the intended open box — [skill-auto-pipeline/SKILL.md:148](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:148), [.plans/20261129-085801-hands-off-decision-policy.md:42](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:42) — Define a blocking failure path when a required sheet cannot be built or verified, including on resume.

### Non-blocking concerns

- [Verification] Sorting and resume behavior are checked as rendered text only; a real headless run remains unverified until the post-merge trial — [.plans/20261129-085801-hands-off-decision-policy.md:333](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:333) — Keep that limitation visible in the run report.
- [Dependencies] The plan targets the state after its prerequisite chain merges. Its integration with that future merged state cannot be verified from the present checkout — [.plans/20261129-085801-hands-off-decision-policy.md:24](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085801-hands-off-decision-policy.md:24) — Recheck the cited template text and consumers after the prerequisites land.

### Edge cases the plan should address

- A parent decision is mentioned in the child plan but remains unanswered — mentioning it must not count as approval.
- A breaking change or deployment choice also matches the generic unplanned-choice row — it must remain unticked.
- A security finding needs a fact but appears only in the security validation block — it must reach the sheet.
- Sheet generation fails or a run resumes after that failure — the run must not ship without its required owner decisions.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-085801-hands-off-decision-policy.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require an explicit approved answer for `decided in the plan`, and give unresolved parent decisions and external contract values precedence over that row. Mentioning a decision in Context or a step must not count as answering it. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:37 and :178)
2. Exclude the owner-required `no rule` examples from `choice nobody planned`, or give explicit owner-required cases precedence, and add overlap coverage. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:188)
3. Collect the report's `Security: needs validation` block explicitly and make each missing security fact an unticked `access or security` item. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:202; skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:202)
4. Make failure to build or verify a required decision sheet block shipping, including on resume, so owner-required items cannot disappear with a failed sheet. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:148; .plans/20261129-085801-hands-off-decision-policy.md:42)

SHOULD FIX:
1. Keep the lack of a real headless sorting and resume test visible in the run report. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:333)
2. Recheck the cited template text and consumers after the prerequisite plans merge. (evidence: .plans/20261129-085801-hands-off-decision-policy.md:24)

ADD THESE EDGE CASES:
- A parent decision is mentioned in the child plan but remains unanswered.
- A breaking change or deployment choice also matches the generic unplanned-choice row.
- A security fact appears only in the security validation block.
- Sheet generation fails, or the run resumes after that failure.

Do not change anything the validation did not flag.
```