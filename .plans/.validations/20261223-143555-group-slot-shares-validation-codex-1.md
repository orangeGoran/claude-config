## Plan validation (codex): 20261223-143555-group-slot-shares.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Readiness] A due usage-limit resume is counted as ready only after a prior gate hold has been saved. A newly due resume, or one previously held for another reason, is absent from the share picture, so another group can take its slot first — `.plans/20261223-143555-group-slot-shares.md:132`, `apps/dashboard/features/watcher/watcher.mjs:476`, `apps/dashboard/features/watcher/limit-resume.mjs:59` — derive readiness from the actual due and hold conditions, not only `resumeHolds.kind`, and test the first eligible check.
- [Readiness] Pause-all resumes whose plans have moved to `done/` are excluded because `rowReady()` rejects archived rows. `resumePaused()` can nevertheless resume them from their worktrees — `.plans/20261223-143555-group-slot-shares.md:132`, `apps/dashboard/routes/project-runs.mjs:353`, `apps/dashboard/features/launch/routes.mjs:576` — include eligible archived paused runs in the share picture and test their competition with another group.
- [Missing start path] With the launch queue disabled, Resume all directly resumes every stopped run without a gate or share check. The plan changes only `resumePaused()`, which runs through the queue — `apps/dashboard/features/pause-all/routes.mjs:86`, `.plans/20261223-143554-global-conductor-parent.md:35` — cover this path or explicitly obtain an owner decision to exclude it, and test the queue-disabled case.
- [Ordering] The promised priority for a stopped run within its group is not enforced across the line and watcher. The line can start a new plan while a due usage-limit resume of the same group waits for its watcher turn; a group-level `shareWait()` cannot distinguish them — `.plans/20261223-143555-group-slot-shares.md:38`, `apps/dashboard/features/launch/routes.mjs:489`, `apps/dashboard/features/watcher/watcher.mjs:450` — specify cross-path arbitration and test a due resume against a queued plan in the same group.
- [Move integration] Moving `lastGate` behind an accessor changes its local shape, but the plan says to destructure it without updating its existing users. `queuedLaunch()` reads `lastGate.open` and `.reason`, and `launchRoutes()` currently wraps it in another function; a literal move loses the queued reason and returns a function instead of the gate result — `.plans/20261223-143555-group-slot-shares.md:127`, `apps/dashboard/features/launch/routes.mjs:631`, `apps/dashboard/features/launch/routes.mjs:799` — update both consumers and test the public accessor and queued reason.
- [Test coverage] The new endpoint tests cover success, 400 and foreign-Origin 403, but do not specify the required 404 coverage for GET and POST — `.plans/20261223-143555-group-slot-shares.md:202`, `apps/dashboard/server.mjs:701` — add server tests for the applicable not-found routing behavior for both methods; identify 401 as inapplicable to this local access model.

### Non-blocking concerns

- [Caching] A share refusal is cached for the rest of a watcher tick even if another group starts during that tick. A later project in the refused group can therefore miss a now-available turn until the next tick — `.plans/20261223-143555-group-slot-shares.md:150`, `apps/dashboard/features/watcher/watcher.mjs:703` — invalidate or recheck the cached refusal after a start, or document and test the delay.
- [Settings] The form saves shares before later settings and the registry, but the plan does not explicitly say to update the saved share baseline after a successful POST. A later failure can cause a retry to resend an already saved order — `.plans/20261223-143555-group-slot-shares.md:162`, `apps/dashboard/features/settings/panel.js:1` — specify the baseline update and test a later save failure.

### Edge cases the plan should address

- A due usage-limit resume competes on its first eligible check, including after a prior non-gate hold.
- A paused run has an archived plan and an existing worktree.
- The queue is disabled when Resume all is pressed.
- A due resume and a queued new plan belong to the same group.
- A group’s share refusal becomes stale after another group starts during the same watcher tick.
- The empty-string group wins a turn: distinguish it from the `null` “no turn” result.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261223-143555-group-slot-shares.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Derive usage-limit resume readiness from the actual due and hold conditions, rather than only a previously saved gate hold. Add a test for a resume’s first eligible check and one after a non-gate hold. (evidence: .plans/20261223-143555-group-slot-shares.md:132; apps/dashboard/features/watcher/watcher.mjs:476; apps/dashboard/features/watcher/limit-resume.mjs:59)
2. Include eligible paused runs with archived plans and existing worktrees in the share picture. Test their competition with another group. (evidence: .plans/20261223-143555-group-slot-shares.md:132; apps/dashboard/routes/project-runs.mjs:353; apps/dashboard/features/launch/routes.mjs:576)
3. Cover Resume all when the launch queue is disabled, or ask the owner to decide whether that path is excluded. Add a queue-disabled test. (evidence: apps/dashboard/features/pause-all/routes.mjs:86; .plans/20261223-143554-global-conductor-parent.md:35)
4. Specify arbitration that gives a due stopped run priority over a new plan in the same group across the watcher and launch line. Test that competition. (evidence: .plans/20261223-143555-group-slot-shares.md:38; apps/dashboard/features/launch/routes.mjs:489; apps/dashboard/features/watcher/watcher.mjs:450)
5. Update queuedLaunch() and the launchRoutes() return object for the moved lastGate accessor. Test both the returned gate result and the queued reason. (evidence: .plans/20261223-143555-group-slot-shares.md:127; apps/dashboard/features/launch/routes.mjs:631; apps/dashboard/features/launch/routes.mjs:799)
6. Add server tests for applicable not-found routing behavior for GET and POST /api/group-shares, and identify 401 as inapplicable to the local access model. (evidence: .plans/20261223-143555-group-slot-shares.md:202; apps/dashboard/server.mjs:701)

SHOULD FIX:
1. Invalidate or recheck a cached group share refusal after a start in the same watcher tick, or document and test the resulting delay. (evidence: .plans/20261223-143555-group-slot-shares.md:150; apps/dashboard/features/watcher/watcher.mjs:703)
2. Update the form’s saved share baseline immediately after a successful shares POST, and test a later settings-save failure. (evidence: .plans/20261223-143555-group-slot-shares.md:162; apps/dashboard/features/settings/panel.js:1)

ADD THESE EDGE CASES:
- A due usage-limit resume competes on its first eligible check, including after a prior non-gate hold.
- A paused run has an archived plan and an existing worktree.
- The queue is disabled when Resume all is pressed.
- A due resume and a queued new plan belong to the same group.
- A group’s share refusal becomes stale after another group starts during the same watcher tick.
- The empty-string group wins a turn: distinguish it from the null “no turn” result.

Do not change anything the validation did not flag.
```