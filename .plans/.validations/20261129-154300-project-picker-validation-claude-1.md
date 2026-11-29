**Validation round:** 1

## Plan validation: 20261129-154300-project-picker.md

**Verdict:** NEEDS REWORK

Two blocking problems would make the feature broken in normal use. First, a pick that leaves the open plan out of scope undoes itself on the next state tick. Second, the `proj` URL logic traps the Back button. A third problem makes `npm test` fail: an existing test asserts the old header.

### Blocking issues

- **B1 [Edge case / logic] A pick undoes itself while a plan of another project is open.** `setScope()` (step 2) does not change `selected`, so the detail keeps showing the plan of the old project. `refreshOnce()` calls `renderDetail(false)` on every changed state while a plan is open (`apps/dashboard/page/app.js:4546`, `if (selected && !typing) renderDetail(false);`). The step 4 check (`!scopeHas(scope, p.project, state)` → `setScope(scopeFor(...))`) then switches the pick back to the open plan's project. Other calls do the same: a click on Plan | Files (`drawHdTabs` listener, `app.js:1119-1121`), the palette's Plan tab / Files actions (`palettePrTab`, `app.js:4816`), and a reload of `?sel=a/x&proj=b`. Example: Ana opens `acme-web/login-fix` and picks `demo`. Five seconds later a run changes the state, and the picker shows `acme-web` again. **Fix:** in `setScope(v)`, when `selected` is not in the new scope, close it first. Open the first `shownTabs()` key of the new scope (`openSession`). With no tab, use `goHome()`, or `showChecklist(g)` for a group pick. Also, make the step 4 switch run only when the open key changed since the last `renderDetail` (keep a `lastScopedKey`). Then a redraw of the same plan never changes the pick. Add both cases to the Browser test table.

- **B2 [Edge case / history] A `proj` missing from the URL keeps the stored pick, and this traps Back.** Step 3: "when not, keep the stored `scope`" applies to every `readUrl()` call, and the `popstate` listener calls `readUrl()` too (`app.js:742-745`). It then calls `renderDetail` / `renderEmptyDetail`, and both call `syncUrl()` (`app.js:748`, `app.js:3920`). Step 3 makes a `proj` change push a history entry. Example: Ana loads `/` while `dash-scope` = `acme-web`. The first `syncUrl()` sees `proj` missing and pushes `/?proj=acme-web`. She presses Back and gets `/` with no `proj`. `readUrl` keeps `acme-web`, `syncUrl` pushes `?proj=acme-web` again, and the forward entry is lost. She cannot go back past it. The same loop starts after every pick that has an "All projects" entry before it. **Fix:** let `readUrl(atStart)` take a flag. At start, a missing `proj` means the stored value. On `popstate`, a missing `proj` means `''`. The first `syncUrl()` after the start must `replaceState`, not push, when only `proj` differs. Put the URL→scope rule in a pure helper in the scope block (for example `scopeFromUrl(param, stored, atStart)`) and unit-test it. Also make `popstate` save `dash-scope` and redraw the picker, the tabs and the ⚡ button (`drawScopeBtn()`, `drawSessionTabs()`). Today the listener calls only `applyView`, `renderList`, `renderDetail`, `renderBoard` and `scrollToSelected`.

- **B3 [Tests / Breaking changes] An existing test fails, and the header icon contradicts a recorded rule.** `apps/dashboard/test/dashboard.test.mjs:311-319` (test "the tab icon is the Shipyard icon, cut to its square, and the header has no logo") asserts `title="close the open plan">Plans</a>`, with the message "no icon before Plans: Mac apps show none there, and the tab has it". Step 12 changes that link to `<img class="hdico">` + `Shipyard` with the title "Shipyard: close the open plan", and step 13 hides only `.hdlbl` in a narrow window. The icon therefore also shows in a wide window. The owner decision gives the icon only for a narrow window ("In a narrow window the title shows only the Shipyard icon"). Neither **Affected files**, **Breaking changes** nor **Tests** mentions this test, so `npm test` (How to verify) fails. **Fix:** add a step that rewrites this test. In a wide window, hide `.hdico` and show the label (this keeps the "no logo" rule). In a window of 1200 px or less, show the icon and hide the label. List the test as a consumer under **Breaking changes**.

