**Validation round:** 3

## Plan validation: 20261203-225500-chats-screen.md

**Verdict:** APPROVE WITH CHANGES

The round 1 and round 2 fixes are in the plan. I did not raise them again. Most of the plan matches the code: `fullState()`, `conductorState()`, `sprintsState()`, `askFile()`, `loadConductor().on`, `sprintView()`, the `./sprints.mjs` import line, the test files and the doc sections. One blocking gap remains. The address-bar paths and the page start never call `applyScreen()`, so a reload or Back to `?screen=chats` draws the list into a hidden `#chatside`.

### Blocking issues

- [Discrepancy / wiring] No path that reads the screen from the address calls `applyScreen()`. Step 10 defines `drawScreen()` as only `renderChatList()` + `renderChatsMain(true)` (Chats) or `renderList()` + `renderDetail(true)` (Plans), and only `showScreen()` calls `applyScreen()`. Step 11 replaces the `renderList(); renderDetail(true)` pair in `popstate` and `showDashboard()` with `drawScreen()`, and step 19 makes `readUrl()` set `screenNow`. Nothing else toggles the screen. The page start (`app.js:8679` `readUrl(true); … applyView(); applyPage(); … refresh();`) also has no `applyScreen()`. — evidence: `apps/dashboard/page/app.js:1168-1170` (popstate calls `applyPage()`, not a screen function), `app.js:6622-6628` (`showDashboard()`), `app.js:8679-8684` (start); plan steps 10, 11 and 19. — What goes wrong: (1) A reload of `/dashboard?screen=chats` (D13: "a reload keeps the screen") has `screenNow = 'chats'`, so the gate sends the first refresh to `renderChatsMain(false)`. But `body.chatsview` is off and `#chatside` stays `hidden`, so the owner sees the plan sidebar, an empty plan list area and a chat panel in the old side-by-side layout. (2) Back from Chats to Plans: `renderDetail(true)` runs with `screenNow === 'plans'`, so the gate does not call `applyScreen()` either, and `body.chatsview`, the column layout and `#chatside` stay on. (3) Forward from Plans to Chats: the list is drawn into a hidden `#chatside`. The browser test (Back twice, Forward once) would catch this, but the steps as written build it wrong. — Fix: make `drawScreen()` call `applyScreen()` first. Then `popstate`, `showDashboard()` and the page start (after `readUrl(true)` / `applyPage()`) all set the body class, `#chatside` and `aria-pressed` from `screenNow`. Add a page-source test that `drawScreen()` calls `applyScreen()` (or that `popstate` and the start call it).

### Non-blocking concerns

- [Layout] D5 says the chat panel "fills the area", but step 20 lists only `width:auto !important; max-width:none !important`. `#chat` has `flex:0 0 auto` (`app.css:738`) and `section { flex:1 }` (`app.css:278`) gives `#detail` the growth. In a column `.mainrow`, `#chat` then takes the height of its content: it does not fill the space below a short head, and a long chat log can overflow it. — Suggestion: add `body.chatsview #chat { flex:1 1 0; min-height:0 }` and `body.chatsview #detail { flex:0 1 auto }` (with the 35% `max-height`) to step 20. Keep `flex:1` for `#detail` only under `sprintview`.
- [Tests] Step 22's grep (`chatsBtn\|newBtn\|openSession(key)`) does not list one existing check that step 18 breaks: `apps/dashboard/test/dashboard.test.mjs:1014` pins `{ id: 'chats', label: 'Chats: show all', run: () => openSearch('chat') }`, and step 18 changes that action to `showScreen('chats')`. The comment at `:1011` ("the 💬 Chats header button opens the palette with only the chats") becomes wrong as well. — Suggestion: name line 1014 in step 22, or add `Chats: show all` to the grep.
- [Discrepancy] Step 11 says "each other `renderDetail(true)` call … opens a plan". Two do not: the ⟳ Reload PR handler (`app.js:2565`) and the local push (`app.js:3208`) call `renderDetail(true)` after an `await refresh()`, as a redraw. If the owner switches to Chats while that request runs, the gate takes the owner back to Plans. — Suggestion: in those two handlers, skip the redraw when `screenNow === 'chats'` (or call `renderDetail(false)` there), and correct the sentence in step 11.
- [Scope / harness] `chatsModel()` is called "pure", but step 9 scopes rows "by `scopeHas()`". The test must cut out the `// --- project scope ---` block too (as `test/dashboard.test.mjs:495` does), or `chatsModel()` must take `scopeHas` as an argument. Step 8 says "in one block that the test can cut out" but names no markers. — Suggestion: name the block markers (for example `// --- chats screen ---` / `// --- end chats screen ---`) and say how the harness gives it `scopeHas`.
- [Measurement] Step 21 starts "one of `main`" but does not say from which folder. The pipeline runs in a worktree of `auto/<slug>`, and the main checkout is the live service's folder. — Suggestion: name the folder (for example a second throwaway `git worktree add` of `origin/main`, removed after) and check that `curl` is in `.claude/settings.json` `permissions.allow`, or a headless run gets a denial (not verified).
- [Edge] `startTour()` (`app.js:5157-5163`) calls `setPage('dashboard')` and opens a plan only when `!selected`. On the Chats screen with a plan still in `selected`, the tour then points at the plan pane while the Chats screen shows. — Suggestion: `startTour()` switches to the Plans screen first, as `showChecklist()` and `openBoard()` do in step 11.

