**Validation round:** 1

## Plan validation: 20261211-175008-checklist-plan-peek-and-search.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Edge case / wrong behaviour] The search box loses a typed space, so a search with two words does not work in the browser. Step 6 sets `const q = String(ctx.ckSearch.q || '').trim()` and writes `value="<escA q>"` into the new `#ckq`. Step 3 sets `ckSearch.q = value` with no trim, and step 7 puts the old `selectionStart` / `selectionEnd` back after the paint. Example: Ana types `acme ` and waits more than 150 ms. The repaint draws `value="acme"` and the cursor goes to the end (position 5 is cut to 4). She types `web` and the box holds `acmeweb`, not `acme web`. The same happens on every refresh tick, because the paint key holds the raw `ckSearch.q`. — Plan lines 116-122 (steps 3, 6 and 7); `apps/dashboard/page/js/checklist/panel.js:61` (`paint()` replaces the whole body) — D7 ("each word of the query, split at spaces") and the unit test `'acme-web picker'` work only in the harness, not for a person who types. — Fix: in `checklistHtml()`, write the raw `ctx.ckSearch.q` into `value=` (escaped) and use the trimmed text only to match, to count and for the "No ticket matches" line. Add a harness test: `setQuery('picker ')` gives `value="picker "`.
- [Edge case / wrong behaviour] A click on the empty part of the peek closes it. The plan closes the dialog on "a `click` whose target is the dialog itself (the backdrop) (as `#grpdlg`)" (plan line 117). Step 4 makes `#peekdlg` the full-height sheet itself (`height:100vh; padding:14px 22px`). The click target is then the dialog for each click on its padding, and for each click below a short plan text (the empty lower part of the sheet). `#grpdlg` and `#boarddlg` do not have this problem because they are only as high as their form (`apps/dashboard/page/js/checklist/sidebar.css:30`). — Plan lines 117 and 119; `apps/dashboard/page/js/checklist/panel.js:3` — The owner clicks the sheet to select text or to put the focus there, and the peek closes and the row blinks. That breaks 1B ("a click on the dark area closes it"). — Fix: put the content in one inner element that fills the sheet (for example `<div class="pk-in">` with `min-height:100%` and the padding, and `padding:0` on the dialog), or close only when the click point is outside `D.getBoundingClientRect()`. Add one row to the Browser test: "a click on the empty part of the sheet does not close it".

### Non-blocking concerns

