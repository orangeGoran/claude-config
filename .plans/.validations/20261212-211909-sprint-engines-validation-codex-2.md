## Plan validation (codex): 20261212-211909-sprint-engines.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The resume lookup gives the main checkout’s plan precedence over the existing run’s worktree plan. If the main copy’s `Sprint` line changed after the run started, Resume selects engines for that different sprint, even though the launcher resumes the existing worktree. The proposed test covers only a missing main copy, so it would not catch this case — [.plans/20261212-211909-sprint-engines.md:121](/Users/gorantubic/Workspace/claude-config/.plans/20261212-211909-sprint-engines.md:121), [.claude/scripts/auto-pipeline.sh:1470](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:1470) — Read the existing worktree’s plan first, including its `done/` location, and test conflicting Sprint lines in the main checkout and worktree.

### Non-blocking concerns

- [Tests] The end-to-end test named for watcher integration starts plans through `/api/launch`; it does not demonstrate a watcher-triggered start or a launch-line start with sprint engines — [.plans/20261212-211909-sprint-engines.md:143](/Users/gorantubic/Workspace/claude-config/.plans/20261212-211909-sprint-engines.md:143). Add coverage for those stated launch paths, or explain which existing tests establish their delegation to `launchPipeline()`.

### Edge cases the plan should address

- A resumed run’s worktree and main-checkout plan name different sprints — the run should use the sprint associated with the worktree it resumes.
- A watcher or launch-line start occurs after the sprint engine settings change — the start should use the settings current at that start.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
Update the plan at .plans/20261212-211909-sprint-engines.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make Resume read the existing worktree's plan before the main-checkout copy, including the worktree's .plans/done/ location. Add a test where the main and worktree plans name different sprints and assert that the worktree sprint supplies the engines. (evidence: .plans/20261212-211909-sprint-engines.md:121; .claude/scripts/auto-pipeline.sh:1470)

SHOULD FIX:
1. Add coverage for watcher-triggered and launch-line starts using sprint engines, or explain which existing tests prove those paths delegate to launchPipeline(). (evidence: .plans/20261212-211909-sprint-engines.md:143; apps/dashboard/features/launch/routes.mjs:504)

ADD THESE EDGE CASES:
- A resumed run's worktree and main-checkout plan name different sprints.
- A watcher or launch-line start occurs after the sprint engine settings change.

Do not change anything the validation did not flag.
```