## Plan validation (codex): 20261129-154300-project-picker.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Checklist state] The proposed `showChecklist()` changes scope only for a single-project pick. With a group pick, an explicit checklist action for another group leaves `projScope` on the old group, while `showChecklist(group)` changes `checkGroup`. The picker and sidebar can therefore show one group while the checklist shows another. — `.plans/20261129-154300-project-picker.md:104`; `apps/dashboard/page/app.js:5522` — Switch to the requested group when it differs from the current group scope, and cover this transition in the tests.
- [Missing group] A checklist action from an ungrouped single project can produce `group:` plus an undefined group. The existing checklist handles no available group by showing guidance instead. — `.plans/20261129-154300-project-picker.md:104`; `apps/dashboard/page/app.js:5548` — Only set a group scope when a valid group exists; specify and test the no-group behavior.
- [History and narrow screens] The plan says Back and Forward restore the checklist drawer, but the proposed `popstate` changes only redraw the scope button and tabs. The existing listener calls `renderDetail()`, while the narrow-screen drawer opens only through `showChecklist()`; it does not restore or close that drawer from history. — `.plans/20261129-154300-project-picker.md:101`; `apps/dashboard/page/app.js:742`; `apps/dashboard/page/app.js:5526` — Define how history restores and closes the drawer without adding another history entry, and test both directions.
- [Selection and view wiring] When a picker change removes the selected plan and no in-scope tab exists, `setProjScope()` calls `renderEmptyDetail()` without `applyView()`. On the Board, `applyView()` owns the panel and detail visibility, so the old plan panel can remain visible after `selected` becomes null. — `.plans/20261129-154300-project-picker.md:100`; `apps/dashboard/page/app.js:4980` — Apply the view after changing selection and test a Board panel whose plan becomes out of scope.
- [Checklist startup] For `?checklist=<group>` with `?view=board`, the proposed `setProjScope(..., 'pick')` deliberately keeps the Board open and does not call `showChecklist()`. This contradicts the existing notification link’s purpose and the plan’s claim that the call shows the checklist once. — `.plans/20261129-154300-project-picker.md:100`; `.plans/20261129-154300-project-picker.md:115`; `apps/dashboard/page/app.js:5988` — Give an explicit checklist link a path that opens the checklist, including when the Board is active, and test that combination.

### Non-blocking concerns

- [Verification] The browser scenarios are detailed, but the available Node harness does not execute them. Their results, including header measurements and navigation behavior, remain unverified until a browser run. — `.plans/20261129-154300-project-picker.md:145` — Record the browser results during implementation.
- [URL contract] The contract describes the storage value as the same string as `proj`, while all-projects is `'*'` in the URL and `''` in storage. — `.plans/20261129-154300-project-picker.md:38` — State the encoding difference explicitly.

### Edge cases the plan should address

- A checklist action names a different group while a group is already picked — the checklist, picker and sidebar must agree.
- A single-project pick has no group, or no groups exist — the checklist action must not create an invalid scope.
- Back and Forward cross a narrow-screen checklist entry — the drawer must follow the restored state without creating extra history entries.
- A Board panel is open when a pick leaves it out of scope and no replacement tab exists — the stale panel must close.
- A checklist notification link also contains `view=board` — the requested checklist must open.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-154300-project-picker.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make an explicit checklist action switch to its requested group when a different group is already picked, so the picker, sidebar and checklist agree. Add a test for that transition. (evidence: .plans/20261129-154300-project-picker.md:104; apps/dashboard/page/app.js:5522)
2. Guard checklist scope changes when the selected project has no group or no valid group exists. Preserve the no-group guidance and test it. (evidence: .plans/20261129-154300-project-picker.md:104; apps/dashboard/page/app.js:5548)
3. Specify how Back and Forward restore and close the narrow-screen checklist drawer without writing another history entry. Test both directions. (evidence: .plans/20261129-154300-project-picker.md:101; apps/dashboard/page/app.js:742; apps/dashboard/page/app.js:5526)
4. Apply the view after a scope change clears the selected plan, so an out-of-scope Board panel closes when no replacement tab exists. Test that case. (evidence: .plans/20261129-154300-project-picker.md:100; apps/dashboard/page/app.js:4980)
5. Make an explicit ?checklist= link open its checklist even when view=board is present, and test that combination. (evidence: .plans/20261129-154300-project-picker.md:100; .plans/20261129-154300-project-picker.md:115; apps/dashboard/page/app.js:5988)

SHOULD FIX:
1. Record the results of the browser scenarios and header measurements during implementation; the Node harness does not execute them. (evidence: .plans/20261129-154300-project-picker.md:145)
2. Clarify that all-projects is encoded as '*' in the URL and '' in localStorage. (evidence: .plans/20261129-154300-project-picker.md:38)

ADD THESE EDGE CASES:
- A checklist action requests a different group while a group is already picked.
- The picked project has no group, or there are no groups.
- Back and Forward cross a narrow-screen checklist entry.
- A Board panel becomes out of scope and no replacement tab exists.
- A checklist link includes view=board.

Do not change anything the validation did not flag.
```