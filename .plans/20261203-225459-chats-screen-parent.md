# Plan: The Chats screen — parent plan

> **Master plan.** This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main

## Goal

The dashboard gets a second screen next to the plans: **Chats**. It lists the conductors, the sprints and the other chats in one place, so the owner sees at once which chat asks and moves between chats without the tab strip. Keyboard shortcuts switch between the two screens and walk the lists.

The demo of the final version (made-up data): `http://localhost:4898/plans-dashboard/artifacts/2026-12-03-demo-the-chats-screen-conductors-sprints-chats.html`.

## Example, end to end

1. The owner has the groups `acme` (`acme-api`, `acme-web`) and `northwind` (`northwind-app`). The `acme` conductor asks "go for 4 steps?", and the `acme-api` lead waits for a permission.
2. The owner reads the plan `webhook-retry-backoff.md` on the Plans screen. The header shows `📋 Plans` and `💬 Chats 2`.
3. The owner clicks `💬 Chats`. The list shows, top to bottom: ☑ Conductors (`acme conductor` with a red outline, `northwind conductor`), 🏁 Sprints (`s7-checkout` with 1/4 done, and under it the `acme-api lead` and `acme-web lead`), 💬 Chats (the project chats).
4. The owner clicks `acme conductor`, reads the question and answers `go all`.
5. The owner presses Control+Backquote (plan 2) and is back on the plan `webhook-retry-backoff.md`.

## Decisions taken by the owner (2026-12-03, in the chat)

- **Header:** a `📋 Plans | 💬 Chats` switch. `📋 Plans` takes the place of the `＋` button, next to `💬`. `💬` opens the Chats screen (no more ⌘K chat search). New session stays on ⌃N (⌘N in Shipyard, Alt+N elsewhere) and gets a `＋ New chat` button on the Chats screen.
- **The list, top to bottom:** ☑ Conductors (one per group), 🏁 Sprints (active and proposed, with progress and due date; under each sprint only its lead chats; a `📋 n plans ask` note), 💬 Chats (project chats and lead chats that are not in a sprint; asks first, then working, then idle).
- **Plan chats stay on the plan page only.** A sprint page lists its tickets: a lead chat link opens on the Chats screen, a plan link opens the plan on the Plans screen.
- **Counts:** `📋 Plans` shows a red count of the plans whose chat asks; `💬 Chats` shows the count of the chats that ask.
- **Filters:** a search box, a dropdown (all, asks you, working, idle), and the existing project picker scopes the screen.
- **Q1 = A — the data comes in the 5 s refresh.** `/api/state` carries a small summary per group (the conductor, the lead chats, the open sprints), built by the server from files and its memory. The header count, ⌘K (plan 2), Shipyard's `appStatus()` and the screen read it. No second request. A later push stream would change only how the refresh arrives.
- **Q2 = A — chats leave the tab strip.** The strip holds plans and worktrees only. The Chats list is how the owner moves between chats.
- **Keys (plan 2):** Control+Backquote toggles Plans and Chats (each keeps its open item); Control+Shift+Down / Up go to the next / previous row of the list; Control+Shift+A goes to the next thing that asks (chats first, then plans, switching the screen); Control+Tab lists recent plans and chats; `?` opens a shortcuts sheet; each button tooltip names its key. The owner could not make the keys work in the demo: plan 2 tests them in a real browser (Mission Control on Control+arrows, the page focus).

## Plans, in order

1. **The Chats screen** — `.plans/20261203-225500-chats-screen.md`. The `chatsInfo` summary in `/api/state` (Q1 A), the header switch with its counts, the Chats list (Conductors, Sprints, Chats, Archived), the chat view for a conductor, a lead chat and a project chat, the sprint page, the filters and the picker, chats out of the tab strip (Q2 A), the screen in the address bar, and `appStatus()` counting the conductor and lead asks. The owner can try it alone with clicks.
2. **The keys** — not written yet. The ⌘K rows of conductors and lead chats (from the `chatsInfo` summary of plan 1), Control+Backquote, Control+Shift+Down / Up, Control+Shift+A, chats in the Control+Tab switcher (its list then mixes plans and chats), the `?` sheet (a `<dialog>` in `keysOwned()`), the key names in the tooltips, the Shipyard menu items and hooks in `window.dashboard` (`apps/plans-mac/`), the doc table in `docs/plans-dashboard.md` "Tabs and keyboard shortcuts", and a key test in a real browser at 1440 px. Waits for plan 1 (it walks the list that plan 1 draws).

## Open decisions

- Plan 2: the key for Shipyard's menu item "Chats" (⌘ keys that the browser keeps for itself). Ask when plan 2 is written.
