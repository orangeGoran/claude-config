## Plan validation (codex): 20261209-030144-blocked-run-state.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The plan targets files and ownership points that have moved. `pipelineRunInfo()` is now in `apps/dashboard/features/plans/project-plans.mjs:227`, outcome comparison is in `apps/dashboard/core/watch.mjs:85`, watcher state and notifications are in `apps/dashboard/features/watcher/watcher.mjs:168` and `:512`, conductor code is in `apps/dashboard/features/conductor/conductor.mjs:136`, and page alerts are in `apps/dashboard/page/js/alerts/alerts.js:189`. The proposed server imports and instructions to edit the old paths will not wire the change into the current dashboard. Update the affected files, reference implementation, wiring, steps and tests to match the current feature architecture and its rules.

- [Verification] The scoped test commands run `node --test` outside the test line, including in the implementation steps and How to verify (`.plans/20261209-030144-blocked-run-state.md:115`, `:117`, `:168`). The test-line hook blocks them. Replace them with `node .claude/scripts/check-slot.mjs one <file>` using the current test paths; the command is defined in `AGENTS.md:93`.

- [Browser test] The before-server command uses `node <main checkout>/apps/dashboard/server.mjs` (`.plans/20261209-030144-blocked-run-state.md:162`). It is neither the project’s test-dashboard command nor covered by the run’s dashboard allow rule, which targets `DASH_PORT=* node apps/dashboard/server.mjs*` (`.claude/scripts/auto-pipeline.sh:82`). Specify a permitted, executable way to run the comparison, or revise the comparison and its verification.

- [Duplicate notifications] Old and repeated lost events still reach Telegram. `addEvents()` passes the full event list to Telegram after filtering only the conductor queue (`apps/dashboard/features/watcher/watcher-notify.mjs:98` and `:108`); Telegram sends a configured run-failed message for a transition to `failed` (`apps/dashboard/features/telegram/rules.mjs:119`). The plan’s conductor and Mac suppression therefore does not prevent an old-run burst or a repeat message. Define and test suppression for these events at the Telegram consumer too.

- [Incorrect alert] For a run that stops with `blocked.old`, the page branch falls back to today’s `Run failed` alert (`.plans/20261209-030144-blocked-run-state.md:114`); the current fallback does emit that alert (`apps/dashboard/page/js/alerts/alerts.js:193`). This contradicts the plan’s promise of no page alert for an old lost run. Suppress the stop alert for that case and add a test for a live-to-old-blocked transition.

- [Incorrect diagnosis] `lastDenial()` searches backward across the appended log for any non-empty denial (`.plans/20261209-030144-blocked-run-state.md:106`). A resume or relaunch can therefore attach a denial from an earlier session to a later permission block. Bound the search to the relevant session, or omit the denial when its association cannot be established; test a later session with no denial after an earlier session with one.

### Non-blocking concerns

- [Reliability] The planned state-before-notification order can lose a notification if the server crashes after saving the mark and before sending it (`apps/dashboard/features/watcher/watcher.mjs:512`). The existing watcher explicitly accepts this tradeoff. Describe it as at-most-once delivery rather than an unconditional notification guarantee.

### Edge cases the plan should address

- A report with no session PID cannot be detected as lost; document the resulting coverage limit.
- A session PID reused by another process can hide a lost run; retain the stated limitation and test the live-PID behavior.
- A denied command followed by a later session without a denial must not be presented as that later session’s cause.
- An old lost run reached directly from a live page must produce neither a blocked nor a failed page alert.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-030144-blocked-run-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rebase the affected files, reference implementation, wiring, steps and tests on the current dashboard feature architecture. pipelineRunInfo is in apps/dashboard/features/plans/project-plans.mjs:227; outcomeEvents is in apps/dashboard/core/watch.mjs:85; watcher state and notifications are in apps/dashboard/features/watcher/watcher.mjs:168 and :512; conductor functions are in apps/dashboard/features/conductor/conductor.mjs:136; page alerts are in apps/dashboard/page/js/alerts/alerts.js:189. Follow apps/dashboard/AGENTS.md when wiring the modules.
2. Replace each scoped node --test command in the steps and How to verify with the project test-line command, using the current test paths. The current commands at .plans/20261209-030144-blocked-run-state.md:115, :117 and :168 run outside the line; AGENTS.md:93 defines check-slot.mjs one.
3. Replace or revise the before-server browser comparison command so it is executable and allowed in a headless run. The command at .plans/20261209-030144-blocked-run-state.md:162 does not match the dashboard allow rule at .claude/scripts/auto-pipeline.sh:82.
4. Suppress old and repeated lost-run notifications in the Telegram consumer as well as the Mac and conductor paths, and add tests. apps/dashboard/features/watcher/watcher-notify.mjs:98 and :108 sends the full event list to Telegram; apps/dashboard/features/telegram/rules.mjs:119 sends a configured run-failed message on a failed transition.
5. Suppress the page stop alert when a run becomes an old lost run, and test the live-to-old-blocked transition. The fallback specified at .plans/20261209-030144-blocked-run-state.md:114 would emit the current Run failed alert at apps/dashboard/page/js/alerts/alerts.js:193.
6. Associate a permission denial with the relevant session, or omit it when that association cannot be established. The backward search at .plans/20261209-030144-blocked-run-state.md:106 can select a denial from an earlier session in the appended log. Add a test with an earlier denial and a later session without one.

SHOULD FIX:
1. Describe notification delivery as at most once: the watcher saves state before sending notifications, so a crash between those actions can lose a notification (evidence: apps/dashboard/features/watcher/watcher.mjs:512).

ADD THESE EDGE CASES:
- A report without a session PID cannot be detected as lost.
- A reused PID can hide a lost run; retain the limitation and test a live PID.
- An earlier session's denial must not become the reason for a later session.
- A live page transitioning directly to an old lost run must show neither a blocked nor a failed alert.

Do not change anything the validation did not flag.
```