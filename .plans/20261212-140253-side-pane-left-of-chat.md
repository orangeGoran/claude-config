# Plan: the side pane opens left of the chat, so the chat divider stays usable

- **Base**: main
- **Tickets**: #227
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

When the side pane (`#logpane`: logs, reports, settings, fleet, scout) is open and the plan has a chat, the pane no longer covers the chat or its divider (`#csplit`). The pane opens left of the chat. A drag and a double-click on `#csplit` work again, and the owner can read the chat beside a report. Ticket #227 (finding B3 of the browser test of PR #224).

## Context

- Parent plan sections: none. This is a small defect fix of the dashboard page; `docs/roadmap.md` has no open decision about the side pane.
- Root cause: `#logpane` is a fixed overlay at the right edge of the window (`apps/dashboard/page/js/drawers/lanes.css`, rule `#logpane { position:fixed; top:0; right:0; … width:36%; min-width:400px; … z-index:10; }`). The chat is the last flex item of `.mainrow`, also at the right edge, with a default width of `calc(460px * var(--fs))` (`apps/dashboard/features/chat/panel.css`, rule `#chat`). At 1440 px the pane is 36% = 518 px wide, so it lies over the whole chat and over `#csplit` (6 px, left of the chat). The pointer events go to the pane, so a drag or a double-click on `#csplit` does nothing. The arrow keys still work because `#csplit` keeps the focus (`initSelectedLines()` in `apps/dashboard/features/pr/selected-lines.js`, the `keydown` listener of `csplit`).
- Existing pattern: the toasts and the merged card already stay left of the chat with `right:calc(var(--chatw, 0px) + 16px)` (`apps/dashboard/page/js/alerts/toasts.css`, `apps/dashboard/page/js/pr/merged.css`). `--chatw` is the width of `#chat` plus `#csplit`. A ResizeObserver in `initChatPanel()` (`apps/dashboard/features/chat/panel.js`) sets it on `document.body`. When the chat is hidden, both widths are 0, so `--chatw` is `0px`. `--chatw` does not count the 6 px right padding of `.wrap` (`.wrap { padding:0 6px 6px; }` in `apps/dashboard/page/js/shell/panel-frame.css`): at 1440 px the chat is at x 974–1434, `#csplit` at x 968–974, and `--chatw` is 466. A pane with `right:var(--chatw)` would end at x 974 and still cover the whole divider (the toasts hide this offset with their extra 16 px). So the pane gets its own value `--paner`: the distance from the right edge of the window to the left edge of `#csplit` (472 px in the example), or `0px` when the chat is hidden. The same ResizeObserver sets it, through a small exported helper `paneRight()` in `apps/dashboard/features/chat/panel.js`.
- The side pane drag computes the width as `window.innerWidth - ev.clientX` (the `pointerdown` listener of `lsplit` in `initSelectedLines()`). That is only correct when the pane ends at the window edge. When the pane ends at the chat's left edge, the drag must compute from the pane's right edge.
- At 440 px and less, the pane fills the window (`apps/dashboard/features/checklist/cards.css`, rule `@media (max-width: 440px) { #logpane { min-width:0 !important; width:100% !important; } #lsplit { display:none; } }`). There the pane stays at `right:0`, else it would be pushed out of the window.
- The sticky note uses the pane as a district (`noteDistricts` and `noteDistrictBoxes()` in `apps/dashboard/page/js/shell/sticky-note.js`). Today `noteDistrictBoxes()` cuts every other district at the pane's left edge. When the pane sits left of the chat, the chat district (it starts right of the pane) is cut to a negative width and dropped, so the note can never go to the chat. Step 4 cuts only the districts that start left of the pane's right edge, and corrects the comment that says the pane lies over the right part of the page.
- At 440 px and less the pane covers the chat on purpose (it fills the window), so `noteDistrictBoxes()` drops the chat district there, as on main.
- `#peekdlg` (`apps/dashboard/features/checklist/peek.css`) also lies at the right edge over the chat. It is a modal `<dialog>` that owns the keys, so covering the chat is intended there; this plan does not change it.
- Old data: none. The change reads no stored data; the saved width `dash-log-w` keeps its meaning (the pane's width in px).
- Decisions taken for this plan: Approach A (see Decisions taken for the owner).
- Open decisions this plan does not take: None.
- Overlap: the plan `.plans/20261211-175211-dashboard-chats-side-view.md` (#191) adds a `body.chatmid` layout where the chat fills the middle area and `--chatw` is the full width. Its step 19 resets `#toasts` and `#mergedcard` to `right:16px` under `body.chatmid`. When this plan lands first, that step must also reset `#logpane` under `body.chatmid` to `right:0`, `max-width:none` and `min-width:400px` (`--paner` of this plan follows `#csplit`; in that layout `#csplit` is hidden, so `--paner` is 0, but the reset keeps the pane safe if that changes), else the pane is pushed out of the window there. This plan cannot add that rule: the class `chatmid` does not exist on main yet. The lead chat of this plan names the dependency in its report, so the conductor carries it to the owner of that plan; the run of this plan does not edit that plan. The open PR #224 (divider aria-valuenow) changes none of the files of this plan.

## Decisions taken for the owner

- **Approach A: the pane opens left of the chat** (`#logpane { right:var(--paner, 0px) }`), not B (the page shrinks while the pane is open: the plan text and the chat both get narrower; at 1440 px with a 300 px plan list, the plan column would keep about 120 px) and not C (the pane stays over the chat and only `#csplit` gets a higher z-index: a 6 px strip over the pane, and the chat is still covered). Reason: a small CSS change, one CSS variable and one drag fix; it reuses the `--chatw` pattern of the toasts and the merged card, and the owner can read the chat beside the report.

## Hard rules

- Restart after dashboard changes: the change touches `apps/dashboard/page/` and `apps/dashboard/features/`. After the merge, run `npm run restart` in the main checkout. The pipeline run lists it under Open items (the run is in a worktree).
- No npm dependencies: CSS and plain page JS only; no package.
- Public repo: no private data: no names, paths or secrets; the tests use no data.
- Global rules affect every project: not touched (no change in the root CLAUDE.md or skills/).
- Never stop processes by name: the browser test stops its test dashboard by its PID or port.
- Tests for logic changes: the sticky note districts get a new case in `apps/dashboard/test/dashboard-page-layout.test.mjs`; paneRight, the observer line, the drag math and the CSS rules get tests in the new `apps/dashboard/test/side-pane-place.test.mjs` (run by `npm test`: the glob `apps/*/test/*.test.mjs` in `package.json`).
- Docs: current state only: no doc describes the pane's position; the changelog entry describes the current behavior in simple English.

## Contracts

None. No endpoint, schema or type changes.

## Reference implementation

- Closest existing pattern: the toasts and the merged card, which sit left of the chat through `--chatw`; and the plan-list drag of `#asplit`, which computes from the list's own edge, not from the window edge.
- Files read end to end: `apps/dashboard/features/pr/selected-lines.js` (`initSelectedLines()`, `setLogWidth()`, `setSideWidth()`), `apps/dashboard/features/chat/panel.js` (`initChatPanel()`, `setChatWidth()`, `syncChat()`), `apps/dashboard/page/js/drawers/lanes.css` (the `#logpane` rules), `apps/dashboard/page/js/alerts/toasts.css`, `apps/dashboard/page/js/pr/merged.css`, `apps/dashboard/page/js/shell/sticky-note.js` (`noteDistricts`, `noteDistrictBoxes()`), the sticky note district test in `apps/dashboard/test/dashboard-page-layout.test.mjs`, the side pane test in `apps/dashboard/test/dashboard-page-layout.test.mjs` (test "the page: the side pane (logs, reports) is resizable like the chat, and remembers its width"), the CSS test pattern in `apps/dashboard/test/engine-card.test.mjs` (test "the card selects get the field style…").
- Mirror: `#toasts { right:calc(var(--chatw, 0px) + 16px) }` → `#logpane { right:var(--paner, 0px) }`; the `--chatw` line of the ResizeObserver in `initChatPanel()` → a second line that sets `--paner` from `paneRight()`; the `asplit` move `ev.clientX - document.querySelector('aside').getBoundingClientRect().left` → the `lsplit` move `byId('logpane').getBoundingClientRect().right - ev.clientX`; the CSS-read test of `engine-card.test.mjs` → the new `side-pane-place.test.mjs`.
- Deviations: a cap `max-width:calc(100vw - var(--paner, 0px) - 8px)` and `min-width:min(400px, calc(100vw - var(--paner, 0px) - 8px))` on the pane — the toasts are small and need no cap, but a pane of 400 px or more beside a chat of up to 70vw would go past the left edge of the window. The 8 px keep `#lsplit` (6 px wide, at `left:-4px` of the pane) inside the window when the cap holds.

## Affected files

- `apps/dashboard/page/js/drawers/lanes.css` — modified: the `#logpane` rule gets `right:var(--paner, 0px)`, the max-width cap and the min-width cap; a new media rule keeps `right:0` at 440 px and less.
- `apps/dashboard/features/chat/panel.js` — modified: new exported helper paneRight; the ResizeObserver in initChatPanel also sets --paner on the body.
- `apps/dashboard/features/pr/selected-lines.js` — modified: the `lsplit` pointer move computes the width from the pane's right edge; the comment above setLogWidth says the pane sits left of the chat.
- `apps/dashboard/page/js/shell/sticky-note.js` — modified: noteDistrictBoxes keeps a district that starts at or right of the pane's right edge (the chat); the comments above noteDistricts and noteDistrictBoxes say the pane cuts only the districts left of it.
- `apps/dashboard/test/side-pane-place.test.mjs` — new: the tests of the CSS rules, of paneRight and of the drag math.
- `apps/dashboard/test/dashboard-page-layout.test.mjs` — modified: the side pane test also checks that the `lsplit` move reads the pane's right edge; the sticky note test gets a case with the pane between the middle page and the chat.
- `changelog.d/20261212-side-pane-left-of-chat.yaml` — new: the changelog entry.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `paneRight()` is used inside `features/chat/panel.js` and exported only for the test (the test imports the module as `test/chat-pr-checklist-modules.test.mjs` does); no other page file imports it, so `main.js` and `FEATURE_PAGES` do not change. `lanes.css` is already in `CSS_FILES` of `apps/dashboard/page/styles.mjs`; `selected-lines.js` is already the `pr` feature page file in `apps/dashboard/features/index.mjs`. The new test file is found by the `npm test` glob.

## Breaking changes

None. `setLogWidth(px, save)` keeps its signature, its 320 px minimum, its 90% maximum and the `dash-log-w` key. `--chatw` keeps its value, and its consumers (`toasts.css`, `merged.css`) do not change. `paneRight` is a new export of `features/chat/panel.js`.

## Steps

1. In `apps/dashboard/features/chat/panel.js`, add the helper `const paneRight = (csplit, viewW) => (csplit.hidden || !csplit.offsetWidth ? 0 : Math.max(0, Math.round(viewW - csplit.getBoundingClientRect().left)));` with a doc comment in ASD-STE100 (it gives the distance in px from the right edge of the window to the left edge of the chat divider, or 0 when the chat is hidden; the side pane ends there). Add `paneRight` to the `export { … }` list at the end of the file. In `initChatPanel()`, in the ResizeObserver callback, after the `--chatw` line, add `document.body.style.setProperty('--paner', paneRight(byId('csplit'), document.documentElement.clientWidth) + 'px');`. (The observer watches `#chat`; a hidden chat, a drag of `#csplit`, a font-size change and a window resize that changes the chat width all change the chat size, so it fires. A window resize that does not change the chat width does not move the divider relative to the right edge, so `--paner` stays right.)
2. In `apps/dashboard/page/js/drawers/lanes.css`, change the `#logpane` rule: replace `right:0` with `right:var(--paner, 0px)`, replace `min-width:400px` with `min-width:min(400px, calc(100vw - var(--paner, 0px) - 8px))`, and add `max-width:calc(100vw - var(--paner, 0px) - 8px)`. Add a comment line above the rule in the file's style: the pane opens left of the chat divider, so the chat and its divider stay usable (`--paner` comes from `initChatPanel()`). Then, right after the `#logpane > #lsplit` rule, add `@media (max-width: 440px) { #logpane { right:0; max-width:none; } }`, so the full-width pane of `cards.css` stays inside the window at a phone width. (Same specificity as the base rule and later in the file, so it wins; `cards.css` keeps its `width:100% !important` rule.)
3. In `apps/dashboard/features/pr/selected-lines.js`, in `initSelectedLines()`, change the `lsplit` `pointerdown` move from `(ev) => setLogWidth(window.innerWidth - ev.clientX)` to `(ev) => setLogWidth(byId('logpane').getBoundingClientRect().right - ev.clientX)`. Change the comment above `setLogWidth()` from "dragged at its left edge and remembered, like the chat" to say that the pane opens left of the chat and is dragged at its left edge. Do not change `setLogWidth()`.
4. In `apps/dashboard/page/js/shell/sticky-note.js`, in `noteDistrictBoxes()`, change the last line from `return boxes.map((d) => (d === pane ? d : { ...d, r: Math.min(d.r, pane.l) })).filter((d) => d.r - d.l >= 40);` to `return boxes.map((d) => (d === pane || d.l >= pane.r ? d : { ...d, r: Math.min(d.r, pane.l) })).filter((d) => d.r - d.l >= 40);`. Change the comment line above `noteDistricts` ("The side pane (#logpane: logs, reports) lies over the right part of the page, so it comes first and cuts the districts under it.") to say that the side pane opens left of the chat, comes first, and cuts the districts that start left of it at its left edge; the chat right of it stays a district. Change the doc comment of `noteDistrictBoxes()` the same way. Keep the function's closing `}` the only line in it that is exactly `}`: the test cuts the function at that line.
5. Create `apps/dashboard/test/side-pane-place.test.mjs` with the unit tests of the Tests section (read `lanes.css`, `selected-lines.js` and `features/chat/panel.js` with `readFileSync(new URL('../…', import.meta.url), 'utf8')`, as `engine-card.test.mjs` does, and import `paneRight` from `../features/chat/panel.js`, as `chat-pr-checklist-modules.test.mjs` imports that module). Run `node .claude/scripts/check-slot.mjs one apps/dashboard/test/side-pane-place.test.mjs`.
6. In `apps/dashboard/test/dashboard-page-layout.test.mjs`: (a) in the test "the page: the side pane (logs, reports) is resizable like the chat, and remembers its width", add one `assert.ok(selectedSrc.includes(…))` for the text `setLogWidth(byId('logpane').getBoundingClientRect().right - ev.clientX)` and one `assert.ok(!selectedSrc.includes(…))` for the text `setLogWidth(window.innerWidth - ev.clientX)` (plain text checks, so the brackets need no escape); (b) in the sticky note test, after the line with the message 'a closed pane: the districts are as before', add the case of the Tests section "the pane beside the chat". Run `node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-page-layout.test.mjs`.
7. Add the changelog entry `changelog.d/20261212-side-pane-left-of-chat.yaml` with `/changelog-entry` (summary: the side pane opens left of the chat, so the chat stays visible and its divider can be dragged and double-clicked; customer note in `en`). Run `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

In `apps/dashboard/test/side-pane-place.test.mjs`:

- **paneRight gives the room right of the chat divider.** `paneRight({ hidden: false, offsetWidth: 6, getBoundingClientRect: () => ({ left: 968 }) }, 1440)` is 472 (the chat 460, the divider 6 and the `.wrap` padding 6). With `hidden: true` it is 0; with `offsetWidth: 0` it is 0. On main the export does not exist, so the test fails.
- **The observer sets --paner.** The source of `features/chat/panel.js` holds `setProperty('--paner', paneRight(byId('csplit'), document.documentElement.clientWidth) + 'px')`. Fails on main.
- **The pane sits left of the chat.** The `#logpane {…}` rule of `lanes.css` (the first rule whose selector is exactly `#logpane`) holds `right:var(--paner, 0px)` and does not hold `right:0;`. Fails on main (main has `right:0`).
- **The pane never goes past the left edge.** The same rule holds `max-width:calc(100vw - var(--paner, 0px) - 8px)` and `min-width:min(400px, calc(100vw - var(--paner, 0px) - 8px))`, and no plain `min-width:400px`. Fails on main.
- **At a phone width the pane stays at the right edge.** `lanes.css` has a `@media (max-width: 440px)` block whose `#logpane` rule holds `right:0`. Fails on main (no such block in `lanes.css`).
- **The drag follows the pointer when the pane does not end at the window edge.** Cut the `lsplit` `pointerdown` listener out of `selected-lines.js`: from `byId('lsplit').addEventListener('pointerdown'` to the first line that is exactly `  });` (two spaces) after it, so the cut ends after the outer listener and not at the inner `}, { once: true });`. Assert that the cut is found. Run it with `new Function('byId', 'setLogWidth', 'window', 'document', cut)` and these stand-ins: `byId('lsplit')` gives an object whose `addEventListener(type, fn)` records the handler; `byId('logpane')` gives an element whose `getBoundingClientRect()` returns `{ right: 968 }` (window 1440, `--paner` 472); `setLogWidth` records its argument; `window` is `{ innerWidth: 1440 }`; `document` is `{ body: { classList: { add() {}, remove() {} } }, addEventListener(type, fn) { … records fn by type }, removeEventListener() {} }`. Call the recorded `pointerdown` handler with `{ preventDefault() {}, currentTarget: { classList: { add() {}, remove() {} } } }`, then the recorded `pointermove` handler with `{ clientX: 468 }`: `setLogWidth` gets 500. With the old math it gets 972, so the test fails on main.

In `apps/dashboard/test/dashboard-page-layout.test.mjs`: the existing side pane test checks the new move expression and the absence of the old one (step 6a). New sticky note case "the pane beside the chat" (step 6b): with the real 1440 px layout (`.wrap` padding 6, `#csplit` at x 968–974) `rects['#logpane'] = [450, 0, 968, 900]`, `rects.aside = [0, 50, 320, 900]`, `rects['#detail'] = [320, 50, 968, 900]` and `rects['#chat'] = [974, 50, 1434, 900]`, `boxes()` gives `[['pane', 450, 968], ['list', 0, 320], ['main', 320, 450], ['chat', 974, 1434]]`: the chat stays a district and the middle page is cut at the pane's left edge. On main the chat is missing, so the case fails on main. Reset `rects['#chat']` (delete it) and `rects['#logpane']` (null) after the case, so the next lines of the test see the rects they expect. The existing case 'the open pane cuts the middle page at its left edge' keeps passing (the middle page starts left of the pane). The existing `setLogWidth()` limits (320 px, 90%, the saved key) stay unchanged and keep passing.

### End-to-end tests

None — the change adds or changes no endpoint. The dashboard has no end-to-end command ("Test (end to end)" is not available yet in AGENTS.md Commands).

### Harness constraints

The `node --test` tests cannot compute a CSS layout: they check the rule text and the drag math with stand-ins. The real overlap (pane edge against chat edge, pointer events on `#csplit`) is checked in the Browser test.

### AI output

None.

## Browser test

- Routes: `/dashboard` with a plan open that has a chat (the chat panel `#chat` is shown), then the side pane open: ⚡ (the lanes drawer, `openLanes()`), Settings (`#actSettings`) and a log of a run.
- Siblings: `#toasts` and `#mergedcard` (they already sit left of the chat: check that they did not move); the conductor and lead chats of the checklist view (`#chat` with `#ckchats`), which also show a chat at the right edge; the sticky note districts (`noteDistricts` in `apps/dashboard/page/js/shell/sticky-note.js`: the pane district comes first, still cuts the middle page under it, and keeps the chat right of it as a district; see step 7 of the comparison).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch.
- Account and data: the local dashboard needs no sign-in. Start the new code as a test dashboard from the worktree with the allowed form `DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW` of `.claude/scripts/auto-pipeline.sh`), on a free port, and stop it by its PID. It reads the real registry, with the watcher off, so it shows real plans with a chat. The test is read-only on both dashboards: only page layout actions (open a plan, open and close the side pane, drag and double-click dividers, open the sticky note). No action that posts: no Save in Settings, no ▶ Launch, no chat send, no Hold, no archive. The divider widths and the note place are saved only in the localStorage of the headless browser, not in the owner's browser or on the server. A step that needs a write is out of scope for this test.
- What to compare (old app on http://127.0.0.1:4899, read-only as above, against the new code on the test dashboard):
  1. 1440 px, plan with chat open, open Settings in the side pane. Old: the pane covers the chat; `document.elementFromPoint()` at the middle of `#csplit` gives an element inside `#logpane`. New: the pane's right edge equals the left edge of `#csplit` (within 1 px); `elementFromPoint()` at `#csplit` gives `#csplit`; the chat is fully visible.
  2. Drag `#csplit` 100 px to the left. Old: nothing changes. New: the chat gets 100 px wider and the pane moves left with it (it stays inside the window).
  3. Double-click `#csplit`. Old: nothing. New: the chat goes back to its default width.
  4. Drag `#lsplit` 100 px to the left. New: the pane's left edge follows the pointer (the pane gets 100 px wider, its right edge stays at the chat); old and new both follow the pointer when no chat is open.
  5. Drag the chat wide (about 70% of the window). New: the pane gets narrower, its left edge stays at x ≥ 8, and `#lsplit` is fully inside the window and can still be dragged. Drag the chat narrow again: the pane gets its saved width back (the cap only limits it on screen; only a drag or an arrow key on `#lsplit` saves a new width).
  6. Switch from a plan with a chat to a plan with no chat while the pane is open, and back. New: the pane moves to the window edge and back to the left edge of `#csplit` (`--paner` follows). A one-frame jump at page load, before the first `--paner` value, is acceptable.
  7. Sticky note: open the note, open the pane beside the chat, click in the pane. New: the note can go to the chat district (old: it never goes to the chat while the pane is open, because the pane covers it).
  8. A plan with no chat: the pane sits at the right edge of the window, as in the old app.
  9. 390 px with touch: the pane fills the whole window, as in the old app (no shift to the left).
  10. axe on the open pane: no new finding against the old app.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/side-pane-place.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-page-layout.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
grep -n "right:var(--paner, 0px)" apps/dashboard/page/js/drawers/lanes.css
grep -n "getBoundingClientRect().right - ev.clientX" apps/dashboard/features/pr/selected-lines.js
grep -n "d.l >= pane.r" apps/dashboard/page/js/shell/sticky-note.js
grep -n "setProperty('--paner'" apps/dashboard/features/chat/panel.js
```
