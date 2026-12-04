**Validation round:** 2

## Plan validation: 20261203-225500-chats-screen.md

**Verdict:** NEEDS REWORK

All round-1 blocking findings (F1-F8) are in the plan and match the code: `chatPick` is a free name, the D6 gate covers the refresh (app.js:5530-5531), `focusChat()` follows the screen (D16), `openSession()` checks the chat kind first (D7), the `#newBtn` binding goes (app.js:7923), and `syncUrl()` gets `screen` and `chat` (app.js:1134-1137). The server side (`leadStates()` from conductorState() app lines server.mjs:1757-1761, `groupChatsInfo()`, `chatsInfo` in the `groupInfo` loop server.mjs:744-747, `sprintBrief()` from the `sprintView()` ticket shape sprints.mjs:236-255, `sprintsState(group, st)` server.mjs:1920) is correct. Two gaps remain in the D6 gate: the project picker and Insights.

### Blocking issues

- [Discrepancy / wrong screen] A project-picker change on the Chats screen switches to the Plans screen, and the Chats list does not follow the pick. `setProjScope(v)` (app.js:6982-6992) calls `showChecklist(group)` for a group pick (app.js:6990), and D6 / step 11 make `showChecklist()` switch to Plans first. For a project pick that hides the open plan, `selected` changes (app.js:6985-6986) and `renderDetail(selected !== was)` is `renderDetail(true)` (app.js:6991), which the gate also turns into a switch to Plans. Also `scopeSet()` (app.js:6976) redraws only `renderList()`, not the Chats list, and the state refresh redraws only when the state text changes (app.js:5468), so the list and the counts can keep the old pick. This breaks the browser test line "Pick another project in the picker: an open chat of the old pick closes the same way" (plan line 175), D10 and D15, and the dashboard rule "Every view follows the project picker" (apps/dashboard/AGENTS.md:11). Fix: add to step 11 (or a new step) that on the Chats screen `setProjScope()` still updates `selected` as today, but calls `renderChatList()`, `renderChatsMain(false)` and `drawChatsBtn()` and returns before its `showChecklist()` / `renderDetail()` / `renderEmptyDetail()` line; and `scopeSet()` calls `renderChatList()` when `screenNow === 'chats'`. Add a page-source test for it and a browser-test check with a group pick.

- [Discrepancy / hidden chat stream] The gate does not check the page. `showInsights()` calls `renderEmptyDetail()` (app.js:6618), and the refresh calls it each tick while `selected` is null on Insights (app.js:5531, `readUrl()` clears `selected` there, app.js:1149). Today that call closes the chat stream on Insights (app.js:4868-4869: "on Insights the right area is hidden: its chat stream closes too"). With the D6 gate and `screenNow === 'chats'`, the call goes to `renderChatsMain(false)`, which calls `syncChat(item)` (step 14): the stream of the open chat stays open behind Insights and `holdChatLock()` (app.js:1645-1655) keeps its lock, so `ringsHere()` (app.js:5272-5279) leaves that chat's alerts to this hidden tab. Fix: in D6 / step 11, the gate applies only when `pageNow === 'dashboard'`; on Insights `renderEmptyDetail()` keeps its current path, or `renderChatsMain()` calls `syncChat(null)` when `pageNow === 'insights'`. Add Insights with an open conductor chat to the browser test.

### Non-blocking concerns

