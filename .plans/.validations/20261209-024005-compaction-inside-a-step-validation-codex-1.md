## Plan validation (codex): 20261209-024005-compaction-inside-a-step.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Signature and side effect] The hook is told to write a Timeline entry with `addTimeline()`, but that function accepts report **text**, an array of lines, and a time; it returns text and does not write a file. The existing CLI reads the report and calls `writeAtomic()` on the result — `skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:122`, `skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:796` — following the plan will not record compactions — specify the read, transformation and atomic write, including error handling.
- [Recovery] The post-hook always tells the session to continue at the plan step after the last `Step` line, although the hook is registered for every session. Test, Verify, Document and Finish are separate phases, and skipped implementation steps can precede later completed steps — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:83`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:26` — compaction can redirect a later phase into implementation or skip an unfinished step — make recovery phase-aware and track completed and skipped steps without assuming a contiguous sequence; test compaction in later phases and after a skipped step.
- [Permissions] The new implementation skill command requires `node .claude/scripts/run-report.mjs timeline …`, but this checkout’s settings and run overlay have no allow rule for it — `.claude/settings.json:29`, `.claude/scripts/auto-pipeline.sh:311` — this plan explicitly defers upgrading this checkout’s `.claude/` copies, so its own pipeline can stop when it reaches the new command — provide an allowed execution path for this plan’s run and verify it against the actual launcher settings.
- [Verification permissions] The three `grep` commands in **How to verify** have no matching allow rule in the checked project settings or fixed run overlay — `.plans/20261209-024005-compaction-inside-a-step.md:147`, `.claude/settings.json:29`, `.claude/scripts/auto-pipeline.sh:311` — the headless run can stop at verification — replace them with permitted, failing checks or add the appropriate narrowly scoped rules.

### Non-blocking concerns

- [Unverified external behavior] The review cannot establish the Claude Code hook and compaction claims from repository files. The plan’s first step requires checking the official documentation; a real upgraded run is also needed to establish runtime behavior — `.plans/20261209-024005-compaction-inside-a-step.md:98`, `.plans/20261209-024005-compaction-inside-a-step.md:113`.
- [Paths] The hook command wraps paths in single quotes without specifying how to escape an apostrophe in a checkout path — `.plans/20261209-024005-compaction-inside-a-step.md:102` — define safe shell quoting and cover such a path.

### Edge cases the plan should address

- A compaction after implementation has finished, including during a manual end-of-run compaction — recovery must retain the active phase.
- A skipped plan step followed by a completed step — the last completed number must not imply all earlier steps are complete.
- A checkout path containing an apostrophe — the hook command must remain executable.
- A report write failure or overlapping report update — the compaction hook must not corrupt or silently overwrite report data.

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
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-024005-compaction-inside-a-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify how the pre-hook reads the report, calls addTimeline(text, lines, now), and atomically writes the returned text, with failure handling. addTimeline does not write the file. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:122 and :796)
2. Make post-compaction recovery phase-aware and track completed and skipped implementation steps without assuming that all steps before the last completed number are done. Add tests for compaction in later phases and after a skipped step. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:83; skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:26)
3. Provide an allowed execution path for the new run-report command in this plan’s own pipeline run, and verify it against the current launcher settings; the plan defers upgrading this checkout’s .claude copies. (evidence: .claude/settings.json:29; .claude/scripts/auto-pipeline.sh:311; .plans/20261209-024005-compaction-inside-a-step.md:79)
4. Replace the three grep verification commands with permitted checks that can fail, or add narrowly scoped allow rules for them. (evidence: .plans/20261209-024005-compaction-inside-a-step.md:147; .claude/settings.json:29; .claude/scripts/auto-pipeline.sh:311)

SHOULD FIX:
1. Define safe shell quoting for hook paths that contain an apostrophe and test it. (evidence: .plans/20261209-024005-compaction-inside-a-step.md:102)
2. Retain the documentation check and real upgraded-run check for the external hook and compaction behavior, which cannot be proved from repository files. (evidence: .plans/20261209-024005-compaction-inside-a-step.md:98 and :113)

ADD THESE EDGE CASES:
- Compaction after implementation, including manual end-of-run compaction.
- A skipped plan step followed by a completed step.
- A checkout path containing an apostrophe.
- A report write failure or overlapping report update.

Do not change anything the validation did not flag.
```