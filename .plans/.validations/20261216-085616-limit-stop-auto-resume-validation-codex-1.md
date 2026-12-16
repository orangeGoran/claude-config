## Plan validation (codex): 20261216-085616-limit-stop-auto-resume.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Idempotency] The plan removes a saved stop key whenever the run is no longer a failed limit stop. A successful resume can make the report `running`, removing the key; if it then fails again with the same reset time, the watcher resumes it again, contrary to D4. The watcher derives outcomes from each current run at [watcher.mjs:164](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher.mjs:164), while the planned pruning is at [plan:110](/Users/gorantubic/Workspace/claude-config/.plans/20261216-085616-limit-stop-auto-resume.md:110). Retain the key across the resumed run until a distinct stop or an explicit terminal cleanup makes it safe to remove; test a running transition followed by the same stop key.

- [Gate race] The proposed resume checks the gate, then awaits `resumeRun()` without rechecking the shared last-start time. `gateNow()` explicitly reads that time before its awaits so callers can detect a start in another server ([routes.mjs:418](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:418)); the existing auto-start checks it immediately before starting ([watcher.mjs:396](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher.mjs:396)). Add the same check inside `before()` before saving the key, with a race test.

- [Stale usage] The no-reset fallback accepts any low reading later than the stop, regardless of its age or whether its timestamp is in the future ([plan:108](/Users/gorantubic/Workspace/claude-config/.plans/20261216-085616-limit-stop-auto-resume.md:108)). The quota hold deliberately ignores stale and future readings ([launch-gate.mjs:42](/Users/gorantubic/Workspace/claude-config/apps/dashboard/core/launch-gate.mjs:42)), and the quota event’s “known low” check requires freshness ([quota-guard.mjs:82](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/quota-guard.mjs:82)). A stale low reading can therefore trigger a resume when current usage is unknown. Require a valid, fresh reading as well as one taken after the stop, and test stale and future timestamps.

- [Log parsing] The proposed helper selects a rejected event, but `runLimit()` selects the **last rate-limit event** and accepts it only if that event is rejected ([watch.mjs:153](/Users/gorantubic/Workspace/claude-config/apps/dashboard/core/watch.mjs:153)). The existing test proves that a rejected event followed by an allowed event is not a limit stop ([watch.test.mjs:226](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/watch.test.mjs:226)). Specify the same last-event rule for `runLimitStop()` and test that sequence, so an ordinary failure is not automatically resumed.

### Non-blocking concerns

- [File size] `conductor.mjs` is already 799 lines ([conductor.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/conductor/conductor.mjs)). The dashboard rules call for a split or a report open item when a change takes a file over about 800 lines; account for this when adding the event case.
- [Release note] The plan specifies `audience: internal` ([plan:116](/Users/gorantubic/Workspace/claude-config/.plans/20261216-085616-limit-stop-auto-resume.md:116)), although automatic resumption changes user-visible behavior. Review the audience against the changelog guidance at [README.md](/Users/gorantubic/Workspace/claude-config/changelog.d/README.md).

### Edge cases the plan should address

- A resume changes the report to running, then fails with the same reset key — it must remain limited to one automatic attempt for that stop.
- Another dashboard starts a run while the gate or resume live check awaits — the gate gap must still hold.
- A low usage reading is stale or future-dated — it must not prove that a no-reset stop is ready.
- A rejected rate-limit event is followed by an allowed event and an unrelated failure — it must not trigger a resume.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
1. Retain the saved stop key across a resumed run’s running transition so a later failure with the same key cannot trigger a second automatic resume. Define when it is safe to remove the key and add a test for running followed by the same stop key. (evidence: apps/dashboard/features/watcher/watcher.mjs:164; .plans/20261216-085616-limit-stop-auto-resume.md:110)
2. Recheck the shared last-start time inside before(), before saving the key, and refuse the resume if it changed after the gate check. Add a race test for a start in another dashboard during the awaits. (evidence: apps/dashboard/features/launch/routes.mjs:418; apps/dashboard/features/watcher/watcher.mjs:396)
3. Require valid, fresh, non-future usage readings for the no-reset fallback, in addition to readings taken after the stop. Add stale and future timestamp tests. (evidence: apps/dashboard/core/launch-gate.mjs:42; apps/dashboard/features/launch/quota-guard.mjs:82)
4. Specify that runLimitStop() examines the last rate-limit event and accepts it only when that event is rejected, matching runLimit(). Test a rejected event followed by an allowed event and an unrelated failure. (evidence: apps/dashboard/core/watch.mjs:153; apps/dashboard/test/watch.test.mjs:226)

SHOULD FIX:
1. Account for the dashboard file-size rule when adding a case to conductor.mjs, which is already 799 lines: split it if needed or name the split as a report open item. (evidence: apps/dashboard/features/conductor/conductor.mjs; apps/dashboard/AGENTS.md)
2. Review the changelog audience for the user-visible automatic-resume behavior. (evidence: .plans/20261216-085616-limit-stop-auto-resume.md:116; changelog.d/README.md)

ADD THESE EDGE CASES:
- A resumed run becomes running and then fails again with the same stop key.
- Another dashboard starts a run while the gate or resume live check awaits.
- A low usage reading is stale or future-dated.
- A rejected event is followed by an allowed event and an unrelated failure.

Do not change anything the validation did not flag.
```