## Plan validation (codex): 20261217-234828-plan-lanes-app-roots.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Workflow] Steps 1 and 2 require the headless run to edit files under `.claude/`, but the pipeline explicitly prohibits those edits. The cited earlier plan does not override the current rule. — [.plans/20261217-234828-plan-lanes-app-roots.md:66](/Users/gorantubic/Workspace/claude-config/.plans/20261217-234828-plan-lanes-app-roots.md:66), [.claude/skills/skill-auto-pipeline/SKILL.md:28](/Users/gorantubic/Workspace/claude-config/.claude/skills/skill-auto-pipeline/SKILL.md:28) — Mark both steps “owner, by hand” and define how the required edits reach the run before the dependent tests and worker-page launch.
- [Verification] `node .claude/scripts/plan-lanes.mjs --json` has no matching headless allow rule, and printing JSON does not itself fail when the worker plan remains excluded. — [.plans/20261217-234828-plan-lanes-app-roots.md:99](/Users/gorantubic/Workspace/claude-config/.plans/20261217-234828-plan-lanes-app-roots.md:99), [.claude/settings.json:33](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:33), [.claude/scripts/auto-pipeline.sh:82](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:82), [.claude/scripts/plan-lanes.mjs:723](/Users/gorantubic/Workspace/claude-config/.claude/scripts/plan-lanes.mjs:723) — Replace it with an allowed, failure-producing check, or arrange the required allow rule and an explicit assertion. State how to handle the worker plan being absent.

### Non-blocking concerns

- [Discrepancy] The plan says two plans sharing one newly recognized file share a lane. The implementation reports one or two shared hard files as a minor overlap; it joins lanes only above two. — [.plans/20261217-234828-plan-lanes-app-roots.md:62](/Users/gorantubic/Workspace/claude-config/.plans/20261217-234828-plan-lanes-app-roots.md:62), [.claude/scripts/plan-lanes.mjs:609](/Users/gorantubic/Workspace/claude-config/.claude/scripts/plan-lanes.mjs:609) — Correct the stated behavior.
- [Reference consistency] The planned bootstrap order places `apps/ab-test/` after `apps/plans-mac/`, while the existing Layout table places it before `apps/plans-mac/`; the added worker row would also precede `apps/plans-mac/`. A later render therefore produces a different table order. — [.plans/20261217-234828-plan-lanes-app-roots.md:66](/Users/gorantubic/Workspace/claude-config/.plans/20261217-234828-plan-lanes-app-roots.md:66), [AGENTS.md:29](/Users/gorantubic/Workspace/claude-config/AGENTS.md:29), [skills/bootstrap-project/scripts/render.mjs:897](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/scripts/render.mjs:897) — Align the table and answers order.
- [Verification] Step 1’s `node -e` JSON check also has no listed headless allow rule. — [.plans/20261217-234828-plan-lanes-app-roots.md:66](/Users/gorantubic/Workspace/claude-config/.plans/20261217-234828-plan-lanes-app-roots.md:66), [.claude/settings.json:33](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:33) — Use an allowed validation path or assign this check to the owner with the manual edit.

### Edge cases the plan should address

- A tracked file under either new root should count as hard as well as a new file — the regression test currently exercises only the new-file resolution path.
- A plan sharing one, two, or three hard files under the new roots should retain the existing minor-versus-hard overlap threshold.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-234828-plan-lanes-app-roots.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Mark the edits to .claude/bootstrap.json and .claude/scripts/plan-lanes.mjs “owner, by hand”, and define how those edits reach the run before dependent tests and the worker-page launch. The headless pipeline cannot edit .claude/ files. (evidence: .plans/20261217-234828-plan-lanes-app-roots.md:66, .claude/skills/skill-auto-pipeline/SKILL.md:28)
2. Replace the plan-lanes --json verification with an allowed check that fails when the required placement or unresolved-name assertion fails, or arrange its allow rule and an explicit assertion. Specify what happens if the worker plan is absent. (evidence: .plans/20261217-234828-plan-lanes-app-roots.md:99, .claude/settings.json:33, .claude/scripts/auto-pipeline.sh:82, .claude/scripts/plan-lanes.mjs:723)

SHOULD FIX:
1. Correct the claim that one shared file puts plans in the same lane: one or two shared hard files are minor overlaps, and more than two join lanes. (evidence: .plans/20261217-234828-plan-lanes-app-roots.md:62, .claude/scripts/plan-lanes.mjs:609)
2. Align the AGENTS.md Layout row order with layout.folders so a later render preserves it. (evidence: .plans/20261217-234828-plan-lanes-app-roots.md:66, AGENTS.md:29, skills/bootstrap-project/scripts/render.mjs:897)
3. Assign the node -e JSON check to the owner with the manual edit, or replace it with an allowed validation path. (evidence: .plans/20261217-234828-plan-lanes-app-roots.md:66, .claude/settings.json:33)

ADD THESE EDGE CASES:
- A tracked file under each new root counts as hard.
- One, two and three shared hard files under the new roots preserve the existing minor-versus-hard overlap threshold.

Do not change anything the validation did not flag.
```