**Validation round:** 2

## Plan validation: 20261223-143555-group-slot-shares.md

**Verdict:** APPROVE WITH CHANGES

All round 1 fixes were checked against the code. They hold, with one regression (the blocking item below, from the fixes F1 and F2 together).

### Blocking issues

- [Edge case: stale state] A due auto-resume can stay in `dueResumes` for ever and make its group ready with no plan that can start — the loop of step 6a reads only `plans`, the rows that are not archived (`apps/dashboard/features/watcher/watcher.mjs:108` and `:479`), so `noteDue(key, false)` of step 9 never runs for a plan that moved to `done/`. Step 2 makes `rowReady()` true for an archived row whose key is in `resumeKeys` and that has a worktree, and an archived row has a real `worktree` value (`apps/dashboard/routes/project-runs.mjs:381`). Example: a due `beta` resume waits for the gate, the owner merges its PR, the plan moves to `done/` and the worktree stays until Clean up. — `beta` counts as ready until the server restarts: plans of other groups say `waits for beta` and wait up to 5 minutes, again after each change of the ready list of `beta`, for a run that nothing resumes. — Accept an archived row only for the keys of Pause all, not for `dueResumes` (for example two sets, or remove the due key when its row is archived or missing in `gateNow()`), and add a test.

### Non-blocking concerns

- [Discrepancy: rule 8 and `nextHolds()`] Rule 8 counts the time while it is the group's turn. Step 2 drops a young record only when the gate is closed, the ready list changed or the group started a run. A group that had the turn one time and then lost it to an earlier group keeps its old `since` while the gate is open at each check. After `holdMs` it is skipped at once when the turn comes back, so a group at its share gets the slot first. The 30 s gap often closes the gate and hides this, but not always. — plan lines 39 and 139 — When the gate is open, also drop each record younger than `holdMs` whose group did not get the turn in this check. Add a unit test: turn of `beta`, turn of `acme` for longer than `holdMs`, turn of `beta` again gives no skip.
- [Tests that read the source] `test/workers-card.test.mjs:99` needs the text `workersDirty() || (!!line && budgetVal !== budgetSaved) || budgetBadInput();` with the `;` at the end, `test/budget-card.test.mjs:97` needs its last part, and `test/workers-card.test.mjs:95` needs the exact import line of `workers-card.js`. Step 17 says only "Add the card to `settingsDirty`". A new term at the end breaks both files, and neither is in How to verify. — Say in step 17: put the new term before `workersDirty()` (`features/settings/panel.js:281-283`) and do not change that import line. Add `test/workers-card.test.mjs`, `test/budget-card.test.mjs` and `test/page-modules-b.test.mjs` (it runs `openSettings()`) to How to verify.
- [Test harness] The server tests use an own server with its own HOME, but `goRepo()` has no HOME argument and registers the project in the registry of the main test server (`features/watcher/watcher-helpers.mjs:538-550`, `register()` at `:156`). `resetGate()` also works only on the main server (`:221`). As written, the own server does not know the `beta` project of the go test. — Say in Tests: after `goRepo()`, remove the project from the main registry and call `register([{ name, root, group }], h)` for the own HOME; pass the port and HOME to `setCap()`, `launchGo()`, `plan()`, `watchJson()` and `queueDir()`.
- [Text is wrong: a group with 0 slots] Rule 10 and the card foot say that a group with 0 slots waits only for a group before it. By rule 3 it also waits for each ready group after it that is below its share. Example: `gamma` with the weight 0 is first in the order and `beta` has 0 of 2 slots: `beta` goes first. — plan lines 41 and 167 — Write: "A group with 0 slots starts only when no group below its share waits and no group above it waits."
- [Docs: current state] Step 20 misses lines that become wrong or incomplete: `docs/plans-dashboard.md:215` ("The line starts the plans in the order you launched them"), `:218` ("the first check that finds the gate open starts its plan"), `:232` (the row reason) and the list of holds of a met plan at `:1124`. — Name these four places in step 20.
- [Docs: stale example] `apps/dashboard/AGENTS.md:27` gives `DASH_GATE_SLOW_MS` in `features/launch/routes.mjs` as its example. Step 1 moves that read to `gate.mjs`. — Update the example in step 21.
- [Consistency: rule 5 in step 9] Step 10 lets a plan of the start order pass the cached share wait (`order.includes(planKey)`). Step 9 does not have this exception, although `shareWait()` has it. It has almost no effect today, because `refreshOrder()` drops the keys of stopped runs (`features/watcher/watcher.mjs:661`). — Use the same condition in both steps.
- [Settings] When `/api/launch-gate` cannot be read, `gateMax` is null (`features/settings/panel.js:224`) and the card shows `–` for every group, although the answer of `/api/group-shares` has `maxRuns`. — Use that `maxRuns` when `gi` is null.

