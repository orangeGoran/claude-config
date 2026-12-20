# Plan: The chat as an object per pane (split panes 1a)

- **Base**: main
- **Parent**: `.plans/20261213-163343-split-panes-parent.md`
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Each chat on the page becomes one object with its own root element. Every chat function of `apps/dashboard/features/chat/` gets its chat object as an argument and finds its elements inside that root, not by a fixed id. The per-chat state that is now global (the history place, the / and @ menu, the selected lines, the Web Lock) moves into the chat object. A chat event updates its own chat while it is bound, not only while it is the one global `ctx.ch`.

This is plan 1a of the parent plan. It changes no behaviour: the page still shows one chat in `#chat`. Plan 1c then binds a second chat into a second pane without a change to the chat code.

## Context

- Parent plan sections: Goal, Decisions taken by the owner (one page, a pane object per pane), Child plans (1a).
- Decisions taken for this plan: None asked; the parent plan holds them. The approach (a chat object with a root, no iframe) is the parent's decision.
- Open decisions this plan does not take: None.
- One small change that the owner can see: the selected lines (the chip above the box) belong to the chat of the plan they were picked in. Today `chatSel` is one global value, so a chip picked in plan A stays above the box when the owner opens plan B, and the next message of plan B sends the lines of plan A. After this plan, plan B starts with no chip. This is a fix of a defect that two panes make worse.
- Old data: none. The plan changes no saved key: `dash-chat-hist`, `dash-chat-mode`, `dash-chat-model`, `dash-chat-w` keep their shape.

## Hard rules

- **Restart after dashboard changes.** The plan changes page files in `apps/dashboard/features/` and `apps/dashboard/page/`. The pipeline run is in a worktree, so its report lists `npm run restart` under Open items; the owner runs it after the merge.
- **No npm dependencies.** Not touched: plain browser modules and node --test only.
- **Public repo: no private data.** Test data is made up (`Ana Example`, `shop-api`, `ana@example.test`).
- **Global rules affect every project.** Not touched: no change to the root CLAUDE.md or `skills/`.
- **Never stop processes by name.** The browser test starts a test dashboard on a free port and stops it by its PID.
- **Tests for logic changes.** A new test file `apps/dashboard/features/chat/chat-object.test.mjs` proves that two chat objects keep their own elements and state; the tests that pin the old ids change with the code.
- **Docs: current state only.** `apps/dashboard/AGENTS.md` gets one rule for the chat object (current state, one line); no user doc changes because no behaviour changes.

## Contracts

None. No endpoint, no server code, no saved key changes.

## Reference implementation

- Closest existing pattern: the chat object itself. `chatBind()` in `features/chat/panel.js` already builds `c = { p, key, items, first, total, session, st, open, sent }` and closes over `c` in its event handlers (`c.es.addEventListener('state', …)`, the `#clog` click handler reads `c.items`). `chatLoadEnd(c, how)` in `features/chat/stream.js` already takes `c` as an argument. This plan applies that pattern to every chat function.
- Files read end to end: `features/chat/panel.js`, `features/chat/stream.js`, `features/chat/composer.js`, `features/pr/image-view.js`, `features/tabs/session-tabs.js`; the chat parts of `features/pr/selected-lines.js` (init `mouseup`, `setChatSel()`, `paintSel()`, `chatPickFromEditor()`, `loadPr()`), `features/checklist/panel.js` (`renderChecklist()` `syncChat` call, the `[data-ck-reply]` handler, `paintCkChats()`), `page/js/main.js` (the chat `let`s and `chatOperations`), `features/chat/panel.css` (the id rules); the tests `test/chat-pr-checklist-modules.test.mjs` (composer test), `test/dashboard-sessions-page.test.mjs` (focusChat), `test/dashboard-header.test.mjs` (chatBind order), `features/chat/timeline.test.mjs` (`#clog .tdot`).
- Mirror: `chatLoadEnd(c, how)` → `chatLoad(c, how)`, `chatState(c, st)`, `paintLive(c)`, `paintWaits(c, waits)`, `chatSendMsg(c, command)`, `chatMenu(c)`, `chatKey(c, e)`, `chatAddImgs(c, files)`, `paintImgs(c)`, `paintContext(c)`, `paintIdle(c)`, `paintSend(c)`, `sendIsStop(c)`, `chatSetMode(c, mode, model)`, `chatMetaLoad(c)`, `paintSel(c)`.
- Deviations: element lookup by `data-c` inside the root (`c.$('cin')`) instead of `byId('cin')` — two panes cannot share an id. `paintSync(c)` with no argument paints every bound chat — its callers outside the chat (`state-poll.js`, `loadPr()`) do not know which chat is on screen.

