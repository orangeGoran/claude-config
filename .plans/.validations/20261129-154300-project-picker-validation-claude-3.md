**Validation round:** 3

## Plan validation: 20261129-154300-project-picker.md

**Verdict:** APPROVE WITH CHANGES

Focus: the round 2 edits (`scopeSet`, `setProjScope`, `proj=*`, `scopeToUrl`, `scopePush`, the `renderDetail()` switch, `scopeKey = null`, step 6a, the Board group rule, `boardWithTag`, Esc, `#bq`, `#onbtitle`, the `boardFLoad` pick pattern). Checked against `apps/dashboard/page/app.js`, `page.html`, `app.css` and `apps/dashboard/test/dashboard.test.mjs`. Rejected findings F20 and F38 are not raised again.

What holds: every named symbol exists (`syncUrl` app.js:721, `readUrl` :732, `popstate` :742, `renderDetail` :746, `drawHdTabs` :1112, Esc handler :3859-3860, `goHome` :3888, `renderEmptyDetail` :3919, `openFromAlert` :4332, `revealInSide` :4341, `refreshOnce` / `state = next` :4483/:4517, `tabsShown` :4599, `shownTabs` :4661, `drawSessionTabs` :4675, `boardF` :4955, `openBoard` / `leaveBoard` :4991/:4995, `renderBoard` / `#bq` / `#bfProj` :5023/:5048/:5049, `boardWithTag` :5145, `checkGroup` :5325, `ckGroups` / `ckPick` :5332/:5334, `showChecklist` :5522, `?checklist=` :5989, `openLanes` finally :3826, `baseTitle` :459/:481, `#onbtitle` page.html:69). No recursion: `scopeSet` never calls `showChecklist`, `renderDetail` or `setProjScope`; `showChecklist` calls `scopeSet` only under a single-project pick, and `setProjScope` reaches it only with a group scope. One history entry per pick: `scopePush` is set once, every path of `setProjScope` ends in exactly one `syncUrl()` that can push (renderDetail, renderEmptyDetail, or the step 6a narrow-branch call), and every call clears it. `scopeKey` is set before `scopeSet(sw)` in step 5, so a nested redraw sees the same key. The `pick` pattern for `boardFLoad` matches the one used at dashboard.test.mjs:2232-2236 (it needs a top-level `function boardFLoad(text) {` closed by `}` at column 0).

### Blocking issues