### Edge cases the plan should address

- A due auto-resume whose plan moves to `done/`, whose file is deleted, or whose project leaves the registry — its key must not keep the group ready (see the blocking item).
- A group that loses the turn to an earlier group and gets it back later — the 5 minutes must start again.
- A run that Pause all stopped and whose plan is in `done/` — archived rows have no `resumeHeld` field (`routes/project-runs.mjs:377-388`), so its plan view shows no reason. Say that this is accepted, or add the field.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (401 and 404 do not apply, with a reason)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (four lines of the guide and one example of AGENTS.md become stale)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `.claude/settings.json:38`; no deny rule matches)
- [x] Release note step present (or `no-changelog` justified)

Not verified (this review only reads): that the test commands pass, and the counts from the run records in Context. A run of the listed commands and a read of the records would prove them.

```
Update the plan at .plans/20261223-143555-group-slot-shares.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Steps 2, 5 and 9: a key in dueResumes must not make an archived or missing plan ready. Accept an archived row only for the keys of Pause all, or remove the due key in gateNow() when its row is archived or missing. Add a test: a due resume whose plan moves to done/ with its worktree still there leaves its group not ready. (evidence: apps/dashboard/features/watcher/watcher.mjs:108 and :479, apps/dashboard/routes/project-runs.mjs:381)

SHOULD FIX:
1. Step 2, nextHolds(): when the gate is open, also drop each record younger than holdMs whose group did not get the turn in this check, so the time counts only while it is the group's turn (rule 8). Add the unit test. (evidence: plan lines 39 and 139)
2. Step 17: put the new term of settingsDirty before workersDirty() and keep the import line of workers-card.js as it is. Add test/workers-card.test.mjs, test/budget-card.test.mjs and test/page-modules-b.test.mjs to How to verify. (evidence: apps/dashboard/test/workers-card.test.mjs:95 and :99, apps/dashboard/test/budget-card.test.mjs:97)
3. Tests: goRepo() registers in the main HOME. Say that the test moves the project to the registry of the own HOME with unregister() and register(entries, h), and passes the port and HOME to the helpers. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:156 and :538-550)
4. Rule 10 and the card foot of step 15: a group with 0 slots also waits for each ready group below its share, also one after it in the order. (evidence: plan lines 34, 41 and 167)
5. Step 20: also update the lines about the order of the line, the shared gate of a Waits for start, the row reason, and the list of holds of a met plan. (evidence: docs/plans-dashboard.md:215, :218, :232, :1124)
6. Step 21: change the example of the envMs() rule to features/launch/gate.mjs. (evidence: apps/dashboard/AGENTS.md:27)
7. Step 9: let a plan of the start order pass the cached share wait, as step 10 does. (evidence: plan lines 157 and 160)
8. Step 17: use maxRuns of the /api/group-shares answer when /api/launch-gate cannot be read. (evidence: apps/dashboard/features/settings/panel.js:224)

ADD THESE EDGE CASES:
- A due auto-resume whose plan moves to done/, is deleted, or whose project leaves the registry.
- A group that loses the turn to an earlier group and gets it back later: the hold time starts again.
- A run stopped by Pause all whose plan is in done/: its row has no resumeHeld field, so say that no reason shows, or add the field.

Do not change anything the validation did not flag.
```
