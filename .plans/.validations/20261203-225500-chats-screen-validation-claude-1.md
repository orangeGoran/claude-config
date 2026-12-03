**Validation round:** 1

## Plan validation: 20261203-225500-chats-screen.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Discrepancy / would not compile] Step 9 adds `let screenNow = 'plans', chatSel = null;`, but `app.js` already declares `let chatSel = null;   // the lines that go with the next message` (apps/dashboard/page/app.js:1600, 6 uses). A second `let chatSel` in the same script is a SyntaxError, so the whole inlined page script fails to load. The plan also uses the name `chatSel` in D6, steps 10–15 and the URL logic. Fix: pick a new name (for example `chatOpenKey`) in D6, steps 9–15, and the doc section, and grep that it is free.

- [Discrepancy / wrong data on screen] The plan does not stop the Plans-screen draw paths from painting over the Chats screen. The 5 s state refresh calls `renderDetail(false)` when `selected` is set and `renderEmptyDetail()` when it is not (app.js:5530-5531). `renderDetail()` calls `syncChat(p)` for the plan (app.js:1203) and writes `#detail`. `renderEmptyDetail()` calls `syncChat(null)` or paints the checklist, and `renderChecklist()` then calls `syncChat(<conductor of the pick>)` (app.js:4869, 7672-7674). D6 keeps `selected` while the Chats screen shows, so every 5 s the chat head and the open chat are replaced by the plan (or the checklist and its conductor chat). Other callers do the same: alerts (app.js:6735), the palette (app.js:5992), the tab keys and strip (app.js:5750, 5763), `showChecklist()` (app.js:7601-7628), `openBoard()` (app.js:6587-6591), `showDashboard()` (app.js:6622-6628, which step 15 says "brings the screen back" but which calls `renderDetail(true)`). Step 10 only adds `renderChatList()` to the refresh. Fix: add a step that gives one rule: on the Chats screen, the refresh calls the chat-screen redraw and never `renderDetail()` / `renderEmptyDetail()`; any action that opens a plan, the Board or the checklist (palette, alert, tab key, group bar, Board) first calls `showScreen('plans')`. Add a page test that pins the guard in the refresh.

- [Discrepancy / wrong chat opens] Step 12 ends the new-session start with `chatSel = key; showScreen('chats'); focusChat()`. `focusChat()` is `syncChat(find(selected)); byId('cin').focus()` (app.js:1624-1627): it shows the chat of the Plans-screen item, so the chat that just started is replaced by the open plan's chat, or the panel hides when that plan has no chat. The same holds for the palette action "Chat: type a message" (app.js:6003) and Shipyard's `window.dashboard.focusChat` hook (app.js:6186) on the Chats screen. Fix: make `focusChat()` sync `chatItem(<open chat key>)` when `screenNow === 'chats'`, or only focus `#cin` there; say it in step 12 and test it.

- [Edge case / loop] Step 12 routes a project chat that reaches `renderDetail()` (a `?sel=` link, an alert) to the Chats screen, but does not say to clear `selected`. `selected` then stays a chat key, so the next `📋 Plans` click and every refresh on the Plans screen call `renderDetail()` with it again and jump back to the Chats screen. Note also that `openSession()` returns at once when `key === selected` (app.js:5762), so the chat check must come first. Fix: in step 12, set `selected` to null (or to the last plan) when a project chat key is rerouted, and put the `kind === 'chat'` check before the `key === selected` return.

### Non-blocking concerns

