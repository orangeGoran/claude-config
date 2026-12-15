## Plan validation (codex): 20261214-122554-compaction-restore-and-skill-list.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Parsing] The proposed parser recognizes fences only when the line starts with three backticks. Repository plans also use indented fences, including fences nested in list items. A heading or numbered line inside one can therefore be treated as a real section or step, causing the restore hook to give the session the wrong work — [plan:89](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:89), [existing plan:18](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:18) — Handle Markdown fences with their permitted indentation and matching closing fence, and test nested fences containing apparent headings and steps.
- [Parsing] A by-hand marker counts only immediately after the step number, but existing plans put the marker on an indented continuation line. The hook can select an owner-only step as the next run step — [plan:89](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:89), [existing plan:132](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:132) — Recognize the repository’s owner-only step forms without treating incidental quotations as markers, and test both forms.

### Non-blocking concerns

- [Verification] The claimed effect of `skillOverrides` on the listed Claude Code skills and the savings measured from the private transcript were not verified within this review’s read-only limits — [plan:19](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:19), [plan:27](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:27) — Retain the planned after-upgrade transcript check.

### Edge cases the plan should address

- An indented or nested fenced block contains `## Steps` or a column-zero numbered line — those lines must not alter the section index or selected step.
- An owner-only marker appears at the start of an indented step continuation — the hook must skip that step while preserving ordinary quoted mentions.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261214-122554-compaction-restore-and-skill-list.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update planParts() to recognize Markdown fences with permitted indentation, including fences nested in list items, and match their closing fences. Add tests proving that apparent headings and numbered steps inside them are ignored. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:89; .plans/20261209-104406-lessons-from-run-signals.md:18)
2. Recognize owner-only markers at the start of an indented step continuation as well as directly after the step number, without treating incidental quotations as markers. Add tests for both forms. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:89; .plans/20261209-104406-lessons-from-run-signals.md:132)

SHOULD FIX:
1. Retain the after-upgrade transcript check: the effect of skillOverrides on the listed skills and the private-transcript savings were not verified in this review. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:19; .plans/20261214-122554-compaction-restore-and-skill-list.md:27)

ADD THESE EDGE CASES:
- An indented or nested fenced block contains an apparent section heading or numbered step.
- An owner-only marker starts an indented step continuation, while an ordinary quoted mention does not mark a step owner-only.

Do not change anything the validation did not flag.
```