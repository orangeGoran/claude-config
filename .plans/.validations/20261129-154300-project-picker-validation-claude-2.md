**Validation round:** 2

## Plan validation: 20261129-154300-project-picker.md

**Verdict:** NEEDS REWORK (two blocking gaps in the round 1 fixes; both have small, local fixes)

TLDR: Most round 1 fixes are correct and match the code (`scopeFromUrl` / `readUrl(atStart)`, the `syncUrl()` push rule, `boardFLoad`, `drawSessionTabs` visibility, `lanesAllBusy`, the home-link test, the scratch-HOME browser test). Two gaps remain. (1) `scopeKey` is updated only inside `renderDetail()`, but several paths empty the main area without `renderDetail()`, so a plan closed by a pick can open again later outside the pick. (2) With a single-project pick, the Checklist button, the group bar and the Shipyard "Checklist" menu item show "Select a plan on the left." and no checklist.

Example of (1): Ana opens `acme-web/fix-login` under "All projects" (`scopeKey = 'acme-web/fix-login'`). She picks `demo`. `demo` has no open tab, so `setProjScope` sets `selected = null` and calls `renderEmptyDetail()` directly. `scopeKey` stays `'acme-web/fix-login'`. She presses ⌘K and picks `acme-web/fix-login`. `openSession` → `renderDetail` → `scopeOpenSwitch('demo', 'acme-web/fix-login', 'acme-web/fix-login', …)` gives `null` (same key). The plan opens, the picker still says `demo`, and the sidebar does not show the plan's card.

### Blocking issues

- **B1 [Edge cases / round 1 fix F1]** `scopeKey` goes stale when the main area is emptied outside `renderDetail()`. Evidence: plan step 5 sets `scopeKey` only in `renderDetail()`; plan step 3 calls `renderEmptyDetail()` directly when no tab of the new pick exists; `showChecklist()` (app.js:5522-5536) sets `selected = null` and calls `renderEmptyDetail(true)`; `openBoard()` / `leaveBoard()` (app.js:4991-4995) call `renderEmptyDetail()`; `refreshOnce()` calls `renderEmptyDetail()` when nothing is selected (app.js:4547). None of these goes through `renderDetail()`, so `scopeKey` keeps the key of the last plan. The next open of that same plan (palette app.js:4895 → `openSession` app.js:4704, an alert `openFromAlert` app.js:4332, a `?sel=` link) gets `key === lastKey` → `null` → no switch. Result: an open plan outside the pick, a sidebar without its card, run strip and counters of another project. Fix: in `renderEmptyDetail()` set `scopeKey = null` (it is the one function that draws the empty main area), and add a browser flow: open an `acme-web` plan, pick `demo` (no `demo` tab open), open the same `acme-web` plan from ⌘K: the pick switches to `acme-web`.

- **B2 [Owner rule / Edge cases]** With a single-project pick, every "show the checklist" action shows the plain text. Evidence: plan step 8 makes `renderEmptyDetail()` show "Select a plan on the left." for a single-project pick; `showChecklist()` ends in `renderEmptyDetail(true)` (app.js:5535); its callers are the group bar click (app.js:658, the group bar still shows for a picked project of a group, because `shownProjs` keeps it), the ⋯ **Checklist** button (app.js:5683), the Shipyard menu item `toggleChecklist` → `menuHook('checkBtn')` (app.js:4948, main.swift:315), the group form after a save (app.js:5624) and the `?checklist=` fallback (plan step 13, app.js:5991). Also each state tick calls `renderEmptyDetail()` again (app.js:4547), so even a direct checklist paint would be replaced. The owner rule "a single project of a group does not open the checklist" is about the pick, not about an explicit request. Fix: in `showChecklist(group)`, when `projScope` is a single project, first switch the pick to the shown group (`group:<g>`, with `g = group || ckPick(ckGroups(state))`; replace, not push), then draw; write this rule in the Context decisions list and in the **Groups and the checklist** docs line, and add it to the browser flows (pick `acme-web`, click ⋯ Checklist: the pick becomes `☑ acme-product` and the checklist shows).

### Non-blocking issues

