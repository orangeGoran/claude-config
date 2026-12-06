## Plan validation (codex): 20261206-151536-handoff-default.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The plan accepts a gap between sessions when neither the dashboard nor the resume guard sees the run as live. The `running` Outcome preserves the displayed outcome, but it does not protect the worktree: `pipelineLive()` checks for a process, and the launcher’s resume guard also checks for a `claude` process — [apps/dashboard/server.mjs:558](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:558), [auto-pipeline.sh:935](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:935), [plan:41](/Users/gorantubic/Workspace/claude-config/.plans/20261206-151536-handoff-default.md:41) — A resume or another action admitted during the gap can overlap the next session and mutate the same worktree and report. Define continuous, atomic run ownership across the chain, make the relevant guards honor it, and test a competing resume at a cut.

### Non-blocking concerns

- [Verification] The plan is explicitly written against the future merged version of smart re-runs, so its exact Step 3 ship text cannot yet be verified against the current template — [plan:28](/Users/gorantubic/Workspace/claude-config/.plans/20261206-151536-handoff-default.md:28). Recheck that integration after the prerequisite merges, as step 9 directs.
- [Harness] The fake-session tests cannot prove that a real model writes the handoff and ends at each cut. The plan identifies a first upgraded run as the follow-up check — [plan:167](/Users/gorantubic/Workspace/claude-config/.plans/20261206-151536-handoff-default.md:167).

### Edge cases the plan should address

- A competing resume or dashboard action begins between two sessions — it must be refused while the original chain owns the run.
- The chain process exits unexpectedly while holding ownership — a later legitimate resume must be able to recover without allowing two active owners.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected for the currently proposed files
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-151536-handoff-default.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the accepted session-liveness gap with continuous, atomic ownership of the run across the whole chain. Make the launcher resume guard and relevant dashboard actions honor that ownership, define recovery after an unexpected owner exit, and add tests that attempt a competing resume at a cut and exercise stale-owner recovery. The report's running Outcome alone does not guard the worktree. (evidence: apps/dashboard/server.mjs:558; skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:935; .plans/20261206-151536-handoff-default.md:41)

SHOULD FIX:
1. Recheck the planned ship-step removal against the merged smart re-runs implementation before implementation; that future text is not present in the current template. (evidence: .plans/20261206-151536-handoff-default.md:28)

ADD THESE EDGE CASES:
- A competing resume or dashboard action begins between two sessions.
- The chain exits unexpectedly while holding run ownership, then a legitimate resume is attempted.

Do not change anything the validation did not flag.
```