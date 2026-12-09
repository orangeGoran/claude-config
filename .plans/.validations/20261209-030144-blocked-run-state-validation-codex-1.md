## Plan validation (codex): 20261209-030144-blocked-run-state.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Detection] The plan treats the recorded PID as an `auto-pipeline` process and declares a live PID lost if its command lacks that string. The PID is `$!` of a background shell group that runs `claude`, not an explicitly identified launcher process; its command shape is not established by the plan. A live run can therefore be marked lost during a gap in `pipelineLive()` — [.claude/scripts/auto-pipeline.sh:651](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:651), [.claude/scripts/auto-pipeline.sh:696](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:696), [plan:97](/Users/gorantubic/Workspace/claude-config/.plans/20261209-030144-blocked-run-state.md:97) — establish a reliable identity check for the recorded process, including its real command shapes, and test it.
- [Notification] The page detects a run stopping as soon as `live` becomes false, but the proposed lost state appears only after the report is 60 seconds old. The page can therefore show “Run finished” before `run.blocked` exists and will not alert again when it becomes blocked — [apps/dashboard/page/app.js:5603](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:5603), [plan:101](/Users/gorantubic/Workspace/claude-config/.plans/20261209-030144-blocked-run-state.md:101) — handle the later blocked transition and test both transitions.
- [Event initialization] The plan says every old lost run produces an event, but `outcomeEvents()` deliberately returns no events when the saved outcomes are absent. A project’s first watcher tick can save the lost state without an event or notification, and subsequent ticks see no change — [apps/dashboard/watch.mjs:85](/Users/gorantubic/Workspace/claude-config/apps/dashboard/watch.mjs:85), [apps/dashboard/server.mjs:3929](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3929) — specify initialization behavior for lost runs and test a project with no saved outcomes.
- [Security] The proposed denial text copies arbitrary command or file-path input into state, events and notifications. The existing `redact()` recognizes certain patterns but cannot guarantee removal of arbitrary secrets, and the plan truncates the text before redaction, which can also cut a recognizable secret pattern — [plan:98](/Users/gorantubic/Workspace/claude-config/.plans/20261209-030144-blocked-run-state.md:98), [apps/dashboard/watch.mjs:175](/Users/gorantubic/Workspace/claude-config/apps/dashboard/watch.mjs:175) — avoid exposing raw tool input; use a fixed safe description or an explicitly safe allowlist, with tests for secrets and URL queries.
- [Log parsing] The proposed read starts at `size - 256 KB`, which is negative for short logs. Those logs can fail to read, including the small permission-denial fixture the plan requires — [plan:98](/Users/gorantubic/Workspace/claude-config/.plans/20261209-030144-blocked-run-state.md:98) — clamp the offset to zero and test both short and large logs.

### Non-blocking concerns

- [Timing] The 60-second threshold measures report age, not time since the process died. A long-running process with an old report can be classified on the first tick after it dies — [plan:30](/Users/gorantubic/Workspace/claude-config/.plans/20261209-030144-blocked-run-state.md:30), [plan:101](/Users/gorantubic/Workspace/claude-config/.plans/20261209-030144-blocked-run-state.md:101) — align the documentation and tests with the intended timing.
- [Browser test] The proposed static fixtures do not create the live-to-stopped transition required for a toast — [plan:148](/Users/gorantubic/Workspace/claude-config/.plans/20261209-030144-blocked-run-state.md:148), [apps/dashboard/page/app.js:5606](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:5606) — describe how the test creates and observes that transition.

### Edge cases the plan should address

- A report with no session PID, or a failed process lookup — explain the visible state and what would establish that the session is lost.
- A result line larger than the read window or split at its boundary — avoid misidentifying an earlier denial.
- A blocked run that remains `failed` while its reason changes — define whether the owner should receive another event or notification.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-030144-blocked-run-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Establish a reliable identity check for the recorded background process, including its real command shapes, and test a live run during a pipelineLive() gap. The recorded PID is $! of a background shell group, not an explicitly identified auto-pipeline process (evidence: .claude/scripts/auto-pipeline.sh:651, .claude/scripts/auto-pipeline.sh:696, .plans/20261209-030144-blocked-run-state.md:97).
2. Handle and test the delayed transition to lost after the page has already observed live becoming false, so it does not report Run finished and miss Run blocked (evidence: apps/dashboard/page/app.js:5603, .plans/20261209-030144-blocked-run-state.md:101).
3. Specify and test lost-run event and notification behavior when the project has no saved outcomes; outcomeEvents currently suppresses its first comparison (evidence: apps/dashboard/watch.mjs:85, apps/dashboard/server.mjs:3929).
4. Avoid exposing raw denied command or file-path input in state, events or notifications. Use a fixed safe description or an explicitly safe allowlist, and test secrets and URL queries; truncating before redact is not sufficient (evidence: .plans/20261209-030144-blocked-run-state.md:98, apps/dashboard/watch.mjs:175).
5. Clamp the log-read offset to zero and test short and large logs (evidence: .plans/20261209-030144-blocked-run-state.md:98).

SHOULD FIX:
1. Align the stated 60-second timing and tests with the fact that the proposed threshold measures report age, not time since process death (evidence: .plans/20261209-030144-blocked-run-state.md:30, .plans/20261209-030144-blocked-run-state.md:101).
2. Describe how the browser test creates the live-to-stopped transition needed to observe the toast (evidence: .plans/20261209-030144-blocked-run-state.md:148, apps/dashboard/page/app.js:5606).

ADD THESE EDGE CASES:
- A missing session PID or failed process lookup.
- A result line larger than the read window or split at its boundary.
- A blocked reason that changes while the outcome remains failed.

Do not change anything the validation did not flag.
```