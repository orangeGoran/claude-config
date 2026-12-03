**Validation round:** 4

## Plan validation: 20261203-225500-chats-screen.md

**Verdict:** APPROVE WITH CHANGES

The round 3 changes are in, and they hold. Each `renderDetail(true)` that follows a `selected =` is covered by D6's `toPlans()` list or by the step 11 grep rule. The two `lastPrDraw === before` redraws (app.js:2565 and 3208) are correctly left out. One factual error remains: the page start has no "plan draw" for `drawScreen()` to replace. There are also some smaller gaps in the `toPlans()` list and its test.

### renderDetail(true) audit (app.js)

| Line | Caller | Covered by |
| --- | --- | --- |
| 912 | run strip row `data-go` | D6 list (run strip rows) + line test |
| 1112 | sidebar row | D6 list + line test |
| 1170 | `popstate` | `drawScreen()` (step 11) |
| 1494 | `openRunLink()` (`selected =` is on 1493) | D6 list; **not** caught by the line-based test (see Should fix 2) |
| 2565, 3208 | `lastPrDraw === before` redraws | no `toPlans()` on purpose (D6) |
| 4726 | drawer `data-open` | D6 list + line test |
| 5162 | `startTour()` | D6 list + named test |
| 5284 | `openFromAlert()` (`selected =` on 5281) | D6 list + named test |
| 5763 | `openSession()` | D6 list + named test |
| 6627 | `showDashboard()` | `drawScreen()` (step 11) |
| 6631 | `openFromBoard()` | D6 list + line test |
| 6735 | `scoutAct()` | D6 list + line test |
| 6929 | **Scout drawer** `data-sopen` | only the step 11 grep rule and the line test; D6 names "the checklist plan links (data-sopen)" (see Should fix 3) |
| 7720 | checklist `data-sopen` | D6 list + line test |
| 6991 | `setProjScope()` `renderDetail(selected !== was)` | Chats branch of `setProjScope()` (D6) |

The other `selected =` lines draw with `renderDetail(false)`, so the gate holds on the Chats screen. They cannot open a plan from that screen: `chatJump()` (3234) needs `p.pr || localOnly(p)`, and conductor, lead and project chats have neither (1521, 2027, `pcs` built at 5513 with `pr: null, worktree: false`); `saveMetaFor()` (3892) is plan-only. Palette, tabs, Ctrl+Tab, ⌃1–⌃9, reopen, the upgrade rows and PR links in a chat all go through `openSession()` (898, 1046, 1738, 5750, 5775, 5786, 5857–5914, 6098), so `toPlans()` in `openSession()` covers them.

### Blocking issues

- [Discrepancy] Step 10 says "The page start calls `drawScreen()` after `readUrl(true)` in place of its plan draw". The page start has no plan draw. — app.js:8679–8684 is `readUrl(true); drawScopeBtn(); applyView(); applyPage(); byId('side').innerHTML = '…loading plans…'; refresh();`. The first draw is in the first refresh (app.js:5527–5531). — On the Plans screen, `drawScreen()` at start runs `renderList()` and `renderDetail(true)` before any state. `renderList()` overwrites "loading plans…". `renderDetail(true)` with `find(selected)` null goes to `renderEmptyDetail()`, which draws the onboarding welcome ("Hand off the work… Get started") because `state.length` is 0 (app.js:4884–4889), and it calls `drawSessionTabs()` and `syncUrl()` with no state. That gives a visible regression on every reload of the Plans screen. — Fix: at start, call only `applyScreen()` after `readUrl(true)` (so `body.chatsview`, `#chatside` and the switch match the address). On the Chats screen, also put "loading…" in `#detail` (the D15 path). Leave the full draws to the first refresh, which already calls `renderDetail(false)` / `renderEmptyDetail()` and so reaches the gate. Fix the test "drawScreen() calls applyScreen() first" to match, and add "the page start calls `applyScreen()` after `readUrl(true)`".

### Non-blocking concerns

