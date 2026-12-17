## Plan validation (codex): 20261217-090858-stacked-pr-final-base.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] Interactive ship has contradictory instructions for the parent marker. The plan asks an interactive stacked ship to add the paragraph, but also keeps the Step 5 condition that includes it only when a run report has a `Stacked on` line. Interactive use has no report — [plan:28](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:28), [plan:98](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:98), [skill-5-ship:240](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:240) — the body can omit the only parent marker available to the guard, allowing a child merge before its parent. Make the interactive condition and source of both values explicit, and test the rendered instruction.
- [Data safety] The guard can lose its last parent marker during a normal ship retry. The watcher removes `Stacked on` from the report after the parent merges, while Step 5 omits the paragraph when that line is absent and Step 6 replaces the body of an existing PR — [watcher-stack.mjs:204](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher-stack.mjs:204), [skill-5-ship:240](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:240), [skill-5-ship:406](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:406). If the base update has not succeeded, a retry can erase the body marker and bypass the planned merge-commit check. Preserve a durable parent marker across report rewriting and PR body regeneration, and test this sequence.

### Non-blocking concerns

- None.

### Edge cases the plan should address

- An interactive stacked ship without a run report — the guard needs a parent marker in the generated body.
- A ship retry after the watcher rewrites the report but before the child contains the parent’s merge commit — body regeneration must not remove the guard’s last parent marker.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-090858-stacked-pr-final-base.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the interactive stacked-ship instructions explicitly include the parent paragraph without a run report, specify where its branch and PR number come from, and test the rendered instructions. The current report-only condition conflicts with the interactive instruction, leaving the guard without a marker. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:28, .plans/20261217-090858-stacked-pr-final-base.md:98, skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:240)
2. Preserve a durable parent marker across the watcher’s report rewrite and a subsequent ship retry that regenerates an existing PR body. Add a test proving the merge remains held until the child contains the parent’s merge commit after that sequence. The watcher removes the report line, and the current ship instructions can then omit the paragraph while replacing the PR body. (evidence: apps/dashboard/features/watcher/watcher-stack.mjs:204, skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:240, skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:406)

SHOULD FIX:
None.

ADD THESE EDGE CASES:
- An interactive stacked ship with no run report.
- A ship retry after the watcher rewrites the report but before the child contains the parent’s merge commit.

Do not change anything the validation did not flag.
```