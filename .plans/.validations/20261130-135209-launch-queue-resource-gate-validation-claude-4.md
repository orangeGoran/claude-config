**Validation round:** 4

## Plan validation: 20261130-135209-launch-queue-resource-gate.md

**Verdict:** APPROVE WITH CHANGES

The round 3 edits check out against the code: `randomBytes` (server.mjs:32 imports only `createHash`), `ch.bg` (a `Set`, server.mjs:4006; `chatting` uses `bg.size` at :619), the step 6 comment and `WATCH_LIMIT` uses (server.mjs:2408, 2859, 2863, 2883), the `'skip'/'stop'/'started'` callback (the `continue` points at :2863-2883), the 404 fallthrough (:4910), the POST placement before :4864, `detached: true` + `child.unref()` (D13, :835/:853), `canAutoLaunch()` `plan.launch == null` (watch.mjs:113) and step 4 `!p.launch` (:2821). Every step 19 text exists as quoted (130001:12, :29, :36, :218; 150001:14, :51, :161; hands-off parent:118; conductor parent:28, :30; orchestrator parent:70). One new blocking finding remains: the line drops some manual launches that work today, and it drops them without telling the owner.

### Blocking issues
- [Edge cases / behavior change] `itemAction()` returns `'drop'` for a plan that has any `run` or the status `parked` (step 3, D11). A manual launch of such a plan works today, and after this change it is removed with no message on the page. Evidence:
  - The page shows "▶ Launch now" for a parked plan. Only `proposed` is filtered (`apps/dashboard/page/app.js:1106`); the launch button is at `app.js:1128-1134`.
  - The sidebar checkbox ("▶ Launch queued") is disabled only for `live`, starting, `worktree` and archived plans (`app.js:555`). So a plan that has a report but no worktree can be launched. Examples: a CLEANED run, or a failed run that was cleaned up.
  - `pipelineRunInfo()` gives a non-null `run` whenever the report file exists (`server.mjs:443-455`).
  - The launcher does not refuse a plan just because it has a report. Its SKIP checks are the plan file, the worktree, the branch, `origin/<base>` and preflight (`.claude/scripts/auto-pipeline.sh:702-721`).
  - Today a plan with a worktree also gets a visible "⚠ didn't start" with the SKIP reason (`server.mjs:845-846`). With this plan it only gets a line in the server log.

  Why it breaks: the owner's explicit launch silently does nothing. The watcher's guards (`canAutoLaunch()`: no run, not parked) are for automatic starts, and the plan applies them to manual launches without saying so. No earlier round raised this. Fix:
  - (a) For a line item, `'drop'` only when the plan is gone, archived or proposed, is `live`, has a `worktree`, or has a run that counts as running (the `runningCount()` rule: a fresh RUNNING report). A finished, failed or CLEANED report, and the status `parked`, do not drop the item, as today. The owner's launch is the go.
  - (b) Every drop also sets `launches.set(key, { state: 'failed', at: Date.now(), output: 'removed from the launch line: <reason>' })`, so the row shows "⚠ didn't start" with the reason, as a SKIP does today.
  - (c) Update D11, step 3, step 6, the `itemAction` unit tests and the docs bullet, and add a server test: a parked plan, and a plan with a CLEANED report and no worktree, both start from the line.

