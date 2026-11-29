## Plan validation (codex): 20261129-154300-project-picker.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Control flow] Picking a group opens its checklist only when no plan is selected and the Board is off. The parent decision requires a group pick to show its checklist, and `showChecklist()` already closes the plan and leaves the Board. As written, a group pick from either view leaves the old detail visible. Specify that an explicit group pick calls `showChecklist(g)` in both states, and test both paths. — [.plans/20261129-154259-project-picker-parent.md:14](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154259-project-picker-parent.md:14), [app.js:5522](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:5522), [plan:78](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:78)
- [History] The URL contract says an absent `proj` means all projects, but `readUrl()` is instructed to retain the stored scope when the parameter is absent. Back navigation to an all-projects history entry therefore retains the later scope and can rewrite that entry. Define separate startup and history behavior, with an unambiguous representation of all projects, and test reload and Back/Forward transitions. — [plan:29](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:29), [plan:79](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:79), [app.js:721](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:721)
- [Selection] Changing the picker while a plan from another project is open leaves `selected` unchanged. The prescribed `setScope()` hides that plan’s tab but leaves its detail visible; a later refresh calls `renderDetail()` and switches the scope back to the plan’s project. Define how a picker change handles an out-of-scope selection, and test that the pick survives refresh. — [plan:78](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:78), [plan:80](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:80), [app.js:4545](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4545)
- [State persistence] Removing `project` from the Board defaults does not remove it from saved state: the existing loader spreads every saved property into `boardF`, and `saveBoardF()` writes the whole object. This violates the plan’s contract that the field is no longer read or written. Update the loader and saver to retain only supported fields, with a migration test for an existing saved project filter. — [app.js:4955](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4955), [plan:31](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:31), [plan:89](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:89)
- [Tabs] `drawSessionTabs()` hides the entire strip when the scoped list is empty. Adding `+N other` without changing that condition makes the recovery button inaccessible when every open tab is outside the pick. Keep the strip visible when hidden tabs exist and test that case. — [app.js:4675](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4675), [plan:85](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:85)

### Non-blocking concerns

- [Verification] The served-page assertion that `id="bfProj"` is absent cannot establish that the Board filter was removed: the server inlines `app.js`, and the Board constructs that select dynamically. Test the rendered Board behavior or inspect the relevant source block instead. — [app.js:5049](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:5049), [server.mjs:4057](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4057), [plan:108](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:108)
- [Test isolation] The manual test dashboard command inherits the normal home directory, while the browser instructions allow changes through Settings. Specify a throwaway home and registry with made-up projects so the test does not modify the real registry. — [plan:125](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:125), [plan:138](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:138), [dashboard.test.mjs:1](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/dashboard.test.mjs:1)

### Edge cases the plan should address

- A scope becomes invalid after a project or group is removed — synchronize the fallback with storage and URL so reload and history remain consistent.
- A `?checklist=` link opens while a plan or Board is active — establish one owner for the checklist transition and avoid calling it twice.
- An all-projects selection has only out-of-scope tabs — keep the recovery control accessible.
- A saved Board filter contains the removed `project` field — preserve supported filters without writing the obsolete field back.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-154300-project-picker.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make an explicit group pick show its checklist when a plan is open or the Board is active, and test both paths. The parent requires the checklist and showChecklist already closes the plan and leaves the Board. (evidence: .plans/20261129-154259-project-picker-parent.md:14, apps/dashboard/page/app.js:5522, .plans/20261129-154300-project-picker.md:78)
2. Define unambiguous startup, reload and Back/Forward behavior for an absent proj parameter and the stored scope. Test transitions to and from all projects. (evidence: .plans/20261129-154300-project-picker.md:29, .plans/20261129-154300-project-picker.md:79, apps/dashboard/page/app.js:721)
3. Define how a picker change handles an open plan outside the new scope so its detail and hidden tab do not remain selected and a later refresh does not reverse the pick. Add a refresh test. (evidence: .plans/20261129-154300-project-picker.md:78, .plans/20261129-154300-project-picker.md:80, apps/dashboard/page/app.js:4545)
4. Change Board filter loading and saving to exclude the obsolete project field, and test migration of an existing saved filter. (evidence: apps/dashboard/page/app.js:4955, .plans/20261129-154300-project-picker.md:31, .plans/20261129-154300-project-picker.md:89)
5. Keep the session-tab strip visible when all open tabs are outside the scope, so the +N other control remains accessible, and test that case. (evidence: apps/dashboard/page/app.js:4675, .plans/20261129-154300-project-picker.md:85)

SHOULD FIX:
1. Replace the served-page absence assertion for bfProj with a check of rendered Board behavior or its source block: the server inlines the script that constructs the select. (evidence: apps/dashboard/page/app.js:5049, apps/dashboard/server.mjs:4057, .plans/20261129-154300-project-picker.md:108)
2. Specify a throwaway home and registry with made-up projects for the manual browser test, including Settings changes. (evidence: .plans/20261129-154300-project-picker.md:125, .plans/20261129-154300-project-picker.md:138, apps/dashboard/test/dashboard.test.mjs:1)

ADD THESE EDGE CASES:
- Synchronize URL and storage when a removed project or group invalidates the scope.
- Handle a checklist link with an open plan or active Board without duplicate checklist transitions.
- Show the recovery control when every open tab is outside the scope.
- Preserve supported Board filters when loading a saved filter that contains project.

Do not change anything the validation did not flag.
```