- [Layout] `#toasts` and `#mergedcard` sit at `right: calc(var(--chatw) + 16px)` (app.css:907, 978), and `--chatw` is the width of `#chat` + `#csplit` (app.js:1619-1621). With `#chat` at full width (D5), the toasts move off screen. `chatBind()` also sets an inline `style.width` from `chatW` (app.js:1661), which the D5 CSS must override. Add both to step 16.
- [Scope vs parent] The parent's Q1 says "the header count, ⌘K, Shipyard's appStatus() and the screen read it" (parent plan line 28). This plan does not add conductors or lead chats to the ⌘K palette. Either add a step or say why (for example "plan 2"). D4 also hides idle lead chats that are in no sprint, while the parent's list says 💬 Chats holds "lead chats that are not in a sprint" (parent line 24). D4 gives a reason, but this is a narrowing of an owner decision: confirm with the owner or name it in Context.
- [Tests] Step 6 builds the world with `world()`, which registers only the two group projects (conductor.test.mjs:610). The check "a project with no group has no chatsInfo" needs a third, ungrouped registry entry. Say how the test adds it.
- [Tests] The `appStatus()` test runs the function through `new Function('plans', 'pcs', …)` (dashboard.test.mjs:4763-4764). The new code reads `state` and `chatGroups()`, so the harness must declare both. Also name the marker block (`// --- chats screen ---` … `// --- end chats screen ---`) that holds the pure helpers, as the other blocks do (dashboard.test.mjs:495 `pageBlock`).
- [URL] `syncUrl()` returns early when `sel`, `tab`, `file`, `view` and `proj` are the same (app.js:1136), and pushes history only for those keys (app.js:1137). Step 15 must add `screen` and the chat key to both checks, or a screen switch writes no URL.
- [Stale text] The ＋ button goes, but these texts still name it or the sidebar Chats section: the palette empty text "Press ＋" (app.js:6066), the Unarchive title "Show this chat in the Chats section of …" and the Archive title "Take this chat out of the sidebar" (app.js:4342-4343), the alert "Open it from the Chats section of …" (app.js:7909) and the comment at app.js:7904. Update them in step 11/12.
- [Name clash] `sprintBrief()` gives `done` as a ticket count, while `sprintView()` gives `done` as a boolean "sprint done" (sprints.mjs:255). Use `doneCount` or say in the doc comment that it is a count.
- [Tabs] The tab filter at start (step 12) does nothing: `find()` has no state yet at app.js:5643. Only the refresh filter works. Also clean `previewTab`, `tabMru` and `closedTabs` (app.js:5645-5652) of project chat keys, or ⌃⇧T and Ctrl+Tab can reopen a chat tab.
- [Estimates] D2 says "the refresh stays small", but each project of a group carries the full `chatsInfo` copy (step 5) and `sprintsState()` reads the sprint files and builds `planRows()` per group on each build (server.mjs:1920-1924). Add one measure with `node apps/dashboard/state-load.mjs compare <portA> <portB>` (AGENTS.md Commands) to How to verify or the browser test.
- [Roadmap] Step 19 writes "plan 1 (the screen) is planned" into the roadmap in the same PR that builds plan 1. The roadmap pattern is "is built" for a merged plan (docs/roadmap.md:27). Write "built" (or "in PR").
- [Steps size] Steps 8, 10, 11 and 12 each hold several functions and handlers; each is more than a 2–5 minute step. Split them.
- [Reference] `chatBind()` calls `renderList()` when it clears an answered mark (app.js:1659); on the Chats screen the chat list must redraw too, or the "answered" state stays on the row.

### Edge cases the plan should address

