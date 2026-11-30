**Validation round:** 1

## Plan validation: 20261130-130002-new-session-sheet.md

**Verdict:** APPROVE WITH CHANGES

The server design holds up against the code. `scoutConfirm()`, `saveChat()`, `chatMessage()`, `rootChat()`, `planSessions()` (`a.own`), `chatOnLine()` (records `own`), `chatRestart()`'s busy text, `jumpConfirm()`'s `wx` / EEXIST pattern, `planStamp()` (already imported at server.mjs:46), the POST block layout (`/api/conductor` at 4691, slug guard at 4722) and the 12 chat routes all exist as the plan says. Four items must change: two end-to-end tests that cannot pass against the harness's fake `claude`, one missing wiring step (the palette), and one contradiction with the parent plan's owner-decision line.

### Blocking issues

- [Tests] The "New plan sends /skill-1-plan" test expects the history line `answer: /skill-1-plan Add a CSV export`. The fake `claude` never gives that answer. Any message that matches `/plan/` gets an `ExitPlanMode` permission request (`perm-3`), with no answer — dashboard.test.mjs:139-141 (`if (/plan/.test(q)) return out({ type: 'control_request', request_id: 'perm-3', … tool_name: 'ExitPlanMode' …`). `/skill-1-plan …` always matches. The existing scout test (dashboard.test.mjs:2101-2131) never checks the history for this reason. As written, the test fails, or the implementer weakens it without saying so. Fix: wait for `GET /api/chat` → `waits[0]` with `ExitPlanMode`, then `POST /api/chat/answer { id: 'perm-3', allow: true }` and expect `answer: /skill-1-plan Add a CSV export (approved)` (dashboard.test.mjs:86). Or read the user record from the claude call log or the transcript.
- [Tests] The "Archive" test sends a `hold…` message, then `POST /api/chat/stop`, then expects the archive call to give `{ ok: true }`. After an interrupt on a held turn, the fake ends the turn and at once starts a new one (`message_start`) that answers after 9.5 s — dashboard.test.mjs:70-76. The existing test proves the chat stays busy after Stop: dashboard.test.mjs:1213-1218 (`[st.live, st.busy, st.error], [true, true, '']`). `projectChatArchive()` refuses while `busy` (plan Step 4), so the second archive call gives `ok: false`. Fix: after the stop, wait until `GET /api/chat` gives `busy: false` (12 s deadline, as at 1205-1218), then archive. Or use a `hang` turn and wait for `live: false` (1221-1223).
- [Wiring] The Goal and the browser-test table say a project chat is "a palette row". But `paletteDraw()` gives `paletteMatch()` only `[...plans, ...wts]` — app.js:5188. No step adds `pcs` to that list. Step 9 changes `find`, `kindName`, `hasChat`, `tabStatus()`, `sessionDot`, `archivedMatches()` and `revealInSide()`. Step 14 changes `PALETTE_ACTIONS` and `keysOwned`, not the row list. Only the Wiring table and Affected files name `paletteDraw()`. An implementer who follows the steps ships a palette that never finds a project chat. Fix: add to Step 9 "`paletteDraw()` passes `[...plans, ...wts, ...pcs]` to `paletteMatch()`", plus a page source check in Tests.
- [Owner decisions / Parent] The parent plan's owner-decision section says: "Phase 3, where a chat without a plan lives: taken in `.plans/done/20261129-172837-conductor-chat-and-events.md`: a new chat kind on the server (the group chat)" — .plans/20261122-151056-plans-mac-app-parent.md:19. D1 rejects the group chat. The plan's Context (line 26) quotes this line with "(the group chat)" cut out, so the plan looks like it agrees with the parent when it does not. The new line 38 of the parent (an uncommitted change in the working tree) records D1, but line 19 still says the opposite. Fix: in Context, say plainly that D1 replaces the "(the group chat)" part of parent line 19, and why (the group chat runs in the group folder with only the `dash.mjs` rule, server.mjs:3853). In Step 20, also rewrite parent line 19 to point to D1. Push the parent edit with the plan, so the run's worktree from `origin/main` sees it.

### Non-blocking concerns

