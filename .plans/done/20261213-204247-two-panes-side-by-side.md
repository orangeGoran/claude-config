# Plan: Two panes side by side (split panes 1c)

- **Base**: main
- **Parent**: `.plans/20261213-163343-split-panes-parent.md`
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

The main area of the dashboard can show two panes side by side. Each pane has its own tab strip and shows one full tab: the plan view (Plan / Files changed) and its live chat. **Split right** makes the second pane; **×** closes a pane. The owner can watch and answer two chats at the same time.

This is plan 1c of the parent plan, the first one the owner can try. It builds on 1a (a chat object per pane) and 1b (a view object per pane). Free splits, split down and drag between panes are plan 2; keys, palette actions, Shipyard and the user docs beyond one short section are plan 3.

## Context

- Parent plan sections: Goal, Example, Decisions taken by the owner (1A full tab per pane, the tab strip moves into each pane, Board/Checklist/Insights cover the panes, 4A one tab lives in one pane, one page with a pane object per pane, Ctrl+1…8 per focused pane), Child plans (1c).
- Decisions taken for this plan: None asked; the parent holds them. Technical choices are the agent's (owner, 2026-12-13: "decide technical choices myself").
- Open decisions this plan does not take: None.
- Old data: the saved tab list `dash-tabs` (a JSON list of keys) exists in every browser that used the dashboard. On the first load with no `dash-panes`, the old tabs land in pane 1, so no tab is lost.

## Approach

- **The focused pane owns the page globals.** `selected`, `sessionTabs`, `previewTab`, `ch` (the chat) and `view` in `page/js/main.js` always hold the values of the focused pane. A focus change saves them into the old pane and loads the new pane's values. So every existing reader (the plan list, the palette, the tab keys, the alerts, the router) acts on the focused pane with no change.
- **The element ids follow the focus.** The ids `detail`, `chat`, `csplit` and `stabs` move to the elements of the focused pane, so the about 30 `byId()` readers find the focused pane. The CSS rules of these ids use `:is(#detail, .pdetail)` (same for chat, csplit, stabs), so both panes look the same and keep the same specificity.
- **A pane that has no focus stays live.** Its chat object stays bound and streams (1a). Its plan view redraws on a state change: `renderDetail(loadPlan, v)` draws the key of the view (`v.key`) when `v` is not the focused view, and then skips the page-wide work (the URL, the tab add, the scope switch, the chat sync, the merged card). The checks "is this plan still on screen" after an await use `v.key === p.key`, not `ctx.selected`. So a redraw of pane B never reads pane A's open plan.
- **Focus on press.** A press anywhere in a pane gives it the focus before the click handlers run (pointerdown, capture phase). The focused pane has a thin accent line on top.
- **4A.** When the focused pane opens a key that is a tab of the other pane, the focus goes to the other pane, that tab opens there, and the pane blinks once. The first pane keeps its open tab.

## Hard rules

- **Restart after dashboard changes.** Page files change; the owner runs `npm run restart` after the merge.
- **No npm dependencies.** Not touched.
- **Public repo: no private data.** Test data is made up.
- **Global rules affect every project.** Not touched.
- **Never stop processes by name.** The browser check stops its test dashboard by its task id or PID.
- **Tests for logic changes.** A new test file covers the pane module; tests that pin the header tab strip change with it.
- **Docs: current state only.** One short section in `docs/plans-dashboard.md`.

## Contracts

None. No endpoint and no server code change. A new browser key `dash-panes`: `{ "panes": [{ "tabs": [<key>], "sel": <key|null>, "preview": <key|null> }], "focus": 0 }`.

## Reference implementation

- Closest pattern: 1a and 1b (`chatBind(p, root)`, `viewBind(root)`, `ctx.ch`, `ctx.view`) and the tab strip of `features/tabs/session-tabs.js` (`drawSessionTabs`, `saveTabs`, `openSession`, `closeSession`).
- Mirror: one tab strip → one strip per pane, drawn by the same `drawSessionTabs` code with the pane's tabs; `chatBind(p)` → `chatBind(p, pane chat root)`; `viewBind(byId('detail'))` → one `viewBind` per pane.
- Deviations: the ids move with the focus instead of a rewrite of every `byId()` reader — about 30 readers keep working, and two panes never have the same id.

## Affected files

