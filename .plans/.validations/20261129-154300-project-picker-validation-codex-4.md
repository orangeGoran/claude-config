## Plan validation (codex): 20261129-154300-project-picker.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The `?checklist=` instructions conflict. Step 6a keeps the “All projects” pick when opening a checklist, but step 13 says an existing checklist link always selects its group. A link opened with an all-projects scope therefore cannot produce the specified result. — `.plans/20261129-154300-project-picker.md:105`, `.plans/20261129-154300-project-picker.md:118` — Define a distinct rule for checklist links and cover both stored and explicit all-projects scopes.
- [History] The plan expects `/?view=board&checklist=acme-product` to close the Board without adding a history entry, but the existing `showChecklist()` clears `boardOn` and calls `renderEmptyDetail()`, which calls `syncUrl()`; the planned `syncUrl()` still pushes a change to `view`. The narrow-screen branch also gains a `syncUrl()` call. — `apps/dashboard/page/app.js:721`, `apps/dashboard/page/app.js:3919`, `apps/dashboard/page/app.js:5522`, `.plans/20261129-154300-project-picker.md:102` — Give the initial checklist-link transition an explicit replace operation and test Back behavior.
- [Concurrency] Step 11 says the `openLanes()` `finally` block clears the shared all-projects busy flag. A project request can finish while an all-projects request is still running, clearing that flag and allowing another all-projects request. — `apps/dashboard/page/app.js:3813`, `.plans/20261129-154300-project-picker.md:116` — Make the all-projects request own that flag and clear it only when that request finishes; test overlapping project and all-project requests.

### Non-blocking concerns

- [Verification] The browser test asks for a checklist action for another group, but its scratch registry defines only one group. — `.plans/20261129-154300-project-picker.md:151` — Add a second made-up group to the fixture for that flow.

### Edge cases the plan should address

- An all-projects lanes request overlaps a project lanes request and the project request finishes first — the all-projects button must remain disabled.
- A checklist link starts from an explicit `?proj=*` or a stored all-projects pick — the picker and checklist must follow one consistent rule.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-154300-project-picker.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define a distinct, consistent scope rule for ?checklist= links, including when the current or stored pick is all projects; reconcile steps 6a and 13 and add coverage. (evidence: .plans/20261129-154300-project-picker.md:105, .plans/20261129-154300-project-picker.md:118)
2. Make the initial ?checklist= transition replace the URL when it closes a Board or plan, so it does not create the history entry that syncUrl currently pushes for a view or selection change; cover wide and narrow screens and Back behavior. (evidence: apps/dashboard/page/app.js:721, apps/dashboard/page/app.js:3919, apps/dashboard/page/app.js:5522, .plans/20261129-154300-project-picker.md:102)
3. Make the all-projects lanes request own lanesAllBusy and clear it only when that request finishes; test a project request finishing while the all-projects request remains pending. (evidence: apps/dashboard/page/app.js:3813, .plans/20261129-154300-project-picker.md:116)

SHOULD FIX:
1. Add a second made-up group to the browser fixture for the flow that opens another group's checklist. (evidence: .plans/20261129-154300-project-picker.md:151)

ADD THESE EDGE CASES:
- An all-projects lanes request overlaps a project request, and the project request finishes first.
- A checklist link starts with an explicit ?proj=* or a stored all-projects pick.

Do not change anything the validation did not flag.
```