- A group with no conductor file and no sprints — `chatsInfo` still has `conductor.on: false`, `leads`, `sprints: []`; the list shows "off".
- A sprint file that fails to parse while another is fine — step 4 gives `[]` for the whole group; say that the list then shows no sprints and where the error is visible (the checklist).
- The open chat item goes away (a project leaves the registry, a sprint ends, a chat is archived) — `chatSel` (renamed) must fall back to null and the right area must show an empty state, not a stale chat.
- A `?screen=chats&chat=<key>` link with a bad or unknown key — the screen must open with no chat, not throw.
- The pick changes to another project while a chat of the old pick is open — say whether the chat stays open (AGENTS.md dashboard: "Every view follows the project picker").
- Insights → Ship with `?screen=chats` in `dashSearch` — `showDashboard()` (app.js:6622-6628) must draw the Chats screen.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (`chatSel` already exists at app.js:1600)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) (`focusChat()`, refresh and other `renderDetail()` callers not covered)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (D4 narrows the parent's list; ⌘K part of Q1 not covered)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no new endpoint; `/api/state` unchanged access)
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
1. Rename the new open-chat variable: app.js already has `let chatSel = null;` (the lines that go with the next message). Pick a free name (for example `chatOpenKey`) and use it in D6, steps 9-15 and the doc section. (evidence: apps/dashboard/page/app.js:1600)
2. Add a step that keeps the Plans-screen draw paths off the Chats screen: on the Chats screen the 5 s refresh redraws the chat list and chat head and never calls renderDetail() or renderEmptyDetail(); every action that opens a plan, the Board or the checklist (palette, alert, tab strip and tab keys, group bar / showChecklist, openBoard, showDashboard) first calls showScreen('plans'). Add a page test that pins the refresh guard. (evidence: apps/dashboard/page/app.js:5530-5531, 1203, 4869, 7672-7674, 6735, 5763, 7601-7628, 6587-6591, 6622-6628)
3. Fix focusChat() for the Chats screen: it syncs the chat of `selected`, so the new-session end in step 12 and the "Chat: type a message" action and the Shipyard focusChat hook would show the plan's chat. Make it sync chatItem(<open chat key>) on the Chats screen, and test it. (evidence: apps/dashboard/page/app.js:1624-1627, 6003, 6186)
4. In step 12, clear `selected` (or set it to the last plan) when a project chat key is rerouted to the Chats screen, and put the kind === 'chat' check before the `key === selected` return in openSession(); else every later renderDetail() jumps back to the Chats screen. (evidence: apps/dashboard/page/app.js:5762, 1205)

SHOULD FIX:
1. Step 16: keep #toasts and #mergedcard on screen when #chat is full width (they use --chatw), and override the inline chat width that chatBind() sets. (evidence: apps/dashboard/page/app.css:907, 978; apps/dashboard/page/app.js:1619-1621, 1661)
2. Add the conductors and lead chats to the ⌘K palette, or say why not (parent Q1 names ⌘K); name D4's narrowing of the parent's "lead chats that are not in a sprint" in Context as needing the owner's yes. (evidence: .plans/20261203-225459-chats-screen-parent.md:24, 28)
3. Step 6: say how the test registers a third project with no group; world() registers only the two group projects. (evidence: apps/dashboard/test/conductor.test.mjs:610)
4. Steps 14/17: the appStatus() test harness must pass `state` and `chatGroups`; name the marker block that holds the pure Chats helpers for pageBlock(). (evidence: apps/dashboard/test/dashboard.test.mjs:4763-4764, 495)
5. Step 15: add `screen` and the chat key to the early-return and push checks of syncUrl(). (evidence: apps/dashboard/page/app.js:1136-1137)
6. Update the texts that name the ＋ button or the sidebar Chats section. (evidence: apps/dashboard/page/app.js:6066, 4342-4343, 7904, 7909)
7. Rename sprintBrief()'s ticket count (for example `doneCount`) or say in its doc comment that it is a count; sprintView() uses `done` as a boolean. (evidence: apps/dashboard/sprints.mjs:255)
8. Move the tab filter to the first state refresh and also clean previewTab, tabMru and closedTabs of project chat keys. (evidence: apps/dashboard/page/app.js:5643-5652)
9. Add a measure of /api/state with `node apps/dashboard/state-load.mjs compare <portA> <portB>` for the new chatsInfo copies and the per-group sprintsState() build. (evidence: apps/dashboard/server.mjs:1920-1924)
10. Step 19: write "built" (or "in PR"), not "planned", for plan 1 in the roadmap line. (evidence: docs/roadmap.md:27)
11. Split steps 8, 10, 11 and 12 into steps of 2-5 minutes each.
12. Redraw the Chats list when chatBind() clears an answered mark. (evidence: apps/dashboard/page/app.js:1659)

ADD THESE EDGE CASES:
- A group with no conductor file and no sprints: chatsInfo has conductor.on false and sprints [], the list shows "off".
- A bad sprint file: the group gets sprints [] and the error shows in the checklist.
- The open chat item goes away (project removed, sprint ended, chat archived): the open key falls back to null and the right area shows an empty state.
- A ?screen=chats&chat=<unknown key> link opens the screen with no chat and does not throw.
- The pick changes while a chat of another project is open: say if the chat stays.
- Insights -> Ship with ?screen=chats in dashSearch draws the Chats screen.

Do not change anything the validation did not flag.
```
