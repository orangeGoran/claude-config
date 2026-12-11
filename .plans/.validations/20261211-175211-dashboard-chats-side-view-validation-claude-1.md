**Validation round:** 1

## Plan validation: 20261211-175211-dashboard-chats-side-view.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Breaking changes / harness] The `appStatus()` harness test is not listed and will fail. — `apps/dashboard/test/dashboard-page-layout.test.mjs:38-50` cuts `function appStatus() {…}` out of `app.js` and runs it with `new Function('plans', 'pcs', 'boardCol', 'starting', 'byId', 'document', 'settingsDirty', 'chatDraft', 'chatImgs', 'PAGE_BOOT', …)`. Step 15 / D8 makes `appStatus()` read `chatGroups(state)` (`app.js:2733-2745` today). — In the harness, `chatGroups` and `state` are not declared, so every `run()` throws a ReferenceError and the full run fails. The dashboard AGENTS.md rule "A harness that cuts code out of `app.js` declares every global it reads" (`apps/dashboard/AGENTS.md:13`) applies. The plan's Breaking changes (consumer of `appStatus()`: "Shipyard's Dock badge" only), Affected files and How to verify do not name this test. — Add `dashboard-page-layout.test.mjs` to Affected files, Breaking changes and How to verify. Pass `state` and `chatGroups` into the harness, and add cases for D8: a conductor with `ask` counts 1 in `needs`, a lead with `asks` counts 1, a busy conductor or lead counts in `working`.

- [Wiring / init order] At page start, `applySide()` calls `renderChatSide()` before `initChatsSide()` has set its `ctx`. — Step 11: `applySide()` "calls `ctx.renderChatSide()` when the view is `'chats'`". Plan 1 step 2 (last bullet) runs `applySide()` inside `initActivityBar()`. Step 15 calls `initChatsSide({ … })` *after* `initActivityBar(...)`. Step 8: `renderChatSide()` first calls `drawChatsBtn()`, which reads `ctx.pcs` / `ctx.byId`. — With `dash-side-view` = `chats` saved (step 5 of the browser test: "reload with the Chats view open"), `renderChatSide()` runs with `ctx` undefined and throws a TypeError at the top level of `app.js`. The page then does not start. — Call `initChatsSide(...)` before `initActivityBar(...)`, or make `renderChatSide()` and `drawChatsBtn()` return at once while `ctx` is not set. Add a text check for this order to `chats-side.test.mjs`.

- [Headless allow rule] The step 21 measure command has no allow rule. — Step 21: `node -e "fetch('http://127.0.0.1:<port>/api/state')…"`. `.claude/settings.json:4-52` allows only `node --test*`, `node .claude/scripts/*` (named scripts), `node apps/dashboard/state-load.mjs *`, `node apps/dashboard/dash.mjs *`, `node scripts/test-cost.mjs*`. `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:76`) has no `node -e` rule. — The headless run stops as BLOCKED at step 21. — Measure the size with an allowed command. Option 1: `curl -s -o /dev/null -w '%{size_download}' http://127.0.0.1:<port>/api/state` matches `Bash(curl -s -o /dev/null -w *)` and gives the body size. Option 2: measure the `chatsInfo` part inside the new e2e test (`conductor-chats-info.test.mjs`) and print it with `console.log` or a `t.diagnostic`.

