## Plan validation (codex): 20261209-024005-compaction-inside-a-step.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The hooks read and atomically replace the whole report while other writers can update it. An atomic rename does not merge concurrent writes, so a hook can erase a status, decision, step marker, or recovery line. The plan acknowledges the race but leaves it untested — [plan:106](/Users/gorantubic/Workspace/claude-config/.plans/20261209-024005-compaction-inside-a-step.md:106), [plan:147](/Users/gorantubic/Workspace/claude-config/.plans/20261209-024005-compaction-inside-a-step.md:147), [run-report.mjs:29](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:29). Define a safe coordination strategy that covers the existing report writers, or avoid whole-report writes from hooks, and test concurrent updates.
- [Recovery] The post-compaction instruction treats any recorded done step as finished and continues at the first step without a marker. A resume or policy decision can require revisiting a skipped step, while historical markers remain in the report; the instruction gives no rule for superseding them — [plan:106](/Users/gorantubic/Workspace/claude-config/.plans/20261209-024005-compaction-inside-a-step.md:106), [skill-auto-pipeline/SKILL.md:227](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:227). Define marker precedence and scope across resumes and policy-driven work, and test compaction during that work.

### Non-blocking concerns

- [Verification] Real Claude Code hook behavior, automatic compaction, and session ID continuity are **not verified** by this reading-only review or the proposed fake harness. The first upgraded run is intended to provide that evidence — [plan:118](/Users/gorantubic/Workspace/claude-config/.plans/20261209-024005-compaction-inside-a-step.md:118), [plan:145](/Users/gorantubic/Workspace/claude-config/.plans/20261209-024005-compaction-inside-a-step.md:145). Keep those checks visible as open items.
- [Output bounds] The plan caps restored Step lines at 40 and the whole output at 10,000 characters, while elsewhere promising every Step line — [plan:38](/Users/gorantubic/Workspace/claude-config/.plans/20261209-024005-compaction-inside-a-step.md:38), [plan:106](/Users/gorantubic/Workspace/claude-config/.plans/20261209-024005-compaction-inside-a-step.md:106). State how truncation is identified and how the session recovers the omitted markers.

### Edge cases the plan should address

- A compaction races with a report status or Timeline update — both changes must survive.
- A skipped step is later implemented by policy or on resume — old markers must not direct the session past active work.
- More than 40 step markers or long report content — the session needs an explicit way to recover omitted context.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-024005-compaction-inside-a-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define a safe coordination strategy covering hook and existing report writers, or avoid whole-report writes from hooks. Add a concurrent-update test that proves status and Timeline changes survive. Atomic rename alone does not merge writers (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:29; .plans/20261209-024005-compaction-inside-a-step.md:106,147).
2. Define marker scope and precedence across resumes and policy-driven work, including a skipped step that is subsequently implemented. Test compaction while that work is active so old markers cannot direct the session past it (evidence: .plans/20261209-024005-compaction-inside-a-step.md:106; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:227).

SHOULD FIX:
1. Keep the real Claude Code hook, compaction, and session-ID checks visible as open verification items; the fake harness cannot prove them (evidence: .plans/20261209-024005-compaction-inside-a-step.md:118,145).
2. State how truncation of Step lines or restored context is indicated and how the session recovers omitted markers (evidence: .plans/20261209-024005-compaction-inside-a-step.md:38,106).

ADD THESE EDGE CASES:
- A hook races with a report status or Timeline update.
- A skipped step is subsequently implemented by policy or on resume.
- More than 40 Step markers or long report content causes truncation.

Do not change anything the validation did not flag.
```