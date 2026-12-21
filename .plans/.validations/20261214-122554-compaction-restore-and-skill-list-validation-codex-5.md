## Plan validation (codex): 20261214-122554-compaction-restore-and-skill-list.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Workflow] The owner-work note tells the session to write a step as `done` when its automatic part is finished, without requiring the scoped test to pass or directing it to preserve the outstanding owner work in Open items — [.plans/20261214-122554-compaction-restore-and-skill-list.md:97](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:97); [skill-2-implement/SKILL.md:34](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:34); [skill-auto-pipeline/SKILL.md:49](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:49) — A compaction during a mixed step can lead to a premature `done` line, and the next restore treats that step as handled. Owner work can also be lost from the handoff. Require the normal unit-test and scoped-run loop before `done`, and require outstanding owner work to be recorded in Open items.

### Non-blocking concerns

- [Continuation] The restore supplies only one step, while `PLAN_RULE` says to read another range only when “this step” needs it — [.plans/20261214-122554-compaction-restore-and-skill-list.md:98](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:98); [skill-2-implement/SKILL.md:30](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:30). Explicitly tell the session to read each subsequent step before implementing it.
- [Phase detection] The absence of `## Implementation` and a handoff line also holds during the pipeline’s own preflight — [.plans/20261214-122554-compaction-restore-and-skill-list.md:94](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:94); [skill-auto-pipeline/SKILL.md:65](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:65). Clarify that preflight compaction must continue preflight, and test that case.
- [Verification] Whether Claude Code hides the eight names and follows the range instructions is **not verified** by this reading-only review. The plan’s owner measurement is needed to prove those behaviors — [.plans/20261214-122554-compaction-restore-and-skill-list.md:144](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:144).

### Edge cases the plan should address

- A restored step or Hard rules section spans more than 200 lines in a plan over 800 lines — the big-file hook refuses that range; instruct the session to read it in smaller ranges. [big-file-guard.mjs:35](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/big-file-guard.mjs:35)
- Compaction occurs after a mixed owner/automatic step changes code but before its scoped test passes — the step must remain unfinished and the owner work must remain visible.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261214-122554-compaction-restore-and-skill-list.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the owner-work restore note so that a mixed step is marked done only after its automatic work and required unit tests and scoped run pass. Require the outstanding owner work to be recorded in Open items; keep a wholly owner-only step skipped. Add tests for compaction before the scoped run passes and for retaining the owner work. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:97; skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:34; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:49)

SHOULD FIX:
1. Tell the restored session to read each subsequent plan step before implementing it, after finishing the step supplied by the hook. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:98; skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:30)
2. Clarify and test that a compaction during pipeline preflight continues preflight rather than treating the supplied plan step as the current phase. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:94; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:65)

ADD THESE EDGE CASES:
- A step or Hard rules section exceeds 200 lines in a plan over 800 lines: read it in ranges allowed by the big-file hook. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/big-file-guard.mjs:35)
- Compaction occurs after a mixed owner/automatic step changes code but before its scoped test passes: do not mark it done or lose its owner work. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:34)

Do not change anything the validation did not flag.
```