- [Ambiguity] `toPlans()` is described as "on the Chats screen: `screenNow = 'plans'`, `applyScreen()`" (step 10). It must test `screenNow === 'chats'` only, not the gate condition `pageNow === 'dashboard' && …`. — Example: the owner goes Chats → Stats, then opens a plan from ⌘K or an alert. `openSession()` / `openFromAlert()` call `toPlans()` while `pageNow === 'insights'`, and `renderDetail()` switches the page itself (app.js:1175, `if (selected && pageNow !== 'dashboard') setPage('dashboard')`). If `toPlans()` checks `pageNow`, then `screenNow` stays `'chats'`, and the next refresh's `renderDetail(false)` (5530) draws the Chats screen over the plan. — State it in step 10 and add a browser check: "Chats → Stats → ⌘K a plan: the Plans screen shows it".
- [Tests] The page test "each line of `app.js` that sets `selected =` and calls `renderDetail(true)` calls `toPlans()` before it" misses `openRunLink()`. Its `selected =` is on app.js:1493 and its `renderDetail(true)` is on 1494, and it is not in the named list (`openSession()`, `openFromAlert()`, `startTour()`, `showChecklist()`, `openBoard()`). — Add `openRunLink()` to the named list, or make the test check each function body that holds `renderDetail(true)`.
- [Completeness] D6 names "the checklist plan links (`data-sopen`)", but `app.js` has two `data-sopen` handlers: the Scout drawer (app.js:6925–6930) and the checklist (7717–7721). The Scout drawer opens on any screen (`scoutBtn`, app.js:6947), so its plan links run on the Chats screen too. — Name "the Scout drawer plan links (`data-sopen`)" in D6 and step 11. The step 11 grep rule catches it, but the list should be complete.
- [Order] D7 says `openSession()` checks `find(key)?.kind === 'chat'` first. Step 11 says "add `toPlans()` at the start of each place … (`openSession()`, …)". If `toPlans()` comes first, a project chat opened on the Chats screen first switches to Plans (`applyScreen()`) and then back to Chats with `showScreen('chats')`. That gives a flicker and an extra history step through `syncUrl()`. — State the order: the chat-kind check, then `toPlans()`, then the `key === selected` branch. Do the same in `openFromAlert()` (D16 already implies it). Add the order to the page test.
- [Order] `scoutAct()` is async (app.js:6730–6738): `await post(...)` comes first, then the confirm branch opens the plan. A `toPlans()` "at the start" also switches the screen for ✕ Dismiss, which opens nothing. — Put `toPlans()` in the confirm branch, after the `await`.
- [Clarity] Step 14 says "in the state refresh, on the Chats screen, call `renderChatList()` and `renderChatsMain(false)` (the gate in `renderDetail(false)` does the second)". It is not clear whether the step adds an explicit call. The refresh calls neither `renderDetail(false)` nor `renderEmptyDetail()` when `selected && typing` (app.js:5530–5531). So the explicit call is needed, and the gate then draws a second time. — Say "call `renderChatList()` and `renderChatsMain(false)` explicitly; the gate's call is a no-op because the key is the same".
- [Docs/text] The comment at app.js:7904 ("the chat shows in the Chats section") also names the old sidebar section. Step 17 lists only the alert text at 7909 and the tooltips. Add the comment to step 17.

### Edge cases the plan should address

