## Plan validation (codex): 20261208-162824-fresh-session-every-step.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Suite-mark ownership] Step 9 inserts the suite-cut and result handling immediately before “Then run ‘Test (full)’”, but the existing Final run calls `suite-mark.mjs start` before that point. The session would therefore start a mark before the launcher starts another, and a re-entry handling a failed suite would start another mark before applying the Flaky rule. That breaks the plan’s stated ownership and can record a flaky pass against a snapshot taken after the failed suite. Move both branches ahead of the existing `start` call, and run that call only on the ordinary in-session path. — [plan:132](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162824-fresh-session-every-step.md:132), [skill-auto-pipeline/SKILL.md:129](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:129)

- [Interrupted suite / stale result] The plan records `head` in the result but accepts a failed result solely from its exit code and Timeline ordering. A user can resume after the launcher or session stops and the worktree changes; the new session can then apply the old failure and Flaky rule to a different tree. Require proof that the result belongs to the current suite cut and unchanged tree, including uncommitted changes in verify and commit modes; otherwise run the suite again. Add a test for a changed tree and an interrupted resume. — [plan:47](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162824-fresh-session-every-step.md:47), [plan:133](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162824-fresh-session-every-step.md:133), [skill-auto-pipeline/SKILL.md:72](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:72)

- [Parent plan] The measurement omits the parent’s required `--top` output and side-by-side step tables and lists. Add those requirements to the measurement so the result can trace savings and costs to individual reads and commands. — [parent plan:73](/Users/gorantubic/Workspace/claude-config/.plans/20261208-161147-pipeline-diet-3-parent.md:73), [plan:147](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162824-fresh-session-every-step.md:147)

### Non-blocking concerns

- [Exit codes] The plan treats every exit code from 3 upward as a test failure, but `check-slot.mjs` also returns signal-derived codes and 127 when the shell cannot start. Specify how infrastructure failures are distinguished or handled without treating them as ordinary test failures. — [plan:47](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162824-fresh-session-every-step.md:47), [check-slot.mjs:26](/Users/gorantubic/Workspace/claude-config/.claude/scripts/check-slot.mjs:26)

### Edge cases the plan should address

- A launcher or session stops after a failed suite, and tracked or untracked files change before resume — the old result must not validate the new tree.
- The suite process is terminated by a signal or its shell cannot start — the result must retain an accurate failure reason.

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
Update the plan at .plans/20261208-162824-fresh-session-every-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Place the suite-result and suite-cut branches before the existing Final run's suite-mark start call, and execute that call only for an ordinary in-session suite. Preserve the launcher's snapshot for the failed-suite Flaky rule. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:129; .plans/20261208-162824-fresh-session-every-step.md:132)
2. Require a failed suite result to match the current suite cut and unchanged tree, including uncommitted changes, before using it. Otherwise rerun the suite. Add tests for an interrupted resume and a changed tree. (evidence: .plans/20261208-162824-fresh-session-every-step.md:47; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:72)
3. Make the measurement use run-usage.mjs --top for each run and show each run's step table and --top list side by side, as the parent requires. (evidence: .plans/20261208-161147-pipeline-diet-3-parent.md:73; .plans/20261208-162824-fresh-session-every-step.md:147)

SHOULD FIX:
1. Specify how to handle signal-derived exit codes and shell-start failures without assuming every exit code of 3 or higher is an ordinary test failure. (evidence: .claude/scripts/check-slot.mjs:26; .plans/20261208-162824-fresh-session-every-step.md:47)

ADD THESE EDGE CASES:
- A launcher or session stops after a failed suite, and tracked or untracked files change before resume.
- The suite process is terminated by a signal or its shell cannot start.

Do not change anything the validation did not flag.
```