- [Breaking changes / Tests] D12 adds project chats to `appStatus()`. Plan 230104 tests `appStatus()` by cutting it out with `new Function` and stubbing only `plans`, `boardCol`, `starting`, `byId`, `settingsDirty`, `chatDraft`, `chatImgs`, `PAGE_BOOT` and `document` (.plans/20261127-230104-plans-mac-native-parts.md:168, 192). A reference to `pcs` gives a ReferenceError in that test. Breaking changes does not list it, and Tests has no case for D12. Suggestion: add "the 230104 `appStatus()` test gets a `pcs` stub" to Breaking changes and Step 16, plus a case where `pcs: [{ chatWaits: 1 }, { chatting: true }]` adds 1 to `needs` and 1 to `working`.
- [Tests] The "archived cap" test expects exactly 51 entries. The earlier tests in the same server leave project chats in `demo` (the ask chat, the plan chat, the archive chat), and those count too. The "failed send" test adds `gone-demo` to the registry, while other tests assert `s.length === 1` and read `state()[0]` (dashboard.test.mjs:245, 196). Suggestion: count relative to the chats that exist before the test, or delete them first. Restore `pipeline-projects.json` and remove the written chat files in `finally`.
- [Edge case / page] The sheet's start does `await refresh()`, then `openSession(key)`. `refresh()` returns at once when a tick is already running (`if (ticking) return;` app.js:4779). In that case `find(key)` is undefined, and `renderDetail()` draws the empty pane (app.js:881). `refreshOnce()` also keeps the old state while text is selected (app.js:4806). Suggestion: after the refresh, wait until `find(key)` exists (a short loop over `refreshOnce()`, at most a few seconds), or open the tab after the next state that holds the slug.
- [Consistency] The Example (line 17) sends `mode: 'default'`, but Step 13 sends `mode: chatMode`, the last mode picked in any plan chat (app.js:1280-1283). If that pick is `acceptEdits` or `auto`, an "Ask about the project" chat can edit the main checkout of the repo without asking. Suggestion: say which mode applies and why. For example, always `default` for Ask, and the picker value only after the chat opens.
- [Edge case] `checkAlerts()` walks only `plans` (app.js:4746-4760), so a project chat gives no "The agent answered" or "The agent asks for permission" alert, and no 💬 answered mark. The Example (step 5) waits for an answer. Suggestion: walk `[...plans, ...pcs]` in `checkAlerts()`, or list this as a known limit in the docs.
- [UI] An archived chat in **📦 Archived** is drawn with `itemHtml(p, true)` (app.js:737). That function shows `p.file` (here the slug `chat-…`, not the title) and a queue checkbox (disabled) — app.js:461-466. Suggestion: draw archived chats with `pchatItemHtml()`, or set `file` to the title for `kind === 'chat'`.
- [Roadmap] docs/roadmap.md:27 says "phase 3 is not written yet". The plan changes only the parent. Suggestion: add a step that sets roadmap line 27 to "phase 3 (the ⌘N sheet, …) is built" at the end of the run.
- [Docs accuracy] The test text says the transcript folder uses "- for each non-letter". The code replaces every character that is not a letter or digit: `cwd.replace(/[^a-zA-Z0-9]/g, '-')` (server.mjs:538). Suggestion: write "non-alphanumeric".
- [Tests] The 403 case needs a raw `fetch` with an `Origin` header. The `post()` helper sends no extra headers (dashboard.test.mjs:192-194). The existing 403 test at dashboard.test.mjs:3014 shows the pattern. Suggestion: name it.
- [Breaking changes] The grep claim is right for readers in `apps/dashboard`. `apps/scout/scout.mjs:276` also writes `ask/<slug>.json`, only for plan slugs, so it cannot clash with `chat-*`. Suggestion: name it for completeness.
- [Shipyard] The title bar script reads `.hdl` and `--hdl` sizes (apps/plans-mac/AGENTS.md). The new **＋** button makes `.hdl` wider. Suggestion: the manual Shipyard step of the browser test should check that the title bar still drags and does not cover the button.
- [Edge case] In New plan, an owner who types `/skill-1-plan …` gets `/skill-1-plan /skill-1-plan …`. Suggestion: strip a leading `/skill-1-plan` from the text.

### Edge cases the plan should address

