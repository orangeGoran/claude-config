**Validation round:** 3

## Plan validation: 20261223-143555-group-slot-shares.md

**Verdict:** NEEDS REWORK

Checked against HEAD `c581e37d` (PR #480 and PR #481 merged). The design still fits. Two new parts of PR #480 break steps 8 and 2 as written, and one new part makes two statements about the plan view false. All other anchors that were checked still hold.

### Blocking issues

- [Discrepancy: moved code] Step 8 moves only `refreshOrder(projects)` to `start-ready.mjs`, but PR #480 gave it a shared variable of `watcherRoutes()` — `apps/dashboard/features/watcher/watcher.mjs:662` reads `goUnfetched`, which is declared at `:672` and written by `watchProject()` at `:549` and `:553`. — In the new file `goUnfetched` is not defined. The `ReferenceError` is thrown inside the `try` and `catch { return order; }` at `:665` hides it: with a saved start order and one go plan with no hold, `ctx.startReady` is never updated and the order is never pruned. The dragged start order then works on old data, with no log line. `startReadyReader(ctx)` returns only a function, so the plan has no place for the map. — Move the map too: for example `startReadyReader(ctx)` returns `{ refreshOrder, goUnfetched }`, and `watchProject()` uses that map. Update step 8 and the Wiring row of `startReadyReader(ctx)`.
- [Discrepancy: ready rule] `rowReady()` in step 2 gives true for each row with `launch.state` `queued`. PR #480 added holds of a plan in line: a paused sprint, a question for the PO, the merge wait, or a failed fetch — `apps/dashboard/features/launch/routes.mjs:566-569` keeps such a plan in line, and `queuedLaunch()` gives the reason as `launch.held` (`:658`). `refreshOrder()` already leaves these plans out (`watcher.mjs:655`). — This breaks rule 2 of the plan ("at least one of its plans can start now"). Example: the only `beta` plan in line belongs to a paused sprint. `beta` counts as ready, so each `acme` plan says `waits for beta` and a free slot stays empty for up to 5 minutes. — In step 2, make `rowReady()` false for `queued` with a non-empty `launch.held`. Add the unit case, and one server test (the pattern is `features/watcher/watcher-line-holds.test.mjs:44`).

### Non-blocking concerns

- [Discrepancy: plan view] The plan says that the plan view shows no reason for a plan with met `Waits for:` lines (Browser test table, third row, and the decision "The plan view shows no new reason …"). This is false now — `apps/dashboard/features/plans/plan-detail.js:117` and `:149` show `not started: <slotReason>` for a go plan and for a plan with met waits (tests: `test/panes.test.mjs:289-291`). — Step 13 thus shows the share text there with no more code. Correct the table (go plan: the line `not started: …` and the chip; met waits: the line `not started: …`), and rewrite or remove the decision.
- [Breaking changes: new consumer] `slotReason()` has a new consumer — `apps/dashboard/features/epics/epics.mjs:5`, `:70` and `:84` use it as the reason of a ticket in `GET /api/epics` and `dash epics`. The text changes there too. — Name it in Breaking changes and in the "Same in every place" part. Add `apps/dashboard/features/epics/epics.test.mjs` to How to verify.
- [Step 7: place of the share check] "After the `act` checks and before `ctx.fence()`" is not exact any more — `features/launch/routes.mjs:556` now has `const seen = await holds.check(proj, item, cache);` between them, and it runs a `git fetch`. — Say "directly before `holds.check()`", so a plan that waits for a share costs no fetch.
- [Measurement] Step 8 says `watcher.mjs` has 795 lines. — `wc -l` gives 800. The move removes about 35 lines, so the result still stays below 800. Correct the number.
- [How to verify] The tests of the code that PR #480 added are not in the list — `features/watcher/watcher-line-holds.test.mjs`, `features/launch/line-holds.test.mjs` and `test/panes.test.mjs` cover the line, `lineHeld()` and the `not started:` line that steps 7, 8 and 13 change. — Add the three files.

### Edge cases the plan should address

- A go plan whose start fetch failed (`watcher.mjs:549`): its row has no hold field, so `rowReady()` gives true and other groups wait up to the hold time of rule 8. `refreshOrder()` leaves it out for `GATE_FRESH_MS`. Use the same map, or say that rule 8 covers this case.
- `launch.held` is kept only for `GATE_FRESH_MS` (`features/launch/line-holds.mjs:96-99`). After a long closed gate the held plan looks ready again, so the first open check can give its group the turn and start nothing. The next check is right. Say that this is accepted.
- A start fetch that fails while a group has the turn: no run starts and the hold time goes on, as rule 8 says.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (`goUnfetched`, the line count, the plan view)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (`features/epics/epics.mjs` is missing)
- [ ] Wiring & registration matches the code (`startReadyReader(ctx)` must also share `goUnfetched`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (401 and 404 do not apply, with a reason)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38`)
- [x] Release note step present (or `no-changelog` justified)

Checked and still right: the twelve route rows (fourteen after the change), `LAUNCH_NEEDS` has every key that the new launch files read, the four start paths through `gateNow()`, the names that step 1 moves, the anchors of steps 9 to 12, the `settingsDirty` and Save order of `features/settings/panel.js`, the `launch` entry of `features/index.mjs`, no `KNOWN_USES` entry for the settings panel yet, the guide lines that step 20 quotes (`docs/plans-dashboard.md:215`, `:218`, `:232`, `:1124`, `:1531`), and the AGENTS.md rules that step 21 names.

Not verified (this review only reads): that the test commands pass, the waiting times in Context, and the file count of the lane line. A test run, the run records and a run of the lane check would prove them.

```
Update the plan at .plans/20261223-143555-group-slot-shares.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Step 8 and the Wiring row of startReadyReader(ctx): move the map goUnfetched together with refreshOrder(), and give it back to watchProject(), which writes it (for example startReadyReader(ctx) returns { refreshOrder, goUnfetched }). Without it the ReferenceError is hidden by the catch and startReady is never updated. (evidence: apps/dashboard/features/watcher/watcher.mjs:549, :553, :662, :665, :672)
2. Step 2, rowReady(): false for launch.state queued with a non-empty launch.held. Add the unit case and one server test: the only beta plan in line is held by a paused sprint, and the acme plan starts without a wait. (evidence: apps/dashboard/features/launch/routes.mjs:566-569 and :658, apps/dashboard/features/watcher/watcher.mjs:655)

SHOULD FIX:
1. Browser test table and the decision about the plan view: the plan view now shows "not started: <reason>" for a go plan and for a plan with met waits, so the share text shows there. (evidence: apps/dashboard/features/plans/plan-detail.js:117 and :149)
2. Breaking changes and "Same in every place": name features/epics/epics.mjs (GET /api/epics, dash epics) as a consumer of slotReason(), and add features/epics/epics.test.mjs to How to verify. (evidence: apps/dashboard/features/epics/epics.mjs:5, :70, :84)
3. Step 7: put the share check directly before holds.check(), so a waiting plan costs no git fetch. (evidence: apps/dashboard/features/launch/routes.mjs:556)
4. Step 8: watcher.mjs has 800 lines, not 795. (evidence: wc -l apps/dashboard/features/watcher/watcher.mjs)
5. How to verify: add features/watcher/watcher-line-holds.test.mjs, features/launch/line-holds.test.mjs and test/panes.test.mjs. (evidence: apps/dashboard/test/panes.test.mjs:289-291)

ADD THESE EDGE CASES:
- A go plan whose start fetch failed: leave it out of the ready plans with the same map, or say that rule 8 covers it.
- launch.held ends after GATE_FRESH_MS: after a long closed gate one check can give the turn to a group whose only plan is held.

Do not change anything the validation did not flag.
```