## Affected files

- `apps/dashboard/features/chat/panel.js` — modified: `chatBind(p, root)` returns the chat object with `root`, `$`, `live`, `hist`, `menu`, `sel`, `lock`; `chatUnbind(c)`; the bound-chats set and `boundChats()`; every paint function takes `c`; `paintSync(c)` with no argument paints all bound chats; `holdChatLock()` becomes per chat; the HTML of `chatBind()` writes `data-c="<name>"` instead of `id="<name>"`.
- `apps/dashboard/features/chat/stream.js` — modified: `chatLoad`, `chatState`, `paintLive`, `paintWaits`, `chatSendMsg` take `c`; `c.$()` lookups; the guards `ctx.ch === c` become `c.live`; `chatSendMsg` reads `c.sel`.
- `apps/dashboard/features/chat/composer.js` — modified: `chatMenu`, `chatMenuUse`, `chatKey`, `chatAddImgs`, `paintImgs` take `c`; the menu state moves to `c.menu`; the history place moves to `c.hist`.
- `apps/dashboard/features/chat/panel.css` — modified: the rules on `#clog`, `#citems`, `#clive`, `#cmore`, `#cwaits`, `#cimgs` use `[data-c="<name>"]`.
- `apps/dashboard/features/pr/selected-lines.js` — modified: `setChatSel()` writes `ctx.ch.sel`; `paintSel(c)` paints into `c.$('csel')`; the remove button gets `data-c="cselx"`; `loadPr()` calls `paintSync()` with no argument (all chats) as today's call does.
- `apps/dashboard/features/pr/image-view.js` — modified: the selector `#cimgs .cimg img` becomes `[data-c="cimgs"] .cimg img`.
- `apps/dashboard/features/checklist/panel.js` — modified: the `[data-ck-reply]` handler and `paintCkChats()` find `cin`, `ckchats`, `ckcond` with `ctx.ch?.$(…)`.
- `apps/dashboard/features/settings/guide.js` — not changed: line `ctx.ch && !chatNoPlan(ctx.ch.p)` keeps working (`ctx.ch` stays).
- `apps/dashboard/page/js/main.js` — modified: the `let`s chatLock, chatSel, chatHistAt, chatHistDraft, chatHistList go; their getters and setters go from chatOperations and selectedLinesOperations; checklistOperations gets a `ch` getter.
- `apps/dashboard/AGENTS.md` — modified: one rule "A chat function takes its chat object".
- `apps/dashboard/features/chat/chat-object.test.mjs` — new: the behaviour tests of two chat objects.
- `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` — modified: the composer test passes a chat object with a root instead of `byId('cin')` and a `ch` getter.
- `apps/dashboard/test/dashboard-sessions-page.test.mjs` — modified: the focusChat body match follows the new body.
- `apps/dashboard/test/dashboard-header.test.mjs` — modified: the chatBind order check reads `data-c="cwaits"` and `data-c="csyncl"`.
- `apps/dashboard/features/chat/timeline.test.mjs` — modified: the dot rules read `[data-c="clog"] .tdot.<k>`.
- `apps/dashboard/features/chat/dashboard-chat.test.mjs` — modified only when a source-text match of `syncChat` or of the `jumpToBottom(L)` lines no longer matches (step 9 checks it).
- `docs/roadmap.md` — modified: the Split panes line names plan 1a as written.
- `.plans/20261213-163343-split-panes-parent.md` — modified: plan 1a names its file.
- `changelog.d/20261213-chat-object-per-pane.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The new test file sits in `features/chat/`, where `npm test` already finds `*.test.mjs` (check in step 1). `boundChats` and `chatUnbind` are exports of `features/chat/panel.js`; `main.js` reads the chat feature only through `FEATURE_PAGES.chat` (no new key needed in this plan: no caller outside the chat uses them yet).

## Breaking changes

Inside the page only (no endpoint):

- `chatLoad(how)`, `chatState(st)`, `paintLive()`, `chatSendMsg(command)` (stream.js) → first argument `c`. Callers: `features/chat/panel.js` only (grep `chatLoad\(|chatState\(|paintLive\(|chatSendMsg\(` outside the chat modules found none besides the `main.js` getters, which pass the function and do not call it).
- `chatMenu()`, `chatKey(e)`, `chatAddImgs(files)`, `paintImgs()` (composer.js) → first argument `c`. Callers: panel.js, stream.js, and the composer test.
- `paintContext()`, `paintIdle()`, `paintSend()`, `chatSetMode(mode, model)` (panel.js) → first argument `c`. Callers: panel.js, stream.js, composer.js.
- `paintSync()` keeps its call form; with no argument it paints every bound chat. Callers: `page/js/shell/state-poll.js`, `features/pr/selected-lines.js` `loadPr()`.
- `paintSel()` (selected-lines.js) → `paintSel(c)`. Callers: panel.js `chatBind()`, selected-lines.js `setChatSel()`.
- `chatHistPush(key, text)` (panel.js) → `chatHistPush(c, text)`. Caller: stream.js `chatSendMsg()`.
- `ctx.chatSel`, `ctx.chatLock`, `ctx.chatHistAt`, `ctx.chatHistDraft`, `ctx.chatHistList` go. Readers: composer.js, stream.js, panel.js, selected-lines.js (all changed here).
- The chat element ids go (`cin`, `cgo`, `cmode`, `cmodel`, `csync`, `csyncl`, `csyncic`, `csynctx`, `clog`, `citems`, `clive`, `cwaits`, `cmenu`, `cctx`, `cidle`, `cbase`, `cfork`, `crefresh`, `ctabs`, `cwho`, `cmore`, `csel`, `cselx`, `cimgs`, `ckchats`, `ckcond`). Readers outside the chat modules: `features/pr/selected-lines.js` (`csel`, `cselx`), `features/checklist/panel.js` (`cin`, `ckchats`, `ckcond`), `features/pr/image-view.js` (`#cimgs`), `features/chat/panel.css`, and the four tests listed in Affected files. `#chat` and `#csplit` stay: they are the place of the chat on the page, not parts of the chat (plan 1c changes them).

## Steps

1. The test glob of the root `package.json` (`apps/dashboard/features/*/*.test.mjs`) already runs a new `apps/dashboard/features/chat/*.test.mjs` file; no change. Go on with step 2.
2. `features/chat/panel.js` — `chatBind(p, root = byId('chat'))`: build `c = { p, key: p.key, root, $: (n) => root.querySelector('[data-c="' + n + '"]'), live: true, items: {}, first: 0, total: 0, session: null, st: {}, open: new Set(), shut: new Set(), sent: [], hist: { at: -1, list: [], draft: '' }, menu: { items: [], at: 0, pick: 0 }, sel: null, lock: null }`, add it to a module `Set` named bound, and return it. In the HTML string, replace each `id="<name>"` of the chat parts listed in Breaking changes with `data-c="<name>"` (keep every class). Replace every `byId('<chat id>')` in `chatBind()` with `c.$('<chat id>')`. Pass `c` in every handler: `inp.addEventListener('keydown', (e) => chatKey(c, e))`, `chatMenu(c)`, `chatAddImgs(c, fs)`, `paintImgs(c)`, `paintSend(c)`, `paintSync(c)`, `paintSel(c)`, `chatLoad(c, 'init')`, `chatMetaLoad(c)`, `chatSendMsg(c)`, `chatSetMode(c, …)`. Replace the `ctx.ch === c` checks in the EventSource handlers and in the refresh button with `c.live`.
3. `features/chat/panel.js` — add `chatUnbind(c)` (doc comment): sets `c.live = false`, closes `c.es`, releases `c.lock`, removes `c` from the set. Add `boundChats()` that gives the set as an array. `syncChat(p)`: on hide, `chatUnbind(ctx.ch)` and `ctx.ch = null`; on a new key, `if (ctx.ch) chatUnbind(ctx.ch); ctx.ch = chatBind(p);`. `holdChatLock(c)`: take the lock `dash-chat:<c.key>` once per chat object into `c.lock = { key, release }`; `chatUnbind()` releases it. The 30 s `setInterval` calls `boundChats().forEach(paintIdle)`; the `visibilitychange` handler calls `chatLoad(c, 'new')` for each bound chat. `focusChat()`: `syncChat(find(ctx.selected)); ctx.ch?.$('cin')?.focus();`. Export `chatUnbind` and `boundChats`.
4. `features/chat/panel.js` — give `c` as the first argument to `chatMetaLoad`, `paintContext`, `paintIdle`, `sendIsStop`, `paintSend`, `chatSetMode` and replace `ctx.ch` and `byId('<chat id>')` inside them with `c` and `c.$()`. `paintSync(c)`: with no `c`, run itself for each bound chat; with `c`, use `c.key` and `c.$('csyncl')`, `c.$('csync')`, `c.$('cbase')`, `c.$('csyncic')`, `c.$('csynctx')`. `chatHistPush(c, text)`: set `c.hist.at = -1` (the saved `ctx.chatHist` map stays).
5. `features/chat/stream.js` — `chatLoad(c, how)`: drop `const c = ctx.ch`; the `again` re-run calls `chatLoad(c, next)` when `c.live`. `chatLoadEnd(c, how)`: guard `if (!c.live || !r) return`; `c.$('clog')`, `c.$('citems')`, `c.$('cmore')`; the re-load on a new session calls `chatLoad(c, 'init')`. `chatState(c, st)`, `paintLive(c)`, `paintWaits(c, waits)`: drop `ctx.ch`, use `c.$('cwho')`, `c.$('ctabs')`, `c.$('cfork')`, `c.$('cmode')`, `c.$('clive')`, `c.$('clog')`, `c.$('cwaits')`, `c.$('cin')`; pass `c` to `paintSend`, `paintContext`, `paintIdle`, `paintWaits`, `chatLoad`. `chatSendMsg(c, command)`: `c.$('cin')`, `c.$('cmenu')`, `c.sel` instead of `ctx.chatSel`, `chatHistPush(c, text)`, `paintImgs(c)`, `setChatSel(null)` becomes `c.sel = null; paintSel(c)` (add `paintSel` to the stream's destructured operations; `setChatSel` leaves them), and the `ctx.ch === c` checks become `c.live`.
6. `features/chat/composer.js` — `chatMenu(c)`, `chatMenuUse(c, n)`, `chatKey(c, e)`: the module `let`s `chatMenuItems`, `chatMenuAt`, `chatMenuPick` become `c.menu.items`, `c.menu.at`, `c.menu.pick`; `byId('cin')` and `byId('cmenu')` become `c.$('cin')` and `c.$('cmenu')`; `ctx.ch` becomes `c`; `ctx.chatHistAt`, `ctx.chatHistList`, `ctx.chatHistDraft` become `c.hist.at`, `c.hist.list`, `c.hist.draft`; `chatSendMsg()` becomes `chatSendMsg(c)`; `chatSetMode(…)` becomes `chatSetMode(c, …)`. `chatAddImgs(c, files)` and `paintImgs(c)`: drop `ctx.ch`, use `c.$('cimgs')` and `c.$('cin')`; the `ctx.ch === c` check becomes `c.live`.
7. `features/pr/selected-lines.js` — `setChatSel(s)`: `if (!ctx.ch) return; ctx.ch.sel = s; paintSel(ctx.ch);`. `paintSel(c)`: return when `!c`; use `c.$('csel')`; write the remove button as `data-c="cselx"` and bind it with `c.$('cselx')`. The `mouseup` handler and `chatPickFromEditor()` read `ctx.ch.sel` instead of `ctx.chatSel`. `features/pr/image-view.js`: the selector `#cimgs .cimg img` becomes `[data-c="cimgs"] .cimg img`.
8. `features/checklist/panel.js` — the `[data-ck-reply]` handler: `const inp = ctx.ch?.$('cin');`. `paintCkChats()`: `ctx.ch?.$('ckchats')` and `ctx.ch?.$('ckcond')`. `page/js/main.js`: add `get ch() { return ch; }` to `checklistOperations`; remove the `let`s `chatLock`, `chatSel`, `chatHistAt`, `chatHistDraft`, `chatHistList` (keep `chatHist`) and their getters and setters in `chatOperations` and `selectedLinesOperations`. Check that `main.js` stays at or under 800 lines (`wc -l`).
9. `features/chat/panel.css` — replace `#citems`, `#clive`, `#cmore`, `#clog`, `#cwaits`, `#cimgs` with `[data-c="citems"]`, `[data-c="clive"]`, `[data-c="cmore"]`, `[data-c="clog"]`, `[data-c="cwaits"]`, `[data-c="cimgs"]`. The specificity drops from an id to an attribute; for each changed rule, grep the CSS files that `page/styles.mjs` joins after `panel.css` (and `panel.css` itself) for a rule on the same class (`.tdot`, `.ctool`, `.tl`, `.amsg`, `.cimg`, `.cwait`) and check that the changed rule still wins (AGENTS.md: "Feature CSS comes after the core CSS"). Write each competitor found and the result in the run report.
10. Grep check: `grep -nE "byId\('(cin|cgo|cmode|cmodel|csync|csyncl|csyncic|csynctx|clog|citems|clive|cwaits|cmenu|cctx|cidle|cbase|cfork|crefresh|ctabs|cwho|cmore|csel|cselx|cimgs|ckchats|ckcond)'\)" -r apps/dashboard/page apps/dashboard/features` finds nothing; `grep -n "ctx\.ch\b" apps/dashboard/features/chat/stream.js apps/dashboard/features/chat/composer.js` finds nothing; in `panel.js` `ctx.ch` stays only in `syncChat()` and `focusChat()`.
11. Update the tests that pin the old text: `test/chat-pr-checklist-modules.test.mjs` (the composer test builds two chat objects with fake roots whose `querySelector('[data-c="cin"]')` gives the input and calls `composer.chatMenu(c)`), `test/dashboard-sessions-page.test.mjs` (the focusChat match: `syncChat(find(selected)); ctx.ch?.$('cin')?.focus();` — match the real source form after step 3), `test/dashboard-header.test.mjs` (`data-c="cwaits"` < `data-c="csyncl"` < `class="cbox"`), `features/chat/timeline.test.mjs` (`\[data-c="clog"\] \.tdot\.<k> \{`). Run `features/chat/dashboard-chat.test.mjs` and `test/side-pane-place.test.mjs` with the "Test (one file)" row; fix a source-text match that the change broke, and only that.
12. Write `apps/dashboard/features/chat/chat-object.test.mjs` (see Tests). It imports `composer.js`, `stream.js` and `panel.js` with an injected operations object and fake roots, as `test/chat-pr-checklist-modules.test.mjs` does.
13. `apps/dashboard/AGENTS.md`: add one rule after "A page module never imports `main.js`…": **A chat function takes its chat object.** A function of `features/chat/` gets the chat `c` as its first argument and finds its elements with `c.$('<name>')` (`data-c` inside `c.root`), never with a fixed id; per-chat state (history place, menu, selected lines, lock) lives on `c`, and an async answer checks `c.live`. `ctx.ch` is the chat of the focused pane, only for callers outside the chat. Example: `chatBind()` and `chatSendMsg(c)`.
14. `.plans/20261213-163343-split-panes-parent.md`: plan 1a names `.plans/20261213-171245-chat-object-per-pane.md`. `docs/roadmap.md`: the Split panes line says plan 1a (the chat as an object per pane, `.plans/20261213-171245-chat-object-per-pane.md`) is written.
15. Release note: run `/changelog-entry` for `changelog.d/20261213-chat-object-per-pane.yaml` (developer note: the chat is an object with a root element; customer note: the selected lines no longer carry over to another plan's chat).

## Tests

### Unit tests

In `apps/dashboard/features/chat/chat-object.test.mjs` (fake roots: an object whose `querySelector('[data-c="x"]')` returns a fake element per name, made-up data `shop-api`, `Ana Example`):

- Two chats keep their own menu: `chatMenu(c1)` with `/pl` in c1's input and `chatMenu(c2)` with `@` in c2's input paint each into its own `cmenu`; `chatMenuUse(c2, 0)` changes only c2's input and `chatDraft[c2.key]`. Fails today: `chatMenu` takes no chat and reads `byId('cin')`.
- History stepping is per chat: ArrowUp in c1 (`chatKey(c1, e)`) sets `c1.hist.at` and leaves `c2.hist.at` at -1; `chatHistPush(c2, 'hi')` resets only `c2.hist.at`.
- Selected lines are per chat: `ctx.ch = c1; setChatSel({ text: 'x', … })` sets `c1.sel` and paints c1's `csel`; c2's `csel` stays empty; `chatSendMsg(c2)` posts `selection: null` (stub `post` records the body).
- An answer for an unbound chat is dropped: `chatUnbind(c1)`, then a resolved history fetch for c1 does not write c1's `citems` (stub `fetch`); the same answer for a bound c2 writes c2's `citems`.
- `paintSync()` with no argument paints every bound chat: two bound chats with an open PR that is behind (stub `find` and `prData`) both show their `csyncl`.
- `chatSendMsg(c2)` reads c2's input, not c1's, and posts `chatWho(c2.p)` (stub `post`).

Changed tests (step 11) keep their intent: the composer still escapes command text; focusChat is still one function; the sync line is still above the box; the timeline dot rules still exist.

### End-to-end tests

None: the plan adds and changes no endpoint (the project has an HTTP API, but no route changes).

### Harness constraints

The node tests have no DOM: they use fake roots and stub `fetch`, `post` and `EventSource`. They cannot check CSS specificity or a real EventSource; the browser test checks the chat look (step 9 competitors) and the live stream.

### AI output

None.

## Browser test

- Routes: `/dashboard` with a plan that has a chat (the plan view, chat on the right), a project chat (chat in the middle, `body.chatmid`), the checklist of a group (conductor chat beside it, with `ckchats` / `ckcond`).
- Siblings: the lead chat beside the checklist (tab in `ckchats`), the ⌘N new-session sheet (it calls `focusChat()`), an alert "asks you" that opens a chat (`openFromAlert` → `focusChat()`).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, for the plan chat and the project chat.
- Account and data: a test dashboard on a free port with a throwaway HOME and a made-up project (`shop-api`) with one plan and one project chat; stop it by its PID. A real claude needs the keychain link (`apps/dashboard/AGENTS.md`).
- What to compare: the old dashboard on http://127.0.0.1:4899 against the new code, step by step. Nothing may differ, except the selected-lines fix: (1) open the plan chat, type `/pl`: the menu shows; Enter picks; (2) ArrowUp steps back through sent messages; (3) paste an image: the thumbnail shows and × removes it; (4) send a message: it shows as sending, then sent, and the answer streams in; (5) a permission card shows with Allow and Deny; (6) select lines in the plan: the chip shows; open another plan: no chip (the old app keeps it — the one wanted difference); (7) the timeline dots and the tool rows look the same as before (step 9); (8) the checklist conductor chat shows its tabs and its conductor bar; "Reply in chat" puts the cursor in its box; (9) ⌘L (focusChat) puts the cursor in the box.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/chat-object.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/chat-pr-checklist-modules.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-sessions-page.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-header.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/timeline.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/dashboard-chat.test.mjs
node .claude/scripts/check-slot.mjs full
grep -rnE "byId\('(cin|clog|citems|clive|cwaits|cmenu|csel|cimgs|ckchats|ckcond)'\)" apps/dashboard/page apps/dashboard/features
wc -l apps/dashboard/page/js/main.js
```
