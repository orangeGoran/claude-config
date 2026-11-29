## Plan validation (codex): 20261129-154300-project-picker.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The group-pick branch returns through `showChecklist()` before the planned `drawScopeBtn()` and history-push setup. On narrow screens, `showChecklist()` also returns without calling `renderEmptyDetail()` or `syncUrl()`. The picker label, URL, and history can therefore remain stale after a group pick. — [.plans/20261129-154300-project-picker.md:95](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:95), [app.js:5522](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:5522) — Set the push intent and update the picker before either branch, and ensure both desktop and narrow checklist paths synchronize the URL once.

- [History] `scopeFromUrl(null, stored, true)` restores the stored pick whenever `proj` is absent, but `syncUrl()` removes `proj` for “All projects.” Reloading an explicitly selected all-projects history entry can therefore restore a different stored pick. The same ambiguity affects ordinary links without `proj`. — [.plans/20261129-154300-project-picker.md:92](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:92), [app.js:721](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:721) — Give explicit all-projects entries a distinguishable URL representation and specify startup and Back/Forward behavior for it.

- [Integration] Automatic scope switching in `renderDetail()` redraws the picker and sidebar, but does not redraw the Board. An alert or link opened while the Board is visible can leave its cards filtered to the old project until another redraw. — [.plans/20261129-154300-project-picker.md:102](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:102), [app.js:4998](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4998) — Make the scope-switch path redraw every affected view, including the Board, and test an alert while the Board is open.

- [Integration] The scout path assigns `projScope = ''` directly and opens the Board without updating the picker button or session tabs. The Board can show all projects while the header and tabs still show the previous scope. — [.plans/20261129-154300-project-picker.md:111](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:111), [app.js:5145](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:5145) — Route this change through a shared scope update that redraws all affected controls without unintended checklist or history effects.

### Non-blocking concerns

- [Verification] The plan relies on a browser test for the central view and history behavior, but “How to verify” contains no instruction to execute or record that test. The listed automated tests cover pure functions and served markup. — [.plans/20261129-154300-project-picker.md:143](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154300-project-picker.md:143) — Add the browser test as an explicit verification step and record its results.
- [Verification] The review could not verify the live dashboard, browser layout, or runtime behavior because the skill permits reading only. Browser execution would prove those claims. Git’s file-list command returned the rules files but also emitted sandbox cache errors.

### Edge cases the plan should address

- Reload an explicit “All projects” entry after another window stores a project pick.
- Pick a group at 390 px, then use Back and Forward; check the picker, checklist, URL, and tabs.
- Open an alert from another project while the Board is visible.
- Open the scout’s “every proposal” link while a project pick hides tabs.
- Pick a scope while `selected` points to an item removed by a state refresh; `find(selected)` can return no item.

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
- [x] “How to verify” commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-154300-project-picker.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Set the history-push intent and redraw the picker before the group-pick branch returns, and synchronize the URL once on both desktop and narrow checklist paths. Add coverage for both paths. (evidence: .plans/20261129-154300-project-picker.md:95; apps/dashboard/page/app.js:5522)
2. Give an explicit “All projects” history entry a URL representation that is distinguishable from an absent proj parameter, and specify startup and Back/Forward behavior. Test a reload after another window stores a project pick. (evidence: .plans/20261129-154300-project-picker.md:92; apps/dashboard/page/app.js:721)
3. Redraw the Board and all other affected views when renderDetail switches scope for a link or alert. Add a test for an alert while the Board is open. (evidence: .plans/20261129-154300-project-picker.md:102; apps/dashboard/page/app.js:4998)
4. Route boardWithTag’s reset to all projects through a shared scope update that refreshes the picker and session tabs without unintended checklist or history effects. (evidence: .plans/20261129-154300-project-picker.md:111; apps/dashboard/page/app.js:5145)

SHOULD FIX:
1. Add the browser test to “How to verify” as an explicit step and record its results, since the automated harness does not execute view behavior. (evidence: .plans/20261129-154300-project-picker.md:143)

ADD THESE EDGE CASES:
- Reload an explicit “All projects” entry after another window stores a project pick.
- Pick a group at 390 px, then use Back and Forward; check the picker, checklist, URL, and tabs.
- Open an alert from another project while the Board is visible.
- Open the scout’s “every proposal” link while a project pick hides tabs.
- Pick a scope while selected points to an item removed by a state refresh; find(selected) can return no item. (evidence: apps/dashboard/page/app.js:200)

Do not change anything the validation did not flag.
```