- [Headless allow rule / browser test] The browser test needs a real `claude` under a throwaway HOME, and the keychain link has no allow rule. — Browser test "Account and data": "two project chats from the sheet (the keychain link of the dashboard AGENTS.md rule for a real `claude`)". The table also needs "a lead permission card" and "a project chat permission card". `apps/dashboard/AGENTS.md:18` needs `ln -s <test home>/Library/Keychains ~/Library/Keychains`. No `Bash(ln*)` rule exists in `.claude/settings.json` or in `RUN_EXTRA_ALLOW`/`write_run_settings()` (`auto-pipeline.sh:396` has only `Bash(mkdir*)`). No repo tool or test makes this link (`grep -rln "Library/Keychains" .claude skills apps/dashboard/test` finds nothing). I cannot read `.claude/settings.local.json`. — The run stops as BLOCKED at the link, or it starts chats that say "Not logged in", and the "Same in every place" table cannot be checked. — Either start the test dashboard with the fake `claude` of `test/conductor-helpers.mjs` on `PATH` (`DASH_PORT=<port> … PATH=<fake bin>:… node apps/dashboard/server.mjs` still matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`) and script the permission asks, or mark the real-chat rows as an owner check under Open items. Say which one.

### Non-blocking concerns

- [Wiring] `chatGroups` is missing from the `app.js` import list. — Step 15 imports only `initChatsSide, renderChatSide, drawChatsBtn`, but `appStatus()` calls `chatGroups(state)`. The Wiring & registration row for `chats-side.js` has the same gap. — Add `chatGroups` to the import line and to the wiring row.
- [activity-bar paint] The `MutationObserver` paint of plan 1 does not see the view. — Plan 1 step 2: "a `MutationObserver` on `document.body` `class` calls the `aria-pressed` paint" for `#actPlans` with `sidePressed(...)` only. Step 11 changes `applySide()`, but it does not say that the observer's paint also uses `view === 'plans'` and paints `#chatsBtn`. If it does not, a Board or Stats exit marks 🗂 as pressed while the Chats view shows. — Make the observer call the one paint function that `applySide()` uses, and add a text check.
- [Performance] `sprintsState()` does full work on every `/api/state` build. — `routes/sprints.mjs:220-256` builds `planRows()`, reads the sprint files and saved state, and for each ended sprint runs `sprintTimes()` (an events file read) and `sprintReport()`. Step 5 then keeps only the live sprints. `fullState()` also runs for `groupState()` (GET `/api/ledger`, `project-state.mjs:103-108`), so the ledger now computes `sprintsState()` twice, and the watcher's sprint step (`routes/watcher.mjs:416`) also builds it once per tick. — Consider a `{ live: true }` option on `sprintsState()` that skips the ended sprints, or build `chatsInfo` only in `buildStateBody()`. Step 21 measures only `/api/state` times, so also note the GET `/api/ledger` time.
- [Log noise] With a sprint file that always throws, step 5 logs one line on each `/api/state` build (each 5 s per open page, after the cache). — Log a message only when it changes from the last one, per group.
- [No try around groupChats] `groupChats(g)` in step 5 has no `try`. A throw there (for example from `loadConductor()` or `existsSync`) fails the whole `/api/state`. `conductorState()` keeps a failed read from stopping the checklist (`ledger.mjs:201`). — Wrap it as the sprint part is wrapped, and fall back to `{ conductor: null, leads: [] }`.
- [Docs target] Step 19 names "the `appStatus()` line of 'Mac app'". The `appStatus()` line is in "Tabs and keyboard shortcuts" (`docs/plans-dashboard.md:311`). The Mac app lines that must change are `:383` (Dock badge) and `:398` ("A conductor chat (a group's checklist) is not in them"), and `:398` becomes wrong after D8. — Name these three lines.
- [Owner decision] D1 moves the rest of the owner's 2A decision ("The right panel keeps the Conductor", parent plan line 34) to a new plan 5. The split rule in the global instructions allows this. But the parent plan's item 5 exists only as an uncommitted change in the working tree (`git status`: `M .plans/20261211-172343-dashboard-navigation-parent.md`), and the Example step 5 of the parent still says "The Conductor stays on the right". — Tell the owner about the deferral in the run report or PR (under "Needs you"), and make sure the parent plan change with item 5 is committed with the plan.
- [Stop by PID] The browser test and step 21 say "stop it by its task id or PID". No `Bash(kill*)` rule exists. — Say TaskStop by task id (as plan 1 does).
- [Esc] The `goHome()` Esc path ignores a key from a text field (`app.js:1850`: `!(e.target.closest('input, textarea, select, [contenteditable="true"]'))`). With the chat in the middle, the cursor is often in `#cin` (a new chat focuses it), so Esc does nothing. — Say in D5, the docs and the browser test that Esc works only when the focus is outside the message box, or add an Esc rule for `#cin`. This is a decision, so ask the owner if it changes behaviour.
- [Server test cleanup] The new e2e test registers a group with `world()`. Say that it relies on the top-level `afterEach()` / `cleanupTest()` of `test/conductor-helpers.mjs` (dashboard AGENTS.md:16), as the other `conductor-*.test.mjs` files do.
- [Step size] Steps 7, 8, 11 and 15 each hold several sub-tasks (more than 5 minutes). Split them, for example step 15 into the `applyView()` line, the import and init call, the `refreshOnce()` swap and the operations, and the `appStatus()` change.
- [Measurement] "7 open `from-pipeline` tickets read" has no command (for example `gh issue list --label from-pipeline --state open`). This is not verified here.

### Edge cases the plan should address

- A conductor or lead row at 600 px or less: `renderChecklist()` sends `syncChat(null)` on a narrow screen (`checklist/panel.js:85`), so the chat that the row names never shows. Say what the row does there (the checklist drawer only, or a hint).
- A sprint row while plan 2's checklist search holds a query: plan 2 step 6 makes the Sprint view show every sprint that matches `ckSearch.q`, so `ckShowSprint(name)` does not show only that sprint. Clear the query on a sprint row click, or say that it stays.
- Esc with the cursor in the chat box (see above).
- A group whose conductor was never set up (`on: false`, no chat, no ask): D9 shows an "off" conductor row for each group in the pick. Say whether such a row shows, or only when `on || live || ask`.
- The same `chatsInfo` object is serialized once per project of the group (n copies in the body). Step 21 measures it; say the limit and what happens above 10% (Open item only).
- A sprint with `deadlineText: null` and no tickets (a proposed sprint with errors): the `sub` has no due part and `0/0`; check the bar width does not divide by 0.
- Search with an empty pick result (`q` matches nothing): show an empty-state text in `#chatlist`, not an empty box.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (plan 1 names checked against plan 1's text; docs `appStatus` line placement differs)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — `dashboard-page-layout.test.mjs` appStatus harness missing
- [ ] Wiring & registration matches the code (declared, exported, imported, registered) — `chatGroups` import missing; init order of `initChatsSide` vs `initActivityBar`
- [x] Scope stays inside the goal; no open decision is taken silently (D1 defers part of owner decision 2A to plan 5; tell the owner)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no new endpoint; `/api/state` access unchanged)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run — How to verify itself is fine; step 21 `node -e` and the browser test keychain `ln -s` have no allow rule

```
Update the plan at .plans/20261211-175211-dashboard-chats-side-view.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add apps/dashboard/test/dashboard-page-layout.test.mjs to Affected files, Breaking changes (consumer of appStatus()) and How to verify. Its appStatus harness runs the cut-out function with new Function(...) and declares only plans, pcs, boardCol, starting, byId, document, settingsDirty, chatDraft, chatImgs, PAGE_BOOT; pass state and chatGroups too, and add D8 cases (a conductor with ask counts 1 in needs, a lead with asks counts 1, a busy conductor or lead counts in working). (evidence: apps/dashboard/test/dashboard-page-layout.test.mjs:38-50, apps/dashboard/AGENTS.md:13)
2. Fix the init order: applySide() runs inside initActivityBar() and, with the Chats view saved, calls renderChatSide() before initChatsSide() has set its ctx. Call initChatsSide(...) before initActivityBar(...) in app.js, or make renderChatSide() and drawChatsBtn() return while ctx is not set; add a text check. (evidence: plan step 11 "calls ctx.renderChatSide() when the view is 'chats'", step 15 "call initChatsSide after initActivityBar", plan 1 step 2 init bullet)
3. Replace the step 21 `node -e "fetch(...)"` command, which has no allow rule for a headless run. Use `curl -s -o /dev/null -w '%{size_download}' http://127.0.0.1:<port>/api/state` (matches Bash(curl -s -o /dev/null -w *)) for the body size, and measure the chatsInfo part inside conductor-chats-info.test.mjs. (evidence: .claude/settings.json:4-52, .claude/scripts/auto-pipeline.sh:76)
4. The browser test needs a real claude under a throwaway HOME (keychain symlink, apps/dashboard/AGENTS.md:18), and no allow rule covers `ln -s`. Either start the test dashboard with the fake claude of test/conductor-helpers.mjs on PATH (keep DASH_PORT= first so Bash(DASH_PORT=* node apps/dashboard/server.mjs*) matches) and script the permission asks, or move the real-chat rows (project chat, lead and project chat permission cards) to an owner check under Open items. Say which. (evidence: .claude/scripts/auto-pipeline.sh:76 and :396)

SHOULD FIX:
1. Add chatGroups to the import from ./js/chat/chats-side.js in step 15 and to the Wiring & registration row. (evidence: plan step 15, app.js:2733)
2. In step 11, make plan 1's MutationObserver call the same aria-pressed paint as applySide() (view-aware, both #actPlans and #chatsBtn); add a text check. (evidence: plan 1 step 2 init bullet)
3. Reduce the sprintsState() cost in fullState(): add a live-only option that skips the ended sprints (sprintTimes, sprintReport), and note that GET /api/ledger now builds sprintsState twice; measure the /api/ledger time too in step 21. (evidence: apps/dashboard/routes/sprints.mjs:220-256, routes/project-state.mjs:103-108, routes/watcher.mjs:416)
4. Wrap ctx.ledgerNow().groupChats(g) in a try in step 5 (fallback { conductor: null, leads: [] }), and log a sprint error only when its text changes per group. (evidence: routes/ledger.mjs:201)
5. In step 19, name the docs lines to change: docs/plans-dashboard.md:311 (appStatus hook line), :383 (Dock badge) and :398 ("A conductor chat ... is not in them"). (evidence: docs/plans-dashboard.md:311, :383, :398)
6. Say in the run report or PR "Needs you" that D1 moves the conductor-beside-the-middle-chat part of owner decision 2A to plan 5, and commit the parent plan change with item 5. (evidence: parent plan line 34, git status M .plans/20261211-172343-dashboard-navigation-parent.md)
7. Stop the test dashboard with TaskStop by its task id (no Bash(kill*) rule). (evidence: .claude/settings.json)
8. State that the new e2e test relies on the afterEach cleanup of test/conductor-helpers.mjs. (evidence: apps/dashboard/AGENTS.md:16)
9. Split steps 7, 8, 11 and 15 into smaller steps.
10. Give the command that counted the 7 open from-pipeline tickets.

ADD THESE EDGE CASES:
- A conductor or lead row at 600 px or less: renderChecklist() sends syncChat(null) there (checklist/panel.js:85), so the chat never shows; say what the row does.
- A sprint row while plan 2's checklist search holds a query: the Sprint view shows all matching sprints; clear the query or say it stays.
- Esc while the cursor is in the chat box does nothing (app.js:1850); say so in D5, the docs and the browser test, or ask the owner.
- A group whose conductor was never set up: say whether its "off" conductor row shows.
- A sprint with deadlineText null and 0 tickets: no due part, and the bar must not divide by 0.
- A search with no match: an empty-state text in #chatlist.

Do not change anything the validation did not flag.
```
