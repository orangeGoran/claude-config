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

## Child plans (in order)

1. **Two panes side by side** — not written yet. The base that the other plans build on, and the first thing the owner can try. The open item and the chat become one object per pane (no global `ctx.ch`, no fixed chat ids). **Split right** makes a second pane; each pane has its own tab strip and a full tab with its own live chat; **×** closes a pane and moves its tabs to the other pane. A click on a pane gives it the focus; the plan list, the palette and the tab keys act on the focused pane. The layout and the tabs of each pane are saved in the browser (replaces `dash-tabs`). A window of 600 px or less shows one pane.
2. **Free splits and drag and drop** — not written yet. Split down, any number of panes (a tree of rows and columns), the line between panes resizes them, drag a tab onto the tab strip of another pane, drag a tab or a plan list row onto the edge of a pane to split it there.
3. **Keys, palette and Shipyard** — not written yet. ⌘\ splits right and ⌘⇧\ splits down, keys to go to pane 1…4, Ctrl+Tab inside the focused pane, palette actions (Split right, Split down, Move tab to the next pane, Close pane), the `window.dashboard` hooks and the Shipyard menu items, and the docs in `docs/plans-dashboard.md`.

## Open decisions

Each child plan asks the owner the questions that touch it. Until then, the proposal is:

- **Board, Checklist and Insights:** they take the whole main area while open; the panes come back when they close. (Plan 1.)
- **One tab in two panes:** not possible. A tab lives in one pane; opening it again gives the focus to that pane. (Plan 1.)
- **Ctrl+1 … Ctrl+8:** open tab 1 … 8 of the focused pane, as in VS Code. (Plan 1.)
- **The Conductor panel and the run log pane:** stay one panel on the right of all panes. (Plan 1.)