### Non-blocking concerns
- [Cross-reference] The test "A resume closes the gap" runs "on the gap server (gap 3000)", but the test "The gap" ends with "Stop that server with `stop(child)`" (plan line 162 vs 166). Keep that server running for both tests (stop it in the second one's `finally`), or start a new gap server in the second test.
- [Test / title mismatch] The test "A chat with a background task holds its plan" (line 169) starts a busy turn. The fake `claude` cannot make a background task (`apps/dashboard/test/watcher.test.mjs:63-77`), so the test proves `busy`, not `bg`. Rename it "A busy chat holds its plan in line". State that `bg` is covered by the `itemAction` unit test and by the re-check in step 6.
- [Step vs decision] D11 and the test "A drop leaves a trace" want the log line `launch queue: removed <project>/<slug>: <reason>` when the project is no longer registered. Step 6 logs only in the `'drop'` branch; its "no project, no pipeline, or no plan file" branch only calls `removeItem()`. Add the log line (and the `failed` launch entry from B1 when a row exists) in that branch too.
- [Edge case] In the step 6 no-await block, a plan whose `launches` state is `starting` makes the walk `return`. One example is a ⟳ Resume of a plan that is also in line. The whole line then stops for the launcher's preflight (worktree + install). Let `itemAction()` treat `plan.launch?.state === 'starting'` as `'wait'` (skip, D11), and keep the `return` only for a change during the awaits.
- [Contracts] The contract says `mode` is "at most 40 characters matching `/^[A-Za-z0-9._-]+$/`, else the project's default mode". No step says who cleans it: step 10 passes the request's `mode` to `writeItem()` unchanged, and `queueOrder()` (step 3) does not check it. Say in step 10 that a bad `mode` is saved as `null` (the default through `modeFlag()`, `server.mjs:858-861`).
- [Contracts] The contract skips an item "whose file name is not equal to `slug`". `queueOrder()` cannot see file names, and step 4 `readQueue()` does not name the check. Say that `readQueue()` keeps only an item whose folder name equals `project` and whose file name equals `slug + '.json'`.
- [Test detail] Step 13 validates the project before it gives 409. So the watcher-off 409 case (line 167) must post a project that is registered in that server's HOME (`web26`, `watcher.test.mjs:665`); otherwise it gets 400. Name that body in the test.
- [Test isolation] The cap is now global, so every registered project with a fresh RUNNING report counts, and `position` counts every item in the line. The new tests (cap 2 batch, `position: 1`) depend on a clean line and on no leftover RUNNING reports. Each new queue test should unregister its projects and remove its items in its `finally`, as the existing tests do (`watcher.test.mjs:415`, `:434`).
- [Docs] The new bullet in step 18 drops the definition from `docs/plans-dashboard.md:418` ("A plan runs when its run is live, when it is starting, or when its report says it is running and changed in the last 30 minutes"). Keep that definition in the "Launch queue" section, because the cap counts by it.
- [Page] The pinned "running now" strip (`renderList()`, `launching = inPick.filter(starting)`, `app.js:657`) is not in the step 14 list. Say whether plans in line show there or not, so the implementer does not guess.

### Edge cases the plan should address
- The owner launches a parked plan, or a plan with a CLEANED or failed report and no worktree. Today it starts; it must not vanish from the line silently (B1).
- A plan in line is resumed by hand. Its `starting` state must not stop the whole line during preflight.
- A drop of any kind (unregistered project, plan file gone, worktree) must leave a trace in the row, not only in the server log.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (manual launches silently get the watcher's no-run / not-parked guards, B1)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (mode and file-name checks need a named step, non-blocking)
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-135209-launch-queue-resource-gate.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Stop dropping manual launches that work today. In step 3 itemAction() and D11: for a line item, return 'drop' only when the plan is gone, archived or proposed, is live, has a worktree, or has a run that counts as running (the runningCount() rule: a fresh RUNNING report). A finished, failed or CLEANED report and the status parked do not drop the item: the owner's launch is the go, and today the page offers "▶ Launch now" for a parked plan and the checkbox for a plan with a report and no worktree. Every drop also sets launches.set(key, { state: 'failed', at: Date.now(), output: 'removed from the launch line: <reason>' }), so the row shows "⚠ didn't start" with the reason, as a launcher SKIP does today. Update step 6, the itemAction unit tests, the docs bullet, and add a server test: a parked plan and a plan with a CLEANED report and no worktree both start from the line. (evidence: apps/dashboard/page/app.js:555, :1106, :1128-1134; apps/dashboard/server.mjs:443-455, :845-846; .claude/scripts/auto-pipeline.sh:702-721)

SHOULD FIX:
1. Make "A resume closes the gap" use a gap server that still runs: keep the server of "The gap" running for both tests, or start a new one. (evidence: plan Tests, "The gap" stops it with stop(child))
2. Rename "A chat with a background task holds its plan" to "A busy chat holds its plan in line", and say that bg is covered by the itemAction unit test and the step 6 re-check; the fake claude cannot make a background task. (evidence: apps/dashboard/test/watcher.test.mjs:63-77)
3. In step 6, log "launch queue: removed <project>/<slug>: <reason>" also in the "no project, no pipeline, or no plan file" branch, as D11 and the test "A drop leaves a trace" need. (evidence: plan step 6)
4. Let itemAction() return 'wait' when plan.launch?.state === 'starting' (for example a resume of a plan in line), so the step 6 no-await `return` does not stop the whole line during the preflight. (evidence: apps/dashboard/server.mjs:826-853)
5. In step 10, save a mode that is not a string of at most 40 characters matching /^[A-Za-z0-9._-]+$/ as null (the default through modeFlag()), as the Contracts say. (evidence: apps/dashboard/server.mjs:858-861)
6. In step 4 readQueue(), keep only an item whose folder name equals project and whose file name equals slug + '.json', as the Contracts say. (evidence: plan Contracts, files bullet)
7. In the watcher-off 409 case, post a project that is registered in that server's HOME (web26); step 13 gives 400 first for an unknown project. (evidence: apps/dashboard/test/watcher.test.mjs:665)
8. Have each new queue test unregister its projects and remove its items in a finally, because the cap and position count all projects and the whole line. (evidence: apps/dashboard/test/watcher.test.mjs:415, :434)
9. Keep the "a plan runs when …" definition from the old docs bullet in the new "Launch queue" section. (evidence: docs/plans-dashboard.md:418)
10. In step 14, say whether plans in line show in the pinned "running now" strip of renderList(). (evidence: apps/dashboard/page/app.js:657)

ADD THESE EDGE CASES:
- The owner launches a parked plan, or a plan with a CLEANED or failed report and no worktree: it starts from the line, as today.
- A plan in line is resumed by hand: the line skips it and does not stop.
- Every drop leaves a trace in the row ("⚠ didn't start" with the reason), not only in the server log.

Do not change anything the validation did not flag.
```
