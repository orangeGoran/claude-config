## Plan validation (codex): 20261216-085616-limit-stop-auto-resume.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Crash recovery] A `pending` record can remain pending forever after a dashboard restart. The plan retries only when an in-memory launch record is `failed`; that map is empty after restart, including if the dashboard crashes after saving the record but before starting the launcher. The existing watcher handles a missing launch record after `PENDING_MS` — `apps/dashboard/features/watcher/watcher.mjs:201`, `apps/dashboard/features/launch/routes.mjs:62` — the stopped run can be stranded without a notification — define and test recovery for a missing launch record, including the save-before-start crash window.
- [Lock fencing] The plan calls `fence()` inside `resumeRun()`’s `before()` callback, but `resumeRun()` catches every exception from that callback and converts it to a normal refusal — `apps/dashboard/features/launch/routes.mjs:161`, `apps/dashboard/features/watcher/watcher-notify.mjs:28` — a lost watcher lock will not stop the tick as the fence contract requires — preserve propagation of `LOST_LOCK`, or place a fence where its failure stops the tick, and test loss of the watcher lock.
- [Stop identity] The proposed key uses the reset timestamp before the session ID. Two distinct rejected sessions can share the same reset time, so the second stop has the same key as the first and is never resumed — `.plans/20261216-085616-limit-stop-auto-resume.md:36`, `apps/dashboard/core/watch.mjs:155` — make the key distinguish separate stopped sessions while remaining stable across retries, and test two stops with the same reset time.
- [Retry behavior] Three immediate retries do not ensure that a run held by `ONE_RUN_AT_A_TIME` resumes after the other run ends. The plan exhausts the retries over subsequent ticks even if that run remains live — `.plans/20261216-085616-limit-stop-auto-resume.md:37`, `.plans/20261216-085616-limit-stop-auto-resume.md:155` — wait for the conflicting run to finish, or otherwise specify a retry policy that satisfies the stated goal; test a conflict lasting longer than three ticks.

### Non-blocking concerns

- [Reference discrepancy] The plan says a rejected event followed by an allowed event always gives no stop, but `runLimit()` can still report a limit when the error result text matches its fallback regex — `apps/dashboard/core/watch.mjs:155` — clarify that the fallback still applies and add that case.
- [Release note] The changelog rules require validation against `origin/main`, but the plan’s verification commands omit it — `changelog.d/AGENTS.md:7` — add the documented validation command.

### Edge cases the plan should address

- A manual resume races with an automatic resume after the gate check — confirm the shared lock and saved record leave the run eligible if the automatic attempt is refused.
- A resumed launcher exits successfully without changing the report or leaving a launch record — define how a pending record reaches a visible terminal state.
- A later run has no session ID or reset time and appends to the same log — ensure its fallback identity does not mistake an old stop for a new one.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-085616-limit-stop-auto-resume.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define and test recovery for a pending resume whose in-memory launch record is missing after a dashboard restart, including a crash between saving the record and starting the launcher. Ensure the run does not remain silently pending forever. (evidence: apps/dashboard/features/watcher/watcher.mjs:201, apps/dashboard/features/launch/routes.mjs:62)
2. Preserve the watcher fence contract when the lock is lost: resumeRun() catches exceptions from before(), so make LOST_LOCK stop the tick or move the fence to a point where it can do so. Add a lock-loss test. (evidence: apps/dashboard/features/launch/routes.mjs:161, apps/dashboard/features/watcher/watcher-notify.mjs:28)
3. Make the stop key distinguish distinct stopped Claude sessions that share a reset timestamp while remaining stable across retries. Add a test for two stops with the same reset time. (evidence: .plans/20261216-085616-limit-stop-auto-resume.md:36, apps/dashboard/core/watch.mjs:155)
4. Change the retry policy so a resume refused by ONE_RUN_AT_A_TIME can wait until the other run ends instead of exhausting three attempts over three ticks. Test a conflict lasting longer than three ticks. (evidence: .plans/20261216-085616-limit-stop-auto-resume.md:37, .plans/20261216-085616-limit-stop-auto-resume.md:155)

SHOULD FIX:
1. Clarify that an allowed event after a rejected event can still lead to a limit stop through the matching error-result fallback, and test that case. (evidence: apps/dashboard/core/watch.mjs:155)
2. Add the documented changelog validation command to verification. (evidence: changelog.d/AGENTS.md:7)

ADD THESE EDGE CASES:
- A manual resume races with an automatic resume after the gate check.
- A launcher exits successfully without changing the report or leaving a launch record.
- A later run has no session ID or reset time and appends to the same log.

Do not change anything the validation did not flag.
```