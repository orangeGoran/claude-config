## Plan validation (codex): 20261214-122554-compaction-restore-and-skill-list.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration shape] The proposed parser treats any `(owner, by hand)` marker on a step’s first line as making the entire step owner-only, and `openStep()` skips it. Existing plans use that marker for only part of a step: step 12 of the unit-suite plan asks the run to list open points in the PR body, then marks the bootstrap upgrade as owner work. After compaction, the proposed hook could direct the session past that unfinished automated work. — `.plans/20261214-122554-compaction-restore-and-skill-list.md:90`, `.plans/done/20261210-111919-unit-suite-covers.md:123`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:32` — Use a conservative rule that skips a step only when the marker unambiguously applies to the whole step; otherwise show the step or fall back to the existing restore rule. Add a test with an automated action and an incidental owner-only action on the same first line.

### Non-blocking concerns

- [Verification] The claimed Claude Code skill-hiding behavior and token savings cannot be verified by reading this repository. The plan’s harness constraints identify a real upgraded pipeline session and transcript inspection as the needed evidence. — `.plans/20261214-122554-compaction-restore-and-skill-list.md:138` — Record the outcome of that after-merge measurement as an open item.
- [Restore instruction] When a plan has no `## Hard rules` section, the proposed output says so but `PLAN_RULE` still instructs the session to read its range. — `.plans/20261214-122554-compaction-restore-and-skill-list.md:92` — Make the instruction conditional on the section being present.

### Edge cases the plan should address

- A step contains automated work followed by an owner-only action on the same first line — the hook must not skip the automated work.
- A plan has no `## Hard rules` section — the restore instructions should not request a nonexistent range.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261214-122554-compaction-restore-and-skill-list.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the by-hand classification and open-step selection to skip a step only when the marker unambiguously applies to the entire step. Otherwise show the step or fall back to the existing restore rule. Add a regression test for automated work followed by an owner-only action on the same first line. Existing plans use this shape, so the proposed rule could skip unfinished automated work after compaction. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:90; .plans/done/20261210-111919-unit-suite-covers.md:123; skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:32)

SHOULD FIX:
1. Record the real upgraded-run transcript inspection and skill-list measurement as an after-merge open item; repository tests cannot prove Claude Code hides the skills or that the session reads only ranges. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:138)
2. Make the instruction to read the Hard rules range conditional on that section being present. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:92)

ADD THESE EDGE CASES:
- A step contains automated work followed by an owner-only action on the same first line; do not skip the automated work.
- A plan has no ## Hard rules section; do not request a nonexistent range.

Do not change anything the validation did not flag.
```