- **N1 [Step 3]** The group-pick branch of `setProjScope` returns after `showChecklist(g)` without `drawScopeBtn()`. `showChecklist` calls `renderList()` and `renderEmptyDetail()` (app.js:5525, 5535) but not `drawScopeBtn()`, so the button label, the ⚡ text and the `#q` placeholder stay old until the next changed state tick (step 6). Fix: call `drawScopeBtn()` before `showChecklist(g)`.
- **N2 [Step 4]** `scopePush` is cleared only in the "proj alone" branch. A pick that also changes `sel` (plan closed or switched) pushes through `sel`, and `scopePush` stays `true`; the next proj-only change (for example the `scopeValid` fallback of step 6) then pushes a history entry it should replace. Same when a pick does not change the URL. Fix: clear `scopePush` on every `syncUrl()` call that writes, and also when it returns early.
- **N3 [Step 5]** The switch in `renderDetail()` calls `renderList()` but not `renderBoard()`. `openFromBoard` calls `renderBoard()` after (app.js:4998), but `openFromAlert` (app.js:4336) and the palette's `openSession` (app.js:4706-4707, only `if (boardOn)`) differ; `openFromAlert` on the Board leaves the old project's cards until a state change (`renderBoard()` runs on a tick only when the payload changed, app.js:4506, 4548). Fix: in the switch branch also call `renderBoard()` (it returns at once when the Board is off, app.js:5025).
- **N4 [Step 9 / Esc]** The global Esc handler skips only `#hdmenu` (app.js:3860). With `#scopemenu` open, Esc also closes the drawer (app.js:3867) or goes back from Files changed (app.js:3865-3866). Fix: in step 9, extend that line to `#scopemenu` (`byId('hdmenu').matches(':popover-open') || byId('scopemenu').matches(':popover-open')`).
- **N5 [Step 10]** `boardWithTag()` says "Not saved: the link filters this visit only, and a reload brings back the filters you set yourself" (app.js:5143-5146). The plan saves `dash-scope = ''`, so the scout link wipes the owner's saved pick for every later reload. Also it sets `projScope` without `drawScopeBtn()`. Fix: set `projScope = ''` without saving `dash-scope` (or say on purpose in Context that it saves), and call `drawScopeBtn()`; update the comment.
- **N6 [Step 7 `ckOn`]** Today `ckOn` is `!selected && !boardOn ? ckPick(...) : null` (app.js:573). The plan's rule ("the scope's group for a group pick") does not keep the `!selected && !boardOn` condition, so the group bar would show as marked while a plan of the group or the Board is open. Fix: keep the condition for all three cases.
- **N7 [Step 3 guard]** `find(selected).project` throws when `selected` names a plan that is gone (for example a `?sel=` of a removed plan, app.js:734). Fix: `const sp = find(selected); if (sp && !scopeHas(v, sp.project, state)) …`.
- **N8 [Step 11]** `drawScopeBtn()` sets the ⚡ text but the `title` of `#suggestAll` stays "Suggest one parallel launch batch across all projects" (page.html:33). Fix: set the title with the text.
- **N9 [Step 12]** The Board has its own search box `#bq` with the fixed placeholder "search plans, archived too…" (app.js:5048), and on the Board the sidebar `#q` is hidden. Fix: give `#bq` the same `search in <name>…` placeholder.
- **N10 [Step 16 / docs]** The header comment at app.css:30 still says "one header row: Plans, the ⋯ menu, Code, …", and the guide title is `<h1 id="onbtitle">Plans</h1>` (page.html:69). Step 16 rewrites only the comment above `--asw`. Fix: update the app.css:30 comment; decide (and say) whether the guide title becomes **Shipyard** too.
- **N11 [Step 2 / Tests]** "the test picks it from the page text" does not say how `boardFLoad` is cut out of the page. Fix: give the slice bounds (for example `pageBlock(page, 'function boardFLoad(', 'let boardF =')`) or put it inside the project scope block.
- **N12 [Step 16 sizes]** `--hdl` has no value in the plan ("measured in the browser"). It is fine to measure, but the pipeline run needs a browser to do it. Fix: give a first value with `--fs` (for example from label + ⋯ + Code + `--scw` + 3 gaps) and keep the measurement as the check; note that a dragged wider sidebar (`--asw`, app.js:1835-1839) makes `--hdsw` positive again, so the tabs then start at the sidebar edge, as today.
- **N13 [Context: Board + group pick]** A group pick from the Board always calls `showChecklist`, which closes the Board (app.js:5524). So the Board cannot be narrowed to a group with the picker (only with `?view=board&proj=group:…`). This follows the owner rule as the plan reads it, but it is a visible tradeoff against Q2A ("the Board follows the picker"). Suggest: on the Board, a group pick narrows the Board and does not open the checklist; or write the current choice explicitly in the Context list so the owner sees it.

### Checked and correct

