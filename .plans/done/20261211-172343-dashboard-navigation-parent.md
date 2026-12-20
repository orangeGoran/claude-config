# Plan: Dashboard navigation — parent plan

> **Master plan.** Closed 2026-12-20: plans 1 to 4 are built, and the split-panes work covers plan 5 (owner decision 2026-12-20).

> This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main

## Goal

The dashboard gets a VS Code style layout. A thin icon bar at the left edge holds 🗂 Plans, 💬 Chats, ⚓ Ship, 📊 Stats and ⚙ Settings. Plans and Chats are side views that ⌘B hides. A plan opened from a sprint slides in as a peek over the checklist, with previous and next buttons. A chat fills the middle area, and the Conductor stays on the right. The owner can always see how to go back.

The clickable demo (made-up data): `http://localhost:4898/plans-dashboard/artifacts/2026-12-11-dashboard-navigation-mockup-v2-activity-bar-side-peek-chat-i.html`.

## Problems this solves (owner, 2026-12-11)

1. On the shipyard checklist, a click on a plan of a sprint replaces the checklist with the plan, and the way back is not clear.
2. A chat picked in the 💬 list opens in the right panel, and the middle area shows only the chat title and **📦 Archive chat**: half of the screen is empty.
3. The plan list cannot be hidden. At 390 px the plan view is a thin column (ticket #95).
4. On the shipyard checklist, the owner cannot search for one plan.

## Example, end to end

1. Ana Example opens the dashboard with the pick `shipyard`. The icon bar shows 🗂 (on), 💬 with a blue `1` (one chat works), ⚓ (on), 📊 and ⚙.
2. Ana presses ⌘B. The plan list hides, and the checklist takes the full width. ⌘B again brings it back.
3. Ana types `codex` in the search box of the checklist. Only the sprint `pipeline-diet-3` stays, with the two plans that match.
4. Ana clicks `Codex or Claude per pipeline step`. The plan slides in over the checklist and shows `pipeline-diet-3 · plan 6 of 8 ‹ ›`. She presses `]` and sees plan 7. Esc closes the peek, and plan 7 blinks in the checklist.
5. Ana clicks 💬 and picks `what is the status of the conductor parent plan?`. The chat fills the middle area with its title, **📦 Archive**, the messages and the message box. The Conductor stays on the right. The chat gets a tab in the top bar.
6. Ana clicks ⚓. The checklist shows again. The chat tab stays in the top bar.

## Decisions taken by the owner (2026-12-11, in the chat)

- **Layout:** an icon bar at the left edge, as in VS Code. 🗂 Plans and 💬 Chats are side views; ⚓ Ship and 📊 Stats are pages and leave the header; ⚙ Settings sits at the bottom. The header keeps the project picker and loses **＋** and **💬**.
- **⌘B shows or hides the side bar.** A click on the icon of the open side view hides it too. In Shipyard, View → Board moves from ⌘B to ⇧⌘B (question 1 A of plan 1).
- **1B — a plan from a sprint opens as a side peek** over the checklist, with `‹ ›` and the keys `[` `]` to step through the plans of the same sprint. Esc, ✕ or a click on the dark area closes it; the plan the owner came from blinks once. "Open full page" opens the normal plan view.
- **2A — a chat fills the middle area.** The right panel keeps the Conductor.
- **Shipyard search:** the checklist gets a search box (key `/`) that filters the plans of every sprint.
- **Q1 A — this parent plan replaces the Chats screen parent plan** (`20261203-225459-chats-screen-parent.md` and its plan 1, never built). Their files are deleted; git history keeps them. The decisions that still apply are below.
- **Q2 A — open chats keep a tab in the top bar**, as open files do in VS Code. This replaces the 2026-12-03 decision "chats leave the tab strip".
- **Plan 2, Q1 A (2026-12-11) — the peek opens only from sprint rows** of the checklist. A plan picked in the 🗂 side view keeps opening the full plan page.
- **Plan 4, Q1 A (2026-12-11) — next ask:** Control+Shift+A in the page, ⇧⌘A in Shipyard, and the ⌘K action "Next ask" as the fallback where the browser keeps the key.
- **Plan 4, Q2 A (2026-12-11) — Shipyard's View → Chats** gets ⇧⌘C.

## Decisions carried over from the Chats screen parent plan (2026-12-03)

These apply to plan 3 and plan 4. Plan 3 checks each one against the code again before it uses it.

- **The data comes in the 5 s refresh.** `/api/state` carries a small summary per group (`chatsInfo`: the conductor, the lead chats, the open sprints), built by the server from files and its memory, on each project of a group as `groupInfo` is. It holds states, not transcripts. No second request.
- **The Chats list, top to bottom:** ☑ Conductors (one per group), 🏁 Sprints (active and proposed, with progress and due date; under each sprint only its lead chats), 💬 Chats (project chats and lead chats that are not in a sprint; asks first, then working, then idle), and a folded 📦 Archived section.
- **A conductor asks when it has an open owner message or a permission card, and it counts once.**
- **Counts follow the project picker, not the list filters.** `appStatus()` also counts the conductors and lead chats that ask or work (the Shipyard Dock badge).
- **Plan chats stay on the plan page only.**
- **The redraw lesson (old D6):** the 5 s refresh calls `renderDetail(false)`, and the PR redraws call `renderDetail(true)` after a wait. A view that is not a plan view needs an explicit gate, and each place that opens a plan switches the view itself. A redraw never switches the view.
- **Keys (plan 4):** Control+Shift+A goes to the next thing that asks; Control+Tab lists recent plans and chats; `?` opens a shortcuts sheet; each button tooltip names its key. Control+Backquote is taken (the previous project pick), so plan 4 picks other keys.

## Plans, in order

1. **The icon bar and the side bar** — `.plans/done/20261211-172344-dashboard-icon-bar.md` (built). The icon bar (🗂 Plans, 💬 Chats, ⚓ Ship, 📊 Stats, ⚙ Settings); ⌘B and the 🗂 icon show or hide the plan list, and the page remembers it; Ship and Stats, ＋ and 💬 leave the header; 💬 opens today's chat list until plan 3; the plan list starts hidden at 600 px or less (ticket #95); Shipyard: ⌘B side bar, ⇧⌘B Board. The owner can try it alone.
2. **The plan peek and the checklist search** — `.plans/done/20261211-175008-checklist-plan-peek-and-search.md` (built). The side peek from a sprint row (1B), with `‹ ›`, `[` `]`, Esc, the blink on close and "Open full page"; the search box of the checklist (`/`) over all sprints. Builds on the layout of plan 1.
3. **The Chats side view and the chat in the middle** — `.plans/done/20261211-175211-dashboard-chats-side-view.md` (built). The 💬 side view (search, **＋ New**, the groups of the carried-over decisions, the folded Archived section); a project chat fills the middle area (2A) with a back bar; the chat tab stays in the top bar (Q2 A); a conductor, lead or sprint row opens the checklist with that chat in the right panel; `chatsInfo` in `/api/state`. Waits for plan 1 (the 💬 icon).
4. **The keys** — `.plans/done/20261211-181222-dashboard-keys.md` (built). Control+Shift+A (next ask), the `?` sheet, the key names in the tooltips, Shipyard's View → Chats and Next Ask, the doc table "Tabs and keyboard shortcuts", and a key test in a real browser at 1440 px. Project chats are already in the Control+Tab switcher (they are tabs). Waits for plans 3 and 2 (the sheet lists plan 2's keys).
5. **The Conductor beside a chat in the middle** — covered by the split-panes work (`.plans/done/20261213-163343-split-panes-parent.md`), no child plan: each pane has its own chat object, and the conductor dock stays right of all panes (`apps/dashboard/features/checklist/dock.js:1-5`). Old scope: While a project chat fills the middle area, the right panel shows the conductor of its group (the rest of 2A). The chat panel code (`page/js/chat/panel.js`, `stream.js`, `composer.js`) holds one open chat and fixed element ids, so this plan makes it run as two panels. Plan 3 decision D1 moved this part here. Waits for plan 3.

## Decisions taken for the owner

- **Owner (2026-12-20):** plan 5 is covered by the split-panes work; the parent plan is closed and moves to `.plans/done/`.
