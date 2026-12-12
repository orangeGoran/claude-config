## Plan validation (codex): 20261212-013038-sprint-branch-merge.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The daily merge is added after the checkpoint step, but `sprintTick()` returns early when there are no checkpoint changes or events. On an ordinary day, the merge may never start. — [routes.mjs:517](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/routes.mjs:517), [plan:115](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:115) — Call the merge tick before those returns or from a separate watcher step, and test a tick with no checkpoint changes.

- [Conflict recovery] Every open `MERGE_HEAD` is classified as a conflict, including a script stop after a clean merge has begun. The real script can stop during version handling or before its state file is written; `--finish` requires that file. The prescribed recovery can therefore misreport a stop and direct the owner to a command that cannot finish it. — [merge-parent.mjs:268](/Users/gorantubic/Workspace/claude-config/skills/merge-parent/merge-parent.mjs:268), [merge-parent.mjs:288](/Users/gorantubic/Workspace/claude-config/skills/merge-parent/merge-parent.mjs:288), [merge-parent.mjs:304](/Users/gorantubic/Workspace/claude-config/skills/merge-parent/merge-parent.mjs:304), [plan:112](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:112) — Preserve the actual stopped result, distinguish unresolved conflicts from other open merges, and specify a recoverable owner message and tests.

- [Event lifecycle] Event deduplication compares only the previous stored result with the next result. If the owner finishes one conflict and the next invocation immediately encounters a new conflict, the stored result remains `conflicts`, so the new conflict gets no event or notification. — [plan:37](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:37), [plan:110](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:110) — Track the identity or lifecycle of the open merge and test two consecutive distinct conflicts.

- [Concurrency] The daily run and plan-triggered runs can update different repos of the same sprint in the background, but the plan specifies independent read-modify-rename writes to one group state file without serialization. Atomic rename does not prevent one writer from replacing another writer’s changes, losing results, retry times or event deduplication state. — [plan:113](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:113), [plan:114](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:114) — Define one serialized state-update owner per group and test overlapping repo completions.

- [Error handling] The blob check does not define failed fetch or failed Git reads. Comparing missing or stale results can clear the hold even though the launcher requires a successful fetch and matching blobs. — [plan:114](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:114), [3d-1 plan:28](/Users/gorantubic/Workspace/claude-config/.plans/20261207-205558-plan-base-drives-run.md:28), [3d-1 plan:93](/Users/gorantubic/Workspace/claude-config/.plans/20261207-205558-plan-base-drives-run.md:93) — Keep the plan held on fetch or blob-read errors, distinguish an absent file from an operational error, and test recovery.

### Non-blocking concerns

- [Conductor instructions] The preceding plan permits pushes only through `dash push` and `dash sprint-branch`, while this plan adds a command that also pushes. Update that instruction so it does not conflict with the new command. — [3d-2 plan:126](/Users/gorantubic/Workspace/claude-config/.plans/20261212-011209-long-sprint-branches.md:126), [plan:118](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:118)
- [Dependency] The interfaces from 3d-1 and 3d-2 are not yet present in the current code. Their final signatures cannot be verified until those plans merge; retain the planned reconciliation before implementation. — [plan:27](/Users/gorantubic/Workspace/claude-config/.plans/20261212-013038-sprint-branch-merge.md:27)

### Edge cases the plan should address

- A dashboard loses its watcher lock while a merge child is running: define how another holder avoids starting work in the same worktree and how the first child’s outcome is recovered.
- A worktree path already exists but belongs to another branch or repository: validate its identity before running the merge script.
- A daily run is interrupted after recording the day but before all repos start: define retry behavior so a repo is not silently skipped for the day.
- A plan changes or disappears after its wait reason is cached: remove stale reasons and recheck the current plan before launch.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261212-013038-sprint-branch-merge.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Call the daily merge tick even when the checkpoint step has no changes or events, and test that ordinary tick. (evidence: apps/dashboard/features/sprints/routes.mjs:517; .plans/20261212-013038-sprint-branch-merge.md:115)
2. Preserve stopped outcomes and distinguish unresolved conflicts from other open merges; specify recovery when merge-parent stopped before writing its state file or during version handling, and test those cases. (evidence: skills/merge-parent/merge-parent.mjs:268, skills/merge-parent/merge-parent.mjs:288, skills/merge-parent/merge-parent.mjs:304; .plans/20261212-013038-sprint-branch-merge.md:112)
3. Track the identity or lifecycle of each open conflict so a new conflict after an owner finishes the previous one emits a new event and notification; test consecutive distinct conflicts. (evidence: .plans/20261212-013038-sprint-branch-merge.md:37, .plans/20261212-013038-sprint-branch-merge.md:110)
4. Serialize updates to the shared group state file and test overlapping repo completions so results, retry times and event state cannot overwrite one another. (evidence: .plans/20261212-013038-sprint-branch-merge.md:113, .plans/20261212-013038-sprint-branch-merge.md:114)
5. Keep plans held on fetch or blob-read errors, distinguish a missing file from an operational error, and test recovery. (evidence: .plans/20261212-013038-sprint-branch-merge.md:114; .plans/20261207-205558-plan-base-drives-run.md:28, .plans/20261207-205558-plan-base-drives-run.md:93)

SHOULD FIX:
1. Update the conductor's push instruction to permit the new sprint-merge command. (evidence: .plans/20261212-011209-long-sprint-branches.md:126; .plans/20261212-013038-sprint-branch-merge.md:118)
2. Reconcile the interfaces of 3d-1 and 3d-2 against their merged implementations before implementation. (evidence: .plans/20261212-013038-sprint-branch-merge.md:27)

ADD THESE EDGE CASES:
- Watcher lock loss during a running merge child and recovery by the next holder.
- An existing worktree path belonging to another branch or repository.
- Interruption after recording the daily run but before all repos start.
- A plan changing or disappearing after its wait reason is cached.

Do not change anything the validation did not flag.
```