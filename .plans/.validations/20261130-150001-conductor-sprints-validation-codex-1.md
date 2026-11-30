## Plan validation (codex): 20261130-150001-conductor-sprints.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] Sprint writes reuse `writeIfUnchanged()` without its recovery step — [conductor.mjs:207](/Users/gorantubic/Workspace/claude-config/apps/dashboard/conductor.mjs:207), [conductor.mjs:228](/Users/gorantubic/Workspace/claude-config/apps/dashboard/conductor.mjs:228), [plan:165](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:165) — A crash after the original file is moved aside can leave the sprint missing. The plan’s loader will not recover it, and a subsequent proposal could create a replacement at the same name. Call recovery before listing, reading or creating sprint files, and test interruption and recovery.
- [Wiring] Step 6 calls `parseTime()` from `server.mjs`, but the wiring table does not export or import it — [plan:136](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:136), [plan:161](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:161), [plan:166](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:166) — Proposal requests would fail at runtime. Export and import the helper, and cover the route in a test.
- [Checkpoint state] The plan defines `missed`, `reachedAt` and `missedAt` in the ledger response but does not join saved checkpoint state into `sprintsState()` — [plan:90](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:90), [plan:165](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:165), [plan:167](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:167) — The page and CLI cannot reliably show missed checkpoints or their recorded times. Specify the state merge and test the ledger and UI after a missed checkpoint.
- [Scheduling and deduplication] Limiting all sprint reads to the 50 most recently modified files can silently exclude an active sprint — [plan:57](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:57), [plan:165](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:165), [plan:167](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:167) — Its plans lose priority and its checkpoints stop being checked. If other active sprints remain, its saved state can also be deleted, allowing repeat events when it reappears. Preserve all active sprints and their state, or enforce a limit that prevents active files from being displaced; test the boundary.

### Non-blocking concerns

- [Future base] The referenced 3b and lane-follow-up integrations are planned, not present in this checkout. Step 0 checks for their symbols, but their final signatures and control flow remain **not verified** until those plans merge. Recheck the integration against the merged base.
- [Scope] The new sprint box lists plans but does not specify the dashboard’s project-picker check — [apps/dashboard/AGENTS.md:5](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:5), [plan:172](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:172). Specify and test how its plan rows follow the selected scope.
- [Limits] The default priority is the highest existing priority plus one, but valid priorities end at 99 — [plan:43](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:43), [plan:46](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:46). Define the response when the highest priority is already 99.
- [Notifications] D9 permits both a missed notification and a later reached notification, while the goal says one notification per checkpoint — [plan:15](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:15), [plan:49](/Users/gorantubic/Workspace/claude-config/.plans/20261130-150001-conductor-sprints.md:49). Align the wording and tests with the intended behavior.

### Edge cases the plan should address

- An editor or dashboard process stops during a sprint-file replacement — the confirmed file must remain recoverable.
- More than 50 sprint files exist while an older sprint remains active — scheduling, checkpoint checks and deduplication must continue.
- A checkpoint is missed and later reached — the stored state, page, CLI and notification count must agree.
- The highest assigned priority is 99 — a default proposal needs a defined outcome.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-150001-conductor-sprints.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add recovery before listing, reading or creating sprint files that use writeIfUnchanged(), and test a process interruption while the original is moved aside. Prevent a new proposal from replacing an unrecovered sprint. (evidence: apps/dashboard/conductor.mjs:207, apps/dashboard/conductor.mjs:228, .plans/20261130-150001-conductor-sprints.md:165)
2. Export parseTime() from sprints.mjs and import it in server.mjs, or specify another valid implementation for the proposal deadline check. Cover the route in a test. (evidence: .plans/20261130-150001-conductor-sprints.md:136, .plans/20261130-150001-conductor-sprints.md:161, .plans/20261130-150001-conductor-sprints.md:166)
3. Specify how sprintsState() joins sprint-state.json into checkpoint missed, reachedAt and missedAt fields, and test the ledger response and UI after a missed checkpoint. (evidence: .plans/20261130-150001-conductor-sprints.md:90, .plans/20261130-150001-conductor-sprints.md:165, .plans/20261130-150001-conductor-sprints.md:167)
4. Ensure the 50-file limit cannot hide an active sprint or delete its deduplication state. Test scheduling and checkpoint events across that boundary. (evidence: .plans/20261130-150001-conductor-sprints.md:57, .plans/20261130-150001-conductor-sprints.md:165, .plans/20261130-150001-conductor-sprints.md:167)

SHOULD FIX:
1. Recheck the final 3b and lane-follow-up signatures and control flow after those plans merge; their integration is not yet verifiable in this checkout. (evidence: .plans/20261130-150001-conductor-sprints.md:34, .plans/20261130-150001-conductor-sprints.md:160)
2. Specify and test how sprint plan rows follow the project picker. (evidence: apps/dashboard/AGENTS.md:5, .plans/20261130-150001-conductor-sprints.md:172)
3. Define the default-priority response when the highest existing priority is 99. (evidence: .plans/20261130-150001-conductor-sprints.md:43, .plans/20261130-150001-conductor-sprints.md:46)
4. Align the one-notification wording with the specified missed-then-reached behavior and its tests. (evidence: .plans/20261130-150001-conductor-sprints.md:15, .plans/20261130-150001-conductor-sprints.md:49)

ADD THESE EDGE CASES:
- A process stops while a sprint file is moved aside for replacement.
- More than 50 sprint files exist while an older sprint remains active.
- A checkpoint is missed and later reached; state, display and notification count agree.
- The highest assigned priority is 99.

Do not change anything the validation did not flag.
```