- **B4 [Scope leak] The empty main area ignores the pick.** With no plan open, `renderEmptyDetail()` always shows a checklist when any group exists (`app.js:3927`: `if (!boardOn && ckGroups(state).length)`). It picks the group from `ckPick(ckGroups(state))` = the last group or the first group (`app.js:5334`), not from the pick. `renderList()` marks the group bar the same way (`ckOn`, `app.js:573`). Example: with the pick `demo` (no group), the main area still shows the `acme-product` checklist, with plans of other projects. The plan never addresses the main area, so "narrows the whole dashboard page" (Goal) does not hold. The owner rule "picking a single project of a group does not open the checklist" also needs a defined empty view. **Fix:** add a step for `renderEmptyDetail()` and `ckOn`. A group scope shows that group's checklist. A project scope shows "Select a plan on the left." and no other group's checklist, or the checklist of the project's own group if the owner wants that. Write down which one, and add a row to the Browser test table.

- **B5 [Hard rule: test data / safety] The Browser test writes the real registry.** "Use the registered projects of the test dashboard; when they have no group, make one in ⚙ Settings with two made-up project entries, and remove it after the test." The test dashboard of AGENTS.md **Commands** uses the real `HOME`. The registry is `~/.claude/pipeline-projects.json` (`apps/dashboard/server.mjs:48-49`), so a ⚙ Settings save (POST /api/registry) changes the registry of the live dashboard and of Shipyard, with made-up entries. The harness avoids this with a throwaway `HOME` (`dashboard.test.mjs:164-166`). **Fix:** run the browser test dashboard with `HOME=<scratch dir>` and a made-up `~/.claude/pipeline-projects.json` there. Use two made-up repos (`acme-web`, `acme-api` in group `acme-product`, plus `demo`, client `Example Co`). Never save Settings on the real registry.

### Non-blocking issues

- **N1 [Steps] Step 2: a group pick with an open plan does nothing visible.** Step 2 calls `showChecklist(g)` only "when no plan is open and the board is off". The owner decision says "Picking a group shows the group's ☑ checklist in the main area", with no condition. After the B1 fix (an open plan out of scope closes), say what a group pick does when the open plan is inside the group: keep the plan, or show the checklist. Give the reason.
- **N2 [Steps] Step 5 calls `showChecklist` twice.** With `?checklist=<g>`, `setScope('group:' + ckq)` already calls `showChecklist(g)` (step 2: no plan open, board off), and the existing code then calls `showChecklist(ckq)` (`app.js:5991`). **Fix:** replace that call when `ckq` is a valid group, and keep `showChecklist(ckq)` only for the "group is gone" fallback.
- **N3 [Steps] Step 5 does not say where `scopeValid` runs.** It must run right after `state = next` (`app.js:4517`) and before `renderList()` (`app.js:4539`) and `renderDetail`. Otherwise the first paint of an unknown `?proj=` value is an empty sidebar. When the value falls back to `''`, also save `dash-scope` and call `syncUrl()`, so that the URL does not keep a dead `proj`.
- **N4 [Naming] The global `scope` shadows about 25 uses of the lanes parameter `scope`.** See `renderLanes(scope)` (`app.js:3730`), `openLanes(scope, fresh)` (`app.js:3813`) and `lanesRuns[scope]`. Step 10 edits code inside `openLanes`, where `scope` means the lanes key. An implementer can easily read the wrong one. **Fix:** name the global `projScope` (and `setProjScope`), or rename the lanes parameter.
- **N5 [Steps] Step 10 ⚡ state.** The `finally` block of `openLanes` sets `btn.disabled = false` (`app.js:3826`), and this undoes the "disabled when the project has no `hasLanes`" state of step 10. Replace both the text and the disabled reset with `drawScopeBtn()`. Also, while a `'*'` fetch runs, a `setScope` call must not enable the button again (a second `/api/lanes-all` request). Let `drawScopeBtn` keep the button disabled while that fetch is open. Say that the existing listener (`app.js:3894`, `openSuggestAll`) is reused and that `drawScopeBtn` adds no new listener.
- **N6 [Discrepancy] `scopeMenu` is not in sidebar order.** In the sidebar, a group box sits "at the place of the group's first project", between the ungrouped projects (`app.js:578-591`). Step 1 lists all groups of a client first and the ungrouped projects after them. Either mirror the sidebar order, or drop the claim "in sidebar order". Also say what `repos: n` counts: every repo of the group (`state.filter(s => s.group === g)`, as `all` in `app.js:586`) or only the repos of that client. Also say what happens to a group that has repos of two clients: today the sidebar shows it under each client.
- **N7 [Layout] The CSS comment and the tabs position change.** With `--hdl` ≈ title + ⋯ + Code + 168 px picker, `--hdsw` = `--asw − 14 − --hdl − 20` goes below 0 at the default `--asw` of 400 px (`app.css:37`). The open-plan tabs then no longer start at the sidebar's right edge, but the comment at `app.css:33-36` still says that they do. The x of the switch stays fixed, so the owner rule holds. Update that comment and the docs line about where the tabs start. Measure (do not estimate) the new `--hdl` at `--fs` 1, 1.08 and 1.18, and with `.nativemenu` (Shipyard hides `#hdmenuBtn`, `app.css:46`). The Shipyard rule `.shipyard #hdtabs { min-width: calc(var(--asw) - var(--macinset, 80px) - var(--hdl) - 20px) }` (`apps/plans-mac/src/main.swift:65`) also clamps to 0. Its x stays consistent with `.rbar`, so no Swift change is needed. Say so in **Breaking changes**.
- **N8 [Affected files] `<title>Plans</title>` in `apps/dashboard/page/page.html:4` is not changed.** The tab shows "Plans" until the first `paintTitle()`. Change it to `Shipyard` together with `baseTitle` and the `|| 'Plans'` in `paintTitle()` (`app.js:459`, `app.js:481`). Step 12 names `setSelTitle()`, but the fallback `'Plans'` is in `paintTitle()`, not in `setSelTitle()`.
- **N9 [Edge case] `boardWithTag('scout')` with a pick.** The scout summary link means "every proposal" (`app.js:5143-5147`). With a project pick, the proposals of other projects are hidden. Decide: `boardWithTag` resets the pick with `setScope('')`, or the Board shows the pick and says so.
- **N10 [Edge case] `revealInSide` clears the search box without need.** `openFromAlert` calls `revealInSide(key)` before `renderDetail` switches the pick (`app.js:4335-4336`). The scoped `visibleWts()` (step 6) excludes a worktree of another project, so `revealInSide` clears `#q` (`app.js:4349`). Switch the scope before `revealInSide`, or let `revealInSide` use an unscoped match.
- **N11 [Tests] Only the browser test covers the scope logic.** The hard rule "Tests for logic changes" is met for the four pure functions only. Move the B1 rule ("does this open need a switch / does this pick close the open plan") and the B2 URL rule into pure helpers in the scope block, and give each one a unit test that fails today.
- **N12 [Edge case] Two browser tabs share `dash-scope`.** Each browser tab keeps its own `scope` in memory but writes the same key, so a reload of tab A takes the pick of tab B. No `storage` listener is planned. Say that this is intended (the last pick wins at a reload), or add a listener as `dash-alerts` has (`app.js:4474`).