### Edge cases the plan should address

- A reload of `/dashboard?screen=chats&chat=group%3Aacme%2Fconductor` before the first state arrives: the body class and the Chats column must show from the start. The list says "loading…" until `chatsInfo` arrives, and `chatPick` must not be cleared as "gone" (D15) while `state` is still empty.
- D15 with `chatPick = null`: `renderChatsMain()` should call `syncUrl()`, so the address drops `chat=` and Back does not reopen a chat that is gone.
- A Reload PR or push request that ends after the owner switched to Chats (see the third concern above).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`fullState()` groupInfo loop `server.mjs:742-747`, `conductorState()` leads `server.mjs:1758-1762`, `sprintsState()` `server.mjs:1920`, `askFile()` `server.mjs:6116`, `conductorSettings().on` `conductor.mjs:45`, `sprintView()` ticket shape `sprints.mjs:238-242`, page symbols, doc sections, roadmap "Parent plans")
- [x] Reference implementation mirrored, deviations justified (D5 column layout)
- [x] Breaking changes for changed symbols listed (consumer search done; one extra existing test line, see non-blocking)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered): `applyScreen()` is not wired into popstate, `showDashboard()` or the page start
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the existing `/api/state` route checks stay)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261203-225500-chats-screen.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make drawScreen() call applyScreen() first (step 10), so popstate, showDashboard() and the page start set body.chatsview, #chatside and aria-pressed from screenNow. Also call it at the page start after readUrl(true) / applyPage(). Add a page-source test for it. (evidence: apps/dashboard/page/app.js:1168-1170, 6622-6628, 8679-8684; today only showScreen() calls applyScreen())

SHOULD FIX:
1. In step 20, add body.chatsview #chat { flex:1 1 0; min-height:0 } and make #detail flex:0 1 auto with its 35% max-height (flex:1 only under sprintview), so the chat fills the area as D5 says. (evidence: apps/dashboard/page/app.css:738 "#chat { flex:0 0 auto; …", app.css:278 "section { flex:1; …")
2. In step 22, also name the palette check at apps/dashboard/test/dashboard.test.mjs:1014 ("Chats: show all" run openSearch('chat')) and its comment at :1011, or add "Chats: show all" to the grep. (evidence: dashboard.test.mjs:1011-1014)
3. In step 11, correct "each other renderDetail(true) call opens a plan": the ⟳ Reload PR handler and the local push redraw after an await. Make them skip the redraw on the Chats screen. (evidence: app.js:2565, app.js:3208)
4. Name the cut-out markers of the Chats helper block and say how the chatsModel() harness gets scopeHas (the project scope block, as dashboard.test.mjs:495, or an argument). (evidence: plan steps 8-9)
5. In step 21, say where the main-code test dashboard runs from (for example a throwaway git worktree of origin/main, removed after), and check that curl is allowed in .claude/settings.json for a headless run.
6. Make startTour() switch to the Plans screen first, as showChecklist() and openBoard() do. (evidence: app.js:5157-5163)

ADD THESE EDGE CASES:
- A reload of /dashboard?screen=chats&chat=… before the first state: the Chats column shows at once, and chatPick is not cleared as "gone" while state is empty.
- When D15 clears chatPick, call syncUrl(), so chat= leaves the address.
- A Reload PR or push request that ends after the switch to Chats does not pull the owner back to Plans.

Do not change anything the validation did not flag.
```
