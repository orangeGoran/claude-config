## Plan validation (codex): 20261214-122554-compaction-restore-and-skill-list.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Parsing] The proposed fence rule closes a block at any line beginning with a sufficiently long fence, even when text follows it. A line such as `~~~javascript` inside a tilde-fenced block is content, not a closing fence. The parser can then treat a subsequent example heading or numbered line as a real plan section or step. Because the restore tells the session to use the extracted step and ranges, it can direct the run to the wrong work — [.plans/20261214-122554-compaction-restore-and-skill-list.md:96](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:96), [skill-2-implement/SKILL.md:30](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:30). Require a valid closing fence with only trailing whitespace, and test a fence-like content line followed by a fake heading and step.

### Non-blocking concerns

- [Continuation] The plan deliberately treats every skipped step as handled, even if its owner or policy answer later makes it actionable. The printed “next open plan step” can therefore differ from the step the continuation rule says to do first; Step lines can also be omitted from the output budget — [.plans/20261214-122554-compaction-restore-and-skill-list.md:34](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:34), [compact-hooks.mjs:68](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:68), [compact-hooks.mjs:155](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:155). Consider falling back to the existing restore when a skipped step could need reconsideration, and test that case.
- [Verification] Whether Claude Code hides the eight names and follows the range instructions is **not verified** by this reading-only review. The owner measurement described in the plan is needed to verify those behaviors — [.plans/20261214-122554-compaction-restore-and-skill-list.md:147](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:147).

### Edge cases the plan should address

- A fenced block contains a fence-like line with trailing text, followed by a fake `##` heading or numbered step — it must remain inside the block.
- A steps section repeats a step number — the planned first-match rule can omit later work. Fall back to the existing restore when the numbering is ambiguous.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261214-122554-compaction-restore-and-skill-list.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require a closing code fence to contain only the matching fence and trailing whitespace. Add a test with a fence-like content line such as ~~~javascript, followed by a fake heading and numbered step, inside a tilde-fenced block. The fake lines must not enter the index or steps. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:96; skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:30)

SHOULD FIX:
1. Avoid presenting a later step as the next open step when a skipped step may have become actionable after an owner or policy answer. Consider falling back to the existing restore and add a test, including the case where Step lines exceed the display budget. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:34; skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:68; skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:155)

ADD THESE EDGE CASES:
- A fenced block contains a fence-like line with trailing text, then a fake section heading and numbered step.
- A steps section repeats a step number: use the existing restore when numbering is ambiguous. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:96)

Do not change anything the validation did not flag.
```