### Edge cases the plan should address

- A pick that excludes the open plan (B1): the open plan closes or moves to a tab of the pick, and a redraw never reverts the pick.
- Back / Forward over the entries "All projects" ↔ a pick, and a first load with a stored pick and no `?proj=` (B2).
- The empty main area under a project pick and under a group pick (B4).
- An unknown or removed project or group in `?proj=` on the first paint (N3).
- A `?sel=` link plus a `?proj=` link that disagree: `sel` wins, and the URL is then replaced with no new entry.
- Group pick while a plan in that group is open (N1).
- ⚡ during an in-flight all-projects request while the pick changes (N5).
- `boardWithTag('scout')` under a pick (N9).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated. They exist, but `'Plans'` is in `paintTitle()`, not in `setSelTitle()` (N8), and the `scopeMenu` order is not the sidebar order (N6).
- [x] Reference implementation mirrored, deviations justified (`#hdmenu` toggle placement `app.js:5965-5970`, session tabs block + `pageBlock` test `dashboard.test.mjs:345-354`).
- [ ] Breaking changes for changed symbols listed (consumer search done). Missing: `dashboard.test.mjs:318` (home link), `page.html:4` `<title>`, the `app.css:33-36` comment.
- [x] Wiring & registration matches the code (the DOM ids through `byId`, the listeners next to `#hdmenu`, `headerScript` reads only `.hdl`, `#hdtabs`, `--asw`, `--hdl`).
- [x] Scope stays inside the goal; no open decision is taken silently. The mute stays in plan 2. N1 narrows an owner rule without a reason.
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint. N/A: no endpoint changes.
- [x] Restart after dashboard changes respected (the worktree run lists it under Open items; the changelog summary says it).
- [x] No npm dependencies respected.
- [ ] Public repo: no private data respected. The repo files are fine, but the Browser test writes the real registry (B5).
- [x] Global rules affect every project respected (no root CLAUDE.md or skills/ change).
- [x] Never stop processes by name respected (stop by PID).
- [ ] Tests for logic changes respected. Only partly: the switch and URL logic have no unit test (N11).
- [x] Docs: current state only respected (the named sections exist: `docs/plans-dashboard.md` "Board" :150, "Tabs and keyboard shortcuts" :166 with "right of **Plans**" :168, "Groups and the checklist" :376).
- [x] Contracts respected (no shared contract source; `proj` and `dash-scope` are new and page-local).
- [ ] "How to verify" commands are real and can fail. They are real, but `npm test` fails as planned because of B3.