- `apps/dashboard/page/js/shell/panes.js` — new: the pane list, the focus, Split right, close, 4A, the save and load of `dash-panes`.
- `apps/dashboard/page/js/shell/panes.css` — new: the pane row, the tab row of a pane, the focus line, the blink, the narrow rule.
- `apps/dashboard/page/page.html` — modified: the panes wrapper; `#stabs` moves from the header into pane 1.
- `apps/dashboard/page/styles.mjs` — modified: loads `panes.css`.
- `apps/dashboard/page/js/main.js` — modified: `view` becomes a `let`; `initPanes` gets the getters and setters of the globals.
- `apps/dashboard/features/plans/plan-detail.js` — modified: the key of a view that has no focus; page-wide work only for the focused view; 4A.
- `apps/dashboard/features/tabs/session-tabs.js` — modified: draws every pane's strip; the strip listeners bind to each strip.
- `apps/dashboard/features/chat/panel.js` — modified: `syncChat` binds into the focused pane's chat root.
- `apps/dashboard/features/pr/selected-lines.js`, `features/pr/worktree-view.js`, `features/settings/panel.js` — modified: `v.key` checks; body class only for the focused view.
- `apps/dashboard/page/js/shell/state-poll.js` — modified: redraws a pane without focus when its signature changes.
- `apps/dashboard/page/js/alerts/alerts.js` — modified: a chat is on screen when any pane shows it.
- CSS with the moved ids: `page/js/shell/panel-frame.css`, `page/js/shell/base.css`, `page/js/pr/review.css`, `page/js/ship/board.css`, `features/tabs/tabs.css`, `features/chat/panel.css`, `features/plans/plan-tree.css`, `features/palette/palette.css`, `features/insights/insights.css`.
- `apps/dashboard/test/panes.test.mjs` — new; tests that pin the header strip or the single view — modified.
- `changelog.d/20261213-two-panes-side-by-side.yaml` — new.
- `docs/plans-dashboard.md` — modified: a short Split panes section.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `initPanes`, `panesFocusOf`, `paneViews` | `page/js/shell/panes.js` | named exports | `page/js/main.js` | one `initPanes({...})` call; `styles.mjs` lists `panes.css` |

## Breaking changes

None outside the page. The header no longer has the tab strip; it is in the pane.

## Steps

1. Add `panes.js` and `panes.css`; wrap the main row in pane 1 in `page.html`; move `#stabs` into it; `initPanes` in main.js.
2. Change the CSS rules of the moved ids to `:is(#id, .class)`.
3. Make `drawSessionTabs` draw every pane's strip and bind the strip listeners per strip.
4. Make `renderDetail` and the "still on screen" checks use `v.key`; page-wide work only for the focused view; 4A.
5. Make `syncChat` bind into the focused pane; state-poll redraws a pane without focus; alerts check every pane.
6. Split right, close, focus on press, the blink, save and load (`dash-panes`, migration from `dash-tabs`), Board / Checklist / Insights cover the panes, one pane at 600 px or less.
7. Tests, changelog entry, docs section.

## Tests

### Unit tests

- Split right makes pane 2 and gives it the focus; the globals hold pane 2's empty values; pane 1 keeps its tabs.
- Close of pane 2 moves its tabs into pane 1; the last tab of pane 2 closed closes pane 2.
- 4A: open a key of the other pane → the focus moves, that pane opens the key, it gets the blink class, the first pane keeps its open tab.
- A focus change swaps `selected`, `sessionTabs`, `previewTab`, `ch`, `view` and moves the ids.
- Save and load of `dash-panes`; with no `dash-panes`, the old `dash-tabs` land in pane 1.
- `renderDetail` into a view without focus draws `v.key`, not `ctx.selected`.

### End-to-end tests

None: no endpoint changes.

### Harness constraints

The page tests run in node with fake elements. The browser check covers the real layout, the focus line and the live chats.

### AI output

None.

## Browser test

- Routes: the dashboard home with two plans that have chats.
- Steps: Split right; open a plan in each pane; both chats show; a click moves the focus line; opening a tab of the other pane focuses it and it blinks; × moves the tabs; a reload restores both panes; the Board covers the panes; 390 px shows one pane.
- Widths: 1440 px and 390 px with touch.
- What to compare: one pane looks as today (the live dashboard on http://127.0.0.1:4899), except that the tab strip is in the pane.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/panes.test.mjs
node .claude/scripts/check-slot.mjs full
```