- [Breaking changes] The place of `data-peek-sprint` in the link is not named. Existing tests match the exact link text `data-sopen="acme-api/a42" title="a42">a42</a>` (`apps/dashboard/test/dashboard-page-sprints-a.test.mjs:137`) and `data-sopen="acme-api/20261204-115508-picker-ui-42" title="Picker &lt;b&gt;UI&lt;/b&gt;">picker-ui-42</a>` (`:139`). The attribute between `data-sopen` and `title`, or after `title`, breaks both. — Say "put `data-peek-sprint` right after `href="#"`, before `data-sopen`", or list the two assertions under Breaking changes.
- [Breaking changes] The consumer list leaves out two test files that import the changed helpers: `apps/dashboard/test/dashboard-page-pr-modules.test.mjs:35` and `apps/dashboard/test/dashboard-page-layout.test.mjs:35` (both import `ckSprintParts, sprintItem, sprintPage`). They look unaffected, but the plan says the list comes from a grep, and that grep finds them. Add them, or say why they need no change.
- [Edge case] Folds stay open after a search. `renderChecklist()` binds `toggle` on each `details[data-ckfold]` and saves `ckFolds.set(key, el.open)` (`apps/dashboard/page/js/checklist/panel.js:125`). A `<details open>` that a paint inserts fires `toggle`, so the folds that the search opened by force (`hist`, `hist:<name>`, `sp:<name>`) are saved as open. After Esc clears the query, the Sprint history and each ended sprint that matched stay open. — With a query, leave out the `data-ckfold` attribute of the folds that the search forces open, or do not save a toggle while `ckSearch.q` is set.
- [Edge case] The reduced-motion row never loses its outline. With `prefers-reduced-motion`, step 4 sets `animation:none` on `tr.ck-blink td`, so no `animationend` fires and `ck-blink` stays on the row until the next paint (that comes only when the data changes). D6 says "a static outline for the same time". — Remove the class with a `setTimeout` of 1.2 s as well as on `animationend`.
- [Edge case] The plan text cache never refreshes, and a failed read shows as plan text. `peekPlanText()` keeps a module `Map` with no expiry and reads `.text()` with no `r.ok` check. `/api/plan` gives `400 {"error":"bad request"}` as JSON and `(plan not found)` with status 200 (`apps/dashboard/server.mjs:680-684`). The plan view reads again on `loadPlan` (`apps/dashboard/page/app.js:714-715`). — Read again at each `openPeek()` (cache only for ‹ › in one open peek), check `r.ok`, and do not cache a failure. Also say that `paintPeek()` does not call `peekPlanText()` when `p` is null (the step order reads as if it does).
- [Edge case] The blink can pick the wrong link. One sprint's rows can be on screen twice: an ended sprint with `others` gets a warning card whose fold calls `sprintDetailHtml()` (`apps/dashboard/page/js/checklist/sprints.js:430-431`), and its history fold calls it too (`:529`). One plan can also be under two tickets (the plan's own D4 test). `querySelector` takes the first match, which can be inside a closed fold. Then nothing blinks, but the row the owner came from is on screen. — Take the first match that has an `offsetParent` (`querySelectorAll`), or keep the clicked link (or its row index) in `peekState`.
- [Edge case] Ending a search can leave the owner in a view they did not pick. Step 3 sets `ctx.ckView = 'sprint'` on input. Step 6 already forces `cur = 'sprint'` while a query is set. After Esc clears, the page stays on Sprint for the rest of the session (not saved), but the harness test "with `setQuery('')`: … the Now view as before" says the opposite. — Pick one: do not set `ctx.ckView` (the view goes back to the tab the owner picked), or say in D7 and in the docs paragraph that a search leaves the Sprint view open.
- [Edge case] The match count can count tickets that no view shows. Step 6 counts "the tickets of all sprints of `d.sprints`", but a query hides the warning cards (`groups.fix`). Tickets of a sprint whose status is not active, paused, proposed or ended show nowhere (`apps/dashboard/page/js/checklist/sprints.js:425-434`). Then the line says "1 ticket match" over an empty Sprint view with no "No ticket matches" line. — Count only the sprints that the query view shows (live, plus ended in the history).
- [Edge case] A paint during an input method (IME) word ends the word. The 150 ms repaint and a refresh tick replace `#ckq` while `isComposing`. — Skip the repaint while composing, and repaint on `compositionend`.
- [Edge case] The `[` and `]` keys and other keyboard layouts. Step 3 asks for "no modifier". On a German Mac layout, `[` is ⌥5, so `e.altKey` is true and the key never works. — Check `e.key === '['` / `']'` with no ⌘ and no Ctrl, and allow ⌥.
- [Wording] `1 ticket match` (Tests, plan line 146) is not correct English. Use `1 ticket matches` / `2 tickets match`, and test both.
- [Wiring] The `sprintTicketHit` row of the wiring table names `peek.js` as an importer. Step 3 imports only `sprintPeekKeys` there, and step 8 imports `sprintTicketHit` into `app.js`. Make the table say what the steps do.
- [Template] Steps 2, 3 and 7 each hold several functions and more than 5 minutes of work. Split them (for example 2a sprintRowHtml/sprintDetailHtml, 2b sprintBoxHtml/sprintHistoryHtml; 3a state and pure helpers, 3b paintPeek, 3c the dialog and key bindings, 3d bindCkSearch).
- [Owner decision] The parent's open decision for plan 2 says "Ask when plan 2 is written" (`.plans/20261211-172343-dashboard-navigation-parent.md:60`). The plan asks it and builds option A, which is the smallest scope, and no step depends on the answer. That is acceptable, but the run report should list the question under Open items so the owner sees it.

### Edge cases the plan should address

