## Plan validation (codex): 20261211-175211-dashboard-chats-side-view.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Initialization] The plan initializes the Chats module after the activity bar, but the activity bar calls `applySide()` during initialization and the plan makes that call `renderChatSide()` when the saved view is Chats. The Chats module’s operations are not initialized yet, so reloading with that view saved can fail during page startup — `.plans/20261211-172344-dashboard-icon-bar.md:124`, `.plans/20261211-175211-dashboard-chats-side-view.md:159`, `.plans/20261211-175211-dashboard-chats-side-view.md:163` — initialize the Chats operations before the first render, or defer that render until both modules are ready.
- [Wiring] `appStatus()` is instructed to call `chatGroups(state)`, but the specified `app.js` import omits `chatGroups` — `.plans/20261211-175211-dashboard-chats-side-view.md:153`, `.plans/20261211-175211-dashboard-chats-side-view.md:163` — import the exported helper and test the hook’s execution.
- [Integration] The sprint row calls `ckShowSprint()` immediately after `showChecklist()`. `showChecklist()` starts an asynchronous checklist render and returns; `ckShowSprint()` starts another render before the first completes. On narrow screens the checklist body is `#logbody`, while the plan passes `#detail`, so it invalidates the wrong body’s cache — `apps/dashboard/page/js/checklist/panel.js:25`, `apps/dashboard/page/js/checklist/panel.js:47`, `apps/dashboard/page/js/checklist/view.js:253`, `.plans/20261211-175211-dashboard-chats-side-view.md:48` — define a single sequenced navigation path that targets the active checklist body and test rapid group and sprint changes at both widths.
- [Headless command] Step 21 requires a `node -e` measurement, but no matching headless allow rule is present in the checked project settings or fixed run rules — `.plans/20261211-175211-dashboard-chats-side-view.md:169`, `.claude/settings.json:33`, `.claude/scripts/auto-pipeline.sh:76` — replace it with an allowed project command or arrange an explicit owner-managed allow rule before the run. The review cannot inspect user or local settings.

### Non-blocking concerns

- [Performance] The new state build calls `sprintsState()` for every group, including its ended-sprint reports, before filtering to live sprints — `apps/dashboard/routes/sprints.mjs:220`, `apps/dashboard/routes/sprints.mjs:231`. The planned measurement uses one small group; include a representative history-heavy case to assess refresh cost.
- [Dependency] The activity-bar files and symbols are specified by an unmerged prerequisite and cannot yet be verified against its implementation — `.plans/20261211-175211-dashboard-chats-side-view.md:29`. Recheck wiring after that plan merges.

### Edge cases the plan should address

- Reload with Chats saved as the selected side view — initialization must complete before the first Chats render.
- Open a sprint on a narrow screen, then quickly select a sprint in another group — the latest selection must win and invalidate the drawer’s cache.
- A group with substantial ended-sprint history — live summaries should not make the five-second refresh unacceptably slow.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-175211-dashboard-chats-side-view.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Initialize the Chats module’s operations before the activity bar can render the saved Chats view, or defer that first render until both modules are ready; add a reload test for that state. (evidence: .plans/20261211-172344-dashboard-icon-bar.md:124, .plans/20261211-175211-dashboard-chats-side-view.md:159, .plans/20261211-175211-dashboard-chats-side-view.md:163)
2. Export and import chatGroups for appStatus(), and test that the hook executes with the new counts. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:153, .plans/20261211-175211-dashboard-chats-side-view.md:163)
3. Specify a sequenced sprint navigation path that uses the active checklist body, including #logbody on narrow screens, and prevents stale renders from winning. Test rapid changes of group and sprint at both widths. (evidence: apps/dashboard/page/js/checklist/panel.js:25, apps/dashboard/page/js/checklist/panel.js:47, apps/dashboard/page/js/checklist/view.js:253, .plans/20261211-175211-dashboard-chats-side-view.md:48)
4. Replace the step 21 node -e measurement with an allowed project command, or arrange an explicit owner-managed allow rule before the headless run. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:169, .claude/settings.json:33, .claude/scripts/auto-pipeline.sh:76)

SHOULD FIX:
1. Measure or bound the refresh cost for a group with substantial ended-sprint history, because sprintsState builds ended reports before the proposed live-status filter. (evidence: apps/dashboard/routes/sprints.mjs:220, apps/dashboard/routes/sprints.mjs:231)
2. Recheck the activity-bar symbols and initialization wiring after the prerequisite plan merges. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:29)

ADD THESE EDGE CASES:
- Reload with Chats saved as the selected side view.
- Open a sprint on a narrow screen, then quickly select a sprint in another group.
- Refresh a group with substantial ended-sprint history.

Do not change anything the validation did not flag.
```