- A start while a state tick is running (the `ticking` guard): the tab opens before the chat item exists.
- More than 50 archived chats: the tab of an older archived chat is pruned by `tabsPrune()`, because `find()` no longer finds it. Say so, or accept it.
- Archive while the chat's `claude` is idle but still alive (not `busy`): archive succeeds and the process ends on its idle timer. Confirm this is intended.
- A registry project removed while its `chat-*.json` files remain: nothing lists them. Fine, but say so.
- Ask with a stored chat mode of `acceptEdits` or `auto` in the main checkout (see above).
- An owner who types a text that starts with `/skill-1-plan` in New plan.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`newSession` / `appStatus` come from plan 230104, which merges first)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — the 230104 `appStatus()` page test is missing
- [ ] Wiring & registration matches the code (declared, exported, imported, registered) — `paletteDraw()` has no step
- [ ] Scope stays inside the goal; no open decision is taken silently — parent line 19 is contradicted without saying so
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (401 N/A: no route has sign-in; 403 by the cross-site check; single owner, no tenant)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected — two e2e tests cannot pass as written; D12 has no test
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source exists)
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs` exists, changelog.d/AGENTS.md:8, settings.json:43)

```
Update the plan at .plans/20261130-130002-new-session-sheet.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite the "New plan sends /skill-1-plan" e2e test. The fake claude answers any message that matches /plan/ with an ExitPlanMode permission request (perm-3), not with "answer: …". Wait for GET /api/chat waits[0] (ExitPlanMode), POST /api/chat/answer { id: 'perm-3', allow: true }, then expect "answer: /skill-1-plan Add a CSV export (approved)". (evidence: apps/dashboard/test/dashboard.test.mjs:139-141, :86)
2. Fix the "Archive" e2e test. After POST /api/chat/stop on a held turn, the fake starts a new turn that stays busy for about 9.5 s. Wait until GET /api/chat gives busy: false (12 s deadline) before the second archive call, or use a "hang" turn and wait for live: false. (evidence: apps/dashboard/test/dashboard.test.mjs:70-76, :1213-1218, :1221-1223)
3. Add to Step 9: paletteDraw() passes [...plans, ...wts, ...pcs] to paletteMatch(), so a project chat is a palette row. Add a page source check for it in Tests. (evidence: apps/dashboard/page/app.js:5188)
4. Say in Context that D1 replaces the "(the group chat)" part of the parent's owner-decision line, and why. In Step 20, also rewrite parent line 19 to point to D1. Push the parent edit with the plan. (evidence: .plans/20261122-151056-plans-mac-app-parent.md:19, apps/dashboard/server.mjs:3853)

SHOULD FIX:
1. List the 230104 appStatus() page test as a consumer in Breaking changes (its new Function stubs have no pcs). Add a pcs stub, and a D12 case where a chat with chatWaits 1 adds to needs and a chatting chat adds to working. (evidence: .plans/20261127-230104-plans-mac-native-parts.md:168, :192)
2. Make the archived-cap test independent of earlier chats (count relative to the chats that exist before it, or delete them first). In the gone-demo test, restore pipeline-projects.json in finally, because other tests assert one project. (evidence: apps/dashboard/test/dashboard.test.mjs:245, :196)
3. After the sheet's start, wait until find(key) exists before openSession(key). refresh() returns at once while a tick runs, and the state is kept while text is selected. (evidence: apps/dashboard/page/app.js:4779, :4806, :881)
4. Pick one mode rule for Ask and state it: the Example sends 'default', but Step 13 sends chatMode, which can be acceptEdits or auto in the main checkout. (evidence: apps/dashboard/page/app.js:1280-1283)
5. Walk pcs in checkAlerts() (answered and permission alerts), or document that project chats give no alert. (evidence: apps/dashboard/page/app.js:4746-4760)
6. Draw archived chats in 📦 Archived with the title, not the slug and a queue checkbox. (evidence: apps/dashboard/page/app.js:461-466, :737)
7. Add a step that updates docs/roadmap.md line 27 ("phase 3 is not written yet"). (evidence: docs/roadmap.md:27)
8. Change "- for each non-letter" to "- for each character that is not a letter or digit". (evidence: apps/dashboard/server.mjs:538)
9. Say that the 403 test uses a raw fetch with an Origin header, as the existing cross-site test does. (evidence: apps/dashboard/test/dashboard.test.mjs:192-194, :3014)

ADD THESE EDGE CASES:
- A start while a state tick is running: the tab must not open on an empty pane.
- More than 50 archived chats: the tab of an older archived chat is pruned.
- Archive while claude is idle but alive: allowed, and the process ends on its idle timer.
- An owner who types "/skill-1-plan …" in New plan: strip the leading command.
- The Shipyard title bar still drags with the new ＋ button in .hdl (manual Shipyard step).

Do not change anything the validation did not flag.
```
