# Plan: Split panes (several tabs on one screen) — parent plan

> **Master plan.** This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main

## Goal

The main area of the dashboard splits into panes, as the editor groups of VS Code do. Each pane has its own tab strip and shows one full tab: the plan (Plan / Files changed) and its live chat. The owner can see and answer several chats at the same time.

The clickable demo (made-up data): `http://localhost:4898/plans-dashboard/artifacts/2026-12-13-split-view-demo-several-tabs-on-one-screen.html`.

## Problem (owner, 2026-12-13)

The dashboard shows only one tab at a time. The page keeps one open item (`ctx.selected`) and draws it into one `#detail` section, and the chat is one global object (`ctx.ch`) with fixed element ids (`#clog`, `#citems`, `#cin`, `#cmenu`; `apps/dashboard/features/chat/stream.js`, `composer.js`). To watch two runs, the owner must switch tabs.

## Example, end to end

1. Ana Example has two runs: PR #283 (claude-config, working) and PR #91 (shop-api, asks you).
2. Ana clicks **Split right** on the pane that shows PR #283. A second, empty pane opens on the right and gets the focus (the orange line).
3. Ana clicks PR #91 in the plan list. It opens in the right pane. Both chats stream at the same time.
4. Ana answers PR #91 in the right pane. PR #283 keeps streaming on the left.
5. Ana drags the tab of a project chat onto the bottom edge of the left pane. The left pane splits down, and the chat shows under PR #283.
6. Ana reloads the page. The three panes and their tabs come back.

## Decisions taken by the owner (2026-12-13, in the chat, after the demo)

- **1A: a pane shows the full tab**, the same as one tab looks today: the Plan / Files changed switch and the chat. In a narrow pane the chat goes under the plan.
- **2B: free splits, as in VS Code.** Any pane splits right or down, with no fixed limit. A tab dragged onto the edge of a pane splits it there; onto the middle, it moves into that pane. The line between two panes resizes them. Closing the last tab of a pane closes the pane.
- **The tab strip moves from the header into each pane**, as in VS Code.
- **Board, Checklist and Insights keep today's place** (2026-12-13, demo 2: `http://localhost:4898/plans-dashboard/artifacts/2026-12-13-split-panes-demo-2-board-checklist-and-the-same-plan-in-two-.html`): they cover the whole main area while open; the panes come back when they close.
- **4A: one tab lives in one pane.** Opening a tab that is open in another pane gives that pane the focus, and the pane blinks once.
- **One page, a pane object per pane** (no iframe per pane): each pane has its own chat object and its own plan view; one state poll and one Monaco load for the page. Taken by the agent; the owner asked for fewer technical questions.
- **Ctrl+1 … Ctrl+8 open tab 1 … 8 of the focused pane**, as in VS Code.
- **The Conductor panel and the run log pane stay one panel on the right of all panes.**

## Child plans (in order)

The single-item code is wide: about 45 page files read `ctx.selected`, `ctx.ch` or a fixed id of the plan view or the chat, and about 28 test files cut that code out or assert on those ids (an Explore sweep of 2026-12-13). `page/js/main.js` has 778 lines of its 800-line limit (`wc -l`). So the two-pane base is three plans: 1a and 1b change no behaviour, and 1c is the first one the owner can try.

1a. **The chat as an object per pane** — done: `.plans/done/20261213-171245-chat-object-per-pane.md` (PR #283). `chatBind()` gets a root element; each chat function of `features/chat/` (panel, stream, composer) gets its chat object as an argument and finds its elements inside the chat's root, not by a fixed id; the selected lines, the history place, the Web Lock and the answered mark belong to the chat object. `ctx.ch` stays as "the chat of the focused pane" for the callers outside the chat (keys, alerts, checklist). Still one chat on screen; no visible change.
1b. **The plan view as an object per pane** — done: `.plans/done/20261213-192836-plan-view-object-per-pane.md` (PR #286). `renderDetail()` and the Files changed view (`features/pr/`: selected-lines, monaco, diff, dividers, not-pushed, worktree-view; `features/settings/panel.js` for project chats and upgrades) draw into a given root element; the Monaco diff editor, `lastPrDraw` and `lastDetailSig` belong to the view, not to the module. Still one view on screen; no visible change.
1c. **Two panes side by side** — done: `.plans/done/20261213-204247-two-panes-side-by-side.md` (PR #291). A pane module outside `main.js` holds the panes, the focus and the per-pane tabs. **Split right** makes a second pane; each pane has its own tab strip (the header `#stabs` goes) and a full tab with its own live chat; **×** closes a pane and moves its tabs to the other pane. A click on a pane gives it the focus; the plan list, the palette and the tab keys act on the focused pane; 4A (a tab open in the other pane gives that pane the focus, and it blinks). Board, Checklist and Insights cover the panes. The layout and the tabs of each pane are saved in the browser (replaces `dash-tabs`). A window of 600 px or less shows one pane. The alerts count a chat as on screen when any pane shows it.
2. **Free splits and drag and drop** — dropped by the owner 2026-12-20: two panes are enough; a new ticket later if needed. Split down, any number of panes (a tree of rows and columns), the line between panes resizes them, drag a tab onto the tab strip of another pane, drag a tab or a plan list row onto the edge of a pane to split it there.
3. **Keys, palette and Shipyard** — dropped by the owner 2026-12-20: two panes are enough; a new ticket later if needed. ⌘\ splits right and ⌘⇧\ splits down, keys to go to pane 1…4, Ctrl+Tab inside the focused pane, palette actions (Split right, Split down, Move tab to the next pane, Close pane), the `window.dashboard` hooks and the Shipyard menu items, and the docs in `docs/plans-dashboard.md`.

## Decisions taken for the owner

- **Owner (2026-12-20, decision 1A):** close this parent plan — 1a, 1b and 1c are merged (PR #283, #286, #291); items 2 and 3 are dropped, two panes are enough.

## Open decisions

None. The owner wants UI choices as A/B switches in a clickable mockup, not as written questions.
