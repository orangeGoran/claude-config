## Plan validation (codex): 20261210-102315-smaller-session-start.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Breaking changes] The plan moves `## Unit-suite runs` and item 7.5 out of the core but does not update the skills that explicitly read them there — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:159`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:138`, and `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:70` — test, ship and finish sessions will be directed to sections that no longer exist. Update every consumer to read the appropriate new file, including finish’s item 7.5 reference at `skill-6-finish/SKILL.md:101`, and test the rendered references.
- [Headless execution] Steps 1 and 16 require `wc -c` and `node skills/bootstrap-project/scripts/render.mjs <repo>`, but the checked-in run rules do not allow either command — `.plans/20261210-102315-smaller-session-start.md:137`, `.plans/20261210-102315-smaller-session-start.md:152`, `.claude/settings.json:4`, `.claude/scripts/auto-pipeline.sh:71` — the unattended run can stop before completing the measurements. Specify permitted measurement commands or add the appropriate narrowly scoped run permissions.

### Non-blocking concerns

- [Verification] The plan cannot prove from its proposed unit tests that name-based `skillOverrides` leaves a project skill enabled when a user-level skill has the same name — `.plans/20261210-102315-smaller-session-start.md:53` and `.plans/20261210-102315-smaller-session-start.md:180`. Add a collision case to the after-merge verification; an actual Claude Code session would prove the behavior.
- [Consistency] The decision says six read-on-demand files but lists seven — `.plans/20261210-102315-smaller-session-start.md:47`. Correct the count.

### Edge cases the plan should address

- A user-level skill has the same name as a required project skill — confirm that lean settings do not disable the project skill.
- A session enters finish and must retry item 7.5 or run a suite gate — ensure it reads the moved instructions directly.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-102315-smaller-session-start.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update every consumer of the moved pipeline instructions to read the new files, and add rendered-reference tests. Include the scoped gate in skill-3-test, the final run in skill-5-ship, and the suite gates and item 7.5 retry in skill-6-finish. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:159, skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:138, skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:70 and :101)
2. Make the before and after measurement commands executable in the headless run: specify already permitted commands or add narrowly scoped permissions for the commands used. (evidence: .plans/20261210-102315-smaller-session-start.md:137 and :152; .claude/settings.json:4; .claude/scripts/auto-pipeline.sh:71)

SHOULD FIX:
1. Add an after-merge check that a required project skill remains enabled when a user-level skill has the same name. (evidence: .plans/20261210-102315-smaller-session-start.md:53 and :180)
2. Correct the read-on-demand file count from six to seven. (evidence: .plans/20261210-102315-smaller-session-start.md:47)

ADD THESE EDGE CASES:
- A user-level skill has the same name as a required project skill.
- A finish session retries item 7.5 or runs a suite gate after the split.

Do not change anything the validation did not flag.
```