- ⌃W, and Shipyard's `closeSession` hook (`window.dashboard.closeSession`, app.js:6185), on the Chats screen. `closeSession()` → `openSession(next)` (app.js:5775) → `toPlans()`. The key closes a hidden plan tab and switches the screen. Choose one behaviour (do nothing on the Chats screen, or accept the switch), write it down, and add it to the browser test.
- `renderChecklist()` runs at the end of every refresh (app.js:5548). After its `await` it paints when `#detail`'s first child has class `ckmain` (7638–7640, 7659). `renderChatHead()` must not use a `ckmain` root, or a refresh paints the checklist over the conductor head and calls `syncChat()` for the conductor.
- A PR link inside a conductor or lead chat on the Chats screen (app.js:1737–1738, `keepTab(go); openSession(go)`) switches to Plans. That is the intended D6 behaviour; add it to the browser test "Siblings".
- `goHome()` on the Chats screen (app.js:4832) sets `selected = null` through the gate with no visible change. The Plans screen then loses its open plan. Decide whether that is acceptable.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (the page start "plan draw" does not exist)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `newBtn` / `chatsBtn` only in page.html, app.js:7923–7924 and dashboard.test.mjs:1012–1014, 1072; none in apps/plans-mac)
- [x] Wiring & registration matches the code (sprints.mjs import line server.mjs:44–47; `askFile` 6116; `loadConductor` 1607; `groupInfo` loop 744–747)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent's only open decision is the plan 2 Shipyard key)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `/api/state` route checks unchanged)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs` exists; ASK_MAX 8000 lets the 400-character ask through, server.mjs:6083, 6196)

```
Update the plan at .plans/20261203-225500-chats-screen.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Step 10: the page start has no plan draw to replace. It runs readUrl(true); drawScopeBtn(); applyView(); applyPage(); "loading plans…"; refresh(), and the first refresh draws. Do not call drawScreen() at start: it would run renderList() and renderDetail(true) with no state, and renderEmptyDetail() then shows the onboarding welcome on every reload. Instead, call applyScreen() after readUrl(true). On the Chats screen, also put "loading…" in #detail (the D15 path). Leave the draws to the first refresh. Change the page test to match ("the page start calls applyScreen() after readUrl(true)"). (evidence: apps/dashboard/page/app.js:8679-8684, 4884-4889, 5527-5531)

SHOULD FIX:
1. Step 10 / D6: say that toPlans() tests screenNow === 'chats' only, not pageNow. A plan opened from Stats (⌘K, an alert) after the owner left the Chats screen must switch screenNow to 'plans'. Add the browser check "Chats → Stats → ⌘K a plan: the Plans screen shows it". (evidence: app.js:1175, 5530)
2. Tests: add openRunLink() to the named list of functions that call toPlans(), because its selected = (1493) and renderDetail(true) (1494) are on different lines and the line-based test misses it. (evidence: app.js:1490-1496)
3. D6 and step 11: name the Scout drawer plan links (data-sopen, app.js:6925-6930) next to the checklist plan links (app.js:7717-7721). The Scout drawer opens on any screen. (evidence: app.js:6947)
4. D6/D7 and step 11: state the order in openSession(): the project-chat check first, then toPlans(), then the key === selected branch. Use the same order in openFromAlert(). Add the order to the page test. (evidence: app.js:5761-5765)
5. Step 11: in scoutAct(), call toPlans() in the confirm branch after the await, not at the function start (Dismiss opens nothing). (evidence: app.js:6730-6738)
6. Step 14: say that the refresh calls renderChatList() and renderChatsMain(false) explicitly on the Chats screen. With selected && typing, the refresh calls neither renderDetail(false) nor renderEmptyDetail(). (evidence: app.js:5530-5531)
7. Step 17: also update the comment "the chat shows in the Chats section" at app.js:7904.

ADD THESE EDGE CASES:
- ⌃W and Shipyard's closeSession hook on the Chats screen: closeSession() → openSession(next) → toPlans() switches the screen. Choose the behaviour and test it in the browser (app.js:5775, 6185).
- renderChatHead() must not use a "ckmain" root element, or the refresh's async renderChecklist() paints the checklist over the conductor head (app.js:7638-7640, 7659).
- A PR link inside a conductor or lead chat on the Chats screen opens the plan on the Plans screen: add it to the browser test Siblings (app.js:1737-1738).
- goHome() on the Chats screen clears the Plans screen's open plan with no visible change: decide whether that is acceptable (app.js:4832).

Do not change anything the validation did not flag.
```