- **B1** [Edge case / regression of F21] The narrow-screen branch of `showChecklist()` does not reset `scopeKey`. — app.js:5524-5532: the narrow branch sets `selected = null` and returns before `renderEmptyDetail(true)` (:5535), and step 5 / step 8 reset `scopeKey` only in `renderEmptyDetail()`. Step 5 claims that `showChecklist` is covered ("a plan opened again after any path that emptied the main area (`setProjScope`, `showChecklist`, …) is checked again"). — Example at 390 px: `demo/x` is open (`scopeKey = 'demo/x'`), pick `demo`, tap ⋯ Checklist: step 6a switches the pick to `group:acme-product` and the drawer opens. Open `demo/x` again from ⌘K: `scopeOpenSwitch` sees `key === lastKey` and gives `null`, so the plan opens while the sidebar and the tabs show `acme-product` only (the F21 bug, on the narrow path). — Fix: in step 6a, set `scopeKey = null` next to `selected = null` in `showChecklist()` (both branches); or let `scopeSet()` set `scopeKey = null` and, in step 5, call `scopeSet(sw)` before `scopeKey = p.key`. Add the 390 px flow to the Browser test.
- **B2** [Edge case] Step 6a can call `scopeSet('group:undefined')` or `scopeSet('group:<removed>')`. — Step 6a takes `g` from `group`, else the pick's group, else `ckPick(ckGroups(state))`. `ckPick([])` gives `undefined` (app.js:5334), and the `?checklist=` fallback (step 13 keeps `showChecklist(ckq)` for a group that `scopeValid` drops) passes a group name that no longer exists. Example: the pick is `demo` (no group), no group exists, the owner clicks ⋯ Checklist (app.js:5683) → the scope becomes `group:undefined`, `scopeHas` is false for every project, and the sidebar, the run strip and the tabs go empty. Step 6 repairs it only on a state change (`refreshOnce` repaints only when `raw !== lastStateRaw`, app.js:4506), and `dash-scope` stores the bad value. — Fix: in step 6a, take `g` only from groups that exist (`ckGroups(state).includes(group) ? group : <the pick's group> || ckPick(ckGroups(state))`), and call `scopeSet` only when `g` is set. Add a browser flow: pick `demo` with no group in the registry, use ⋯ Checklist: the pick stays `demo`.
- **B3** [Breaking changes / Affected files] An existing test reads the `popstate` listener as source text and fails after step 4. — dashboard.test.mjs:2588: `/addEventListener\('popstate', \(\) => \{\n\s*readUrl\(\); if \(selected\) revealInSide\(selected\);[^\n]*\n[^\n]*scrollToSelected\(\);/`. Step 4 changes the call to `readUrl(false)` and adds the `dash-scope` save, `drawScopeBtn()` and `drawSessionTabs()` to the listener (app.js:742-745), so `readUrl\(\);` no longer matches, and extra lines can break `[^\n]*\n[^\n]*scrollToSelected`. The plan's Affected files line for `dashboard.test.mjs` and its Breaking changes list name only the scope tests and the home-link test. `npm test` in "How to verify" fails. — Fix: list this test in Affected files and Breaking changes, and in step 4 (or step 17) update its regex to `readUrl(false)` and the new lines, keeping its check that Back reveals and scrolls to the open plan.

### Non-blocking issues

- **N1** [Wiring / history] `boardWithTag()` through `setProjScope('', 'auto')` does more than the step says. — app.js:5145-5148 then `openBoard()` (:4991-4994). `setProjScope` ends in `renderDetail(true)` (a plan open: it reloads the plan and its `syncUrl()` replaces the current entry with `proj=*`, so Back from the Board returns to that plan under "All projects", not under the old pick) or `renderEmptyDetail()` (no plan: under `''` it starts a checklist fetch), and `openBoard()` then closes it at once. — Fix: in step 10 call `scopeSet('')` (the step's own words: "picker, tabs and Board redraw; no checklist"), then `openBoard()`: one pushed entry with `view=board&proj=*`, and the previous entry keeps its pick.
- **N2** [History] Step 13 calls `setProjScope('group:' + ckq, 'pick')` at page start, which sets `scopePush` and pushes a second entry on a fresh page load. — app.js:5989-5993. Back then lands on the `?checklist=` entry with no `proj` (`scopeFromUrl(null, …, false)` gives `''`) and shows all projects with no checklist. — Fix: at start, call `scopeSet('group:' + ckq)` then `showChecklist(ckq)` (the URL is replaced). Add `/?checklist=acme-product` then Back to the Browser test.
- **N3** [UI wiring] `#scopeBtn` has `popovertarget="scopemenu"` (step 14), and the Wiring table also adds a "click" listener on it (step 9: "A click on `#scopeBtn` opens `#scopemenu`"). — A click listener that also calls `showPopover()` / `togglePopover()` toggles the popover twice. The ✕ "in the button" is inside a popover invoker, so a click on it also opens the menu, and a `<button>` inside a `<button>` is not valid HTML. — Fix: say that `popovertarget` alone opens the menu (the click listener only handles the ✕), that the ✕ is a `<span data-scope-clear>` and that its handler calls `preventDefault()` and `stopPropagation()`.
- **N4** [Declarations] Step 11 uses `lanesAllBusy` but no step declares it. — app.js:3813-3826 has no such variable. `drawScopeBtn()` runs from `refreshOnce`, so a `let` declared after first use is a TDZ error. — Fix: declare `let lanesAllBusy = false` in step 11 next to `openLanes`, or in step 3 with the other scope globals.
- **N5** [Behavior] Step 3 ends in `renderDetail(true)` also when the open plan stays (in scope), so a pick reloads the plan text. — app.js:746 (`loadPlan`). — Fix: `renderDetail(selected !== before)` (true only when step 3 changed `selected`).
- **N6** [Board panel] On the Board, a pick that leaves the panel plan out of scope opens the first tab of the new pick in the panel (step 3). Under Q2A the Board itself is the view. — Suggestion: on the Board set `selected = null` (the panel closes, the Board stays), or state why the first tab opens. Add it to the "On the Board, pick a group" flow.
- **N7** [Docs] Two lines of `docs/plans-dashboard.md` become wrong and are not in Affected files. — docs/plans-dashboard.md:152 ("shows every plan of every project on one board"), :257 ("The address bar keeps the open plan, tab and file", which now also keeps the pick). — Fix: add both to the Affected files docs line and to step 18.
- **N8** [Test placement] Step 6 inserts code "right after `state = next` and before `renderList()`". The test at dashboard.test.mjs:2580 needs `if (reveal) revealInSide(selected);\n\s*renderList();` with nothing in between (app.js:4537-4540). — Suggestion: say "directly after `state = next` (app.js:4517), not next to `renderList()`", so the test keeps passing.

### Edge cases the plan should address

- The 390 px checklist path, then the same plan reopened (B1): the pick must switch back.
- ⋯ Checklist, the palette Checklist row or Shipyard View → Checklist under a no-group project pick with no groups in the registry (B2).
- `?checklist=<removed group>` with a stored single-project pick (B2): today it falls back to the first group; with step 6a it must not store `group:<removed>`.
- `/?checklist=acme-product` then Back (N2): no extra entry.
- A state tick where a project is missing for a moment (the registry is edited): step 6 drops the pick to "All projects" and saves it, and the pick does not come back when the project returns. Say if that is intended.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; step 5's claim that `showChecklist` resets `scopeKey` is not true for the narrow branch, B1)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the `popstate` source test at dashboard.test.mjs:2588 is missing (B3)
- [x] Wiring & registration matches the code (declared, exported, imported, registered); see N3, N4
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (two lines stay wrong, N7)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261129-154300-project-picker.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 6a, set scopeKey = null in showChecklist() next to selected = null, so the narrow-screen (drawer) branch also resets it (or let scopeSet() set scopeKey = null and, in step 5, call scopeSet(sw) before scopeKey = p.key). Fix the step 5 sentence that names showChecklist. Add a 390 px browser flow: open demo/x, pick demo, ⋯ Checklist, open demo/x from ⌘K: the pick switches to demo. (evidence: apps/dashboard/page/app.js:5524-5532, showChecklist narrow branch returns before renderEmptyDetail)
2. In step 6a, take g only from groups that exist (ckGroups(state).includes(group) ? group : the pick's group || ckPick(ckGroups(state))) and call scopeSet only when g is set. Add a browser flow: pick demo with no group in the registry, ⋯ Checklist: the pick stays demo. (evidence: apps/dashboard/page/app.js:5334 ckPick([]) gives undefined; :5989-5993 ?checklist= fallback passes a removed group)
3. List the test "the page: the first paint and Back reveal and scroll to the open plan" in Affected files and Breaking changes, and update its popstate regex for readUrl(false) and the new lines of step 4. (evidence: apps/dashboard/test/dashboard.test.mjs:2588)

SHOULD FIX:
1. In step 10, call scopeSet('') in boardWithTag(), not setProjScope('', 'auto'), so the previous history entry keeps its pick and no plan reload or checklist fetch runs before openBoard(). (evidence: apps/dashboard/page/app.js:5145-5148, :4991-4994)
2. In step 13, at page start call scopeSet('group:' + ckq) then showChecklist(ckq), not setProjScope(..., 'pick'), so a fresh load pushes no extra entry. (evidence: apps/dashboard/page/app.js:5989-5993)
3. In step 9, say that popovertarget alone opens #scopemenu (no click listener that toggles it), and that the ✕ is a <span data-scope-clear> whose handler calls preventDefault() and stopPropagation(). (evidence: step 14 popovertarget, Wiring table "click and toggle listeners")
4. Declare let lanesAllBusy = false (step 11 or step 3). (evidence: apps/dashboard/page/app.js:3813-3826)
5. In step 3, call renderDetail(true) only when selected changed, else renderDetail(false). (evidence: apps/dashboard/page/app.js:746)
6. In step 3, on the Board, decide whether an out-of-scope panel plan closes (selected = null) or the first tab opens, and say why. (evidence: Context line 19, step 3)
7. Add docs/plans-dashboard.md:152 ("every plan of every project") and :257 (the address bar keeps the pick too) to Affected files and step 18. (evidence: docs/plans-dashboard.md:152, :257)
8. In step 6, say "directly after state = next (app.js:4517)", so the reveal/renderList lines that the test at dashboard.test.mjs:2580 reads stay together. (evidence: apps/dashboard/test/dashboard.test.mjs:2580)

ADD THESE EDGE CASES:
- The 390 px checklist path, then the same plan reopened: the pick switches back.
- ⋯ Checklist / palette Checklist / Shipyard View → Checklist under a no-group project pick with no groups.
- ?checklist=<removed group> with a stored single-project pick: no group:<removed> is stored.
- /?checklist=acme-product then Back: no extra history entry.
- A state tick where a project is missing for a moment: say if dropping and saving the pick as "All projects" is intended.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
