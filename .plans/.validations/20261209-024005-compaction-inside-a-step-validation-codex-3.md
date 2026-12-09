## Plan validation (codex): 20261209-024005-compaction-inside-a-step.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Report integrity] The hooks append their supposedly Timeline lines to the end of the report, but `## Finish` can follow `## Timeline`. Those lines then land in the wrong section and can be missed by Timeline readers. The existing report writer inserts lines inside the Timeline section. — [plan:106](/Users/gorantubic/Workspace/claude-config/.plans/20261209-024005-compaction-inside-a-step.md:106), [run-report.mjs:119](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:119), [run-report.mjs:142](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:142) — Define a section-aware write protocol and test a report with `## Finish` after `## Timeline`.

- [Concurrency] Appending avoids the hook itself rewriting the report, but it does not prevent an existing `run-report.mjs` operation from reading the old file, then replacing it with an atomic rename after the hook appends. That loses the hook line. The planned prefix test does not exercise this race. — [plan:106](/Users/gorantubic/Workspace/claude-config/.plans/20261209-024005-compaction-inside-a-step.md:106), [plan:149](/Users/gorantubic/Workspace/claude-config/.plans/20261209-024005-compaction-inside-a-step.md:149), [run-report.mjs:764](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:764), [run-report.mjs:794](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:794) — Specify coordination shared by report writers and a test that forces the conflicting write order.

### Non-blocking concerns

- [Verification] The real Claude Code hook behavior and session identity are deferred to the first upgraded run; the fake harness cannot establish them. — [plan:147](/Users/gorantubic/Workspace/claude-config/.plans/20261209-024005-compaction-inside-a-step.md:147) — Keep that check open until a real run provides the stated evidence.

### Edge cases the plan should address

- A compaction after `## Finish` exists — its hook events must remain in `## Timeline`.
- A hook write between another writer’s report read and rename — neither writer’s update may be lost.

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
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-024005-compaction-inside-a-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the end-of-file hook append with a section-aware protocol that writes hook events inside ## Timeline even when ## Finish follows it. Add a test with both sections. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:119 and :142; plan line 106)
2. Specify coordination shared by the hook and the existing report writers so an atomic report rewrite cannot discard a concurrent hook event. Add a test that forces the hook write between the other writer's read and rename and verifies both updates survive. Update affected files, wiring and tests for that protocol. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:764 and :794; plan lines 106 and 149)

SHOULD FIX:
1. Keep the real Claude Code hook and session-identity check open until an upgraded run supplies its evidence; the fake harness cannot verify it. (evidence: plan line 147)

ADD THESE EDGE CASES:
- A compaction after ## Finish exists.
- A hook write between another report writer's read and atomic rename.

Do not change anything the validation did not flag.
```