```
Update the plan at .plans/20261129-154300-project-picker.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In setScope(v), close an open plan that is outside the new scope: open the first shownTabs() key of the new scope, else goHome() (a group pick: showChecklist(g)). Make the step 4 switch in renderDetail() run only when the open key changed since the last renderDetail. Otherwise every state tick (refreshOnce -> renderDetail(false)) and every Plan | Files click reverts the pick. (evidence: apps/dashboard/page/app.js:4546, app.js:1119-1121, app.js:4816)
2. Make readUrl take an at-start flag. At start, a missing proj means the stored scope. On popstate, a missing proj means ''. The first syncUrl after the start must replaceState when only proj differs. Put this rule in a pure helper in the scope block and unit-test it. In the popstate listener, also save dash-scope and call drawScopeBtn() and drawSessionTabs(). (evidence: app.js:721-745, app.js:748, app.js:3920)
3. Add a step that updates the test "the tab icon is the Shipyard icon ... and the header has no logo". It asserts title="close the open plan">Plans</a>. Hide .hdico in a wide window and show only the icon at 1200 px or less, as the owner decision says. List the test under Breaking changes. (evidence: apps/dashboard/test/dashboard.test.mjs:311-319)
4. Scope the empty main area. renderEmptyDetail() and renderList()'s ckOn use ckPick() (the last or the first group), not the pick. Define the view for a group pick (that group's checklist) and for a project pick, and add a Browser test row. (evidence: app.js:3927, app.js:5334, app.js:573)
5. Run the browser-test dashboard with HOME=<scratch dir> and a made-up ~/.claude/pipeline-projects.json (acme-web and acme-api in group acme-product, plus demo, client Example Co). Do not create a group through Settings on the real registry. (evidence: apps/dashboard/server.mjs:48-49, apps/dashboard/test/dashboard.test.mjs:164-166)

SHOULD FIX:
1. Say what a group pick does while a plan inside the group is open, and give the reason for any condition on the owner rule "Picking a group shows the group's checklist". (evidence: plan step 2)
2. In step 5, replace the showChecklist(ckq) call at the ?checklist= start code when ckq is a valid group (setScope already calls it), and keep it only for the fallback. (evidence: app.js:5989-5993)
3. In step 5, run scopeValid right after state = next and before renderList()/renderDetail(); when the value falls back to '', save dash-scope and call syncUrl(). (evidence: app.js:4517, app.js:4539)
4. Rename the global scope to projScope (and setProjScope): about 25 lanes uses already name a parameter scope. (evidence: app.js:3730, app.js:3813, app.js:3842)
5. In step 10, replace the btn.disabled = false of the openLanes finally block with drawScopeBtn(), and keep ⚡ disabled while a '*' fetch is open. Reuse the existing openSuggestAll listener. (evidence: app.js:3822-3826, app.js:3847, app.js:3894)
6. Make scopeMenu follow the real sidebar order (a group at the place of its first project), or drop "in sidebar order". Define repos: n, and the case of a group with repos of two clients. (evidence: app.js:578-591)
7. Update the app.css comment about the tabs at the sidebar's right edge (--hdsw clamps to 0 with the wider --hdl). Measure --hdl at --fs 1, 1.08 and 1.18 and with .nativemenu. Say that the Shipyard headerScript min-width also clamps and needs no change. (evidence: app.css:33-37, apps/plans-mac/src/main.swift:65)
8. Change <title>Plans</title> in page.html to Shipyard. The 'Plans' fallback is in paintTitle(), not in setSelTitle(). (evidence: page.html:4, app.js:459, app.js:481)
9. Decide what boardWithTag('scout') does under a pick ("every proposal"). (evidence: app.js:5143-5147)
10. In openFromAlert, switch the scope before revealInSide, or let revealInSide use an unscoped match, so that the search box is not cleared without need. (evidence: app.js:4335-4336, app.js:4349)
11. Say whether two browser tabs share the pick at a reload (dash-scope) or get a storage listener. (evidence: app.js:4474)

ADD THESE EDGE CASES:
- A pick that excludes the open plan: the plan closes or changes, and a redraw never reverts the pick.
- Back/Forward over "All projects" and a pick, and a first load with a stored pick and no ?proj=.
- The empty main area under a project pick and under a group pick.
- An unknown or removed ?proj= value on the first paint.
- A ?sel= and a ?proj= that disagree: sel wins, and the URL is replaced with no new entry.
- ⚡ during an all-projects request while the pick changes.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
