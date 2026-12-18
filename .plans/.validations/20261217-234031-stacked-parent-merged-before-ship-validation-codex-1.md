## Plan validation (codex): 20261217-234031-stacked-parent-merged-before-ship.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The switched final base is used by preflight before the plan fetches it. Preflight reads `origin/<base>` for the commit list and changelog diff; that ref can be missing or stale in a stacked worktree. The proposed fetch happens later, in the merge command. This can stop Ship or give it incorrect preflight facts. — [ship.mjs:142](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/ship.mjs:142), [skill-5-ship/SKILL.md:30](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:30) — Fetch and validate the final base before preflight, and test a missing or stale local final-base ref.
- [Concurrency] The resume fallback writes the report at the existing failed-fetch check, before the launcher checks whether a session or chain is already running. A refused resume can therefore change the Base and Timeline while the live run is using or writing that report. — [auto-pipeline.sh:1550](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1550), [auto-pipeline.sh:1558](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1558) — Perform the switch only after the live-run guards pass, with a test that a refused resume leaves the report unchanged.
- [Retries and data integrity] The proposed switch writes the Base and then calls `timeline()`, which performs a second report write. If the second write fails, the command exits 2 after changing the Base; its retry sees a non-stacked Base and cannot add the missing Timeline line. This also contradicts the plan’s promise that exit 2 writes nothing. — [plan:106](/Users/gorantubic/Workspace/claude-config/.plans/20261217-234031-stacked-parent-merged-before-ship.md:106), [ship.mjs:105](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/ship.mjs:105) — Construct both changes in memory and make one atomic write, with a failure and retry test.

### Non-blocking concerns

- [Validation] The proposed stacked-base and final-base checks differ from the launcher’s existing validation: `stack_problem()` also rejects `.lock` and the run’s own slug, while `report_base_problem()` requires a valid run base. — [plan:105](/Users/gorantubic/Workspace/claude-config/.plans/20261217-234031-stacked-parent-merged-before-ship.md:105), [auto-pipeline.sh:196](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:196) — Align the checks or explain and test the difference.
- [Verification limit] The plan builds on PR #373 and waits for its merge. Its final merged contents and the behavior of a real GitHub branch deletion were not verified in this read-only review. Recheck the integration after the prerequisite merges.

### Edge cases the plan should address

- The final-base ref is absent locally or is older than the parent’s squash merge when Ship switches.
- A resume is requested while the original session or chain is still active.
- The report write fails during the switch, followed by a retry.
- GitHub returns valid JSON with an unrecognized or missing PR state.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-234031-stacked-parent-merged-before-ship.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fetch and validate the switched final base before Ship preflight reads origin/<base>, and test absent and stale local refs. Preflight reads that ref before the merge command fetches it. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/ship.mjs:142; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:30)
2. Move the resume switch after the live-session and chain guards, and test that a refused resume leaves the report unchanged. The proposed fallback currently runs before those guards. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1550,1558)
3. Build the Base and Timeline changes in memory and write them atomically once; test a write failure and retry. Two writes can leave the Base changed without the Timeline even though the command exits 2. (evidence: .plans/20261217-234031-stacked-parent-merged-before-ship.md:106; skills/bootstrap-project/templates/core/dot-claude/scripts/ship.mjs:105)

SHOULD FIX:
1. Align the new stacked-base and final-base validation with the launcher’s existing rules, or explain and test the differences. (evidence: .plans/20261217-234031-stacked-parent-merged-before-ship.md:105; skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:196)
2. Recheck integration against the final merged contents of PR #373; the plan depends on that prerequisite. (evidence: .plans/20261217-234031-stacked-parent-merged-before-ship.md:6,29)

ADD THESE EDGE CASES:
- The final-base ref is absent locally or older than the parent’s squash merge.
- A resume is requested while the original session or chain is active.
- The report write fails during the switch and the command is retried.
- GitHub returns valid JSON with an unrecognized or missing PR state.

Do not change anything the validation did not flag.
```