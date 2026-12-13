## Plan validation (codex): 20261213-123701-branch-suite-runner.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Restart recovery] The plan records `running` only after worktree setup and installation, although both can start long-lived child processes. If the dashboard restarts during either step, the replacement has no saved PID to recover and can start another job against the same worktree. The flaky-check child also needs its PID recorded. — [.plans/20261213-123701-branch-suite-runner.md:144](/Users/gorantubic/Workspace/claude-config/.plans/20261213-123701-branch-suite-runner.md:144) — Persist the job before the first child or worktree mutation, track each child phase, and test restart recovery during setup, install, the full run and the flaky check.
- [Stale data] A failed `ls-remote` keeps the last successful tip map, and the tick can then use that map to start a job. This can run an old tip or a deleted sprint branch and report its result as current. — [.plans/20261213-123701-branch-suite-runner.md:141](/Users/gorantubic/Workspace/claude-config/.plans/20261213-123701-branch-suite-runner.md:141); [apps/dashboard/AGENTS.md:37](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:37) — Keep cached tips for display, but mark a failed refresh unknown and prevent automatic starts until a fresh read succeeds; define a failure response for Run now.
- [Notifications] `noteChange` compares only adjacent results. A sequence `red → stopped → green` sends no recovery notification, while `red → stopped → red` sends a second red notification. That breaks the promised one notification per red/green transition. — [.plans/20261213-123701-branch-suite-runner.md:143](/Users/gorantubic/Workspace/claude-config/.plans/20261213-123701-branch-suite-runner.md:143) — Persist the last definitive red/green notification state across `stopped` and `skipped` results, and test both sequences.
- [Failure attribution] The plan passes only test files as the third argument to `normalizeFailed`; its fourth argument then defaults to that same list. A reported helper path that is a real repository file can consequently be matched by suffix to a different test file, causing the runner to rerun and classify the wrong file. — [skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:532](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:532) — Pass the complete tracked-file list as the fourth argument and add a test for a helper path that is a suffix of a test path.
- [Worktree ownership] A newly created worktree is not recorded as owned until the job ends. A restart or failure before that final write leaves an existing folder that the next run refuses because `last.worktree` does not name it. — [.plans/20261213-123701-branch-suite-runner.md:142](/Users/gorantubic/Workspace/claude-config/.plans/20261213-123701-branch-suite-runner.md:142); [.plans/20261213-123701-branch-suite-runner.md:144](/Users/gorantubic/Workspace/claude-config/.plans/20261213-123701-branch-suite-runner.md:144) — Persist an ownership claim safely when the worktree is created, and specify recovery when creation succeeds but the dashboard exits before the result is saved.

### Non-blocking concerns

- [Verification] The browser-test setup names environment variables but does not give the server command or a reproducible way to create and register the fixture. Add those instructions so the test can be repeated. — [.plans/20261213-123701-branch-suite-runner.md:223](/Users/gorantubic/Workspace/claude-config/.plans/20261213-123701-branch-suite-runner.md:223)

### Edge cases the plan should address

- A timeout or wrapper error with no test failure markers — distinguish infrastructure failure from a reproducible test failure.
- A queued request whose branch disappears or changes before it starts — refresh and validate its tip at execution time.
- A failed result followed by a dashboard restart during the rerun — retain enough state to avoid duplicate work and notifications.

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
Update the plan at .plans/20261213-123701-branch-suite-runner.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Persist the running job before worktree mutation or any child starts, track the PID for setup, install, full-suite and flaky-check phases, and test recovery during each phase. (evidence: .plans/20261213-123701-branch-suite-runner.md:144)
2. Treat a failed tip refresh as unknown for scheduling: keep cached tips only for display, prevent automatic starts until a fresh read succeeds, and define the Run now failure response. (evidence: .plans/20261213-123701-branch-suite-runner.md:141; apps/dashboard/AGENTS.md:37)
3. Persist the last definitive red/green notification state across stopped and skipped results, and test red → stopped → green and red → stopped → red. (evidence: .plans/20261213-123701-branch-suite-runner.md:143)
4. Pass the complete tracked-file list as the fourth argument to normalizeFailed and test a helper path that is a suffix of a test path. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:532)
5. Persist a safe ownership claim when a suite worktree is created and specify recovery if the dashboard exits before the final result is saved. (evidence: .plans/20261213-123701-branch-suite-runner.md:142; .plans/20261213-123701-branch-suite-runner.md:144)

SHOULD FIX:
1. Give the browser test a reproducible server command and fixture creation and registration instructions. (evidence: .plans/20261213-123701-branch-suite-runner.md:223)

ADD THESE EDGE CASES:
- A timeout or wrapper error with no test failure markers.
- A queued request whose branch disappears or changes before it starts.
- A dashboard restart during a flaky rerun after a failed result.

Do not change anything the validation did not flag.
```