- [Command output] Step 21 asks for "time and body size" from `node apps/dashboard/state-load.mjs load <port>`, but `load` prints only count, median and max time per endpoint and the build count (state-load.mjs:7-9, 98, 106); it prints no body size. Name a command that gives the size, for example `curl -s -o <scratchpad>/state-<port>.json http://127.0.0.1:<port>/api/state` and then `ls -l` of that file (one command per call, no pipes).
- [Tests] Step 22 names only the `#chatsBtn` and `#newBtn` checks, but other existing assertions in `apps/dashboard/test/dashboard.test.mjs` break: line 1014 pins `{ id: 'chats', label: 'Chats: show all', run: () => openSearch('chat') }`; line 1031 checks that `'openSession(key)'` comes after `waitForItem` in `sheetStart`, and step 17 removes `openSession(key)` from that code (app.js:7910), so `indexOf` gives -1 and the assertion fails; line 1012 pins `aria-label="All chats"`, which step 7 changes to "Chats". List all three in step 22.
- [Routing] `openSession(key)` returns at once on `key === selected` (app.js:5762). D6 keeps `selected` on the Chats screen and the tab strip still shows with the open plan's tab marked (app.js:5739-5750). A click on that tab on the Chats screen then does nothing. Make the early return apply only on the Plans screen, or have the tab click call `showScreen('plans')` when the key is `selected`.
- [D16 incomplete] The palette action "Chat: type a message" has `when: () => hasChat(find(selected))` (app.js:6003). On the Chats screen with a conductor or project chat open, the row shows or hides by the Plans-screen item, not the chat on screen. Make `when` follow the screen too.
- [Answered mark] `chatBind()` clears an answered mark and calls only `renderList()` (app.js:1659). On the Chats screen the row keeps "answered" until the state text changes. Call `renderChatList()` there on the Chats screen (round-1 should-fix 12; the round-1 log does not list it).
- [Alert + chat] `openFromAlert(key, 'chat')` (app.js:5280-5285) calls `focusChat()` before `renderDetail(true)`. With D16 on the Chats screen, `focusChat()` focuses the Chats-screen chat, then the gate switches to Plans. Say that `openFromAlert` switches the screen before `focusChat()`, or calls it after `renderDetail()`.

### Edge cases the plan should address

- A group pick in the picker while the Chats screen shows: the screen stays, the list shows only that group, the counts follow.
- Stats (Insights) opened while a chat is open on the Chats screen: the chat stream and its lock close, and Ship brings the chat back.
- A click on the marked tab of the open plan while the Chats screen shows: it switches to the Plans screen.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) (`setProjScope()`, `showInsights()`, existing tests at dashboard.test.mjs:1012, 1014, 1031)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no new endpoint; `/api/state` access unchanged)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (step 21 `load` gives no body size)

```
Update the plan at .plans/20261203-225500-chats-screen.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep the Chats screen on a project-picker change. On the Chats screen, setProjScope() updates `selected` as today, then calls renderChatList(), renderChatsMain(false) and drawChatsBtn() and returns before its showChecklist() / renderDetail() / renderEmptyDetail() line; scopeSet() calls renderChatList() when screenNow === 'chats'. Add it to D6 / step 11, a page-source test, and a browser check with a group pick. (evidence: apps/dashboard/page/app.js:6976, 6985-6991, 5468)
2. Make the D6 gate apply only when pageNow === 'dashboard' (or make renderChatsMain() call syncChat(null) on Insights), so Stats closes the chat stream and its lock as today. Add Insights with an open conductor chat to the browser test. (evidence: apps/dashboard/page/app.js:6618, 5531, 4868-4869, 1645-1655, 5272-5279)

SHOULD FIX:
1. Step 21: name a command that measures the /api/state body size (for example curl -s -o <scratchpad file> http://127.0.0.1:<port>/api/state, then ls -l); state-load.mjs load prints only times. (evidence: apps/dashboard/state-load.mjs:7-9, 98, 106)
2. Step 22: also update the existing assertions at dashboard.test.mjs:1012 (aria-label "All chats"), 1014 ("Chats: show all" runs openSearch('chat')) and 1031 (openSession(key) in sheetStart). (evidence: apps/dashboard/test/dashboard.test.mjs:1012, 1014, 1031)
3. openSession(): apply the `key === selected` early return only on the Plans screen, so a click on the open plan's tab on the Chats screen switches to Plans. (evidence: apps/dashboard/page/app.js:5750, 5762)
4. D16: make the "Chat: type a message" palette row's `when` follow the screen. (evidence: apps/dashboard/page/app.js:6003)
5. chatBind(): call renderChatList() on the Chats screen when it clears an answered mark. (evidence: apps/dashboard/page/app.js:1659)
6. openFromAlert(): switch the screen before focusChat(), or call focusChat() after renderDetail(true). (evidence: apps/dashboard/page/app.js:5280-5285)

ADD THESE EDGE CASES:
- A group pick while the Chats screen shows: the screen stays, the list and counts follow the pick.
- Stats opened while a chat is open on the Chats screen: its stream and lock close; Ship brings it back.
- A click on the marked tab of the open plan on the Chats screen switches to Plans.

Do not change anything the validation did not flag.
```