- `scopeFromUrl(param, stored, atStart)` + `readUrl(atStart)`: the only start call is app.js:5972 and the only other call is the `popstate` listener (app.js:742-745); `let projScope` next to `let checkGroup` (app.js:5325) is declared before line 5972, and no top-level code before it calls `renderList` / `syncUrl` (only `applyView()` at 5973 and `refresh()` at 5975), so no TDZ error.
- `syncUrl()` (app.js:721-731): adding `proj` to `want` and `same(...)` fits; the push/replace rule is sound apart from N2.
- `setProjScope` → `renderDetail(true)` with the first shown tab: `renderDetail` → the switch gets a new key under a scope that has it → `null`; no recursion (`renderList`, `renderEmptyDetail`, `showChecklist` never call `renderDetail` or `setProjScope`).
- `drawSessionTabs` (app.js:4675-4701): `S.hidden = !list.length && !hiddenN` makes `+N other` reachable; `tabsPrune` (app.js:4542) uses the unscoped `find`, so hidden tabs are kept.
- `boardFLoad`: today's loader spreads every key (app.js:4955-4956); the fix is correct.
- `lanesAllBusy`: replaces the `finally` that re-enables the button (app.js:3826); the cached path (app.js:3819) returns before the busy flag.
- Header: `#home`, `#hdmenuBtn`, `#dashCodeBtn`, `.hdl`, `#hdtabs` exist (page.html:7-8); `--asw`, `--hdl`, `--hdsw` (app.css:37), `.rbar` grid (app.css:542), `.nativemenu #hdmenuBtn` (app.css:46); `headerScript` reads `--asw` / `--hdl` and `.hdl` (main.swift:64-68); `build.test.mjs` checks only `--asw:` / `--hdl:` and the header parts (build.test.mjs:136-141). No Swift change is needed.
- `{{ICON}}` is replaced everywhere (`fill` is split/join, server.mjs:4053, 4061), so the second `{{ICON}}` in `#home` is filled. The CSS check of step 15 can read `app.css` from the served page (inlined at server.mjs:4058).
- The rewritten home-link test replaces the assertion at dashboard.test.mjs:318; `pageBlock` (dashboard.test.mjs:345-349) takes the first marker, and `// --- project scope ---` exists nowhere today.
- The `id="bfProj"` absence check fails today (app.js:5049 is inlined into the served page); F20 stays rejected.
- Browser test on a scratch `HOME` with `DASH_PORT=4911` and stop by PID matches the harness (dashboard.test.mjs:165) and AGENTS.md.
- Every file a step touches is in Affected files (page.html, app.js, app.css, dashboard.test.mjs, docs/plans-dashboard.md, changelog.d). Steps do not conflict, apart from the gaps above. `node .claude/scripts/changelog-validate.mjs` exists.

### Edge cases the plan should address

- A plan closed by a pick, then opened again from ⌘K, an alert or a `?sel=` link (B1).
- The ⋯ Checklist, the Shipyard Checklist menu item and a group bar click under a single-project pick (B2).
- Esc while the picker is open and a drawer is open (N4).
- `?sel=` of a plan that no longer exists while a pick is set (N7).
- An alert of another project while the Board is open (N3).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; `showChecklist` callers missing, see B2)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (N13: Board + group pick)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint; not applicable)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (B1 has no test; the stale-key flow needs a browser flow)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261129-154300-project-picker.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 8, make renderEmptyDetail() set scopeKey = null, so a plan closed by a pick, a checklist, the Board or Esc switches the pick again when it opens next. Add a browser flow: open an acme-web plan, pick demo with no demo tab open, open the same acme-web plan from the palette: the pick becomes acme-web. (evidence: app.js renderEmptyDetail, showChecklist 5522-5536, openBoard/leaveBoard 4991-4995, refreshOnce 4547, openSession 4704)
2. Make an explicit checklist request work under a single-project pick: in showChecklist(group), when projScope is one project, switch the pick to group:<group || ckPick(ckGroups(state))> (URL replace), then draw. Name the callers in Breaking changes (group bar app.js:658, checkBtn app.js:5683, toggleChecklist app.js:4948, group form app.js:5624, ?checklist= app.js:5991), add the rule to Context and to the Groups and the checklist docs line, and add a browser flow (pick acme-web, click ⋯ Checklist: pick becomes ☑ acme-product, checklist shows). (evidence: plan step 8; app.js:5535)

SHOULD FIX:
1. Step 3: call drawScopeBtn() before showChecklist(g) in the group-pick branch. (evidence: app.js:5522-5536)
2. Step 4: clear scopePush on every syncUrl() call, also on the early return and when sel/tab/view push. (evidence: app.js:721-731)
3. Step 5: call renderBoard() in the switch branch. (evidence: app.js:4336, 4706-4707, 5025)
4. Step 9: extend the Esc guard at app.js:3860 to #scopemenu.
5. Step 10: do not save dash-scope in boardWithTag() (its comment says the link is not saved), or say why it does; call drawScopeBtn(); update the comment. (evidence: app.js:5143-5147)
6. Step 7: keep the !selected && !boardOn condition of ckOn for every scope. (evidence: app.js:573)
7. Step 3: guard find(selected) before reading .project. (evidence: app.js:734)
8. Step 11: set the title of #suggestAll with its text. (evidence: page.html:33)
9. Step 12: give the Board search box #bq the same placeholder. (evidence: app.js:5048)
10. Step 16: also rewrite the header comment at app.css:30 ("Plans, the ⋯ menu, Code"); decide whether the guide title page.html:69 becomes Shipyard.
11. Step 2/Tests: say how the test cuts boardFLoad out of the page (slice bounds or inside the scope block).
12. Step 16: give a first --hdl value with --fs, and note that a wider dragged sidebar (--asw, app.js:1835-1839) makes --hdsw positive again.
13. Context: write down that a group pick on the Board closes the Board (showChecklist, app.js:5524), or let a group pick on the Board narrow the Board instead.

ADD THESE EDGE CASES:
- A plan closed by a pick, opened again from the palette, an alert or a ?sel= link.
- ⋯ Checklist, the Shipyard Checklist menu item and a group bar click under a single-project pick.
- Esc while the picker is open and a drawer is open.
- ?sel= of a removed plan while a pick is set.
- An alert of another project while the Board is open.

Do not change anything the validation did not flag.
```
