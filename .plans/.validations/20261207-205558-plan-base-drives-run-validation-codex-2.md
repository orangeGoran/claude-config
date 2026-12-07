## Plan validation (codex): 20261207-205558-plan-base-drives-run.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The shipped lookup records a plan as shipped when its done file exists on *any* known base, without checking that the base is the plan’s run base. Step 6 changes the refs used by that loop but leaves this lookup behavior intact. A done file on `main` can therefore mark a sprint run shipped before it lands on `sprint/<name>`, or vice versa. — [plan-lanes.mjs:390](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:390), [plan-lanes.mjs:398](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:398) — Scope each done-file result to the corresponding slug’s `baseOf(slug)` and test both cross-base cases.
- [Old reports] Step 6 overrides the plan header only when a report contains a valid Base value. For an old report with no Base line, `planBase[slug]` therefore retains the current plan header, contrary to D4’s required fallback to `BASE_BRANCH`. A later header edit can change the reported base and shipped state of an old run. — [plan:19](/Users/gorantubic/Workspace/claude-config/.plans/20261207-205558-plan-base-drives-run.md:19), [plan:85](/Users/gorantubic/Workspace/claude-config/.plans/20261207-205558-plan-base-drives-run.md:85), [plan-lanes.mjs:318](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:318) — Explicitly assign `BASE` for an existing report with no Base line and add a regression test with a different plan header.

### Non-blocking concerns

- [Verification] The plan changes the Codex review and test-review bases, but `/skill-4-verify` also invokes `/code-review` without a base argument. The repository does not contain that skill at the searched project paths, so its comparison base was not verified. — [skill-4-verify/SKILL.md:92](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:92) — Verify the installed skill’s base selection during implementation and pass the run base if it supports or requires one.

### Edge cases the plan should address

- A done file exists on a different base from the run — it must not mark the run shipped.
- An old report has no Base line and its plan header later names a sprint branch — the report must retain the repo base.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-205558-plan-base-drives-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the plan-lanes shipped lookup so a done file marks a slug shipped only when it exists on that slug’s run base; add tests for done files present only on a different base in both directions. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:390 and :398)
2. Specify that an existing old report without a Base line overrides the plan header with BASE, and test an old report whose plan header later names a sprint branch. (evidence: .plans/20261207-205558-plan-base-drives-run.md:19 and :85; skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:318)

SHOULD FIX:
1. Verify how the installed /code-review skill selects its comparison base and propagate the run base if needed; the project invocation currently passes no base. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:92)

ADD THESE EDGE CASES:
- A done file exists on a different base from the run.
- An old report has no Base line and its plan header later names a sprint branch.

Do not change anything the validation did not flag.
```