- A space at the end of the query (see blocking 1): the box keeps it, and the next word stays separate.
- A click inside the sheet but not on its content (see blocking 2): the peek stays open.
- The owner types in the box while a `/api/ledger` request is on its way: the paint uses the newest `ckSearch.q` and the newest cursor place (this works today; keep it in the browser test).
- A sprint pill click (`ckShowSprint`) or the **Now** tab while a query is set: say what shows (today the query wins over the pick, and the next typed character brings the Sprint view back).
- A query with only spaces: no match line, no forced Sprint view (`q.trim()` is empty). Add it to the harness test.
- A plan in the peek that is archived or moved to `done/` between two refreshes: `find()` gives null, so "Open full page" is disabled and the text says "This plan is not in the plan list."

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`sprintRowHtml(t, n, now, next, live)` sprints.js:162, `sprintDetailHtml` :359, `sprintBoxHtml` :402, `sprintHistoryHtml` :500, `sprintNeed` :99, `CK_STEP_RANK` :79, export line :537; `keysOwned` app.js:2675, `paletteOpen` :2513, `find` :306, `planIssues` imported at :14, `checklistOperations` :3837, `initSprints(checklistOperations)` :3841, page-wide Esc `dialog[open]` :1841; `#boarddlg` page.html:84; `cards.css` styles.mjs:22; harness regexes dashboard-page-helpers.mjs:22, 27-29; docs paragraph plans-dashboard.md:636)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the link-text assertions at sprints-a:137/139 and two importing test files are not listed
- [x] Wiring & registration matches the code (declared, exported, imported, registered); the harness changes are complete: `ckSearch` and `sprintTicketHit` go into `ckSprintParts()`, so the three `checklistHtml` harnesses of dashboard-page-checklist.test.mjs (:213, :307, :344) get them too
- [x] Scope stays inside the goal; no open decision is taken silently (the 🗂 question is asked; option A is the minimal build)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json; `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in RUN_EXTRA_ALLOW; no deny rule matches)

```
Update the plan at .plans/20261211-175008-checklist-plan-peek-and-search.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 6, write the raw ckSearch.q (escaped) into the value of #ckq, and use the trimmed text only to match, to count and for the "No ticket matches" line; add a harness test that setQuery('picker ') gives value="picker " (evidence: plan lines 116-122; apps/dashboard/page/js/checklist/panel.js:61 replaces the whole body, so a trimmed value drops the space the owner just typed).
2. Make a click inside the peek sheet never close it: put the content in one inner element that fills the sheet (padding on it, padding 0 on the dialog), or close only when the click point is outside the dialog's bounding rectangle; add a Browser test row "a click on the empty part of the sheet does not close it" (evidence: plan lines 117 and 119; the full-height dialog is its own click target below short content, unlike #grpdlg in apps/dashboard/page/js/checklist/sidebar.css:30).

SHOULD FIX:
1. In step 2, say that data-peek-sprint goes right after href="#", before data-sopen, so the exact-text assertions stay true, or list them under Breaking changes (evidence: apps/dashboard/test/dashboard-page-sprints-a.test.mjs:137 and :139).
2. Add dashboard-page-pr-modules.test.mjs and dashboard-page-layout.test.mjs to the Breaking changes consumer list (evidence: both import sprintPage and ckSprintParts at line 35).
3. Stop the search from saving its forced-open folds into ckFolds (leave out data-ckfold on the folds that a query opens, or skip the save while a query is set) (evidence: apps/dashboard/page/js/checklist/panel.js:125).
4. Remove ck-blink with a 1.2 s setTimeout too, because animationend does not fire with prefers-reduced-motion (evidence: plan step 4, D6).
5. peekPlanText(): read again at each openPeek(), check r.ok, do not cache a failure, and do not call it when find() gives null (evidence: apps/dashboard/server.mjs:680-684; apps/dashboard/page/app.js:714-715).
6. For the blink, take the first matching link that is on screen (offsetParent), or keep the clicked link in peekState (evidence: apps/dashboard/page/js/checklist/sprints.js:430-431 and :529 draw the same sprint table twice).
7. Decide whether bindCkSearch sets ctx.ckView = 'sprint'; make D7, the docs paragraph and the setQuery('') test agree (evidence: plan lines 118, 121, 146).
8. Count only the tickets of the sprints that the query view shows (evidence: apps/dashboard/page/js/checklist/sprints.js:425-434 hides the warning cards).
9. Skip the repaint while an input method builds a word (isComposing) and repaint on compositionend.
10. Accept [ and ] with ⌥ (check only that ⌘ and Ctrl are not pressed), for layouts where [ needs ⌥.
11. Write "1 ticket matches" / "2 tickets match" and test both (evidence: plan line 146).
12. Make the sprintTicketHit wiring row say app.js imports it and peek.js does not (evidence: plan lines 95, 111, 123).
13. Split steps 2, 3 and 7 into steps of 2 to 5 minutes each.
14. List the open 🗂 question under the run report's Open items.

ADD THESE EDGE CASES:
- A space at the end of the query stays in the box, and the next word stays separate.
- A click inside the sheet but outside its content does not close the peek.
- A query of only spaces shows no match line and does not force the Sprint view.
- A sprint pill click or the Now tab while a query is set: say what shows.
- A plan that leaves the plan list between two refreshes: Open full page is disabled and the text says "This plan is not in the plan list."

Do not change anything the validation did not flag.
```
